import { load, play, next, memory } from "../shared/lionet.js";
import * as w from "./words.js";
import * as pen from "./pen.js";
import * as margin from "./margin.js";

const { esc, count, cap } = w;
const options = new URLSearchParams(location.search);
const reader = options.has("reader");
const show = options.get("show");
const store = memory(["2-paper", options.get("data")].filter(Boolean).join("-"));
const narrow = matchMedia("screen and (max-width: 1119px)");
let byHand = false;
const pace = ((options.has("fast") ? 4 : 40) * 1000) / 165; // the same speed as play(), to catch up after a reload
const FRONT = 12;

const sheet = document.getElementById("sheet");
const strip = document.getElementById("strip");
const say = document.getElementById("say");
const hands = Object.assign(document.createElement("div"), { className: "hands" });

let data, state, current = 1, open = null, fresh = new Set(), stop = () => {}, doing = "", told = "", back = false, looked = new Set();

const blank = () => ({ phase: "blank", question: "", text: {}, lines: [], asks: {}, undo: [], last: "" });
const proofing = () => ["proof", "search", "stopped", "filled"].includes(state.phase);
const final = () => state.phase === "ready" || state.phase === "signed";
const waits = () => state.phase === "ready" && !reader; // the maker reads along while the head decides
const line = (n) => state.lines[n - 1];
const person = (l) => (l.id ? data.person[l.id] : null);
const seat = (l) => data.seats.find((s) => s.kind === l.kind);
const onNote = () => state.lines.filter((l) => l.id && !l.struck && l.answer !== "regrets").map((l) => ({ p: person(l), n: l.n }));
const asked = (id) => state.asks[id];
const taken = () => new Set(state.lines.flatMap((l) => [l.id, ...l.was.map((x) => x.id)]).filter(Boolean));
const second = (p) => next(data, p, taken());
const eyes = () => onNote().filter(({ p, n }) => w.doubts(p, onNote()).length || line(n).mark === "later");
const row = (n) => sheet.querySelector(`[data-n="${n}"]`);

// The front takes a fair share of every kind of place, the back the rest.
function rule() {
  const quota = data.seats.map(() => 0);
  while (quota.reduce((a, b) => a + b) < Math.min(FRONT, data.event.places)) {
    data.seats.forEach((s, i) => quota[i] < s.count && quota.reduce((a, b) => a + b) < FRONT && quota[i]++);
  }
  const places = [
    ...data.seats.flatMap((s, i) => Array.from({ length: quota[i] }, () => ({ kind: s.kind, side: 1 }))),
    ...data.seats.flatMap((s, i) => Array.from({ length: s.count - quota[i] }, () => ({ kind: s.kind, side: 2 }))),
  ];
  return places.map((p, i) => ({ ...p, n: i + 1, id: null, was: [], struck: false, why: "", mark: "", own: "", reason: null, answer: "", late: false, initials: "" }));
}

const save = () => show || store.write(state);

// Every decision goes through here, so that each one can be taken back.
function act(text, change) {
  const { undo, ...before } = state;
  state.undo = [...undo, { reader, was: JSON.stringify(before) }].slice(-100);
  change();
  state.last = text;
  told = "";
  say.textContent = text;
  save();
  draw();
}

// The maker and the head each take back only their own steps.
const mine = () => state.undo.at(-1)?.reader === reader;

function takeBack() {
  if (!mine()) return;
  const undo = [...state.undo];
  const at = state.phase;
  state = { ...JSON.parse(undo.pop().was), undo, last: "" };
  if (at === "search" && state.phase !== "search") stop();
  open = null;
  told = "";
  say.textContent = "Taken back.";
  save();
  draw();
}

// Search

function put(p) {
  if (state.lines.some((l) => l.id === p.id || l.was.some((x) => x.id === p.id))) return;
  const free = state.lines.find((l) => l.kind === p.kind && !l.id && !l.own);
  if (!free) return;
  free.id = p.id;
  fresh.add(`in-${free.n}`);
}

function arrive(p) {
  if (p.verdict === "yes") put(p);
  if (show === "error" && state.phase === "search" && onNote().length === 7) return halt(p.found_at);
  save();
  drawNames();
}

function halt(at) {
  stop();
  state.phase = "stopped";
  state.at = at;
  state.ended = new Date().toISOString();
  save();
  draw();
}

function finish() {
  if (state.phase !== "search") return;
  if (show !== "empty") data.people.filter((p) => p.verdict === "partly").forEach(put);
  state.phase = "filled";
  state.ended = new Date().toISOString();
  save();
  draw();
}

function search(after = 0) {
  state.phase = "search";
  state.started = Date.now() - after * pace;
  const late = data.people.filter((p) => p.found_at > after);
  const steps = data.progress.filter((p) => p.at > after);
  data.people.filter((p) => p.found_at <= after && p.verdict === "yes" && show !== "empty").forEach(put);
  let left = late.length + steps.length;
  const passed = () => --left || options.has("done") || setTimeout(finish, 3 * pace);
  doing = data.progress.filter((p) => p.at <= after).at(-1)?.text || "Reading what you wrote";
  stop = play(
    { ...data, people: late.map((p) => ({ ...p, found_at: p.found_at - after })), progress: steps.map((p) => ({ ...p, at: p.at - after })) },
    {
      onPerson: (p) => { if (show !== "empty") arrive(data.person[p.id]); passed(); },
      onProgress: (p) => { doing = p.text; back = false; drawStrip(); passed(); },
      onDone: () => options.has("done") && finish(),
    },
  );
  if (!left) finish();
  save();
  draw();
}

// The sheet

const part = (name, body) => `<div class="${name}">${body}</div>`;

function topHtml() {
  const today = `<p class="date">${w.day(state.signed?.date || Date.now())}</p>`;
  const to = `<div class="row to"><span class="label">To</span><p>${esc(data.event.host_title)}</p>${today}</div>`;
  if (state.phase === "blank") {
    return `${to}<div class="row about"><label class="label" for="about">About</label>
      <div class="lines"><textarea id="about" class="hand" data-f="about" rows="1" enterkeyhint="go">${esc(state.question)}</textarea></div>
      <div class="help"><p>Write what the event is, where, and whom you hope to see. One or two sentences.</p>
      <p>Then press Enter. I fill one sheet with names, and give a reason and a source for each.</p>
      <p>For example:<br>“${esc(data.event.question)}”</p><button class="small" data-do="example" data-f="example">Use this example</button></div></div>`;
  }
  const edit = state.phase === "proof" || state.phase === "filled";
  const text = w.paragraph(data.event.understood).map(({ label, before, value, after }) =>
    `${before}<span class="typed" data-edit="${label}" data-f="text-${label}" data-print="${esc(value)}"${edit ? ` contenteditable="plaintext-only" role="textbox" aria-label="${label}"` : ""}>${esc(state.text[label] ?? value)}</span>${after}`).join("");
  return `${to}<div class="row about"><span class="label">About</span><h1>${esc(data.event.title)}</h1>${proofing() ? `<p class="proof">Proof</p>` : ""}</div>
    <div class="row occasion"><span></span><p class="text">${text}</p>${state.phase === "proof" ? `<p class="help">Is this what you mean? Type in the text to correct it.</p>` : ""}</div>
    <div class="row sum" id="sum" tabindex="-1"><span></span>${sumHtml()}</div>`;
}

function sumHtml() {
  if (!final()) return `<p class="text">${cap(count(data.event.places))} places: ${w.list(data.seats.map((s) => w.kinds(s, s.count, data.event.places > FRONT)))}.</p>`;
  const names = onNote(), eye = eyes();
  const tie = names.filter(({ p }) => p.link).length, unmet = names.filter(({ p }) => w.isNew(p)).length;
  const total = names.length + state.lines.filter((l) => l.own).length, empty = state.lines.length - total;
  const link = ({ p, n }) => `<a href="#line-${n}" data-go="${n}">${esc(w.family(p))}</a>`;
  const people = `${cap(count(total))} ${total === 1 ? "name" : "names"}${empty > 0 ? ` for ${count(state.lines.length)} places` : ""}`;
  const which = !eye.length ? "None of them needs your eye.</b>"
    : eye.length < 5 ? `${cap(count(eye.length))} ${eye.length === 1 ? "needs" : "need"} your eye:</b> ${w.list(eye.map(link))}.`
    : `<a href="#line-${eye[0].n}" data-go="eye">${cap(count(eye.length))} need your eye</a>, marked in red.</b>`;
  const ties = `<p class="ties">${tie ? `${cap(count(tie))} ${tie === 1 ? "has" : "have"} a tie with Flanders.` : "Nobody has a tie with Flanders."} ${unmet ? `${cap(count(unmet))} ${unmet === 1 ? "is" : "are"} new to us.` : "All of them have met us before."}</p>`;
  if (state.phase !== "signed") return `<p class="text"><b>${people}. ${which}</p>${ties}`;
  const known = anyone(heard()), short = onFront(heard());
  return `<p class="text"><b>${people}, approved.</b> ${replies() || "Nobody has answered yet."}</p>${!known ? ties : short ? `<div class="answers">${answers().join("")}</div>` : `<p class="ties"><a href="#heard">The names are on side two.</a></p>`}`;
}

// Who comes, who sent regrets and who has not answered, by name.
function heard() {
  const out = { comes: [], regrets: [], quiet: [] };
  const all = state.lines.map(person).filter(Boolean);
  const name = (p) => (all.some((o) => o.id !== p.id && w.family(o) === w.family(p)) ? p.name : w.family(p));
  for (const l of state.lines) {
    for (const x of l.was) if (x.regrets) out.regrets.push(name(data.person[x.id]));
    if (!l.struck && (l.id || l.own)) out[l.answer || "quiet"].push(l.own || name(person(l)));
  }
  return out;
}

const anyone = (h) => h.comes.length + h.regrets.length > 0;
const onFront = (h) => h.comes.length + h.regrets.length + h.quiet.length <= 20; // as many names as the margin beside the occasion holds

function replies() {
  const h = heard(), n = (kind) => h[kind].length;
  if (!anyone(h)) return "";
  const parts = [n("comes") && `${count(n("comes"))} ${n("comes") === 1 ? "comes" : "come"}`, n("regrets") && `${count(n("regrets"))} sent regrets`, n("quiet") && `${count(n("quiet"))} ${n("quiet") === 1 ? "has" : "have"} not answered`].filter(Boolean);
  return `${cap(parts.join(", "))}.`;
}

const answers = () => [["quiet", "Not answered"], ["regrets", "Sent regrets"], ["comes", "Comes"]].map(([kind, label]) => [label, heard()[kind]]).filter(([, names]) => names.length)
  .map(([label, names]) => `<p><b>${label}:</b> ${w.list(names.map((x) => `<span class="whole">${esc(x)}</span>`))}.</p>`);

function sourceHtml(l, p) {
  if (l.own) return `<p class="doubt lionet">Put here by ${proofing() ? "you" : "the office"}. I have not checked this name.</p>`;
  if (!p) return "";
  const f = p.facts[0];
  const late = l.late ? `<p class="lionet late"><label>Added after approval. Initials <input class="hand" data-initials="${l.n}" data-f="initials-${l.n}" value="${esc(l.initials)}" maxlength="5" size="4"></label></p>` : "";
  if (l.reason !== null) return `${late}<p class="doubt lionet">Changed by ${proofing() ? "you" : "the office"}. The source no longer covers this.</p>${proofing() ? `<button class="plain" data-do="print-reason" data-n="${l.n}">Put my words back</button>` : ""}`;
  if (p.waits) return `<p class="doubt lionet">The state register did not answer. I cannot confirm this job yet.</p>`;
  return `${late}<p class="source">${f.source ? margin.quote(f) : margin.nothing}</p>`;
}

function strikeOf(l, p) {
  const name = `<b class="name">${esc(w.full(p))}</b>`;
  return l.struck ? `<span class="struck">${name}${pen.strike(fresh.has(`strike-${l.n}`))}</span>` : name;
}

function entryHtml(l, p) {
  const answer = { comes: "Comes.", regrets: "Sent regrets." }[l.answer];
  const said = answer ? ` <b class="reply">${answer}</b>` : "";
  if (l.own) return `<p class="text"><span class="hand">${esc(l.own)}</span>${said}</p>`;
  if (!p) return `<p class="text open"><span class="unseen">Open place: ${w.kindOf(seat(l))}</span></p>`;
  const old = l.was.at(-1);
  const before = old && (proofing() || old.head) ? `<span class="struck"><span class="name">${esc(w.full(data.person[old.id]))}</span>${pen.strike(false)}</span> ` : "";
  const doubt = [p.verdict === "partly" && l.side === 2 ? "Fits in part." : "", w.doubts(p, onNote())[0]?.short].filter(Boolean).join(" ");
  const reason = l.side === 2 || l.answer === "regrets" ? "" : ` <span class="typed" data-reason="${l.n}" data-f="reason-${l.n}" data-print="${esc(p.reason)}"${state.phase === "filled" && !l.struck ? ` contenteditable="plaintext-only" role="textbox" aria-label="Reason for ${esc(p.name)}"` : ""}>${esc(l.reason ?? p.reason)}</span>`;
  return `<p class="text">${before}${strikeOf(l, p)}<span class="post">, ${esc(w.post(p))}.</span>${said}${l.struck && l.why ? ` <span class="hand">${esc(l.why)}.</span>` : `<span class="rest">${reason}${doubt && !l.struck && !answer ? ` <span class="doubt">${doubt}</span>` : ""}</span>`}</p>`;
}

function lineHtml(l) {
  const p = person(l);
  const first = state.lines.find((x) => x.kind === l.kind && x.side === l.side) === l;
  const mark = l.mark === "invite" ? `${pen.tick(fresh.has(`tick-${l.n}`))}<span class="unseen">Invited</span>` : l.mark === "later" ? `<span class="hand later">later</span>` : "";
  const doubtful = p && !p.facts[0].source;
  const q = p ? `<button class="ask${doubtful ? " doubt" : ""}" data-do="ask" data-n="${l.n}" data-f="ask-${l.n}" aria-label="Ask about ${esc(p.name)}" aria-expanded="${open?.n === l.n}"><span>?</span>${asked(p.id) ? pen.question(fresh.has(`ask-${l.n}`)) : ""}</button>` : "";
  const classes = ["row", "line", p || l.own ? "" : "empty", l.struck || l.answer === "regrets" ? "gone" : "", fresh.has(`in-${l.n}`) ? "in" : "", open?.n === l.n ? "opened" : ""].filter(Boolean).join(" ");
  return `<li class="${classes}" id="line-${l.n}" data-n="${l.n}" data-f="line-${l.n}" tabindex="${l.n === current ? 0 : -1}">
    <span class="left">${q}<span class="mark">${mark}</span><span class="n">${l.n}</span>${first && l.side === 1 ? `<span class="kind">${esc(seat(l).label)}</span>` : ""}</span>
    ${entryHtml(l, p)}${l.side === 1 || p?.waits || (p && !p.facts[0].source) || l.late || l.own ? part("src", sourceHtml(l, p)) : ""}${open?.n === l.n ? cardHtml(l, p) : ""}</li>`;
}

function cardHtml(l, p) {
  const shared = { p, line: l, others: onNote(), second: second(p), asked: asked(p.id) || { own: [] }, data, maker: proofing() };
  const body = open.kind === "ask" ? margin.answer(shared) : margin.after({ ...shared, regrets: l.answer === "regrets", looked: looked.has(l.n) });
  return `<section class="card" data-of="${open.kind}-${l.n}" aria-label="${open.kind === "ask" ? "Answer about" : "After striking"} ${esc(p.name)}">${body}</section>`;
}

const signHtml = () => {
  const s = state.signed;
  const name = s ? `<p class="hand name">${esc(s.name)}</p>` : state.phase === "ready" && reader ? `<input class="hand name" id="name" data-f="name" aria-label="Your name" autocomplete="off" enterkeyhint="done">` : `<p class="name"></p>`;
  const beside = s ? approval() : waits() ? "The head signs here." : state.phase === "ready" ? "Type your name and press Enter. It approves every name that is not struck." : "";
  return `<span class="label">Approved</span><div class="dots">${name}</div><p class="beside">${beside}</p>`;
};

function approval() {
  const { date, kept, struck, replaced, answered, waiting, own } = state.signed;
  const parts = [`${count(kept)} as proposed`, struck && `${count(struck)} struck`, replaced && `${count(replaced)} replaced`, own && `${count(own)} added by the office`,
    answered && `${count(answered)} ${answered === 1 ? "question" : "questions"} answered`, waiting && `${count(waiting)} ${waiting === 1 ? "question" : "questions"} still open`].filter(Boolean);
  const late = state.lines.filter((l) => l.late).map((l) => l.n);
  return `Approved ${w.day(date)}. ${cap(parts.join(", "))}.${late.length ? ` <span class="doubt">Changed since: line ${w.list(late)}.</span>` : ""}`;
}

function restHtml() {
  const rows = (items) => items.map(({ n = "", who = "", text, source = "" }) => `<li class="row" data-who="${esc(who)}"><span class="left"><span class="n">${n}</span></span><div class="text">${text}</div><div class="src">${source}</div></li>`).join("");
  const block = (name, title, items) => (items.length ? `<section class="block ${name}" id="${name}"><h2>${title}</h2><ol>${rows(items)}</ol></section>` : "");
  const notes = state.lines.flatMap((l) => [...l.was.map((x) => data.person[x.id]), person(l)].filter((p) => p && asked(p.id))
    .map((p) => ({ n: l.n, ...margin.note({ p, line: l, others: onNote(), second: p.id === l.id && second(p), asked: asked(p.id), data }) })));
  const gone = state.lines.flatMap((l) => [...l.was, ...(l.struck ? [{ id: l.id, why: l.why }] : [])].map((x) => ({
    n: l.n, text: `<p><b>${esc(w.full(data.person[x.id]))}</b>, ${esc(w.post(data.person[x.id]))}. ${x.regrets ? "Sent regrets." : x.why ? `<span class="hand">${esc(x.why)}.</span>` : "No reason given."}</p>`,
  })));
  const no = ["proof", "search", "stopped"].includes(state.phase) || show === "empty" ? [] : data.people.filter((p) => p.verdict === "no").map((p) => ({
    who: w.family(p),
    text: `<p><b>${esc(w.full(p))}</b>, ${esc(w.post(p))}. ${esc(p.reason)}</p>`, source: `<p class="source">${margin.quote(p.facts[0])}</p>`,
  }));
  const replied = state.phase === "signed" && !onFront(heard()) && anyone(heard()) ? answers().map((text) => ({ text })) : [];
  return block("heard", "Answers so far", replied) + block("notes", "Questions asked", notes) + block("gone-list", "Not this time", gone) + block("looked", "Looked at, not proposed", no);
}

function backNames() {
  const groups = data.seats.map((s) => [s, state.lines.filter((l) => l.side === 2 && l.kind === s.kind)]).filter(([, ls]) => ls.length);
  return groups.map(([s, ls]) => `<section class="group"><div class="lead"><h2>${esc(s.label)}</h2><p>${esc(s.why)}</p></div><ol>${ls.map(lineHtml).join("")}</ol></section>`).join("");
}

function draw() {
  const focus = document.activeElement?.dataset?.f;
  const value = document.activeElement?.value;
  const started = state.phase !== "blank";
  const many = state.lines.length > FRONT;
  const crowd = state.lines.filter((l) => l.side === 2).length > 34;
  document.body.dataset.phase = state.phase;
  document.body.classList.toggle("reader", reader);
  const y = scrollY, was = sheet.querySelector(".card")?.dataset.of, asking = open && was !== `${open.kind}-${open.n}`;
  byHand = false;
  sheet.style.minHeight = `${sheet.offsetHeight}px`; // keeps the page from jumping while it is set again
  sheet.innerHTML = `<section class="side front" aria-label="Side one">${topHtml()}
    ${started ? `<ol class="names" id="front">${state.lines.filter((l) => l.side === 1).map(lineHtml).join("")}</ol><div class="row sign" id="sign">${signHtml()}</div>` : ""}</section>
    ${started && proofing() ? `<p class="desk order">This order is mine. Check it with protocol.</p>` : ""}
    ${started ? `<section class="side back${many ? " many" : ""}${crowd ? " crowd" : ""}" aria-label="Side two"><p class="row running"><span class="label"></span><span>${esc(data.event.title)}</span><span>Side two</span></p>
      ${many ? `<div class="names" id="back">${backNames()}${crowd ? part("under", restHtml()) : ""}</div>` : ""}${crowd ? "" : part("under", restHtml())}
      <p class="row key"><span class="label"></span><span class="text">I am Lionet, and I write in this type. <span class="said">A source speaks in this one.</span> <span class="hand">What people in the office write looks like this.</span></span><span class="tally">${tally()}</span></p></section>` : ""}
    ${started ? `<p class="desk keys">Arrow keys go from name to name. ? asks, ${proofing() ? "I invites, L is for later, " : ""}N strikes, Z takes back.</p>` : ""}`;
  after(focus, value);
  sheet.style.minHeight = "";
  if (scrollY !== y) scrollTo(0, y);
  if (narrow.matches && (asking || (was && !open))) row(current)?.scrollIntoView({ block: "start" });
  if (asking && line(open.n).answer === "regrets") offer();
  if (asking && !narrow.matches) { row(open.n).scrollIntoView({ block: "nearest" }); place(); }
}

const offer = () => narrow.matches && sheet.querySelector(".card :is([data-do=put], [data-do=further])")?.scrollIntoView({ block: "nearest" });

const tally = () => (state.ended && state.phase !== "stopped" ? `I looked at ${data.people.length} people, ${data.people.filter((p) => p.verdict === "yes").length} fit. Search finished ${w.day(state.ended)}, ${w.hour(state.ended)}.` : "");

// While people arrive only their lines change, so that nobody loses what they are typing.
function drawNames() {
  const focus = document.activeElement?.dataset?.f;
  for (const l of state.lines) if (fresh.has(`in-${l.n}`)) row(l.n).outerHTML = lineHtml(l);
  after(focus);
}

function after(focus, value) {
  sheet.querySelectorAll("[data-print]").forEach((el) => pen.editable(el, el.dataset.print, { fits: () => fits(el), done: (text) => typed(el, text) }));
  drawStrip();
  if (state.lines.length) choose(current);
  fit();
  place();
  fresh.clear();
  if (focus && document.activeElement?.dataset?.f !== focus) {
    const el = document.querySelector(`[data-f="${focus}"]`) || row(current);
    el?.focus({ preventScroll: true });
    if (value && "value" in (el || {}) && !el.value) el.value = value;
  }
}

// Whether what someone types still fits on the printed sheet: three lines for a name, one side for everything.
function fits(el) {
  const y = scrollY, front = sheet.querySelector(".front"), foot = document.getElementById("sign"), text = el.closest(".text"), pt = () => front.offsetWidth / 595;
  document.documentElement.classList.add("a4");
  const r = document.createRange();
  r.selectNodeContents(text);
  const ok = el.dataset.edit ? foot.offsetTop + foot.offsetHeight < front.offsetHeight - 20 * pt() : r.getBoundingClientRect().height < 42 * pt();
  document.documentElement.classList.remove("a4");
  if (scrollY !== y) scrollTo(0, y);
  return ok;
}

function typed(el, text) {
  const { edit, reason, print } = el.dataset;
  const now = edit ? state.text[edit] ?? print : line(+reason).reason ?? print;
  if (text === now) return;
  if (edit) act("Text changed.", () => { if (text === print) delete state.text[edit]; else state.text[edit] = text; });
  else act(`${person(line(+reason)).name}: reason changed.`, () => { line(+reason).reason = text === print || !text ? null : text; });
}

// Side two never grows. First the notes get shorter, then the type gets smaller, then the last notes stay on the screen.
function fit(printing) {
  const side = sheet.querySelector(".side.back");
  if (!side || (narrow.matches && !printing)) return;
  document.documentElement.classList.add("a4");
  const names = side.querySelector(".names"), under = side.querySelector(".under"), crowd = side.classList.contains("crowd");
  const foot = side.querySelector(".key").offsetTop - side.offsetWidth / 60, high = names && (foot - names.offsetTop) / (side.offsetWidth / 595);
  const wide = () => Boolean(names) && names.scrollWidth > names.clientWidth + 2;
  const low = () => wide() || (!crowd && under.offsetTop + under.offsetHeight > foot);
  const items = (name) => [...under.querySelectorAll(`.${name} li`)];
  const cut = (name, words) => {
    const all = items(name), out = [];
    while (low() && all.length) {
      const li = all.pop();
      li.hidden = true;
      out.unshift(li.querySelector(".n").textContent || li.dataset.who);
      under.querySelector(`.${name} .left-out`)?.remove();
      under.querySelector(`.${name}`).insertAdjacentHTML("beforeend", `<p class="left-out">${words(out)}</p>`);
    }
  };
  // The largest of three sizes at which every name fits, with the lowest columns that hold them.
  for (side.dataset.type = 0; ; side.dataset.type++) {
    side.dataset.notes = 0;
    under.querySelectorAll(".left-out").forEach((el) => el.remove());
    for (const li of items("block")) li.hidden = false;
    if (names) {
      let h = crowd ? high : 120;
      names.style.setProperty("--high", h);
      while (!crowd && wide() && h < high - 8) names.style.setProperty("--high", (h += 8));
    }
    while (low() && +side.dataset.notes < 2) side.dataset.notes++;
    cut("looked", (out) => `${w.list(out)}. No room here for the reasons.`);
    cut("notes", (out) => `No room here for the ${out.length === 1 ? "answer" : "answers"} on line ${w.list(out)}. Press ? on the screen to read ${out.length === 1 ? "it" : "them"}.`);
    if (!low() || +side.dataset.type === 2) break;
  }
  document.documentElement.classList.remove("a4");
}

// The buttons move up beside a name that is low in the window, so that the line at the foot never covers them.
function lift() {
  const li = row(current), top = li.getBoundingClientRect().top, floor = strip.getBoundingClientRect().top - 10;
  const up = top < floor ? Math.max(0, top + hands.offsetHeight - floor) : 0;
  hands.style.top = `${li.offsetTop - up}px`;
  hands.style.setProperty("--down", `${up}px`);
}

function place() {
  const li = row(current);
  if (!li) return hands.remove();
  if (narrow.matches) strip.querySelector(".hold").append(hands);
  else {
    const side = li.closest(".side");
    side.append(hands);
    hands.style.setProperty("--tall", `${li.offsetHeight}px`);
    hands.style.setProperty("--from", `${line(current).side === 2 ? li.offsetLeft - 9 : 0}px`);
    lift();
  }
  const card = sheet.querySelector(".card");
  sheet.querySelectorAll(".under-card").forEach((el) => el.classList.remove("under-card"));
  if (!card || narrow.matches) return;
  const at = card.closest(".line"), side = card.closest(".side"), box = side.getBoundingClientRect();
  const floor = strip.getBoundingClientRect().top - box.top - 12;
  const top = Math.max(16, Math.min(at.offsetTop, side.offsetHeight - card.offsetHeight - 24, Math.max(floor - card.offsetHeight, 16 - box.top)));
  card.style.top = `${top}px`;
  card.querySelector(".brace")?.remove();
  card.insertAdjacentHTML("afterbegin", pen.brace(card.offsetHeight, at.offsetTop + 14 - top));
  if (!fresh.size) card.querySelector(".brace").classList.remove("fresh");
  const edge = card.getBoundingClientRect();
  side.querySelectorAll(".src, .sign .beside, .help, .proof, .date, .ties, .answers, .tally, .many .under li, .many .under h2").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > edge.top - 4 && r.top < edge.bottom + 4 && r.right > edge.left) el.classList.add("under-card");
  });
}

// The hands beside the sheet: what can be done with the current name.
function choose(n, focus) {
  if (n !== current) row(current)?.setAttribute("tabindex", -1);
  current = n;
  const li = row(n);
  if (!li) return;
  sheet.querySelectorAll(".current").forEach((el) => el.classList.remove("current"));
  li.classList.add("current");
  li.tabIndex = 0;
  if (focus) li.focus({ preventScroll: true });
  const l = line(n), p = person(l);
  const b = (key, text, on) => `<button data-do="${key}" data-f="hand-${key}"${on === undefined ? "" : ` aria-pressed="${on}"`}>${text}</button>`;
  let buttons = "";
  if ((p || l.own) && state.phase === "signed") buttons = b("comes", "Comes", l.answer === "comes") + b("regrets", "Sent regrets", l.answer === "regrets") + b("quiet", "No answer yet", l.answer === "quiet");
  else if (p && waits()) buttons = b("ask", "Ask why");
  else if (p && l.struck) buttons = b("restore", "Put back") + b("strike", "Someone else");
  else if (p && final()) buttons = b("ask", "Ask why") + b("strike", "Not this time");
  else if (p) buttons = b("ask", "Ask why") + b("invite", "Invite", l.mark === "invite") + b("strike", "Not this time") + b("later", "Later", l.mark === "later");
  else if (l.own) buttons = b("erase", "Rub it out");
  else if (state.phase === "filled") buttons = b("own", "Write a name");
  if (narrow.matches && state.phase === "ready") buttons += b("next", "Next name");
  hands.innerHTML = `<p class="who">${n}. ${esc(p ? p.name : l.own || "Open place")}</p><div class="buttons">${buttons}</div>`;
  hands.classList.toggle("bare", !buttons);
  hands.classList.toggle("second", l.side === 2);
}

function go(n, focus = true) {
  const to = Math.max(1, Math.min(state.lines.length, n));
  if (open && open.n !== to) { open = null; draw(); }
  byHand = false;
  choose(to, focus);
  place();
  const li = row(to), r = li.getBoundingClientRect(), floor = strip.getBoundingClientRect().top;
  if (r.top < 60 || r.bottom > floor - 20) scrollTo({ top: scrollY + r.top - Math.min(220, floor * 0.3), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// The line at the foot of the window

function drawStrip() {
  const n = onNote().length, places = data.event.places, at = state.ended && w.hour(state.ended);
  const checked = `${n} of ${places} places have a checked person.`;
  const b = (key, text, strong) => `<button class="${strong ? "main" : "plain"}" data-do="${key}" data-f="strip-${key}">${text}</button>`;
  const good = data.people.filter((p) => p.verdict === "yes").length;
  const empty = state.lines.filter((l) => !l.id && !l.own).length;
  const waiting = data.people.filter((p) => p.waits).length;
  const pending = state.lines.filter((l) => l.id && asked(l.id)?.own.some((o) => !o.a)).map((l) => l.n);
  let text = "", more = "", buttons = "";
  if (state.phase === "blank") { text = "One sheet, two sides."; more = "Whom to invite, why, and who says so."; buttons = b("write", "Go on", true); }
  if (state.phase === "proof") { text = state.other ? "This prototype knows one event, the one in Boston. I have set that one." : `${cap(count(places))} places, one line for each.`; more = state.other ? "" : "The first name comes within half a minute."; buttons = b("find", "Find the names", true); }
  if (state.phase === "search") { text = `${doing}.`; more = `${checked} You can close this. I keep going.`; }
  if (state.phase === "stopped") { text = `The search stopped at ${at}.`; more = `The ${count(n)} people you have are safe.`; buttons = b("resume", "Go on from here", true); }
  if (state.phase === "filled") {
    text = `Finished at ${at}. I looked at ${data.people.length} people, ${show === "empty" ? "none" : good} fit.`;
    more = waiting ? `The state register did not answer. ${cap(count(waiting))} ${waiting === 1 ? "person waits" : "people wait"} for it.`
      : pending.length ? `The head has a question I cannot answer: line ${w.list(pending)}.`
      : empty === state.lines.length ? "Write it differently, or put names of your own on the lines."
      : empty ? `${cap(count(empty))} ${empty === 1 ? "line stays" : "lines stay"} empty. I found nobody else for ${empty === 1 ? "it" : "them"}.` : "Press ? beside a name to see what is behind it.";
    buttons = (waiting ? b("again", "Try again") : "") + (n ? b("print", "Print") + b("ready", "Ready for the head", true) : b("reword", "Change the text", true));
  }
  if (state.phase === "ready" && reader) { text = "Press ? beside a name and I answer in the margin."; more = "Your name at the foot approves the rest."; buttons = b("print", "Print") + b("sign", "Sign", true); }
  if (waits()) { text = "Send the head the link."; more = "The head asks, strikes and signs there."; buttons = b("proof", "Back to proof") + b("print", "Print") + b("link", "Copy the link for the head", true); }
  if (state.phase === "signed") {
    text = replies() || "Approved. I do not send the letters.";
    more = "When a guest answers, mark it on the line.";
    buttons = b("word", "Copy for Word") + b("print", "Print", true);
  }
  if (back && ["search", "stopped", "filled"].includes(state.phase)) text = `You asked: “${data.event.question}”`;
  if (told) text = told;
  const last = !told && mine() && state.last ? `<p class="last">${esc(state.last)} <button class="plain" data-do="undo" data-f="undo">Take back</button></p>` : "";
  hands.remove();
  strip.innerHTML = `<div class="now"><p>${esc(text)}</p><p${waiting || pending.length || empty === state.lines.length ? ' class="must"' : ""}>${esc(more)}</p></div>${last}<div class="go">${buttons}</div><div class="hold"></div>`;
}

function tell(text) {
  told = say.textContent = text;
  drawStrip();
  choose(current);
  place();
}

// What the buttons and keys do

function setDown() {
  const q = document.getElementById("about").value.trim();
  if (!q) return document.getElementById("about").focus();
  act("", () => {
    state.question = q;
    state.other = q !== data.event.question;
    state.lines = rule();
    state.phase = "proof";
  });
  scrollTo(0, 0);
  strip.querySelector(".main").focus({ preventScroll: true });
}

function strike(l) {
  if (l.struck) { open = { n: l.n, kind: "strike" }; draw(); return offer(); }
  const p = person(l);
  fresh.add(`strike-${l.n}`);
  open = { n: l.n, kind: "strike" };
  act(`${p.name}: not this time.`, () => { l.struck = true; l.mark = ""; l.why = ""; });
}

function replace(l, id, why = "") {
  const old = person(l), p = data.person[id], regrets = l.answer === "regrets";
  open = null;
  fresh.add(`in-${l.n}`);
  act(`${p.name}: on the line.`, () => {
    l.was.push({ id: old.id, why: l.why || why, head: final() && !regrets, regrets });
    Object.assign(l, { id, struck: false, why: "", mark: "", reason: null, answer: "", late: state.phase === "signed", initials: "" });
  });
}

function sign() {
  const input = document.getElementById("name"), name = input.value.trim();
  if (!name) { input.scrollIntoView({ block: "center" }); return input.focus({ preventScroll: true }); }
  open = null;
  act("Approved.", () => {
    const lines = state.lines, all = Object.values(state.asks).flatMap((a) => (a.own.length ? a.own.map((o) => Boolean(o.a)) : [true]));
    state.signed = {
      name, date: new Date().toISOString(),
      kept: lines.filter((l) => l.id && !l.struck && state.proposed[l.n - 1] === l.id).length,
      struck: lines.filter((l) => l.struck).length,
      replaced: lines.filter((l) => l.id && !l.struck && state.proposed[l.n - 1] !== l.id).length,
      own: lines.filter((l) => l.own).length,
      answered: all.filter(Boolean).length,
      waiting: all.filter((a) => !a).length,
    };
    state.phase = "signed";
  });
  document.getElementById("sign").scrollIntoView({ block: "center" });
  strip.querySelector(".main").focus({ preventScroll: true });
}

// The clean copy: what the maker struck goes to side two, and the lines become the proposal.
function handOver() {
  for (const l of state.lines) if (l.struck) { l.was.push({ id: l.id, why: l.why }); Object.assign(l, { id: null, struck: false, why: "", reason: null }); }
  state.proposed = state.lines.map((l) => l.id);
  state.phase = "ready";
}

function ready() {
  open = null;
  current = 1;
  act("Ready for the head.", handOver);
  scrollTo(0, 0);
  document.getElementById("sum").focus({ preventScroll: true });
}

const does = {
  new() { stop(); store.clear(); state = blank(); current = 1; open = null; draw(); scrollTo(0, 0); document.getElementById("about").focus(); },
  example() { const a = document.getElementById("about"); a.value = data.event.question; grow(a); a.focus(); },
  write: setDown,
  find: () => { state.undo = []; state.last = ""; search(); },
  resume: () => search(state.at),
  again() { data.people.forEach((p) => { if (p.waits) { p.waits = false; p.facts[0].state = "confirmed"; } }); state.last = "The register answered."; draw(); },
  reword: () => act("", () => { state.phase = "proof"; state.lines = rule(); }),
  ready, sign,
  proof: () => act("Back to proof.", () => { state.phase = "filled"; }),
  print: () => print(),
  async word() { await (await import("./word.js")).copyForWord({ data, state, person, seat, others: onNote(), text: document.querySelector(".occasion .text").textContent, sum: document.querySelector(".sum .text").textContent.trim(), approval: approval().replace(/<[^>]+>/g, "") }); tell("Copied. Paste it in Word."); },
  async link() {
    const to = `${location.origin}${location.pathname}?reader${options.get("data") ? `&data=${options.get("data")}` : ""}`;
    await navigator.clipboard.writeText(to).then(() => tell("Link copied. Paste it in a message to the head."), () => tell(`Copy this link: ${to}`));
  },
  undo: takeBack,
  ask(n) {
    const l = line(n), p = person(l);
    if (!p) return;
    if (open?.n === n && open.kind === "ask") { open = null; return draw(); }
    open = { n, kind: "ask" };
    current = n;
    if (asked(p.id)) return draw();
    fresh.add(`ask-${n}`);
    act(`${p.name}: asked and answered.`, () => { state.asks[p.id] = { own: [] }; });
  },
  unask(n) { const p = person(line(n)); open = null; act(`${p.name}: question taken back.`, () => { delete state.asks[p.id]; }); },
  close() { open = null; draw(); row(current).focus({ preventScroll: true }); },
  invite(n) { const l = line(n), p = person(l); fresh.add(`tick-${n}`); act(l.mark === "invite" ? `${p.name}: undecided again.` : `${p.name}: invited.`, () => { l.mark = l.mark === "invite" ? "" : "invite"; }); },
  later(n) { const l = line(n), p = person(l); act(l.mark === "later" ? `${p.name}: undecided again.` : `${p.name}: for later.`, () => { l.mark = l.mark === "later" ? "" : "later"; }); },
  strike: (n) => strike(line(n)),
  restore(n) { const l = line(n); open = null; act(`${person(l).name}: back on the note.`, () => { l.struck = false; l.why = ""; }); },
  why: (n, el) => act(`${person(line(n)).name}: ${el.dataset.why.toLowerCase()}.`, () => { line(n).why = el.dataset.why; }),
  put: (n, el) => replace(line(n), el.dataset.id),
  swap: (n, el) => replace(line(n), el.dataset.id),
  further(n) { doing = "Looking further"; looked.add(n); setTimeout(draw, options.has("fast") ? 400 : 2500); },
  comes: (n) => reply(n, "comes"),
  regrets: (n) => reply(n, "regrets"),
  quiet: (n) => reply(n, "quiet"),
  next: (n) => go(n + 1),
  own(n) {
    const text = row(n).querySelector(".text");
    text.outerHTML = `<input class="hand text" data-own="${n}" data-f="own-${n}" aria-label="Name, job, organisation" maxlength="110">`;
    row(n).querySelector("input").focus();
  },
  erase: (n) => act("Rubbed out.", () => { line(n).own = ""; }),
  "print-reason": (n) => act("My words are back.", () => { line(n).reason = null; }),
};

function reply(n, kind) {
  const l = line(n), text = { comes: "comes", regrets: "sent regrets", quiet: "no answer yet" }[kind];
  open = kind === "regrets" && l.id ? { n, kind: "strike" } : null;
  act(`${l.own || person(l).name}: ${text}.`, () => { l.answer = kind; });
}

function press(what, n, el) {
  if (state.lines.length) current = n;
  does[what](n, el);
}

document.addEventListener("click", (e) => {
  const to = e.target.closest("[data-go]");
  if (to) {
    e.preventDefault();
    if (to.dataset.go !== "eye") return go(+to.dataset.go);
    const all = eyes().map((x) => x.n);
    return go(all.find((n) => n > current) || all[0]);
  }
  const el = e.target.closest("[data-do]");
  if (el && e.detail > 1 && el.dataset.do !== "undo") return; // a double click means one click
  if (el) return press(el.dataset.do, +(el.dataset.n || el.closest(".line")?.dataset.n || current), el);
  const li = e.target.closest(".line");
  if (li && !e.target.closest("a, input, button, .card, [contenteditable]")) { choose(+li.dataset.n, true); place(); }
});

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = e.target.querySelector("input").value.trim(), form = e.target.dataset.form, l = line(open.n), p = person(l);
  if (!text) return;
  if (form === "own") act(`${p.name}: your question is on the note.`, () => { state.asks[p.id].own.push({ q: text }); });
  else if (form === "why") act(`${p.name}: ${text}.`, () => { l.why = text.replace(/\.$/, ""); });
  else act(`${p.name}: answered.`, () => { state.asks[p.id].own[+form.split("-")[1]].a = text; });
  sheet.querySelectorAll(".card input").forEach((i) => { i.value = ""; });
});

document.addEventListener("change", (e) => {
  const { own, initials } = e.target.dataset;
  if (own && e.target.value.trim()) act("Written on the line.", () => { line(+own).own = e.target.value.trim(); });
  if (initials) act(`Line ${initials}: initialled.`, () => { line(+initials).initials = e.target.value.trim(); });
});

const grow = (a) => { a.style.height = "auto"; a.style.height = `${a.scrollHeight}px`; };
document.addEventListener("input", (e) => { if (e.target.id === "about") { grow(e.target); state.question = e.target.value; save(); } });

document.addEventListener("keydown", (e) => {
  if (e.target.id === "about" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); return setDown(); }
  if (e.target.id === "name" && e.key === "Enter") { e.preventDefault(); return sign(); } // or the same key presses Print
  if (e.target.dataset?.own && e.key === "Enter") return e.target.blur();
  if (e.key === "Escape" && open) return does.close();
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input, textarea, [contenteditable]")) return;
  if (e.key === "z" || e.key === "Z") return takeBack();
  const li = e.target.closest?.(".line");
  if (!li) return;
  const n = +li.dataset.n, l = line(n), step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  const key = { "?": "ask", n: "strike", Delete: "strike", Backspace: "strike", i: "invite", l: "later" }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (step) { e.preventDefault(); go(n + step); }
  if (!key || !person(l) || state.phase === "signed" && key !== "ask" || waits() && key !== "ask" || final() && ["invite", "later"].includes(key)) return;
  e.preventDefault();
  press(key, n);
});

sheet.addEventListener("focusin", (e) => {
  const li = e.target.closest(".line");
  if (li && +li.dataset.n !== current) { choose(+li.dataset.n); place(); }
});

let rest;
sheet.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || open || narrow.matches) return;
  const li = e.target.closest(".line");
  clearTimeout(rest);
  if (li && +li.dataset.n !== current) rest = setTimeout(() => { if (!open && li.isConnected) { choose(+li.dataset.n); place(); } }, 140);
});

// On the phone the name you scroll to by hand is the current one. The page moving by itself never changes who a button acts on.
let seen;
for (const kind of ["wheel", "touchmove"]) addEventListener(kind, () => { byHand = true; }, { passive: true });
addEventListener("scroll", () => {
  if (!narrow.matches && hands.isConnected) return lift();
  if (!byHand || open || !state.lines.length) return;
  cancelAnimationFrame(seen);
  seen = requestAnimationFrame(() => {
    const li = [...sheet.querySelectorAll(".line")].find((el) => el.getBoundingClientRect().bottom > innerHeight * 0.3);
    if (li && +li.dataset.n !== current) { choose(+li.dataset.n); place(); }
  });
}, { passive: true });

narrow.addEventListener("change", () => draw());
addEventListener("resize", () => place());
// The head signs on another page: show it here as soon as it is saved.
addEventListener("storage", () => {
  if (show || state.phase === "search") return;
  state = { ...blank(), ...store.read() };
  if (reader && state.phase === "filled") handOver();
  open = null;
  told = "";
  draw();
});
addEventListener("beforeprint", () => fit(true));
addEventListener("afterprint", () => narrow.matches && draw());

// Opening

function pretend() {
  if (show === "missing") {
    const named = (kind, i) => data.people.filter((p) => p.kind === kind && p.verdict === "yes")[i];
    Object.assign(named("researcher", 0).facts[0], { source: null, state: "not confirmed" });
    named("public_official", 0).waits = true;
    named("public_official", 0).facts[0].state = "not confirmed";
  }
  state.question = data.event.question;
  state.lines = rule();
  if (show === "error") return search();
  if (show !== "empty") data.people.filter((p) => p.verdict === "yes").sort((a, b) => a.found_at - b.found_at).forEach(put);
  if (show !== "empty") data.people.filter((p) => p.verdict === "partly").forEach(put);
  state.phase = "filled";
  state.ended = new Date().toISOString();
  fresh.clear();
  if (show === "refused" || reader) handOver();
  if (show === "refused") {
    state.signed = { name: data.event.host_title, date: new Date().toISOString(), kept: onNote().length, struck: 0, replaced: 0, own: 0, answered: 0, waiting: 0 };
    state.phase = "signed";
    current = state.lines.find((l) => data.people.some((p) => p.replaces === l.id) && l.kind === "wind_developer").n;
    line(current).answer = "regrets";
    open = { n: current, kind: "strike" };
  }
  draw();
  if (open) { row(current).scrollIntoView({ block: "center" }); place(); }
}

data = await load();
await document.fonts.ready;
const saved = show ? {} : store.read();
state = { ...blank(), ...saved };
if (reader && state.phase === "filled") handOver();
if (show || (state.phase === "blank" && options.has("done")) || (reader && !final())) pretend();
else if (state.phase === "search") { back = true; search((Date.now() - state.started) / pace); }
else { back = state.phase !== "blank" && !reader; draw(); }
if (state.phase === "blank") document.getElementById("about").focus();
document.body.classList.add("set");
