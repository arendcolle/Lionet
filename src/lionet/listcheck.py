"""Check a guest list a user pastes: read its columns, find the people listed twice, check every other row on the web and
write the list back with the corrections."""
import csv
import io
import logging
import re
from collections import Counter
from collections.abc import Callable
from datetime import datetime
from difflib import SequenceMatcher, get_close_matches
from itertools import pairwise
from typing import NamedTuple
from urllib.parse import urlsplit

from lionet import exporter, guestlists, orgs, pageread
from lionet.contracts import (
    Correction,
    GuestList,
    ListAnswer,
    ListIn,
    ListOut,
    ListRow,
    RowResult,
    Search,
    clean_name,
    name_key,
    normalize,
)
from lionet.importer import ImportRefused
from lionet.steps import StepContext, as_of, fan_out, run_step
from lionet.store import Store
from lionet.worker import Worker, new_id

log = logging.getLogger("lionet.step")
TASK = "listcheck"
JOB = "lionet-list"
# Each check is a model session of its own, and a search running beside it needs sessions too.
WORKERS = 6
MAX_ROWS = 300
MAX_CELL = 300
# The column names Lionet reads, in English, Dutch and French, the most telling one first.
ALIASES = {
    "first": ("first name", "firstname", "given name", "voornaam", "prenom"),
    "last": ("last name", "lastname", "surname", "family name", "achternaam", "familienaam", "nom de famille"),
    "name": ("full name", "name", "volledige naam", "naam", "nom complet", "nom", "guest", "gast", "invite", "contact",
             "contact person", "contactpersoon"),
    "title": ("job title", "function", "position", "role", "job", "functie", "functietitel", "fonction", "poste", "rol",
              "title", "titel", "titre"),
    "organisation": ("organisation", "organization", "company", "company name", "employer", "institution", "organisatie",
                     "bedrijf", "bedrijfsnaam", "werkgever", "instelling", "societe", "entreprise", "employeur", "firm", "firma"),
    "place": ("place", "location", "plaats", "lieu"),
    "city": ("city", "town", "stad", "gemeente", "woonplaats", "ville"),
    "state": ("state", "province", "provincie", "region"),
    "country": ("country", "land", "pays"),
    "email": ("email", "e mail", "email address", "e mail address", "mail", "emailadres", "e mailadres", "courriel"),
}
SALUTATIONS = frozenset({"mr", "mrs", "ms", "miss", "dr", "prof", "prof dr", "ir", "dhr", "mevr", "mw", "de heer", "mevrouw",
                         "m", "mme", "monsieur", "madame", "sir", "dame", "h e", "ambassador"})
EMAIL = re.compile(r"<?(?:mailto:)?[^\s<>,;]+@[^\s<>,;]+>?")
PAGE_DATE = re.compile(r"(?:19|20)\d\d(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?")
LEGAL = frozenset({"nv", "sa", "bv", "bvba", "srl", "sprl", "vzw", "asbl", "inc", "llc", "llp", "ltd", "gmbh", "ag", "corp",
                   "corporation", "co", "company", "plc", "the"})
SMALL_WORDS = frozenset({"of", "for", "and", "the", "van", "voor", "en", "de", "et", "des", "du", "in", "at"})
GONE = re.compile(r"returned (?:404|410)\b")
# A page older than this shows where someone was, not where they are.
STALE_YEARS = 2
ADDED = ("Lionet check", "Lionet note", "Lionet source", "Lionet source date")
WORDS = {"right": "still right", "changed": "changed", "left": "left this job", "died": "died", "twice": "listed twice",
         "not_found": "not found", "unsure": "not sure"}
NO_NAME = ("The first row has no column called name. Copy the row with the column names too, or add one, and paste the list "
           "again.")
NO_ROWS = "There are no people under the column names."
TOO_LONG = "This list has {count:,} people. Lionet checks at most {most} at a time, so paste it in parts."


class Person(NamedTuple):
    """What a row says about its person; the email address never leaves this machine."""

    name: str
    title: str
    organisation: str
    place: str
    email: str


def columns(header: list[str], rows: list[list[str]]) -> dict[str, int]:
    """The position of each field Lionet reads. Beside a first name, a column called name holds the last name, as in
    Voornaam and Naam; a title column with only Mr, Ms or Dr is no job."""
    keys, found = [name_key(c) for c in header], {}
    for field, names in ALIASES.items():
        if known := [n for n in names if n in keys]:
            found[field] = keys.index(known[0])
    if "first" in found and "name" in found:
        found.setdefault("last", found["name"])
        del found["name"]
    if "title" in found:
        filled = {name_key(row[found["title"]]) for row in rows} - {""}
        if filled and filled <= SALUTATIONS:
            del found["title"]
    return found


def read(text: str) -> tuple[list[str], list[ListRow]]:
    """The column names and the filled rows of a pasted or uploaded list, numbered as in the sheet with the names in row 1.

    Cells copied from Excel come with tabs, a CSV file with semicolons or commas. The columns an earlier check added and
    empty ones at the end are left out. Raises ImportRefused with a sentence for the user.
    """
    text = text.lstrip("\ufeff\r\n")
    first = text.split("\n", 1)[0]
    delimiter = max("\t;,", key=first.count)
    try:
        sheet = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    except csv.Error:
        raise ImportRefused(NO_NAME) from None
    if not sheet:
        raise ImportRefused(NO_NAME)
    width = max((i + 1 for row in sheet for i, c in enumerate(row) if c.strip()), default=0)
    sheet = [(row + [""] * width)[:width] for row in sheet]
    kept = [i for i in range(width) if sheet[0][i].strip() not in ADDED]
    header, rows = [sheet[0][i].strip() for i in kept], sheet[1:]
    found = [ListRow(n=n, cells=[row[i].strip() for i in kept]) for n, row in enumerate(rows, 2) if any(c.strip() for c in row)]
    if not {"name", "first", "last"} & set(columns(header, [r.cells for r in found])):
        raise ImportRefused(NO_NAME)
    if not found:
        raise ImportRefused(NO_ROWS)
    if len(found) > MAX_ROWS:
        raise ImportRefused(TOO_LONG.format(count=len(found), most=MAX_ROWS))
    return header, found


def person_of(cells: list[str], cols: dict[str, int]) -> Person:
    """The row's person: the name in one line, first name first, without titles, and no email address in any other field."""
    def get(field: str) -> str:
        value = " ".join(normalize(cells[cols[field]]).split()).lstrip("'") if field in cols else ""
        return value if field == "email" else " ".join(EMAIL.sub(" ", value).split())[:MAX_CELL]

    if "name" in cols:
        name = clean_name(get("name"))
        last, comma, rest = name.partition(",")
        name = f"{rest.strip()} {last.strip()}" if comma and rest.strip() else name
    else:
        name = clean_name(f"{get('first')} {get('last')}")
    place = get("place") or ", ".join(filter(None, (get(f) for f in ("city", "state", "country"))))
    return Person(name.strip(" ,"), get("title"), get("organisation"), place, get("email").lower())


def name_words(name: str) -> list[str]:
    """The words of a name folded, without lone initials when two longer words are left."""
    words = name_key(name).split()
    longer = [w for w in words if len(w) > 1]
    return longer if len(longer) >= 2 else words


def likeness(a: str, b: str) -> float:
    """How alike two names are, from 0 to 1, whichever name comes first and however the particles are joined."""
    mine, theirs = "".join(name_words(a)), name_words(b)
    turns = ["".join(theirs[i:] + theirs[:i]) for i in range(max(len(theirs), 1))]
    return max(SequenceMatcher(None, mine, turn, autojunk=False).ratio() for turn in turns) if mine else 0.0


def alike(a: str, b: str) -> bool:
    """Whether two cells name one organisation or job: the same words, one inside the other, an abbreviation or a typo."""
    mine, theirs = ([w for w in name_key(x).split() if w not in LEGAL] for x in (a, b))
    if not mine or not theirs:
        return False
    if set(mine) <= set(theirs) or set(theirs) <= set(mine):
        return True
    short, long = sorted(("".join(mine), "".join(theirs)), key=len)
    initials = ("".join(w[0] for w in words if w not in SMALL_WORDS) for words in (mine, theirs))
    known = orgs.org_id(a)
    return (short in initials or (known is not None and known == orgs.org_id(b))
            or SequenceMatcher(None, short, long, autojunk=False).ratio() >= 0.9)


def same_person(a: Person, b: Person) -> bool:
    """Whether two rows are surely one person.

    One name is enough when nothing else clashes: the organisation decides, else the title and the place. Another
    spelling needs the same organisation and no other title. With one email address a shared name is enough.
    """
    like = likeness(a.name, b.name)
    if a.email and a.email == b.email:
        return like >= 0.8 or any(len(w) > 2 and w in name_words(b.name) for w in name_words(a.name))
    if like < 0.88:
        return False
    clash = lambda x, y: bool(x and y) and not alike(x, y)
    if a.organisation and b.organisation:
        return alike(a.organisation, b.organisation) and (like == 1.0 or not clash(a.title, b.title))
    return like == 1.0 and not clash(a.title, b.title) and not clash(a.place, b.place)


def doubles(people: list[Person]) -> dict[int, int]:
    """Each place in people that repeats someone, with the place of the fullest row of that person, else the first."""
    groups: list[list[int]] = []
    for at, person in enumerate(people):
        mine = next((g for g in groups if person.name and any(same_person(person, people[i]) for i in g)), None)
        if mine is None:
            groups.append([at])
        else:
            mine.append(at)
    found = {}
    for group in groups:
        kept = max(group, key=lambda i: (sum(map(bool, people[i])), -i))
        found |= {i: kept for i in group if i != kept}
    return found


def corrections(answer: ListAnswer, cells: list[str], cols: dict[str, int]) -> list[Correction]:
    """The cells a changed job replaces, only those that differ.

    A list with one job column gets title and organisation in it. A new organisation without a known title empties the
    title, because the old title is wrong there. A place counts only with its country, so no old country stays beside it.
    """
    new: dict[str, str] = {}
    old = person_of(cells, cols)
    moved = bool(answer.organisation) and not alike(answer.organisation, old.organisation)
    if "organisation" in cols:
        if moved:
            new["organisation"] = answer.organisation
        if "title" in cols and (answer.title or moved):
            new["title"] = answer.title
    elif "title" in cols and (answer.title or answer.organisation):
        new["title"] = ", ".join(filter(None, (answer.title, answer.organisation)))
    parts = exporter.place_parts(answer.place)
    if parts["country"] and not alike(answer.place, old.place):
        new |= {"place": answer.place} if "place" in cols else {f: parts[f] for f in ("city", "state", "country") if f in cols}
    return [Correction(column=cols[field], old=cells[cols[field]], new=value) for field, value in new.items()
            if name_key(value) != name_key(cells[cols[field]])]


def web_page(url: str) -> bool:
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and "." in parts.netloc


def judge(answer: ListAnswer, cells: list[str], cols: dict[str, int], today: str) -> RowResult:
    """What the row's answer means for the list: without a page that states it, no answer but not found is more than
    unsure, and a change that changes no cell is right."""
    page = answer.page.strip() if web_page(answer.page.strip()) else ""
    when = answer.page_date.strip()
    given = {"sentence": answer.sentence.strip(), "page": page, "quote": answer.quote.strip(),
             "page_date": when if PAGE_DATE.fullmatch(when) and when <= today else ""}
    if answer.state in ("not_found", "unsure"):
        return RowResult(state=answer.state, **given)
    if not page:
        return RowResult(state="unsure", **given | {"sentence": f"No page states this: {given['sentence']}"})
    if answer.state != "changed":
        return RowResult(state=answer.state, **given)
    if not (answer.title or answer.organisation or answer.place):
        return RowResult(state="unsure", **given)
    found = corrections(answer, cells, cols)
    return RowResult(state="changed" if found else "right", corrections=found, **given)


def latin(text: str) -> bool:
    """Whether most letters are Latin: a Korean or Greek page writes the names another way than the list."""
    letters = [c for c in text if c.isalpha()]
    return sum(c < "\u0250" for c in letters) * 2 > len(letters)


def names_person(text: str, name: str) -> bool:
    """Whether the text has the person's last name, also in another spelling of one or two words, as in Beom-sik."""
    last, words = name_words(name)[-1], name_key(text).split()
    return last in "".join(words) or bool(get_close_matches(last, {*words, *map("".join, pairwise(words))}, n=1, cutoff=0.8))


def names_organisation(text: str, organisation: str, person: str) -> bool:
    """Whether the text has the organisation's initials or half of its words, not counting words of the person's name."""
    words = [w for w in name_key(organisation).split() if w not in SMALL_WORDS]
    told = [w for w in words if len(w) > 2 and w not in LEGAL and w not in name_words(person)] or words
    there, initials = name_key(text).split(), "".join(w[0] for w in words)
    joined = "".join(there)
    # A short word counts only on its own: "new" is in "news".
    return (len(initials) > 2 and initials in there
            or sum(w in there or (len(w) > 4 and w in joined) for w in told) * 2 >= len(told))


def confirm(ctx: StepContext, person: Person, result: RowResult, organisation: str, today: str) -> RowResult:
    """The result after Lionet opened its page.

    It becomes unsure when the page is gone, does not name the person or the new organisation, or is too old to show
    that a row is still right. When Lionet cannot read the page, as on LinkedIn, the quoted words and the address have
    to name the new organisation.
    """
    if not result.page or ctx.http is None:
        return result
    page = pageread.read(ctx, result.page)
    oldest = f"{int(today[:4]) - STALE_YEARS}{today[4:]}"
    # A recent date in the page's tags can be its last edit, so only an old one counts when the model saw none.
    if not result.page_date and page.published and page.published < oldest:
        result = result.model_copy(update={"page_date": page.published})
    if result.state in ("unsure", "not_found"):
        return result
    doubt = lambda why: result.model_copy(update={"state": "unsure", "corrections": [], "sentence": f"{why} {result.sentence}"})
    if page.failed and GONE.search(page.failed):
        return doubt("The page for this is gone:").model_copy(update={"page": "", "page_date": ""})
    text = page.text if page.text and not page.truncated and latin(page.text) else ""
    if text and not names_person(text, person.name):
        return doubt("The page does not name this person:")
    told = text or f"{result.quote} {result.page}"
    if result.state == "changed" and organisation and not names_organisation(told, organisation, person.name):
        return doubt("The page does not name the new organisation:")
    if result.state == "right" and result.page_date and result.page_date < oldest[:len(result.page_date)]:
        return result.model_copy(update={"state": "unsure", "sentence": f"Last seen in this job in {result.page_date[:4]}."})
    return result


def corrected(row: ListRow) -> list[str]:
    """The row's cells with its corrections, unless the user refused them."""
    cells = list(row.cells)
    if row.result and not row.refused:
        for fix in row.result.corrections:
            cells[fix.column] = fix.new
    return cells


def verdict(row: ListRow) -> str:
    """What the check found in a few words; a page without a date shows less than one with a date."""
    if row.result is None:
        return "not checked"
    if row.refused:
        return "kept as it was"
    return "probably still right" if row.result.state == "right" and not row.result.page_date else WORDS[row.result.state]


def twice(rows: list[ListRow], cols: dict[str, int]) -> dict[int, RowResult]:
    """The result of each row that repeats a person of another row, by row number, read with the corrections made so far."""
    found = doubles([person_of(corrected(r), cols) for r in rows])
    return {rows[at].n: RowResult(state="twice", same_as=rows[kept].n, sentence=f"Same person as row {rows[kept].n}.")
            for at, kept in found.items()}


def ask(ctx: StepContext, person: Person, today: str) -> ListAnswer:
    """One web check of one person; the email address is not part of the question."""
    given = (("name", person.name), ("title", person.title), ("organisation", person.organisation), ("place", person.place))
    return ctx.llm.structured(TASK, {"today": today, "row": "\n".join(f"{k}: {v}" for k, v in given if v)}, ListAnswer).value


def check(ctx: StepContext, cells: list[str], cols: dict[str, int], today: str) -> RowResult:
    """The result of one row: the web check, what it means for the cells, then a look at the page it names."""
    person = person_of(cells, cols)
    if not name_words(person.name):
        return RowResult(state="unsure", sentence="This row has no name.")
    answer = ask(ctx, person, today)
    return confirm(ctx, person, judge(answer, cells, cols, today), answer.organisation, today)


def run(ctx: StepContext, inp: ListIn) -> ListOut:
    """Check every row without a result, side by side, and store each result as it comes.

    A row whose check failed keeps no result, so a next run takes it up. When every check failed, the first error is
    raised. Afterwards a corrected row can turn out to repeat another one; a double the user refused stays refused.
    """
    today, folder = as_of(ctx).date().isoformat(), ctx.settings.var_dir
    with guestlists.opened(folder) as lists:
        rows = lists.rows(inp.list_id)
        cols = columns(lists.get(inp.list_id).header, [r.cells for r in rows])
        open_ = [r for r in rows if r.result is None]

        def one(row: ListRow) -> None:
            try:
                result = check(ctx, row.cells, cols, today)
            finally:
                ctx.store.close()
            with guestlists.opened(folder) as mine:
                mine.set_result(inp.list_id, row.n, result)

        errors = [e for e in fan_out(one, open_, WORKERS) if e is not None]
        for error in errors:
            log.warning("a row of the list was not checked: %s: %s", type(error).__name__, error)
        if errors and len(errors) == len(open_):
            raise errors[0]
        rows = lists.rows(inp.list_id)
        known = twice([r.model_copy(update={"result": None}) for r in rows], cols)
        for n, result in twice(rows, cols).items():
            if n not in known:
                lists.set_result(inp.list_id, n, result)
        states = Counter(r.result.state for r in lists.rows(inp.list_id) if r.result)
    return ListOut(states=dict(states), failed=len(errors))


def run_job(ctx: StepContext, job: Search) -> None:
    """The workflow of a list job: the check of the list its question names, as one step."""
    run_step(ctx, TASK, run, ListIn(list_id=job.question.removeprefix(f"{JOB} ")))


def start(worker: Worker, list_id: str) -> None:
    """Queue the check of the rows without a result, beside the searches."""
    worker.submit(worker.create_search(f"{JOB} {list_id}", kind="job").id, run_job, beside=True)


def latest(store: Store, list_id: str) -> Search | None:
    return store.latest_job(f"{JOB} {list_id}")


def create(worker: Worker, name: str, text: str, now: Callable[[], datetime]) -> str:
    """Store the list with the people listed twice marked, start the check of the others and return the list's id.

    Raises ImportRefused with one sentence for the user when Lionet cannot read the list.
    """
    header, rows = read(text)
    repeated = twice(rows, columns(header, [r.cells for r in rows]))
    found = GuestList(id=new_id(), name=name, created_at=now(), header=header)
    with guestlists.opened(worker.settings.var_dir) as lists:
        lists.add(found, [r.model_copy(update={"result": repeated.get(r.n)}) for r in rows])
    start(worker, found.id)
    return found.id


def csv_text(found: GuestList, rows: list[ListRow]) -> str:
    """The list as the user pasted it with the corrections in place, and four columns on what the check found.

    A row the user left empty stays empty, so the file can be pasted over the old list.
    """
    width, at = len(found.header) + len(ADDED), {r.n: r for r in rows}

    def line(row: ListRow | None) -> list[str]:
        if row is None:
            return [""] * width
        result = row.result if row.result and not row.refused else RowResult(state="unsure")
        dated = (result.page_date or "no date") if result.page else ""
        return [*corrected(row), verdict(row), result.sentence, result.page, dated]

    return exporter.sheet([[*found.header, *ADDED], *(line(at.get(n)) for n in range(2, max(at) + 1))])
