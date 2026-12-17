"""Run gold questions through one search method, each on its own copy of the database, and keep what staff would see."""
import argparse
import json
import logging
import os
import shutil
import subprocess
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from evals.questions import DATA, QUESTIONS, Question, load
from lionet import config, llm, net, present, score
from lionet.config import Settings
from lionet.contracts import FitOut, PublishOut
from lionet.store import Store
from lionet.worker import Worker, now

BASE = DATA / "base"
RUNS = DATA / "runs"
KEEP = 20


def base(settings: Settings) -> None:
    """Freeze the database and the page cache once; every run starts from this copy, so no run learns from another."""
    if not (BASE / "lionet.sqlite3").exists():
        score.snapshot(settings, BASE, [])


def own_copy(folder: Path) -> Path:
    """A private copy of the base database in folder, sharing the page cache. A file clone on APFS takes no space."""
    folder.mkdir(parents=True, exist_ok=True)
    clone = ["cp", "-c"] if sys.platform == "darwin" else ["cp", "--reflink=auto"]
    subprocess.run([*clone, str(BASE / "lionet.sqlite3"), str(folder / "lionet.sqlite3")], check=True)
    if not (folder / "cache").exists():
        (folder / "cache").symlink_to(BASE / "cache")
    return folder


def people(store: Store, search_id: str) -> list[dict]:
    """The first KEEP open people as the results page lists them, each with its pages, lanes, tier and verdict."""
    found, today = store.get_search(search_id), now().date()
    ranked = {c.person_id: c for c in store.list_candidates(search_id, kept_only=True)}
    fits = [FitOut.model_validate_json(store.get_payload(s.id)[1]) for s in store.list_steps(search_id)
            if s.step == "fit" and s.status == "ok"]
    fit = fits[-1] if fits else FitOut()
    rows = []
    for card in present.results(store, found, today, shown=KEEP).cards:
        person, candidate = card.person, ranked[card.key]
        claims = store.claims_of(score.card_ids(store, candidate))
        pages = Counter(s.url for s in store.get_sources(list({c.source_id for c in claims})).values() if s.url)
        rows.append({"name": person.name, "role": person.role, "employer": person.employer, "place": person.place,
                     "tie": person.tie, "reason": card.reason.text if card.reason else None, "section": card.section,
                     "pages": [url for url, _ in pages.most_common(6)], "lanes": sorted(candidate.lane_ranks),
                     "tier": candidate.tier, "verdict": fit.verdicts.get(card.key), "why": fit.reasons.get(card.key)})
    return rows


def times(store: Store, search_id: str) -> dict[str, float | None]:
    """Seconds from the start of the search to the first saved people, the finished list and the end of the lookups."""
    found, steps = store.get_search(search_id), store.list_steps(search_id)
    start = min(s.started_at for s in steps)
    first = next((s.ended_at for s in sorted(steps, key=lambda s: s.ended_at or start) if s.step == "publish"
                  and s.status == "ok" and PublishOut.model_validate_json(store.get_payload(s.id)[1]).count), None)
    ends = {"first": first, "done": found.finished_at, "all": max(s.ended_at or start for s in steps)}
    return {k: round((v - start).total_seconds(), 1) if v else None for k, v in ends.items()}


def costs(store: Store, search_id: str) -> dict[str, float]:
    """List-price dollars per model task and per web service."""
    spent: Counter[str] = Counter()
    for step in store.list_steps(search_id):
        for call in store.list_calls(step.id):
            spent[call.request.split()[0] if call.kind == "llm" else call.kind] += call.cost_usd or 0
    return {k: round(v, 4) for k, v in spent.items() if v}


def ask(question: Question, settings: Settings, folder: Path) -> dict:
    """Run one question to its end, lookups included, and write the result next to its database."""
    settings = settings.model_copy(update={"var_dir": own_copy(folder)})
    store = Store(settings.db_path)
    store.migrate()
    worker = Worker(store, settings, llm.ClaudeCli(settings), net.Client(settings))
    try:
        found = worker.execute(worker.create_search(question.text).id)
        result = {"id": question.id, "question": question.text, "method": settings.method, "models": settings.models,
                  "status": found.status, "error": (found.error or "")[-600:], "seconds": times(store, found.id),
                  "usd": costs(store, found.id), "people": people(store, found.id)}
    finally:
        worker.shutdown()
        store.close()
    (folder / "result.json").write_text(json.dumps(result, indent=1, ensure_ascii=False))
    return result


def main(argv: list[str] | None = None) -> int:
    """python -m evals.run NAME --method research [--questions tune] [--models research=sonnet] [--at-once 3]"""
    parser = argparse.ArgumentParser(prog="evals.run")
    parser.add_argument("name", help="the folder of this run under runs/")
    parser.add_argument("--method", default="classic")
    parser.add_argument("--questions", default="tune", help="tune, held_out, all or a comma list of ids")
    parser.add_argument("--file", type=Path, default=QUESTIONS, help="another file of questions")
    parser.add_argument("--models", default="", help="another model per task, as task=model,task=model")
    parser.add_argument("--at-once", type=int, default=3)
    parser.add_argument("--live", action="store_true", help="fetch every page again, to measure time")
    args = parser.parse_args(argv)
    os.environ |= {"LIONET_METHOD": args.method, "LIONET_MODELS": args.models}
    logging.basicConfig(level=logging.CRITICAL)
    plain = config.from_env(server=True)
    base(plain)
    settings = plain.model_copy(update={"http_mode": "live" if args.live else "prefer"})
    todo = [q for q in load(args.questions, args.file) if not (RUNS / args.name / q.id / "result.json").exists()]
    with ThreadPoolExecutor(args.at_once) as pool:
        jobs = {pool.submit(ask, q, settings, RUNS / args.name / q.id): q for q in todo}
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                r = job.result()
                print(f"{n}/{len(todo)} {r['id']} {r['status']} {len(r['people'])} people {r['seconds']} "
                      f"${sum(r['usd'].values()):.2f}", flush=True)
            except Exception as exc:  # noqa: BLE001 one failed question must not stop the run
                shutil.rmtree(RUNS / args.name / jobs[job].id, ignore_errors=True)
                print(f"{n}/{len(todo)} {jobs[job].id} failed: {type(exc).__name__}: {exc}"[:300], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
