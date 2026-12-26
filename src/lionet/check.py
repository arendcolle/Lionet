"""Check the first people on the list against the whole question: the clear cases from their facts in one call, the others
one by one with web access."""
import logging

from lionet.contracts import Candidate, CheckAnswer, Claim, FactsAnswer, FitIn, FitOut, FitVerdict
from lionet.llm import FixtureMissing
from lionet.steps import StepContext, as_of, fan_out

log = logging.getLogger("lionet.step")
TASK = "check"
FACTS_TASK = "check_facts"
MAX_PEOPLE = 24
# A long staff list must not use up the check before the researcher's people.
MAX_NETWORK = 6
FACTS = 12


def records_of(candidate: Candidate) -> list[str]:
    return candidate.card_person_ids or candidate.hit_person_ids or candidate.person_ids[:1]


def candidates(ranked: list[Candidate]) -> list[Candidate]:
    """The first MAX_PEOPLE people to check: MAX_NETWORK of the staff's own network, which stands first on the page, then
    the people the researcher named, in its order, then the other kept people by rank.

    The researcher's people count also when the word matches cut them or set them aside, except for a death: the
    check judges the place, the tie and the institution itself.
    """
    open_ = [c for c in ranked if c.cut_reason is None and c.aside is None]
    network = [c for c in open_ if c.section == "network"][:MAX_NETWORK]
    named = sorted((c for c in ranked if c.section == "new" and "scout" in c.lane_ranks and c.cut_reason != "died"),
                   key=lambda c: c.lane_ranks["scout"])
    others = [c for c in open_ if c.section == "new" and "scout" not in c.lane_ranks]
    return [*network, *named, *sorted(others, key=lambda c: c.rank)][:MAX_PEOPLE]


def facts(name: str, claims: list[Claim], urls: dict[str, str]) -> str:
    """The name, then up to FACTS distinct facts Lionet holds, newest first, each with its page. No contact details."""
    shown = sorted((c for c in claims if c.kind not in ("email", "phone")), key=lambda c: c.claim_date or "", reverse=True)
    lines = dict.fromkeys(f"{(c.relation or c.kind).replace('_', ' ')}: {' '.join(c.value.split())} ({urls.get(c.source_id, 'no page')})"
                          for c in shown)
    return "\n".join([name, *list(lines)[:FACTS]])


def settled(ctx: StepContext, given: dict[str, str], people: list[Candidate], blocks: list[str]) -> dict[int, CheckAnswer]:
    """The clear answers by place in people, from one call on the facts without web access.

    A "no" settles anyone. A "yes" settles only a person the researcher named, whose pages this search read. A failed
    call settles nobody, so everyone goes to the web check.
    """
    listed = "\n\n".join(f"{n}. {block}" for n, block in enumerate(blocks, 1))
    try:
        rows = ctx.llm.structured(FACTS_TASK, {**given, "people": listed}, FactsAnswer).value.people
    except Exception as e:
        log.warning("the check on facts failed, so everyone goes to the web check: %s: %s", type(e).__name__, e)
        return {}
    return {r.number - 1: CheckAnswer(fit=r.fit, reason=r.reason) for r in rows if 1 <= r.number <= len(people)
            and (r.fit == "no" or (r.fit == "yes" and "scout" in people[r.number - 1].lane_ranks))}


def run(ctx: StepContext, inp: FitIn) -> FitOut:
    """Return a verdict and a reason for each candidate; unsure names the people without an answer.

    No call for chips stored before version 2 or without a candidate. When every call failed, the first error is
    raised, except a run of missing recordings, which gives a note and ends ok.
    """
    if inp.chips.version < 2:
        return FitOut(note="chips stored before this round, so no check")
    people = candidates(ctx.store.list_candidates(ctx.search_id))
    if not people:
        return FitOut(note="nobody to check")
    claims: dict[str, list[Claim]] = {}
    for c in ctx.store.claims_of(list(dict.fromkeys(p for x in people for p in records_of(x)))):
        claims.setdefault(c.person_id, []).append(c)
    names = ctx.store.get_persons([c.person_id for c in people])
    sources = ctx.store.get_sources(list(dict.fromkeys(c.source_id for cs in claims.values() for c in cs)))
    urls = {key: source.url for key, source in sources.items()}
    today = as_of(ctx).date().isoformat()
    blocks = [facts(names[c.person_id].display_name, [x for p in records_of(c) for x in claims.get(p, [])], urls)
              for c in people]
    given = {"question": inp.question, "today": today}
    clear = settled(ctx, given, people, blocks)
    open_ = [n for n in range(len(people)) if n not in clear]
    asked = fan_out(lambda n: ctx.llm.structured(TASK, {**given, "person": blocks[n]}, CheckAnswer).value, open_,
                    ctx.settings.llm_workers)
    found = clear | dict(zip(open_, asked, strict=True))
    answers = [found[n] for n in range(len(people))]
    errors = [a for a in answers if isinstance(a, Exception)]
    if len(errors) == len(answers):
        if not all(isinstance(e, FixtureMissing) for e in errors):
            raise errors[0]
        return FitOut(note="no recorded check for this question")
    verdicts: dict[str, FitVerdict] = {}
    reasons: dict[str, str] = {}
    for person, answer in zip(people, answers, strict=True):
        if not isinstance(answer, Exception):
            verdicts[person.person_id], reasons[person.person_id] = answer.fit, answer.reason
    return FitOut(whole=True, verdicts=verdicts, reasons=reasons, unsure=[c.person_id for c in people if c.person_id not in verdicts],
                  note="; ".join(f"{type(e).__name__}: {e}" for e in errors))
