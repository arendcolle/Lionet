"""Find real events for a subject and a kind of organizer, and keep those whose names are on their own pages."""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor

from pydantic import BaseModel

from evals import agent
from evals.events import Event, check
from evals.questions import DATA
from evals.taxonomy import DOMAINS

GOOD = DATA / "events" / "good"
GROUPS = {
    "belgian": "be_delegation: the Delegation of Flanders to the USA (Flanders House New York), the Flemish delegations in "
               "Paris, London, Berlin, The Hague, Vienna, Geneva, Madrid, Rome and Pretoria, Flanders Investment & Trade, "
               "VISITFLANDERS, Belgian embassies, consulates, economic missions and chambers of commerce, Belgian clubs, "
               "BAEF, and alumni chapters of Flemish universities abroad",
    "foreign": "other_delegation: another country or region abroad, mostly in the United States, such as the Dutch, French, "
               "German, Swiss, Nordic, Irish, Scottish, Catalan, Quebec, Japanese or Korean consulates and cultural "
               "institutes. Use at least 4 countries",
    "other": "university, association, company or culture: universities and student groups (such as the European Conference "
             "at Harvard), professional associations, think tanks and foundations, companies, incubators and investors, "
             "museums, festivals and libraries. Use at least 3 of these 4 types, mostly in the United States",
}


class Found(BaseModel):
    events: list[Event]


def cell(domain: str, group: str, count: int, rounds: int = 2) -> str:
    """Collect count events for one cell, send the checker's problems back once, and write the events that pass."""
    request = {"subject": f"{domain}: {DOMAINS[domain]}", "organizers": GROUPS[group], "events": count}
    good, usd = [], 0.0
    for _ in range(rounds):
        found, cost = agent.ask("collect", request, Found, "sonnet", agent.WEB, timeout_s=1500)
        usd += cost
        raw = [e.model_dump(mode="json") for e in found.events]
        good, problems = check(raw)
        if not problems:
            break
        request |= {"your_earlier_answer": raw, "problems": problems}
    (GOOD / f"{domain}-{group}.json").write_text(
        json.dumps([e.model_dump(mode="json") for e in good], indent=1, ensure_ascii=False))
    return f"{domain}-{group}: {len(good)} events, {sum(len(e.people) for e in good)} people, ${usd:.2f}"


def main(argv: list[str] | None = None) -> int:
    """python -m evals.collect visual-other society-foreign [--events 6]"""
    parser = argparse.ArgumentParser(prog="evals.collect")
    parser.add_argument("cells", nargs="+", help="<domain>-<group>, group one of belgian, foreign, other")
    parser.add_argument("--events", type=int, default=6)
    args = parser.parse_args(argv)
    with ThreadPoolExecutor(8) as pool:
        for name, job in [(c, pool.submit(cell, *c.split("-"), args.events)) for c in args.cells]:
            try:
                print(job.result(), flush=True)
            except Exception as exc:  # noqa: BLE001 one failed cell must not lose the others
                print(f"{name} failed: {type(exc).__name__}: {exc}"[:300], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
