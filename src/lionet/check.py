"""Check the first people on the list one by one against the whole question, with web access."""
from lionet.contracts import Candidate, CheckAnswer, Claim, FitIn, FitOut, FitVerdict
from lionet.llm import FixtureMissing
from lionet.steps import StepContext, as_of, fan_out

TASK = "check"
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


def run(ctx: StepContext, inp: FitIn) -> FitOut:
    """Ask the model about each candidate and return its verdict and its reason; unsure names the people without an answer.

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
    answers = fan_out(lambda text: ctx.llm.structured(TASK, {"question": inp.question, "today": today, "person": text},
                                                      CheckAnswer).value, blocks, min(len(people), ctx.settings.llm_workers))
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
