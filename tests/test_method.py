import ast
import logging
import threading
import unittest
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from lionet import check, evidence, method, present, rank, scout, search
from lionet.config import Settings
from lionet.contracts import (UNPARSED, Candidate, CheckAnswer, CheckIn, Chip, Chips, ClaimDraft, Entry, FactsAnswer,
                              FactsCheck, FitIn, FitOut, Identifier, LaneHit, LaneIn, LaneOut, Question, ScoutLeads, Search,
                              Source, SourcedAnswer, Span, StepRun)
from lionet.lanes import profiles
from lionet.lanes import scout as scout_lane
from lionet.llm import FixtureMissing
from lionet.net import HttpError
from lionet.steps import StepContext
from lionet.worker import Worker, new_id, now
from tests.helpers import make_db, make_settings

SRC = Path(search.__file__).parent
TEXT = "Who could speak about wind energy?"
ASK = Question(chips=Chips(topics=[Chip(text="wind energy", origin="edited")], version=2), country="US")


class MethodTest(unittest.TestCase):
    def test_every_method_names_lanes_that_exist_and_an_unknown_method_is_refused(self):
        """A method that names a lane Lionet does not have would silently search less."""
        known = {lane.name for lane in search.LANES}
        for name, how in method.METHODS.items():
            self.assertLessEqual(how.lanes, known, name)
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

    def run_check(self, people: list[Candidate], answer, ahead: bool = False):
        self.store.save_candidates("s1", people, [])
        llm = type("Llm", (), {"structured": lambda _, task, data, schema: type("R", (), {"value": answer(data)})()})()
        return check.run(StepContext(search_id="s1", store=self.store, llm=llm, http=None, now=now, new_id=new_id,
                                     log=logging.getLogger("lionet.step"), settings=self.settings),
                         FitIn(question=TEXT, chips=ASK.chips, ahead=ahead))

    def keep(self, answer: FitOut) -> None:
        """Store answer as the search's last finished check."""
        step = self.store.start_step(StepRun(id=new_id(), search_id="s1", seq=0, step="fit", status="running", started_at=now(),
                                             input_model="FitIn"), "{}")
        self.store.finish_step(step.model_copy(update={"status": "ok", "ended_at": now()}), answer.model_dump_json())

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

    def test_the_web_checks_go_to_new_people_first_and_past_the_limit_no_answer_gets_better(self):
        """The office's own people do not use up the checks, and whom the facts leave open is never called a part fit."""
        known = [self.candidate(f"Known {n}", n, section="network") for n in range(3)]
        named = [self.candidate(f"Named {n}", n, "scout") for n in range(check.MAX_WEB + 1)]
        looked_up = []

        def answer(data):
            if "people" in data:
                return FactsAnswer(people=[FactsCheck(number=n, fit="unsure") for n in range(1, len(known + named) + 1)])
            looked_up.append(data["person"].split("\n")[0])
            return CheckAnswer(fit="yes")

        out = self.run_check([*known, *named], answer)
        self.assertEqual(sorted(looked_up), [f"Named {n}" for n in range(check.MAX_WEB)])
        self.assertEqual(out.unsure, [c.person_id for c in [*known, named[-1]]])

    def test_an_own_contact_past_the_web_limit_keeps_the_answer_from_the_facts(self):
        """A "partly" sets an own contact aside, so running out of web checks must not turn a "yes" into one."""
        known = self.candidate("Known", 1, section="network")
        named = [self.candidate(f"Named {n}", n, "scout") for n in range(check.MAX_WEB)]

        def answer(data):
            if "people" in data:
                return FactsAnswer(people=[FactsCheck(number=1, fit="yes"), *(FactsCheck(number=n, fit="unsure") for n in range(2, len(named) + 2))])
            return CheckAnswer(fit="partly")

        self.assertEqual(self.run_check([known, *named], answer).verdicts[known.person_id], "yes")

    def test_a_check_ahead_keeps_only_clear_answers_and_looks_nothing_up(self):
        """More pages follow, so a doubtful person stays open for the last check, which then sees them."""
        sure, doubt = self.candidate("Ann Sure", 1, "scout"), self.candidate("Bea Doubt", 2, "scout")

        def answer(data):
            if "person" in data:
                return CheckAnswer(fit="yes")
            return FactsAnswer(people=[FactsCheck(number=1, fit="yes"), FactsCheck(number=2, fit="partly")])

        out = self.run_check([sure, doubt], answer, ahead=True)
        self.assertEqual((out.verdicts, out.unsure), ({sure.person_id: "yes"}, [doubt.person_id]))

    def test_a_check_ahead_leaves_the_word_matches_for_the_last_check(self):
        """A "yes" for a stored person never counts before the last check, so an early call on them is money lost."""
        people = [self.candidate("Ann Sure", 1, "scout"), self.candidate("Cas Stored", 1), self.candidate("Own Contact", 2, section="network")]
        self.assertEqual([c.person_id for c in check.candidates(people, ahead=True)], [people[2].person_id, people[0].person_id])
        self.assertEqual(len(check.candidates(people)), 3)

    def test_a_yes_from_a_profile_alone_is_looked_up_for_the_first_people(self):
        """A profile still says "present" after its owner died, so it must not put anyone in the first ten on its own.
        The researcher's people stand first, so only the places they leave there need a look."""
        named = [self.candidate(f"Named {n}", n, "scout") for n in range(1, check.TOP - 1)]
        people = [*named, *(self.candidate(f"Profile {n}", n, "profiles") for n in range(1, 5))]
        self.keep(FitOut(whole=True, verdicts={c.person_id: "yes" for c in people}))
        out = self.run_check(people, lambda data: CheckAnswer(fit="no", reason="Died in 2021."))
        self.assertEqual([out.verdicts[c.person_id] for c in people], [*["yes"] * len(named), "no", "no", "yes", "yes"])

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


class SwiftFlowTest(unittest.TestCase):
    def setUp(self):
        self.settings = make_settings(self).model_copy(update={"method": "swift"})
        self.store = make_db(self, self.settings)

    def lane(self, name: str, person: str, waits: threading.Event | None = None):
        found = self.store.resolve_person([Identifier(scheme="seed", value=person)], person)

        def run(ctx, inp):
            self.assertTrue(waits is None or waits.wait(10))
            return LaneOut(lane=name, query="", total_seen=1, hits=[LaneHit(
                person_id=found.id, name_key=found.name_key, lane=name, rank=1, score=1.0, matched_on="")])

        return SimpleNamespace(name=name, run=run)

    def search(self, parsed, checked: threading.Event) -> tuple[str, list[list[str]]]:
        """Run a search whose researcher ends once the first people are checked; gives the people of each facts call."""
        asked = []

        def structured(_, task, data, schema):
            if task == "parse":
                return SimpleNamespace(value=parsed())
            asked.append([line.split(". ", 1)[1] for line in data["people"].split("\n") if ". " in line])
            checked.set()
            return SimpleNamespace(value=FactsAnswer(people=[FactsCheck(number=n, fit="yes") for n in range(1, len(asked[-1]) + 1)]))

        worker = Worker(self.store, self.settings, llm=type("Llm", (), {"structured": structured})(), http=None)
        self.addCleanup(worker.shutdown)
        lanes = [self.lane("profiles", "Ann First"), self.lane("scout", "Bob Later", checked)]
        with mock.patch("lionet.search.LANES", lanes):
            return worker.execute(worker.create_search(TEXT).id).id, asked

    def test_the_first_people_are_checked_while_the_researcher_works_and_only_new_ones_after(self):
        """The researcher here waits for the first check, so a search that checks at the end would never finish."""
        start = TEXT.index("wind energy")
        parsed = Chips(topics=[Chip(text="wind energy", origin="parsed", span=Span(start=start, end=start + 11))], version=2)
        search_id, asked = self.search(lambda: parsed, threading.Event())
        self.assertEqual(self.store.get_search(search_id).chips, parsed)
        self.assertEqual(asked, [["Ann First"], ["Bob Later"]])
        self.assertEqual(self.store.get_search(search_id).status, "done")
        self.assertEqual(set(self.store.last_fit(search_id).verdicts.values()), {"yes"})
        self.assertEqual(len(self.store.last_fit(search_id).verdicts), 2)

    def test_a_question_that_cannot_be_parsed_still_gives_its_people(self):
        """The people search, the researcher and the check read the question itself, so a failed parse loses nobody."""
        def broken():
            raise ValueError("no answer")

        search_id, _ = self.search(broken, threading.Event())
        self.assertEqual((self.store.get_search(search_id).status, len(self.store.list_candidates(search_id, kept_only=True))), ("done", 2))


class AgainTest(unittest.TestCase):
    def test_few_people_send_the_researcher_out_once_more_before_the_check(self):
        """A second round costs time and money, so it runs once, only under FEW people, and is told every name found.
        An error in it leaves the first round's people."""
        for first, broken, rounds, checked in ((search.FEW, False, 1, search.FEW), (2, False, 2, 3), (2, True, 2, 2)):
            settings = make_settings(self).model_copy(update={"method": "swift"})
            store, given = make_db(self, settings), []
            names = [f"Ann {n}" for n in range(first)]

            def run(ctx, inp):
                given.append(inp.found)
                if inp.found is not None and broken:
                    raise ValueError("no answer")
                people = [store.resolve_person([Identifier(scheme="seed", value=n)], n) for n in (names if inp.found is None else ["Bob New"])]
                return LaneOut(lane="scout", query="", total_seen=1, hits=[LaneHit(
                    person_id=p.id, name_key=p.name_key, lane="scout", rank=at, score=1.0, matched_on="") for at, p in enumerate(people, 1)])

            def structured(task, data, schema):
                if task == "parse":
                    return SimpleNamespace(value=Chips(version=2))
                blocks = [line for line in data["people"].split("\n") if ". " in line]
                return SimpleNamespace(value=FactsAnswer(people=[FactsCheck(number=int(line.split(". ")[0]), fit="yes") for line in blocks]))

            worker = Worker(store, settings, llm=SimpleNamespace(structured=structured), http=None)
            self.addCleanup(worker.shutdown)
            with mock.patch("lionet.search.LANES", [SimpleNamespace(name="scout", run=run)]):
                found = worker.execute(worker.create_search(TEXT).id)
            self.assertEqual((found.status, len(given)), ("done", rounds))
            self.assertEqual(given[1:], [names] * (rounds - 1))
            self.assertEqual(len(store.last_fit(found.id).verdicts), checked)
            self.assertEqual(store.failed_lanes(found.id), [], "the page would say that the list may be incomplete")

    def test_the_second_round_asks_for_others_than_the_people_found(self):
        """Without the names the researcher finds the same people again."""
        settings = make_settings(self).model_copy(update={"method": "swift", "scout": True})
        asked = []

        def structured(task, data, schema):
            asked.append((task, data["found"]))
            return SimpleNamespace(value=ScoutLeads())

        http = SimpleNamespace(get=mock.Mock(side_effect=HttpError("no city list")))
        ctx = StepContext(search_id="s", store=make_db(self, settings), llm=SimpleNamespace(structured=structured), http=http, now=now,
                          new_id=new_id, log=logging.getLogger("lionet.step"), settings=settings)
        scout_lane.run(ctx, LaneIn(search_id="s", chips=ASK.chips, question=TEXT, found=["Ann Lead", "Bob Found"]))
        self.assertEqual(asked, [("research_again", "Ann Lead\nBob Found")])


class CountryTest(unittest.TestCase):
    def test_every_prompt_that_reads_the_office_s_country_gets_it(self):
        """An office outside the US sets its own country, and a call without it would look for people in no country."""
        settings = make_settings(self).model_copy(update={"country": "the Netherlands", "method": "swift"})
        store, asked = make_db(self, settings), {}

        def structured(task, data, schema):
            asked[task] = data
            raise FixtureMissing("none")

        http = SimpleNamespace(get=mock.Mock(side_effect=HttpError("no city list")))
        ctx = StepContext(search_id="s", store=store, llm=SimpleNamespace(structured=structured), http=http, now=now, new_id=new_id,
                          log=logging.getLogger("lionet.step"), settings=settings)
        person = store.resolve_person([Identifier(scheme="seed", value="Ann")], "Ann")
        store.list_candidates = lambda _: [Candidate(search_id="s", person_id=person.id, person_ids=[person.id], section="new", rank=1,
                                                     score=1.0, lane_ranks={"scout": 1})]
        scout.find(ctx, TEXT, ASK.chips, scout.STRONG)
        check.run(ctx, FitIn(question=TEXT, chips=ASK.chips))
        profiles.people(ctx, TEXT, [{"name": "Ann Example", "url": "", "description": ""}], [])
        with self.assertRaises(FixtureMissing):
            profiles.run(ctx, LaneIn(search_id="s", chips=ASK.chips, question=TEXT))
        readers = {f.stem for f in (SRC / "prompts").glob("*.md") if "<country>" in f.read_text()}
        self.assertEqual({task for task, data in asked.items() if data.get("country") == "the Netherlands"} - {"check_facts"}, readers - {"scout"})


class TieWordsTest(unittest.TestCase):
    def test_a_question_about_flemish_people_asks_for_a_tie_and_a_flemish_delegation_does_not(self):
        """The researcher starts before the question is parsed, so its words decide on the search for a tie."""
        for text, tied in (("Vlamingen in New York", True), ("KU Leuven alumni in Boston", True), ("Antwerp-born designers", True),
                           ("Who could host a visit for a Flemish delegation on plant science?", False), ("gentle robots", False)):
            self.assertEqual("tie" in scout.starts(text, UNPARSED), tied, text)
        self.assertNotIn("tie", scout.starts("Flemish poets", ASK.chips))


class WholeRankTest(unittest.TestCase):
    def test_without_an_answer_or_a_picked_person_the_word_matches_give_the_order(self):
        """A people search that finds nobody or a failed check leaves the list it had, and does not fold it away."""
        matching = evidence.Evidence(topic=evidence.Topic(words=("wind energy",), match=True), job="known")
        entries = [Entry(name_key="a", person_ids=["a"], hit_person_ids=["a"], lane_ranks={"seeds": 1})]
        out = [rank.fuse("s", entries, {}, {}, {"a": matching}, ASK, whole=whole)[0].tier for whole in (False, True)]
        self.assertEqual(out[0], out[1])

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

    def test_the_researcher_s_people_lead_the_people_the_check_confirmed(self):
        """A profile that repeats the question's words does not push down whom the researcher picked."""
        words = evidence.Evidence(topic=evidence.Topic(words=("wind energy",), match=True), job="known")
        found = {"profile": words, "picked": evidence.Evidence(), "partly": evidence.Evidence()}
        lanes = {"profile": {"profiles": 1}, "picked": {"scout": 9}, "partly": {"scout": 1}}
        entries = [Entry(name_key=p, person_ids=[p], hit_person_ids=[p], lane_ranks=lanes[p]) for p in found]
        out = rank.fuse("s", entries, {}, {}, found, ASK, {"profile": "yes", "picked": "yes", "partly": "partly"}, whole=True)
        self.assertEqual([c.person_id for c in out], ["picked", "profile", "partly"])

    def test_an_own_contact_who_fits_partly_makes_room_once_the_check_confirmed_someone(self):
        """The office's own contacts open the page, so one who fits only partly is set aside when others are confirmed.
        While nobody is confirmed the contact stays open."""
        entries = [Entry(name_key=key, person_ids=[key], hit_person_ids=[key], lane_ranks={lane: 1})
                   for key, lane in (("known", "seeds"), ("new", "scout"))]
        found = {key: evidence.Evidence() for key in ("known", "new")}
        for answer, place in (("yes", "unfit"), ("partly", None)):
            out = rank.fuse("s", entries, {"known": "in_list"}, {}, found, ASK, {"known": "partly", "new": answer}, whole=True)
            self.assertEqual({c.person_id: c.aside for c in out}, {"known": place, "new": None}, answer)

    def test_the_third_person_of_one_employer_stands_behind_the_others_of_the_tier(self):
        """A list keeps two people of one employer on top, and everyone in order when the question names an institution."""
        at = {"a": "times", "b": "times", "c": "times", "d": "globe"}
        found = {p: evidence.Evidence(employers=frozenset({e})) for p, e in at.items()}
        entries = [Entry(name_key=p, person_ids=[p], hit_person_ids=[p], lane_ranks={"scout": n}) for n, p in enumerate(at, 1)]

        def order(chips: Chips) -> list[str]:
            ask = Question(chips=chips, country="US")
            return [c.person_id for c in rank.fuse("s", entries, {}, {}, found, ask, dict.fromkeys(at, "yes"), [], whole=True)]

        self.assertEqual(order(Chips(version=2)), ["a", "b", "d", "c"])
        self.assertEqual(order(Chips(institutions=[Chip(text="Times", origin="edited")], version=2)), ["a", "b", "c", "d"])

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
