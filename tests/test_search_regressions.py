"""Offline acceptance tests for retrieval, verification, and staff-visible results."""
import csv
import io
import itertools
import re
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from lionet import network, rank, stats
from lionet.contracts import Chip, Chips, ClaimDraft, Identifier, LaneHit, LaneOut, Source
from lionet.lanes import seeds
from lionet.steps import current_recorder
from lionet.web.app import create_app
from lionet.worker import now
from tests.helpers import StubHttp, StubLLM, make_db, make_settings
from tests.test_flows import write_claim
from tests.test_rank import found, hit_entry, v2


class SearchJourney(unittest.TestCase):
    """Run real SQLite, retrieval, resolution, ranking, persistence, and HTML rendering."""

    def setUp(self):
        settings = make_settings(self)
        self.store = make_db(self, settings)
        self.llm = StubLLM(error=AssertionError("Unexpected model call"))
        app = create_app(settings, self.llm, StubHttp())
        self.client = self.enterContext(TestClient(app, base_url="http://127.0.0.1"))
        self.worker = app.state.worker

    def member(self, key, name, fact):
        p = self.store.resolve_person([Identifier(scheme="seed", value=key)], name)
        write_claim(self.store, p.id, fact)
        network.add(self.store, [p.id], via="search", now=now())
        return p

    def search(self, term, *lanes, cost=0):
        chips = Chips(topics=[Chip(text=term, origin="edited")])
        job = self.worker.pool.submit(self.worker.create_search, term, chips, "edited").result(timeout=10)
        with patch("lionet.search.LANES", [seeds, *lanes]):
            done = self.worker.submit(job.id).result(timeout=15)
        self.assertEqual(done.status, "done", done.error)
        rows = self.store.list_candidates(job.id, kept_only=True)
        status = self.client.get(f"/searches/{job.id}/status").json()
        self.assertEqual((status["status"], status["people"]), ("done", len(rows)))
        steps = self.store.list_steps(job.id)
        self.assertAlmostEqual(sum(step.cost_usd for step in steps), cost)
        self.assertAlmostEqual(sum(c.cost_usd or 0 for s in steps for c in self.store.list_calls(s.id)), cost)
        return job.id, rows

    def cards(self, search_id):
        response = self.client.get(f"/searches/{search_id}/cards?shown=10")
        self.assertEqual(response.status_code, 200)
        return re.findall(r'id="card-([^"]+)"', response.text)

    # The current seed lane searches the claims index alone. These two desired
    # behaviors should become ordinary assertions when display names are indexed.
    @unittest.expectedFailure
    def test_network_member_is_retrievable_by_full_name_absent_from_claims(self):
        member = self.member("a", "Ada Sample", "proteomics")
        run, _ = self.search("Ada Sample")
        self.assertEqual(self.cards(run)[:1], [member.id])

    @unittest.expectedFailure
    def test_first_name_returns_whole_name_matches_and_excludes_partial_names(self):
        a = self.member("a", "Ada Sample", "proteomics")
        b = self.member("b", "Ada Example", "acoustics")
        self.member("c", "Adaline Test", "mathematics")
        run, _ = self.search("Ada")
        self.assertCountEqual(self.cards(run), [a.id, b.id])

    def test_separate_queries_and_an_empty_run_keep_their_own_cards_after_reopening(self):
        a = self.member("a", "Ada Sample", "proteomics")
        b = self.member("b", "Bea Sample", "acoustics")
        first, _ = self.search("proteomics")
        empty, _ = self.search("volcanology")
        other, _ = self.search("acoustics")
        again, _ = self.search("PROTEOMICS")
        self.assertEqual(len({first, empty, other, again}), 4)
        for run, ids in ((again, [a.id]), (other, [b.id]), (empty, []), (first, [a.id])):
            self.assertEqual(self.cards(run), ids)
        self.assertEqual({row.search_id: row.people for row in stats.searches(self.store)},
                         {first: 1, empty: 0, other: 1, again: 1})

    def test_three_routes_for_one_network_member_produce_one_card_and_three_route_ranks(self):
        person = self.member("a", "Ada Sample", "proteomics")

        def route(name):
            def run(ctx, inp):
                hit = LaneHit(person_id=person.id, name_key=person.name_key, lane=name, rank=1,
                              matched_on="proteomics", score=1.0)
                return LaneOut(lane=name, query=inp.question, hits=[hit], total_seen=1)
            return SimpleNamespace(name=name, run=run)

        for order in itertools.permutations(["openalex", "web"]):
            with self.subTest(order=order):
                run, rows = self.search("proteomics", *map(route, order))
                self.assertEqual(self.cards(run), [person.id])
                self.assertEqual(len(rows), 1)
                self.assertEqual((rows[0].section, rows[0].rank), ("network", 1))
                self.assertEqual(rows[0].lane_ranks, {"seeds": 1, "web": 1, "openalex": 1})

    def test_provider_failure_preserves_local_matches_and_reports_degraded_route(self):
        person = self.member("a", "Ada Sample", "proteomics")

        def unavailable(ctx, inp):
            raise TimeoutError("Provider timeout")

        run, _ = self.search("proteomics", SimpleNamespace(name="web", run=unavailable))
        self.assertEqual(self.cards(run), [person.id])
        self.assertEqual(self.store.failed_lanes(run), ["lane:web"])
        self.assertEqual(self.store.failed_lanes(self.search("acoustics")[0]), [])

    def test_totals_include_failed_route_charges_once_and_time_to_first_visible_match(self):
        self.member("a", "Ada Sample", "proteomics")

        def paid(ctx, inp):
            current_recorder().record("llm", "rank", 10, cost_usd=0.09)
            return LaneOut(lane="web", query=inp.question, hits=[], total_seen=0)

        def interrupted(ctx, inp):
            current_recorder().record("llm", "read", 5, cost_usd=0.03)
            raise TimeoutError("Failed after billing")

        run, _ = self.search("proteomics", SimpleNamespace(name="web", run=paid),
                             SimpleNamespace(name="openalex", run=interrupted), cost=0.12)
        empty, _ = self.search("volcanology")
        summary = {s.search_id: s for s in stats.searches(self.store)}
        self.assertAlmostEqual(summary[run].cost_usd, 0.12)
        self.assertEqual(summary[empty].cost_usd, 0)
        self.assertIsNone(summary[empty].first_person_seconds)
        self.assertLessEqual(0, summary[run].first_person_seconds)
        self.assertLessEqual(summary[run].first_person_seconds, summary[run].seconds)

    def test_email_and_phone_stay_with_the_right_namesake_in_profiles_and_export(self):
        a = self.member("a", "Ada Sample", "proteomics")
        b = self.member("b", "Ada Sample", "acoustics")
        network.not_same(self.store, a.id, b.id, now=now())
        expected = [("a@example.org", "617-555-0101"), ("b@example.org", "617-555-0102")]
        for person, contact in zip((a, b), expected, strict=True):
            for kind, value in zip(("email", "phone"), contact, strict=True):
                source = Source(id=person.id + kind, kind="page", url=f"https://example.org/{person.id}",
                                text=value, content_hash=person.id + kind)
                self.store.upsert_claim(ClaimDraft(person_id=person.id, kind=kind, value=value, quote=value,
                                                    quote_start=0, quote_end=len(value), source=source))
        for person, own, other in ((a, 0, 1), (b, 1, 0)):
            profile = self.client.get(f"/people/{person.id}")
            self.assertEqual(profile.status_code, 200)
            for value in expected[own]:
                self.assertIn(value, profile.text)
            for value in expected[other]:
                self.assertNotIn(value, profile.text)
        export = self.client.get("/people/export.csv")
        self.assertEqual(export.status_code, 200)
        records = csv.DictReader(io.StringIO(export.text.removeprefix("\ufeff")), delimiter=";")
        self.assertCountEqual([(r["email"], r["phone"]) for r in records], expected)

    def test_same_display_name_does_not_transfer_an_unrelated_profiles_claims(self):
        a = self.member("a", "Ada Sample", "proteomics")
        b = self.member("b", "Ada Sample", "acoustics")
        network.not_same(self.store, a.id, b.id, now=now())
        for term, match, wrong in (("proteomics", a, b), ("acoustics", b, a)):
            run, rows = self.search(term)
            self.assertEqual(self.cards(run), [match.id])
            self.assertEqual(rows[0].hit_person_ids, [match.id])
            self.assertNotIn(wrong.id, rows[0].card_person_ids)


class VerificationRank(unittest.TestCase):
    def test_target_stays_first_among_66_weaker_hits_before_and_after_verification(self):
        target = hit_entry("target", web=1, seeds=1, openalex=1)
        others = [hit_entry(f"other-{i:02}", web=i + 2) for i in range(66)]
        evidence = {p.person_ids[0]: found(job="known", fit="outside", km=800, only_openalex=False)
                    for p in others}
        evidence["target"] = found(job="known", fit="inside", km=1, only_openalex=False)
        for entries in [[target, *others], [*reversed(others), target]]:
            for verdicts in [{}, {key: "yes" for key in evidence},
                             {key: "no" for key in evidence if key != "target"}]:
                with self.subTest(target_first=entries[0] is target, checked=len(verdicts)):
                    result = rank.fuse("test", entries, {}, found=evidence, question=v2(),
                                       verdicts=verdicts, unsure=["target"] if len(verdicts) == 66 else [])
                    kept = [r for r in result if not r.cut_reason]
                    self.assertEqual((kept[0].person_id, kept[0].rank), ("target", 1))
                    self.assertEqual(len({r.person_id for r in result}), 67)
                    self.assertEqual([r.rank for r in kept], list(range(1, len(kept) + 1)))

    def test_negative_verdict_demotes_even_a_multi_route_favorite(self):
        entries = [hit_entry("favorite", web=1, seeds=1), hit_entry("supported", web=2)]
        evidence = {key: found(job="known", fit="inside", km=1, only_openalex=False)
                    for key in ("favorite", "supported")}
        for verdict, first in (({}, "favorite"), ({"favorite": "no", "supported": "yes"}, "supported")):
            rows = rank.fuse("test", entries, {}, found=evidence, question=v2(), verdicts=verdict)
            self.assertEqual([r.person_id for r in rows if r.rank == 1 and not r.cut_reason], [first])
