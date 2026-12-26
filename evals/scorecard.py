"""How good each run is, in total and per kind of event, from the stored results and labels. Makes no call."""
import argparse
import math
import statistics
import sys
from collections import Counter
from urllib.parse import urlsplit

from evals.judge import TOP, key, read, results
from evals.questions import Question, load
from lionet.contracts import name_key
from lionet.score import likely_same

PARTS = ("domain", "organizer", "tie", "country", "who", "language")


def ndcg(scores: list[int], ideal: list[int]) -> float:
    """How close the order is to the best possible one over all labelled people of the question, from 0 to 1."""
    def gain(rows: list[int]) -> float:
        return sum((2 ** s - 1) / math.log2(n + 2) for n, s in enumerate(rows[:TOP]))

    best = gain(sorted(ideal, reverse=True))
    return gain(scores) / best if best else 0.0


def site(url: str) -> str:
    return (urlsplit(url).hostname or "").removeprefix("www.")


def given_away(person: dict, question: Question) -> bool:
    """Whether the search knew a person only from the site of the event itself, which lists the guests it must find."""
    pages = person.get("pages")
    return bool(pages) and {site(p) for p in pages} <= {site(p) for p in question.event_pages}


def score(question: Question, result: dict, labels: dict[str, dict]) -> dict:
    """The numbers of one question: good people in the first ten, the share good of those shown, the order, invited
    people found without the event's own site, seconds and dollars."""
    top = [labels.get(key(question.id, p["name"])) for p in result["people"][:TOP]]
    scores = [t["score"] if t else 0 for t in top]
    ideal = [v["score"] for k, v in labels.items() if k.startswith(f"{question.id}|")]
    names = [name_key(p["name"]) for p in result["people"] if not given_away(p, question)]
    invited = [i for i in question.invited if any(likely_same(name_key(i.name), n) for n in names)]
    return {"good": scores.count(2), "partly": scores.count(1), "shown": len(scores), "ndcg": ndcg(scores, ideal),
            "invited": len(invited), "of": len(question.invited), "unlabelled": sum(t is None for t in top),
            "wrong": Counter(t["wrong"] for t in top if t and t["score"] < 2),
            "seconds": result["seconds"]["done"], "first": result["seconds"]["first"], "usd": sum(result["usd"].values())}


def total(rows: list[dict]) -> str:
    good, shown = sum(r["good"] for r in rows), sum(r["shown"] for r in rows)
    return (f"{good / (TOP * len(rows)):4.0%} {good / max(shown, 1):6.0%} {statistics.mean(r['ndcg'] for r in rows):5.2f} "
            f"{sum(r['invited'] for r in rows):3}/{sum(r['of'] for r in rows):<3}")


def groups(questions: list[Question], rows: dict[str, dict]) -> list[tuple[str, list[dict]]]:
    """Each value of each part with the rows of its questions. A part with one value repeats the total, so it is left out."""
    found = []
    for part in PARTS:
        mine: dict[str, list[dict]] = {}
        for q in questions:
            if q.id in rows:
                mine.setdefault(getattr(q, part), []).append(rows[q.id])
        found += mine.items() if len(mine) > 1 else []
    return found


def card(run: str, questions: list[Question], labels: dict[str, dict]) -> dict[str, dict]:
    """Print the run's table and return its rows by question id."""
    found = results(run)
    rows = {q.id: score(q, found[q.id], labels) for q in questions if q.id in found}
    if not rows:
        print(f"{run}: no results")
        return rows
    values = list(rows.values())
    print(f"\n{run}: {len(rows)} questions, {sum(r['unlabelled'] for r in values)} people without a label")
    print(f"{'':16} good  right  order invited   (good: of ten places, right: of people shown)")
    print(f"{'all':16} {total(values)}")
    for value, mine in groups(questions, rows):
        print(f"  {value:14} {total(mine)}  n={len(mine)}")
    wrong = sum((r["wrong"] for r in values), Counter())
    print("misses: " + ", ".join(f"{k} {v}" for k, v in wrong.most_common()))
    mid = {k: statistics.median(r[k] for r in values if r[k] is not None) for k in ("first", "seconds", "usd")}
    print(f"median: first people {mid['first']:.0f} s, done {mid['seconds']:.0f} s, ${mid['usd']:.2f} a search")
    return rows


def main(argv: list[str] | None = None) -> int:
    """python -m evals.scorecard RUN... [--questions tune]: a table per run, then the questions side by side"""
    parser = argparse.ArgumentParser(prog="evals.scorecard")
    parser.add_argument("runs", nargs="+")
    parser.add_argument("--questions", default="tune")
    args = parser.parse_args(argv)
    questions, labels = load(args.questions), read()
    cards = {run: card(run, questions, labels) for run in args.runs}
    print("\ngood people in the first ten" + "".join(f" {run[:14]:>14}" for run in cards))
    for q in questions:
        print(f"{q.id:14}{'':14}" + "".join(f" {c[q.id]['good'] if q.id in c else '-':>14}" for c in cards.values()) + f"  {q.text[:80]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
