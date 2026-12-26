import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from evals import judge, scorecard
from evals.questions import Question

ASK = Question(id="climate-01", text="Who could speak about the ocean?", domain="climate", role="speak", organizer="company",
               tie="not_asked", split="tune", event="An event", event_pages=[], invited=[{"name": "Ann Smith", "job_now": ""}])


class ScorecardTest(unittest.TestCase):
    def test_an_empty_place_and_a_person_without_a_label_both_count_as_no_good_answer(self):
        """The score is good people out of ten places, so a short list or an unknown person never raises it."""
        labels = {"climate-01|ann smith": {"score": 2, "wrong": ""}, "climate-01|bob jones": {"score": 1, "wrong": "kind"},
                  "health-01|cas unknown": {"score": 2, "wrong": ""}}
        people = [{"name": n} for n in ("Ann Smith", "Bob Jones", "Cas Unknown")]
        row = scorecard.score(ASK, {"people": people, "seconds": {"done": 90, "first": 10}, "usd": {"research": 1}}, labels)
        self.assertEqual((row["good"], row["partly"], row["unlabelled"], row["invited"]), (1, 1, 1, 1))
        self.assertEqual(scorecard.total([row]).split()[:2], ["10%", "33%"])

    def test_a_guest_known_only_from_the_event_s_own_site_is_not_found(self):
        """The event's site lists its guests, so reading it proves nothing about the next event, which has no such page."""
        ask = ASK.model_copy(update={"event_pages": ["https://www.ocean.org/2026/speakers"]})
        for pages, found in ((["https://ocean.org/people/ann"], 0), (["https://ocean.org/people/ann", "https://lab.edu/ann"], 1), ([], 1)):
            result = {"people": [{"name": "Ann Smith", "pages": pages}], "seconds": {"done": 90, "first": 10}, "usd": {}}
            self.assertEqual(scorecard.score(ask, result, {})["invited"], found, pages)

    def test_the_order_scores_one_with_the_best_people_first_and_less_otherwise(self):
        self.assertEqual(scorecard.ndcg([2, 1, 0], [0, 1, 2]), 1.0)
        self.assertLess(scorecard.ndcg([0, 1, 2], [0, 1, 2]), 1.0)


class JudgeTest(unittest.TestCase):
    def test_labels_another_judge_adds_meanwhile_are_kept(self):
        """Two judges can work at once, and a run without its labels would look worse than it is."""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "labels.json"

            def ask(prompt, asked, schema, model, tools):
                path.write_text(json.dumps({"climate-01|bob jones": {"score": 2}}))
                return judge.Labels(people=[{"id": "p1", "score": 1, "now": "", "wrong": "kind", "level": "senior", "why": ""}]), 0.1

            with mock.patch("evals.agent.ask", ask), mock.patch("builtins.print"):
                judge.label([judge.Pair(question="climate-01", name="Ann Smith", said="")], {"climate-01": ASK}, "sonnet", path)
            self.assertEqual({k: v["score"] for k, v in judge.read(path).items()}, {"climate-01|bob jones": 2, "climate-01|ann smith": 1})


if __name__ == "__main__":
    unittest.main()
