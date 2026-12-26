"""Profiles lane: a people search by description, read by a model on the whole question. It needs the question alone."""
import re

from lionet.contracts import Considered, LaneHit, LaneIn, LaneName, LaneOut, PickedProfile, PickedProfiles, SearchDescriptions, clean_name
from lionet.lanes import linkedin, web
from lionet.steps import StepContext, as_of, fan_out

name: LaneName = "profiles"
URL = "https://api.parallel.ai/v1beta/findall/entity-search"
USD = 0.005
PER_SEARCH = 20
# People per reading call: small groups side by side answer in about 9 s, one call for all takes over 40 s.
PER_CALL = 10
CHARS = 700
# A profile that hides the surname ("Ann E."), or whose title is a job ("Interior designer at North Wind"): nobody to invite.
NAMELESS = re.compile(r"\s\w\.?$|^\S+$|^[A-Z].*\s(at|of|and|the|[a-z]{7,})(\s|$)")


def search(ctx: StepContext, text: str) -> list[dict]:
    """The profiles for one description: name, url and description each."""
    body = {"entity_type": "people", "objective": text, "match_limit": PER_SEARCH}
    rows = ctx.http.post(URL, body, cost=lambda _: USD).json().get("entities") or []
    return [r for r in rows if r.get("name") and r.get("url") and r.get("description")]


def flat(text: str) -> str:
    return " ".join(text.split())


def who(row: dict) -> str:
    """The person's name: the title of the profile page up to its first dash or bar, without what stands in brackets or
    behind a comma, such as degrees."""
    return clean_name(re.sub(r"\(.*?\)|,.*", " ", re.split(r"\s[-–|]\s", row["name"])[0]))


def merge(lists: list[list[dict]]) -> list[dict]:
    """The LinkedIn profiles of all lists by address, the first of every list before the second of any.

    A profile without a full name is left out, because nobody can address an invitation to it.
    """
    found: dict[str, dict] = {}
    for at in range(max(map(len, lists), default=0)):
        for rows in lists:
            if at < len(rows) and (url := linkedin.profile_address(rows[at].get("url") or "")) and not NAMELESS.search(who(rows[at])):
                found.setdefault(url, rows[at] | {"url": url})
    return list(found.values())


def profile(row: dict, picked: PickedProfile, day: str) -> dict:
    """The picked person as the LinkedIn lane's profile, with only what the profile's own text states."""
    text = flat(row["description"])
    said = {k: v for k in ("role", "employer", "place", "belgium") if (v := flat(getattr(picked, k))) and v.lower() in text.lower()}
    first, _, last = who(row).partition(" ")
    job = {"companyName": said.get("employer"), "position": said.get("role"), "endDate": {"text": "Present"}}
    tie = said.get("belgium")
    if tie == said.get("employer"):
        tie = None
    return {"firstName": first, "lastName": last, "linkedinUrl": row["url"], "_meta": {"scrapedAt": day},
            "headline": said.get("role"), "location": {"linkedinText": said["place"]} if "place" in said else None,
            "experience": [*([job] if "employer" in said else []), *([{"companyName": tie}] if tie and not picked.studied else [])],
            "education": [{"schoolName": tie}] if tie and picked.studied else []}


def people(ctx: StepContext, question: str, rows: list[dict], considered: list[Considered], lane: LaneName = name) -> list[LaneHit]:
    """Let a model pick who fits the question from the profiles, and store the picked with what their own text states.

    One failed reading call leaves the others and adds a note to considered.
    """
    day = as_of(ctx).date().isoformat()

    def read(start: int) -> list[tuple[dict, PickedProfile]]:
        mine = rows[start:start + PER_CALL]
        listed = "\n\n".join(f"{n}. {who(r)}\n{flat(r['description'])[:CHARS]}" for n, r in enumerate(mine, 1))
        given = {"question": question, "today": day, "country": ctx.settings.country, "people": listed}
        answer = ctx.llm.structured("profiles", given, PickedProfiles).value
        return [(mine[p.number - 1], p) for p in answer.people if 1 <= p.number <= len(mine)]

    answers = fan_out(read, range(0, len(rows), PER_CALL), ctx.settings.llm_workers)
    considered += [web.note(f"a reading call failed: {type(a).__name__}: {a}") for a in answers if isinstance(a, Exception)]
    groups = [a for a in answers if not isinstance(a, Exception)]
    picked = [g[at] for at in range(max(map(len, groups), default=0)) for g in groups if at < len(g)]
    return linkedin.people(ctx, [profile(r, p, day) for r, p in picked], considered, lane=lane)


def run(ctx: StepContext, inp: LaneIn) -> LaneOut:
    """Write descriptions of the people wanted, search each, let a model pick from the profiles and store the picked.

    One failed search or reading call leaves the others. Raises what the first search raised when all of them failed.
    """
    if not inp.question:
        return LaneOut(lane=name, query="", total_seen=0, considered=[web.note("no question text")])
    texts = ctx.llm.structured("describe", {"question": inp.question, "country": ctx.settings.country}, SearchDescriptions).value.descriptions
    lists = fan_out(lambda t: search(ctx, t), texts, len(texts))
    if all(isinstance(found, Exception) for found in lists):
        raise lists[0]
    considered = [web.note(f"{t}: {f if isinstance(f, Exception) else f'{len(f)} profiles'}") for t, f in zip(texts, lists)]
    rows = merge([found for found in lists if not isinstance(found, Exception)])
    hits = people(ctx, inp.question, rows, considered)
    ctx.log.info("profiles lane: %d searches, %d profiles, %d people", len(texts), len(rows), len(hits))
    return LaneOut(lane=name, query="; ".join(texts), total_seen=len(rows), hits=hits, considered=considered)
