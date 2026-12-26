"""Label people as good, partly or miss for a question. A label is kept and reused, so each pair is looked up once."""
import argparse
import json
import random
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from evals import agent
from evals.questions import DATA, Question, load
from lionet.contracts import clean_name, name_key

LABELS = DATA / "labels.json"
CALIBRATION = DATA / "calibration"
MODEL, SECOND = "sonnet", "opus"
BATCH = 4
TOP = 10


class Label(BaseModel):
    id: str
    score: Literal[0, 1, 2]
    now: str
    wrong: Literal["", "kind", "place", "tie", "left", "unknown"]
    level: Literal["leads", "senior", "early", "unknown"]
    why: str


class Labels(BaseModel):
    people: list[Label]


class Pair(BaseModel):
    """One person to score for one question, with what a tool said about them."""

    question: str
    name: str
    said: str

    def key(self) -> str:
        return key(self.question, self.name)


def key(question_id: str, name: str) -> str:
    return f"{question_id}|{name_key(clean_name(name))}"


def read(path: Path = LABELS) -> dict[str, dict]:
    return json.loads(path.read_text()) if path.exists() else {}


def label(pairs: list[Pair], questions: dict[str, Question], model: str = MODEL, path: Path = LABELS) -> float:
    """Score the pairs without a label and store each batch as it comes in. Returns the list price."""
    labels, lock, spent = read(path), threading.Lock(), 0.0
    todo: dict[str, dict[str, Pair]] = {}
    for pair in pairs:
        if pair.key() not in labels:
            todo.setdefault(pair.question, {}).setdefault(pair.key(), pair)
    batches = []
    for qid, mine in todo.items():
        rows = list(mine.values())
        random.Random(qid).shuffle(rows)
        batches += [(qid, rows[i:i + BATCH]) for i in range(0, len(rows), BATCH)]

    def one(qid: str, rows: list[Pair]) -> float:
        asked = {"question": questions[qid].text,
                 "people": [{"id": f"p{n}", "name": r.name, "said": r.said} for n, r in enumerate(rows, 1)]}
        answer, usd = agent.ask("judge", asked, Labels, model, agent.WEB)
        given = {a.id: a for a in answer.people}
        new = {row.key(): {"name": row.name, "by": model, **given[f"p{n}"].model_dump(exclude={"id"})}
               for n, row in enumerate(rows, 1) if f"p{n}" in given}
        with lock:
            path.parent.mkdir(exist_ok=True)
            # Read again before each write, because another run's judge may have added labels.
            path.write_text(json.dumps(read(path) | new, indent=1, ensure_ascii=False))
        return usd

    with ThreadPoolExecutor(8) as pool:
        jobs = [pool.submit(one, *b) for b in batches]
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                spent += job.result()
            except Exception as exc:  # noqa: BLE001 a failed batch stays without labels and the next run asks again
                print(f"batch failed: {type(exc).__name__}: {exc}"[:200], flush=True)
            if n % 5 == 0 or n == len(jobs):
                print(f"judge {n}/{len(jobs)} batches, ${spent:.2f}", flush=True)
    return spent


def said(person: dict) -> str:
    """What a run showed about a person, as the judge reads it; nothing tells which method it came from."""
    parts = [person["role"], person["employer"], person["place"], person["tie"], *person["pages"][:2]]
    return " · ".join(p for p in parts if p)


def results(run: str) -> dict[str, dict]:
    """The results of a run by question id."""
    return {p.parent.name: json.loads(p.read_text()) for p in sorted((DATA / "runs" / run).glob("*/result.json"))}


def calibrate(model: str, questions: list[Question]) -> None:
    """Score people with a known answer: invited people who still fit (good) and people invited for another subject in
    the same domain (miss). Prints how many of each the judge gets right."""
    pairs, want = [], {}
    for q in questions:
        for p in q.invited[:2]:
            pairs.append(Pair(question=q.id, name=p.name, said=p.job_now))
            want[pairs[-1].key()] = 2
        others = [p for o in questions if o.domain == q.domain and o.event != q.event for p in o.invited]
        for p in random.Random(q.id).sample(others, min(2, len(others))):
            pairs.append(Pair(question=q.id, name=p.name, said=p.job_now))
            want[pairs[-1].key()] = 0
    path = CALIBRATION / f"{model}.json"
    usd = label(pairs, {q.id: q for q in questions}, model, path)
    labels = read(path)
    for score, words in ((2, "invited"), (0, "other subject")):
        mine = [labels[k]["score"] for k, v in want.items() if v == score and k in labels]
        print(f"{model} {words}: {sum(s == score for s in mine)}/{len(mine)} as expected, scores {sorted(mine)}")
    print(f"${usd:.2f}")


def main(argv: list[str] | None = None) -> int:
    """python -m evals.judge RUN... | --calibrate MODEL"""
    parser = argparse.ArgumentParser(prog="evals.judge")
    parser.add_argument("runs", nargs="*")
    parser.add_argument("--calibrate", help="a model to test on people with a known answer")
    parser.add_argument("--top", type=int, default=TOP)
    parser.add_argument("--model", default=MODEL)
    args = parser.parse_args(argv)
    if args.calibrate:
        calibrate(args.calibrate, [q for q in load("tune") if q.invited])
        return 0
    questions = {q.id: q for q in load()}
    pairs = [Pair(question=qid, name=p["name"], said=said(p)) for run in args.runs for qid, r in results(run).items()
             if qid in questions for p in r["people"][:args.top]]
    usd = label(pairs, questions, args.model)
    # The cheaper judge gives up sooner and takes an event's city for a condition, so the stronger one looks again.
    labels = read()
    unsure = [p for p in pairs if (found := labels.get(p.key())) and found["wrong"] in ("unknown", "place") and found["by"] != SECOND]
    LABELS.write_text(json.dumps({k: v for k, v in labels.items() if k not in {p.key() for p in unsure}}, indent=1,
                                 ensure_ascii=False))
    usd += label(unsure, questions, SECOND)
    print(f"${usd:.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
