"""Check the first people on the list against the whole question: the clear cases from their facts in one call, the others
one by one with web access."""
import logging

from lionet.contracts import PICKED_LANES, Candidate, CheckAnswer, Claim, FactsAnswer, FactsCheck, FitIn, FitOut, FitVerdict
from lionet.llm import FixtureMissing
from lionet.steps import StepContext, as_of, fan_out

log = logging.getLogger("lionet.step")
TASK = "check"
FACTS_TASK = "check_facts"
MAX_PEOPLE = 40
# People per call on the facts, and the most people looked up on the web after it.
PER_CALL = 20
MAX_WEB = 6
# A long staff list must not use up the check before the researcher's people.
MAX_NETWORK = 6
FACTS = 12


def records_of(candidate: Candidate) -> list[str]:
    return candidate.card_person_ids or candidate.hit_person_ids or candidate.person_ids[:1]


def picked(candidate: Candidate) -> bool:
    return not PICKED_LANES.isdisjoint(candidate.lane_ranks)


def candidates(ranked: list[Candidate]) -> list[Candidate]:
    """The first MAX_PEOPLE people to check: MAX_NETWORK of the staff's own network, which stands first on the page, then
    the people the researcher named and those of the people search, each in their order, then the other kept people by rank.

    The first two groups after the network count also when the word matches cut them or set them aside, except for a death: the
    check judges the place, the tie and the institution itself.
    """
    open_ = [c for c in ranked if c.cut_reason is None and c.aside is None]
    network = [c for c in open_ if c.section == "network"][:MAX_NETWORK]
    named = sorted((c for c in ranked if c.section == "new" and picked(c) and c.cut_reason != "died"),
                   key=lambda c: ("scout" not in c.lane_ranks, c.lane_ranks.get("scout", c.lane_ranks.get("profiles", 0))))
    others = [c for c in open_ if c.section == "new" and not picked(c)]
    return [*network, *named, *sorted(others, key=lambda c: c.rank)][:MAX_PEOPLE]


def facts(name: str, claims: list[Claim], urls: dict[str, str]) -> str:
    """The name, then up to FACTS distinct facts Lionet holds, newest first, each with its page. No contact details."""
    shown = sorted((c for c in claims if c.kind not in ("email", "phone")), key=lambda c: c.claim_date or "", reverse=True)
    lines = dict.fromkeys(f"{(c.relation or c.kind).replace('_', ' ')}: {' '.join(c.value.split())} ({urls.get(c.source_id, 'no page')})"
                          for c in shown)
    return "\n".join([name, *list(lines)[:FACTS]])


def read_facts(ctx: StepContext, given: dict[str, str], blocks: list[str]) -> dict[int, FactsCheck]:
    """The answers from the facts alone, without web access, by place in blocks; a failed call leaves its people out."""
    def ask(start: int) -> list[FactsCheck]:
        listed = "\n\n".join(f"{n}. {block}" for n, block in enumerate(blocks[start:start + PER_CALL], 1))
        rows = ctx.llm.structured(FACTS_TASK, {**given, "people": listed}, FactsAnswer).value.people
        return [r.model_copy(update={"number": start + r.number - 1}) for r in rows if 1 <= r.number <= PER_CALL]

    found = {}
    for answer in fan_out(ask, range(0, len(blocks), PER_CALL), ctx.settings.llm_workers):
        if isinstance(answer, Exception):
            log.warning("a check on facts failed, so its people go to the web check: %s: %s", type(answer).__name__, answer)
        else:
            found |= {r.number: r for r in answer if r.number < len(blocks)}
    return found


def settled(person: Candidate, answer: FactsCheck) -> bool:
    """Whether the facts are enough: a "no" for anyone, a "yes" only for a person whose pages this search read."""
    return answer.fit == "no" or (answer.fit == "yes" and picked(person))


def run(ctx: StepContext, inp: FitIn) -> FitOut:
    """Return a verdict and a reason for each candidate; unsure names the people without an answer. A person an earlier
    check of this search answered for keeps that answer.

    No call for chips stored before version 2 or without a candidate. When every call failed, the first error is
    raised, except a run of missing recordings, which gives a note and ends ok.
    """
    if inp.chips.version < 2:
        return FitOut(note="chips stored before this round, so no check")
    before = ctx.store.last_fit(ctx.search_id)
    people = [c for c in candidates(ctx.store.list_candidates(ctx.search_id)) if before.verdicts.keys().isdisjoint(c.person_ids)]
    if not people:
        return before if before.verdicts else FitOut(note="nobody to check")
    claims: dict[str, list[Claim]] = {}
    for c in ctx.store.claims_of(list(dict.fromkeys(p for x in people for p in records_of(x)))):
        claims.setdefault(c.person_id, []).append(c)
    names = ctx.store.get_persons([c.person_id for c in people])
    sources = ctx.store.get_sources(list(dict.fromkeys(c.source_id for cs in claims.values() for c in cs)))
    urls = {key: source.url for key, source in sources.items()}
    today = as_of(ctx).date().isoformat()
    blocks = [facts(names[c.person_id].display_name, [x for p in records_of(c) for x in claims.get(p, [])], urls)
              for c in people]
    given = {"question": inp.question, "today": today, "country": ctx.settings.country}
    read = read_facts(ctx, given, blocks)
    clear = {n: CheckAnswer(fit=r.fit, reason=r.reason) for n, r in read.items() if settled(people[n], r)}
    # The staff's own network comes last: an answer does not move them on the page.
    doubtful = sorted((n for n in range(len(people)) if n not in clear), key=lambda n: (n not in read, people[n].section == "network", n))
    web = doubtful[:MAX_WEB]
    asked = dict(zip(web, fan_out(lambda n: ctx.llm.structured(TASK, {**given, "person": blocks[n]}, CheckAnswer).value, web,
                                  ctx.settings.llm_workers), strict=True))
    # Past the web limit a person keeps the answer from the facts, as "partly" at best, and one the facts left open stays open.
    clear |= {n: CheckAnswer(fit="partly", reason=read[n].reason) for n in doubtful[MAX_WEB:] if n in read and read[n].fit != "unsure"}
    found = clear | {n: a for n, a in asked.items() if not isinstance(a, Exception)}
    errors = [a for a in asked.values() if isinstance(a, Exception)]
    if not found and not before.verdicts:
        if not all(isinstance(e, FixtureMissing) for e in errors):
            raise errors[0]
        return FitOut(note="no recorded check for this question")
    verdicts: dict[str, FitVerdict] = dict(before.verdicts)
    reasons: dict[str, str] = dict(before.reasons)
    for n, answer in found.items():
        verdicts[people[n].person_id], reasons[people[n].person_id] = answer.fit, answer.reason
    return FitOut(whole=True, verdicts=verdicts, reasons=reasons, unsure=[c.person_id for c in people if c.person_id not in verdicts],
                  note="; ".join(f"{type(e).__name__}: {e}" for e in errors))
