"""Find real events for a subject and a kind of organizer, and keep those whose names are on their own pages."""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed

from pydantic import BaseModel

from evals import agent
from evals.events import Event, check
from evals.questions import DATA
from evals.taxonomy import COUNTRIES, DOMAINS, ORGANIZERS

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

# The organizer types that need more than their taxonomy line when the events are in one country.
ABROAD = {
    "be_delegation": "Flemish or Belgian bodies in that country: the Flemish government's delegation, Flanders Investment & Trade, "
                     "VISITFLANDERS, the Belgian embassy or a consulate, a Belgian economic or trade mission, a chamber of "
                     "commerce with Belgium, a Belgian or Flemish cultural house, club or alumni chapter. The body can also be "
                     "a named partner of the event. Say be_delegation for each",
    "other_delegation": "embassies, consulates, cultural institutes, trade offices and chambers of commerce of a third country "
                        "in that country, so neither of Belgium nor of the country itself",
}


class Found(BaseModel):
    events: list[Event]


def request_of(name: str, count: int) -> dict:
    """What a cell asks for: <domain>-<group> in or about the United States, or <country>-<domain>-<organizer type>."""
    *country, domain, group = name.split("-")
    asked = {"subject": f"{domain}: {DOMAINS[domain]}", "events": count}
    if not country:
        return asked | {"organizers": GROUPS[group]}
    return asked | {"organizers": f"{group}: {ABROAD.get(group, ORGANIZERS[group])}", "works_in": COUNTRIES[country[0]]}


def cell(name: str, count: int, rounds: int = 2) -> str:
    """Collect count events for one cell, send the checker's problems back once, and write the events that pass."""
    request = request_of(name, count)
    good, usd = [], 0.0
    for _ in range(rounds):
        found, cost = agent.ask("collect", request, Found, "sonnet", agent.WEB, timeout_s=1500)
        usd += cost
        raw = [e.model_dump(mode="json") for e in found.events]
        good, problems = check(raw)
        if not problems:
            break
        request |= {"your_earlier_answer": raw, "problems": problems}
    GOOD.mkdir(parents=True, exist_ok=True)
    (GOOD / f"{name}.json").write_text(
        json.dumps([e.model_dump(mode="json") for e in good], indent=1, ensure_ascii=False))
    return f"{name}: {len(good)} events, {sum(len(e.people) for e in good)} people, ${usd:.2f}"


def main(argv: list[str] | None = None) -> int:
    """python -m evals.collect visual-other france-health-be_delegation [--events 6]"""
    parser = argparse.ArgumentParser(prog="evals.collect")
    parser.add_argument("cells", nargs="+", help="<domain>-<group>, group one of belgian, foreign, other; or "
                                                  "<country>-<domain>-<organizer type>")
    parser.add_argument("--events", type=int, default=6)
    args = parser.parse_args(argv)
    with ThreadPoolExecutor(8) as pool:
        jobs = {pool.submit(cell, c, args.events): c for c in args.cells}
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                print(f"{n}/{len(jobs)} {job.result()}", flush=True)
            except Exception as exc:  # noqa: BLE001 one failed cell must not lose the others
                print(f"{n}/{len(jobs)} {jobs[job]} failed: {type(exc).__name__}: {exc}"[:300], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
