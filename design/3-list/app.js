import { load, memory, next, play } from "../shared/lionet.js";
import { toHtml, toText } from "./clipboard.js";
import { check, finish, forExcel, nameOf, needsYou, read, words } from "./rows.js";
import { foot, paper, sheet, sign } from "./view.js";

const options = new URLSearchParams(location.search);
const shown = options.get("show");
const $ = (id) => document.getElementById(id);
const data = await load();
const store = memory(["3-list", options.get("data"), shown].filter(Boolean).join("-"));
if (shown) store.clear();
// The page decides where it opens: at the open row, or at the top.
history.scrollRestoration = "manual";

const BLANK = { stage: "paste", list: null, startedAt: 0, stopAt: null, stoppedAt: 0, log: [], open: null, large: false, gaps: null, copied: false };
const S = { ...BLANK, ...store.read() };
const SECONDS = options.has("done") ? 0 : options.has("fast") ? 3 : 30;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 899px)");
// What the screen shows for a moment and a reload may forget
const now = { said: "", offer: false, sure: false, rights: false, typed: 0, progress: "", timer: 0, stop: null };

const guests = () => S.list.rows.filter((r) => r.kind === "guest");
const today = () => new Date().toLocaleDateString("sv-SE");
const answers = () => new Map(S.log.map((e) => [e.key, e.act]));

// The check: rows get their word one after the other, spread over 30 seconds. The data has no times for it.
const when = (i, total) => (SECONDS * 1000 * (i + 1 + (i + 1 < total ? [0, 0.4, -0.2, 0.2][i % 4] : 0))) / total;
function counted() {
  const all = guests();
  const passed = Date.now() - S.startedAt;
  const n = foreign() ? all.length : all.filter((_, i) => when(i, all.length) <= passed).length;
  return S.stopAt === null ? n : Math.min(n, S.stopAt);
}
const foreign = () => !S.list.asked && guests().every((r) => ["not checked", "duplicate"].includes(r.check.state));

function model() {
  const m = { S, data, ...now, touch: matchMedia("(pointer: coarse)").matches, fill: Math.ceil(innerHeight / 44), today: today(), arrived: new Set(S.gaps?.arrived) };
  if (!S.list) return m;
  m.list = S.list;
  m.guests = guests();
  m.row = new Map(m.guests.map((r) => [`r${r.n}`, r]));
  m.shown = columns();
  m.named = ["name", "last", "first"].some((r) => S.list.roles.includes(r));
  if (S.stage === "read") return m;
  const said = answers();
  m.later = new Set([...said].filter(([, act]) => act === "later").map(([key]) => key));
  m.decided = new Map([...said].filter(([key, act]) => act !== "later" && key.startsWith("r")));
  m.answer = said;
  m.count = counted();
  m.foreign = foreign();
  m.stopped = S.stopAt !== null && m.count >= S.stopAt;
  m.running = !m.stopped && m.count < m.guests.length;
  m.took = SECONDS * 1000;
  m.reached = new Set(m.guests.slice(0, m.count).map((r) => `r${r.n}`));
  m.rest = m.guests.slice(m.count).map((r) => r.n);
  m.reading = m.running && `r${m.guests[m.count].n}`;
  m.needs = m.guests.slice(0, m.count).filter(needsYou);
  m.twins = m.guests.filter((r) => r.check.state === "duplicate").length;
  m.fixes = m.needs.filter((r) => r.check.state === "fixed" && !m.decided.has(`r${r.n}`)).length;
  m.current = current;
  if (S.gaps?.asked) settle(m);
  const invited = (S.gaps?.slots || []).map(current).filter((id) => ["invite", "comes"].includes(said.get(`p-${id}`))).map((id) => ({ person: data.person[id], kind: data.seats.find((s) => s.kind === data.person[id].kind).label }));
  invited.forEach(({ person: { id } }) => m.seats.set(`new-${id}`, said.get(`p-${id}`)));
  m.lines = finish(S.list, m.decided, invited, m.seats);
  m.goes = m.lines.filter((l) => l.kind === "guest" && !l.off).length;
  if (S.gaps?.asked) {
    m.running = !S.gaps.doneAt;
    m.filled = m.kinds.reduce((sum, k) => sum + Math.min(k.count, k.have.length) + k.invited, 0);
    m.waiting = (S.gaps.slots || []).filter((s) => { const id = current(s); return id && (!said.has(`p-${id}`) || said.get(`p-${id}`) === "later"); }).length;
  }
  m.open = S.open;
  m.last = S.log.length ? told(S.log.at(-1)) : "";
  if (S.stage === "back") {
    m.back = forExcel(S.list, m.lines, m.today);
    m.text = toText(m.back);
  }
  return m;
}

// Up to eight columns fit. Others stay with the list and come back in the copy.
function columns() {
  const all = S.list.roles.map((r, i) => (r === "ours" ? -1 : i)).filter((i) => i > -1);
  if (S.stage !== "check") return all;
  const spare = all.filter((i) => S.list.roles[i] === "other").slice(-Math.max(0, all.length - 8));
  return all.length > 8 ? all.filter((i) => !spare.includes(i)) : all;
}

// Places: what the list fills, and one slot for each place it leaves empty.

const current = (slot) => { const id = slot.chain.at(-1); return id && !["no", "regrets"].includes(answers().get(`p-${id}`)) ? id : null; };

function settle(m) {
  const lines = finish(S.list, m.decided).filter((l) => l.kind === "guest" && !l.off);
  const named = new Map(data.people.map((p) => [words(p.name), p]));
  const fit = lines.map((l) => ({ key: l.key, n: l.added ? `under ${l.after}` : l.n, person: named.get(words(l.added ? l.person.name : nameOf(S.list, l))) })).filter((h) => h.person && h.person.verdict !== "no");
  // Somebody who is on the list twice fills one place.
  const have = fit.filter((h, i) => fit.findIndex((o) => o.person === h.person) === i);
  const said = answers();
  m.home = new Map(have.map((h) => [`p-${h.person.id}`, h.key]));
  m.seats = new Map();
  const taken = new Set([...have.map((h) => h.person.id), ...S.gaps.slots.flatMap((s) => s.chain)]);
  const reachable = (p) => m.arrived.has(p.id) && (p.verdict === "yes" || S.gaps.doneAt);
  data.people.forEach((p) => reachable(p) || taken.add(p.id));
  m.kinds = data.seats.map((seat) => {
    const same = have.filter((h) => h.person.kind === seat.kind);
    const sorry = same.filter((h) => said.get(`p-${h.person.id}`) === "regrets");
    const mine = same.filter((h) => !sorry.includes(h));
    mine.slice(0, seat.count).forEach((h) => m.seats.set(h.key, said.get(`p-${h.person.id}`) === "comes" ? "comes" : "invite"));
    sorry.forEach((h) => m.seats.set(h.key, "regrets"));
    const need = seat.count - mine.length;
    const slots = () => S.gaps.slots.filter((s) => s.kind === seat.kind);
    // A slot can stand in for a guest from the list who sent regrets. It goes when those are taken back.
    S.gaps.slots = S.gaps.slots.filter((s) => s.kind !== seat.kind || !s.of || sorry.some((h) => h.person.id === s.of));
    const without = sorry.filter((h) => !slots().some((s) => s.of === h.person.id));
    while (slots().length < need) S.gaps.slots.push({ kind: seat.kind, of: without.shift()?.person.id, chain: [] });
    while (slots().length > Math.max(0, need) && slots().some((s) => !s.chain.length)) S.gaps.slots.splice(S.gaps.slots.findLastIndex((s) => s.kind === seat.kind && !s.chain.length), 1);
    for (const slot of slots()) {
      if (current(slot)) continue;
      const before = slot.chain.length ? data.person[slot.chain.at(-1)] : data.person[slot.of] || { kind: seat.kind, id: null };
      const person = next(data, before, taken);
      if (person) { slot.chain.push(person.id); taken.add(person.id); }
    }
    return { ...seat, have: mine, need, slots: slots(), invited: slots().filter((s) => ["invite", "comes"].includes(answers().get(`p-${current(s)}`))).length };
  });
  m.places = data.event.places;
  m.onList = have.length;
}

function told({ key, act, step }) {
  const same = S.log.filter((e) => e.step === step).length;
  if (same > 1) return `${same} fixes taken.`;
  if (key.startsWith("p-")) return `${data.person[key.slice(2)].name}: ${{ invite: "invited", no: "not this time", later: "later", comes: "comes", regrets: "sent regrets" }[act]}.`;
  const row = S.list.rows.find((r) => `r${r.n}` === key);
  const c = row.check;
  const what = { take: c.twin ? `now in row ${c.twin}` : c.now, person: c.now, job: c.other?.person.name, both: "both", keep: "kept as it was", off: "taken off the list", else: "taken off the list", later: "later" }[act];
  return `Row ${row.n}: ${what}.`;
}

// Drawing. Only rows that changed are replaced, so the focus and a selection stay where they are.

function draw() {
  const m = model();
  fit();
  const active = document.activeElement;
  const held = active !== document.body && { act: active.dataset.do, key: active.closest("tbody")?.dataset.key, value: active.dataset.value, col: active.dataset.col, wide: !active.closest(".columns") };
  document.body.className = [`at-${S.stage}`, S.large && "large", m.open && "walking", S.gaps && "gaps", m.rights && "all-rows"].filter(Boolean).join(" ");
  const top = sign(m);
  put($("sign"), top.html);
  if ($("said").textContent !== top.sentence) $("said").textContent = top.sentence;
  put($("foot"), foot(m));
  put($("paper"), S.stage === "check" || S.stage === "back" ? paper(m) : "");
  drawSheet(sheet(m));
  if (document.activeElement === document.body && held?.act) document.querySelector(`${held.key ? `tbody[data-key="${held.key}"] ` : ""}[data-do="${held.act}"]${held.value ? `[data-value="${held.value}"]` : ""}`)?.focus({ preventScroll: true });
  if (document.activeElement === document.body && held?.key) document.querySelector(`tbody[data-key="${held.key}"] [data-do="open"]`)?.focus({ preventScroll: true });
  if (document.activeElement === document.body && held?.col) document.querySelectorAll(`[data-col="${held.col}"]`)[held.wide ? 0 : 1]?.focus({ preventScroll: true });
  return m;
}

function put(element, text) {
  const wanted = String(text);
  if (element.drawn === wanted) return;
  element.innerHTML = wanted;
  element.drawn = wanted;
}

function drawSheet({ head, bodies, over = "", columns: list = "" }) {
  const root = $("sheet");
  let table = root.querySelector("table");
  const frame = `${head}|${over}|${list}`;
  if (!table || root.drawn !== frame) {
    root.innerHTML = `<table>${head}</table>${over || ""}${list}`;
    root.drawn = frame;
    table = root.querySelector("table");
  }
  const old = new Map([...table.tBodies].map((b) => [b.dataset.key, b]));
  let at = table.tHead.nextElementSibling;
  for (const { key, html } of bodies) {
    let body = old.get(key);
    old.delete(key);
    if (body?.drawn !== String(html)) {
      const fresh = Object.assign(document.createElement("table"), { innerHTML: html }).tBodies[0];
      fresh.drawn = String(html);
      if (body === at) at = body?.nextElementSibling ?? null;
      body?.remove();
      body = fresh;
    }
    if (body === at) at = body.nextElementSibling;
    else table.insertBefore(body, at);
  }
  old.forEach((b) => b.remove());
}

// The yellow band keeps its place in the window, unless its buttons would fall off the screen.

const lineAt = (height) => {
  const under = $("sign").getBoundingClientRect().bottom + (narrow.matches ? 0 : $("sheet").querySelector("thead")?.offsetHeight || 0);
  return narrow.matches ? $("sign").offsetHeight : Math.max(under, Math.min(Math.round(innerHeight / 3), innerHeight - $("foot").offsetHeight - height));
};

// More than eight columns get their room by making the sheet wider than the window.
function fit() {
  const window = document.documentElement.clientWidth;
  const room = S.stage === "read" && !narrow.matches && columns().length > 8 ? Math.max(window, 202 + 150 * columns().length) : 0;
  document.body.style.setProperty("--wide", `${window}px`);
  document.body.style.minWidth = room ? `${room}px` : "";
  $("sheet").style.setProperty("--wide", room ? `${room}px` : "");
}

function lay() {
  const open = $("sheet").querySelector("tbody.open");
  const band = $("band");
  band.hidden = !open;
  if (open) {
    band.className = `band ${open.classList.contains("quiet") ? "quiet" : open.classList.contains("plain") ? "plain" : ""}`;
    // Offsets, because a rectangle would count the movement that is still going on.
    band.style.top = `${open.offsetTop}px`;
    band.style.height = `${open.offsetHeight}px`;
  }
  road();
}

function update({ walk = false, focus = walk } = {}) {
  const bodies = () => [...$("sheet").querySelectorAll("tbody")];
  const before = new Map(bodies().map((b) => [b.dataset.key, b.getBoundingClientRect().top]));
  const height = $("band").offsetHeight;
  // Offsets again: a row that is still moving would give the wrong place.
  const place = (row) => row && $("main").offsetTop + row.offsetTop - scrollY;
  const held = place($("sheet").querySelector("tbody.open"));
  $("main").getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const m = draw();
  store.write(S);
  lay();
  const open = $("sheet").querySelector("tbody.open");
  if (walk && open) scrollTo(0, scrollY + open.getBoundingClientRect().top - lineAt(open.offsetHeight));
  // Without an open row the sign scrolls along on a phone, and it holds the next button.
  else if (walk && narrow.matches) scrollTo(0, 0);
  // New rows can arrive above the open one. It stays where the user is reading.
  else if (open && held !== null) scrollBy(0, place(open) - held);
  if (focus) (open?.querySelector("[data-main]") || $("sign").querySelector("[data-main]") || $("sign").querySelector(".b"))?.focus({ preventScroll: true });
  if (walk && !still.matches && !open?.classList.contains("quiet")) {
    const motion = { duration: 140, easing: "cubic-bezier(.2,0,0,1)" };
    for (const b of bodies()) {
      const d = (before.get(b.dataset.key) ?? NaN) - b.getBoundingClientRect().top;
      if (d && Math.abs(d) < 2 * innerHeight) b.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], motion);
    }
    if (open && height) $("band").animate([{ height: `${height}px` }, { height: $("band").style.height }], motion);
  }
  return m;
}

// The road that forks, drawn between the row and the buttons
function road() {
  const fork = document.querySelector(".fork");
  if (!fork) return;
  const box = fork.getBoundingClientRect();
  const at = (way) => { const b = fork.querySelector(`[data-way="${way}"] .b`).getBoundingClientRect(); return { x: b.left - box.left - 10, y: b.top - box.top + b.height / 2 }; };
  const [a, b] = [at("person"), at("job")];
  const svg = fork.querySelector("svg");
  const tip = narrow.matches ? 9 : 20;
  const head = ({ x, y }) => `M${x - tip} ${y - tip}L${x} ${y}L${x - tip} ${y + tip}`;
  const way = ({ x, y }) => {
    if (narrow.matches) return `M14 0V${y - 20}Q14 ${y} 34 ${y}H${x}`;
    const mid = (a.y + b.y) / 2;
    const bend = y < mid ? -1 : 1;
    const r = Math.min(34, Math.abs(y - mid) / 2);
    return `M0 ${mid}H70Q${70 + r} ${mid} ${70 + r} ${mid + bend * r}V${y - bend * r}Q${70 + r} ${y} ${70 + 2 * r} ${y}H${x}`;
  };
  svg.innerHTML = `<g class="person"><path d="${way(a)}"/><path d="${head(a)}"/></g><g class="job"><path d="${way(b)}"/><path d="${head(b)}"/></g>`;
}

// Which row is next

function waiting(m) {
  const list = m.needs.map((r) => `r${r.n}`);
  const people = m.kinds?.flatMap((k) => k.slots.map(current).filter(Boolean).map((id) => `p-${id}`)) || [];
  return { order: [...list, ...people], open: (key) => !m.answer.has(key) };
}

// `again`: the row was put off before, so the walk goes on through the others that were put off.
function after(key, again = false) {
  const m = model();
  const { order, open } = waiting(m);
  const at = order.indexOf(key);
  return [...order.slice(at + 1), ...order.slice(0, at + 1)].find(open) || (again && order.slice(at + 1).find((k) => m.later.has(k))) || null;
}

// A guest from the pasted list has a row there, and answers under the key of the person.
const personAt = (row) => [...(model().home || [])].find(([, key]) => key === row)?.[0] || row;

function decide(act, key = S.open) {
  if (!key) return;
  const reply = ["comes", "regrets"].includes(act);
  if (reply) key = personAt(key);
  const old = answers().get(key);
  if (old === act && act !== "later") return;
  const slot = S.gaps?.slots.find((s) => `p-${s.chain.at(-1)}` === key);
  S.log.push({ key, act, step: (S.log.at(-1)?.step || 0) + 1 });
  now.offer = false;
  model();
  // After a no, the next person for the same place comes first.
  const place = slot || S.gaps?.slots.find((s) => s.of && `p-${s.of}` === key);
  const stand = place && ["no", "regrets"].includes(act) && current(place);
  S.open = stand ? `p-${stand}` : after(key, old === "later");
  // An answer comes in for one row in the middle of the list, so the page stays there.
  update({ walk: !!S.open || !reply });
}

function takeBack(keep) {
  const gone = S.log.filter((e) => !keep(e));
  if (!gone.length) return;
  S.log = S.log.filter(keep);
  for (const { key } of gone) {
    const id = key.slice(2);
    const slot = S.gaps?.slots.find((s) => s.of === id || s.chain.includes(id));
    if (!slot) continue;
    // Whoever stood in for this person goes, with the decisions about them.
    const stood = slot.chain.splice(slot.chain.indexOf(id) + 1);
    S.log = S.log.filter((e) => !stood.some((s) => e.key === `p-${s}`));
  }
  S.open = model().home?.get(gone[0].key) || gone[0].key;
  now.offer = false;
  update({ walk: true });
}

// Time passing

function tick() {
  clearTimeout(now.timer);
  if (S.stage !== "check" || S.gaps?.asked) return;
  const m = model();
  if (!S.open && m.needs.some((r) => !m.answer.has(`r${r.n}`))) {
    S.open = after(null);
    update({ walk: true, focus: document.activeElement === document.body || !!document.activeElement.closest(".sign, tbody") });
  } else update();
  if (m.stopped && !S.stoppedAt) { S.stoppedAt = Date.now(); update(); }
  if (m.running) now.timer = setTimeout(tick, Math.max(30, when(m.count, m.guests.length) - (Date.now() - S.startedAt)));
}

function search() {
  now.stop?.();
  const add = (p) => {
    if (S.gaps.arrived.includes(p.id)) return;
    S.gaps.arrived.push(p.id);
    model();
    if (!S.open) S.open = after(null);
    update({ walk: !document.querySelector("tbody.open") && !!S.open });
  };
  now.stop = play(data, {
    onPerson: add,
    onProgress: (p) => { now.progress = `${p.text}.`; update(); },
    onDone: () => {
      if (!S.gaps) return;
      S.gaps.doneAt = Date.now();
      model();
      if (!S.open) S.open = after(null);
      update({ walk: !document.querySelector("tbody.open") });
    },
  });
}

// Actions

function begin(list) {
  Object.assign(S, structuredClone(BLANK), { large: S.large, list, stage: "read" });
  Object.assign(now, { said: "", sure: false, offer: false, rights: false });
  scrollTo(0, 0);
  update({ focus: true });
}

function take(text) {
  const list = read(text);
  if (!list.rows.some((r) => r.kind === "guest")) {
    now.said = "nothing";
    update();
    $("cell").value = "";
    return;
  }
  begin(list);
}

function example() {
  const fields = [["name", "Name"], ["title", "Title"], ["organisation", "Organisation"], ["city", "City"], ["email", "E-mail"], ["remark", "Remark"]];
  return read(toText([fields.map((f) => f[1]), ...data.old_list.map((r) => fields.map((f) => r[f[0]]))]));
}

function start(list = S.list) {
  check(list, data);
  Object.assign(S, { list, stage: "check", startedAt: Date.now(), open: null, log: [] });
  scrollTo(0, 0);
  update();
  tick();
}

async function open(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) { now.said = "workbook"; update(); return; }
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  take(text);
}

async function copy() {
  Object.assign(S, { stage: "back", copied: true });
  const m = model();
  const type = (kind, text) => new Blob([text], { type: kind });
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": type("text/html", toHtml(m.back)), "text/plain": type("text/plain", m.text) })]);
  } catch { S.copied = "by hand"; }
  scrollTo(0, 0);
  update({ focus: true });
  if (S.copied === "by hand") $("byhand").select();
}

const actions = {
  example: () => begin(example()),
  choose: () => $("file").click(),
  jobs: () => { S.stage = "jobs"; now.typed = 0; scrollTo(0, 0); update(); $("jobs").focus({ preventScroll: true }); caret(); },
  jobsExample: () => {
    const of = (kind) => data.people.find((p) => p.kind === kind && p.verdict === "yes");
    const [port, office, wind] = [of("port_leader"), of("public_official"), of("wind_developer")];
    $("jobs").value = `${port.role}, ${port.org}\n${office.role}, ${office.org}\n${wind.org}`;
    $("jobs").focus();
    typed();
  },
  lookUp: () => {
    const lines = $("jobs").value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) { $("jobs").focus(); return; }
    const head = ["Asked for", "Name", "Title", "Job", "Organisation", "City"];
    start({ asked: true, roles: ["other", "name", "title", "job", "organisation", "city"], rows: [{ n: 1, kind: "header", cells: head }, ...lines.map((l, i) => ({ n: i + 2, kind: "guest", cells: [l, "", "", "", "", ""] }))] });
  },
  restart: () => { Object.assign(S, structuredClone(BLANK), { large: S.large }); now.said = ""; update(); scrollTo(0, 0); $("cell").focus({ preventScroll: true }); },
  header: () => {
    const { rows } = S.list;
    const head = rows.findIndex((r) => r.kind === "header");
    if (head > -1) rows.forEach((r, i) => { r.n = i + 2; if (r.kind !== "blank") r.kind = "guest"; });
    else rows.forEach((r, i) => { r.n = i + 1; if (i === 0) r.kind = "header"; });
    update();
  },
  check: () => start(),
  rest: () => {
    const all = guests().length;
    S.startedAt = Date.now() - when(S.stopAt - 1, all);
    Object.assign(S, { stopAt: null, stoppedAt: 0 });
    tick();
  },
  open: (b) => { const key = b.dataset.key || b.dataset.value; S.open = S.open === key && b.closest("tbody") ? null : key; now.offer = false; update({ walk: !!S.open }); if (!S.open) tick(); },
  close: () => { S.open = after(S.open); update({ walk: !!S.open }); },
  offer: () => { now.offer = true; update({ focus: true }); },
  all: () => {
    const m = model();
    const step = (S.log.at(-1)?.step || 0) + 1;
    m.needs.filter((r) => r.check.state === "fixed" && !m.decided.has(`r${r.n}`)).forEach((r) => S.log.push({ key: `r${r.n}`, act: "take", step }));
    S.open = after(S.open);
    update({ walk: true });
  },
  undo: () => { const step = S.log.at(-1)?.step; takeBack((e) => e.step !== step); },
  // The answer first, then what was done to the row.
  undoRow: () => { const said = answers(); const key = said.has(personAt(S.open)) ? personAt(S.open) : S.open; takeBack((e) => e.key !== key); },
  rights: () => { now.rights = !now.rights; update(); },
  gaps: () => { S.gaps = { asked: "", arrived: [], slots: [], doneAt: 0, further: [] }; S.open = null; update(); $("event").scrollIntoView({ block: "center" }); $("event").focus({ preventScroll: true }); $("event").select(); },
  noGaps: () => { S.gaps = null; update({ focus: true }); },
  further: (b) => { S.gaps.further.push(b.dataset.value); update(); },
  copy,
  rows: () => { S.stage = "check"; update({ walk: true }); tick(); },
  print: () => print(),
  forget: () => { now.sure = true; update(); document.querySelector('[data-do="forgetNo"]').focus(); },
  forgetNo: () => { now.sure = false; update(); },
  forgetYes: () => { now.stop?.(); clearTimeout(now.timer); Object.assign(S, structuredClone(BLANK), { large: S.large }); Object.assign(now, { sure: false, said: "forgot" }); update(); store.clear(); scrollTo(0, 0); $("cell").focus({ preventScroll: true }); },
  larger: () => { S.large = !S.large; update({ walk: true, focus: false }); },
};
for (const act of ["take", "keep", "later", "off", "person", "job", "both", "else", "invite", "no", "comes", "regrets"]) actions[act] = () => decide(act);

function typed() { now.typed = $("jobs").value.split("\n").filter((l) => l.trim()).length; update(); caret(); }

function caret() {
  const area = $("jobs");
  if (!area) return;
  const at = area.value.slice(0, area.selectionStart).split("\n").length - 1;
  const row = $("sheet").querySelectorAll("tbody")[at];
  Object.assign($("band"), { hidden: false, className: "band" });
  Object.assign($("band").style, { top: `${row.offsetTop}px`, height: `${row.offsetHeight}px` });
}

document.addEventListener("click", (e) => {
  // The band stays under the pointer, so the second half of a double click would decide the next row.
  if (e.detail > 1 && e.target.closest("tbody, .foot")) return;
  const b = e.target.closest("[data-do]");
  if (b) return void actions[b.dataset.do](b);
  const row = e.target.closest("tbody[data-row]");
  if (row && !e.target.closest("a, .more") && !String(getSelection())) actions.open(row);
});
document.addEventListener("keydown", (e) => {
  if (e.repeat && e.key === "Enter" && e.target.tagName !== "TEXTAREA") return e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.id === "event" && e.key === "Enter") { e.preventDefault(); return e.target.form.requestSubmit(); }
  if (e.target.id === "cell" && e.key === "Enter") { e.preventDefault(); return take(e.target.value); }
  if (e.target.matches("textarea, select, input")) return;
  if (e.key === "Enter" && e.target.closest("button, a")) return;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const b = document.querySelector(`tbody.open [data-press="${key}"]`) || document.querySelector(`.foot [data-press="${key}"], .sign [data-press="${key}"]`) || (key === "Enter" && document.querySelector("tbody.open [data-main], .sign [data-main]"));
  if (b) { e.preventDefault(); return b.click(); }
  const step = { ArrowDown: 1, ArrowUp: -1 }[key];
  const all = [...document.querySelectorAll("tbody.open .b")];
  if (step && all.length) { e.preventDefault(); all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus({ preventScroll: true }); }
});
document.addEventListener("focusin", (e) => { const way = e.target.closest(".way"); if (way) way.closest(".fork").dataset.way = e.target.dataset.do === way.dataset.way ? way.dataset.way : ""; });
document.addEventListener("pointerover", (e) => { const b = e.target.closest(".way .plate-b"); if (b) b.closest(".fork").dataset.way = b.dataset.do; });
document.addEventListener("paste", (e) => {
  if (S.stage !== "paste") return;
  e.preventDefault();
  take(e.clipboardData.getData("text/plain"));
});
document.addEventListener("input", (e) => { if (e.target.id === "jobs") typed(); });
document.addEventListener("selectionchange", caret);
document.addEventListener("change", (e) => {
  if (e.target.id === "file" && e.target.files[0]) { open(e.target.files[0]); e.target.value = ""; }
  if (e.target.dataset.col) {
    const { roles } = S.list;
    const old = roles.indexOf(e.target.value);
    if (old > -1 && e.target.value !== "other") roles[old] = "other";
    roles[Number(e.target.dataset.col)] = e.target.value;
    update();
  }
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("event").value.trim();
  Object.assign(S.gaps, { asked: text || data.event.question, other: !!text && text !== data.event.question });
  update();
  search();
});
document.addEventListener("dragover", (e) => { if (S.stage === "paste") e.preventDefault(); });
document.addEventListener("drop", (e) => { if (S.stage === "paste" && e.dataTransfer.files[0]) { e.preventDefault(); open(e.dataTransfer.files[0]); } });
new ResizeObserver(() => { fit(); lay(); caret(); }).observe($("sheet"));
narrow.addEventListener("change", () => update());

// The states a reviewer can open from the address
function stage() {
  if (!shown && !(options.has("done") && !S.list)) return;
  S.list = example();
  check(S.list, data);
  Object.assign(S, { stage: "check", startedAt: Date.now() - SECONDS * 1000 });
  if (shown === "empty") {
    const right = S.list.rows.filter((r) => r.kind === "header" || r.check?.state === "right");
    S.list = { ...S.list, rows: right.map((r, i) => ({ ...r, n: i + 1 })) };
    check(S.list, data);
  }
  if (shown === "missing") { S.log = guests().filter((r) => needsYou(r) && r.n < 20).map((r, i) => ({ key: `r${r.n}`, act: { left: "off", died: "off" }[r.check.state] || "take", step: i + 1 })); }
  if (shown === "error") Object.assign(S, { stopAt: 12, stoppedAt: Date.now() });
  if (shown === "refused") {
    S.log = guests().filter(needsYou).map((r, i) => ({ key: `r${r.n}`, act: ["left", "died"].includes(r.check.state) ? "off" : r.check.state === "not found" ? "keep" : "take", step: i + 1 }));
    S.gaps = { asked: data.event.question, arrived: data.people.map((p) => p.id), slots: [], doneAt: Date.now(), further: [] };
    model();
    const [one] = S.gaps.slots;
    S.log.push({ key: `p-${one.chain[0]}`, act: "invite", step: 90 }, { key: `p-${one.chain[0]}`, act: "regrets", step: 91 });
  }
  S.open = after(null);
}

fit();
if (S.list && S.stage !== "read") check(S.list, data);
stage();
update({ walk: !!S.open, focus: S.stage === "check" });
if (S.stage === "paste") $("cell").focus({ preventScroll: true });
if (S.gaps?.asked && !S.gaps.doneAt) search();
tick();
document.fonts.ready.then(() => update({ walk: !!S.open, focus: false }));
