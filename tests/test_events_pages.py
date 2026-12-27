import re
from html import unescape
from unittest.mock import patch
from urllib.parse import urlencode

from fastapi.testclient import TestClient

from lionet.web.app import create_app
from tests.helpers import StubHttp, StubLLM
from tests.test_guests import GuestStoreCase


class EventsPagesTest(GuestStoreCase):
    def setUp(self):
        super().setUp()
        app = create_app(self.settings, StubLLM(error=AssertionError("no LLM")), StubHttp())
        self.client = TestClient(app, base_url="http://127.0.0.1", follow_redirects=False)
        self.worker = app.state.worker
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

    def text(self, path: str) -> str:
        """The page's text without its tags."""
        answer = self.client.get(path)
        self.assertEqual(answer.status_code, 200, path)
        return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", answer.text)))

    def post(self, path: str, **fields: str) -> str | None:
        return self.client.post(path, content=urlencode(fields)).headers.get("location")

    def press(self, path: str, end: str, n: int = 0) -> str | None:
        """Press the page's n-th form whose action ends on end."""
        return self.post(re.findall(rf'action="([^"]+/{end})"', self.client.get(path).text)[n])

    def made(self, places: str = "2") -> str:
        return self.post("/events?search=s1", title="Tree dinner", day="2099-03-12", places=places)

    def test_a_no_moves_the_next_person_up_and_the_record_keeps_who_and_why(self):
        """With the buttons of the pages alone, from the results to the record: ask, no, ask the next one, undo."""
        self.search()
        self.assertIn('href="/events/new?search=s1"', self.client.get("/searches/s1").text)
        event = self.made()
        self.assertEqual(self.press(event, "asked"), f"{event}#last")
        self.press(event, "asked")
        self.assertNotIn("Ask next", self.text(event))
        self.press(event, "no")
        page = self.text(event)
        for words in ("Ann Fern said no", "For the place of Ann Fern", "1 of the 5 answers", "Last change: Ann Fern said no"):
            self.assertIn(words, page)
        self.press(event, "asked")
        record = self.text(f"{event}/record")
        for words in ("Tree experts in Ghent", "4 people · 4 fit", "3 · 0 said yes · 1 said no · 2 no answer", "like Ann Fern"):
            self.assertIn(words, record)
        self.press(event, "undo")
        self.assertIn("For the place of Ann Fern", self.text(event))

    def test_the_card_of_a_new_search_says_who_was_asked_before(self):
        """A person asked for an event keeps that line in every later search until the event is deleted."""
        self.search()
        event = self.made()
        self.press(event, "asked")
        self.press(event, "no")
        self.search("s2")
        line = "Asked for “Tree dinner” in March 2099, said no"
        self.assertEqual(self.text("/searches/s2").count(line), 1)
        self.assertEqual(self.press(event, "delete"), "/events")
        self.assertNotIn(line, self.text("/searches/s2"))
        self.assertIn("No events yet", self.text("/events"))
        self.assertEqual(self.client.get(event).status_code, 404)

    def test_an_empty_list_offers_a_search_and_takes_its_people_in(self):
        """When nobody checked is left the page asks a question that names the kind of person, never the person, and the
        checked people of that search join the event."""
        self.search(people=self.people[:1])
        event = self.made("1")
        self.press(event, "asked")
        self.press(event, "no")
        page = self.client.get(event).text
        self.assertIn("Nobody the check said yes to is left", page)
        question = unescape(re.search(r"<textarea[^>]*>([^<]*)", page).group(1))
        self.assertTrue(question.startswith("Tree experts in Ghent"))
        self.assertNotIn("Fern", question)
        with patch.object(self.worker, "submit") as submit:
            found = self.post(f"{event}/searches", question=question).rsplit("/", 1)[1]
        submit.assert_called_once_with(found)
        self.assertIn("Searching…", self.text(event))
        with self.store.tx() as conn:
            conn.execute("UPDATE guest_searches SET search_id = ?", (self.search("s3", self.people[1:3]).id,))
        self.assertIn("Add 2 checked people to this event", self.text(event))
        self.press(event, "add")
        self.assertIn("For the place of Ann Fern", self.text(event))

    def test_a_form_with_a_mistake_makes_no_event_and_says_what_is_wrong(self):
        """Each refused field has its own sentence, what was typed stays, and an unchecked search has no form."""
        self.search()
        answer = self.client.post("/events?search=s1", content=urlencode({"title": "Dinner", "day": "soon", "places": "0"}))
        self.assertEqual(answer.status_code, 400)
        for words in ("Choose a date.", "Give a number from 1 to 200.", 'value="Dinner"'):
            self.assertIn(words, answer.text)
        self.assertEqual(self.client.post("/events?search=s1", content=urlencode(
            {"title": "Dinner", "day": "2020-01-01", "places": "3"})).status_code, 400)
        self.assertIn("No events yet", self.text("/events"))
        self.search("s4", people=[])
        self.assertEqual(self.client.get("/events/new?search=s4").status_code, 400)
