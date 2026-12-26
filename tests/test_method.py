import ast
import logging
import unittest
from datetime import UTC, datetime
from pathlib import Path

from lionet import check, evidence, method, present, rank, search
from lionet.config import Settings
from lionet.contracts import (Candidate, CheckAnswer, CheckIn, Chip, Chips, ClaimDraft, Entry, FactsAnswer, FactsCheck, FitIn,
                              FitOut, Identifier, Question, Search, Source, SourcedAnswer, StepRun)
from lionet.lanes import scout as scout_lane
from lionet.llm import FixtureMissing
from lionet.steps import StepContext
from lionet.worker import new_id, now
from tests.helpers import make_db, make_settings

SRC = Path(search.__file__).parent
TEXT = "Who could speak about wind energy?"
ASK = Question(chips=Chips(topics=[Chip(text="wind energy", origin="edited")], version=2), country="US")


class MethodTest(unittest.TestCase):
    def test_every_method_names_lanes_that_exist_and_an_unknown_method_is_refused(self):
        """A method that names a lane Lionet does not have would silently search less."""
        known = {lane.name for lane in search.LANES}
        for name, how in method.METHODS.items():
            self.assertLessEqual(how.lanes or set(), known, name)
        with self.assertRaises(ValueError):
            method.of(Settings(method="other"))

    def test_the_engine_imports_neither_the_pages_nor_the_evaluation(self):
        """The search engine runs without the web pages, and only the evaluation knows the evaluation."""
        pages = {"present", "web"}
        for path in SRC.rglob("*.py"):
            names = {alias.name if isinstance(node, ast.Import) else f"{node.module}.{alias.name}"
                     for node in ast.walk(ast.parse(path.read_text())) if isinstance(node, ast.Import | ast.ImportFrom)
                     for alias in node.names}
            self.assertFalse([n for n in names if n.split(".")[0] == "evals"], path.name)
            if path.stem in ("method", "check", "scout", "search", "rank", "extract", "llm") or path.parent.name == "lanes":
                self.assertFalse([n for n in names if n.startswith("lionet.") and n.split(".")[1] in pages
                                  and path.parent.name != "web"], path.name)


class LeadNameTest(unittest.TestCase):
    def test_a_middle_initial_on_the_page_does_not_hide_the_person_the_researcher_named(self):
        """Staff pages write a middle initial that press pages leave out."""
        self.assertTrue(scout_lane.same_person("Anna Peeters", "Anna R. Peeters"))
        self.assertFalse(scout_lane.same_person("Anna Peeters", "Bram R. Peeters"))


class CheckTest(unittest.TestCase):
    def setUp(self):
        self.settings = make_settings(self)
        self.store = make_db(self, self.settings)
        self.store.create_search(Search(id="s1", question=TEXT, status="done", code_sha="abc", dirty=False, llm_mode="replay",
                                        settings_json="{}", boot_id="boot", created_at=datetime(2026, 11, 3, tzinfo=UTC)))

    def candidate(self, name: str, at: int, lane: str = "seeds", section: str = "new", aside: str | None = None,
                  cut: str | None = None) -> Candidate:
        found = self.store.resolve_person([Identifier(scheme="seed", value=name)], name)
        return Candidate(search_id="s1", person_id=found.id, person_ids=[found.id], section=section, rank=at, score=1.0,
                         lane_ranks={lane: at}, hit_person_ids=[found.id], tier=3, aside=aside, cut_reason=cut)

    def run_check(self, people: list[Candidate], answer):
        self.store.save_candidates("s1", people, [])
        llm = type("Llm", (), {"structured": lambda _, task, data, schema: type("R", (), {"value": answer(data)})()})()
        return check.run(StepContext(search_id="s1", store=self.store, llm=llm, http=None, now=now, new_id=new_id,
                                     log=logging.getLogger("lionet.step"), settings=self.settings),
                         FitIn(question=TEXT, chips=ASK.chips))

    def test_one_person_is_checked_on_stored_facts_and_on_what_the_asker_told(self):
        """What the asker says about a person goes to the model as not confirmed, apart from the stored facts.

        A person Lionet does not hold is checked on the name and those words alone.
        """
        ann = self.candidate("Ann Good", 1).person_id
        source = Source(id="s", kind="page", url="https://example.org/ann", text="Ann Good builds wind farms", content_hash="h")
        self.store.upsert_claim(ClaimDraft(person_id=ann, kind="topic", value="wind farms", quote="wind farms", quote_start=16,
                                           quote_end=26, source=source))
        asked = []
        def answer(data):
            asked.append(data["person"])
            return SourcedAnswer(fit="yes", reason="Builds wind farms.", page="https://example.org/ann")
        for person_id, name in ((ann, "Ann Good"), (None, "Bo New")):
            llm = type("Llm", (), {"structured": lambda _, task, data, schema: type("R", (), {"value": answer(data)})()})()
            ctx = StepContext(search_id="s1", store=self.store, llm=llm, http=None, now=now, new_id=new_id,
                              log=logging.getLogger("lionet.step"), settings=self.settings)
            check.one(ctx, CheckIn(question=TEXT, name=name, person_id=person_id, told="met in Antwerp"))
        self.assertIn("wind farms", asked[0])
        self.assertNotIn("wind farms", asked[1])
        for block in asked:
            self.assertIn("not confirmed: met in Antwerp", block)

    def test_the_card_shows_what_the_last_finished_check_said(self):
        """The reason has one home, the check's stored answer, and the card reads it there."""
        ann = self.candidate("Ann Good", 1)
        self.store.save_candidates("s1", [ann], [])
        for at, reason in enumerate(("An older answer.", "Leads a wind company.")):
            given = StepRun(id=f"fit{at}", search_id="s1", seq=0, step="fit", status="running", started_at=now(), input_model="FitIn")
            kept = self.store.start_step(given, "{}")
            self.store.finish_step(kept.model_copy(update={"status": "ok", "ended_at": now()}),
                                   FitOut(reasons={ann.person_id: reason}).model_dump_json())
        (card,) = present.results(self.store, self.store.get_search("s1"), now().date()).cards
        self.assertEqual(card.why, "Leads a wind company.")

    def test_the_network_goes_first_then_the_researched_people_and_the_limit_cuts_the_rest(self):
        """Whoever can stand at the top of the page is checked first, and a researched person also when the word matches
        cut them or set them aside, since the check judges place and tie itself. A death stays a cut."""
        stored = [self.candidate(f"Stored {n}", n) for n in range(1, check.MAX_PEOPLE + 1)]
        known = [self.candidate(f"Known {n}", n, section="network") for n in range(1, check.MAX_NETWORK + 2)]
        named = [self.candidate("Ann Lead", 3, "scout"), self.candidate("Cas Away", 1, "scout", aside="outside"),
                 self.candidate("Dee Untied", 2, "scout", cut="no_tie")]
        died, hidden = self.candidate("Eli Gone", 4, "scout", cut="died"), self.candidate("Fay Cut", 1, cut="no_tie")
        picked = check.candidates([*stored, *named, *known, died, hidden])
        first = [*known[:check.MAX_NETWORK], named[1], named[2], named[0]]
        self.assertEqual([c.person_id for c in picked],
                         [c.person_id for c in [*first, *stored[:check.MAX_PEOPLE - len(first)]]])

    def test_a_failed_call_leaves_one_person_unsure_and_the_others_with_a_verdict_and_reason(self):
        """One failed look-up never costs the other people their verdict."""
        good, bad = self.candidate("Ann Good", 1), self.candidate("Bob Broken", 2)

        def answer(data):
            if "Bob" in data["person"]:
                raise ValueError("no answer")
            return CheckAnswer(fit="yes", reason="Leads a wind company.")

        out = self.run_check([good, bad], answer)
        self.assertEqual((out.verdicts, out.reasons, out.unsure, out.whole),
                         ({good.person_id: "yes"}, {good.person_id: "Leads a wind company."}, [bad.person_id], True))

    def test_clear_facts_settle_a_person_and_only_the_doubtful_ones_get_a_web_check(self):
        """A "no" on the facts settles anyone. A "yes" settles only a person whose pages this search read, because the
        pages of a stored person can be old."""
        named, doubt = self.candidate("Ann Lead", 1, "scout"), self.candidate("Bea Doubt", 2, "scout")
        stored, wrong = self.candidate("Cas Stored", 3), self.candidate("Dee Wrong", 4)
        first, looked_up = {"Ann Lead": "yes", "Bea Doubt": "unsure", "Cas Stored": "yes", "Dee Wrong": "no"}, []

        def answer(data):
            if "people" in data:
                blocks = [b.split(". ", 1) for b in data["people"].split("\n\n")]
                return FactsAnswer(people=[FactsCheck(number=int(n), fit=first[b.split("\n")[0]]) for n, b in blocks])
            looked_up.append(data["person"].split("\n")[0])
            return CheckAnswer(fit="partly")

        out = self.run_check([named, doubt, stored, wrong], answer)
        self.assertEqual(sorted(looked_up), ["Bea Doubt", "Cas Stored"])
        self.assertEqual(out.verdicts, {named.person_id: "yes", doubt.person_id: "partly", stored.person_id: "partly",
                                        wrong.person_id: "no"})

    def test_a_second_check_keeps_the_answers_of_the_first_and_asks_only_about_new_people(self):
        """The people checked while the researcher still works are not looked up again when it ends."""
        ann, bob, looked_up = self.candidate("Ann First", 1, "profiles"), self.candidate("Bob Later", 1, "scout"), []
        given = StepRun(id="fit0", search_id="s1", seq=0, step="fit", status="running", started_at=now(), input_model="FitIn")
        kept = self.store.start_step(given, "{}")
        self.store.finish_step(kept.model_copy(update={"status": "ok", "ended_at": now()}),
                               FitOut(whole=True, verdicts={ann.person_id: "no"}, reasons={ann.person_id: "Left."}).model_dump_json())

        def answer(data):
            looked_up.append(data["person"].split("\n")[0] if "person" in data else "facts")
            return CheckAnswer(fit="yes", reason="Leads.") if "person" in data else FactsAnswer(people=[])

        out = self.run_check([ann, bob], answer)
        self.assertEqual((out.verdicts, looked_up), ({ann.person_id: "no", bob.person_id: "yes"}, ["facts", "Bob Later"]))

    def test_missing_recordings_give_a_note_and_every_call_failing_raises(self):
        """A replay without recordings ends well, a broken check is reported."""
        def failing(error):
            def answer(data):
                raise error
            return answer

        people = [self.candidate("Ann Good", 1)]
        self.assertEqual(self.run_check(people, failing(FixtureMissing("none"))).verdicts, {})
        with self.assertRaises(ValueError):
            self.run_check(people, failing(ValueError("broken")))


class WholeRankTest(unittest.TestCase):
    def test_a_yes_on_the_whole_question_beats_word_matches_and_a_no_sets_aside(self):
        """With the check on the whole question, only its answer puts someone on top, also in the staff's own network."""
        matching = evidence.Evidence(topic=evidence.Topic(words=("wind energy",), match=True),
                                     belgian=evidence.Tie(grade="strong", kinds={"belgian_org": ("c",)}), job="known")
        found = {"words": matching, "lead": matching, "partly": evidence.Evidence(), "yes": evidence.Evidence(),
                 "no": matching, "known": matching}
        entries = [Entry(name_key=p, person_ids=[p], hit_person_ids=[p], lane_ranks={"scout" if p == "lead" else "seeds": n})
                   for n, p in enumerate(found, 1)]
        out = rank.fuse("s", entries, {"known": "in_list"}, {}, found, ASK,
                        {"yes": "yes", "partly": "partly", "no": "no", "known": "no"}, [], whole=True)
        new = {c.person_id: c.tier for c in out if c.section == "new" and not c.cut_reason and not c.aside}
        self.assertEqual(new, {"yes": 3, "partly": 4, "lead": 5, "words": 7})
        self.assertEqual(list(new), ["yes", "partly", "lead", "words"])
        self.assertEqual({c.person_id for c in out if c.aside == "unfit"}, {"no", "known"})

    def test_before_the_check_a_person_a_model_picked_stands_above_word_matches(self):
        """The first list shows the picked people on top, also when the word matches find no tie on them."""
        matching = evidence.Evidence(topic=evidence.Topic(words=("wind energy",), match=True),
                                     belgian=evidence.Tie(grade="strong", kinds={"belgian_org": ("c",)}), job="known")
        ask = Question(chips=Chips(topics=[Chip(text="wind energy", origin="edited")],
                                   tie=Chip(text="Belgian", origin="edited"), version=2), country="US")
        entries = [Entry(name_key=p, person_ids=[p], hit_person_ids=[p], lane_ranks={lane: 1})
                   for p, lane in (("words", "seeds"), ("picked", "profiles"))]
        out = rank.fuse("s", entries, {}, {}, {"words": matching, "picked": evidence.Evidence()}, ask, whole=True)
        self.assertEqual([(c.person_id, c.tier, c.cut_reason) for c in out], [("picked", 4, None), ("words", 7, None)])

    def test_a_yes_lifts_a_cut_for_a_missing_tie_and_an_old_record_moves_a_confirmed_person_nowhere(self):
        """The check judged the tie and what the person does today, so the word matches no longer cut or lower them."""
        ask = Question(chips=Chips(topics=[Chip(text="wind energy", origin="edited")],
                                   tie=Chip(text="Belgian", origin="edited"), version=2), country="US")
        old = evidence.Evidence(age=evidence.Age(back=40, first=1986))
        found = {"old": old, "fresh": evidence.Evidence(), "untied": evidence.Evidence()}
        entries = [Entry(name_key=p, person_ids=[p], hit_person_ids=[p], lane_ranks={"scout": n}) for n, p in enumerate(found, 1)]
        plain = {c.person_id: c.cut_reason for c in rank.fuse("s", entries, {}, {}, found, ask)}
        out = rank.fuse("s", entries, {}, {}, found, ask, {"old": "yes", "fresh": "yes"}, [], whole=True)
        self.assertEqual(plain, dict.fromkeys(found, "no_tie"))
        self.assertEqual([(c.person_id, c.cut_reason) for c in out], [("old", None), ("fresh", None), ("untied", "no_tie")])


if __name__ == "__main__":
    unittest.main()
