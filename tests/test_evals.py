import unittest
from pathlib import Path

from evals import collect, scorecard
from evals.questions import Question, folder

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

    def test_the_order_scores_one_with_the_best_people_first_and_less_otherwise(self):
        self.assertEqual(scorecard.ndcg([2, 1, 0], [0, 1, 2]), 1.0)
        self.assertLess(scorecard.ndcg([0, 1, 2], [0, 1, 2]), 1.0)

    def test_a_part_with_one_value_has_no_line(self):
        """A part splits the total only when the questions differ on it, so the first set prints no country."""
        other = ASK.model_copy(update={"id": "france-01", "country": "france"})
        rows = {"climate-01": {"good": 1}, "france-01": {"good": 2}}
        self.assertEqual(scorecard.groups([ASK, other], rows), [("not_set", [{"good": 1}]), ("france", [{"good": 2}])])


class CollectTest(unittest.TestCase):
    def test_a_cell_with_a_country_asks_for_people_who_work_there(self):
        """A cell without a country keeps its old request, so the first set can be collected again."""
        self.assertEqual(collect.request_of("france-health-culture", 2)["works_in"], "France")
        self.assertNotIn("works_in", collect.request_of("health-other", 2))


class DataFolderTest(unittest.TestCase):
    def test_a_named_folder_replaces_the_shared_one(self):
        """A second question set has its own labels and runs, so it never writes into the first."""
        self.assertEqual(folder("/data/world"), Path("/data/world"))
        self.assertEqual(folder(None).parts[-2:], (".claude", "eval-local"))


if __name__ == "__main__":
    unittest.main()
