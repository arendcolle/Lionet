"""The profiles lane: what it stores of a picked person, and what a failed search costs."""
import logging
import unittest

from lionet.contracts import Chips, LaneIn, PickedProfile, PickedProfiles, Search, SearchDescriptions
from lionet.lanes import profiles
from lionet.net import HttpError
from lionet.steps import StepContext
from lionet.worker import new_id, now
from tests.helpers import make_db, make_settings

ANN = {"name": "Ann Example - Wind | LinkedIn", "url": "https://www.linkedin.com/in/ann-example/?x=1",
       "description": "Position: North Wind  Director of Permits | Locality: Boston, Massachusetts | Education: KU Leuven"}
BOB = {"name": "Bob Sample", "url": "https://be.linkedin.com/in/bob-sample", "description": "Position: Clerk"}


class ProfilesLaneTest(unittest.TestCase):
    def setUp(self):
        self.settings = make_settings(self)
        self.store = make_db(self, self.settings)
        self.store.create_search(Search(id="s1", question="Who runs wind permits?", status="running", code_sha="abc", dirty=False,
                                        llm_mode="replay", settings_json="{}", boot_id="boot", created_at=now()))

    def run_lane(self, searches: dict[str, object], picks: list[PickedProfile]):
        def structured(_, task, data, schema):
            value = SearchDescriptions(descriptions=list(searches)) if schema is SearchDescriptions else PickedProfiles(people=picks)
            return type("Result", (), {"value": value})()

        def post(_, url, body, **kwargs):
            found = searches[body["objective"]]
            if isinstance(found, Exception):
                raise found
            return type("Response", (), {"json": lambda _: {"entities": found}})()

        http = type("Http", (), {"post": post, "get": lambda *a, **k: (_ for _ in ()).throw(HttpError("no city list"))})()
        ctx = StepContext(search_id="s1", store=self.store, llm=type("Llm", (), {"structured": structured})(), http=http,
                          now=now, new_id=new_id, log=logging.getLogger("lionet.step"), settings=self.settings)
        return profiles.run(ctx, LaneIn(search_id="s1", chips=Chips(), question="Who runs wind permits?"))

    def test_a_picked_person_keeps_only_what_the_profile_states(self):
        """A value the model wrote and the profile does not print makes no claim, and a school counts as studied there."""
        pick = PickedProfile(number=1, role="Director of Permits", employer="South Wind", place="Boston, Massachusetts",
                             belgium="KU Leuven", studied=True)
        out = self.run_lane({"wind": [ANN]}, [pick])
        (hit,) = out.hits
        claims = {(c.relation or c.kind): c.value for c in self.store.claims_of([hit.person_id])}
        self.assertEqual(claims, {"studied_at": "KU Leuven", "lives_in": "Boston, Massachusetts"})
        self.assertEqual((hit.lane, out.total_seen), ("profiles", 1))

    def test_a_profile_that_hides_the_surname_is_left_out(self):
        """An invitation needs a full name, and a middle initial does not count as a hidden surname."""
        rows = [{**BOB, "name": "Bob S.", "url": "https://www.linkedin.com/in/bob-s"}, {**ANN, "name": "Ann E. Example"}]
        self.assertEqual([r["name"] for r in profiles.merge([rows])], ["Ann E. Example"])

    def test_only_the_name_is_kept_and_a_page_titled_with_a_job_is_left_out(self):
        """Letters behind the name would hide that the researcher found the same person, and do not belong on a letter."""
        names = ["Ann van der Example, AIA, LEED AP", "Bob (Bo) Example (he/him) - Wind | LinkedIn", "eva example",
                 "Principal wind engineer, North Wind", "Wind Engineer at North Wind", "Ann"]
        rows = [{**ANN, "name": name, "url": f"https://www.linkedin.com/in/p{n}"} for n, name in enumerate(names)]
        self.assertEqual([profiles.who(r) for r in profiles.merge([rows])], ["Ann van der Example", "Bob Example", "eva example"])

    def test_a_failed_search_leaves_the_people_of_the_others(self):
        """One broken search costs its own people only; all of them broken is an error of the lane."""
        pick = PickedProfile(number=1, role="Director of Permits", employer="North Wind")
        out = self.run_lane({"broken": HttpError("down"), "wind": [ANN, BOB]}, [pick])
        self.assertEqual([self.store.get_persons([h.person_id])[h.person_id].display_name for h in out.hits], ["Ann Example"])
        with self.assertRaises(HttpError):
            self.run_lane({"broken": HttpError("down")}, [])


if __name__ == "__main__":
    unittest.main()
