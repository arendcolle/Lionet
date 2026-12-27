"""Check the first people on the list against the whole question: the clear cases from their facts in one call, the others
one by one with web access."""
import logging
from itertools import batched

from lionet.contracts import (
    PICKED_LANES,
    Candidate,
    CheckAnswer,
    CheckIn,
    Claim,
    FactsAnswer,
    FactsCheck,
    FitIn,
    FitOut,
    FitVerdict,
    SourcedAnswer,
)
from lionet.llm import FixtureMissing
from lionet.steps import StepContext, as_of, fan_out

log = logging.getLogger("lionet.step")
TASK = "check"
FACTS_TASK = "check_facts"
ONE_TASK = "check_one"
MAX_PEOPLE = 40
# People per call on the facts, and the most doubtful people looked up on the web after it.
PER_CALL = 20
MAX_WEB = 8
# The places on the list that nobody takes on their own profile alone.
TOP = 10
# A long staff list must not use up the check before the researcher's people.
MAX_NETWORK = 6
FACTS = 12


def records_of(candidate: Candidate) -> list[str]:
    return candidate.card_person_ids or candidate.hit_person_ids or candidate.person_ids[:1]


def picked(candidate: Candidate) -> bool:
    return not PICKED_LANES.isdisjoint(candidate.lane_ranks)


def candidates(ranked: list[Candidate], ahead: bool = False) -> list[Candidate]:
    """The first MAX_PEOPLE people to check: MAX_NETWORK of the staff's own network, which stands first on the page, then
    the people the researcher named and those of the people search, each in their order, then the other kept people by rank.
    Ahead leaves out that last group, whose "yes" never counts before the last check.

    The first two groups after the network count also when the word matches cut them or set them aside, except for a death: the
    check judges the place, the tie and the institution itself.
    """
    open_ = [c for c in ranked if c.cut_reason is None and c.aside is None]
    network = [c for c in open_ if c.section == "network"][:MAX_NETWORK]
    named = sorted((c for c in ranked if c.section == "new" and picked(c) and c.cut_reason != "died"),
                   key=lambda c: ("scout" not in c.lane_ranks, c.lane_ranks.get("scout", c.lane_ranks.get("profiles", 0))))
    others = [] if ahead else [c for c in open_ if c.section == "new" and not picked(c)]
    return [*network, *named, *sorted(others, key=lambda c: c.rank)][:MAX_PEOPLE]


def facts(name: str, claims: list[Claim], urls: dict[str, str]) -> str:
    """The name, then up to FACTS distinct facts Lionet holds, newest first, each with its page. No contact details."""
    shown = sorted((c for c in claims if c.kind not in ("email", "phone")), key=lambda c: c.claim_date or "", reverse=True)
    lines = dict.fromkeys(f"{(c.relation or c.kind).replace('_', ' ')}: {' '.join(c.value.split())} ({urls.get(c.source_id, 'no page')})"
                          for c in shown)
    return "\n".join([name, *list(lines)[:FACTS]])


def read_facts(ctx: StepContext, given: dict[str, str], blocks: dict[int, str]) -> dict[int, FactsCheck]:
    """The answers from the facts alone, without web access, by key in blocks; a failed call leaves its people out."""
    def ask(group: tuple[tuple[int, str], ...]) -> dict[int, FactsCheck]:
        listed = "\n\n".join(f"{n}. {block}" for n, (_, block) in enumerate(group, 1))
        rows = ctx.llm.structured(FACTS_TASK, {**given, "people": listed}, FactsAnswer).value.people
        return {group[r.number - 1][0]: r for r in rows if 1 <= r.number <= len(group)}

    found = {}
    for answer in fan_out(ask, list(batched(blocks.items(), PER_CALL)), ctx.settings.llm_workers):
        if isinstance(answer, Exception):
            log.warning("a check on facts failed, so its people go to the web check: %s: %s", type(answer).__name__, answer)
        else:
            found |= answer
    return found


def settled(person: Candidate, answer: FactsCheck) -> bool:
    """Whether the facts are enough: a "no" for anyone, a "yes" only for a person whose pages this search read."""
    return answer.fit == "no" or (answer.fit == "yes" and picked(person))


def only_profiled(people: list[Candidate], fits: dict[int, FitVerdict]) -> list[int]:
    """The people with a "yes" whom only their own profile vouches for, for the TOP places the others with a "yes" leave.

    A profile keeps saying "present" after its owner left the job or died, so these get a web check too.
    """
    sure = [n for n in sorted(fits) if fits[n] == "yes" and people[n].section == "new"]
    alone = [n for n in sure if people[n].lane_ranks.keys() & PICKED_LANES == {"profiles"}]
    return alone[:max(0, TOP - len(sure) + len(alone))]


def run(ctx: StepContext, inp: FitIn) -> FitOut:
    """Return a verdict and a reason for each candidate; unsure names the people without an answer. A person an earlier
    check of this search answered for keeps that answer, unless only a profile vouches for them near the top.

    With ahead, while a lane still runs, only the facts are read, and only a clear answer counts. No call for chips
    stored before version 2 or without a candidate. When every call failed, the first error is raised, except a run of
    missing recordings, which gives a note and ends ok.
    """
    if inp.chips.version < 2:
        return FitOut(note="chips stored before this round, so no check")
    before = ctx.store.last_fit(ctx.search_id)
    people = candidates(ctx.store.list_candidates(ctx.search_id), inp.ahead)
    if not people:
        return before if before.verdicts else FitOut(note="nobody to check")
    claims: dict[str, list[Claim]] = {}
    for c in ctx.store.claims_of(list(dict.fromkeys(p for x in people for p in records_of(x)))):
        claims.setdefault(c.person_id, []).append(c)
    names = ctx.store.get_persons([c.person_id for c in people])
    sources = ctx.store.get_sources(list(dict.fromkeys(c.source_id for cs in claims.values() for c in cs)))
    urls = {key: source.url for key, source in sources.items()}
    given = {"question": inp.question, "today": as_of(ctx).date().isoformat(), "country": ctx.settings.country}
    blocks = [facts(names[c.person_id].display_name, [x for p in records_of(c) for x in claims.get(p, [])], urls)
              for c in people]
    kept = {n: before.verdicts[p] for n, c in enumerate(people) if (p := next((p for p in c.person_ids if p in before.verdicts), None))}
    new = [n for n in range(len(people)) if n not in kept]
    read = read_facts(ctx, given, {n: blocks[n] for n in new})
    found = {n: CheckAnswer(fit=r.fit, reason=r.reason) for n, r in read.items() if settled(people[n], r)}
    errors: list[Exception] = []
    if not inp.ahead:
        # The staff's own network comes last, because it stands on the page whatever the answer.
        doubtful = sorted((n for n in new if n not in found), key=lambda n: (n not in read, people[n].section == "network", n))
        web = [*doubtful[:MAX_WEB], *only_profiled(people, kept | {n: a.fit for n, a in found.items()})]
        # Past the web limit an own contact keeps the answer from the facts and anyone else gets "partly" at best.
        for n in doubtful[MAX_WEB:]:
            if n in read and read[n].fit != "unsure":
                found[n] = CheckAnswer(fit=read[n].fit if people[n].section == "network" else "partly", reason=read[n].reason)
        asked = fan_out(lambda n: ctx.llm.structured(TASK, {**given, "person": blocks[n]}, CheckAnswer).value, web, ctx.settings.llm_workers)
        found |= {n: a for n, a in zip(web, asked, strict=True) if not isinstance(a, Exception)}
        errors = [a for a in asked if isinstance(a, Exception)]
    if not found and not before.verdicts and errors:
        if not all(isinstance(e, FixtureMissing) for e in errors):
            raise errors[0]
        return FitOut(note="no recorded check for this question")
    ids = {n: people[n].person_id for n in found}
    return FitOut(whole=True, verdicts=before.verdicts | {ids[n]: a.fit for n, a in found.items()},
                  reasons=before.reasons | {ids[n]: a.reason for n, a in found.items()},
                  unsure=[people[n].person_id for n in new if n not in found],
                  note="; ".join(f"{type(e).__name__}: {e}" for e in errors))


def one(ctx: StepContext, inp: CheckIn) -> SourcedAnswer:
    """The verdict on one person for one event and the page that decided it; a person Lionet does not hold is checked
    on the name and what the asker told."""
    claims = ctx.store.claims_of([inp.person_id]) if inp.person_id else []
    sources = ctx.store.get_sources(list({c.source_id for c in claims}))
    block = facts(inp.name, claims, {key: source.url for key, source in sources.items()})
    if inp.told:
        block += f"\nsaid by the organizer, not confirmed: {inp.told}"
    given = {"question": inp.question, "today": as_of(ctx).date().isoformat(), "country": ctx.settings.country, "person": block}
    return ctx.llm.structured(ONE_TASK, given, SourcedAnswer).value
