"""Real events with the people who were invited, each name checked on the event's own pages."""
import argparse
import json
import logging
import sys
import tempfile
from datetime import date
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, ValidationError

from evals.taxonomy import Domain, Organizer, Role
from lionet import config, net, pageread
from lionet.contracts import clean_name, name_key
from lionet.store import Store
from lionet.steps import StepContext
from lionet.worker import new_id, now

OLDEST = date(2024, 9, 1)
MIN_PEOPLE = 3


class Invitee(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=4)
    job: str = Field(min_length=3, description="job title and employer as the event page or bio gives them")
    role: Role
    base: str = Field(description="city and state or country where the person works; empty when unknown")
    tie: str = Field(description="the person's own link to the organizer's country, empty when none is known")
    local: bool | None = Field(description="works in the event's metropolitan area; null when unknown")


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    date: date
    city: str
    country: str
    organizer: str
    organizer_type: Organizer
    guest_country: str = Field(description="the country or region the organizer represents; empty when none")
    domain: Domain
    subject: str = Field(min_length=8, description="what the event was about, in one plain sentence")
    pages: list[HttpUrl] = Field(min_length=1, max_length=4, description="pages that print the names")
    people: list[Invitee] = Field(min_length=MIN_PEOPLE)


def on_page(name: str, text: str) -> bool:
    """Whether the text prints the name: all its words in order, or its first and last word close together."""
    words, want = name_key(text).split(), name_key(clean_name(name)).split()
    if not want:
        return False
    first, last = want[0], want[-1]
    return any(w == first and last in words[i + 1:i + 5] for i, w in enumerate(words)) or (
        any(w == last and first in words[i + 1:i + 3] for i, w in enumerate(words)))


def context(folder: Path) -> StepContext:
    """A context that can read web pages, with its own database in folder and the shared page cache."""
    settings = config.from_env().model_copy(update={"var_dir": folder})
    store = Store(settings.db_path)
    store.migrate()
    return StepContext(search_id="evals", store=store, llm=None, http=net.Client(settings), now=now, new_id=new_id,
                       log=logging.getLogger("evals"), settings=settings)


def check(path: Path) -> tuple[list[Event], list[str]]:
    """The events of the file that pass, with only the people found on a page, and one line per problem."""
    problems, good = [], []
    raw = json.loads(path.read_text())
    if not isinstance(raw, list):
        return [], ["the file must hold a JSON list of events"]
    events = []
    for n, item in enumerate(raw, 1):
        try:
            events.append(Event.model_validate(item))
        except ValidationError as exc:
            problems += [f"event {n}: {'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()]
    with tempfile.TemporaryDirectory() as folder:
        ctx = context(Path(folder))
        urls = list(dict.fromkeys(str(u) for e in events for u in e.pages))
        reads = {r.url: r for r in pageread.read_all(ctx, urls)} if urls else {}
    for event in events:
        if event.date < OLDEST:
            problems.append(f"{event.title}: {event.date} is before {OLDEST}")
            continue
        texts = []
        for url in map(str, event.pages):
            read = reads.get(url)
            if read is None or read.failed or not read.text:
                problems.append(f"{event.title}: could not read {url}: {read.failed if read else 'no answer'}")
            else:
                texts.append(read.text)
        missing = [p.name for p in event.people if not any(on_page(p.name, t) for t in texts)]
        problems += [f"{event.title}: {name} is on none of the pages that could be read" for name in missing]
        people = [p for p in event.people if p.name not in missing]
        if len(people) >= MIN_PEOPLE:
            good.append(event.model_copy(update={"people": people}))
    return good, problems


def main(argv: list[str] | None = None) -> int:
    """python -m evals.events FILE [--out FILE]: print the problems and how many events pass; write those with --out."""
    parser = argparse.ArgumentParser(prog="evals.events")
    parser.add_argument("file", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    good, problems = check(args.file)
    print("\n".join(problems))
    print(f"{len(good)} events pass with {sum(len(e.people) for e in good)} people")
    if args.out:
        args.out.write_text(json.dumps([e.model_dump(mode="json") for e in good], indent=1, ensure_ascii=False))
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(main())
