"""The Check a list page: paste, upload, the table while the check runs and after it, refusing, and the download."""
import threading
import unittest
from urllib.parse import urlencode

from fastapi.testclient import TestClient

from lionet.contracts import ListAnswer, LLMResult
from lionet.web.app import create_app
from tests.helpers import make_settings
from tests.test_import_pages import multipart

LIST = ("Name\tJob title\tOrganisation\tEmail\tNotes\r\nAnn <b>Example</b>\tCEO\tOld Labs\tann@x.example\tvegan\r\n"
        "Bo Test\tCTO\tOld Labs\t\t\r\nTest Bo\t\tOld Labs\t\t\r\n")
FORM = {"Content-Type": "application/x-www-form-urlencoded"}


class ChecklistPageTest(unittest.TestCase):
    def setUp(self):
        self.go = threading.Event()
        self.go.set()
        self.broken = False
        self.app = create_app(make_settings(self), self)
        client = TestClient(self.app, base_url="http://127.0.0.1")
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        self.addCleanup(self.go.set)

    def structured(self, task, data, schema):
        """The stub model: Ann moved and Bo is still right, once the test lets it answer."""
        self.go.wait(20)
        if self.broken:
            raise RuntimeError("no answer")
        value = (ListAnswer(state="changed", title="CTO", organisation="New Works", sentence="Moved to New Works.",
                            page="https://news.example.org/ann?a=1&b=2", page_date="2026-10-01") if "Ann" in data["row"]
                 else ListAnswer(state="right", sentence="Still CTO.", page="https://oldlabs.example/team"))
        return LLMResult(value=value, model="stub", cost_usd=0.01, tokens_in=1, tokens_out=1, billing="stub")

    def paste(self, text: str = LIST) -> str:
        response = self.client.post("/check-list", content=urlencode({"list": text}), headers=FORM, follow_redirects=False)
        self.assertEqual(response.status_code, 303)
        return response.headers["location"]

    def wait(self) -> None:
        self.app.state.worker.beside.submit(int).result(timeout=20)

    def test_a_pasted_list_comes_back_with_old_and_new_values(self):
        """The old value is struck through beside the new one, the source is a link with its date, and markup is escaped."""
        path = self.paste()
        self.wait()
        page = self.client.get(path).text
        for part in ("<del>CEO</del> <ins>CTO</ins>", "<del>Old Labs</del> <ins>New Works</ins>", "Ann &lt;b&gt;Example",
                     'href="https://news.example.org/ann?a=1&amp;b=2"', "2026-10-01", "Probably still right", "no date",
                     "Same person as row 3.", "Download the corrected list"):
            self.assertIn(part, page)
        self.assertNotIn("ann@x.example", page)

    def test_the_page_follows_a_running_check(self):
        """While the check runs the rows say so and the status says running; afterwards the progress is another word."""
        self.go.clear()
        path = self.paste()
        page, status = self.client.get(path).text, self.client.get(f"{path}/status").json()
        self.assertIn("1 of 3 people checked", page)
        self.assertIn("Checking…", page)
        self.assertEqual(status, {"progress": "1 running", "running": True})
        self.go.set()
        self.wait()
        self.assertEqual(self.client.get(f"{path}/status").json(), {"progress": "3 done", "running": False})
        self.assertTrue(self.client.get(f"{path}/rows").text.startswith("<div"))

    def test_a_refused_correction_keeps_the_old_value_in_the_download_until_undo(self):
        path = self.paste()
        self.wait()
        self.assertIn("CTO;New Works;ann@x.example;vegan;changed", self.client.get(f"{path}/list.csv").text)
        page = self.client.post(f"{path}/rows/2/refuse").text
        self.assertNotIn("<del>", page)
        self.assertIn("CEO;Old Labs;ann@x.example;vegan;kept as it was", self.client.get(f"{path}/list.csv").text)
        self.assertIn("<del>CEO</del>", self.client.post(f"{path}/rows/2/undo").text)

    def test_a_double_that_is_none_gets_its_own_check(self):
        path = self.paste()
        self.wait()
        self.client.post(f"{path}/rows/4/refuse")
        self.wait()
        self.assertNotIn("Same person as row", self.client.get(path).text)

    def test_a_check_that_stopped_can_go_on(self):
        """A check without any answer leaves its rows open, and Check the rest fills them."""
        self.broken = True
        path = self.paste()
        self.wait()
        self.assertIn("The check stopped with 2 people left.", self.client.get(path).text)
        self.broken = False
        self.client.post(f"{path}/start")
        self.wait()
        self.assertIn("Download the corrected list", self.client.get(path).text)

    def test_an_uploaded_file_and_the_lists_checked_before(self):
        body, headers = multipart("guests.csv", LIST.replace("\t", ";").encode())
        self.assertEqual(self.client.post("/check-list", content=body, headers=headers).status_code, 200)
        self.wait()
        self.assertIn("guests.csv", self.client.get("/check-list").text)

    def test_a_list_lionet_cannot_read_stays_in_the_form(self):
        """The sentence under the field says what to do and the pasted text is kept; an unknown list or row is a 404."""
        for text, part in (("", "Paste the rows"), ("Ann;CEO\nBo;CTO", "no column called name")):
            response = self.client.post("/check-list", content=urlencode({"list": text}), headers=FORM)
            self.assertEqual(response.status_code, 400)
            self.assertIn(part, response.text)
            self.assertIn(text, response.text)
        body, headers = multipart("guests.xlsx", b"PK\x03\x04")
        self.assertIn("guests.xlsx is not a CSV file", self.client.post("/check-list", content=body, headers=headers).text)
        self.assertEqual(self.client.get("/check-list/nope").status_code, 404)
        self.assertEqual(self.client.post(f"{self.paste()}/rows/99/refuse").status_code, 404)


if __name__ == "__main__":
    unittest.main()
