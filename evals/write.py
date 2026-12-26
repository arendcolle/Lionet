"""Write the questions behind real events: what the organizer could have typed, and which invited people still answer it."""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Literal

from pydantic import BaseModel, Field

from evals import agent
from evals.questions import DATA, Invited
from evals.taxonomy import Role, Tie, Who

PICKED = DATA / "events" / "picked.json"
DRAFTS = DATA / "events" / "drafts"


class Guest(BaseModel):
    name: str
    job_now: str = Field(description="job and workplace today, or unknown")
    place_now: str
    level: Literal["leads", "senior", "early", "unknown"]
    local: bool | None
    tie: str


class Draft(BaseModel):
    short: str
    full: str
    role: Role
    tie: Tie
    who: Who
    place: str = Field(description="the place the question names, empty when none")
    answers: list[Invited]


class Drafts(BaseModel):
    guests: list[Guest]
    questions: list[Draft] = Field(min_length=1, max_length=2)


def main(argv: list[str] | None = None) -> int:
    """python -m evals.write [--model sonnet]: one draft file per event in picked.json that has none yet"""
    parser = argparse.ArgumentParser(prog="evals.write")
    parser.add_argument("--model", default="sonnet")
    args = parser.parse_args(argv)
    DRAFTS.mkdir(exist_ok=True)
    todo = {key: event for key, event in json.loads(PICKED.read_text()).items() if not (DRAFTS / f"{key}.json").exists()}
    with ThreadPoolExecutor(8) as pool:
        jobs = {pool.submit(agent.ask, "question", event, Drafts, args.model, agent.WEB): key for key, event in todo.items()}
        for n, job in enumerate(as_completed(jobs), 1):
            key = jobs[job]
            try:
                drafts, usd = job.result()
                (DRAFTS / f"{key}.json").write_text(drafts.model_dump_json(indent=1))
                print(f"{n}/{len(todo)} {key} ${usd:.2f} {drafts.questions[0].short}", flush=True)
            except Exception as exc:  # noqa: BLE001 one failed event must not lose the others
                print(f"{n}/{len(todo)} {key} failed: {type(exc).__name__}: {exc}"[:300], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
