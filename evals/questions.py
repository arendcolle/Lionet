"""The gold questions: what an organizer of a real event could have typed, and the invited people who answer it."""
import json
import os
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from evals.taxonomy import Country, Domain, Language, Organizer, Role, Tie, Who
from lionet.config import ROOT


def folder(own: str | None) -> Path:
    """The folder own names, else .claude/eval-local of the main checkout: the data names real people and the repo is
    public, so it stays outside git."""
    if own:
        return Path(own)
    return next((p for p in (ROOT, *ROOT.parents) if (p / ".claude" / "eval-local").is_dir()), ROOT) / ".claude" / "eval-local"


DATA = folder(os.environ.get("LIONET_EVAL_DATA"))
QUESTIONS = DATA / "questions.json"

# tune is for improving the search, held_out only for the final score, customer holds questions a customer typed.
Split = Literal["tune", "held_out", "customer"]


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
    country: Country = Field("not_set", description="where the people asked for should work")
    who: Who = Field("not_set", description="the kind of person asked for")
    language: Language = Field("en", description="the language the question is typed in")
    split: Split
    event: str
    event_pages: list[str]
    invited: list[Invited] = Field(description="invited people who still answer the question today")


def load(which: str = "all", path: Path = QUESTIONS) -> list[Question]:
    """The questions of a split (or "all"), or those whose ids the comma list names; raises
    ValueError when nothing matches."""
    found = [Question.model_validate(q) for q in json.loads(path.read_text())]
    picked = [q for q in found if which in ("all", q.split) or q.id in which.split(",")]
    if not picked:
        raise ValueError(f"no question matches {which!r}")
    return picked
