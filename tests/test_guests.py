import unittest
from datetime import UTC, date, datetime, timedelta

from lionet import guests
from lionet.contracts import (
    Candidate,
    FitOut,
    Guest,
    GuestChange,
    GuestFacts,
    Identifier,
    Person,
    Search,
    StepRun,
)
from tests.helpers import make_db, make_settings

AT = datetime(2027, 1, 4, 9, tzinfo=UTC)
DAY = date(2027, 3, 12)


def guest(n: int, status: str = "to_ask", **facts) -> Guest:
    """Guest n of a list, known as p1, p2 and so on; an answer gets a change at minute n."""
    history = [GuestChange(id=f"c{n}", person_id=f"p{n}", at=AT + timedelta(minutes=n), before="asked", after=status)]
    return Guest(**{"person_id": f"p{n}", "rank": n, "name": f"Person{n} Example{n}", "fit": "yes", "reason": "", "status": status,
                    "history": history if status in ("yes", "no") else []} | facts)


class SuggestTest(unittest.TestCase):
    def test_a_refused_place_goes_to_the_person_most_like_the_one_who_said_no(self):
        """The same employer comes first, then the same field and town, and both stand in the reason; the order of the
        list only decides between people who are equally unlike."""
        no = guest(1, "no", employer="Fern Lab", reason="Robotics engineer in Ghent.", place="Ghent")
        near = guest(4, reason="Robotics lawyer in Ghent.", place="Ghent, Belgium")
        mate = guest(5, employer="Fern Lab", reason="Robotics engineer.")
        pool = [guest(2, reason="Poet in Lille."), guest(3, reason="Painter in Rome."), near]
        first = guests.suggest([no, *pool, mate], 1)
        self.assertEqual([(s.guest.person_id, s.instead.person_id, s.close) for s in first], [("p5", "p1", True)])
        self.assertIn("Closest to Person1 Example1: also at Fern Lab", first[0].why)
        second = guests.suggest([no, *pool], 1)[0]
        self.assertEqual((second.guest.person_id, second.why),
                         ("p4", "Closest to Person1 Example1: also in Ghent, and both records say “Robotics”."))
        third = guests.suggest([no, *pool[:2]], 1)[0]
        self.assertEqual((third.guest.person_id, third.close), ("p2", False))
        self.assertIn("Nobody left stands out", third.why)

    def test_only_a_checked_yes_who_was_not_asked_and_not_skipped_moves_up(self):
        """Everyone the check doubts, staff skipped, was asked before or is a second record of someone asked stays out,
        and with nobody else there is no suggestion."""
        rows = [guest(1, "no", name="Ann Example"), guest(2, fit="partly"), guest(3, fit="no"), guest(4, skipped=True),
                guest(5, "no"), guest(6, name="Ann B. Example")]
        self.assertEqual(guests.suggest(rows, 3), [])

    def test_a_colleague_of_someone_at_the_table_waits_for_the_others(self):
        """One employer does not fill the room while other people fit, and the reason names the colleague once it does."""
        rows = [guest(1, "asked", employer="Fern Lab"), guest(2, employer="Fern Lab"), guest(3, employer="Oak Museum")]
        found = guests.suggest(rows, 3)
        self.assertEqual([s.guest.person_id for s in found], ["p3", "p2"])
        self.assertTrue(found[1].why.endswith("but Person1 Example1 of the same employer was asked already."))

    def test_each_open_place_gets_another_person_and_a_filled_place_none(self):
        """Suggestions never name someone twice, and there are as many as places without a guest who may still come."""
        rows = [guest(1, "no"), guest(2, "no"), guest(3, "yes"), guest(4, "asked"), *(guest(n) for n in range(5, 10))]
        found = guests.suggest(rows, 4)
        self.assertEqual({s.instead.person_id for s in found}, {"p1", "p2"})
        self.assertEqual(len({s.guest.person_id for s in found}), 2)
        self.assertEqual(guests.suggest(rows, 2), [])

    def test_a_replacement_who_says_no_leaves_the_place_to_the_next(self):
        """A place keeps the people who had it, so the next one is compared with all of them and each no is filled once."""
        rows = [guest(1, "no", employer="Fern Lab"), guest(2, "no", in_place_of="p1"), guest(3), guest(4, employer="Fern Lab")]
        self.assertEqual([g.person_id for g in guests.open_refusals(rows)], ["p2"])
        found = guests.suggest(rows, 1)
        self.assertEqual([s.guest.person_id for s in found], ["p4"])
        self.assertIn("Closest to Person2 Example2 and Person1 Example1", found[0].why)


    def test_a_person_staff_pick_themselves_is_said_to_be_their_pick(self):
        """The record never calls someone the closest or the next when staff passed over that person."""
        rows = [guest(1, "no", employer="Fern Lab"), guest(2, employer="Fern Lab"), guest(3, fit="partly")]
        self.assertEqual([s.why for s in guests.suggest(rows, 1, only="p3")], ["Picked by staff in place of Person1 Example1."])


class AskMoreTest(unittest.TestCase):
    def of(self, places: int, **count: int) -> tuple[int | None, str]:
        rows = [status for status, n in count.items() for _ in range(n)]
        return guests.ask_more([guest(n, status) for n, status in enumerate(rows, 1)], places)

    def test_no_number_before_five_answers_or_without_a_yes(self):
        """The page gives a number only when this event's own answers carry one."""
        self.assertEqual(self.of(8, asked=4, yes=1, no=3)[0], None)
        self.assertIn("4 of the 5 answers", self.of(8, asked=4, yes=1, no=3)[1])
        self.assertEqual(self.of(8, no=5)[0], None)

    def test_the_number_fills_the_places_at_the_share_of_yes_so_far(self):
        """Empty places divided by the share of yes, rounded up, less those who still have to answer; never below zero."""
        more, line = self.of(8, yes=3, no=3, asked=2)
        self.assertEqual(more, 8)
        self.assertIn("3 of 6 answers so far were yes, 2 still to come, 5 of 8 places not filled", line)
        self.assertEqual(self.of(8, yes=2, came=1, no=2, asked=8)[0], 1)
        self.assertEqual(self.of(5, yes=4, no=1, asked=6)[0], 0)
        self.assertEqual(self.of(3, yes=3, no=9), (0, "Every place is filled."))


class GuestStoreCase(unittest.TestCase):
    def setUp(self):
        self.settings = make_settings(self)
        self.store = make_db(self, self.settings)
        self.people = [self.person(name) for name in ("Ann Fern", "Bo Oak", "Cas Elm", "Dee Ash")]

    def person(self, name: str) -> Person:
        return self.store.resolve_person([Identifier(scheme="email", value=f"{name.split()[0].lower()}@example.org")], name)

    def search(self, search_id: str = "s1", people: list | None = None, verdicts: list[str] | None = None) -> Search:
        """A done search whose check gave each person a verdict, yes when none is given."""
        people = self.people if people is None else people
        found = Search(id=search_id, question="Tree experts in Ghent", status="done", created_at=AT, code_sha=None, dirty=False,
                       llm_mode="replay", settings_json="{}", boot_id="b")
        self.store.create_search(found)
        self.store.save_candidates(search_id, [
            Candidate(search_id=search_id, person_id=p.id, person_ids=[p.id], hit_person_ids=[p.id], card_person_ids=[p.id],
                      section="new", rank=n, score=1.0, lane_ranks={"seeds": n}) for n, p in enumerate(people, 1)], [])
        run = self.store.start_step(StepRun(id=f"fit-{search_id}", search_id=search_id, seq=0, step="fit", status="running",
                                            started_at=AT, input_model="FitIn"), "{}")
        out = FitOut(verdicts=dict(zip((p.id for p in people), verdicts or ["yes"] * len(people))),
                     reasons={p.id: f"{p.display_name} grows trees." for p in people}, whole=True)
        self.store.finish_step(run.model_copy(update={"status": "ok", "ended_at": AT}), out.model_dump_json())
        return found

    def event(self, places: int = 2, day: date = DAY) -> str:
        self.search()
        people = [GuestFacts(person_id=p.id, rank=n, fit="yes", reason="Grows trees.") for n, p in enumerate(self.people, 1)]
        return guests.create(self.store, title="Tree dinner", day=day, places=places, search_id="s1", people=people, now=AT).id

    def mark(self, list_id: str, n: int, *statuses: str) -> list[bool]:
        return [guests.mark(self.store, list_id, self.people[n].id, s, AT + timedelta(hours=n, minutes=m))
                for m, s in enumerate(statuses)]

    def of(self, list_id: str, n: int) -> Guest:
        return next(g for g in self.store.guests_of(list_id) if g.person_id == self.people[n].id)


class MarkTest(GuestStoreCase):
    def test_a_status_only_goes_forward_and_keeps_its_times(self):
        """Nobody answers before they were asked, a second press changes nothing, and each change stays with its time."""
        one = self.event()
        self.assertEqual(self.mark(one, 0, "yes", "asked", "asked", "yes", "came"), [False, True, False, True, True])
        self.assertEqual([(c.before, c.after) for c in self.of(one, 0).history],
                         [("to_ask", "asked"), ("asked", "yes"), ("yes", "came")])

    def test_undo_takes_back_the_last_change_only_once(self):
        """An older change of the guest and one undone before stay as they are; the undone one leaves the history."""
        one = self.event()
        self.mark(one, 0, "asked", "no")
        asked, no = [c.id for c in self.of(one, 0).history]
        self.assertEqual([guests.undo(self.store, one, c, AT) for c in (asked, no, no)], [False, True, False])
        self.assertEqual((self.of(one, 0).status, len(self.of(one, 0).history)), ("asked", 1))

    def test_a_replacement_keeps_whose_place_and_why_until_the_ask_is_undone(self):
        """The record can say later why someone was chosen, and an undone ask gives the place back."""
        one = self.event()
        self.mark(one, 0, "asked", "no")
        self.mark(one, 1, "asked")
        self.mark(one, 2, "asked")
        found = self.of(one, 2) if self.of(one, 2).in_place_of else self.of(one, 1)
        self.assertEqual(found.in_place_of, self.people[0].id)
        self.assertIn("Ann Fern", found.chosen)
        guests.undo(self.store, one, found.history[-1].id, AT)
        self.assertEqual([g.name for g in guests.open_refusals(self.store.guests_of(one))], ["Ann Fern"])

    def test_deleting_an_event_or_its_end_date_leaves_nothing_of_its_guests(self):
        """Statuses and their history go with the event; the end date is 24 months after it, also for 29 February."""
        self.assertEqual(guests.keep_date(date(2028, 2, 29)), date(2030, 2, 28))
        one = self.event()
        self.mark(one, 0, "asked", "no")
        self.assertEqual(self.store.delete_guest_lists_past(date(2029, 3, 12)), 0)
        self.assertEqual(self.store.delete_guest_lists_past(date(2029, 3, 13)), 1)
        for table in ("guest_lists", "guests", "guest_changes", "guest_searches"):
            self.assertEqual(self.store.conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 0, table)

    def test_people_of_a_further_search_join_once_behind_the_others(self):
        """Someone on the list already does not come in again, also not under a second record with the same name."""
        one = self.event()
        again = self.store.resolve_person([Identifier(scheme="email", value="other@example.org")], "Cas Elm")
        people = [GuestFacts(person_id=p.id, rank=n, fit="yes", reason="")
                  for n, p in enumerate((self.people[1], again, self.person("Eva Yew")), 1)]
        self.assertEqual([guests.add_people(self.store, one, people) for _ in range(2)], [1, 0])
        self.assertEqual([g.name for g in self.store.guests_of(one)][-1], "Eva Yew")

    def test_an_earlier_event_and_its_answer_are_told_in_one_line(self):
        """Only people who were asked have a line, and an event does not count for itself."""
        one = self.event()
        self.mark(one, 0, "asked", "no")
        line = lambda n, today=date(2027, 4, 1), but=None: guests.asked_before(self.store, [self.people[n].id], today, but)
        self.assertEqual((line(0), line(1), line(0, but=one)), ("Asked for “Tree dinner” in March, said no", None, None))
        self.assertEqual(line(0, date(2028, 4, 1)), "Asked for “Tree dinner” in March 2027, said no")
