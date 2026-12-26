"""The list check: reading a pasted list, doubles, what an answer means for a row, the page check, and a run."""
import csv
import io
import unittest
from datetime import UTC, datetime
from unittest import mock

from lionet import guestlists, listcheck
from lionet.contracts import Correction, ListAnswer, ListIn, ListRow, LLMResult, RowResult
from lionet.importer import ImportRefused
from lionet.listcheck import Person, columns, doubles, judge, person_of, read
from lionet.pageread import Read
from lionet.worker import Worker
from tests.helpers import make_db, make_settings

TODAY = "2026-12-26"
HEADER = ["Name", "Job title", "Organisation", "City", "Country", "Email"]
CELLS = ["Ann Example", "CEO", "Old Labs NV", "Ghent", "Belgium", "ann@oldlabs.example"]
COLS = columns(HEADER, [CELLS])
PAGE = "https://news.example.org/ann"


def answer(state="changed", **fields) -> ListAnswer:
    return ListAnswer(state=state, **{"page": PAGE, "sentence": "Moved to New Works."} | fields)


def person(name, title="", organisation="", place="", email="") -> Person:
    return Person(name, title, organisation, place, email)


class ReadTest(unittest.TestCase):
    def test_cells_from_excel_and_a_semicolon_file_read_the_same(self):
        """Tabs, semicolons and commas give the same rows, and each row keeps its number in the sheet."""
        for mark in "\t;,":
            header, rows = read(f"\ufeffNaam{mark}Functie{mark}\r\nAnn Example{mark}CEO{mark}\r\n\r\nBo Test{mark}{mark}\r\n")
            self.assertEqual(header, ["Naam", "Functie"])
            self.assertEqual([(r.n, r.cells) for r in rows], [(2, ["Ann Example", "CEO"]), (4, ["Bo Test", ""])])

    def test_the_columns_of_an_earlier_check_are_dropped(self):
        header, rows = read("Name;Lionet check;City;Lionet source\nAnn;changed;Ghent;https://x.example\n")
        self.assertEqual((header, rows[0].cells), (["Name", "City"], ["Ann", "Ghent"]))

    def test_a_list_without_a_name_column_or_people_is_refused(self):
        for text in ("Ann;CEO\nBo;CTO\n", "Name;City\n;\n", "\n"):
            self.assertRaises(ImportRefused, read, text)

    def test_naam_beside_voornaam_is_the_last_name(self):
        """With a first name column, Naam holds the last name, and a Titel column with only salutations is no job."""
        header, cells = ["Titel", "Naam", "Voornaam", "Functie"], ["Mevr.", "Example", "Ann", "CEO"]
        cols = columns(header, [cells])
        self.assertEqual(person_of(cells, cols)[:2], ("Ann Example", "CEO"))

    def test_an_email_address_is_only_in_the_email_field(self):
        """No other field of a person has an email address, also when the user typed one in another cell."""
        cells = ["Example, Ann <ann@x.example>", "CEO ann@x.example", "Old Labs", "", "", "ann@x.example"]
        found = person_of(cells, COLS)
        self.assertEqual((found.name, found.email), ("Ann Example", "ann@x.example"))
        self.assertFalse(any("@" in value for value in found[:4]))


class DoublesTest(unittest.TestCase):
    def test_one_person_in_two_spellings(self):
        """A swapped name, another spelling at the same organisation, joined particles and one email address are doubles."""
        for a, b in ((person("Ann Example", organisation="KU Leuven"), person("Example Ann", organisation="KU Leuven")),
                     (person("Jan Vermeulen", organisation="Old Labs"), person("Jan Vermeulen", organisation="Old Labs NV")),
                     (person("Katrien Janssens", organisation="Old Labs"), person("Katrien Jansens", organisation="Old Labs")),
                     (person("Piet Vandenberghe", organisation="Old Labs"), person("Piet Van den Berghe", organisation="Old Labs")),
                     (person("Ann Example", email="a@x.example"), person("A. Example", organisation="New", email="a@x.example"))):
            self.assertEqual(len(doubles([a, b])), 1, (a.name, b.name))

    def test_two_people_with_one_name_or_nearly_one_name_stay_apart(self):
        """Another organisation, or another spelling with nothing else in common, is no double."""
        for a, b in ((person("Jan Peeters", organisation="Old Labs"), person("Jan Peeters", organisation="City of Ghent")),
                     (person("Jan Peeters"), person("Jan Peters")),
                     (person("Ann Example", organisation="Old Labs"), person("Bo Example", organisation="Old Labs"))):
            self.assertEqual(doubles([a, b]), {}, (a, b))

    def test_the_fullest_row_is_kept(self):
        self.assertEqual(doubles([person("Ann Example"), person("Bo Test"), person("Ann Example", "CEO", "Old Labs")]), {0: 2})


class JudgeTest(unittest.TestCase):
    def new_cells(self, found: ListAnswer, cells=CELLS, cols=COLS) -> list[str]:
        return listcheck.corrected(ListRow(n=2, cells=cells, result=judge(found, cells, cols, TODAY)))

    def test_a_change_without_a_page_is_unsure(self):
        """No page, or an address that is none, means no correction."""
        for page in ("", "their website", "javascript:alert(1)"):
            found = judge(answer(title="CTO", organisation="New Works", page=page), CELLS, COLS, TODAY)
            self.assertEqual((found.state, found.corrections, found.page), ("unsure", [], ""))

    def test_a_change_replaces_the_cells_that_differ(self):
        found = answer(title="CTO", organisation="New Works", place="Boston, MA, USA")
        self.assertEqual(self.new_cells(found), ["Ann Example", "CTO", "New Works", "Boston", "USA", CELLS[5]])

    def test_a_new_organisation_without_a_title_empties_the_title(self):
        self.assertEqual(self.new_cells(answer(organisation="New Works"))[1:3], ["", "New Works"])

    def test_the_same_job_in_other_words_is_right(self):
        """A longer name of the same organisation and a place that only adds the country change no cell."""
        found = judge(answer(title="ceo", organisation="Old Labs", place="Ghent, Belgium"), CELLS, COLS, TODAY)
        self.assertEqual((found.state, found.corrections), ("right", []))

    def test_a_date_that_is_no_date_or_in_the_future_is_dropped(self):
        for when, kept in (("2026-03", "2026-03"), ("spring 2026", ""), ("2027-01-01", "")):
            self.assertEqual(judge(answer("right", page_date=when), CELLS, COLS, TODAY).page_date, kept)


class ConfirmTest(unittest.TestCase):
    def state(self, found: ListAnswer, text=None, failed=None, published=None, name="Ann Example") -> RowResult:
        ctx, page = mock.Mock(), Read(PAGE, None, text, failed, published=published)
        with mock.patch.object(listcheck.pageread, "read", return_value=page):
            return listcheck.confirm(ctx, person(name), judge(found, CELLS, COLS, TODAY), found.organisation, TODAY)

    def test_a_correction_needs_a_page_that_names_the_person_and_the_organisation(self):
        """A page Lionet can read has to name both; a word of the person's own name does not count as the organisation."""
        moved = answer(title="CTO", organisation="New Works")
        self.assertEqual(self.state(moved, "Ann Example joins New Works as CTO.").state, "changed")
        for text in ("Bo Test joins New Works.", "Ann Example left Old Labs."):
            found = self.state(moved, text)
            self.assertEqual((found.state, found.corrections), ("unsure", []), text)
        self.assertEqual(self.state(answer(organisation="Example Strategies"), "Ann Example left Old Labs.").state, "unsure")

    def test_another_spelling_of_the_name_and_another_script_pass(self):
        gone = answer("left")
        self.assertEqual(self.state(gone, "Haneul Beom-sikk left the ministry.", name="Haneul Beomsik").state, "left")
        self.assertEqual(self.state(gone, "하늘 전 이사는 부처를 떠났다", name="Haneul Beomsik").state, "left")

    def test_a_page_lionet_cannot_read_needs_a_quote_with_the_organisation(self):
        """LinkedIn refuses Lionet, so the quoted words have to name the organisation; a page that is gone shows nothing."""
        self.assertEqual(self.state(answer(organisation="New Works", quote="CTO at New Works"), failed="robots.txt disallows it").state, "changed")
        self.assertEqual(self.state(answer(organisation="New Works", quote="CTO"), failed="robots.txt disallows it").state, "unsure")
        self.assertEqual(self.state(answer("left"), failed=f"GET {PAGE} returned 404: gone").page, "")

    def test_a_row_with_only_a_dash_for_a_name_is_not_looked_up(self):
        ctx = mock.Mock()
        self.assertEqual(listcheck.check(ctx, ["-", *CELLS[1:]], COLS, TODAY).sentence, "This row has no name.")
        ctx.llm.structured.assert_not_called()

    def test_an_old_page_does_not_show_that_a_row_is_still_right(self):
        """After two years right becomes unsure. A recent date in the page's tags can be an edit, so it is not shown."""
        for published, state, shown in (("2024-01-05", "unsure", "2024-01-05"), ("2026-02-01", "right", ""), (None, "right", "")):
            found = self.state(answer("right"), "Ann Example, CEO", published=published)
            self.assertEqual((found.state, found.page_date), (state, shown))


class RunTest(unittest.TestCase):
    LIST = ("Name\tJob title\tOrganisation\tEmail\nAnn Example\tCEO\tOld Labs\tann@x.example\nExample Ann\t\tOld Labs\t\n"
            "\t\t\t\nBo Test\tCTO\tOld Labs\t\nCy Fails\tCFO\tOld Labs\t\nAnn Example\tCTO\tNew Works\t\n")

    def setUp(self):
        self.asked, self.failing = [], {"Cy Fails"}
        self.settings = make_settings(self)
        self.worker = Worker(make_db(self, self.settings), self.settings, self)
        self.addCleanup(self.worker.shutdown)

    def structured(self, task, data, schema):
        """The stub model: Ann moved to New Works, Cy's check fails and everyone else is right."""
        self.asked.append(data["row"])
        if any(name in data["row"] for name in self.failing):
            raise RuntimeError("no answer")
        moved = "Ann" in data["row"] and "Old Labs" in data["row"]
        value = answer(title="CTO", organisation="New Works") if moved else answer("right", page_date="2026-10-01")
        return LLMResult(value=value, model="stub", cost_usd=0.01, tokens_in=1, tokens_out=1, billing="stub")

    def check(self) -> str:
        list_id = listcheck.create(self.worker, "Pasted list", self.LIST, lambda: datetime(2026, 12, 26, tzinfo=UTC))
        self.worker.beside.submit(int).result(timeout=20)
        return list_id

    def states(self, list_id: str) -> dict[int, str | None]:
        with guestlists.opened(self.settings.var_dir) as lists:
            return {r.n: r.result.state if r.result else None for r in lists.rows(list_id)}

    def test_each_row_ends_with_its_own_result(self):
        """A double costs no check, a failed row stays open for the next run, and a corrected row can repeat another one."""
        list_id = self.check()
        self.assertEqual(len(self.asked), 4)
        self.assertFalse([row for row in self.asked if "@" in row])
        self.assertEqual(self.states(list_id), {2: "changed", 3: "twice", 5: "right", 6: None, 7: "twice"})
        self.failing.clear()
        listcheck.start(self.worker, list_id)
        self.worker.beside.submit(int).result(timeout=20)
        self.assertEqual((len(self.asked), self.states(list_id)[6]), (5, "right"))

    def test_a_double_the_user_refused_stays_refused(self):
        list_id = self.check()
        with guestlists.opened(self.settings.var_dir) as lists:
            lists.set_result(list_id, 3, None)
        listcheck.start(self.worker, list_id)
        self.worker.beside.submit(int).result(timeout=20)
        self.assertEqual(self.states(list_id)[3], "changed")

    def test_the_download_keeps_the_rows_in_place_and_refused_values(self):
        """Corrections are in the cells, a refused one is not, an empty row stays empty and no cell runs as a formula."""
        with guestlists.opened(self.settings.var_dir) as lists:
            found = lists.get(self.check())
        rows = [ListRow(n=2, cells=["=Ann", "CEO", "Old Labs", ""], result=RowResult(
                    state="changed", corrections=[Correction(column=1, old="CEO", new="CTO")], page=PAGE, page_date="2026-10")),
                ListRow(n=4, cells=["Bo", "CEO", "", ""], refused=True, result=RowResult(
                    state="changed", corrections=[Correction(column=1, old="CEO", new="CTO")], page=PAGE))]
        sheet = list(csv.reader(io.StringIO(listcheck.csv_text(found, rows).removeprefix("\ufeff")), delimiter=";"))
        self.assertEqual(sheet[1], ["'=Ann", "CTO", "Old Labs", "", "changed", "", PAGE, "2026-10"])
        self.assertEqual(sheet[2], [""] * 8)
        self.assertEqual(sheet[3], ["Bo", "CEO", "", "", "kept as it was", "", "", ""])
        self.assertEqual(listcheck.read(listcheck.csv_text(found, rows))[0], found.header)


if __name__ == "__main__":
    unittest.main()
