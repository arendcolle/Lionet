// Walks one dinner from the first person to the day after: node design/5-one/check.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.location = { search: "" };
const { replay, now, invited, queue, unseen } = await import("./state.js");
const { own, answerBy } = await import("./letters.js");
const { history, warnings } = await import("./record.js");

const data = JSON.parse(await readFile(new URL("../shared/event.json", import.meta.url), "utf8"));
data.person = Object.fromEntries(data.people.map((p) => [p.id, p]));
const c = { found: new Set(data.people.map((p) => p.id)), finished: true, looked: new Set() };

function walk(places, answers) {
  const brief = { date: data.event.date, time: data.event.time, places };
  const log = [];
  const order = [];
  for (let i = 0; i < 400; i++) {
    const task = now(data, brief, replay(data, brief, log), c);
    order.push(task.is);
    const action = answers(task, i);
    if (!action) return { order, log, state: replay(data, brief, log), brief, task };
    log.push(action);
  }
  throw new Error(`no end after 400 steps: ${order.slice(-5)}`);
}
const yes = (t) => ({
  person: { t: "invite", id: t.id, write: !!t.of }, nobody: { t: "leave", kind: t.kind, n: t.n }, full: { t: "shown" }, head: { t: "write" }, round: { t: "round" },
  stage: { t: "stage", ids: [] }, letter: { t: "sent", ids: t.to, reminder: t.type === "reminder" }, answer: { t: "comes", id: t.id },
})[t.is];

const dinner = walk(12, yes);
assert.deepEqual([...new Set(dinner.order)], ["person", "full", "head", "letter", "nothing"]);
assert.equal(invited(dinner.state).length, 12);

const refusal = walk(12, yes);
refusal.log.push({ t: "travel", to: "week", picks: [], today: "2027-01-21", posted: "2027-01-14" }, { t: "regrets", id: "nakashima" });
const after = now(data, refusal.brief, replay(data, refusal.brief, refusal.log), c);
assert.deepEqual([after.is, after.id, after.of], ["person", "mbeki-sorensen", "nakashima"]);

const crossing = walk(12, (t) => (t.is === "head" ? null : yes(t)));
crossing.log.push({ t: "cross", out: ["vandersmissen"] }, { t: "said", id: "vandersmissen", text: "Next year." });
const place = now(data, crossing.brief, replay(data, crossing.brief, crossing.log), c);
assert.deepEqual([place.is, place.of], ["person", "vandersmissen"]);
crossing.log.push({ t: "invite", id: place.id });
const seen = replay(data, crossing.brief, crossing.log);
assert.deepEqual([now(data, crossing.brief, seen, c).is, unseen(seen), seen.people[place.id].instead], ["full", [place.id], null]);

const says = (id, s = dinner.state) => warnings(data, s, data.person[id]);
assert.deepEqual(says("amankwah"), ["Sent regrets for the lunch on dredging and coastal defence, October 2025"]);
assert.equal(history(data.person.amankwah), "Sent regrets in October 2025");
assert(!says("pimentel-lucinda").some((w) => w.includes("family name")));
assert(says("pimentel-declan").includes("Same family name as Lucinda Pimentel, who is on the list"));
assert.deepEqual(queue(data, dinner.state, c, "press", "ferreira-whitcomb"), ["nyambura-holt"]);

const everyNo = walk(12, (t) => (t.is === "person" ? { t: "no", id: t.id } : t.is === "why" ? { t: "why", id: t.id, why: "far" } : t.is === "course" ? { t: "course", why: "far", yes: true } : t.is === "empty" ? null : yes(t)));
assert.equal(invited(everyNo.state).length, 0);
const offered = everyNo.log.filter((a) => a.t === "no").map((a) => a.id);
assert.equal(new Set(offered).size, 30);
assert(offered.every((id) => data.person[id].verdict !== "no"));

const panel = walk(40, yes);
assert.equal(invited(panel.state).length, 30);

const later = walk(12, (t) => (t.is === "person" ? { t: "later", id: t.id } : t.is === "nothing" ? null : yes(t)));
assert.equal(later.task.until, "2026-12-28");

assert.equal(answerBy({ date: "2027-03-11" }, "2027-01-14"), "2027-02-18");
assert.equal(answerBy({ date: "2027-01-05" }, "2026-12-26"), "2027-01-01");

for (const p of data.people.filter((x) => x.verdict !== "no")) {
  assert(own(p), p.id);
  assert(own(p).rests.every((i) => p.facts[i].state !== "not confirmed" && p.facts[i].source), `${p.id} rests on something unconfirmed`);
}
console.log("OK: the order of tasks, the head's answer, the replacement, the warnings, and thirty letters without an unconfirmed fact");
