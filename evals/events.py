"""Real events with the people who were invited, each name checked on the event's own pages."""
import argparse
import json
import sys
import tempfile
from datetime import date
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, ValidationError

from evals.taxonomy import Domain, Organizer, Role
from lionet import config, net, pageread
from lionet.contracts import clean_name, name_key
from lionet.store import Store
from lionet.steps import StepContext, run_step
from lionet.worker import Worker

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


class Pages(BaseModel):
    urls: list[str]


def read_pages(urls: list[str]) -> dict[str, pageread.Read]:
    """Each page as Lionet reads it, with its robots rules and pauses, from a search in a throwaway database."""
    reads: dict[str, pageread.Read] = {}

    def step(ctx: StepContext, inp: Pages) -> Pages:
        reads.update((r.url, r) for r in pageread.read_all(ctx, inp.urls))
        return inp

    with tempfile.TemporaryDirectory() as folder:
        settings = config.from_env().model_copy(update={"var_dir": Path(folder)})
        store = Store(settings.db_path)
        store.migrate()
        worker = Worker(store, settings, None, net.Client(settings))
        worker.execute(worker.create_search("event pages").id, lambda ctx, _: run_step(ctx, "pages", step, Pages(urls=urls)))
        worker.shutdown()
        store.close()
    return reads


def check(raw: list[dict]) -> tuple[list[Event], list[str]]:
    """The events that pass, with only the people found on a page, and one line per problem."""
    problems, good = [], []
    events = []
    for n, item in enumerate(raw, 1):
        try:
            events.append(Event.model_validate(item))
        except ValidationError as exc:
            problems += [f"event {n}: {'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()]
    reads = read_pages(list(dict.fromkeys(str(u) for e in events for u in e.pages)))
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
    good, problems = check(json.loads(args.file.read_text()))
    print("\n".join(problems))
    print(f"{len(good)} events pass with {sum(len(e.people) for e in good)} people")
    if args.out:
        args.out.write_text(json.dumps([e.model_dump(mode="json") for e in good], indent=1, ensure_ascii=False))
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(main())
