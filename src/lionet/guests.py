"""Guest lists of events: each guest has a status with its times and, by design, no field for a remark about how they behaved."""
import math
import re
import uuid
from collections import Counter
from datetime import date, datetime

from lionet import geo, parse
from lionet.contracts import (
    Guest,
    GuestChange,
    GuestFacts,
    GuestList,
    GuestStatus,
    Search,
    Suggestion,
    name_key,
)
from lionet.store import Store

KEEP_YEARS = 2
# The statuses a guest can go to from each status; everything else is an undo.
STEPS: dict[GuestStatus, tuple[GuestStatus, ...]] = {
    "to_ask": ("asked",), "asked": ("yes", "no"), "yes": ("came", "no"), "no": (), "came": ()}
AT_TABLE = ("asked", "yes", "came")
MIN_ANSWERS = 5
NEAR_KM = 50.0
# What a shared employer, place or tie adds to the likeness of the words (0 to 1), and what a colleague at the table takes off.
SAME_EMPLOYER, SAME_PLACE, SAME_TIE, COLLEAGUE = 0.2, 0.15, 0.1, 0.5
# A shared phrase is worth naming from this weight on: a word that at most half of the list has.
TELLING = 0.69
# Parts of the check's reason about the check itself, not the person.
REMARK = re.compile(r"\b(not|n't|no|nothing|confirm\w*|reconfirm\w*|recheck\w*|verified|search|status|pages?|list(ed|s|ing)|requir\w*|"
                    r"needed|asked|asks|question|unclear|undated|sources?|titles?|fits?|current|currently|active|still)\b", re.I)
PART = re.compile(r"[,;:()|]|\.\s|\.$")
WORD = re.compile(r"[^\W_]+(?:['’.][^\W_]+)*")
FILLER = parse.FUNCTION_WORDS | parse.GENERIC_WORDS | {name_key(w) for w in """
since now based works work working worked leads leading led heads runs including years year also ex former formerly new
named closed opened launched raised joined spoke speaks speaking talks writes wrote covers directs studies says plus several
january february march april may june july august september october november december first senior
researches webinar webinars profile team staff member recent recently co ltd inc llc corp company firm demo
living lives appeared premiered founded born conference panelist speaker area tie jan feb aug sept oct nov dec u.s
""".split()}
JOINING = {"of", "and", "the", "for", "in", "on", "de", "van"}


def _parts(guest: Guest) -> list[str]:
    """The guest's stored facts and the check's reason in short parts, without the check's remarks about itself."""
    reason = [t for t in PART.split(guest.reason) if t and not REMARK.search(t)]
    return [*reason, *PART.split(guest.role or ""), guest.employer or "", *PART.split(guest.place or "")]


def _words(guest: Guest) -> dict[str, bool]:
    """The words that say what kind of person the guest is, without their own name, each with whether it is written small
    somewhere, as a word that is no name is."""
    own, found = set(name_key(guest.name).split()), {}
    for word in (w for part in _parts(guest) for w in WORD.findall(part)):
        key = name_key(word)
        if len(key) > 1 and not key.isdigit() and key not in FILLER and key not in own:
            found[key] = found.get(key, False) or word.islower()
    return found


def _phrases(guest: Guest, shared: set[str], weight: dict[str, float]) -> list[str]:
    """The telling runs of shared words, as the guest's own facts write them, the heaviest first, none inside another.

    A single word cut out of a longer name, such as Project in Oyster Project, tells nothing and is left out.
    """
    found: dict[str, float] = {}
    for part in _parts(guest):
        words = list(WORD.finditer(part))
        keys = [name_key(w[0]) for w in words]
        at = 0
        while at < len(words):
            end = at
            while end < len(words) and (keys[end] in shared or (end > at and keys[end] in JOINING)):
                end += 1
            while end > at and keys[end - 1] not in shared:
                end -= 1
            around = [w[0] for w in words[max(at - 1, 0):at] + words[end:end + 1]]
            cut_out = end == at + 1 and words[at][0][0].isupper() and any(w[0].isupper() for w in around)
            if end > at and not cut_out:
                # "New" weighs nothing and belongs to the name after it: New York.
                start = at - (at > 0 and words[at - 1][0] == "New")
                found.setdefault(part[words[start].start():words[end - 1].end()], sum(weight[k] for k in keys[at:end] if k in shared))
            at = max(end, at + 1)
    kept: list[str] = []
    for text, heavy in sorted(found.items(), key=lambda f: -f[1]):
        if heavy >= TELLING and not any(set(name_key(text).split()) <= set(name_key(k).split()) for k in kept):
            kept.append(text)
    return kept


def _same(a: str | None, b: str | None) -> bool:
    return bool(a and b and name_key(a) == name_key(b))


def _city(guest: Guest) -> str:
    return (guest.place or "").split(",")[0]


def _near(a: Guest, b: Guest) -> bool:
    if None not in (a.lat, a.lon, b.lat, b.lon):
        return geo.distance_km(a.lat, a.lon, b.lat, b.lon) <= NEAR_KM
    return _same(_city(a), _city(b))


def _namesake(a: Guest, b: Guest) -> bool:
    """Whether one full name holds the other, as two records of one person often do."""
    one, two = sorted((set(name_key(g.name).split()) for g in (a, b)), key=len)
    return a.person_id == b.person_id or len(one) > 1 and one <= two


def _joined(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


class _Likeness:
    """How alike two guests of one list are, by the words of their facts; a word many of them share counts for little."""

    def __init__(self, guests: list[Guest]):
        self.guests, self.words = guests, {g.person_id: _words(g) for g in guests}
        seen = Counter(w for found in self.words.values() for w in found)
        self.weight = {w: math.log(len(guests) / n) for w, n in seen.items()}

    def size(self, words: set[str]) -> float:
        return math.sqrt(sum(self.weight[w] ** 2 for w in words)) or 1.0

    def score(self, before: list[Guest], guest: Guest) -> tuple[float, str]:
        """The likeness of the guest to those who had the place before, and what they share in words, "" for nothing telling.

        A place or tie that more than half of the list shares counts, and is not given as the reason.
        """
        theirs, mine = set().union(*(self.words[b.person_id] for b in before)), set(self.words[guest.person_id])
        shared = theirs & mine
        score = sum(self.weight[w] ** 2 for w in shared) / self.size(theirs) / self.size(mine)
        told, held = [], set()
        near = next((b for b in before if _near(b, guest)), guest)
        one, two = sorted((name_key(_city(g)) for g in (near, guest)), key=len)
        town = f"also in {_city(guest)}" if two.startswith(one) else f"in {_city(guest)}, near {_city(near)}"
        # A tie that only names the town says nothing beside the town.
        tie = guest.tie if name_key(_city(guest)) not in name_key(guest.tie or "") or not guest.place else None
        for alike, add, words in ((lambda a, b: _same(a.employer, b.employer), SAME_EMPLOYER, f"also at {guest.employer}"),
                                  (_near, SAME_PLACE, town),
                                  (lambda a, b: bool(tie) and _same(a.tie, b.tie), SAME_TIE, f"also {(tie or '')[:1].lower()}{(tie or '')[1:]}")):
            if any(alike(b, guest) for b in before):
                score += add
                held |= {k for g in (*before, guest) for k in name_key(f"{words} {g.place}").split()}
                if add == SAME_EMPLOYER or 2 * sum(alike(g, guest) for g in self.guests) <= len(self.guests):
                    told.append(words)
        if named := [f"“{p}”" for p in _phrases(guest, shared - held, self.weight)[:2]]:
            told.append(f"both records say {_joined(named)}")
        return score, ", and ".join([", ".join(told[:-1]), told[-1]]) if len(told) > 1 else "".join(told)


def _before(guests: dict[str, Guest], refusal: Guest) -> list[Guest]:
    """The guest who said no, then those who said no to the same place before them."""
    found = [refusal]
    while (earlier := guests.get(found[-1].in_place_of or "")) and earlier.status == "no" and earlier not in found:
        found.append(earlier)
    return found


def open_refusals(guests: list[Guest]) -> list[Guest]:
    """Those who said no and whose place nobody was asked for since, the latest answer first."""
    replaced = {g.in_place_of for g in guests if g.status != "to_ask"}
    found = [g for g in guests if g.status == "no" and g.person_id not in replaced]
    return sorted(found, key=lambda g: g.history[-1].at.timestamp() if g.history else 0.0, reverse=True)


def left(guests: list[Guest]) -> list[Guest]:
    """Those who can still move up: a "yes" from the check, not asked and not skipped by staff, in list order."""
    return [g for g in guests if g.fit == "yes" and g.status == "to_ask" and not g.skipped]


def suggest(guests: list[Guest], places: int, only: str | None = None) -> list[Suggestion]:
    """Who to ask next and why, one per open place, or more when ask_more says so.

    A place someone said no to goes to the person left who is most like them; the best match over all those places is
    made first. With no likeness, and for a place nobody was asked for, it is the next on the list. Someone whose
    colleague is at the table waits. only limits the choice to one person, whom staff picked themselves.
    """
    asked = [g for g in guests if g.status != "to_ask"]
    pool = [g for g in guests if g.person_id == only and g.status == "to_ask"] if only else [
        g for g in left(guests) if not any(_namesake(g, a) for a in asked)]
    table = [g for g in guests if g.status in AT_TABLE]
    wanted = max(places - len(table), ask_more(guests, places)[0] or 0, 1 if only else 0)
    by_id, likeness = {g.person_id: g for g in guests}, _Likeness(guests)
    number = {g.person_id: n for n, g in enumerate([g for g in guests if g.fit == "yes"], 1)}
    waiting: list[Guest | None] = open_refusals(guests)[:wanted]
    waiting += [None] * (wanted - len(waiting))
    found = []
    while waiting and pool:
        rows = []
        for place, guest in ((p, g) for p in waiting for g in pool):
            mate = next((t for t in table if _same(t.employer, guest.employer)), None)
            score, told = likeness.score(_before(by_id, place), guest) if place else (0.0, "")
            rows.append((bool(told), (score if told else 0.0) - (COLLEAGUE if mate else 0.0), -guest.rank, place, guest, told, mate))
        _, _, _, place, guest, told, mate = max(rows, key=lambda r: r[:3])
        names = _joined([b.name for b in _before(by_id, place)]) if place else ""
        if only:
            why = "Picked by staff" + (f" in place of {names}" if place else "") + (f": {told}" if told else "")
        elif place:
            why = f"Closest to {names}: {told}" if told else f"Nobody left stands out as like {names}, so this is the next on the list"
        else:
            why = f"Number {number[guest.person_id]} of the {len(number)} people who fit"
        why += f", but {mate.name} of the same employer {'is suggested too' if mate.status == 'to_ask' else 'was asked already'}" if mate else ""
        found.append(Suggestion(guest=guest, instead=place, why=f"{why}.", close=bool(told)))
        waiting.remove(place)
        pool = [g for g in pool if not _namesake(g, guest)]
        table.append(guest)
    return found


def ask_more(guests: list[Guest], places: int) -> tuple[int | None, str]:
    """How many more people to ask to fill the places, None while that is unknown, and the line that says so.

    It takes the share of yes among this event's own answers, and no number from elsewhere.
    """
    count = Counter(g.status for g in guests)
    yes, no, open_ = count["yes"] + count["came"], count["no"], count["asked"]
    if yes >= places:
        return 0, "Every place is filled." + (f" {yes - places} more said yes than there are places." if yes > places else "")
    if yes + no < MIN_ANSWERS:
        return None, (f"Too early to say how many more to ask: {yes + no} of the {MIN_ANSWERS} answers Lionet needs for that "
                      f"{'is' if yes + no == 1 else 'are'} in.")
    rests = f"{yes} of {yes + no} answers so far were yes, {open_} still to come, {places - yes} of {places} places not filled."
    if not yes:
        return None, f"Lionet cannot say how many more to ask, because nobody said yes yet: {rests}"
    more = max(-(-(places - yes) * (yes + no) // yes) - open_, 0)
    if not more:
        return 0, f"No need to ask more people now: {rests}"
    return more, f"Ask {more} more {'person' if more == 1 else 'people'}: {rests}"


def more_like(question: str, guests: list[Guest], refusal: Guest | None) -> str:
    """The question of a new search for more people like the one who said no: their role, field and place, never a name.

    The field is in words that the check writes small and uses for at least one other person on the list. Without a
    refusal it asks for other people than before.
    """
    if refusal is None:
        return question.rstrip(" ?.") + ", other people than before"
    likeness, role = _Likeness(guests), re.split(r"[,;(|]| of | at | for ", refusal.role or "")[0].strip()
    others = set().union(*(likeness.words[g.person_id] for g in guests if g.person_id != refusal.person_id))
    field = {w for w, small in likeness.words[refusal.person_id].items() if small} & others
    field -= set(name_key(f"{role} {refusal.place or ''}").split())
    place = f"in {refusal.place}" if refusal.place else ""
    # One word alone is too thin to search on.
    phrases = [p for p in _phrases(refusal, field, likeness.weight) if len(field & set(name_key(p).split())) > 1][:2]
    kind = [x for x in (role, *phrases, place) if x]
    return question.rstrip(" ?.") + (f", ideally {', '.join(kind)}" if kind else ", other people than before")


def keep_date(day: date) -> date:
    """The day KEEP_YEARS after the event, 28 February for a 29th."""
    try:
        return day.replace(year=day.year + KEEP_YEARS)
    except ValueError:
        return day.replace(year=day.year + KEEP_YEARS, day=28)


def create(store: Store, *, title: str, day: date, places: int, search_id: str, people: list[GuestFacts], now: datetime,
           keep_until: date | None = None) -> GuestList:
    """Store the event with everyone the check looked at, nobody asked yet."""
    found = GuestList(id=str(uuid.uuid4()), title=title, day=day, places=places, search_id=search_id, created_at=now,
                      keep_until=keep_until or keep_date(day))
    with store.tx():
        store.add_guest_list(found)
        store.add_guests(found.id, people)
    return found


def purge(store: Store, today: date) -> int:
    """Delete every event past its end date; returns how many."""
    return store.delete_guest_lists_past(today)


def load(store: Store, list_id: str, today: date) -> tuple[GuestList, list[Guest]] | None:
    """The event with its guests in list order; None for an unknown one and for one past its end date, which is deleted."""
    purge(store, today)
    found = store.get_guest_list(list_id)
    return (found, store.guests_of(list_id)) if found else None


def every(store: Store, today: date) -> list[tuple[GuestList, list[Guest]]]:
    """Every event with its guests, the latest first, after the ones past their end date are deleted."""
    purge(store, today)
    return [(found, store.guests_of(found.id)) for found in store.guest_lists()]


def delete(store: Store, list_id: str) -> None:
    """Delete the event with its guests' statuses and history; the people stay in the searches that found them."""
    store.delete_guest_list(list_id)


def link_search(store: Store, list_id: str, search_id: str) -> None:
    """Note that staff started this search to find more people for the event."""
    store.add_guest_search(list_id, search_id)


def searches(store: Store, list_id: str) -> list[Search]:
    return store.guest_searches(list_id)


def of_search(store: Store, search_id: str) -> GuestList | None:
    """The event a further search was started for."""
    return store.guest_list_of(search_id)


def fresh(store: Store, guests: list[Guest], people: list[GuestFacts]) -> list[GuestFacts]:
    """The people who are not among the guests yet, by record or by name."""
    known, held = set(store.canonical_ids([g.person_id for g in guests]).values()), {name_key(g.name) for g in guests}
    whole = store.canonical_ids([p.person_id for p in people])
    names = {i: name_key(p.display_name) for i, p in store.get_persons(list(set(whole.values()))).items()}
    return [p for p in people if whole[p.person_id] not in known and names[whole[p.person_id]] not in held]


def add_people(store: Store, list_id: str, people: list[GuestFacts]) -> int:
    """Add the fresh people of a further search behind the guests there are; returns how many came in."""
    with store.tx():
        guests = store.guests_of(list_id)
        new, last = fresh(store, guests, people), max((g.rank for g in guests), default=0)
        store.add_guests(list_id, [p.model_copy(update={"rank": last + n}) for n, p in enumerate(new, 1)])
    return len(new)


def mark(store: Store, list_id: str, person_id: str, status: GuestStatus, now: datetime) -> bool:
    """Give the guest the status and store when; False, and nothing changed, when they cannot go there from where they are.

    An asked guest keeps whose place it was for and why, in the words of suggest.
    """
    with store.tx():
        found, guests = store.get_guest_list(list_id), store.guests_of(list_id)
        guest = next((g for g in guests if g.person_id == person_id), None)
        if found is None or guest is None or status not in STEPS[guest.status]:
            return False
        instead, chosen = guest.in_place_of, guest.chosen
        if status == "asked":
            mine = [s for s in suggest(guests, found.places) if s.guest.person_id == person_id]
            pick = (mine or suggest(guests, found.places, only=person_id))[0]
            instead, chosen = pick.instead.person_id if pick.instead else None, pick.why
        store.set_guest(list_id, person_id, status, instead, chosen)
        store.add_guest_change(list_id, GuestChange(id=str(uuid.uuid4()), person_id=person_id, at=now, before=guest.status, after=status))
        return True


def undo(store: Store, list_id: str, change_id: str, now: datetime) -> bool:
    """Take back a guest's last change of status; False, and nothing changed, for any other change."""
    with store.tx():
        guest = next((g for g in store.guests_of(list_id) if g.history and g.history[-1].id == change_id), None)
        if guest is None:
            return False
        before = guest.history[-1].before
        fresh = before == "to_ask"
        store.set_guest(list_id, guest.person_id, before, None if fresh else guest.in_place_of, None if fresh else guest.chosen)
        store.undo_guest_change(change_id, now)
        return True


def asked_before(store: Store, person_ids: list[str], today: date, but: str | None = None) -> str | None:
    """The last other event the person was asked for and what they answered, in one line, or None; but is the list to leave out."""
    found = [a for a in store.asked_before(person_ids, today) if a.list_id != but]
    if not found:
        return None
    last, more = found[0], len(found) - 1
    answer = {"yes": "said yes", "no": "said no", "came": "came"}.get(last.status, "no answer yet" if last.day >= today else "no answer")
    month = f"{last.day:%B}" if last.day.year == today.year else f"{last.day:%B %Y}"
    return f"Asked for “{last.title}” in {month}, {answer}" + (f", and for {more} other {'event' if more == 1 else 'events'}" if more else "")
