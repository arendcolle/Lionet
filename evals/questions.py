"""The gold questions: what an organizer of a real event could have typed, and the invited people who answer it."""
import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from evals.taxonomy import Domain, Organizer, Role, Tie
from lionet.config import ROOT

# The evaluation data names real people and the repo is public, so it stays in the main checkout, outside git.
DATA = next((p for p in (ROOT, *ROOT.parents) if (p / ".claude" / "eval-local").is_dir()), ROOT) / ".claude" / "eval-local"
QUESTIONS = DATA / "questions.json"

Split = Literal["tune", "held_out"]


class Invited(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    job_now: str = Field(description="what the person does today and where")


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z]+-\d\d$")
    text: str = Field(min_length=10)
    domain: Domain
    role: Role
    organizer: Organizer
    tie: Tie
    split: Split
    event: str
    event_pages: list[str]
    invited: list[Invited] = Field(min_length=1, description="invited people who still answer the question today")


def load(which: str = "all", path: Path = QUESTIONS) -> list[Question]:
    """The questions of a split ("tune", "held_out" or "all"), or those whose ids the comma list names; raises
    ValueError when nothing matches."""
    found = [Question.model_validate(q) for q in json.loads(path.read_text())]
    picked = [q for q in found if which in ("all", q.split) or q.id in which.split(",")]
    if not picked:
        raise ValueError(f"no question matches {which!r}")
    return picked
