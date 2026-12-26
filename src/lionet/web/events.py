"""The events router: every event, the form that makes one from a search, an event's guests and its record to print."""
from collections import Counter
from datetime import date

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from lionet import guests
from lionet.contracts import (
    Guest,
    GuestList,
    GuestStatus,
    Search,
    Suggestion,
)
from lionet.present import checked_people, cut, day_words, plural
from lionet.store import Store
from lionet.web.html import Safe, h, page
from lionet.web.parts import facts_line
from lionet.web.requests import first, form_of, store_of, worker_of
from lionet.worker import now

MAX_TITLE, MAX_PLACES, MAX_QUESTION = 120, 200, 1000
HEAD = [h.link(rel="stylesheet", href="/static/events.css")]
QUIET, DARK, ADD = (f"lionet-btn lionet-btn--{kind} text-control" for kind in ("quiet", "dark", "add"))
WORDS: dict[GuestStatus, str] = {"to_ask": "Not asked", "asked": "Asked", "yes": "Said yes", "no": "Said no", "came": "Came"}
# The button that gives each status, and how it reads for one person.
BUTTONS: dict[GuestStatus, tuple[str, str]] = {
    "asked": ("Mark as asked", "Mark {} as asked"), "yes": ("Said yes", "{} said yes"), "no": ("Said no", "{} said no"),
    "came": ("Came", "{} came")}

router = APIRouter()


def today_of() -> date:
    return now().astimezone().date()


def date_of(day: date) -> str:
    return f"{day.day} {day:%B %Y}"


def job_line(guest: Guest) -> str:
    return facts_line(", ".join(x for x in (guest.role, guest.employer) if x), guest.place)


def source_words(guest: Guest) -> list[object] | None:
    """The source of the person's facts as a link, then its date."""
    if not guest.source:
        return None
    return [h.a(guest.source, href=guest.source_href, class_="lionet-card__source"), f", {guest.source_date}" if guest.source_date else None]


def act(event: GuestList, guest: Guest, status: GuestStatus, style: str = QUIET) -> Safe:
    """The one-click form that gives the guest the status."""
    label, spoken = BUTTONS[status]
    return h.form(h.button(label, type="submit", class_=style, aria_label=spoken.format(guest.name)),
                  method="post", action=f"/events/{event.id}/guests/{guest.person_id}/{status}")


def undo_link(event: GuestList, guest: Guest) -> Safe:
    change = guest.history[-1]
    return h.form(h.button("Undo", type="submit", class_="lionet-link text-small", aria_label=f"Undo: {guest.name}, {WORDS[change.after].lower()}"),
                  method="post", action=f"/events/{event.id}/changes/{change.id}/undo", class_="lionet-guest__undo")


def seats(event: GuestList, rows: list[Guest]) -> Safe:
    """The places as a numbered row of boxes: those who said yes, those who were asked, then the open ones."""
    taken = [g for s in ("came", "yes", "asked") for g in rows if g.status == s][:event.places]
    refused = guests.open_refusals(rows)
    boxes = [(g.status, g.name, WORDS[g.status]) for g in taken]
    boxes += [("open", "Open", f"{refused[n].name} said no" if n < len(refused) else None) for n in range(event.places - len(taken))]
    return h.ol([h.li(h.span(name, class_="lionet-seat__name text-strong"), h.span(note, class_="text-small") if note else None,
                      class_=f"lionet-seat lionet-seat--{kind}") for kind, name, note in boxes],
                class_="lionet-seats", aria_label="Places")


def counts_line(event: GuestList, rows: list[Guest]) -> str:
    count = Counter(g.status for g in rows)
    yes = count["yes"] + count["came"]
    taken = yes + count["asked"]
    return facts_line(f"{yes} of {plural(event.places, 'place', 'places')} filled",
                      f"{count['asked']} asked, no answer yet" if count["asked"] else None,
                      f"{event.places - taken} open" if taken < event.places else None,
                      f"{count['no']} said no" if count["no"] else None, f"{count['came']} came" if count["came"] else None)


def last_change(event: GuestList, rows: list[Guest]) -> Safe:
    """What staff marked last, with its Undo; every form returns here, so the keyboard goes on from this line."""
    last = max((g for g in rows if g.history), key=lambda g: g.history[-1].at, default=None)
    did = "was asked" if last and last.status == "asked" else WORDS[last.status].lower() if last else ""
    words = [h.span(f"Last change: {last.name} {did}."), undo_link(event, last)] if last else None
    return h.div(words, class_="lionet-event__last text-body", id="last", tabindex="-1", role="status")


def guest_card(guest: Guest, top: str | None, why: str | None, buttons: list[Safe], before: str | None) -> Safe:
    """A person with what they do, why they take over a place, the check's reason with its source, an earlier event and
    the buttons."""
    return h.li(
        h.div(
            h.p(top, class_="lionet-guest__top text-small") if top else None,
            h.h3(h.a(guest.name, href=f"/people/{guest.person_id}"), class_="lionet-card__name text-name"),
            h.p(job_line(guest), class_="lionet-card__role text-body") if job_line(guest) else None,
            h.p(why, class_="lionet-guest__why text-body") if why else None,
            h.p(guest.reason, [" · ", source_words(guest)] if guest.source else None, class_="lionet-guest__reason text-body"),
            h.p(before, class_="lionet-guest__before text-meta-strong") if before else None,
            class_="lionet-guest__main"),
        h.div(buttons, class_="lionet-guest__acts"),
        class_="lionet-guest",
    )


def next_block(event: GuestList, found: list[Suggestion], wanted: int, before: dict[str, str | None]) -> Safe | None:
    """Who to ask next, one card per place, and the way to a new search when fewer people are left than wanted."""
    if wanted <= 0:
        return None
    # For a place nobody had, the only reason is the person's own number on the list, so it goes above the name.
    lines = lambda s: (f"For the place of {s.instead.name}", s.why) if s.instead else (s.why.rstrip("."), None)
    short = None
    if len(found) < wanted:
        short = ("Nobody the check said yes to is left on this list." if not found else
                 "This is the last person on the list the check said yes to." if len(found) == 1 else
                 f"These {len(found)} are the last people on the list the check said yes to.")
    return h.section(
        h.h2("Ask next", class_="lionet-section text-title"),
        h.p("Lionet sends nothing. In the invitation, say where you found the person's details.", class_="lionet-note text-small")
        if found else None,
        h.ul([guest_card(s.guest, *lines(s), [act(event, s.guest, "asked", ADD)], before[s.guest.person_id])
              for s in found], class_="lionet-guests") if found else None,
        h.p(short, " ", h.a("Search for more people", href="#more"), class_="lionet-event__short text-body") if short else None,
        class_="lionet-event__next")


def answered_block(event: GuestList, rows: list[Guest], today: date, before: dict[str, str | None]) -> list[Safe]:
    """Everyone who was asked, by answer, each with the buttons for what can happen next and an Undo."""
    blocks, names = [], {g.person_id: g.name for g in rows}
    for title, statuses in (("Waiting for an answer", ("asked",)), ("Said yes", ("yes", "came")), ("Said no", ("no",))):
        mine = [g for g in rows if g.status in statuses]
        if not mine:
            continue
        cards = []
        for g in mine:
            # Nobody came before the day of the event.
            steps = [s for s in guests.STEPS[g.status] if s != "came" or event.day <= today]
            change = g.history[-1]
            place = f"{'' if g.status == 'asked' else ', asked'} in place of {names[g.in_place_of]}" if g.in_place_of else ""
            cards.append(guest_card(g, f"{WORDS[g.status]} on {day_words(change.at)}{place}", g.chosen if g.in_place_of else None,
                                    [*(act(event, g, s) for s in steps), undo_link(event, g)],
                                    before[g.person_id]))
        blocks.append(h.section(h.h2(title, " ", h.span(str(len(mine))), class_="lionet-section text-title"),
                                h.ul(cards, class_="lionet-guests"), class_="lionet-event__answered"))
    return blocks


def others_block(event: GuestList, rows: list[Guest], found: list[Suggestion], before: dict[str, str | None]) -> list[Safe]:
    """The people on the list who are not suggested, closed: staff may ask any of them instead."""
    named = {s.guest.person_id for s in found}
    rest = [g for g in rows if g.status == "to_ask" and g.person_id not in named and not g.skipped]
    blocks = []
    for title, fit in (("Others who fit", "yes"), ("Fit only partly", "partly")):
        if mine := [g for g in rest if g.fit == fit]:
            blocks.append(h.details(
                h.summary(h.span(title, class_="lionet-aside__title"), " ", h.span(str(len(mine)), class_="lionet-aside__count text-meta"),
                          class_="text-body"),
                h.ul([guest_card(g, None, None, [act(event, g, "asked")], before[g.person_id]) for g in mine], class_="lionet-guests"),
                class_="lionet-aside"))
    return blocks


def more_block(store: Store, event: GuestList, rows: list[Guest], question: str, opened: bool, today: date) -> Safe:
    """The form that starts a normal search for more people like the one who said no, and the searches started so far."""
    said_no = guests.open_refusals(rows) or [g for g in rows if g.status == "no"]
    text = guests.more_like(question, rows, said_no[0]) if said_no else guests.more_like(question, rows, None)
    lines = []
    for search in guests.searches(store, event.id):
        state: object = "Searching…" if search.status in ("queued", "running") else "This search stopped"
        if search.status == "done":
            people = checked_people(store, search, today)
            new = guests.fresh(store, rows, people)
            state = h.form(h.button(f"Add {plural(len(new), 'checked person', 'checked people')} to this event", type="submit", class_=QUIET),
                           method="post", action=f"/events/{event.id}/searches/{search.id}/add") if new else (
                "Its people are on this list" if people else "It found nobody new")
        lines.append(h.li(h.a(cut(search.question, 200), href=f"/searches/{search.id}", class_="text-body"), h.div(state, class_="text-meta")))
    return h.details(
        h.summary(h.span("Search for more people", class_="lionet-aside__title"), class_="text-body"),
        h.ul(lines, class_="lionet-event__searches") if lines else None,
        h.form(
            h.label(f"This question asks for people like {said_no[0].name}. Change it if you want." if said_no else
                    "This question asks for other people than those on the list. Change it if you want.",
                    class_="lionet-field__label text-body", for_="question"),
            h.textarea(text[:MAX_QUESTION], id="question", name="question", rows="3", maxlength=str(MAX_QUESTION), required=True,
                       class_="lionet-input text-body"),
            h.button("Search", type="submit", class_=DARK),
            method="post", action=f"/events/{event.id}/searches", class_="lionet-event__more"),
        class_="lionet-aside", id="more", open=opened or bool(lines))


def end_block(event: GuestList) -> Safe:
    """How long the event is kept, and the button that deletes it now."""
    return h.details(
        h.summary(h.span(f"Kept until {date_of(event.keep_until)}, or delete it now", class_="lionet-aside__title"), class_="text-body"),
        h.p("After that day Lionet deletes the event and who was asked, said yes, said no and came. There is no place to write a "
            "remark about a guest.", class_="lionet-note text-body"),
        h.form(h.button("Delete this event now", type="submit", class_=f"{QUIET} lionet-event__delete"),
               h.p("This cannot be undone.", class_="lionet-field__hint text-small"),
               method="post", action=f"/events/{event.id}/delete"),
        class_="lionet-aside")


def event_page(store: Store, event: GuestList, rows: list[Guest]) -> str:
    """The event: its places, how many more to ask, who to ask next, then everyone asked by answer and the others."""
    today, search = today_of(), store.get_search(event.search_id)
    found = guests.suggest(rows, event.places)
    before = {g.person_id: guests.asked_before(store, [g.person_id], today, event.id) for g in rows}
    more, rate = guests.ask_more(rows, event.places)
    wanted = max(event.places - sum(g.status in guests.AT_TABLE for g in rows), more or 0)
    return page(event.title, h.main(
        h.header(h.h1(event.title, class_="lionet-event__title"),
                 h.p(facts_line(date_of(event.day), plural(event.places, "place", "places")), " · ",
                     h.a("Record to print", href=f"/events/{event.id}/record"), class_="text-body"),
                 h.p("From the search ", h.a(f"“{cut(search.question, 160)}”", href=f"/searches/{search.id}"),
                     class_="lionet-event__from text-small"), class_="lionet-event__head"),
        seats(event, rows),
        h.p(counts_line(event, rows), class_="lionet-event__counts text-strong"),
        h.p(rate, class_="lionet-event__rate text-body"),
        last_change(event, rows),
        next_block(event, found, wanted, before),
        answered_block(event, rows, today, before),
        h.div(others_block(event, rows, found, before), more_block(store, event, rows, search.question, len(found) < wanted, today),
              end_block(event), class_="lionet-event__rest"),
        class_="lionet-page lionet-event"), current="events", extra_head=HEAD)


def record_page(store: Store, event: GuestList, rows: list[Guest]) -> str:
    """The event's record on paper: the question, who was asked with why, their answer and the source, then who was not."""
    search, count = store.get_search(event.search_id), Counter(g.status for g in rows)
    asked = sorted((g for g in rows if g.status != "to_ask"), key=lambda g: g.history[0].at)
    facts = [("Event", facts_line(date_of(event.day), plural(event.places, "place", "places"))),
             ("Question", [h.div(s.question) for s in (search, *guests.searches(store, event.id)[::-1])]),
             ("Considered", facts_line(plural(len(rows), "person", "people"), *(
                 f"{sum(g.fit == fit for g in rows)} {words}" for fit, words in
                 (("yes", "fit"), ("partly", "fit partly"), ("no", "did not fit"))))),
             ("Asked", facts_line(str(len(asked)), f"{count['yes'] + count['came']} said yes", f"{count['no']} said no",
                                  f"{count['asked']} no answer", f"{count['came']} came" if count["came"] else None))]
    row = lambda g: h.tr(
        h.th(g.name, h.span(job_line(g), class_="lionet-record__job"), scope="row"),
        h.td([h.div(f"{WORDS[c.after]} {(at := c.at.astimezone()).day} {at:%b %Y}") for c in g.history]),
        h.td(h.div(g.reason), " ", h.div(g.chosen, class_="lionet-record__chosen")),
        h.td(g.source or "No source", h.div(g.source_date) if g.source_date else None))
    rest = [(title, [g for g in rows if g.status == "to_ask" and g.fit == fit]) for title, fit in
            (("Fit, not asked", "yes"), ("Fit partly, not asked", "partly"), ("Did not fit", "no"))]
    return page(f"Record of {event.title}", h.main(
        h.p(h.a(f"Back to {event.title}", href=f"/events/{event.id}"), class_="lionet-back text-meta lionet-record__screen"),
        h.h1(f"Record of {event.title}", class_="lionet-event__title"),
        h.dl([[h.dt(name), h.dd(value)] for name, value in facts], class_="lionet-record__facts"),
        h.table(h.thead(h.tr([h.th(x, scope="col") for x in ("Asked", "Answer", "Why this person", "Source")])),
                h.tbody([row(g) for g in asked]), class_="lionet-record__table")
        if asked else h.p("Nobody was asked yet."),
        [h.section(h.h2(f"{title} ({len(mine)})", class_="lionet-record__heading"),
                   h.ul([h.li(h.strong(g.name), f". {g.reason}", f" {facts_line(g.source, g.source_date)}" if g.source else None) for g in mine],
                        class_="lionet-record__rest")) for title, mine in rest if mine],
        h.p(f"Written by Lionet on {day_words(now())}. Kept until {date_of(event.keep_until)}.", class_="lionet-record__foot"),
        class_="lionet-page lionet-record"), current="events", extra_head=HEAD)


def field(name: str, label: str, value: str, error: str | None, hint: str | None = None, **attrs: str | bool | None) -> Safe:
    """One labelled input with its hint and, when it was refused, the reason."""
    about = " ".join(x for x in (f"{name}-hint" if hint else "", f"{name}-error" if error else "") if x)
    return h.div(h.label(label, class_="lionet-field__label text-strong", for_=name),
                 h.p(hint, class_="lionet-field__hint text-small", id=f"{name}-hint") if hint else None,
                 h.input(id=name, name=name, value=value, class_="lionet-input text-body", aria_invalid="true" if error else None,
                         aria_describedby=about or None, **attrs),
                 h.p(error, class_="lionet-error text-small", id=f"{name}-error") if error else None, class_="lionet-field")


def new_page(search: Search, count: Counter, values: dict[str, str], errors: dict[str, str]) -> str:
    """The form that makes an event from the search; values are what was typed and errors the refused fields."""
    each = lambda name: (values.get(name, ""), errors.get(name))
    return page("Make an event", h.main(h.div(
        h.h1("Make an event", class_="lionet-page__title text-title"),
        h.p(f"From the search “{cut(search.question, 200)}”. {plural(count['yes'], 'person fits', 'people fit')}, "
            f"{count['partly']} only partly.", class_="lionet-page__lead text-body"),
        h.form(field("title", "Title", *each("title"), required=True, maxlength=str(MAX_TITLE), autocomplete="off"),
               field("day", "Date", *each("day"), type="date", required=True),
               field("places", "Number of places", *each("places"), type="number", min="1", max=str(MAX_PLACES), required=True),
               field("keep", "Delete the event after", *each("keep"), type="date",
                     hint="Leave this empty for 24 months after the event."),
               h.button("Make the event", type="submit", class_=DARK), method="post", action=f"/events?search={search.id}"),
        class_="lionet-column"), class_="lionet-page"), current="events", extra_head=HEAD)


def index_page(found: list[tuple[GuestList, list[Guest]]]) -> str:
    """Every event with its counts, under the answers of all events together."""
    count = Counter(g.status for _, rows in found for g in rows)
    yes, asked = count["yes"] + count["came"], sum(count.values()) - count["to_ask"]
    total = facts_line(f"{plural(asked, 'person', 'people')} asked", f"{yes} said yes", f"{count['no']} said no",
                       f"{count['asked']} not answered", f"{count['came']} came" if count["came"] else None)
    rows = h.ul([h.li(h.div(h.a(e.title, href=f"/events/{e.id}", class_="text-name"),
                            h.p(counts_line(e, people), class_="lionet-event__from text-body")),
                      h.span(date_of(e.day), class_="lionet-recent__meta text-meta")) for e, people in found], class_="lionet-recent")
    empty = h.div(h.h2("No events yet", class_="lionet-notice__title text-title"),
                  h.p("Open a finished ", h.a("search", href="/searches"), " and choose Make an event. Its checked people become the "
                      "guest list, and when someone says no the next one moves up.", class_="text-body"), class_="lionet-notice")
    return page("Events", h.main(h.h1("Events ", h.span(str(len(found))) if found else None, class_="lionet-section text-label"),
                                 [h.p(total, class_="lionet-note text-body"), rows] if found else empty, class_="lionet-page"),
                current="events", extra_head=HEAD)


def search_of(request: Request, search_id: str) -> tuple[Search, list]:
    """The search with its checked people; 404 for an unknown one, 400 when nobody in it was checked."""
    store = store_of(request)
    search = store.get_search(search_id)
    if search is None:
        raise HTTPException(404, "No such search")
    if not (people := checked_people(store, search, today_of())):
        raise HTTPException(400, "Nobody in this search was checked, so it cannot become an event. Run the question again first.")
    return search, people


def event_of(request: Request, list_id: str) -> tuple[GuestList, list[Guest]]:
    found = guests.load(store_of(request), list_id, today_of())
    if found is None:
        raise HTTPException(404, "No such event")
    return found


def date_from(text: str) -> date | None:
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


@router.get("/events")
async def index(request: Request) -> HTMLResponse:
    return HTMLResponse(index_page(guests.every(store_of(request), today_of())))


@router.get("/events/new")
async def new(request: Request, search: str = "") -> HTMLResponse:
    found, people = search_of(request, search)
    return HTMLResponse(new_page(found, Counter(p.fit for p in people), {}, {}))


@router.post("/events")
async def create(request: Request, search: str = "") -> Response:
    """Make the event, or show the form again with what was wrong."""
    found, people = search_of(request, search)
    form = await form_of(request)
    values = {name: first(form, name) for name in ("title", "day", "places", "keep")}
    day, keep, places = date_from(values["day"]), date_from(values["keep"]), values["places"]
    count = int(places) if places.isascii() and places.isdigit() and len(places) < 5 else 0
    end = keep or (guests.keep_date(day) if day else None)
    errors = {
        "title": "Give the event a title." if not values["title"] else f"Use at most {MAX_TITLE} characters." if len(values["title"]) > MAX_TITLE else None,
        "day": None if day else "Choose a date.",
        "places": None if 1 <= count <= MAX_PLACES else f"Give a number from 1 to {MAX_PLACES}.",
        "keep": "Choose a date." if values["keep"] and not keep else
                "Choose a day after today and after the event." if day and end <= max(day, today_of()) else None}
    if wrong := {name: text for name, text in errors.items() if text}:
        return HTMLResponse(new_page(found, Counter(p.fit for p in people), values, wrong), 400)
    event = guests.create(store_of(request), title=values["title"], day=day, places=count, search_id=found.id, people=people,
                          now=now(), keep_until=end)
    return RedirectResponse(f"/events/{event.id}", 303)


@router.get("/events/{list_id}")
async def show(request: Request, list_id: str) -> HTMLResponse:
    return HTMLResponse(event_page(store_of(request), *event_of(request, list_id)))


@router.get("/events/{list_id}/record")
async def record(request: Request, list_id: str) -> HTMLResponse:
    return HTMLResponse(record_page(store_of(request), *event_of(request, list_id)))


@router.post("/events/{list_id}/guests/{person_id}/{status}")
async def mark(request: Request, list_id: str, person_id: str, status: str) -> Response:
    """Give a guest a status; one they cannot go to, such as after a second press, changes nothing."""
    event_of(request, list_id)
    if status not in BUTTONS:
        raise HTTPException(404, "No such status")
    guests.mark(store_of(request), list_id, person_id, status, now())
    return RedirectResponse(f"/events/{list_id}#last", 303)


@router.post("/events/{list_id}/changes/{change_id}/undo")
async def undo(request: Request, list_id: str, change_id: str) -> Response:
    event_of(request, list_id)
    guests.undo(store_of(request), list_id, change_id, now())
    return RedirectResponse(f"/events/{list_id}#last", 303)


@router.post("/events/{list_id}/searches")
async def search_more(request: Request, list_id: str) -> Response:
    """Start a normal search for more people, noted with the event, and go to its results."""
    event_of(request, list_id)
    question = first(await form_of(request), "question")[:MAX_QUESTION]
    if not question:
        return RedirectResponse(f"/events/{list_id}#more", 303)
    worker = worker_of(request)
    found = worker.create_search(question)
    guests.link_search(store_of(request), list_id, found.id)
    worker.submit(found.id)
    return RedirectResponse(f"/searches/{found.id}", 303)


@router.post("/events/{list_id}/searches/{search_id}/add")
async def add(request: Request, list_id: str, search_id: str) -> Response:
    """Put the new checked people of one of the event's further searches on its list."""
    store = store_of(request)
    event_of(request, list_id)
    search = next((s for s in guests.searches(store, list_id) if s.id == search_id), None)
    if search is None:
        raise HTTPException(404, "No such search for this event")
    guests.add_people(store, list_id, checked_people(store, search, today_of()))
    return RedirectResponse(f"/events/{list_id}#last", 303)


@router.post("/events/{list_id}/delete")
async def delete(request: Request, list_id: str) -> Response:
    event_of(request, list_id)
    guests.delete(store_of(request), list_id)
    return RedirectResponse("/events", 303)
