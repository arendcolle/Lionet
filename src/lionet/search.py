"""The Quick workflow: which steps run in which order."""
import argparse
import logging
import sys
from collections.abc import Callable
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from contextvars import copy_context
from functools import partial

from lionet import deepen, geo, method, orgs, parse, rank, resolve
from lionet.contracts import (
    PICKED_LANES,
    UNPARSED,
    Chips,
    CitiesIn,
    CitiesOut,
    Considered,
    DeepenIn,
    DeepenOut,
    FitIn,
    FitOut,
    LaneIn,
    LaneOut,
    OrgMatchIn,
    ParseIn,
    ParseOut,
    PublishIn,
    PublishOut,
    RankIn,
    ResolveIn,
    ResolveOut,
    SaveIn,
    SaveOut,
    Search,
)
from lionet.lanes import LANES, Lane, scout
from lionet.llm import StructuredLLM, from_settings
from lionet.net import HttpError
from lionet.steps import StepContext, run_step, skip_step

# The lane that runs alone and is published before any other lane starts, since it reads what they write.
FIRST = "seeds"
# The lane that starts only once every lane before it in LANES has ended and been published.
WAITS = "web_topic"
# The place of the check that runs ahead among the pending lanes.
AHEAD = -1
# With fewer confirmed people the researcher goes out once more: from 15 on, the first ten places hold up without it.
THIN = 15
# The most employer names the link step asks ROR about during one search.
LINK_MOST = 40


def save(ctx: StepContext, inp: SaveIn) -> SaveOut:
    return SaveOut(count=ctx.store.save_candidates(ctx.search_id, inp.candidates, inp.flags))


def cities(ctx: StepContext, _: CitiesIn) -> CitiesOut:
    """Build the city index once before the lanes start; a failed fetch logs a warning and counts 0 names."""
    try:
        return CitiesOut(names=len(geo.cities(ctx.http)))
    except HttpError as exc:
        ctx.log.warning("the city index could not be fetched: %s", exc)
        return CitiesOut(names=0)


def lane_index(name: str) -> int:
    """The place of lane `name` in LANES, after every lane when it is missing from LANES."""
    names = [lane.name for lane in LANES]
    return names.index(name) if name in names else len(names)


def in_lane_order(outs: list[LaneOut]) -> list[LaneOut]:
    """The lane outputs in the order of LANES, a lane missing from LANES last; outputs of one lane keep their order."""
    return sorted(outs, key=lambda out: lane_index(out.lane))


def so_far(ctx: StepContext) -> FitOut:
    """The answers of a check that ran ahead, else none, with whether the method's check will judge the whole question."""
    fit = ctx.store.last_fit(ctx.search_id)
    return fit if fit.verdicts else FitOut(whole=method.of(ctx.settings).whole)


def publish(outs: list[LaneOut], news: bool) -> Callable[[StepContext, PublishIn], PublishOut]:
    """The publish step over the lane outputs so far: it resolves, ranks and saves them as the final steps do, with the
    answers of a check that ran ahead.

    Without news, such as a lane that added no hits, the saved candidates stay and the step returns their count.
    """
    def step(ctx: StepContext, inp: PublishIn) -> PublishOut:
        if not news:
            return PublishOut(count=len(ctx.store.list_candidates(ctx.search_id)))
        resolved = resolve.run(ctx, ResolveIn(outs=outs))
        fit = so_far(ctx)
        ranked = rank.run(ctx, RankIn(entries=resolved.entries, chips=inp.chips, verdicts=fit.verdicts, unsure=fit.unsure, whole=fit.whole))
        return save(ctx, SaveIn(candidates=ranked.candidates, flags=resolved.flags))
    return step


def rank_and_save(ctx: StepContext, resolved: ResolveOut, chips: Chips, fit: FitOut) -> None:
    ranked = run_step(ctx, "rank", rank.run,
                      RankIn(entries=resolved.entries, chips=chips, verdicts=fit.verdicts, unsure=fit.unsure, whole=fit.whole))
    run_step(ctx, "save", save, SaveIn(candidates=ranked.candidates, flags=resolved.flags))


def link(ctx: StepContext, people: list[str]) -> None:
    """Run the link step for the people's employer names; its failure is kept on its row and the search goes on."""
    try:
        run_step(ctx, "link", orgs.match, OrgMatchIn(person_ids=people, most=LINK_MOST, pace_s=orgs.SEARCH_PACE_S))
    except Exception:  # noqa: BLE001 the error is kept on the step row and the people keep an unknown place
        pass


def look_up(ctx: StepContext, inp: DeepenIn) -> DeepenOut:
    """Run the deepen step; an exception stays on its row and gives an empty output."""
    try:
        return run_step(ctx, deepen.STEP, deepen.run, inp)
    except Exception:  # noqa: BLE001 any error is kept on the step row and the ranking before it stands
        return DeepenOut()


def first_pass(ctx: StepContext, chips: Chips) -> DeepenOut:
    """Run the first lookup pass on a lane thread and close the thread's connection."""
    try:
        return look_up(ctx, DeepenIn(chips=chips))
    finally:
        ctx.store.close()


def check_fit(ctx: StepContext, chips: Chips, ahead: bool = False) -> FitOut:
    """Run the method's fit step on the saved candidates; an exception stays on its row and gives an empty output."""
    try:
        return run_step(ctx, "fit", method.of(ctx.settings).fit.run, FitIn(question=ctx.store.get_search(ctx.search_id).question, chips=chips, ahead=ahead))
    except Exception:  # noqa: BLE001 any error is kept on the step row and the ranking before it stands
        return FitOut()


def check_ahead(ctx: StepContext, chips: Chips) -> FitOut:
    """Run the fit step on a lane thread and close the thread's connection."""
    try:
        return check_fit(ctx, chips, ahead=True)
    finally:
        ctx.store.close()


def settle(ctx: StepContext, outs: list[LaneOut], chips: Chips) -> tuple[ResolveOut, FitOut, list[str] | None]:
    """Link the employers of the hit people, resolve the lane outputs, rank the entries, save the candidates, ask the
    model which of them fit the question, and rank and save again with its verdicts.

    The link step runs with version 2 chips and an HTTP client; then the linked people are returned too. A fit step that
    raises leaves the ranking before it saved.
    """
    linked = None
    if ctx.http is not None and chips.version >= 2:
        by_rank = sorted((h for out in outs for h in out.hits), key=lambda h: h.rank)
        linked = list(dict.fromkeys(h.person_id for h in by_rank))
        link(ctx, linked)
    resolved = run_step(ctx, "resolve", resolve.run, ResolveIn(outs=outs))
    rank_and_save(ctx, resolved, chips, so_far(ctx))
    fit = check_fit(ctx, chips)
    if fit.verdicts:
        rank_and_save(ctx, resolved, chips, fit)
    return resolved, fit, linked


def search_again(ctx: StepContext, chips: Chips, fit: FitOut) -> LaneOut:
    """The researcher's second round, told who is on the list; one that raises keeps its error row and gives nobody."""
    search = ctx.store.get_search(ctx.search_id)
    listed = [p for p, verdict in fit.verdicts.items() if verdict != "no"]
    names = [person.display_name for person in ctx.store.get_persons(listed).values()]
    try:
        return run_step(ctx, f"lane:{scout.name}", scout.run, LaneIn(search_id=search.id, chips=chips, depth=search.depth,
                                                                     question=search.question, found=names))
    except Exception:  # noqa: BLE001 the error is kept on the step row and the list before it stands
        return LaneOut(lane=scout.name, query="", total_seen=0)


def finish(ctx: StepContext, outs: list[LaneOut], chips: Chips, first: DeepenOut) -> Callable[[], None]:
    """Settle the list from the lane outputs, and once more after a second round of the researcher when the method has
    one and fewer than THIN people were confirmed. Returns the second lookup pass, for the caller to run once the
    search is done; the first ran after the seeds publish."""
    resolved, fit, linked = settle(ctx, outs, chips)
    if method.of(ctx.settings).again and fit.verdicts and sum(v == "yes" for v in fit.verdicts.values()) < THIN:
        more = search_again(ctx, chips, fit)
        if more.hits:
            resolved, fit, linked = settle(ctx, [*outs, more], chips)
    return partial(second_pass, ctx, resolved, chips, first, linked)


def second_pass(ctx: StepContext, resolved: ResolveOut, chips: Chips, first: DeepenOut, linked: list[str] | None) -> None:
    """Look up the people the first pass left out, picked from the list saved after the fit check; when that added
    claims, link the employers of linked again (when given) and rank and save with the stored fit verdicts. A method
    without lookups makes no pass."""
    if not method.of(ctx.settings).lookups:
        return
    deepened = look_up(ctx, DeepenIn(chips=chips, skip=first.picked, used=first.gaps))
    if deepened.claim_ids:
        if linked is not None:
            link(ctx, linked)
        rank_and_save(ctx, resolved, chips, ctx.store.last_fit(ctx.search_id))


def first_heading(ctx: StepContext) -> int:
    """How many kept people of the new section the saved candidates put in tier 1 or 2."""
    kept = ctx.store.list_candidates(ctx.search_id, kept_only=True)
    return sum(c.section == "new" and c.tier in (1, 2) for c in kept)


def refinish(ctx: StepContext, search: Search) -> None:
    """Resolve, rank and save the stored outputs of the search's lane steps with its stored chips and the verdicts of
    its last fit step, and make no model call.

    A lane step that did not end ok counts as an empty output. Raises ValueError with the search id when
    no lane step has a stored output.
    """
    outs, stored = [], 0
    for step in (s for s in ctx.store.list_steps(search.id) if s.step.startswith("lane:")):
        output = ctx.store.get_payload(step.id)[1] if step.status == "ok" else None
        stored += bool(output)
        outs.append(LaneOut.model_validate_json(output) if output else LaneOut(lane=step.step[5:], query="", total_seen=0))
    if not stored:
        raise ValueError(f"search {search.id} has no stored lane outputs")
    resolved = run_step(ctx, "resolve", resolve.run, ResolveIn(outs=in_lane_order(outs)))
    rank_and_save(ctx, resolved, search.chips, ctx.store.last_fit(ctx.search_id))


def run_lane(ctx: StepContext, lane: Lane, given: LaneIn) -> tuple[LaneOut, bool]:
    """Run one lane as step lane:<name> on a lane thread and close the thread's connection: its output and whether it
    raised.

    A lane that raises keeps its error row and gives an empty output.
    """
    try:
        if lane.name == "openalex" and not parse.wants_research(given.chips):
            return skip_step(ctx, "lane:openalex", given, LaneOut(
                lane="openalex", query="", total_seen=0,
                considered=[Considered(person_key="-", name="", stage="query", kept=False,
                                       reason="no research asked")])), False
        return run_step(ctx, f"lane:{lane.name}", lane.run, given), False
    except Exception:  # noqa: BLE001 any lane error is kept on its step row and the search goes on
        return LaneOut(lane=lane.name, query="", total_seen=0), True
    finally:
        ctx.store.close()


def understand(ctx: StepContext, search: Search) -> Chips:
    """Run the parse step, unless the search has its chips, then build the city index the lanes and the ranking read."""
    inp = ParseIn(question=search.question)
    if search.chips is not None:
        chips = skip_step(ctx, "parse", inp, ParseOut(chips=search.chips)).chips
    else:
        chips = run_step(ctx, "parse", parse.run, inp).chips
        ctx.store.set_search_chips(search.id, chips, "parsed")
    if ctx.http is not None:
        try:
            run_step(ctx, "cities", cities, CitiesIn())
        except Exception:  # noqa: BLE001 the error is kept on the step row and a lane builds the index when it needs it
            pass
    return chips


def run(ctx: StepContext, search: Search) -> Callable[[], None]:
    """Run the Quick steps: the method's early lanes start, then parse, cities, the seeds lane alone, then the other
    lanes side by side, with a publish as each lane ends but the last, then the steps after the lanes.

    The first lookup pass starts after the seeds publish, beside the other lanes, and the steps after the lanes wait
    for it. The method says which lanes run and whether the lookup passes do. The web_topic lane starts once every lane
    before it has ended and been published. A method with early lanes has the people of its first picking lane checked
    while the other lanes run, and publishes the answers. A lane that raises keeps its error row and counts as an empty
    output; raises RuntimeError when every lane did. A failed parse ends the search only when no early lane runs.
    """
    how = method.of(ctx.settings)
    lanes = [lane for lane in LANES if lane.name in how.lanes]
    outs: list[LaneOut | None] = [None] * len(lanes)
    failed, started = 0, None
    with ThreadPoolExecutor(max_workers=len(lanes) + 2, thread_name_prefix="lionet-lane") as pool:
        def submit(i: int, given: LaneIn) -> Future[tuple[LaneOut, bool]]:
            return pool.submit(copy_context().run, run_lane, ctx, lanes[i], given)

        def ready(i: int) -> bool:
            if lanes[i].name == FIRST:
                return True
            if any(outs[j] is None for j, lane in enumerate(lanes) if lane.name == FIRST):
                return False
            return lanes[i].name != WAITS or None not in outs[:i]

        early = LaneIn(search_id=search.id, chips=search.chips or UNPARSED, depth=search.depth, question=search.question)
        pending = {submit(i, early): i for i, lane in enumerate(lanes) if lane.name in how.early}
        waiting = [i for i in range(len(lanes)) if i not in pending.values()]
        try:
            chips = understand(ctx, search)
        except Exception:  # noqa: BLE001 the error is kept on the step row; the early lanes and the check need only the question
            if not pending:
                raise
            chips = UNPARSED
            ctx.store.set_search_chips(search.id, chips, "parsed")
        lane_in = early.model_copy(update={"chips": chips})
        while waiting or pending:
            for i in [i for i in waiting if ready(i)]:
                waiting.remove(i)
                given = lane_in
                if lanes[i].name == WAITS:
                    given = lane_in.model_copy(update={"first_heading": first_heading(ctx)})
                pending[submit(i, given)] = i
            done, _ = wait(pending, return_when=FIRST_COMPLETED)
            for future in sorted(done, key=pending.__getitem__):
                i = pending.pop(future)
                if i == AHEAD:
                    news = bool(future.result().verdicts)
                else:
                    outs[i], error = future.result()
                    failed, news = failed + error, bool(outs[i].hits)
                filled = [o for o in outs if o is not None]
                if len(filled) == len(lanes) and not pending:
                    continue
                run_step(ctx, "publish", publish(filled, news), PublishIn(lanes=[o.lane for o in filled], chips=chips))
                if i != AHEAD and lanes[i].name == FIRST and how.lookups:
                    started = pool.submit(copy_context().run, first_pass, ctx, chips)
                if i != AHEAD and how.early and news and lanes[i].name in PICKED_LANES and AHEAD not in pending.values():
                    pending[pool.submit(copy_context().run, check_ahead, ctx, chips)] = AHEAD
    if failed == len(lanes):
        raise RuntimeError("every lane failed")
    first = started.result() if started else DeepenOut()
    return finish(ctx, in_lane_order(outs), chips, first)


def main(argv: list[str] | None = None, llm: StructuredLLM | None = None) -> int:
    """Run one search for the question in argv in the foreground and print its steps.

    Returns 0 when the search ends done, else 1.
    """
    from lionet import config, net
    from lionet.store import Store
    from lionet.worker import Worker

    question = " ".join(sys.argv[1:] if argv is None else argv)
    settings = config.from_env()
    store = Store(settings.db_path)
    store.migrate()
    worker = Worker(store, settings, llm=llm or from_settings(settings), http=net.Client(settings))
    found = worker.execute(worker.create_search(question).id)
    print(f"search {found.id} {found.status}")
    for step in store.list_steps(found.id):
        print(f"  {step.seq} {step.step} {step.status} {step.error_type or ''}".rstrip())
    return 0 if found.status == "done" else 1


def rerank_main(argv: list[str] | None = None) -> int:
    """lionet-rerank SEARCH_ID... | --all: run refinish on stored searches in the settings' database and print, per search,
    the people kept before and after.

    --all takes every finished search. Returns 0, or 1 when a search is unknown or has no stored lane outputs.
    """
    from lionet import config, net
    from lionet.store import Store
    from lionet.worker import new_id, now

    parser = argparse.ArgumentParser(prog="lionet-rerank")
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args(sys.argv[1:] if argv is None else argv)
    if bool(args.ids) == args.all:
        parser.error("give search ids or --all")
    settings = config.from_env()
    store = Store(settings.db_path)
    store.migrate()
    http = net.Client(settings)
    found = [s for s in store.list_searches(None) if s.status == "done"] if args.all else [store.get_search(i) for i in args.ids]
    failed = 0
    for wanted, stored in zip(args.ids or [s.id for s in found], found, strict=True):
        if stored is None:
            print(f"{wanted}: no such search")
            failed += 1
            continue
        before = store.count_candidates([stored.id]).get(stored.id, 0)
        ctx = StepContext(search_id=stored.id, store=store, llm=None, http=http, now=now, new_id=new_id,
                          log=logging.getLogger("lionet.rerank"), settings=settings)
        try:
            refinish(ctx, stored)
        except ValueError as exc:
            print(f"{stored.id}: {exc}")
            failed += 1
            continue
        print(f"{stored.id}: kept {before} -> {store.count_candidates([stored.id]).get(stored.id, 0)}")
    store.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
