import { load, play, next, memory } from "../shared/lionet.js";
import { capital, clauses, clock, count, day, DID, list, month, monthIndex, number, times } from "./words.js";
import { drawer } from "./drawer.js";
import { hit, read, tokens } from "./ask.js";
import { cardsPaper, handoverPaper, listPaper, storyPaper } from "./paper.js";

const $ = (id) => document.getElementById(id);
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const address = new URLSearchParams(location.search);
const show = address.get("show");
const kept = show ? { read: () => ({}), write() {}, clear() {} } : memory("4-memory");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const phone = matchMedia("(max-width: 1179px)");

const data = await load();
const EXAMPLE_OFFICE = "The Flemish delegation, Boston";
const today = new Date();
const thisMonth = today.getFullYear() * 12 + today.getMonth();
const now = { id: "now", title: data.event.title, date: data.event.date, place: data.event.city };
const noun = data.event.title.split(" ")[0].toLowerCase();
const seat = Object.fromEntries(data.seats.map((x) => [x.kind, x]));
const past = data.past_events.toSorted((a, b) => a.date.localeCompare(b.date));

const blank = () => ({ stage: "first", office: "", lists: false, bare: false, event: null, decisions: {}, answers: {}, notes: {}, given: {}, undo: [], last: null });
let s = { ...blank(), ...kept.read() };
const ui = { q: [], desk: { what: "none" }, revealed: past.length, hand: false, queue: [], returned: false, doing: "", folded: true, row: [], typed: "", lost: "" };
let stop = () => {};
const save = () => kept.write(s);

// What the drawer knows. Public pages name who came; regrets, contacts and notes come from the office's own lists.
const events = () => [...(s.bare || s.stage === "first" ? [] : past.slice(0, ui.revealed)), ...(s.event ? [now] : [])];
const byTitle = Object.fromEntries(past.map((e) => [e.title, e]));
const history = (p) => s.bare || s.stage === "first" ? [] : p.history
  .filter((h) => past.indexOf(byTitle[h.event]) < ui.revealed && (s.lists || h.outcome === "came" || h.outcome === "spoke"))
  .toSorted((a, b) => a.date.localeCompare(b.date));
const isGuest = (p) => history(p).length > 0;
const isIn = (p) => isGuest(p) || !!s.event?.found.includes(p.id);
const inside = () => data.people.filter(isIn);
const contact = (p) => {
  if (!s.lists) return null;
  const given = s.given[p.id];
  if (given) return data.colleague[given.to] || null;
  return p.known ? data.colleague[p.known.by] : null;
};
const soon = (c) => monthIndex(c.until) - thisMonth <= 3;
const first = (c) => c.name.split(" ")[0];
const note = (p) => s.notes[p.id] ?? (s.lists && p.known ? p.known.note : "");
const home = (p) => { const h = history(p); return h.length ? byTitle[h.at(-1).event].id : "now"; };
const ends = (p) => {
  const from = s.event && s.decisions[p.id]?.what === "invite" ? now.date : isGuest(p) ? history(p).at(-1).date : `${today.getFullYear()}-${today.getMonth() + 1}-1`;
  const [y, m] = from.split("-");
  return month(`${Number(y) + 3}-${m}-1`);
};

// Something on the desk pushes the drawer shut to its edge. It opens again when it is asked something.
const shut = () => s.stage === "drawer" && ui.desk.what !== "none";

// The event being prepared.
const decided = (p) => s.decisions[p.id];
const holds = (p) => decided(p)?.what === "invite" && s.answers[p.id] !== "declined";
const filled = (kind) => data.people.filter((p) => p.kind === kind && holds(p)).length;
const places = (kind) => seat[kind].count;
const allFilled = () => data.seats.reduce((n, x) => n + Math.min(x.count, filled(x.kind)), 0);
const searching = () => s.event && !s.event.done && !s.event.stopped;
function fits(p) {
  if (!s.event || decided(p) || filled(p.kind) >= places(p.kind)) return false;
  if (p.verdict === "yes") return true;
  // People who fit partly wait until nobody of their kind who fits is left.
  return p.verdict === "partly" && s.event.done && !data.people.some((x) => x.kind === p.kind && x.verdict === "yes" && !decided(x) && isIn(x));
}

// The question: every pressed handle narrows it.
const group = (key) => key.split(":")[0];
const value = (key) => key.slice(key.indexOf(":") + 1);
const asked = (g) => ui.q.filter((k) => group(k) === g).map(value);
const DIDS = { came: ["came", "spoke"], declined: ["declined"], "no answer": ["no answer"] };
function hits(p) {
  const did = asked("did").filter((d) => d !== "new");
  const years = asked("year");
  let h = history(p).map((x) => ({ ...x, id: byTitle[x.event].id }));
  if (s.event && decided(p)?.what === "invite") h.push({ id: "now", date: now.date, outcome: s.answers[p.id] || "asked" });
  if (asked("event").length) h = h.filter((x) => x.id === asked("event")[0]);
  const pairs = (did.length ? did : [null]).flatMap((d) => (years.length ? years : [null]).map((y) => [d, y]));
  const found = pairs.map(([d, y]) => h.findLast((x) => (!d || DIDS[d].includes(x.outcome)) && (!y || x.date.startsWith(y))));
  return found.every(Boolean) ? found : null;
}
function matches(p) {
  if (!ui.q.length) return false;
  if (asked("card").length) return asked("card").includes(p.id);
  if (asked("word").some((w) => !says(p, w.split(" ")))) return false;
  if (asked("who").some((id) => contact(p)?.id !== id)) return false;
  if (asked("kind").some((k) => p.kind !== k)) return false;
  if (asked("did").includes("new") && isGuest(p)) return false;
  if ((asked("did").some((d) => d !== "new") || asked("year").length || asked("event").length) && !hits(p)) return false;
  return asked("stand").every((w) => (w === "fit" ? fits(p) : w === "out" ? p.verdict === "no" : decided(p)?.what === w));
}
// More cards than this at once cannot be read in a drawer of this height.
const room = () => (phone.matches || shut() ? Infinity : Math.max(8, Math.floor(($("stage").clientHeight - 100) / 20)));
function raised() {
  const up = inside().filter(matches);
  if (up.length <= room() || !asked("stand").includes("fit")) return up;
  const kind = data.seats.map((x) => x.kind).find((k) => up.some((p) => p.kind === k));
  return up.filter((p) => p.kind === kind);
}
// For an event you go through the cards kind by kind, the people you asked before first.
const kinds = data.seats.map((x) => x.kind);
const byPlace = (people) => people.toSorted((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || isGuest(b) - isGuest(a) || a.found_at - b.found_at);
// Otherwise from the front of the drawer to the back.
const inOrder = (people) => {
  if (s.event && asked("stand").includes("fit")) return byPlace(people);
  const at = slots().map((x) => x.id);
  return people.toSorted((a, b) => (at.indexOf(b.id) - at.indexOf(a.id)) * (phone.matches ? -1 : 1));
};

function tone(p) {
  const c = contact(p);
  if (c && (soon(c) || (ui.desk.what === "handover" && ui.desk.id === c.id))) return "leaving";
  return isGuest(p) ? "known" : "new";
}
function fact(p) {
  const d = decided(p);
  if (s.event && d) return { fact: d.what === "invite" ? DID[s.answers[p.id] || "asked"] : d.what === "no" ? "not this time" : "later", stamp: true };
  if (tone(p) === "leaving") { const c = contact(p); return { fact: `${first(c)} leaves ${c.until}` }; }
  if (!matches(p)) return rest(p);
  if (asked("stand").includes("fit") || asked("kind").length) return { fact: isGuest(p) ? seat[p.kind].label : `${seat[p.kind].label}, new` };
  if (asked("who").length && p.known) return { fact: `last contact ${month(p.known.last)}` };
  const h = asked("did").some((x) => x !== "new") || asked("year").length || asked("event").length ? hits(p)?.at(-1) : null;
  return h ? { fact: `${DID[h.outcome]}, ${month(h.date)}` } : rest(p);
}
function rest(p) {
  if (isGuest(p)) return { fact: DID[history(p).at(-1).outcome] };
  return { fact: { yes: "new to us", partly: "new, fits partly", no: "not proposed" }[p.verdict] };
}
function slots() {
  return events().flatMap((e) => [
    { key: `e:${e.id}`, id: e.id, tab: true, section: e.id, title: esc(e.title), fact: month(e.date), pressed: asked("event").includes(e.id) || (e.id === "now" && ui.desk.what === "event" && ui.desk.id === "now") },
    ...inside().filter((p) => home(p) === e.id)
      .toSorted((a, b) => (e.id === "now" ? kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.found_at - b.found_at : a.name.localeCompare(b.name)))
      .map((p) => ({ key: `p:${p.id}`, id: p.id, section: e.id, name: esc(p.name), role: esc(p.role), org: esc(p.org), tone: tone(p), ...fact(p) })),
  ]);
}

// The answer above the drawer.
function answer() {
  const up = raised();
  const n = up.length;
  if (s.stage === "first") return ["This drawer keeps what your office did, and who came.", "Give me the name of your office. I look up its public events."];
  if (s.stage === "look") {
    if (!ui.revealed) return ["Reading what this office has published.", "Public pages only."];
    const e = past[ui.revealed - 1];
    return [`${capital(count(ui.revealed, "event", "events"))} so far.`, `${e.title}, ${e.place}, ${day(e.date)}.`];
  }
  if (s.stage === "found") {
    if (s.bare) return ["I found no public events of this office.", "Your first event will be the first tab. There is nothing to fill in."];
    return [`I found ${count(past.length, "event", "events")} since ${past[0].date.slice(0, 4)} and ${number(inside().length)} people who came. Nobody had to type this.`, ""];
  }
  if (ui.desk.what === "new") return ["The drawer answers first. Then I look outside.", ""];
  if (ui.desk.what === "handover") {
    const c = data.colleague[ui.desk.id];
    if (!c) return ["Who is leaving?", "The cards of their guests stand up, so that somebody can take them over."];
    const mine = theirs(c.id);
    const open = mine.filter((p) => !s.given[p.id]).length;
    if (!open) return [`Every guest of ${c.name} has a new contact or was let go.`, `Leaves in ${c.until}.`];
    return [`${c.name} leaves in ${c.until}. ${capital(count(open, "guest knows", "guests know"))} nobody else here.`, ""];
  }
  if (!ui.q.length) return welcome();
  if (ui.desk.what === "event" && ui.desk.id === "now") return dinner();
  const card = ui.desk.what === "card" && data.person[ui.desk.id];
  if (card && fits(card)) {
    const { kind } = card;
    const others = inside().filter((p) => p.kind === kind && fits(p)).length - 1;
    return [`${seat[kind].label}: ${filled(kind)}\u00a0of\u00a0${places(kind)} ${places(kind) === 1 ? "place" : "places"} filled.`, others ? `${capital(count(others, "other person fits", "other people fit"))} here too.` : "Nobody else fits here."];
  }
  if (asked("card").length) return about(data.person[asked("card")[0]]);
  if (asked("word").length && ui.q.length === 1 && n === 1) return about(up[0]);

  const kind = asked("kind")[0];
  const guests = up.filter(isGuest).length;
  const news = n - guests;
  const both = [guests && count(guests, "person you asked before", "people you asked before"), news && count(news, "new person", "new people")].filter(Boolean);
  if (asked("stand").includes("fit") && ui.q.every((k) => ["stand", "kind"].includes(group(k)))) {
    const all = inside().filter(matches);
    if (all.length > n) return [`${capital(count(all.length, "person fits", "people fit"))} this ${noun}.`, `I raise them kind by kind. ${seat[up[0].kind].label} first.`];
    if (kind) {
      const f = filled(kind);
      const label = `${seat[kind].label}: ${f} of ${places(kind)} ${places(kind) === 1 ? "place" : "places"} filled.`;
      if (n) return [label, `${capital(list(both))} ${n === 1 ? "stands" : "stand"} up.`];
      return [label, f >= places(kind) ? "The others stay in the drawer for another time." : searching() ? "I am still looking for them." : "I found nobody else I would put before you."];
    }
    return who(guests, news);
  }
  if (asked("event").length && ui.q.length === 1 && asked("event")[0] !== "now") {
    const tally = {};
    const order = ["spoke", "came", "declined", "no answer"];
    up.map((p) => hits(p)[0].outcome).toSorted((a, b) => order.indexOf(a) - order.indexOf(b)).forEach((o) => (tally[o] = (tally[o] || 0) + 1));
    return [`I know ${number(n)} of the people who were asked.`, `${capital(list(Object.entries(tally).map(([o, x]) => `${number(x)} ${DID[o]}`)))}.`];
  }
  const people = up.every((p) => came(p)) ? ["guest", "guests"] : ["person", "people"];
  if (!n) {
    const text = clauses(ui.q, 1, { colleague: data.colleague, noun });
    return ["Nobody.", kind || asked("word").length || asked("stand").length ? "" : asked("did").includes("new") && ui.q.length === 1 ? "Everyone in this drawer has been asked before." : `No guest ${text.replace("came at least once", "came").replace("has sent", "sent").replace("never answered", "left a letter unanswered")}.`];
  }
  const text = `${kind ? `${seat[kind].label}: ` : ""}${capital(count(n, ...people))} ${clauses(ui.q.filter((k) => group(k) !== "kind"), n, { colleague: data.colleague, noun })}.`;
  return [text, more(up)];
}
// Being asked is not the same as having come, so the two are never called guests together.
function who(guests, news) {
  if (guests) return [`${capital(count(guests, "person you asked before fits", "people you asked before fit"))} this ${noun}.`, searching() ? `For the rest I look outside.${news ? ` ${capital(count(news, "new person", "new people"))} so far.` : ""}` : news ? `And ${count(news, "new person", "new people")} from outside.` : ""];
  if (news) return [`${capital(count(news, "new person fits", "new people fit"))} this ${noun}.`, searching() ? "I am still looking." : ""];
  if (searching()) return ["I am looking outside.", "The first new people come within a minute."];
  return [`${capital(count(data.event.places - allFilled(), "place stays", "places stay"))} empty.`, "I found nobody else I would put there."];
}
function dinner() {
  const all = data.event.places;
  const n = allFilled();
  const up = inside().filter(fits);
  if (n === all) return [`${capital(number(all))} places, ${number(all)} people.`, "When an answer comes in, mark it beside the name."];
  if (!n || !up.length) return who(up.filter(isGuest).length, up.filter((p) => !isGuest(p)).length);
  return [`${capital(number(n))} of ${number(all)} places filled.`, `${capital(count(up.length, "more person fits", "more people fit"))}${searching() ? " so far. I am still looking" : ""}.`];
}
const about = (p) => [p.name, p.flags.includes("moved in 2026") ? sinceText(p) : `${pastLine(p)}.`];
function welcome() {
  const n = since().length;
  if (ui.back) return ["Since you last looked", ""];
  return [n ? `${capital(count(n, "thing", "things"))} to know first` : "The drawer is yours", ui.added ? ui.added : ""];
}
// One more thing worth knowing about the cards that stand up.
function more(up) {
  if (ui.q.length > 1) return "";
  const [did, who, year] = [asked("did")[0], asked("who")[0], asked("year")[0]];
  if (who) { const c = data.colleague[who]; return soon(c) ? `${c.name} leaves in ${c.until}.` : `${c.role}, here until ${c.until}.`; }
  if (did === "came") {
    const most = up.toSorted((a, b) => came(b) - came(a))[0];
    return came(most) > 1 ? `${most.name} came ${times(came(most))}, more than anyone.` : "";
  }
  if (did === "declined") { const again = up.filter((p) => came(p)).length; return again ? `${capital(number(again))} of them came another time.` : ""; }
  if (did === "no answer" && up.length === 1) { const h = history(up[0]).find((x) => x.outcome === did); return `${h.event}, ${month(h.date)}.`; }
  if (year) { const e = past.filter((x) => x.date.startsWith(year)); return e.length ? `To ${count(e.length, "event", "events")}: ${list(e.map((x) => x.title))}.` : ""; }
  return "";
}
const came = (p) => history(p).filter((h) => h.outcome === "came" || h.outcome === "spoke").length;
const theirs = (id) => data.people.filter((p) => id && isIn(p) && s.lists && (s.given[p.id] ? s.given[p.id].from === id : p.known?.by === id));
const sinceText = (p) => `Has a new job: ${p.role}, ${p.org}.`;

function since() {
  const lines = data.colleagues.filter((c) => s.lists && soon(c)).map((c) => ({ c, n: inside().filter((p) => contact(p)?.id === c.id).length })).filter((x) => x.n)
    .map(({ c, n }) => ({ text: `${c.name} leaves in ${c.until}. ${capital(count(n, "guest knows", "guests know"))} nobody else here.`, act: `data-do="press" data-key="who:${c.id}"` }));
  inside().filter((p) => isGuest(p) && p.flags.includes("moved in 2026")).forEach((p) => lines.push({ text: `${p.name} has a new job: ${p.role}, ${p.org}.`, act: `data-do="only" data-id="${p.id}"` }));
  return lines.slice(0, 3);
}

// What somebody has to know before they decide. The short form goes on the dinner sheet and on paper, the long form on the card.
const CARE = /\b(do not|don't|never|avoid|careful|agree in advance)\b/i;
const family = (p) => p.name.split(" ").at(-1);
function warnings(p) {
  const out = [];
  const add = (short, long = short, by = "") => out.push({ short, long, by });
  if (p.verdict === "partly") add("Fits partly");
  if (!p.facts[0].source) add("No page confirms this job", "No page confirms this job. Ask before you write it in a letter");
  const h = history(p).at(-1);
  if (h && ["declined", "no answer"].includes(h.outcome)) add(`${capital(DID[h.outcome])}, ${month(h.date)}`, `${capital(DID[h.outcome])} the last time: ${h.event}, ${month(h.date)}`);
  for (const f of p.flags) {
    if (f === "speaks Dutch") continue;
    const other = f.startsWith("same family name") && data.people.find((x) => x !== p && family(x) === family(p));
    add(other ? `Same family name as ${other.name}` : f === "moved in 2026" ? "Changed jobs in 2026" : capital(f));
  }
  const c = contact(p);
  if (c && soon(c)) add(`${first(c)} leaves ${c.until}`, `The only contact here, ${c.name}, leaves in ${c.until}`);
  note(p).split(/(?<=[.!?])\s+/).filter((x) => CARE.test(x)).forEach((x) => add(x.replace(/[.!?]$/, ""), x.replace(/[.!?]$/, ""), p.known && s.notes[p.id] === undefined ? data.colleague[p.known.by].name : ""));
  return out;
}

// Cards on the desk.
const state = { confirmed: "Confirmed", "one source": "One source", "not confirmed": "Not confirmed" };
const source = (f) => (f.source ? `<cite><a href="${esc(f.source.url)}" target="_blank" rel="noopener">${esc(f.source.name)}</a>, ${day(f.source.date)}</cite>` : "");
function cameLine(p) {
  const n = (o) => history(p).filter((h) => h.outcome === o).length;
  if (!isGuest(p)) return "New to us.";
  if (history(p).length === 1 && !came(p)) return ""; // the warning beside it says this, with its date
  return `${capital([came(p) && `came ${times(came(p))}`, n("declined") && `sent regrets ${times(n("declined"))}`, n("no answer") && `left ${count(n("no answer"), "letter", "letters")} unanswered`].filter(Boolean).join(", "))}.`;
}
function pastLine(p) {
  const h = history(p);
  if (!h.length) return "New to us";
  const c = came(p);
  const other = h.filter((x) => !["came", "spoke"].includes(x.outcome));
  const c2 = contact(p);
  return `${capital(list([c && `came ${times(c)}`, ...new Set(other.map((x) => DID[x.outcome]))].filter(Boolean)))}, last asked in ${month(h.at(-1).date)}${c2 ? `. Knows ${c2.name}` : ""}`;
}
function personCard(p) {
  const f = p.facts[0];
  const tie = [p.link || "No link with Flanders found", ...p.flags.filter((x) => x === "speaks Dutch").map(capital)].map((x) => x.replace(/\.$/, "")).join(". ");
  const h = history(p).toReversed();
  const c = contact(p);
  const given = s.given[p.id];
  const d = s.event && decided(p);
  const stamps = [
    d && [d.what === "invite" ? capital(DID[s.answers[p.id] || "asked"]) : d.what === "no" ? "Not this time" : "Later", d.why || "", now.title, now.date],
    ...h.map((x) => [capital(DID[x.outcome]), "", x.event, x.date]),
  ].filter(Boolean);
  const who = c ? `Knows ${c.name}${given ? "" : ` since ${p.known.since}`}. Here until ${c.until}.` : given ? `${data.colleague[given.from].name} let this contact go.` : s.lists && h.length ? "Knows nobody here yet." : "";
  const text = note(p);
  const care = warnings(p);
  return `<article class="card person ${tone(p)}" aria-labelledby="card-name"><h2 id="card-name">${p.title === p.role ? "" : esc(p.title)} ${esc(p.name)}</h2>
    ${care.length ? `<ul class="care" aria-label="Before you decide">${care.map((x) => `<li>${esc(x.long)}.${x.by ? ` <span>${esc(x.by)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    <div class="halves"><div>
      <p class="job">${esc(p.role)}&nbsp; <b>${f.source ? state[f.state] : "Not confirmed"}</b></p>
      <p class="org">${esc(p.org)}, ${esc(p.city)}</p>
      <p class="why">${esc(p.reason)}${p.verdict === "no" ? " <b>Not proposed</b>" : ""}</p>
      ${f.source ? `<blockquote>${esc(f.quote)}${source(f)}</blockquote>` : ""}
      <p class="tie">${esc(tie)}.</p>
      ${p.facts.length > 1 ? `<ul class="facts">${p.facts.slice(1).map((x) => `<li>${esc(x.says)}&nbsp; <b>${state[x.state]}</b></li>`).join("")}</ul>` : ""}
    </div><div>
      ${stamps.length ? `<ul class="stamps">${stamps.map(([what, why, title, date]) => `<li><b>${what}</b><span>${day(date)}<br>${esc(title)}${why ? `. ${esc(why)}` : ""}</span></li>`).join("")}</ul>` : `<p class="job">Never asked before.</p>`}
      ${who ? `<p class="who">${esc(who)}</p>` : ""}
      ${text || ui.desk.note ? `<label class="note"><span class="hide">Note</span><textarea data-note="${p.id}" rows="2" aria-describedby="note-help">${esc(text)}</textarea><small id="note-help">Write it as if the guest will read it. They may.</small></label>` : `<p class="note"><button type="button" class="turn" data-do="note">Add a note</button></p>`}
    </div></div>
    <footer><span>Checked ${day(today)}</span><span>Kept until ${ends(p)} unless asked again</span></footer></article>`;
}
// What this evening was in the story of one guest: a first time, a third time, or a no that later became a yes.
function after(p, e) {
  const h = history(p);
  const at = h.findIndex((x) => x.event === e.title);
  const there = (x) => ["came", "spoke"].includes(x.outcome);
  if (there(h[at])) return `${["first", "second", "third", "fourth", "fifth"][h.slice(0, at).filter(there).length] || "another"} time`;
  const later = h.slice(at + 1).find(there);
  return later ? `came in ${month(later.date)}` : h.slice(0, at).some(there) ? "had come before" : "has not come yet";
}
function pastCard(e) {
  const here = inside().map((p) => ({ p, h: history(p).find((x) => x.event === e.title) })).filter((x) => x.h);
  const rows = [["spoke", "Spoke"], ["came", "Came"], ["declined", "Sent regrets"], ["no answer", "Never answered"]].map(([o, label]) => [label, here.filter((x) => x.h.outcome === o).map((x) => x.p)]).filter(([, who]) => who.length);
  const there = here.filter((x) => ["came", "spoke"].includes(x.h.outcome)).length;
  return `<article class="card guide" aria-labelledby="card-name"><h2 id="card-name">${esc(e.title)}</h2>
    <p class="job">${day(e.date)}. ${esc(e.place)}.</p>
    <p class="org">${capital(count(e.guests, "guest", "guests"))} came. I know ${there ? number(there) : "none"} of them by name.</p>
    <dl>${rows.map(([label, who]) => `<div><dt>${label}</dt><dd>${who.map((p) => `<p><button type="button" data-do="take" data-id="${p.id}">${esc(p.name)}</button> <span>${after(p, e)}</span></p>`).join("")}</dd></div>`).join("")}</dl></article>`;
}
function tally() {
  const answers = Object.entries(s.answers).filter(([id]) => decided(data.person[id])?.what === "invite").map(([, a]) => a);
  const n = (a) => answers.filter((x) => x === a).length;
  const text = list([n("comes") && count(n("comes"), "comes", "come"), n("declined") && `${number(n("declined"))} sent regrets`].filter(Boolean));
  return text && `${capital(text)}.`;
}
// The places of one kind in a fixed order: who is invited, then who could be, then what is still open.
function seats(kind) {
  const held = data.people.filter((p) => p.kind === kind && holds(p));
  const could = byPlace(inside().filter((p) => p.kind === kind && fits(p)));
  const open = Math.max(0, places(kind) - held.length);
  return { rows: byPlace([...held, ...could.slice(0, open)]), open: Math.max(0, open - could.length), more: Math.max(0, could.length - open) };
}
const ANSWERS = [["comes", "Comes"], ["declined", "Sent regrets"], ["asked", "No answer"]];
function seatRow(p) {
  const brief = [cameLine(p), ...warnings(p).map((w) => `<b>${esc(w.short)}.</b>`)].filter(Boolean).join(" ");
  const name = `<button type="button" class="open" data-do="take" data-id="${p.id}">${esc(p.name)}</button><p>${brief}</p>`;
  if (!holds(p)) return `<li>${name}<button type="button" class="ask" data-do="seat" data-id="${p.id}" aria-label="Invite ${esc(p.name)}">Invite</button></li>`;
  return `<li class="in ${tone(p)}">${name}<fieldset class="reply"><legend class="hide">Answer from ${esc(p.name)}</legend>${ANSWERS.map(([a, text]) => `<label><input type="radio" name="r-${p.id}" value="${a}" data-reply="${p.id}" ${(s.answers[p.id] || "asked") === a ? "checked" : ""}><span>${text}</span></label>`).join("")}</fieldset></li>`;
}
function others() {
  const names = (people) => people.map((p) => `<button type="button" class="turn" data-do="take" data-id="${p.id}">${esc(p.name)}</button>`).join(", ");
  return [
    ["Sent regrets", data.people.filter((p) => decided(p)?.what === "invite" && s.answers[p.id] === "declined")],
    ["Not this time", data.people.filter((p) => decided(p)?.what === "no")],
    ["Later", data.people.filter((p) => decided(p)?.what === "later")],
    ["Not proposed", s.event.done ? data.people.filter((p) => p.verdict === "no" && isIn(p)) : []],
  ].filter(([, people]) => people.length).map(([label, people]) => `<div><dt>${label}</dt><dd>${names(people)}</dd></div>`).join("");
}
function nowCard() {
  const head = `<h2 id="card-name">${esc(now.title)}</h2>`;
  if (ui.desk.side === "back") return `<article class="card guide" aria-labelledby="card-name">${head}
    <p class="asked">${esc(s.event.text)}</p>
    <dl class="read">${data.event.understood.map((x) => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join("")}</dl>
    <footer><button type="button" class="turn" data-do="again">Change the question</button><button type="button" class="turn" data-do="turn">The places</button></footer></article>`;
  const large = data.event.places > 16;
  const rest = others();
  return `<article class="card guide sheetlike" aria-labelledby="card-name"><header>${head}<p>${day(now.date)}, ${data.event.time}. ${esc(now.place)}</p></header>
    <p class="heads"><b>${allFilled()} of ${data.event.places} places. ${tally()}</b>${data.people.some(holds) ? ANSWERS.map(([, text]) => `<span aria-hidden="true">${text}</span>`).join("") : ""}</p>
    ${data.seats.map((x) => {
      const { rows, open, more } = seats(x.kind);
      const could = rows.filter((p) => !holds(p)).length;
      return `<section class="kindrow"><h3>${esc(x.label)} <span>${Math.min(x.count, filled(x.kind))} of ${x.count}</span>${more ? button("press", `${capital(count(more, "more fits", "more fit"))}`, `class="turn" data-key="kind:${x.kind}"`) : ""}${large && could > 1 ? button("all", `Invite these ${number(could)}`, `class="ask" data-kind="${x.kind}"`) : ""}</h3>
        <ul>${rows.map(seatRow).join("")}${large ? (open ? `<li class="free">${capital(count(open, "place", "places"))} open</li>` : "") : `<li class="free">Open</li>`.repeat(open)}</ul></section>`;
    }).join("")}
    ${rest ? `<dl class="others">${rest}</dl>` : ""}
    <footer><span></span><button type="button" class="turn" data-do="turn">What I understood</button></footer></article>`;
}
function newCard() {
  return `<form class="card guide" data-form="event"><h2><label for="occasion">What are you holding, where, and for whom?</label></h2>
    <textarea id="occasion" rows="4" required>${esc(ui.draft ?? s.event?.text ?? "")}</textarea>
    <p class="hint">One sentence is enough.</p>
    <footer><button type="button" class="turn" data-do="example">Use the example ${noun}</button></footer></form>`;
}
function handover() {
  const c = data.colleague[ui.desk.id];
  if (!c) return `<ul class="choose">${data.colleagues.toSorted((a, b) => monthIndex(a.until) - monthIndex(b.until)).map((x) => { const n = theirs(x.id).length; return `<li><button type="button" data-do="leaver" data-id="${x.id}"><b>${esc(x.name)}</b><span>${esc(x.role)}, until ${x.until}</span><span>${n ? count(n, "guest", "guests") : "no guests"}</span></button></li>`; }).join("")}</ul>`;
  return `<ol class="give">${theirs(c.id).map((p) => {
    const g = s.given[p.id];
    return `<li class="card ${g ? "known" : "leaving"}"><h2>${esc(p.name)}</h2><p>${esc(p.role)}, ${esc(p.org)}<br>${esc(pastLine(p).split(". ")[0])}</p><p class="mono">${esc(note(p))}</p>
      ${g ? `<p class="done"><b>${g.to === "none" ? "Let go. The card stays, without a contact." : `Goes to ${esc(data.colleague[g.to].name)}.`}</b> <button type="button" class="turn" data-do="ungive" data-id="${p.id}">Take back</button></p>`
        : `<p class="to"><span>Give to</span>${data.colleagues.filter((x) => x.id !== c.id).map((x) => `<button type="button" data-do="give" data-id="${p.id}" data-to="${x.id}">${esc(first(x))}</button>`).join("")}<button type="button" class="turn" data-do="give" data-id="${p.id}" data-to="none">Let go</button></p>`}</li>`;
  }).join("")}</ol>`;
}

const button = (act, text, extra = "") => `<button type="button" data-do="${act}" ${extra}>${text}</button>`;
function desk() {
  const d = ui.desk;
  if (s.stage === "first" || s.stage === "look") return "";
  if (s.stage === "found") return s.bare ? "" : `<p class="say">Public pages do not say who sent regrets, or who here knows whom. Your own guest lists do.</p>`;
  if (d.what === "card") return personCard(data.person[d.id]);
  if (d.what === "event") return d.id === "now" ? nowCard() : pastCard(past.find((e) => e.id === d.id));
  if (d.what === "new") return newCard();
  if (d.what === "handover") return handover();
  if (!ui.q.length) {
    const lines = since();
    return lines.length ? `<ul class="since">${lines.map((x) => `<li><button type="button" ${x.act}>${esc(x.text)}</button></li>`).join("")}</ul>` : `<p class="say">Nothing new.</p>`;
  }
  return "";
}
function bar() {
  const d = ui.desk;
  if (s.stage === "found") return s.bare ? button("new", "New event", 'class="main"') : button("lists", "Add the example guest lists", 'class="main"') + button("open", "Leave them out");
  if (s.stage !== "drawer") return "";
  if (d.what === "new") return button("ask", "Ask the drawer", 'class="main"') + button("back", "Not now", 'class="quiet"');
  if (d.what === "handover") return data.colleague[d.id] ? button("paper", "Print the handover", 'class="main" data-paper="handover"') + button("handover", "Someone else", 'class="quiet"') : button("back", "Nobody", 'class="quiet"');
  if (d.what === "event" && d.id === "now") {
    const n = inside().filter(fits).length;
    return (n ? button("next", n === 1 ? "Look at the card" : "Look at them one by one", 'class="main"') : "")
      + (Object.keys(s.decisions).length ? button("paper", "The guest list", `data-paper="list" ${n ? "" : 'class="main"'}`) : "");
  }
  if (d.what === "card") {
    const p = data.person[d.id];
    const mine = s.event && decided(p);
    const walk = inOrder(raised());
    const at = walk.findIndex((x) => x.id === p.id);
    const quiet = (walk.length > 1 && at >= 0 && !(s.event && fits(p)) ? button("step", `Next card, ${at + 1} of ${walk.length}`, 'class="quiet"') : "") + button("back", "Put back", 'class="quiet"');
    if (!s.event || p.verdict === "no") return quiet;
    if (!mine) return button("decide", "Invite", 'class="main" data-what="invite" aria-keyshortcuts="i"') + button("decide", "Not this time", 'data-what="no" aria-keyshortcuts="n"') + button("decide", "Later", 'data-what="later" aria-keyshortcuts="l"') + quiet;
    if (mine.what === "invite") return ANSWERS.map(([a, text]) => button("answer", text, `data-what="${a}" aria-pressed="${(s.answers[p.id] || "asked") === a}"`)).join("") + quiet;
    return button("decide", "Invite after all", 'data-what="invite"') + quiet;
  }
  if (d.what === "event") return button("back", "Put back", 'class="quiet"');
  if (ui.q.length) return (raised().length ? button("next", raised().length === 1 ? "Take the card" : "Take the first card", 'class="main"') + button("paper", raised().length === 1 ? "Print it" : "Print these cards", 'data-paper="cards"') : "") + button("lower", "Lower the cards", 'class="quiet"');
  return (s.event ? button("event", `Back to the ${noun}`, 'class="main"') : button("new", "New event", 'class="main"')) + (s.lists ? button("handover", "Someone is leaving") : s.bare ? "" : button("lists", "Add the example guest lists")) + (events().length ? button("paper", "Print what happened here", 'class="quiet" data-paper="story"') : "");
}
const REASONS = ["Lives too far away", "Asked often already", "Not this subject"];
function last() {
  if (!s.last || s.stage !== "drawer" || ui.desk.what === "handover" || ui.desk.what === "new") return "";
  const { text, id, no } = s.last;
  const why = no && s.decisions[id]?.what === "no" ? s.decisions[id].why : null;
  if (ui.desk.what === "event") return `<p>${esc(text)} ${s.last.more ? esc(s.last.more) : ""} ${s.undo.length ? button("undo", "Take back", 'class="turn"') : ""}${s.last.further ? button("further", "Look further", 'class="turn"') : ""}</p>`;
  return `<p>${esc(text)} ${s.undo.length ? button("undo", "Take back", 'class="turn"') : ""}</p>${s.last.more ? `<p>${esc(s.last.more)}${s.last.further ? ` ${button("further", "Look further", 'class="turn"')}` : ""}</p>` : ""}${no && why === "" ? `<p class="why">Why, for whoever asks next? ${REASONS.map((r) => button("why", r, `class="turn" data-id="${id}"`)).join("")}</p>` : why ? `<p class="why">${esc(why)}. I noted it on the card.</p>` : ""}`;
}
function line() {
  if (!s.event) return s.office && s.office !== EXAMPLE_OFFICE && !s.bare ? "<p>This prototype knows only the example office. These are its events.</p>" : "";
  const news = s.event.found.filter((id) => !isGuest(data.person[id])).length;
  if (s.event.stopped) return `<p><b>The search stopped at ${s.event.stopped}.</b> The ${count(news, "new person", "new people")} you have ${news === 1 ? "is" : "are"} safe.</p>${button("goon", "Go on from here")}`;
  if (s.event.done) return `<p>Finished at ${s.event.done}. I looked at ${data.people.length} people, ${data.people.filter((p) => p.verdict === "yes").length} fit.</p>`;
  const sure = data.seats.reduce((n, x) => n + Math.min(x.count, data.people.filter((p) => p.kind === x.kind && p.verdict === "yes" && s.event.found.includes(p.id)).length), 0);
  return `<p>${ui.returned ? `You asked about a ${noun}: ${esc(data.event.title)}. ` : ""}${esc(ui.doing)}.</p><p>${sure} of ${data.event.places} places have a checked person. You can close this. I keep going.</p>`;
}
// Everything the ask line understands. The order is the order in which it matters.
function options() {
  const out = [];
  const add = (key, text, words, label = esc(text)) => out.push({ key, label, words: tokens(words) });
  const leaving = s.lists ? data.colleagues.toSorted((a, b) => monthIndex(a.until) - monthIndex(b.until)) : [];
  const person = (c) => { add(`who:${c.id}`, c.name, `${c.name} ${c.role}`, `Knows ${esc(first(c))}`); };
  if (s.event) {
    add("stand:fit", "To decide", "decide open fits");
    add("stand:invite", "Invited", "invited");
    add("stand:no", "Not this time", "not time");
    add("stand:later", "Later", "later");
    add("did:new", "New to us", "new unknown");
  }
  leaving.slice(0, 1).forEach(person);
  if (s.lists) add("did:declined", "Sent regrets", "sent regrets declined refused");
  if (s.lists) add("did:no answer", "Never answered", "never answered silent");
  if (!s.bare) add("did:came", "Came", "came come attended spoke");
  [...new Set(events().map((e) => e.date.slice(0, 4)))].reverse().forEach((y) => add(`year:${y}`, y, y));
  leaving.slice(1).forEach(person);
  if (s.event) data.seats.forEach((x) => add(`kind:${x.kind}`, x.label, x.label));
  events().toReversed().forEach((e) => add(`event:${e.id}`, e.title, e.title));
  return out;
}
const words = (p) => tokens(`${p.name} ${p.role} ${p.org} ${p.city}`);
const says = (p, asked) => asked.every((t) => words(p).some((w) => hit(t, w)));
const ONE = ["who", "kind", "stand", "event"]; // a person has one contact, one kind and one decision
function counted(q) {
  const before = ui.q;
  ui.q = q;
  const n = inside().filter(matches).length;
  ui.q = before;
  return n;
}
// At most five handles: what is pressed, and what would still narrow the answer. While somebody types, the handles that fit the word.
function keys() {
  if (s.stage !== "drawer" || (shut() && !phone.matches)) return "";
  const all = options();
  const t = tokens(ui.typed).at(-1);
  let row = [...all.filter((o) => t && o.words.some((w) => hit(t, w))), ...inside().filter((p) => t && tokens(p.name).some((w) => hit(t, w))).map((p) => ({ key: `card:${p.id}`, label: esc(p.name) }))].slice(0, 5);
  if (!row.length) {
    const pressed = ui.q.map((key) => all.find((o) => o.key === key) || { key, label: key.startsWith("card:") ? esc(data.person[value(key)].name) : key === "stand:out" ? "Not proposed" : esc(`"${value(key)}"`) });
    const n = counted(ui.q);
    const useful = all.filter((o) => {
      if (ui.q.includes(o.key) || ["kind", "event"].includes(group(o.key)) || asked("card").length || (ONE.includes(group(o.key)) && asked(group(o.key)).length)) return false;
      const m = counted([...ui.q, o.key]);
      return m > 0 && (!ui.q.length || m < n);
    });
    const want = [...pressed, ...useful.toSorted((a, b) => ui.row.includes(b.key) - ui.row.includes(a.key))].slice(0, Math.max(5, pressed.length));
    if (!ui.q.length) row = want;
    else {
      // A handle that stays keeps its place, so a second press at the same spot lets it go again.
      row = ui.row.map((k) => want.find((o) => o.key === k));
      want.filter((o) => !row.includes(o)).forEach((o) => { const gap = row.indexOf(undefined); if (gap < 0) row.push(o); else row[gap] = o; });
      row = row.filter(Boolean);
    }
    ui.row = row.map((o) => o.key);
  }
  return row.map((o) => `<button type="button" class="key" data-do="press" data-key="${esc(o.key)}" aria-pressed="${ui.q.includes(o.key)}" tabindex="-1">${o.label}</button>`).join("");
}
function question() {
  if (s.stage !== "first") return "";
  return `<form class="card new" data-form="office"><h2><label for="office">What is your office called, and where is it?</label></h2>
    <input id="office" autocomplete="organization" required>
    <footer><button type="button" class="turn" data-do="office">Use the example office</button><button class="main">Look it up</button></footer></form>`;
}

const put = (id, html) => { const el = $(id); if (el.dataset.html === html) return false; if (el.contains(document.activeElement) && document.activeElement.matches("textarea, input:not([type=radio])") && el.dataset.keep === deskKey()) return false; el.dataset.html = html; el.dataset.keep = deskKey(); el.innerHTML = html; return true; };
const deskKey = () => `${s.stage} ${ui.desk.what} ${ui.desk.id || ""} ${ui.desk.side || ""}`;
const box = drawer($("stage"), $("stack"), {
  onCard: (id) => take(id),
  onTab: (id) => tab(id),
  onHand: (on) => { ui.hand = on; if (!on && ui.queue.length) { ui.queue.splice(0).forEach(add); render(); } },
});

function render() {
  const radio = document.activeElement?.dataset?.reply;
  const focused = document.activeElement?.closest?.("[data-do]");
  const again = focused && ["key", "id", "what", "to"].reduce((q, k) => (focused.dataset[k] ? `${q}[data-${k}="${focused.dataset[k]}"]` : q), `[data-do="${focused.dataset.do}"]`);
  $("room").dataset.stage = s.stage;
  slide(shut() ? "shut" : "open");
  $("room").dataset.desk = ui.desk.what === "none" ? (ui.q.length ? "answer" : "none") : ui.desk.what;
  $("room").dataset.raised = ui.q.length ? "yes" : "no";
  put("keys", keys());
  const [big, small] = answer();
  if ($("big").textContent !== big) $("big").textContent = big;
  $("small").textContent = ui.desk.what === "event" && s.last ? "" : small;
  $("lost").textContent = ui.lost;
  put("nav", s.stage === "drawer" ? [s.event && button("whole", "Drawer", `aria-current="${!ui.q.length && ui.desk.what === "none"}"`), s.event && button("event", capital(noun), `aria-current="${ui.desk.what === "event" && ui.desk.id === "now"}"`), s.event && s.lists && button("handover", "Handover", `aria-current="${ui.desk.what === "handover"}"`), button("clear", "Start again")].filter(Boolean).join("") : "");
  put("desk", desk());
  put("bar", bar());
  put("last", last());
  put("question", question());
  $("holder").textContent = s.office || $("office")?.value || "";
  $("fold").textContent = shut() ? "Ask the drawer" : !ui.folded ? "Put the handles away" : ui.q.length && !asked("stand").includes("fit") ? "Narrow it down" : "Ask the drawer";
  $("fold").setAttribute("aria-expanded", !ui.folded);
  $("front").dataset.folded = ui.folded ? "yes" : "no";
  const text = line();
  $("line").hidden = !text;
  $("line").dataset.done = s.event?.done ? "yes" : "no";
  put("line", text);
  const up = raised();
  const cards = inside().length;
  $("down").textContent = !shut() && ui.q.length && cards > up.length ? `${capital(count(cards - up.length, "card stays", "cards stay"))} down` : "";
  box.update({ slots: slots(), edge: shut(), up: new Set(ui.desk.what === "handover" ? theirs(ui.desk.id).map((p) => p.id) : up.map((p) => p.id)), out: ui.desk.what === "card" ? ui.desk.id : null });
  // On a phone the search line stands on whatever is docked at the bottom.
  const dock = phone.matches && [$("bar"), $("front")].find((x) => getComputedStyle(x).position === "fixed" && x.offsetHeight);
  document.body.style.setProperty("--dock", `${dock ? dock.offsetHeight : 0}px`);
  const handles = [...$("front").querySelectorAll(".key")];
  if (handles.length) (handles.find((k) => k.dataset.key === ui.key) || handles.find((k) => k.ariaPressed === "true") || handles[0]).tabIndex = 0;
  const answers = (id) => document.querySelector(`[data-reply="${id}"]:checked`);
  if (focused && !focused.isConnected) (document.querySelector(again) || (focused.dataset.do === "seat" && answers(focused.dataset.id)) || $("big")).focus({ preventScroll: true });
  if (radio) (answers(radio) || document.querySelector('[data-do="undo"]') || $("big")).focus({ preventScroll: true });
}

// The drawer goes shut or open: the front end of it slides, and the cards follow.
function slide(to) {
  const box = document.querySelector(".cabinet");
  const from = $("room").dataset.drawer;
  if (from === to) return;
  const a = box.getBoundingClientRect();
  $("room").dataset.drawer = to;
  if (!from || still.matches || phone.matches) return;
  const b = box.getBoundingClientRect();
  const time = { duration: 240, easing: "cubic-bezier(.2,.9,.3,1)" };
  box.animate([{ transform: `translateX(${a.left - b.left}px)` }, { transform: "none" }], time);
  box.querySelector(".well").animate([{ transform: `scaleX(${a.width / b.width})` }, { transform: "none" }], time);
  $("front").animate([{ opacity: 0 }, { opacity: 1 }], time);
}

// A card comes out of the drawer onto the desk, and goes back the same way.
function fly(el, id, back, from = box.rect(id)) {
  if (!el || !from || still.matches || phone.matches) return null;
  const to = el.getBoundingClientRect();
  const away = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`;
  const frames = [{ transform: away }, { transform: "none" }];
  return el.animate(back ? frames.toReversed() : frames, { duration: back ? 170 : 260, easing: back ? "cubic-bezier(.5,0,.8,.6)" : "cubic-bezier(.2,.95,.3,1)" });
}
function leave() {
  const el = $("desk").querySelector("article.card");
  if (ui.desk.what !== "card" || !el || still.matches || phone.matches) return;
  const r = el.getBoundingClientRect();
  const copy = el.cloneNode(true);
  copy.classList.add("flying");
  copy.setAttribute("aria-hidden", "true");
  copy.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
  Object.assign(copy.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  document.body.append(copy);
  const { id } = ui.desk;
  // Where it goes is known only after the drawer has moved.
  queueMicrotask(() => { const move = fly(copy, id, true); if (move) move.onfinish = () => copy.remove(); else copy.remove(); });
}
function take(id) {
  const from = box.rect(id);
  leave();
  ui.desk = { what: "card", id };
  ui.folded = true;
  render();
  fly($("desk").querySelector("article.card"), id, false, from);
  const name = $("card-name");
  name.tabIndex = -1;
  name.focus({ preventScroll: true });
  if (phone.matches) scrollTo({ top: 0 });
}
function back() {
  const { what, id } = ui.desk;
  leave();
  ui.desk = s.event && asked("stand").includes("fit") && what !== "event" ? { what: "event", id: "now" } : { what: "none" };
  if (what === "event" && id !== "now") ui.q = [];
  render();
  if (what === "card") box.focus(id); else $("big").focus({ preventScroll: true });
}
function press(key) {
  const g = group(key);
  const on = ui.q.includes(key);
  leave();
  // Within a group that allows one answer, a new handle replaces the old one.
  ui.q = g === "card" ? [] : ui.q.filter((k) => k !== key && group(k) !== "card" && !(ONE.includes(g) && group(k) === g));
  if (!on) ui.q.push(key);
  if (g === "kind" && !on && !asked("stand").length) ui.q.push("stand:fit");
  if (g === "stand" && key !== "stand:fit") ui.q = ui.q.filter((k) => group(k) !== "kind");
  ui.desk = asked("event").length ? { what: "event", id: asked("event")[0] } : { what: "none" };
  ui.key = key;
  ui.typed = $("say").value = "";
  ui.lost = "";
  ui.folded = true;
  render();
  if (phone.matches) scrollTo({ top: 0 });
}
// What somebody typed on the ask line.
function say(text) {
  const { q, lost } = read(text, { options: options(), people: inside(), says, one: ONE });
  ui.lost = lost.length ? `I found nothing about "${lost.join(" ")}".` : "";
  if (!q.length) { render(); return; }
  const { lost: kept } = ui;
  if (q.length === 1 && group(q[0]) === "event") { tab(value(q[0])); return; }
  ui.q = q.slice(0, -1);
  press(q.at(-1));
  ui.lost = kept;
  render();
}
function tab(id) {
  if (id === "now") { leave(); ui.q = ["stand:fit"]; ui.desk = { what: "event", id }; ui.folded = true; ui.typed = $("say").value = ui.lost = ""; render(); return; }
  if (asked("event").includes(id)) { press(`event:${id}`); return; }
  ui.q = [];
  press(`event:${id}`);
}

// Decisions.
function remember() {
  s.undo.push(JSON.stringify({ decisions: s.decisions, answers: s.answers }));
  if (s.undo.length > 60) s.undo.shift();
}
function decide(ids, what, stay) {
  const p = data.person[ids[0]];
  remember();
  leave();
  s.decisions = { ...s.decisions };
  ids.forEach((id) => { s.decisions[id] = { what, why: "" }; s.answers = { ...s.answers }; delete s.answers[id]; });
  s.last = { id: p.id, no: what === "no", text: ids.length > 1 ? `${capital(number(ids.length))} people: invited.` : `${p.name}: ${{ invite: "invited", no: "not this time", later: "later" }[what]}.` };
  let to = null;
  if (what === "no") to = offer(p);
  if (!to && what !== "no") { const rest = inOrder(raised()); to = rest.find((x) => x.kind === p.kind) || rest[0]; }
  ui.desk = { what: "event", id: "now" };
  ui.q = ["stand:fit"];
  save();
  if (to && !stay) take(to.id); else { render(); if (!stay) $("big").focus({ preventScroll: true }); }
}
// Either no offers the next checked person for the same kind of place, once.
function offer(p) {
  const taken = new Set(data.people.filter((x) => decided(x) || !isIn(x)).map((x) => x.id));
  const to = filled(p.kind) < places(p.kind) ? next(data, p, taken) : null;
  if (to) s.last.more = `${to.name} fits the same place${to.verdict === "partly" ? ", partly" : ""}.`;
  else if (filled(p.kind) < places(p.kind)) Object.assign(s.last, { more: searching() ? "I have nobody else for this place yet." : "I have nobody else I would put before you for this place.", further: !searching() });
  return to;
}
function reply(id, what, stay) {
  const p = data.person[id];
  remember();
  s.answers = { ...s.answers, [id]: what };
  if (what === "asked") delete s.answers[id];
  s.last = { id, text: `${p.name}: ${{ comes: "comes", declined: "sent regrets", asked: "no answer yet" }[what]}.` };
  const to = what === "declined" ? offer(p) : null;
  if (what === "declined" && !stay) {
    leave();
    ui.q = ["stand:fit"];
    ui.desk = { what: "event", id: "now" };
    save();
    if (to) take(to.id); else render();
    return;
  }
  save();
  render();
}
function undo() {
  if (!s.undo.length) return;
  const { id } = s.last || {};
  const stay = ui.desk.what === "event";
  leave();
  Object.assign(s, JSON.parse(s.undo.pop()));
  s.last = { text: id ? `${data.person[id].name}: taken back.` : "Taken back." };
  ui.q = ["stand:fit"];
  save();
  if (id && !stay && !decided(data.person[id])) take(id); else { ui.desk = { what: "event", id: "now" }; render(); }
}

// The search outside.
function add(id) { if (!s.event.found.includes(id)) s.event.found.push(id); }
function search() {
  stop();
  const from = s.event.clock || 0;
  const later = (x, at) => ({ ...x, at: at - from, found_at: at - from });
  const rest = { people: data.people.filter((p) => !s.event.found.includes(p.id)).map((p) => later(p, p.found_at)), progress: data.progress.filter((x) => x.at > from).map((x) => later(x, x.at)) };
  ui.doing = data.progress.findLast((x) => x.at <= from)?.text || "Asking the drawer first";
  stop = play(rest, {
    onPerson: ({ id }) => {
      s.event.clock = data.person[id].found_at;
      if ((ui.hand || $("desk").matches(":active")) && !address.has("done")) ui.queue.push(id); else add(id);
      if (show === "error" && s.event.found.filter((x) => !isGuest(data.person[x])).length === 7 && !ui.stopped) { ui.stopped = true; stop(); s.event.stopped = clock(new Date()); }
      save();
      render();
    },
    onProgress: (x) => { ui.doing = x.text; render(); },
    onDone: () => { ui.queue.splice(0).forEach(add); s.event.done = clock(new Date()); ui.returned = false; save(); render(); },
  });
}
function ask(text) {
  // Asking again keeps every decision, and the cards they stand on.
  s.event = { text, found: (s.event?.found || []).filter((id) => s.decisions[id]), clock: 0, done: null, stopped: null };
  s.last = null;
  ui.draft = null;
  ui.q = ["stand:fit"];
  ui.desk = { what: "event", id: "now" };
  s.stage = "drawer";
  if (text !== data.event.question) s.last = { text: "This prototype knows only the example event, so it searches for that one." };
  save();
  render();
  search();
}

// The first day.
async function look(office) {
  s.office = office;
  s.stage = "look";
  ui.revealed = 0;
  render();
  const pace = address.has("done") || still.matches ? 0 : address.has("fast") ? 0.25 : 1;
  await wait(1100 * pace);
  if (show === "empty") { s.bare = true; s.stage = "found"; render(); return; }
  for (let i = 1; i <= past.length; i++) { ui.revealed = i; render(); await wait(1000 * pace); }
  s.stage = "found";
  save();
  render();
}

const acts = {
  office: () => { $("office").value = EXAMPLE_OFFICE; look(EXAMPLE_OFFICE); },
  lists: () => {
    const before = inside().length;
    s.lists = true;
    s.stage = "drawer";
    ui.added = `Your lists added ${count(inside().length - before, "person who never came", "people who never came")}, and who knows whom.`;
    save();
    render();
  },
  open: () => { s.stage = "drawer"; save(); render(); },
  press: (b) => press(b.dataset.key),
  only: (b) => { ui.q = [`card:${b.dataset.id}`]; ui.desk = { what: "none" }; render(); },
  take: (b) => take(b.dataset.id),
  next: () => { const [p] = inOrder(raised()); if (p) take(p.id); },
  seat: (b) => decide([b.dataset.id], "invite", true),
  step: () => { const walk = inOrder(raised()); take(walk[(walk.findIndex((p) => p.id === ui.desk.id) + 1) % walk.length].id); },
  turn: () => { ui.desk.side = ui.desk.side === "back" ? "front" : "back"; render(); scrollTo({ top: 0 }); },
  note: () => { ui.desk.note = true; render(); $("desk").querySelector("textarea").focus(); },
  back,
  lower: () => { ui.q = []; render(); $("big").focus({ preventScroll: true }); },
  whole: () => { leave(); ui.q = []; ui.desk = { what: "none" }; render(); },
  event: () => tab("now"),
  new: () => { s.stage = "drawer"; ui.q = []; ui.desk = { what: "new" }; render(); $("occasion").focus(); },
  again: () => { stop(); ui.q = []; ui.desk = { what: "new" }; render(); $("occasion").focus(); },
  example: () => { $("occasion").value = ui.draft = data.event.question; $("occasion").focus(); },
  ask: () => { const field = $("occasion"); if (field.reportValidity()) ask(field.value.trim()); },
  handover: () => { leave(); ui.q = []; ui.desk = { what: "handover" }; render(); },
  leaver: (b) => { ui.desk = { what: "handover", id: b.dataset.id }; render(); $("big").focus({ preventScroll: true }); },
  give: (b) => { s.given = { ...s.given, [b.dataset.id]: { from: ui.desk.id, to: b.dataset.to } }; save(); render(); },
  ungive: (b) => { const { [b.dataset.id]: _, ...rest } = s.given; s.given = rest; save(); render(); },
  decide: (b) => decide([ui.desk.id], b.dataset.what),
  all: (b) => decide(seats(b.dataset.kind).rows.filter((p) => !holds(p)).map((p) => p.id), "invite", true),
  answer: (b) => reply(ui.desk.id, b.dataset.what),
  why: (b) => { s.decisions[b.dataset.id].why = b.textContent; save(); render(); },
  undo,
  further: () => { s.last = { text: "I looked again and found nobody new. The place can stay empty." }; save(); render(); },
  goon: () => { s.event.stopped = null; render(); search(); },
  fold: () => {
    if (shut()) { leave(); ui.desk = { what: "none" }; ui.folded = false; } else ui.folded = !ui.folded;
    render();
    if (!phone.matches) $("say").focus({ preventScroll: true });
  },
  clear: () => { stop(); kept.clear(); location.search = [...address].filter(([k]) => ["fast", "data"].includes(k)).map(([k, v]) => (v ? `${k}=${v}` : k)).join("&"); if (!location.search) location.reload(); },
  paper: (b) => openPaper(b.dataset.paper),
  print: () => print(),
  close: () => { $("paper").hidden = true; document.body.classList.remove("reading"); ui.paper = null; render(); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  // The second click of a double click would decide about the next person, unseen.
  if (e.detail > 1 && (b?.matches('[data-do="decide"], [data-do="seat"]') || e.target.closest(".reply"))) { e.preventDefault(); return; }
  if (b) acts[b.dataset.do](b); else if (shut() && e.target.closest("#stage")) acts.fold();
});
document.addEventListener("change", (e) => { if (e.target.dataset.reply) reply(e.target.dataset.reply, e.target.value, true); });
document.addEventListener("pointerup", () => { if (ui.queue.length && !ui.hand) setTimeout(() => { ui.queue.splice(0).forEach(add); render(); }); });
document.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.dataset.form === "office") look($("office").value.trim()); if (e.target.dataset.form === "say") say($("say").value); });
document.addEventListener("input", (e) => {
  if (e.target.dataset.note) { s.notes = { ...s.notes, [e.target.dataset.note]: e.target.value }; save(); }
  if (e.target.id === "office") $("holder").textContent = e.target.value;
  if (e.target.id === "say") { ui.typed = e.target.value; ui.lost = ""; render(); }
  if (e.target.id === "occasion") ui.draft = e.target.value;
});
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.repeat && /^[inlz]$/i.test(e.key) && !e.target.matches("textarea, input:not([type=radio])"))) return;
  if (e.target.matches("textarea, input:not([type=radio])")) { if (e.key === "Escape") e.target.blur(); if (e.key === "ArrowDown" && e.target.id === "say") { e.preventDefault(); $("keys").querySelector(".key")?.focus(); } if (e.key === "Enter" && e.target.id === "occasion" && !e.shiftKey) { e.preventDefault(); acts.ask(); } return; }
  if (ui.paper) { if (e.key === "Escape") acts.close(); return; }
  if (e.target.matches(".key")) {
    const all = [...$("keys").children];
    const at = all.indexOf(e.target);
    const to = { ArrowRight: all[at + 1], ArrowLeft: all[at - 1], ArrowUp: $("say") }[e.key];
    if (e.key.startsWith("Arrow")) { e.preventDefault(); if (to) { ui.key = to.dataset.key || ui.key; if (to !== $("say")) all.forEach((k) => (k.tabIndex = k === to ? 0 : -1)); to.focus(); } return; }
    if (e.key === "Enter" && raised().length && e.target.ariaPressed === "true") { e.preventDefault(); acts.next(); return; }
  }
  const p = ui.desk.what === "card" && data.person[ui.desk.id];
  const what = { i: "invite", n: "no", l: "later" }[e.key.toLowerCase()];
  if (p && s.event && what && p.verdict !== "no" && !decided(p)) { e.preventDefault(); decide([p.id], what); }
  else if (e.key.toLowerCase() === "z" && s.event) undo();
  else if (e.key === "Escape") { if (ui.desk.what !== "none" && !(ui.desk.what === "event" && ui.desk.id === "now")) back(); else if (ui.q.length) acts.lower(); }
  else if (p && ["ArrowRight", "ArrowLeft"].includes(e.key) && !e.target.matches(".key")) { const walk = inOrder(raised()); const at = walk.indexOf(p); if (walk.length > 1 && at >= 0) take(walk[(at + (e.key === "ArrowRight" ? 1 : -1) + walk.length) % walk.length].id); }
});

// Paper.
const world = () => ({ data, s, now, noun, past, seat, today, esc, history, inside, contact, note, holds, decided, isGuest, pastLine, cameLine, warnings, theirs, ends, state });
function paper(what) {
  if (what === "handover") return handoverPaper(world(), ui.desk.id);
  if (what === "list") return listPaper(world());
  if (what === "cards") return cardsPaper(world(), inOrder(raised()));
  return storyPaper(world());
}
function openPaper(what) {
  ui.paper = what;
  $("paper").innerHTML = `<div class="tools">${button("print", "Print", 'class="main"')}${button("close", "Back to the drawer")}</div>${paper(what)}`;
  $("paper").hidden = false;
  document.body.classList.add("reading");
  scrollTo({ top: 0 });
  $("paper").querySelector("button").focus({ preventScroll: true });
}
addEventListener("beforeprint", () => {
  if (ui.paper || s.stage !== "drawer") return;
  $("paper").innerHTML = paper(ui.desk.what === "handover" && ui.desk.id ? "handover" : ui.q.length && raised().length && !asked("stand").includes("fit") ? "cards" : Object.keys(s.decisions).length ? "list" : "story");
});

// Where to start.
function begin() {
  ui.back = s.stage === "drawer";
  const example = () => Object.assign(s, { stage: "drawer", office: EXAMPLE_OFFICE, lists: true });
  if (show === "empty") return look(EXAMPLE_OFFICE);
  if (show || (address.has("done") && !s.event)) {
    example();
    ask(data.event.question);
    if (show === "missing") {
      data.person["mbeki-sorensen"].facts[0].source = null;
      stop();
      s.event.found = data.people.map((p) => p.id);
      s.event.done = clock(new Date());
      ui.q = ["stand:fit", "kind:wind_developer"];
      render();
      take("mbeki-sorensen");
    }
    if (show === "refused") {
      stop();
      s.event.found = data.people.map((p) => p.id);
      s.event.done = clock(new Date());
      for (const x of data.seats) data.people.filter((p) => p.kind === x.kind && p.verdict === "yes").slice(0, x.count).forEach((p) => (s.decisions[p.id] = { what: "invite", why: "" }));
      render();
      take("nakashima");
      reply("nakashima", "declined");
    }
    return;
  }
  if (s.event) {
    ui.q = ["stand:fit"];
    ui.desk = { what: "event", id: "now" };
    ui.returned = !s.event.done;
    if (!s.event.done && !s.event.stopped) search();
  }
  render();
}
begin();
$("office")?.focus({ preventScroll: true });
