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
                     "a named partner or sponsor of the event, and the local partner's page prints the names more often than "
                     "its own site. Look also at state visits, at missions with a day programme, at Belgian guest-of-honour "
                     "years, pavilions and festivals, and at press releases. Say be_delegation for each",
    "other_delegation": "embassies, consulates, cultural institutes, trade offices and chambers of commerce of a third country "
                        "in that country, so neither of Belgium nor of the country itself",
}
# Where to look first for events of Belgian bodies, which rarely print names on their own site.
BELGIAN_LEADS = {
    "france": "the state visit of October 2024 and its day programmes, the Fondation Biermans-Lapôtre in Paris, economic missions of "
              "Flanders and Wallonia, the Centre Wallonie-Bruxelles, festivals and fairs with Flemish guests",
    "uk": "Flanders House London, the Belgo-British conference, the embassy's pitch series, Belgium House at SXSW London, the "
          "Belgian-Luxembourg chamber of commerce, Flemish guests at design, film and book festivals",
    "germany": "the Flemish representation in Berlin, the embassy in Berlin, AHK debelux, Belgian-German energy and port meetings, "
               "Flemish guests at book fairs, film festivals and design weeks",
    "netherlands": "de Brakke Grond in Amsterdam, deBuren, the Flemish delegation in The Hague, the Dutch-Belgian chamber of "
                   "commerce, the Taalunie, the North Sea Port and Vlaams-Nederlandse Delta meetings",
    "south": "the Academia Belgica in Rome, the Belgian pavilions at the Venice Biennales, Belgium is Design in Milan, the Flemish "
             "delegations in Madrid and Rome, the Belgian chambers of commerce in Spain, Italy and Portugal, royal visits",
    "central": "the Flemish delegations in Vienna, Geneva and Warsaw, the Belgian Business Chamber in Poland, the embassies in Vienna, "
               "Bern, Warsaw and Prague, side events at the UN in Geneva, festivals with Flemish guests",
    "africa": "the Flemish delegation in Pretoria, G-STIC 2025 in Pretoria, projects of Flanders and VLIR-UOS with South African "
              "universities, the embassy in Pretoria, arts festivals with Flemish guests",
    "asia": "the Belgian economic mission to India in March 2025, the Belgian pavilion at Expo 2025 Osaka, imec forums in Japan, the "
            "Belgian-Luxembourg chambers of commerce in Japan, Korea and Singapore, the embassies, festivals with Flemish guests",
}


class Found(BaseModel):
    events: list[Event]


def request_of(name: str, count: int) -> dict:
    """What a cell asks for: <domain>-<group> in or about the United States, or <country>-<domain>-<organizer type>."""
    *country, domain, group = name.split("-")
    asked = {"subject": f"{domain}: {DOMAINS[domain]}", "events": count}
    if not country:
        return asked | {"organizers": GROUPS[group]}
    asked |= {"organizers": f"{group}: {ABROAD.get(group, ORGANIZERS[group])}", "works_in": COUNTRIES[country[0]]}
    return asked | {"look_first": BELGIAN_LEADS[country[0]]} if group == "be_delegation" else asked


def cell(name: str, count: int, model: str = "sonnet", rounds: int = 2) -> str:
    """Collect count events for one cell, send the checker's problems back once, and write the events that pass."""
    request = request_of(name, count)
    good, usd = [], 0.0
    for _ in range(rounds):
        found, cost = agent.ask("collect", request, Found, model, agent.WEB, timeout_s=1500)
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
    """python -m evals.collect visual-other france-health-be_delegation [--events 6] [--model opus]"""
    parser = argparse.ArgumentParser(prog="evals.collect")
    parser.add_argument("cells", nargs="+", help="<domain>-<group>, group one of belgian, foreign, other; or "
                                                  "<country>-<domain>-<organizer type>")
    parser.add_argument("--events", type=int, default=6)
    parser.add_argument("--model", default="sonnet")
    args = parser.parse_args(argv)
    with ThreadPoolExecutor(8) as pool:
        jobs = {pool.submit(cell, c, args.events, args.model): c for c in args.cells}
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                print(f"{n}/{len(jobs)} {job.result()}", flush=True)
            except Exception as exc:  # noqa: BLE001 one failed cell must not lose the others
                print(f"{n}/{len(jobs)} {jobs[job]} failed: {type(exc).__name__}: {exc}"[:300], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
