"""The Check a list router: paste or upload a guest list, follow its check row by row, refuse a correction, download it."""
from contextlib import AbstractContextManager
from urllib.parse import parse_qs, urlsplit

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from lionet import guestlists, importer, listcheck
from lionet.contracts import GuestList, ListRow
from lionet.present import days_ago, plural
from lionet.store import Store
from lionet.web.html import Safe, h, page, tag
from lionet.web.parts import upload_form
from lionet.web.requests import store_of, worker_of
from lionet.web.staff import NO_FILE, capped_body, uploaded_file
from lionet.worker import now

router = APIRouter()
HEAD = [h.link(rel="stylesheet", href="/static/checklist.css"), h.script(src="/static/checklist.js", defer=True)]
PASTED = "Pasted list"
RECENT = 10
EXAMPLE = "Name\tJob title\tOrganisation\tCity"
NOTHING = "Paste the rows of your list, with the column names in the first row."
# The states a user can refuse, with the words on the button.
REFUSE = {"changed": "Keep what I had", "left": "Ignore this", "died": "Ignore this", "twice": "Not the same person"}


def form_page(checked: list[tuple[GuestList, int]], error: str | None = None, text: str = "", file_error: str | None = None) -> str:
    """The page to paste or upload a list on, with what Lionet sends out and the lists checked before,
    each with its number of people."""
    today = now().astimezone().date()
    earlier = [h.li(h.a(found.name, href=f"/check-list/{found.id}", class_="text-body"),
                    h.span(f"{plural(people, 'person', 'people')} · {days_ago(found.created_at, today)}",
                           class_="lionet-recent__meta text-meta"))
               for found, people in checked]
    return page("Check a list", h.main(h.div(
        h.h1("Check a list", class_="lionet-page__title text-title"),
        h.p("Paste your guest list and Lionet looks up every person on the web: who is still in the job, who moved, who left. "
            "You download the list with the corrections in it. 30 people take about 2 minutes.",
            class_="lionet-page__lead text-body"),
        h.form(
            h.div(
                h.label("Your list", class_="lionet-field__label text-strong", for_="list"),
                h.p("Copy the rows in Excel, with the column names, and paste them here.", class_="lionet-field__hint text-small",
                    id="list-hint"),
                h.textarea(text, class_="lionet-input lionet-paste text-small", id="list", name="list", rows="8",
                           placeholder=EXAMPLE, spellcheck="false", aria_describedby="list-hint list-error" if error else "list-hint",
                           aria_invalid="true" if error else None),
                h.p(error, class_="lionet-error text-small", id="list-error") if error else None,
                class_="lionet-field lionet-field--wide",
            ),
            h.button("Check this list", class_="lionet-btn lionet-btn--dark text-control"),
            method="post", action="/check-list",
        ),
        h.h2("Or upload a file", class_="lionet-section text-label"),
        upload_form(file_error, "/check-list"),
        h.h2("What Lionet sends out", class_="lionet-section text-label"),
        h.p("The name, job title, organisation and place of each person go to an AI model that searches the web. "
            "Email addresses and all other columns stay in Lionet.", class_="lionet-note text-small"),
        [h.h2("Lists you checked", class_="lionet-section text-label"), h.ul(earlier, class_="lionet-recent")] if earlier else None,
        class_="lionet-column"), class_="lionet-page"), extra_head=HEAD)


def is_running(store: Store, list_id: str) -> bool:
    job = listcheck.latest(store, list_id)
    return job is not None and job.status in ("queued", "running")


def progress(rows: list[ListRow], running: bool) -> str:
    return f"{sum(r.result is not None for r in rows)} {'running' if running else 'done'}"


def cell(row: ListRow, column: int) -> Safe:
    """A cell of the list: its value, or the old value struck through beside the new one."""
    fix = next((f for f in row.result.corrections if f.column == column), None) if row.result and not row.refused else None
    if fix is None:
        return h.td(row.cells[column], class_="lionet-table__text text-meta")
    return h.td([tag("del", fix.old), " "] if fix.old else None, h.ins(fix.new) if fix.new else None,
                class_="lionet-table__text text-meta")


def refuse_form(list_id: str, row: ListRow) -> Safe | None:
    label = "Undo" if row.refused else REFUSE.get(row.result.state)
    action = f"/check-list/{list_id}/rows/{row.n}/{'undo' if row.refused else 'refuse'}"
    return h.form(h.button(label, class_="lionet-link text-small"), method="post", action=action) if label else None


def found_cell(list_id: str, row: ListRow, running: bool) -> Safe:
    """What the check says about the row in words, one sentence and the button that refuses it."""
    if row.result is None:
        return h.td("Checking…" if running else "Not checked", class_="lionet-table__text lionet-verdict lionet-verdict--open text-meta")
    state = "refused" if row.refused else row.result.state
    return h.td(h.span(listcheck.verdict(row).capitalize(), class_=f"lionet-verdict lionet-verdict--{state} text-meta-strong"),
                h.p(row.result.sentence, class_="lionet-verdict__why text-small") if row.result.sentence and not row.refused else None,
                refuse_form(list_id, row), class_="lionet-table__text")


def source_cell(row: ListRow) -> Safe:
    """The page as a link in the words of its site, with its date."""
    if row.result is None or not row.result.page or row.refused:
        return h.td()
    host = urlsplit(row.result.page).netloc.removeprefix("www.")
    return h.td(h.a(host, href=row.result.page, target="_blank", rel="noopener noreferrer", class_="text-meta"),
                h.p(row.result.page_date or "no date", class_="lionet-verdict__why text-small"))


def list_block(found: GuestList, rows: list[ListRow], running: bool) -> Safe:
    """The part of the page that follows the check: how far it is, what it found so far, the download and the table."""
    done = sum(r.result is not None for r in rows)
    path = f"/check-list/{found.id}"
    counts = {}
    for row in rows:
        if row.result:
            counts[listcheck.verdict(row)] = counts.get(listcheck.verdict(row), 0) + 1
    if running:
        top = h.p(h.span(f"{done} of {plural(len(rows), 'person', 'people')} checked", role="status"),
                  h.span(class_="lionet-status__bar"), class_="lionet-status text-strong")
    elif done < len(rows):
        left = len(rows) - done
        top = h.div(h.p(f"The check stopped with {plural(left, 'person', 'people')} left.", class_="text-strong"),
                    h.form(h.button("Check the rest", class_="lionet-btn lionet-btn--quiet text-control"),
                           method="post", action=f"{path}/start"), class_="lionet-status-note")
    else:
        top = h.div(h.a("Download the corrected list", href=f"{path}/list.csv", class_="lionet-btn lionet-btn--dark text-control"),
                    class_="lionet-list__acts")
    cols = listcheck.columns(found.header, [r.cells for r in rows])
    shown = sorted({at for field, at in cols.items() if field != "email"})
    heads = ["Row", *(found.header[i] for i in shown), "What Lionet found", "Source"]
    return h.div(
        top,
        h.p(" · ".join(f"{n} {words}" for words, n in sorted(counts.items(), key=lambda c: -c[1])), class_="lionet-count text-meta")
        if counts else None,
        h.div(h.table(
            h.thead(h.tr([h.th(c, scope="col", class_="text-label") for c in heads])),
            h.tbody([h.tr(h.td(str(r.n), class_="lionet-list__n text-meta"), [cell(r, i) for i in shown],
                          found_cell(found.id, r, running), source_cell(r), id=f"row-{r.n}") for r in rows]),
            class_="lionet-table lionet-list__table"),
            class_="lionet-table-wrap", role="region", aria_label="Your list", tabindex="0"),
        class_="lionet-list", data_status=f"{path}/status", data_rows=f"{path}/rows", data_progress=progress(rows, running),
    )


def lists_of(request: Request) -> AbstractContextManager[guestlists.GuestLists]:
    return guestlists.opened(worker_of(request).settings.var_dir)


def get_list(request: Request, list_id: str) -> tuple[GuestList, list[ListRow], bool]:
    # The status is read first: a row that comes in between shows on the next poll, never as a check that stopped.
    running = is_running(store_of(request), list_id)
    with lists_of(request) as lists:
        found = lists.get(list_id)
        if found is None:
            raise HTTPException(404, "No such list")
        return found, lists.rows(list_id), running


def new_page(request: Request, **said: str) -> str:
    with lists_of(request) as lists:
        return form_page(lists.newest(RECENT), **said)


@router.get("/check-list")
async def new_list(request: Request) -> HTMLResponse:
    return HTMLResponse(new_page(request))


@router.post("/check-list")
async def create_list(request: Request) -> Response:
    """Store the pasted or uploaded list, start its check and go to its page; a list Lionet cannot read stays in the form."""
    body, too_big = await capped_body(request)
    kind = request.headers.get("content-type", "")
    is_file, text, name = kind.startswith("multipart/form-data"), "", PASTED
    try:
        if is_file:
            upload = uploaded_file(kind, body)
            if too_big or upload is None:
                too_long = importer.TOO_BIG.format(file=upload[0] if upload else "This file")
                raise importer.ImportRefused(too_long if too_big else NO_FILE)
            name, text = upload[0], importer.decode(*upload)
        else:
            text = parse_qs(body.decode(errors="replace"), keep_blank_values=True).get("list", [""])[0]
            if not text.strip():
                raise importer.ImportRefused(NOTHING)
        list_id = listcheck.create(worker_of(request), name, text, now)
    except importer.ImportRefused as exc:
        request.state.facts = {"refused": True}
        error = {"file_error": str(exc)} if is_file else {"error": str(exc), "text": text}
        return HTMLResponse(new_page(request, **error), 400)
    return RedirectResponse(f"/check-list/{list_id}", 303)


@router.get("/check-list/{list_id}")
async def show_list(request: Request, list_id: str) -> HTMLResponse:
    found, rows, running = get_list(request, list_id)
    return HTMLResponse(page(found.name, h.main(
        h.p(h.a("Check another list", href="/check-list"), class_="lionet-back text-meta"),
        h.h1(f"{found.name}, {plural(len(rows), 'person', 'people')}", class_="lionet-page__title text-title"),
        list_block(found, rows, running), class_="lionet-page"),
        refresh=5 if running else None, extra_head=HEAD))


@router.get("/check-list/{list_id}/status")
async def list_status(request: Request, list_id: str) -> JSONResponse:
    """How far the check is, as the page's data-progress says it; checklist.js polls it."""
    _, rows, running = get_list(request, list_id)
    return JSONResponse({"progress": progress(rows, running), "running": running})


@router.get("/check-list/{list_id}/rows")
async def list_rows(request: Request, list_id: str) -> HTMLResponse:
    """The table and the lines above it alone, as on the page, for checklist.js to swap in."""
    return HTMLResponse(list_block(*get_list(request, list_id)))


@router.post("/check-list/{list_id}/start")
async def start_list(request: Request, list_id: str) -> RedirectResponse:
    _, _, running = get_list(request, list_id)
    if not running:
        listcheck.start(worker_of(request), list_id)
    return RedirectResponse(f"/check-list/{list_id}", 303)


@router.post("/check-list/{list_id}/rows/{n}/{action}")
async def refuse_row(request: Request, list_id: str, n: int, action: str) -> RedirectResponse:
    """Refuse what the check found for a row, or undo that; a row that is no double after all gets its own check."""
    _, rows, _ = get_list(request, list_id)
    row = next((r for r in rows if r.n == n and r.result), None)
    if row is None or action not in ("refuse", "undo"):
        raise HTTPException(404, "No such row")
    own_check = row.result.state == "twice" and action == "refuse"
    with lists_of(request) as lists:
        if own_check:
            lists.set_result(list_id, n, None)
        else:
            lists.set_refused(list_id, n, action == "refuse")
    if own_check:
        listcheck.start(worker_of(request), list_id)
    return RedirectResponse(f"/check-list/{list_id}#row-{n}", 303)


@router.get("/check-list/{list_id}/list.csv")
async def download_list(request: Request, list_id: str) -> Response:
    found, rows, _ = get_list(request, list_id)
    request.state.facts = {"people": len(rows)}
    return Response(listcheck.csv_text(found, rows), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="checked-list-{now().astimezone().date().isoformat()}.csv"'})
