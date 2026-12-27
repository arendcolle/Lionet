import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

text = (Path(__file__).parent / "event.json").read_text(encoding="utf-8")
d = json.loads(text)
people = d["people"]
ids = {p["id"] for p in people}
colleagues = {c["id"] for c in d["colleagues"]}
kinds = {s["kind"]: s["count"] for s in d["seats"]}
by_id = {p["id"]: p for p in people}

assert d["event"]["places"] == sum(kinds.values()) == 12
assert kinds == {"port_leader": 3, "wind_developer": 3, "researcher": 2, "public_official": 2, "press": 1, "artist_writer": 1}
assert len(d["event"]["understood"]) in (4, 5)
assert (len(people), len(ids), len(colleagues), len(d["past_events"])) == (34, 34, 4, 5)
assert len({e["id"] for e in d["past_events"]}) == 5
assert (len(d["old_list"]), len(d["old_list_check"]), len(d["progress"])) == (20, 20, 10)
assert [r["row"] for r in d["old_list"]] == [c["row"] for c in d["old_list_check"]]
assert Counter(p["verdict"] for p in people) == {"yes": 22, "partly": 8, "no": 4}
assert sum(bool(p["link"]) for p in people) == 11
assert sum(bool(p["known"]) for p in people) == 8
assert sum(r["name"] in {p["name"] for p in people} or r["name"] == "Pimentel Declan" for r in d["old_list"]) == 8
assert sum(c["state"] == "right" for c in d["old_list_check"]) == 9
yes = Counter(p["kind"] for p in people if p["verdict"] == "yes")
spare = {"press": 1, "artist_writer": 1}
for kind, seats in kinds.items():
    assert yes[kind] >= seats + spare.get(kind, 2), kind
for p in people:
    assert p["kind"] in kinds and 2 <= len(p["facts"]) <= 4 and len(p["history"]) <= 3, p["id"]
    assert len(p["reason"].split()) <= 20 and len((p["link"] or "").split()) <= 12, p["id"]
    assert all(8 <= len(f["quote"].split()) <= 25 for f in p["facts"]), p["id"]
    assert all(f["state"] in ("confirmed", "one source", "not confirmed") for f in p["facts"]), p["id"]
    assert 9 <= p["found_at"] <= 165, p["id"]
    assert not p["known"] or p["known"]["by"] in colleagues, p["id"]
    assert not p["replaces"] or by_id[p["replaces"]]["kind"] == p["kind"], p["id"]
    assert all(h["event"] in {e["title"] for e in d["past_events"]} for h in p["history"]), p["id"]
assert sum(p["found_at"] < 30 for p in people) >= 10
assert all(c["replacement"] is None or c["replacement"] in ids for c in d["old_list_check"])
urls = re.findall(r'https?://[^"\s]+', text)
emails = [r["email"].split("@")[1] for r in d["old_list"] if r["email"]]
hosts = [urlparse(u).hostname for u in urls] + emails
assert all(re.search(r"(^|\.)example\.(org|com|net)$", h) for h in hosts)
assert "\u2014" not in text and "\\u2014" not in text
print(f"OK: {len(people)} people, yes per kind {dict(yes)}, {len(urls)} links, {len(emails)} addresses")
