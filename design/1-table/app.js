import { load, play, next, memory } from "../shared/lionet.js";
import { shape, block, arrange, sides, share, apart, plan as drawing, look } from "./room.js";
import { lack, without, warnings, rivals, count, capital, people } from "./sentence.js";
import { sheets } from "./paper.js";
import { morph } from "./morph.js";

const options = new URLSearchParams(location.search);
const show = options.get("show");
const store = memory(`1-table${options.has("data") ? `-${options.get("data")}` : ""}`);
const app = document.querySelector("#app");
const small = matchMedia("(max-width: 1023px)");

const PLANS = {
  dinner: { label: "Dinner", words: /dinner|lunch|breakfast|supper|table/i, file: "event.json", places: 12 },
  panel: { label: "Panel", words: /panel|debate|stage|podium|discussion/i, file: "panel.json", places: 40 },
  reception: { label: "Reception", words: /reception|drinks|party/i, places: 84 },
  mentor: { label: "Mentor day", words: /mentor/i, places: 12, unit: "pairs" },
  trade: { label: "Trade mission", words: /mission|trade|matchmaking|compan/i, places: 12, unit: "tables" },
};
const ORDER = ["dinner", "panel", "reception", "mentor", "trade"];

const base = await load();
const basePlan = named(base.event.title) || "dinner";
const subject = base.event.title.replace(/^\S+\s+/, "");
let data = base;
let S = { step: "start" };
let stop = () => {};
let queued = false;
let focusNext = null;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const label = (long, short) => `<span class="long">${long}</span><span class="short">${short}</span>`;
const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const split = (p) => [p.name.slice(0, p.name.indexOf(" ")), p.name.slice(p.name.indexOf(" ") + 1)];

function named(text) {
  return ORDER.find((k) => PLANS[k].words.test(text));
}

// ---- The data behind each plan

async function dataFor(plan) {
  if (plan === basePlan) return base;
  const file = PLANS[plan].file;
  if (!file) return { ...base, people: [], person: {}, drawn: true, event: { ...base.event, title: `${PLANS[plan].label} ${subject}`, places: PLANS[plan].places } };
  const own = await (await fetch(new URL(`../shared/${file}`, import.meta.url))).json();
  return { ...base, ...own };
}

// ---- The room

const seatOf = (kind) => S.seats.find((s) => s.kind === kind);
const indexOf = (kind) => S.seats.findIndex((s) => s.kind === kind);
const placeOf = (id) => S.places.find((p) => p.who === id);
const answer = (id) => S.answers[id];
const isIn = (id) => answer(id) === "invited";
const toDecide = (p) => p.who && !answer(p.who);

function setOut(plan, said, places) {
  const counts = data.seats.map((s) => s.count);
  const numbers = share(counts, places || data.event.places);
  S = {
    step: "set", plan, said, seats: data.seats.map((s, i) => ({ ...s, count: numbers[i] })),
    places: [], left: 0, answers: {}, comes: {}, stage: plan === "panel" ? Array(data.event.on_stage || 4).fill(null) : null,
    seen: [], at: 0, doing: "", done: null, stopped: null, undo: [], log: null, open: null, front: null, fine: [],
  };
  arrangePlaces();
}

function arrangePlaces() {
  const order = S.seats.map((_, i) => i);
  const left = S.plan === "dinner" ? sides(S.seats.map((s) => s.count)) : order;
  const make = (i) => Array.from({ length: S.seats[i].count }, (_, n) => ({ id: `${S.seats[i].kind}-${n}`, kind: S.seats[i].kind, who: null }));
  const first = left.flatMap(make);
  S.places = [...first, ...order.filter((i) => !left.includes(i)).flatMap(make)];
  S.left = first.length;
}

// Puts the kinds back in even sides after a change of numbers, unless the user moved someone by hand.
function even() {
  if (S.plan !== "dinner" || S.moved) return;
  const left = sides(S.seats.map((s) => s.count));
  const by = (list) => list.flatMap((i) => S.places.filter((p) => p.kind === S.seats[i].kind));
  const first = by(left);
  S.places = [...first, ...by(S.seats.map((_, i) => i).filter((i) => !left.includes(i)))];
  S.left = first.length;
}

function change(kind, by) {
  const seat = seatOf(kind);
  if (by > 0) addPlace(kind);
  else {
    const mine = S.places.filter((p) => p.kind === kind);
    const out = mine.findLast((p) => !p.who) || mine.findLast((p) => !answer(p.who)) || mine.findLast((p) => !isIn(p.who));
    if (!out) return;
    const i = S.places.indexOf(out);
    if (i < S.left) S.left -= 1;
    S.places.splice(i, 1);
    seat.count -= 1;
  }
  even();
  settle();
}

function addPlace(kind) {
  const last = S.places.findLastIndex((p) => p.kind === kind);
  const i = last < 0 ? S.places.length : last + 1;
  const place = { id: `${kind}-${Date.now()}`, kind, who: null };
  S.places.splice(i, 0, place);
  if (last >= 0 && last < S.left) S.left += 1;
  seatOf(kind).count += 1;
  return place;
}

// Everyone who fits and has no place yet, those who fit fully first.
function door(kind) {
  const here = new Set(S.places.map((p) => p.who));
  return S.seen.map((id) => data.person[id])
    .filter((p) => p && p.verdict !== "no" && !here.has(p.id) && (!answer(p.id) || answer(p.id) === "later") && (!kind || p.kind === kind))
    .sort((a, b) => (a.verdict === "yes" ? 0 : 1) - (b.verdict === "yes" ? 0 : 1));
}

// People who fit partly take a place only when nobody better can still come.
function settle() {
  for (const place of S.places) {
    if (place.who) continue;
    const p = door(place.kind).find((x) => !answer(x.id) && (x.verdict === "yes" || S.done || place.asked));
    if (p) place.who = p.id;
  }
}

const isTable = () => S.plan === "dinner" && S.places.length <= 16;

// Seats a guest away from the people a colleague names, until the user moves someone by hand.
function keepApart() {
  if (!isTable() || S.moved || S.step !== "people") return;
  S.places = apart(S.places, S.left, (a, b) => !!a.who && rivals(data.person[a.who], data.person[b.who] || b));
}

function besides(place) {
  const i = S.places.indexOf(place);
  return isTable() ? [i !== S.left && S.places[i - 1], i !== S.left - 1 && S.places[i + 1]].filter(Boolean) : [];
}

const rival = (place) => besides(place).map((p) => data.person[p.who]).find((q) => q && (rivals(data.person[place.who], q) || rivals(q, data.person[place.who])));

function snapshot() {
  const { places, seats, left, answers, comes, stage, fine, log, open } = S;
  return JSON.stringify({ places, seats, left, answers, comes, stage, fine, log, open });
}

function remember() {
  S.undo = [...S.undo, snapshot()].slice(-80);
}

function undo() {
  if (!S.undo.length) return;
  Object.assign(S, JSON.parse(S.undo.pop()));
  settle();
}

function decide(id, what) {
  if (answer(id) === what) return;
  remember();
  const p = data.person[id];
  let place = placeOf(id);
  if (what === "invited" && !place) place = placeFor(p);
  S.answers[id] = what;
  delete S.comes[id];
  let then = null;
  if (what === "no" || what === "regrets") {
    if (S.stage) S.stage = S.stage.map((x) => (x === id ? null : x));
    if (place) {
      const waiting = new Set(door(p.kind).filter((x) => !answer(x.id)).map((x) => x.id));
      const taken = new Set(data.people.filter((x) => !waiting.has(x.id)).map((x) => x.id));
      then = next(data, p, taken)?.id || null;
      Object.assign(place, { who: then, asked: true, was: what === "regrets" ? id : null });
    }
  }
  S.log = { id, what, then, asked: !!place };
  go(place, what);
}

// Someone from the door takes the place of a person nobody decided on, or gets a place of their own.
function placeFor(p) {
  const mine = S.places.filter((x) => x.kind === p.kind);
  const place = mine.find((x) => !x.who) || mine.findLast((x) => !isIn(x.who)) || addPlace(p.kind);
  place.who = p.id;
  return place;
}

// The next person to open is one the sentence asks for, so the words and the room stay together.
function nextToDecide(from) {
  const l = lack(view());
  const asked = S.places.find((p) => toDecide(p) && (p.kind === l.kind || l.wanted?.includes(p.who)));
  if (asked) return asked;
  const i = S.places.indexOf(from);
  const round = [...S.places.slice(i + 1), ...S.places.slice(0, i + 1)];
  const order = [...round.filter((p) => p.kind === from?.kind), ...round.filter((p) => p.kind !== from?.kind)];
  return order.find(toDecide) || order.find((p) => p !== from && p.who && !isIn(p.who));
}

const isFull = () => S.places.length > 0 && S.places.every((p) => isIn(p.who));

function go(place, what) {
  if (isFull() || (S.done && !S.places.some(toDecide) && S.places.every((p) => !p.who || isIn(p.who)))) {
    if (what !== "regrets" || isFull()) return void Object.assign(S, { open: null, front: null });
  }
  if ((what === "no" || what === "regrets") && place) S.open = { place: place.id };
  else if (what === "no" || what === "later" || what === "invited") {
    const to = nextToDecide(place || S.places[0]);
    if (to) S.open = { place: to.id };
    else if (place) S.open = { place: place.id };
  }
  if (S.open?.place) S.front = S.places.find((p) => p.id === S.open.place)?.kind;
}

const unit = () => PLANS[S.plan].unit || "places";

function view() {
  const all = (ids) => ids.map((id) => data.person[id]);
  const standing = S.places.map((p) => p.who).filter(Boolean);
  return {
    seats: S.seats, places: S.places.length, finished: !!S.done, stage: S.stage, fine: S.fine,
    invited: all(standing.filter(isIn)),
    ready: all(standing.filter((id) => !isIn(id))),
    waiting: [...all(standing.filter((id) => !isIn(id))), ...door()],
    open: S.places.filter((p) => !isIn(p.who)).length,
    drawn: data.drawn && PLANS[S.plan].label.toLowerCase(), unit: unit(),
    flanders: data.event.understood.find((l) => l.label === "Flanders")?.value,
  };
}

// ---- The search

function search() {
  stop();
  S.stopped = null;
  if (S.done || data.drawn) return;
  const t = S.at;
  const rest = {
    people: data.people.filter((p) => !S.seen.includes(p.id)).map((p) => ({ ...p, found_at: Math.max(0, p.found_at - t) })),
    progress: [...data.progress.filter((p) => p.at > t).map((p) => ({ ...p, at: p.at - t })), { at: Math.max(0, 168 - t), over: true }],
  };
  stop = play(rest, {
    onPerson: (p) => {
      S.seen.push(p.id);
      S.at = Math.max(S.at, t + p.found_at);
      settle();
      changed();
    },
    onProgress: (p) => {
      if (p.over) return finish();
      Object.assign(S, { doing: p.text, at: Math.max(S.at, t + p.at) });
      changed();
    },
    onDone: finish,
  });
}

function finish() {
  if (S.done) return;
  S.done = Date.now();
  settle();
  changed();
}

// ---- Drawing the page

const state = (place) => (!place.who ? "empty" : isIn(place.who) ? "invited" : "standing");
const sure = (id) => !id || data.person[id].facts[0].state === "confirmed";

function words(p, place) {
  const out = [];
  if (answer(p.id) === "later") out.push("Later");
  if (S.comes[p.id]) out.push("Comes");
  if (place?.was && !isIn(p.id)) out.push(`${split(data.person[place.was])[1]} sent regrets`);
  return out.join(". ");
}

const inRoom = () => S.places.filter((p) => p.who).map((p) => data.person[p.who]);

function alerts(p, place) {
  return [
    place?.who && rival(place) && `Sits beside another ${people(seatOf(p.kind), 1)}`,
    p.facts[0].state !== "confirmed" && capital(p.facts[0].state),
    p.verdict === "partly" && !isIn(p.id) && "Fits partly",
    ...warnings(p, inRoom()),
  ].filter(Boolean);
}

const chips = (list) => (list.length ? `<span class="warn">${list.map((t) => `<span>${esc(t)}</span>`).join(" ")}</span>` : "");

function placeText(place) {
  if (place.who) {
    const p = data.person[place.who];
    const said = words(p, place);
    return `<span class="who"><span class="name">${esc(p.name)}</span>${said ? ` <span class="said">${esc(said)}</span>` : ""}<span class="under">${esc(p.reason)}</span>${chips(alerts(p, place))}</span>`;
  }
  const mine = S.places.filter((p) => p.kind === place.kind);
  const why = mine[0] === place && !mine.some((p) => p.who);
  const text = place.was ? `${split(data.person[place.was])[1]} sent regrets. I have nobody else.` : why ? seatOf(place.kind).why : S.step === "people" && S.done ? "Stays empty" : "";
  return `<span class="who empty"><span class="why">${esc(text)}</span></span>`;
}

function placeLabel(place) {
  const seat = seatOf(place.kind);
  const mine = S.places.filter((p) => p.kind === place.kind);
  const where = `${seat.label}, place ${mine.indexOf(place) + 1} of ${mine.length}`;
  if (!place.who) return `Empty place. ${where}`;
  const p = data.person[place.who];
  const said = [words(p, place), p.reason.replace(/\.$/, ""), ...alerts(p, place)].filter(Boolean).join(". ");
  return `${p.name}, ${p.role}, ${p.org}. ${where}. ${isIn(p.id) ? "Invited" : "Not decided yet"}. ${said}`;
}

function placeView(place, about, extra = "", attrs = "") {
  const i = indexOf(place.kind);
  const isOpen = S.open?.place === place.id;
  const mine = S.places.filter((p) => p.kind === place.kind);
  const tab = isOpen || (!mine.some((p) => p.id === S.open?.place) && mine[0] === place) ? 0 : -1;
  const asked = about.people?.includes(place.who) ? " asked" : "";
  const inner = shape(place.kind, i, state(place), sure(place.who)) + placeText(place);
  const colour = `--c:${look(place.kind, i)[1]};`;
  if (S.step !== "people") return `<div class="place ${extra} ${state(place)}" style="${colour}${attrs}">${inner}</div>`;
  return `<button type="button" class="place ${extra} ${state(place)}${isOpen ? " open" : ""}${asked}" data-key="${place.id}" data-do="open" data-place="${place.id}" tabindex="${tab}" aria-expanded="${isOpen}" aria-label="${esc(placeLabel(place))}" style="${colour}${attrs}">${inner}</button>`;
}

function stepper(seat) {
  const n = S.places.filter((p) => p.kind === seat.kind).length;
  const stuck = n === 0 || (n > 0 && S.places.filter((p) => p.kind === seat.kind).every((p) => isIn(p.who)));
  return `<span class="stepper"><button type="button" data-do="less" data-kind="${seat.kind}" ${stuck ? "disabled" : ""} aria-label="One place less for ${esc(seat.label.toLowerCase())}">&minus;</button><output>${n}</output><button type="button" data-do="more" data-kind="${seat.kind}" aria-label="One place more for ${esc(seat.label.toLowerCase())}">+</button></span>`;
}

function tally(kind) {
  const mine = S.places.filter((p) => p.kind === kind);
  return `${mine.filter((p) => isIn(p.who)).length} of ${mine.length}<span class="word"> invited</span>`;
}

function toGo(kind) {
  const n = S.places.filter((p) => p.kind === kind && !isIn(p.who)).length;
  return n ? `${n} to invite` : "All invited";
}

function table(about) {
  const rows = Math.max(S.left, S.places.length - S.left);
  const side = (list, name) => {
    let html = "";
    list.forEach((place, r) => {
      if (r === 0 || list[r - 1].kind !== place.kind) {
        let span = 1;
        while (list[r + span]?.kind === place.kind) span++;
        const seat = seatOf(place.kind);
        const isFirst = S.places.find((p) => p.kind === place.kind) === place;
        const asked = about.kind === place.kind && isFirst ? " asked" : "";
        html += `<div class="run ${name}${asked}" style="grid-row:${r + 1}/span ${span}"><b>${esc(seat.label)}</b>${S.step === "set" ? (isFirst ? stepper(seat) : "") : isFirst ? `<span>${toGo(place.kind)}</span>` : ""}</div>`;
      }
      html += placeView(place, about, name, `grid-row:${r + 1}`);
    });
    return html;
  };
  const gone = S.step === "set" ? S.seats.filter((s) => !S.places.some((p) => p.kind === s.kind)) : [];
  return `<div class="table${S.step === "people" ? " guests" : ""}" style="--rows:${rows}"><div class="slab"></div>${side(S.places.slice(0, S.left), "left")}${side(S.places.slice(S.left), "right")}</div>${gone.length ? `<div class="gone">${gone.map((s) => `<div class="run"><b>${esc(s.label)}</b>${stepper(s)}</div>`).join("")}</div>` : ""}`;
}

function stageView(about) {
  if (!S.stage) return "";
  const spots = S.stage.map((id, n) => {
    if (!id) {
      const inner = `<span class="spot"></span><span class="who empty"><span class="why">${S.step === "set" ? "" : "Free"}</span></span>`;
      return S.step === "people" ? `<button type="button" class="place up empty" data-do="spot" aria-label="Free place ${n + 1} on the stage">${inner}</button>` : `<div class="place up empty">${inner}</div>`;
    }
    return placeView(placeOf(id), about, "up");
  });
  return `<section class="stage${about.stage ? " asked" : ""}" aria-label="The stage"><b>The stage</b><div class="spots">${spots.join("")}</div></section>`;
}

const inRows = (kind) => S.places.filter((p) => p.kind === kind && !S.stage?.includes(p.who || "-"));

function blockView(seat, about, isOpen, canClose, size) {
  const i = indexOf(seat.kind);
  const all = S.places.filter((p) => p.kind === seat.kind);
  const mine = inRows(seat.kind);
  const asked = about.kind === seat.kind ? " asked" : "";
  const up = all.length - mine.length;
  const colour = `--c:${look(seat.kind, i)[1]}`;
  if (S.step === "set") {
    return `<section class="block set${all.length ? "" : " none"}" style="${colour}"><header><b>${esc(seat.label)}</b>${stepper(seat)}</header><p class="why">${esc(seat.why)}</p>${block(S.plan, seat.kind, i, mine.map(() => ({ state: "empty", sure: true })), size)}</section>`;
  }
  const head = `<b>${esc(seat.label)}</b><span>${tally(seat.kind)}</span>`;
  if (isOpen) {
    return `<section class="block opened${asked}" style="${colour}"><header>${canClose ? `<button type="button" data-do="close-block" aria-expanded="true">${head}</button>` : `<div>${head}</div>`}${up ? `<span class="up-count">${capital(count(up))} on the stage</span>` : ""}</header><div class="rows">${mine.map((p) => placeView(p, about)).join("")}</div></section>`;
  }
  const wait = all.filter(toDecide).length;
  const free = all.filter((p) => !p.who).length;
  const noted = all.filter((p) => p.who && alerts(data.person[p.who], p).length).length;
  const note = [wait && `${wait} to decide`, free && (wait || S.open || S.front) && `${free} empty`, up && `${up} on the stage`, noted && `${noted} with a warning`].filter(Boolean).join(", ");
  const names = S.open || S.front ? "" : all.filter((p) => isIn(p.who)).map((p) => `<span>${esc(split(data.person[p.who])[1])}</span>`).join(", ");
  const drawn = block(S.plan, seat.kind, i, mine.map((p) => ({ state: state(p), sure: sure(p.who) })), size);
  return `<button type="button" class="block closed${asked}" data-do="open-block" data-kind="${seat.kind}" aria-expanded="false" style="${colour}"><span class="head">${head}</span>${drawn}${note ? `<span class="note">${note}</span>` : ""}${names ? `<span class="names">${names}</span>` : ""}</button>`;
}

function blocks(about) {
  const seats = S.step === "set" ? S.seats : S.seats.filter((s) => S.places.some((p) => p.kind === s.kind));
  const few = S.places.length <= 16 && S.step === "people";
  const front = S.step === "people" && !few && seats.find((s) => s.kind === S.front);
  const rest = front ? seats.filter((s) => s !== front) : seats;
  const floor = small.matches ? innerWidth - 32 : S.open ? innerWidth - Math.min(440, Math.max(352, innerWidth * 0.3125)) - 40 : Math.min(1360, innerWidth - 80);
  const width = small.matches ? floor - 32 : front ? (floor - 64) / 5 - 24 : (floor - 32) / 3 - 40;
  const rows = S.plan === "reception" && !front ? 2.6 : 2;
  const size = { width, rows, most: Math.min(...rest.map((s) => arrange(S.plan, Math.max(1, inRows(s.kind).length), { width, rows }).s)) };
  const all = rest.map((s) => blockView(s, about, few, false, size));
  const bar = S.plan === "dinner" ? `<div class="slab long">The table: ${S.places.filter((p) => !isIn(p.who)).length || "nobody left"} to invite</div>` : "";
  if (small.matches) return stageView(about) + seats.map((s) => blockView(s, about, few || s === front, !few, size)).join("");
  return `${stageView(about)}${front ? blockView(front, about, true, true) + bar : ""}<div class="blocks n${rest.length} as-${S.plan}">${bar && !front ? all.slice(0, 3).join("") + bar + all.slice(3).join("") : all.join("")}</div>`;
}

function doorView() {
  const list = S.seats.map((s) => [s, door(s.kind).length]).filter(([, n]) => n);
  const passed = S.seen.filter((id) => data.person[id].verdict === "no" || ["no", "regrets"].includes(answer(id))).length;
  if (!list.length && !passed) return "";
  const at = list.reduce((a, [, n]) => a + n, 0);
  return `<div class="door">${list.length ? `<button type="button" data-do="door" aria-expanded="${S.open?.list === "door"}"><b>At the door</b> ${at} ${at === 1 ? "person" : "people"}</button>` : ""}${passed ? `<button type="button" data-do="passed" aria-expanded="${S.open?.list === "passed"}"><b>Not in the room</b> ${passed} ${passed === 1 ? "person" : "people"}</button>` : ""}</div>`;
}

function room(about) {
  if (isTable() && !small.matches) return table(about);
  return `<div class="stack">${blocks(about)}</div>`;
}

// ---- The place that is open

function claim(f) {
  if (!f.source) return `<p class="none">I could not find a page that says this. Ask before you write it in a letter.</p>`;
  return `<blockquote>${esc(f.quote)}<cite><a href="${esc(f.source.url)}" target="_blank" rel="noopener">${esc(f.source.name)}</a>, ${day(f.source.date)}</cite></blockquote>`;
}

const top = (kind, status) => `<div class="bar-top"><p class="kind">${esc(kind)}${status ? `<b>${status}</b>` : ""}</p><button type="button" class="close" data-do="close">Close</button></div>`;
const certain = (f) => `<span class="sure ${f.state.replace(" ", "-")}">${capital(f.state)}</span>`;

function neighbours(place) {
  if (!isTable() || !place) return "";
  const i = S.places.indexOf(place);
  const [from, to] = i < S.left ? [0, S.left] : [S.left, S.places.length];
  const say = (p) => (p.who ? data.person[p.who].name : `an empty place for ${/^[aeiou]/.test(people(seatOf(p.kind), 1)) ? "an" : "a"} ${people(seatOf(p.kind), 1)}`);
  const near = [i > from && S.places[i - 1], i < to - 1 && S.places[i + 1]].filter(Boolean).map(say);
  const across = S.places[i < S.left ? S.left + i : i - S.left];
  const sits = near.length === 2 ? `Between ${near[0]} and ${near[1]}` : near.length ? `At the end, beside ${near[0]}` : "Alone on this side";
  const foe = place.who && rival(place);
  const kept = place.who && !foe && S.places.some((x) => x.who && rivals(data.person[place.who], data.person[x.who]));
  const note = foe ? `<b>${esc(foe.name)} is another ${esc(people(seatOf(place.kind), 1))}. A colleague asks you to keep them apart.</b>` : kept ? `I kept every other ${esc(people(seatOf(place.kind), 1))} away, as the note asks.` : "";
  return `<section class="seat"><h3>At the table</h3><p>${esc(sits)}${across ? `. Opposite ${esc(say(across))}` : ""}. ${note}</p><p class="moves"><button type="button" data-do="move" data-by="-1" ${i === from ? "disabled" : ""}>Move up</button><button type="button" data-do="move" data-by="1" ${i === to - 1 ? "disabled" : ""}>Move down</button><button type="button" data-do="move" data-by="across" ${across ? "" : "disabled"}>Across the table</button></p></section>`;
}

function personView(p, place) {
  const seat = seatOf(p.kind);
  const a = answer(p.id);
  const standing = S.places.map((x) => x.who).filter(Boolean).map((id) => data.person[id]);
  const others = door(p.kind).filter((x) => x.id !== p.id).slice(0, 3);
  const by = p.known && data.colleague[p.known.by];
  const past = p.history.map((h) => `${esc(h.event)}, ${{ came: "came", spoke: "spoke", declined: "sent regrets", "no answer": "never answered" }[h.outcome]}`);
  const warned = alerts(p, place);
  const flags = p.flags.filter((f) => f !== "same family name as another guest" && !warned.includes(capital(f)));
  const slip = p.known ? `<div class="slip"><p>${esc(p.known.note)}</p><footer>${esc(by.name)}, in touch since ${p.known.since}</footer></div>` : "";
  const status = a === "invited" ? "Invited" : a === "no" ? "Not this time" : a === "regrets" ? "Sent regrets" : a === "later" ? "Later" : p.verdict === "no" ? "I do not propose" : place ? "" : "At the door";
  const was = place?.was && !isIn(p.id) ? `<p class="was">For the place of ${esc(data.person[place.was].name)}, who sent regrets.</p>` : "";
  return `${top(seat.label, status)}<div class="read" data-key="${p.id}">
    ${was}
    <h2 id="who" tabindex="-1">${esc(p.name)}</h2>
    <p class="job">${esc(p.role)}${p.org === "Independent" ? "" : `, ${esc(p.org)}`}, ${esc(p.city)}. ${certain(p.facts[0])}</p>
    <p class="reason">${esc(p.reason)}</p>
    ${chips(warned.filter((t) => !p.known?.note.includes(t)))}
    ${slip}
    ${claim(p.facts[0])}
    ${p.link ? `<p class="tie"><b>A tie with Flanders.</b> ${esc(p.link)}</p>` : ""}
    ${flags.length ? `<p class="flags">${flags.map((f) => capital(esc(f))).join(". ")}.</p>` : ""}
    ${place ? `<p class="without">Without ${esc(p.name)}: ${without(p, standing, seat)}.</p>` : ""}
    ${S.stage && isIn(p.id) ? `<p class="moves">${S.stage.includes(p.id) ? `<button type="button" data-do="down">Back to the rows</button>` : `<button type="button" data-do="up" ${S.stage.includes(null) ? "" : "disabled"}>${S.stage.includes(null) ? "Put on the stage" : "The stage is full"}</button>`}</p>` : ""}
    ${neighbours(place)}
    ${others.length ? `<section class="others"><h3>${isIn(p.id) ? "If this place opens again" : "Others for this place"}</h3><ul>${others.map((o) => `<li><button type="button" data-do="swap" data-id="${o.id}"><b>${esc(o.name)}</b><span>${esc(o.role)}, ${esc(o.org)}</span>${chips(alerts(o))}</button></li>`).join("")}</ul></section>` : ""}
    <section class="more"><h3>What else I read</h3>${p.facts.slice(1).map((f) => `<p>${esc(f.says)} ${certain(f)}</p>${claim(f)}`).join("")}${past.length ? `<p>With you before: ${past.join("; ")}.</p>` : `<p>New to your office.</p>`}</section>
  </div>
  ${buttons(p, place)}`;
}

function buttons(p, place) {
  const a = answer(p.id);
  if (a === "invited") {
    const c = S.comes[p.id];
    return `<div class="acts" role="group" aria-label="The answer of ${esc(p.name)}"><button type="button" data-do="comes" aria-pressed="${!!c}">Comes</button><button type="button" data-do="decide" data-what="regrets">Sent regrets</button><button type="button" data-do="silent" aria-pressed="${!c}">No answer yet</button></div>`;
  }
  if (a === "no" || a === "regrets") return `<div class="acts"><button type="button" class="main" data-do="again">Ask again</button></div>`;
  const full = !place && S.places.filter((x) => x.kind === p.kind).every((x) => isIn(x.who));
  return `<div class="acts" role="group" aria-label="Your decision on ${esc(p.name)}"><button type="button" class="main" data-do="decide" data-what="invited">${full ? "Invite, and add a place" : "Invite"}</button><button type="button" data-do="decide" data-what="no">Not this time</button><button type="button" data-do="decide" data-what="later" ${a === "later" ? 'aria-pressed="true"' : ""}>Later</button></div>`;
}

function emptyView(place) {
  const seat = seatOf(place.kind);
  const to = nextToDecide(place);
  const was = place.was ? `<p>${esc(data.person[place.was].name)} sent regrets.</p>` : "";
  const text = data.drawn ? "I have no example people for this room, so nobody stands here."
    : S.looked === place.id ? "I looked again and found nobody new. This prototype knows 34 people."
    : place.asked ? `I have nobody else for this place.`
    : S.done ? "I found nobody I would put there." : S.stopped ? "The search stopped before I got here." : "I am still looking. The next person for this place appears here.";
  return `${top(seat.label)}<div class="read" data-key="${place.id}"><h2 id="who" tabindex="-1">An empty place</h2><p class="reason">${esc(seat.why)}</p>${was}<p>${text}</p></div>
  <div class="acts">${(S.done || place.asked) && S.looked !== place.id ? `<button type="button" class="main" data-do="look">Look further</button>` : ""}${to ? `<button type="button" data-do="goto" data-place="${to.id}">Next: ${esc(data.person[to.who].name)}</button>` : ""}</div>`;
}

function listView(kind) {
  const row = (p, text) => `<li><button type="button" data-do="person" data-id="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.role)}${p.org === "Independent" ? "" : `, ${esc(p.org)}`}</span><span>${esc(text)}</span>${chips(p.verdict === "no" ? [] : alerts(p))}</button></li>`;
  if (kind === "door") {
    return `${top("")}<div class="read" data-key="door"><h2 id="who" tabindex="-1">At the door</h2><p>They fit, but the places of their kind are taken.</p>${S.seats.map((s) => [s, door(s.kind)]).filter(([, l]) => l.length).map(([s, l]) => `<h3>${esc(s.label)}</h3><ul>${l.map((p) => row(p, `${answer(p.id) === "later" ? "Later. " : ""}${p.reason}`)).join("")}</ul>`).join("")}</div>`;
  }
  if (kind === "stage") {
    const list = S.places.filter((p) => isIn(p.who) && !S.stage.includes(p.who)).map((p) => data.person[p.who]);
    return `${top("")}<div class="read" data-key="stage"><h2 id="who" tabindex="-1">Who speaks?</h2>${list.length ? `<p>Choose from the people you invited.</p><ul>${list.map((p) => `<li><button type="button" data-do="raise" data-id="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.role)}, ${esc(p.org)}</span></button></li>`).join("")}</ul>` : `<p>First invite someone. Then you can put them on the stage.</p>`}</div>`;
  }
  const by = (what) => S.seen.filter((id) => answer(id) === what).map((id) => data.person[id]);
  const part = (title, list) => (list.length ? `<h3>${title}</h3><ul>${list.map((p) => row(p, p.reason)).join("")}</ul>` : "");
  return `${top("")}<div class="read" data-key="passed"><h2 id="who" tabindex="-1">Not in the room</h2>${part("Sent regrets", by("regrets"))}${part("You said: not this time", by("no"))}${part("Looked at, not proposed", S.seen.map((id) => data.person[id]).filter((p) => p.verdict === "no" && !answer(p.id)))}</div>`;
}

function panel() {
  if (S.step !== "people" || !S.open) return "";
  const place = S.places.find((p) => p.id === S.open.place);
  const p = S.open.person ? data.person[S.open.person] : place?.who && data.person[place.who];
  const kind = p?.kind || place?.kind;
  const colour = kind ? look(kind, indexOf(kind))[1] : "#FFFFFF";
  const inner = p ? personView(p, place || placeOf(p.id)) : place ? emptyView(place) : listView(S.open.list);
  return `<aside class="panel" style="--c:${colour}" aria-labelledby="who">${inner}</aside>`;
}

// ---- The words round the room

function sentence(l) {
  const key = l.key ? `<button type="button" data-do="key">${esc(l.key)}</button>` : "";
  return `<h1 aria-live="polite" aria-atomic="true"><span>${esc(l.before)}${key}${esc(l.after || "")}</span>${l.more || l.fine ? ` <span class="more">${esc(l.more)}${l.fine ? ` <button type="button" class="fine" data-do="fine">That is fine</button>` : ""}</span>` : ""}</h1>`;
}

function logView() {
  const log = S.log;
  const said = { invited: "invited", no: "not this time", later: "later", regrets: "sent regrets" };
  let text = "";
  if (log) {
    const more = log.then ? ` ${data.person[log.then].name} stands there now.` : ["no", "regrets"].includes(log.what) && log.asked ? " I have nobody else for this place." : "";
    text = `<p role="status"><b>${esc(data.person[log.id].name)}:</b> ${said[log.what]}.${esc(more)} <button type="button" data-do="undo">Take back</button></p>`;
  } else text = `<p role="status">${S.undo?.length ? "" : S.step === "people" && S.seen.length ? "Invite puts someone on your list. It sends nothing." : ""}</p>`;
  return `<div class="log">${text}${tallyLine()}</div>`;
}

// Says in words what an outline and a filled shape mean, with the count of each.
function tallyLine() {
  const here = S.places.filter((p) => p.who);
  const sum = (what, n) => (n ? `<span>${shape(S.seats[0].kind, 0, what)}${n} ${what === "invited" ? "invited" : "not decided yet"}</span>` : "");
  const n = here.filter((p) => isIn(p.who)).length;
  return `<p class="sums">${sum("standing", here.length - n)}${sum("invited", n)}</p>`;
}

function searchLine() {
  if (data.drawn) return `<footer class="line"><p>I have no example people for a ${PLANS[S.plan].label.toLowerCase()}. The places stay empty.</p></footer>`;
  const n = S.places.filter((p) => p.who).length;
  const far = `${n} of ${S.places.length} places have a checked person.`;
  const seen = S.seen.length ? `I looked at ${S.seen.length} people, ${S.seen.filter((id) => data.person[id].verdict === "yes").length} fit. ${far}` : "I looked and found nobody.";
  if (S.down) return `<footer class="line"><p><b>The state register did not answer.</b> ${capital(count(S.down.length))} people wait for it. ${S.trying ? "I am asking again." : ""}</p>${S.trying ? "" : `<button type="button" data-do="try">Try again</button>`}</footer>`;
  if (S.stopped) return `<footer class="line"><p><b>The search stopped at ${clock(S.stopped)}.</b> The ${count(S.seen.length)} people you have are safe.</p><button type="button" data-do="on">Go on from here</button></footer>`;
  if (S.done) return `<footer class="line"><p>Finished at ${clock(S.done)}. ${seen}</p></footer>`;
  return `<footer class="line"><p>${S.back ? `You asked: ${esc(data.event.question)} ` : ""}${esc(S.doing || "Starting")}. <b>${far}</b> You can close this. I keep going.</p></footer>`;
}

function headline() {
  const e = data.event;
  return `${esc(e.title)}. ${esc(e.city)}, ${day(e.date)}, ${esc(e.time)}`;
}

function start() {
  const plan = S.typed ?? null;
  const art = ORDER.map((k) => {
    const n = (plan === k && S.number) || (k === basePlan ? base.event.places : PLANS[k].places);
    const stage = k === "panel" ? Array(Math.min(4, n)).fill(null) : [];
    const numbers = share(base.seats.map((s) => s.count), n - stage.length);
    return { k, n, ...drawing(k, base.seats.map((s, i) => Array.from({ length: numbers[i] }, () => ({ kind: s.kind, index: i, state: "empty", sure: true }))), stage) };
  });
  const wide = art.reduce((a, d) => a + Math.max(d.w, 110), 0);
  const scale = small.matches ? 0.6 : Math.min(1.3, Math.max(0.7, Math.min((innerHeight - 480) / Math.max(...art.map((d) => d.h)), (innerWidth - 180) / wide)));
  const cards = art.map(({ k, n, w, h, svg }) => `<button type="button" class="choice${plan === k ? " typed" : ""}" data-do="choose" data-plan="${k}"><span class="art">${svg.replace('style="', `style="width:${w * scale}px;height:${h * scale}px;`)}</span><span class="tag"><span class="name">${PLANS[k].label}</span><span class="size">${n} ${PLANS[k].unit || "places"}</span></span></button>`);
  const back = S.last ? `<button type="button" data-do="back">Back to the ${esc(PLANS[S.last.plan].label.toLowerCase())}</button>` : "";
  return `<div class="start"><header class="top"><p class="brand">Lionet</p><nav>${back}</nav></header>
  <form><label for="said">We are holding</label><textarea id="said" rows="1" placeholder="a dinner ${esc(subject)}" autocomplete="off" aria-describedby="hint"></textarea>
  <div class="hint"><p id="hint" aria-live="polite">${esc(S.hint || "Finish the sentence, or choose a room. One mark is one place, and all five are drawn to the same scale.")}</p><button class="main" data-do="say">Set out the room</button></div></form>
  <div class="choices">${cards.join("")}</div></div>`;
}

function setting() {
  const e = data.event;
  const n = S.places.length;
  const foreign = /\b(?:on|about)\s+(?!\w+day\b)[a-z]/i.test(S.said) && !/port|wind|harbour|quay|offshore/i.test(S.said);
  const lines = data.drawn ? [{ label: "Subject", value: capital(subject.replace(/^on /, "")) }] : e.understood;
  return `<div class="page set"><header class="top"><p class="brand">Lionet</p><p class="event">${headline()}</p><nav><button type="button" data-do="new">Another room</button></nav></header>
  <div class="say"><h1><span>This is the room as I read it.</span> <span class="more">${capital(count(n))} ${n === 1 ? unit().slice(0, -1) : unit()}. Change what is not right.</span></h1><button type="button" class="main big" data-do="find" ${n ? "" : "disabled"}>${S.seen.length ? "Back to the people" : "Find people for this room"}</button></div>
  <main><dl class="understood">${lines.map((l) => `<div><dt>${esc(l.label)}</dt><dd>${esc(l.value)}</dd></div>`).join("")}</dl>${foreign ? `<p class="proto">This prototype only knows people for ports and offshore wind. The room below is for that subject.</p>` : ""}${room({})}</main></div>`;
}

function inviting() {
  const l = lack(view());
  const none = l.rule === "gaps" && !S.places.some((p) => isIn(p.who));
  const complete = !none && (isFull() || (S.done && !S.places.some((p) => p.who && !isIn(p.who))));
  return `<div class="page people${S.open ? " with" : ""}"><header class="top"><p class="brand">Lionet</p><p class="event">${headline()}</p><nav><button type="button" data-do="change">${label("Change the places", "Places")}</button><button type="button" data-do="new">${label("Another room", "New")}</button>${complete ? "" : `<button type="button" data-do="paper">${label("Print the room", "Print")}</button>`}${small.matches ? `<button type="button" data-do="picture">See the plan</button>` : ""}</nav></header>
  <div class="say">${sentence(l)}${complete ? `<button type="button" class="main big" data-do="paper">Print the room</button>` : none ? `<button type="button" class="main big" data-do="further">Look further</button>` : "<span></span>"}${logView()}</div>
  <div class="work"><main>${room(l)}${doorView()}</main>${panel()}</div>
  ${searchLine()}${S.picture ? picture() : ""}</div>`;
}

function picture() {
  const mark = (p) => ({ kind: p.kind, index: indexOf(p.kind), state: state(p), sure: sure(p.who), stage: S.stage?.includes(p.who || "-") });
  const kinds = S.seats.map((s) => S.places.filter((p) => p.kind === s.kind).map(mark));
  const up = S.stage?.map((id) => id && mark(placeOf(id)));
  return `<div class="picture" role="dialog" aria-label="The plan of the room"><button type="button" class="close" data-do="picture">Back to the names</button>${S.places.length <= 16 ? table({}).replace('class="table', 'class="tiny table') : drawing(S.plan, kinds, up, 8).svg}</div>`;
}

function papering() {
  const cards = S.places.some((p) => isIn(p.who));
  return `<div class="page paper"><header class="top"><p class="brand">Lionet</p><p class="event">${headline()}</p><nav><button type="button" data-do="room">Back to the room</button></nav></header>
  <div class="say"><h1><span>This comes out of the printer.</span> <span class="more">${!cards ? "The plan. Nobody is invited yet, so it has no names." : S.plan === "dinner" ? "The plan, a card for each guest, and every name with its reason." : "The plan, and every name with its reason."}</span></h1><button type="button" class="main big" data-do="print">Print</button><div class="log">${cards && S.plan === "dinner" ? "<p>Cut the cards along the dashed lines and fold them along the dotted ones.</p>" : ""}</div></div></div>`;
}

function render() {
  queued = false;
  document.body.dataset.step = S.step;
  morph(app, S.step === "start" ? start() : S.step === "set" ? setting() : S.step === "paper" ? papering() : inviting());
  morph(document.querySelector("#paper"), S.places?.length ? sheets(S, data, { split, day, count, alerts }) : "");
  if (focusNext) {
    focusNext.map((x) => app.querySelector(x)).find(Boolean)?.focus();
    focusNext = null;
  }
  if (!show && S.step !== "start") store.write({ ...S, looked: null, picture: false, trying: false });
}

function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { keepApart(); render(); });
}

// ---- What the user does

const NUMBERS = Object.fromEntries(Array.from({ length: 99 }, (_, i) => [count(i + 1), i + 1]));

function readSaid(text) {
  const number = text.match(/\b(\d{1,3})\s*(?:guests|people|places|seats|persons|companies|pairs)|\b(?:for|of|with)\s+(\d{1,3})\b(?!\s*(?:january|february|march|april|may|june|july|august|september|october|november|december))/i);
  const word = text.toLowerCase().match(/[a-z]+(?:-[a-z]+)?/g)?.find((w) => NUMBERS[w] > 1);
  const n = Number(number?.[1] || number?.[2]) || NUMBERS[word] || null;
  return { typed: named(text) || null, number: n && Math.min(120, Math.max(2, n)) };
}

async function begin(plan, said, number) {
  data = await dataFor(plan);
  setOut(plan, said, number);
  window.scrollTo(0, 0);
  focusNext = [".say .main"];
  changed();
}

const current = () => S.open && (S.open.person || S.places.find((p) => p.id === S.open.place)?.who);

function openPlace(id) {
  S.open = { place: id };
  S.front = S.places.find((p) => p.id === id)?.kind;
}

const actions = {
  say() {
    const text = app.querySelector("#said").value;
    const { typed, number } = readSaid(text);
    if (typed) return begin(typed, text, number);
    S.hint = text.trim() ? "Is it a dinner, a panel, a reception, a mentor day or a trade mission? Choose one below." : "Say what you are holding, or choose a room below.";
  },
  choose: (el) => begin(el.dataset.plan, app.querySelector("#said").value, S.typed === el.dataset.plan ? S.number : null),
  back() {
    S = S.last;
    return dataFor(S.plan).then((d) => { data = d; search(); changed(); });
  },
  new() {
    stop();
    S = { step: "start", last: { ...S, stopped: null } };
    focusNext = ["#said"];
  },
  less: (el) => change(el.dataset.kind, -1),
  more: (el) => change(el.dataset.kind, 1),
  find() {
    S.step = "people";
    if (!small.matches && !data.drawn && !S.open && !isFull()) openPlace((S.places.find(toDecide) || S.places[0]).id);
    if (!S.seen.length) search();
    focusNext = [".place.open", ".place", ".closed"];
  },
  change() { Object.assign(S, { step: "set", open: null }); focusNext = [".say .main"]; },
  open(el, e) {
    openPlace(el.dataset.place);
    if (e.detail === 0 || small.matches) focusNext = [".panel .acts button", ".panel h2"];
  },
  "open-block"(el) { S.front = el.dataset.kind; S.open = null; focusNext = [".opened header button"]; },
  "close-block"() { S.front = null; S.open = null; },
  close() {
    const id = S.open?.place;
    S.open = null;
    if (S.places.length > 16) S.front = small.matches ? S.front : null;
    focusNext = id ? [`.place[data-place="${id}"]`, ".closed"] : [".door button"];
  },
  decide(el) {
    decide(current(), el.dataset.what);
    if (!S.open) focusNext = [".say .big"];
  },
  comes() { S.comes[current()] = true; },
  silent() { delete S.comes[current()]; },
  again() {
    const id = current();
    remember();
    delete S.answers[id];
    settle();
    const place = placeOf(id);
    S.open = place ? { place: place.id } : { person: id };
    S.log = null;
  },
  swap(el) {
    const now = S.places.find((p) => p.id === S.open.place) || S.places.find((p) => p.who === current());
    if (now && !isIn(now.who)) { now.who = el.dataset.id; openPlace(now.id); }
    else S.open = { person: el.dataset.id };
  },
  person(el) { const place = placeOf(el.dataset.id); S.open = place ? { place: place.id } : { person: el.dataset.id }; },
  door() { S.open = S.open?.list === "door" ? null : { list: "door" }; focusNext = [".panel h2"]; },
  passed() { S.open = S.open?.list === "passed" ? null : { list: "passed" }; focusNext = [".panel h2"]; },
  spot() { S.open = { list: "stage" }; focusNext = [".panel h2"]; },
  up() { S.stage[S.stage.indexOf(null)] = current(); },
  down() { S.stage[S.stage.indexOf(current())] = null; },
  raise(el) { S.stage[S.stage.indexOf(null)] = el.dataset.id; if (!S.stage.includes(null)) S.open = null; },
  move(el) {
    const i = S.places.findIndex((p) => p.id === S.open.place || p.who === current());
    const j = el.dataset.by === "across" ? (i < S.left ? S.left + i : i - S.left) : i + Number(el.dataset.by);
    [S.places[i], S.places[j]] = [S.places[j], S.places[i]];
    S.moved = true;
  },
  goto: (el) => openPlace(el.dataset.place),
  look() { S.looked = S.open.place; },
  undo,
  fine() { S.fine.push(lack(view()).fine); },
  key() {
    const l = lack(view());
    if (l.stage) return void actions.spot();
    const place = l.people ? placeOf(l.people.at(-1)) : S.places.find((p) => p.kind === l.kind && toDecide(p)) || S.places.find((p) => p.kind === l.kind && !isIn(p.who));
    if (place) { openPlace(place.id); focusNext = [".panel .acts button", ".panel h2"]; }
  },
  picture() { S.picture = !S.picture; },
  paper() { S.step = "paper"; S.open = null; window.scrollTo(0, 0); focusNext = [".say .main"]; },
  room() { S.step = "people"; },
  print: () => window.print(),
  on: () => search(),
  further() { Object.assign(S, { done: null, at: 0 }); search(); },
  try() {
    S.trying = true;
    setTimeout(() => {
      S.down.forEach((id) => { data.person[id].facts[0] = data.person[id].heard; });
      Object.assign(S, { down: null, trying: false });
      changed();
    }, options.has("fast") ? 300 : 1500);
  },
};

app.addEventListener("click", (e) => {
  const el = e.target.closest("[data-do]");
  if (!el || el.disabled) return;
  // The second click of a double click would decide on the next person, who the user has not read yet.
  if (e.detail > 1 && !["more", "less", "move"].includes(el.dataset.do)) return;
  if (el.dataset.do === "say") e.preventDefault();
  S.back = false;
  actions[el.dataset.do](el, e);
  changed();
});

app.addEventListener("input", (e) => {
  Object.assign(S, readSaid(e.target.value), { hint: null });
  e.target.style.height = "auto";
  e.target.style.height = `${e.target.scrollHeight}px`;
  changed();
});

app.addEventListener("submit", (e) => e.preventDefault());

addEventListener("keydown", (e) => {
  if (e.target.id === "said") {
    if (e.key === "Enter") { e.preventDefault(); actions.say(); changed(); }
    return;
  }
  if (S.step !== "people" || e.metaKey || e.ctrlKey || e.altKey || e.repeat && !e.key.startsWith("Arrow")) return;
  const key = e.key.toLowerCase();
  const at = document.activeElement?.closest?.(".place[data-place]");
  if (key === "escape" && (S.open || S.picture)) { S.picture ? actions.picture() : actions.close(); return changed(); }
  if (key === "z") { undo(); return changed(); }
  const what = { i: "invited", n: "no", l: "later" }[key];
  if (what) {
    const id = at ? S.places.find((p) => p.id === at.dataset.place).who : current();
    if (!id || isIn(id) || ["no", "regrets"].includes(answer(id))) return;
    decide(id, what);
    if (at && S.open?.place) focusNext = [`[data-place="${S.open.place}"]`];
    return changed();
  }
  if (at && key.startsWith("arrow")) {
    e.preventDefault();
    const to = beside(at.dataset.place, key.slice(5));
    if (!to) return;
    if (S.open) openPlace(to.id);
    focusNext = [`[data-place="${to.id}"]`];
    changed();
  }
});

// The place next to this one, as the eye sees it: up and down along a side, left and right across the table.
function beside(id, way) {
  const i = S.places.findIndex((p) => p.id === id);
  const step = { up: -1, down: 1, left: -1, right: 1 }[way];
  if (!isTable() || small.matches) {
    const list = S.places.length > 16 ? inRows(S.places[i].kind) : S.places;
    return list[list.findIndex((p) => p.id === id) + step];
  }
  const isLeft = i < S.left;
  if (way === "left" || way === "right") return isLeft === (way === "right") ? S.places[isLeft ? Math.min(S.left + i, S.places.length - 1) : Math.min(i - S.left, S.left - 1)] : null;
  const j = i + step;
  return (j < S.left) === isLeft && j >= 0 ? S.places[j] : null;
}

small.addEventListener("change", changed);
addEventListener("resize", changed);

// ---- How the page opens

async function open() {
  if (show) return stage(show);
  const saved = store.read();
  if (saved.step && saved.step !== "start") {
    S = { ...saved, open: small.matches ? null : saved.open };
    data = await dataFor(S.plan);
    if (S.step !== "set" && !S.done && !data.drawn) { S.back = true; search(); }
    return changed();
  }
  if (options.has("done") || options.has("data")) {
    setOut(basePlan, "", null);
    if (options.has("done")) actions.find();
    focusNext = null;
  }
  changed();
}

// The states the address can ask for. They start afresh each time and are not kept.
function stage(name) {
  setOut(basePlan, "", null);
  S.step = "people";
  const byTime = [...data.people].sort((a, b) => a.found_at - b.found_at);
  const all = () => { S.seen = byTime.map((p) => p.id); S.done = Date.now(); settle(); };
  if (name === "empty") S.done = Date.now();
  if (name === "error") {
    const seven = byTime.slice(0, 7);
    S.seen = seven.map((p) => p.id);
    S.at = seven.at(-1).found_at;
    S.stopped = Date.now();
    settle();
  }
  if (name === "missing") {
    S.down = ["amankwah", "nakashima", "pimentel-lucinda"].filter((id) => data.person[id]);
    S.down.forEach((id) => {
      const p = data.person[id];
      p.heard = p.facts[0];
      p.facts[0] = { ...p.heard, state: "not confirmed", source: null, quote: null };
    });
    all();
    S.places.filter((p) => p.who && !S.down.includes(p.who)).slice(0, 5).forEach((p) => { S.answers[p.who] = "invited"; });
  }
  if (name === "refused") {
    all();
    S.places.forEach((p) => { if (p.who) S.answers[p.who] = "invited"; });
    S.places.slice(0, 5).forEach((p) => { S.comes[p.who] = true; });
    decide(data.person.nakashima ? "nakashima" : S.places[0].who, "regrets");
  }
  if (!small.matches && !S.open && name !== "empty") openPlace((S.places.find(toDecide) || S.places[0]).id);
  changed();
}

await open();
