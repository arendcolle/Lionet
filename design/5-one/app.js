import { load, memory, play } from "../shared/lionet.js";
import { html as letterHtml, letter, own, plain } from "./letters.js";
import { mark, smallSheet, strike } from "./pencil.js";
import { fillPaper } from "./paper.js";
import { notes, past, twin, warnings } from "./record.js";
import { LARGE, REASONS, ROUND, TODAY, answersDue, because, empty, free, invited, lettersDay, now, open, pick, places, proposeStage, queue, replay, seatsFor, unseen } from "./state.js";
import { Number_, addDays, capital, date, daysBetween, kindCount, longWeekday, nobodyYet, number, plural, polite, safe, sum, weekday, workday } from "./words.js";

const $ = (selector, root = document) => root.querySelector(selector);
const options = new URLSearchParams(location.search);
const show = options.get("show");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const wall = $("#wall");
const acts = $("#acts");
const sheet = $("#sheet");

const data = await load();
const event = data.event;
const noun = event.title.split(" ")[0].toLowerCase();
const head = event.host_title.split(" ")[0].toLowerCase();
const example = event.question.replace(/^Who should we invite to (.)([^?]*)\?/, (_, a, rest) => `${a.toUpperCase()}${rest}.`);

// A state opened from the address leaves the user's own evening alone.
const store = show ? { read: () => ({}), write() {}, clear() {} } : memory(`5-one${options.has("data") ? `-${options.get("data")}` : ""}`);
const fresh = () => ({ step: 0, brief: { occasion: "", places: event.places, date: event.date, time: event.time }, log: [], found: [], finishedAt: null, error: null, wall: null, filled: {}, looked: [] });
let mem = { ...fresh(), ...store.read() };
let progress = "";
let returned = mem.step === 4;
let stopSearch = () => {};
let looking = null;
let stagePick = null;
let absent = null;
let out = new Set();
let hungAt = 0;
let moving = false;
let drawn = null;

const byFound = [...data.people].sort((a, b) => a.found_at - b.found_at);
const frame = Object.fromEntries(byFound.map((p, i) => [p.id, i + 1]));
const save = () => store.write(mem);
const state = () => replay(data, mem.brief, mem.log);
const context = () => ({ found: new Set(mem.found), finished: !!mem.finishedAt, error: mem.error, hanging: mem.wall });
const task = (s) => (mem.step < 4 ? { is: "question", step: mem.step } : now(data, mem.brief, s, context()));
const clockNow = () => new Date().toTimeString().slice(0, 5);
const all = (n) => `${number(n)} ${n === 1 ? "person" : "people"}`;

// ---- The search

function search() {
  stopSearch();
  const at = Math.max(0, ...mem.found.map((id) => data.person[id].found_at));
  const shift = (list, key) => list.filter((x) => x[key] > at).map((x) => ({ ...x, [key]: x[key] - at }));
  const rest = { people: shift(data.people.filter((p) => !mem.found.includes(p.id)), "found_at"), progress: shift(data.progress, "at") };
  progress = data.progress.findLast((p) => p.at <= at)?.text ?? data.progress[0].text;
  stopSearch = play(rest, {
    onPerson(p) { mem.found.push(p.id); save(); arrived(); },
    onProgress(p) { progress = p.text; footer(state()); },
    onDone() { mem.finishedAt = clockNow(); save(); arrived(); },
  });
}

// New people never move what hangs on the wall. They only end a wait.
function arrived() {
  const s = state();
  const waits = ["wait", "nothing", "empty", "full"].includes(wall.dataset.task);
  if (!location.hash && waits && !moving) draw();
  else footer(s), header(s), fillOthers(s);
  if (sheet.open) fillSheet(s);
}

function finishSearch() {
  stopSearch();
  mem.found = byFound.map((p) => p.id);
  mem.finishedAt ??= clockNow();
}

// ---- What the user does

function clearMarks() {
  stagePick = absent = null;
  out = new Set();
}

function act(action, { leave } = {}) {
  if (moving || performance.now() - hungAt < 280) return;
  mem.log.push(action);
  clearMarks();
  mem.wall = null;
  returned = false;
  save();
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  draw({ leave });
}

function undo() {
  if (!mem.log.length || moving) return;
  if (mem.log.pop().t === "why") mem.log.pop();
  mem.wall = null;
  save();
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  if (sheet.open) sheet.close();
  draw();
}

function done(s) {
  const a = mem.log.at(-1);
  if (!a || mem.step < 4) return "";
  const name = a.id && data.person[a.id].name;
  const many = (ids) => (ids.length === 1 ? polite(data.person[ids[0]]) : `${number(ids.length)} guests`);
  const seat = a.kind && data.seats.find((x) => x.kind === a.kind);
  return {
    invite: () => `${name}: invited.`,
    no: () => `${name}: not this time.`,
    why: () => `${name}: not this time${a.why === "none" ? "" : `, ${REASONS[a.why].toLowerCase()}`}.`,
    later: () => `${name}: later.`,
    course: () => (a.yes ? "I changed the order." : "The order stays as it was."),
    leave: () => `${seat.label}: ${plural(a.n, "place stays", "places stay")} empty.`,
    stop: () => `${capital(plural(empty(s), "place stays", "places stay"))} empty.`,
    shown: () => `The list is with the ${head}.`,
    write: () => `The ${head} approves the list.`,
    cross: () => `The ${head} crossed out ${many(a.out)}.`,
    said: () => `${name}: crossed out by the ${head}.`,
    rest: () => `Put off until ${weekday(a.until)}.`,
    round: () => "",
    stage: () => `${capital(number(a.ids.length))} on stage.`,
    sent: () => `The ${a.reminder ? "reminder" : "letter"} to ${many(a.ids)} is sent.`,
    skip: () => `No reminder to ${many(a.ids)}.`,
    comes: () => `${name}: comes.`,
    regrets: () => `${name}: sent regrets.`,
    nothing: () => (a.ids.length === 1 ? `${data.person[a.ids[0]].name}: no answer yet.` : "Nobody else has answered yet."),
    travel: () => `Prototype: it is now ${weekday(s.today)}.`,
    came: () => "The evening is closed.",
  }[a.t]();
}

// ---- The person on the wall

const sure = (word) => `<span class="sure" data-sure="${word}">${capital(word)}</span>`;
const source = (src) => (src ? `<a href="${safe(src.url)}" target="_blank" rel="noopener">${safe(src.name)}</a>, ${date(src.date)} ${src.date.slice(0, 4)}` : "");

function quote(fact) {
  if (!fact.source) return `<div class="source none"><p>I could not find a page that says this.</p><p class="small">Ask before you write it in a letter.</p></div>`;
  return `<blockquote class="source"><p>${safe(fact.quote)}</p><footer>${source(fact.source)}</footer></blockquote>`;
}

const colleague = (p) => notes(data, p).map((n) => said(n.note, n.who ? `${n.who}, who has known this guest since ${n.since}` : "In your office's guest list")).join("");

// What people wrote: red pencil over a line drawn by hand.
const said = (words, who) => `<figure class="colleague"><p>${safe(words)}</p>${mark("line", words)}<figcaption>${safe(who)}</figcaption></figure>`;

const work = (p) => (p.org === "Independent" ? "Works independently" : p.org);

// The warnings come before everything else, so that nobody decides without them.
function person(p, s, { struck } = {}) {
  const [job] = p.facts;
  const mind = warnings(data, s, p);
  return `<h1 tabindex="-1"><span class="name${struck ? " struck" : ""}">${breakable(p.name)}</span></h1>
    ${mind.length ? `<p class="mind">${mind.map((w) => `${safe(w)}.`).join("<br>")}</p>` : ""}${colleague(p)}
    <p class="job">${safe(p.role)}<br>${safe(work(p))}, ${safe(p.city)} ${sure(job.state)}</p>
    <p class="why">${safe(p.reason)}${p.link ? ` ${safe(p.link)}` : ""}${p.flags.includes("speaks Dutch") ? " Speaks Dutch." : ""}</p>
    ${quote(job)}`;
}

// Everyone else for the same place, to compare without a press.
function others(p, s) {
  const ids = queue(data, s, context(), p.kind, p.id);
  if (!ids.length) return `<h2>Nobody else is ready for this place${mem.finishedAt ? "" : " yet"}.</h2>`;
  return `<h2>Also ready for this place</h2><ul>${ids.map((id) => data.person[id]).map((x) => `<li><div><a href="#p=${x.id}">${safe(x.name)}</a><span>${safe(work(x))}</span></div><div>${about(x, s)}</div></li>`).join("")}</ul>`;
}
const about = (p, s) => `<span class="reason">${safe(p.reason)}</span>${warnings(data, s, p).map((w) => `<b>${safe(w)}.</b>`).join("")}${notes(data, p).map((n) => `<i>${safe(n.note)}</i>`).join("")}`;

function fillOthers(s) {
  const p = data.person[wall.dataset.person];
  if (p && !moving) $(".others", wall).innerHTML = others(p, s);
}

// A name may break after a hyphen, and nowhere else inside a word.
const breakable = (name) => safe(name).replaceAll("-", "-<wbr>");

function more(p) {
  const facts = p.facts.slice(1).map((f) => `<div class="fact"><p>${safe(f.says)} ${sure(f.state)}</p>${quote(f)}</div>`).join("");
  const history = p.history.length ? `<p>${p.history.map((h) => `${safe(past(h))}.`).join("<br>")}</p>` : "<p>Has not been at one of your events.</p>";
  return `<div class="more" hidden>${facts}<h2>At your events</h2>${history}</div>`;
}

// ---- One view per task

const views = {
  question({ step }) {
    const b = mem.brief;
    const go = (n) => () => { mem.step = n; save(); draw(); };
    if (step === 0) {
      return {
        body: `<h1><label for="occasion">What is the occasion?</label></h1>
          <p class="why">I find the people to invite, I check them, and I bring you one thing at a time.</p>
          <div class="written"><textarea id="occasion" rows="2">${safe(b.occasion)}</textarea>${mark("line", "occasion")}</div>
          <p class="example">For example<button type="button" data-do="example">${safe(example)}</button></p>`,
        acts: [{ label: "Next", main: true, run: () => (b.occasion.trim() ? go(1)() : $("#occasion").focus()) }],
        ready() {
          const field = $("#occasion");
          field.oninput = () => { b.occasion = field.value; save(); };
          $("[data-do=example]").onclick = () => { field.value = b.occasion = example; save(); field.focus(); };
        },
      };
    }
    if (step === 1) {
      return {
        body: `<h1><label for="places">How many places do you fill by name?</label></h1>
          <div class="stepper"><button type="button" data-by="-1" aria-label="One fewer">&minus;</button><span class="written"><input id="places" type="number" inputmode="numeric" min="1" max="60" value="${b.places}">${mark("line", "places")}</span><button type="button" data-by="1" aria-label="One more">+</button></div>
          <p class="why">Leave out yourself and your colleagues.</p>`,
        acts: [{ label: "Next", main: true, run: go(2) }, { label: "Back", quiet: true, run: go(0) }],
        ready() {
          const field = $("#places");
          const set = (n) => { b.places = Math.min(60, Math.max(1, Math.round(n) || 1)); save(); };
          field.onchange = () => { set(field.valueAsNumber); field.value = b.places; };
          document.querySelectorAll("[data-by]").forEach((x) => (x.onclick = () => { set(b.places + Number(x.dataset.by)); field.value = b.places; }));
        },
      };
    }
    if (step === 2) {
      const says = () => {
        const weeks = Math.round(daysBetween(TODAY, b.date) / 7);
        if (daysBetween(TODAY, b.date) < 1) return "That day has passed.";
        const post = lettersDay(b);
        return `${longWeekday(b.date)}, ${weeks < 1 ? "within a week" : `in ${plural(weeks, "week", "weeks")}`}. ${post > TODAY ? `The letters should go out by ${weekday(post)}.` : "The letters should go out this week."}`;
      };
      return {
        body: `<h1>When is it?</h1>
          <div class="when"><label class="written">Day<input id="date" type="date" min="${addDays(TODAY, 1)}" value="${b.date}">${mark("line", "day")}</label><label class="written">Time<input id="time" type="time" value="${b.time}">${mark("line", "time")}</label></div>
          <p class="why" id="says" aria-live="polite">${says()}</p>`,
        acts: [{ label: "Next", main: true, run: () => (b.date > TODAY ? go(3)() : $("#date").focus()) }, { label: "Back", quiet: true, run: go(1) }],
        ready() {
          const read = () => {
            if ($("#date").value) b.date = $("#date").value;
            if ($("#time").value) b.time = $("#time").value;
            save();
            $("#says").textContent = says();
          };
          $("#date").oninput = $("#time").oninput = read;
        },
      };
    }
    const lines = event.understood.map((u) => [u.label, u.label === "Place and date" ? `${event.city}, ${longWeekday(b.date)}, ${b.time}` : u.value]);
    lines.push([`${capital(number(b.places))} places`, sum(seatsFor(data, b.places).map((seat) => kindCount(seat, seat.count)))]);
    const other = b.occasion.trim() && b.occasion.trim() !== example;
    return {
      body: `<h1 tabindex="-1">Is this right?</h1>
        <dl class="lines">${lines.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join("")}</dl>
        ${other ? `<p class="small">Prototype: I can only search for the ${noun} on ports, so that is what you see here.</p>` : ""}`,
      aside: said(b.occasion.trim(), "Your words"),
      acts: [
        { label: "Yes, look for people", main: true, run: () => { mem.step = 4; save(); if (!mem.finishedAt) search(); draw(); } },
        { label: "Change it", run: go(0) },
      ],
    };
  },

  wait(t, s) {
    if (!invited(s).length && !mem.log.length) return { body: `<h1 tabindex="-1">I am reading.</h1><p class="why">The first name comes within a minute. You can close this.</p>` };
    return { body: `<h1 tabindex="-1">I am still looking.</h1><p class="why">There is nobody to decide on right now. The next name comes here by itself. You can close this.</p>` };
  },

  person(t, s) {
    const p = data.person[t.id];
    mem.wall = t.of ? null : p.id;
    save();
    const seat = s.seats.find((x) => x.kind === p.kind);
    const taken = invited(s, p.kind).length;
    const where = seat.count === 1 ? `${seat.label}, one place` : `${seat.label}, place ${taken + 1} of ${seat.count}`;
    const slot = t.of ? `For the place of <span class="gone">${safe(data.person[t.of].name)}</span>` : t.again ? `You put this person off earlier. ${where}` : t.same ? `For the same place. ${where}` : where;
    const days = daysBetween(s.today, mem.brief.date);
    const ready = t.of && s.writing ? `<p class="small">Checked on ${date(TODAY)} with the others, and kept ready. The ${head} has not seen this name. ${days < 14 ? `The ${noun} is in ${plural(days, "day", "days")}, so telephone before you write.` : `The ${noun} is in ${plural(Math.floor(days / 7), "week", "weeks")}.`}</p>` : "";
    return {
      slot, more: p, others: true,
      body: person(p, s) + ready,
      acts: [
        { label: t.of && s.writing ? "Invite, and write the letter" : "Invite", key: "I", main: true, run: () => act({ t: "invite", id: p.id, ...(t.of && s.writing && { write: true }) }) },
        { label: "Not this time", key: "N", run: () => act({ t: "no", id: p.id }) },
        { label: "Later", key: "L", run: () => act({ t: "later", id: p.id }) },
      ],
    };
  },

  why(t) {
    const p = data.person[t.id];
    return {
      slot: "Not this time",
      body: `<h1 tabindex="-1"><span class="name">${breakable(p.name)}</span></h1><p class="why">Why not? One tap is enough. The next colleague will ask.</p>`,
      acts: Object.entries(REASONS).map(([why, label], i) => ({ label, key: String(i + 1), run: () => act({ t: "why", id: p.id, why }) })),
      many: true,
    };
  },

  course(t, s) {
    const waiting = data.people.filter((p) => mem.found.includes(p.id) && !s.people[p.id] && p.verdict !== "no");
    const orgs = new Set(invited(s).map((id) => data.person[id].org));
    const [head, plan, n] = {
      far: ["Three passed over because they live too far away.", `From here on I put people near ${event.city} first.`, waiting.filter((p) => p.local).length],
      faces: ["Three passed over because they are always the same faces.", "From here on I put people first who have not been at your events.", waiting.filter((p) => !p.history.length).length],
      close: ["Three passed over because they are too close to someone you have.", "From here on I put people first from organisations that are not on the list yet.", waiting.filter((p) => !orgs.has(p.org)).length],
    }[t.why];
    return {
      slot: "Something I noticed",
      body: `<h1 tabindex="-1" class="said">${head}</h1><p class="why">${plan} ${n ? `That is ${n} of the ${waiting.length} you have not seen.` : "Nobody I have now fits that, so I would have to look further."}</p>`,
      acts: [
        { label: "Do that", main: true, run: () => act({ t: "course", why: t.why, yes: true }) },
        { label: "Leave it as it was", run: () => act({ t: "course", why: t.why, yes: false }) },
      ],
    };
  },

  round(t, s) {
    const more = Math.min(ROUND, t.what === "answers" ? t.n : waitingFor(s));
    const next = more === ROUND ? "Eight more" : `${capital(number(more))} more`;
    const until = workday(addDays(s.today, 1));
    return {
      body: `<h1 tabindex="-1" class="said">${capital(number(ROUND))} ${t.what === "answers" ? "asked" : "seen"}. ${next}, or later?</h1>
        <p class="why">${t.what === "answers" ? `${capital(all(t.n))} did not answer yet.` : `${invited(s).length} of ${places(s)} places have a guest.`}</p>`,
      acts: [
        { label: next, main: true, run: () => act({ t: "round" }) },
        { label: "Later", key: "L", run: () => act({ t: "rest", until }) },
      ],
    };
  },

  nobody(t, s) {
    const seat = s.seats.find((x) => x.kind === t.kind);
    const again = mem.looked.includes(t.kind);
    const these = t.n === 1 ? "this place" : `these ${number(t.n)} places`;
    const passed = Object.keys(s.people).filter((id) => s.kindOf(id) === t.kind && s.people[id].mark === "no").length;
    const slot = t.of ? `For the place of <span class="gone">${safe(data.person[t.of].name)}</span>` : `${seat.label}, ${plural(t.n, "place", "places")} open`;
    const leave = { label: t.n === 1 ? "Leave it empty" : "Leave them empty", run: () => act({ t: "leave", kind: t.kind, n: t.n }) };
    if (looking) return { slot, body: `<h1 tabindex="-1">I am looking further.</h1><p class="why">This takes a few minutes. You can close this.</p>` };
    return {
      slot,
      body: `<h1 tabindex="-1" class="said">${again ? "I looked again, and" : "I have"} ${again ? "there is still nobody" : "nobody else"} I would put before you for ${these}.</h1>
        ${passed ? `<p class="why">You passed over ${all(passed)} of this kind. ${passed === 1 ? "That name is" : "Those names are"} under Everyone, if you want to look again.</p>` : ""}`,
      acts: again ? [{ ...leave, main: true }] : [{ label: "Look further", main: true, run: () => lookFurther(t.kind) }, leave],
    };
  },

  empty() {
    const again = mem.looked.includes("all");
    if (looking) return { body: `<h1 tabindex="-1">I am looking further.</h1><p class="why">This takes a few minutes. You can close this.</p>` };
    return {
      body: `<h1 tabindex="-1" class="said">${again ? "I looked again, and there is still nobody" : "I found nobody"} I would put before you.</h1><p class="why">The occasion may be too narrow. Tell it to me in other words${again ? "." : ", or let me look further."}</p>`,
      acts: [{ label: "Say it in other words", main: true, run: () => restart(mem.brief) }, ...(again ? [] : [{ label: "Look further", run: () => lookFurther("all") }])],
    };
  },

  // The head sees the list before a letter goes out.
  full(t, s) {
    const [n, blank] = [invited(s).length, empty(s)];
    const day = lettersDay(mem.brief);
    const ids = unseen(s);
    const first = ids.length === n;
    return {
      body: `<h1 tabindex="-1" class="said">${blank ? `${capital(all(n))}, ${plural(blank, "place", "places")} empty.` : `${capital(plural(places(s), "place", "places"))}, ${all(n)}.`} ${first ? `Now the ${head}.` : `The ${head} has not seen ${number(ids.length)} of them.`}</h1>
        <p class="why">${first ? `Show the ${head} the list before you write. ` : ""}${day > s.today ? `The letters should go out by ${weekday(day)}, eight weeks before the ${noun}.` : "The letters should go out now."}</p>
        ${places(s) > LARGE ? "" : `<ul class="names">${ids.map((id) => `<li>${safe(data.person[id].name)}</li>`).join("")}</ul>`}`,
      acts: [
        { label: `Print the list for the ${head}`, main: true, run: () => { print("list"); act({ t: "shown" }); } },
        { label: `The ${head} has answered`, run: () => act({ t: "shown" }) },
        { label: "Not today", run: () => act({ t: "rest", until: workday(addDays(s.today, 1)) }) },
      ],
    };
  },

  head(t, s) {
    const ids = unseen(s);
    const before = invited(s).length - ids.length;
    const gone = ids.filter((id) => out.has(id));
    const kept = ids.length - gone.length;
    const label = !gone.length ? ({ 1: "Approved", 2: "Both approved" }[ids.length] ?? `All ${number(ids.length)} approved`) : `${kept ? `${capital(number(kept))} approved, ` : ""}${kept ? number(gone.length) : capital(number(gone.length))} crossed out`;
    return {
      list: true, slot: `The list is with the ${head}`,
      body: `<h1 tabindex="-1" class="said">What did the ${head} say?</h1><p class="why">${before ? `The other ${number(before)} ${before === 1 ? "is" : "are"} approved. ` : ""}Tap a name to cross it out.</p>${rows(ids, (id) => !out.has(id), "Approved", "Crossed out", s)}`,
      acts: [
        { label, main: true, run: () => act(gone.length ? { t: "cross", out: gone } : { t: "write" }) },
        { label: "No answer yet", run: () => act({ t: "rest", until: workday(addDays(s.today, 1)) }) },
      ],
      ready: () => onRows((id) => (out.has(id) ? out.delete(id) : out.add(id))),
    };
  },

  crossed({ id }) {
    const p = data.person[id];
    const keep = (text) => act({ t: "said", id, text }, { leave: true });
    return {
      slot: `Crossed out by the ${head}`,
      body: `<h1 tabindex="-1"><span class="name">${breakable(p.name)}</span></h1>
        <p class="why"><label for="said">What was the reason? Write it as the ${head} said it.</label></p>
        <div class="written"><textarea id="said" rows="2"></textarea>${mark("line", "said")}</div>`,
      acts: [
        { label: "Keep the reason", main: true, run: () => ($("#said").value.trim() ? keep($("#said").value.trim()) : $("#said").focus()) },
        { label: "No reason given", run: () => keep("") },
      ],
    };
  },

  stage(t, s) {
    stagePick ??= new Set(proposeStage(data, s));
    const n = event.on_stage;
    const off = stagePick.size - n;
    return {
      list: true,
      body: `<h1 tabindex="-1" class="said">Who are the ${number(n)} on stage?</h1>
        <p class="why">I marked one from each of the first ${number(n)} kinds. Tap to change it. Each of them gets a letter of their own.</p>
        ${rows(invited(s), (id) => stagePick.has(id), "On stage", "Front rows", s)}`,
      acts: [{ label: off ? (off > 0 ? `${capital(number(off))} too many` : `Mark ${number(-off)} more`) : `These ${number(n)}`, main: true, off: !!off, run: () => act({ t: "stage", ids: [...stagePick] }) }],
      ready: () => onRows((id) => (stagePick.has(id) ? stagePick.delete(id) : stagePick.add(id))),
    };
  },

  letter(t, s) {
    const people = t.to.map((id) => data.person[id]);
    const [p] = people;
    const l = letter({ data, brief: mem.brief, today: s.today, type: t.type, to: people, sentOn: s.people[p.id].sent });
    const reminder = t.type === "reminder";
    const already = mem.log.filter((a) => a.t === "sent" && !a.reminder).length;
    const slot = t.instead ? `For the place of <span class="gone">${safe(data.person[t.instead].name)}</span>`
      : reminder ? `No answer since ${weekday(s.people[p.id].sent)}`
      : t.waiting + already > 1 ? `Letter ${already + 1} of ${already + t.waiting}${t.early ? ", ahead of the rest because your office noted to ask early" : ""}` : "The letter";
    const head = people.length > 1 ? `${reminder ? "One reminder" : "One letter"} for ${number(people.length)} guests` : `${reminder ? "A reminder" : t.type === "stage" ? "To the stage: the letter" : "The letter"} to ${safe(polite(p))}`;
    const to = people.map(address).filter((a) => a.use).map((a) => a.mail).join(",");
    const mail = () => `mailto:${people.length > 1 ? "" : to}?${people.length > 1 && to ? `bcc=${to}&` : ""}subject=${encodeURIComponent(l.subject)}&body=${encodeURIComponent(plain(l, mem.filled))}`;
    const sent = () => act({ t: "sent", ids: t.to, reminder });
    return {
      slot, letter: true,
      body: `<h1 tabindex="-1" class="to">${head}</h1><article class="paper" aria-label="The letter">${letterHtml(l, mem.filled)}</article>${beside(t, s, people, already)}`,
      acts: [
        { label: "Open in my mail", main: true, href: mail, run: settle },
        { label: "Copy", run: async (button) => { await copy(plain(l, mem.filled)); button.textContent = "Copied"; settle(); } },
        { label: "It is sent", id: "sent", run: sent },
        ...(reminder ? [{ label: "No reminder", quiet: true, run: () => act({ t: "skip", ids: t.to }) }] : []),
      ],
      ready() {
        document.querySelectorAll("[data-fill]").forEach((field) => {
          field.oninput = () => { mem.filled[field.dataset.fill] = field.value; field.size = Math.max(field.value.length, field.placeholder.length); save(); };
        });
      },
    };
  },

  answer(t, s) {
    const p = data.person[t.id];
    const last = p.history.toSorted((a, b) => (a.date < b.date ? 1 : -1))[0];
    const spare = pick(data, s, context(), p.kind, p.id);
    return {
      slot: `Your letter went out on ${weekday(s.people[p.id].sent)}`,
      body: `<h1 tabindex="-1" class="asks">Did <span class="name">${breakable(p.name)}</span> answer?</h1>
        <p class="job">${safe(p.role)}<br>${safe(p.org === "Independent" ? "Works independently" : p.org)}, ${safe(p.city)}</p>
        ${last && ["declined", "no answer"].includes(last.outcome) ? `<p class="why">${safe(past(last))}.</p>` : ""}
        <p class="small">${spare?.id ? "If the answer is no, the next person is ready." : "If the answer is no, I have nobody else ready for this place."}</p>`,
      acts: [
        { label: "Comes", main: true, run: () => act({ t: "comes", id: p.id }) },
        { label: "Sent regrets", run: () => act({ t: "regrets", id: p.id }, { leave: true }) },
        { label: "Nothing yet", run: () => act({ t: "nothing", ids: [p.id] }) },
        ...(t.waiting > 1 ? [{ label: "Nobody else has answered yet", quiet: true, run: () => act({ t: "nothing", ids: answersDue(data, s) }) }] : []),
      ],
    };
  },

  nothing(t, s) {
    const n = invited(s).length;
    const out = invited(s).filter((id) => s.people[id].sent && !s.people[id].answer).length;
    const later = Object.values(s.people).filter((p) => p.mark === "later").length;
    const last = t.until > mem.brief.date;
    const then = last ? `${capital(all(n))} ${n === 1 ? "comes" : "come"}. The day after the ${noun} I ask who was there.`
      : !s.writing && free(s) < 1 ? (s.shown ? `I ask then what the ${head} said.` : `I bring you the list for the ${head} then.`)
      : out ? `${capital(plural(out, "letter waits", "letters wait"))} for an answer. If one comes sooner, tap the name under Everyone.`
      : later ? `You put off ${all(later)}. I bring ${later === 1 ? "that name" : "them"} back then.` : "";
    return { bare: true, body: `<h1 tabindex="-1" class="said">Nothing needs you until ${weekday(t.until)}.</h1>${then ? `<p class="small">${then}</p>` : ""}` };
  },

  after(t, s) {
    const ids = invited(s).filter((id) => s.people[id].sent);
    if (!ids.length) return { slot: `The day after the ${noun}`, body: `<h1 tabindex="-1" class="said">No letter went out.</h1><p class="why">So there is nobody to mark.</p>`, acts: [{ label: "The next occasion", main: true, run: () => restart() }] };
    const silent = ids.filter((id) => s.people[id].answer !== "comes");
    absent ??= new Set(silent);
    const n = ids.length - absent.size;
    return {
      list: true, slot: `The day after the ${noun}`,
      body: `<h1 tabindex="-1" class="said">${silent.length ? "Who came?" : "Everyone came. Tap who did not."}</h1>${silent.length ? `<p class="why">${silent.length < ids.length ? `I marked the ${number(ids.length - silent.length)} who said yes. ` : ""}${Number_(silent.length)} never answered. Tap a name to change it.</p>` : ""}${rows(ids, (id) => !absent.has(id), "Came", "Did not come", s, (id) => (s.people[id].answer === "comes" ? "" : "Never answered"))}`,
      acts: [{ label: n === 0 ? "Nobody came" : absent.size ? `${Number_(n)} came` : "Everyone came", main: true, run: () => act({ t: "came", ids, absent: [...absent] }) }],
      ready: () => onRows((id) => (absent.has(id) ? absent.delete(id) : absent.add(id))),
    };
  },

  closed(t, s) {
    const went = Object.values(s.people).filter((p) => p.came).length;
    const not = Object.values(s.people).filter((p) => p.came === false).length;
    return {
      body: `<h1 tabindex="-1" class="said">${went ? Number_(went) : "Nobody"} came.${not && went ? ` ${capital(number(not))} did not.` : ""}</h1><p class="why">I keep that with the list, for the next time someone here asks. Nothing else needs you.</p>`,
      acts: [{ label: "Print the guest list", main: true, run: () => print("list") }, { label: "The next occasion", run: () => restart() }],
    };
  },

  error() {
    const n = mem.found.length;
    return {
      body: `<h1 tabindex="-1" class="said">The search stopped at ${mem.error}.</h1><p class="why">The ${all(n)} you have ${n === 1 ? "is" : "are"} safe.</p>`,
      acts: [{ label: "Go on from here", main: true, run: () => { mem.error = null; save(); search(); draw(); } }],
    };
  },

  // A person opened from the contact sheet.
  visit({ id }, s) {
    const p = data.person[id];
    const m = s.people[id] ?? {};
    const back = { label: "Back", quiet: true, run: () => { location.hash = ""; } };
    const no = { label: "Not this time", key: "N", run: () => act({ t: "no", id }) };
    const later = { label: "Later", key: "L", run: () => act({ t: "later", id }) };
    const over = free(s) < 1 && places(s) - empty(s) <= invited(s).length;
    const invite = { label: over ? `Invite, as number ${invited(s).length + 1}` : "Invite", key: "I", main: true, run: () => act({ t: "invite", id, ...(s.writing && { write: true }) }) };
    const read = { label: "Read the letter", run: () => { location.hash = `letter=${id}`; } };
    let [slot, buttons] = [`${s.seats.find((x) => x.kind === p.kind)?.label ?? ""}, not decided yet`, [invite, no, later]];
    if (p.verdict === "no") [slot, buttons] = ["Looked at, not proposed", []];
    else if (s.closed) [slot, buttons] = [m.came ? "Came" : m.came === false ? "Did not come" : word(p, s), []];
    else if (m.mark === "no") [slot, buttons] = [`${word(p, s)}${m.by ? ` by the ${head}` : ""}${because(m) ? `: ${m.by ? safe(because(m)) : because(m).toLowerCase()}` : ""}`, [{ ...invite, label: over ? invite.label : "Invite after all" }, later]];
    else if (m.mark === "later") [slot, buttons] = ["You put this person off", [invite, no]];
    else if (m.mark === "regrets") [slot, buttons] = [`Sent regrets on ${date(m.answered)}`, [{ label: "Comes after all", run: () => act({ t: "comes", id }) }]];
    else if (m.answer === "comes") [slot, buttons] = [`Comes. Answered by ${date(m.answered)}`, [read, { label: "Sent regrets after all", run: () => act({ t: "regrets", id }, { leave: true }) }]];
    else if (m.sent) [slot, buttons] = [`Letter sent on ${date(m.sent)}, no answer yet`, [{ label: "Comes", main: true, run: () => act({ t: "comes", id }) }, { label: "Sent regrets", run: () => act({ t: "regrets", id }, { leave: true }) }, read]];
    else if (m.mark === "invited") [slot, buttons] = [`Invited on ${date(m.on)}, no letter yet`, [no, later, read]];
    return { slot, more: p, others: p.verdict !== "no" && (!m.mark || m.mark === "later"), body: person(p, s, { struck: m.mark === "regrets" }), acts: [...buttons, back] };
  },

  read({ id }, s) {
    const p = data.person[id];
    const large = places(s) > LARGE;
    const type = s.stage?.includes(id) ? "stage" : large ? "group" : "invite";
    const l = letter({ data, brief: mem.brief, today: s.people[id]?.sent ?? s.today, type, to: [p] });
    return {
      slot: s.people[id]?.sent ? `Sent on ${date(s.people[id].sent)}` : "Not sent yet", letter: true,
      body: `<h1 tabindex="-1" class="to">The letter to ${safe(polite(p))}</h1><article class="paper">${letterHtml(l, mem.filled)}</article>${beside({ type, to: [id] }, s, [p], 1)}`,
      acts: [{ label: "Copy", run: async (button) => { await copy(plain(l, mem.filled)); button.textContent = "Copied"; } }, { label: "Back", quiet: true, run: () => { location.hash = ""; } }],
    };
  },
};

const waitingFor = (s) => s.seats.filter((seat) => open(s, seat) > 0).reduce((n, seat) => n + data.people.filter((p) => p.kind === seat.kind && p.verdict !== "no" && mem.found.includes(p.id) && !s.people[p.id]?.mark).length, 0);

function rows(ids, on, yes, no, s, note = () => "") {
  const kinds = s.seats.filter((seat) => ids.some((id) => s.kindOf(id) === seat.kind));
  return `<div class="groups">${kinds.map((seat) => `<section><h2>${safe(seat.label)}</h2><ul class="rows">${ids.filter((id) => s.kindOf(id) === seat.kind).map((id) => {
    const p = data.person[id];
    return `<li><button type="button" data-row="${id}" aria-pressed="${on(id)}"><span class="who">${on(id) || no !== "Crossed out" ? safe(p.name) : `<span class="gone">${safe(p.name)}</span>`}<small>${note(id) || safe(p.role)}</small></span><span class="word">${on(id) ? yes : no}</span></button></li>`;
  }).join("")}</ul></section>`).join("")}</div>`;
}

function onRows(toggle) {
  document.querySelectorAll("[data-row]").forEach((row) => (row.onclick = () => {
    toggle(row.dataset.row);
    const top = wall.scrollTop;
    draw({ quiet: true });
    wall.scrollTop = top;
    $(`[data-row="${row.dataset.row}"]`).focus({ preventScroll: true });
  }));
}

// ---- Beside the letter

// An address from the office's own list, unless the check says that it belongs to an earlier job.
function address(p) {
  const row = data.old_list.find((r) => r.name === p.name || data.old_list_check.some((c) => c.row === r.row && c.field === "name" && c.now === p.name));
  const check = data.old_list_check.find((c) => c.row === row?.row);
  if (!row?.email) return { text: `I have no address for ${safe(polite(p))}. Your mail opens without one.` };
  if (check.state === "changed") return { text: `The address in your list is an old one. ${safe(check.because)} I left it out.` };
  return { use: true, mail: row.email, text: `To ${safe(row.email)}, from your own list.` };
}

function beside(t, s, people, already) {
  const [p] = people;
  const lines = [];
  if (people.length > 1) {
    const known = people.filter((x) => address(x).use).length;
    lines.push(`<p>Your mail opens with ${plural(known, "address", "addresses")} from your own list, in Bcc, so that the guests do not see each other. I have none for the other ${number(people.length - known)}.</p>`);
    lines.push(`<details><summary>The ${number(people.length)} names</summary><p>${people.map((x) => safe(x.name)).join("<br>")}</p></details>`);
    return `<aside class="beside">${lines.join("")}</aside>`;
  }
  lines.push(`<p>${address(p).text}</p>`);
  if (!p.title || p.title === "Editor") lines.push("<p>I found no form of address, so the letter uses the full name.</p>");
  if (t.instead) lines.push("<p>The letter does not say that another guest was asked first.</p>");
  if (t.type !== "reminder") {
    if (!already) lines.push("<p>It names no other guest, because nobody has said yes.</p>");
    if (p.flags.includes("speaks Dutch")) lines.push("<p>Speaks Dutch. You could add a line by hand.</p>");
    const critic = p.flags.find((f) => f.includes("critic"));
    if (critic && !s.people[p.id]?.approved) lines.push(`<p>${capital(safe(critic))}. Tell the ${safe(event.host_title.toLowerCase())} before this goes out.</p>`);
    const other = twin(data, s, p);
    if (other) lines.push(`<p>${safe(other.name)} is on the list too. Check that each gets the right letter.</p>`);
    const o = own(p);
    if (t.type !== "group" && o) {
      lines.push(`<h2>What the letter rests on</h2><ul>${o.rests.map((i) => `<li>${safe(p.facts[i].says)} ${sure(p.facts[i].state)}<br><span class="small">${source(p.facts[i].source)}</span></li>`).join("")}${o.record ? p.history.map((h) => `<li>${safe(past(h))}.<br><span class="small">Your own record</span></li>`).join("") : ""}</ul>`);
      if (o.left) lines.push(`<h2>What I left out</h2><p>${safe(o.left)}</p>`);
    }
    if (t.type !== "group" && !o) lines.push("<p>I have no sentence about this guest that I would sign. Add one of your own.</p>");
  }
  return `<aside class="beside">${lines.join("")}${colleague(p)}</aside>`;
}

function settle() {
  const sent = acts.querySelector("#sent");
  acts.querySelector(".main")?.classList.remove("main");
  sent.classList.add("main");
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

function lookFurther(kind) {
  looking = kind;
  draw();
  setTimeout(() => { looking = null; mem.looked.push(kind); save(); draw(); }, options.has("fast") ? 1200 : 6000);
}

function restart(brief) {
  stopSearch();
  mem = fresh();
  if (brief) mem.brief = brief;
  progress = "";
  clearMarks();
  store.clear();
  history.replaceState(null, "", location.pathname + location.search);
  draw();
}

// ---- Around the wall

function count(s) {
  if (mem.step < 4) return "";
  const n = invited(s).length;
  const sent = invited(s).filter((id) => s.people[id].sent);
  const gone = s.gaps.filter((g) => !g.by).length;
  if (s.closed) return `${capital(number(Object.values(s.people).filter((p) => p.came).length)).replace("Zero", "Nobody")} came.`;
  if (sent.length) {
    const yes = sent.filter((id) => s.people[id].answer === "comes").length;
    const silent = sent.length - yes;
    const answers = !yes ? `${capital(plural(silent, "letter is", "letters are"))} out.` : `${Number_(yes)} ${yes > 1 ? "come" : "comes"}. ${silent ? `${capital(number(silent))} ${silent === 1 ? "has" : "have"} not answered.` : "Everyone has answered."}`;
    return `${answers}${gone ? ` ${capital(plural(gone, "place is", "places are"))} empty.` : ""}`;
  }
  const size = places(s) - empty(s);
  if (!n) return `${capital(plural(size, "place", "places"))} to fill.`;
  const missing = s.seats.find((seat) => open(s, seat) > 0 && !invited(s, seat.kind).length);
  const rest = n > size ? `${capital(number(n - size))} more than you have places.` : missing ? nobodyYet(missing) : free(s) ? `${capital(plural(free(s), "place", "places"))} to go.` : empty(s) ? `${capital(plural(empty(s), "place stays", "places stay"))} empty.` : "Full.";
  return `${n} of ${size}. ${rest}`;
}

function header(s) {
  const started = mem.step === 4;
  $("#today").innerHTML = `<b>Lionet</b> ${weekday(started ? s.today : TODAY)}`;
  $("#count").textContent = count(s);
  $("#everyone").hidden = !started;
  if (!started) return;
  const gone = Object.fromEntries(s.gaps.filter((g) => !g.by).map((g) => [g.kind, 0]));
  s.gaps.filter((g) => !g.by).forEach((g) => gone[g.kind]++);
  const frames = s.seats.map((seat) => {
    const here = invited(s, seat.kind).map((id) => (s.people[id].answer === "comes" || s.people[id].came ? "dot" : "ring"));
    here.push(...Array(gone[seat.kind] ?? 0).fill("line"), ...Array(s.left[seat.kind] ?? 0).fill("dash"));
    return [...here, ...Array(Math.max(0, seat.count - here.length)).fill("none")];
  });
  const before = drawn;
  drawn = frames.flat();
  $("#small-sheet").innerHTML = smallSheet(frames);
  if (before && !still.matches) document.querySelectorAll("#small-sheet svg").forEach((x) => drawn.forEach((mark, i) => {
    const pencil = mark !== before[i] && mark !== "none" && x.querySelectorAll("rect")[i].nextElementSibling;
    if (pencil) pencil.animate([{ strokeDasharray: "0 60", opacity: 0.4 }, { strokeDasharray: "60 0", opacity: 1 }], { duration: 260, easing: "ease-out" });
  }));
  $("#everyone").setAttribute("aria-label", `Everyone. ${count(s)}`);
}

function footer(s) {
  const line = $("#line");
  const choosing = mem.step === 4 && !s.writing && !mem.error && wall.dataset.task !== "nothing";
  const again = returned ? `You asked about a ${event.title.charAt(0).toLowerCase()}${event.title.slice(1)}. ` : "";
  if (!choosing) line.textContent = "";
  else if (mem.finishedAt) line.textContent = `${again}Finished at ${mem.finishedAt}. I looked at ${mem.found.length} people, ${mem.found.filter((id) => data.person[id].verdict === "yes").length || "none"} fit.`;
  else {
    const ready = s.seats.reduce((n, seat) => n + Math.min(seat.count, mem.found.filter((id) => data.person[id].kind === seat.kind && data.person[id].verdict === "yes").length), 0);
    line.innerHTML = `<span>${safe(again || `${progress}.`)}</span> <span>${ready} of ${places(s)} places have a checked person.</span> ${wall.dataset.task === "wait" ? "" : `<span class="leave">You can close this. I keep going.</span>`}`;
  }
}

function prototypeLine() {
  const line = $("#prototype");
  line.innerHTML = `Prototype: <button type="button" data-to="letters">the letters</button>, <button type="button" data-to="week">a week later</button>, <button type="button" data-to="after">the day after</button>, <button type="button" data-to="again">start again</button>`;
  line.onclick = (e) => {
    const to = e.target.dataset.to;
    if (!to || moving) return;
    if (to === "again") return restart();
    travel(to);
  };
}

// Moves the clock. Places that are still open get the first person for them, as the user would have.
function travel(to) {
  mem.step = 4;
  mem.error = null;
  if (!mem.brief.occasion) mem.brief.occasion = example;
  finishSearch();
  let s = state();
  if (s.closed) return;
  const probe = [];
  for (let i = 0; i < places(s) && !s.writing; i++) {
    const t = s.seats.map((seat) => open(s, seat) > 0 && pick(data, s, context(), seat.kind)).find((x) => x?.id);
    if (!t) break;
    probe.push(t.id);
    s = replay(data, mem.brief, [...mem.log, ...probe.map((id) => ({ t: "invite", id }))]);
  }
  const post = [lettersDay(mem.brief), s.today].sort().at(-1);
  const sent = Object.values(s.people).some((p) => p.sent);
  const stage = event.on_stage && places(s) > LARGE ? proposeStage(data, s) : null;
  const lastDay = addDays(mem.brief.date, -1);
  const week = [workday(addDays(sent && !unsentLeft(s) ? s.today : post, 7)), lastDay].sort()[0];
  const today = { letters: post, week, after: addDays(mem.brief.date, 1) }[to];
  if (s.today > mem.brief.date) return;
  hungAt = 0;
  act({ t: "travel", to, picks: probe, stage: to === "letters" ? null : stage, posted: post, today });
}
const unsentLeft = (s) => invited(s).some((id) => !s.people[id].sent);

// ---- Everyone

const word = (p, s) => {
  const m = s.people[p.id];
  if (!m?.mark) return "Not seen yet";
  if (m.came === true) return "Came";
  if (m.came === false) return "Did not come";
  if (m.mark === "no") return m.by ? "Crossed out" : "Not this time";
  if (m.mark === "later") return "Later";
  if (m.mark === "regrets") return "Sent regrets";
  if (m.answer === "comes") return "Comes";
  return m.sent ? "Letter sent" : "Invited";
};
const MARK = { invited: "ring", no: "cross", later: "dash", regrets: "line" };

export function frameHtml(p, s, words) {
  const m = s.people[p.id];
  const why = m?.mark === "no" && because(m) ? `<span class="because">${safe(because(m))}</span>` : "";
  return `<span class="edge"><span>${frame[p.id]}</span><span class="word">${words}</span></span><span class="shot"><span class="who">${safe(p.name)}</span><span class="job">${safe(p.role)}</span>${m?.mark ? mark(MARK[m.mark], p.id) : ""}</span><span class="about"><span>${safe(work(p))}</span>${about(p, s)}</span>${why}`;
}

export function strips(s) {
  const seen = byFound.filter((p) => mem.found.includes(p.id));
  return {
    rows: s.seats.map((seat) => ({ seat, n: invited(s, seat.kind).length, left: s.left[seat.kind] ?? 0, people: seen.filter((p) => p.kind === seat.kind && p.verdict !== "no") })),
    not: seen.filter((p) => p.verdict === "no"),
    word: (p) => word(p, s),
  };
}

function fillSheet(s) {
  const { rows: kinds, not } = strips(s);
  const top = sheet.scrollTop;
  const here = (p) => p.id === wall.dataset.person;
  const stop = !s.writing && !s.closed && free(s) > 0 && invited(s).length > 0;
  sheet.innerHTML = `<div class="sheet-top">
      <h2 id="sheet-title">Everyone</h2>
      <p>${count(s)}</p>
      <button type="button" data-do="close" class="main">Back to the wall</button>
      <div class="sheet-acts">
        ${stop ? `<button type="button" data-do="stop">Stop here, leave ${number(free(s))} empty</button>` : ""}
        ${invited(s).length ? `<button type="button" data-do="list">Print the guest list</button>` : ""}
        <button type="button" data-do="print">Print this sheet</button>
      </div>
    </div>
    ${kinds.map(({ seat, n, left, people }) => `<section class="strip"><h3>${safe(seat.label)}<span>${n} of ${seat.count - left}${left ? `, ${number(left)} left empty` : ""}</span></h3>
      <ul>${people.map((p) => `<li><a href="#p=${p.id}" data-id="${p.id}" class="${s.people[p.id]?.mark ?? (here(p) ? "current" : "open")}">${frameHtml(p, s, here(p) ? "On the wall now" : word(p, s))}</a></li>`).join("")}${people.length ? "" : `<li class="blank">${mem.finishedAt ? "Nobody found." : "Nobody checked yet."}</li>`}</ul></section>`).join("")}
    ${not.length ? `<section class="strip not"><h3>Looked at, not proposed</h3><ul>${not.map((p) => `<li><a href="#p=${p.id}" data-id="${p.id}"><span class="edge"><span>${frame[p.id]}</span></span><span class="shot"><span class="who">${safe(p.name)}</span><span class="job">${safe(p.reason)}</span></span></a></li>`).join("")}</ul></section>` : ""}`;
  sheet.scrollTop = top;
  sheet.onclick = (e) => {
    const what = e.target.closest("[data-do]")?.dataset.do;
    if (what === "close") closeSheet();
    if (what === "print") print("sheet");
    if (what === "list") print("list");
    if (what === "stop") { hungAt = 0; sheet.close(); act({ t: "stop" }); }
  };
}

function openSheet() {
  if (mem.step < 4 || sheet.open || moving) return;
  fillSheet(state());
  const from = $("#everyone").getBoundingClientRect();
  sheet.showModal();
  sheet.scrollTop = 0;
  if (innerWidth < 1080) $(".current", sheet)?.closest(".strip").scrollIntoView();
  if (!still.matches) sheet.animate([{ clipPath: `inset(${from.top}px ${innerWidth - from.right}px ${innerHeight - from.bottom}px ${from.left}px)` }, { clipPath: "inset(0)" }], { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" });
}
const closeSheet = () => { location.hash = ""; };

// ---- The wall

function current(s) {
  const [what, id] = location.hash.slice(1).split("=");
  if (mem.step === 4 && data.person[id]) {
    if (what === "letter" && s.people[id]?.mark === "invited") return { is: "read", id };
    if (what === "p") return { is: "visit", id };
  }
  const t = task(s);
  return t;
}

function label(t, s, view) {
  const el = document.createElement("div");
  el.className = `label ${t.is}${view.letter ? " letter" : ""}${view.list ? " list" : ""}${view.bare ? " bare" : ""}`;
  el.innerHTML = `<div class="hang">${view.slot ? `<p class="slot">${view.slot}</p>` : ""}${view.body}${view.more ? elseButton("wide") : ""}</div>${view.more ? `<div class="beside-label">${elseButton("narrow")}${more(view.more)}<div class="others">${view.others ? others(view.more, s) : ""}</div></div>` : view.aside ? `<div class="beside-label">${view.aside}</div>` : ""}`;
  el.querySelectorAll(".else").forEach((button) => (button.onclick = () => {
    const panel = el.querySelector(".more");
    panel.hidden = !panel.hidden;
    el.querySelectorAll(".else").forEach((x) => x.setAttribute("aria-expanded", !panel.hidden));
    below();
    if (!panel.hidden && innerWidth < 1080) button.scrollIntoView({ behavior: still.matches ? "auto" : "smooth", block: "start" });
  }));
  return el;
}

const elseButton = (where) => `<button type="button" class="else ${where}" aria-expanded="false">What else I know</button>`;

function strikes(el) {
  el.querySelectorAll(".gone").forEach((x) => strike(x, { reach: 4 }));
  el.querySelectorAll(".struck").forEach((x) => strike(x));
}

async function draw({ leave = false, quiet = false } = {}) {
  const s = state();
  let t = current(s);
  const id = location.hash.split("=")[1];
  if (t.is === "visit") {
    const main = task(s);
    if (main.is === "person" && main.id === id) { history.replaceState(null, "", location.pathname + location.search); t = main; }
  }
  const view = views[t.is](t, s);
  const old = wall.firstElementChild;
  const next = label(t, s, view);
  document.body.dataset.task = wall.dataset.task = t.is;
  wall.dataset.person = t.is === "person" ? t.id : "";

  const away = leave && old && !still.matches;
  if (away) {
    moving = true;
    acts.inert = true;
    $("#below").hidden = true;
    wall.classList.add("moving");
    wall.scrollTop = 0;
    wall.prepend(next);
    fit(next);
    strikes(next);
    next.inert = true;
    await strike(old.querySelector(".name"), { ms: 180 });
    await new Promise((r) => setTimeout(r, 110));
    buttons(view);
    await old.animate([{ transform: "none" }, { transform: "translateY(-102%)" }], { duration: 200, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" }).finished;
    old.remove();
    next.inert = acts.inert = false;
    wall.classList.remove("moving");
    moving = false;
  } else {
    wall.replaceChildren(next);
    fit(next);
    strikes(next);
    buttons(view);
    if (!quiet) wall.scrollTop = 0;
    if (old && !quiet && !still.matches) next.animate([{ opacity: 0 }, { opacity: 1 }], 130);
  }
  header(s);
  footer(s);
  const last = done(s);
  $("#back").innerHTML = last && !location.hash ? `<span>${safe(last)}</span> <button type="button" aria-keyshortcuts="z">Take back</button>` : "";
  const back = $("#back button");
  if (back) back.onclick = undo;
  document.title = `Lionet: ${next.querySelector("h1").textContent.trim()}`;
  view.ready?.();
  if (sheet.open) fillSheet(s);
  if (!quiet) (next.querySelector("textarea, #places") ?? next.querySelector("h1"))?.focus({ preventScroll: true });
  if (!quiet) hungAt = performance.now();
  below();
}

// The wall can be longer than the screen, and its text can end neatly at the edge.
function below() {
  $("#below").hidden = moving || wall.scrollHeight - wall.clientHeight - wall.scrollTop < 20;
}
$("#below").onclick = () => wall.scrollBy({ top: wall.clientHeight * 0.8, behavior: still.matches ? "auto" : "smooth" });
wall.addEventListener("scroll", below);
new ResizeObserver(below).observe(wall);

// Long names get smaller type before they get out of their box.
function fit(el) {
  const name = el.querySelector("h1");
  if (!name) return;
  name.style.fontSize = "";
  const room = el.querySelector(".hang").clientWidth;
  for (let size = parseFloat(getComputedStyle(name).fontSize); name.scrollWidth > room + 1 && size > 24; size -= 1) name.style.fontSize = `${size}px`;
}

function buttons(view) {
  acts.replaceChildren(...(view.acts ?? []).map((a) => {
    const el = document.createElement(a.href ? "a" : "button");
    if (a.href) { el.href = a.href(); el.addEventListener("pointerdown", () => (el.href = a.href())); el.addEventListener("focus", () => (el.href = a.href())); } else el.type = "button";
    el.className = `${a.main ? "main" : ""}${a.quiet ? "quiet" : ""}`;
    if (a.id) el.id = a.id;
    el.disabled = !!a.off;
    el.innerHTML = `<span>${a.key === a.label[0] ? `<u>${a.key}</u>${safe(a.label.slice(1))}` : safe(a.label)}</span>${/\d/.test(a.key) ? `<kbd aria-hidden="true">${a.key}</kbd>` : ""}`;
    if (a.key) el.setAttribute("aria-keyshortcuts", a.key.toLowerCase());
    el.onclick = () => a.run(el);
    return el;
  }));
  const short = view.acts?.length === 3 && view.acts.every((a) => a.label.length < 14);
  acts.className = view.many ? "many" : short ? "trio" : "";
}

function print(what) {
  fillPaper($("#paper"), what, { data, brief: mem.brief, s: state(), strips: strips(state()), frameHtml });
  document.body.dataset.print = what;
  window.print();
}

// ---- Listening

addEventListener("beforeprint", () => {
  if (document.body.dataset.print || mem.step < 4) return;
  fillPaper($("#paper"), "list", { data, brief: mem.brief, s: state(), strips: strips(state()), frameHtml });
  document.body.dataset.print = "list";
});
addEventListener("afterprint", () => delete document.body.dataset.print);
$("#everyone").onclick = () => { location.hash = "everyone"; };
addEventListener("hashchange", () => {
  if (location.hash === "#everyone") return openSheet();
  if (sheet.open) sheet.close();
  if (!location.hash) history.replaceState(null, "", location.pathname + location.search);
  if (!moving) draw();
});
sheet.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(); });
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.target.matches("#occasion, #said") && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); acts.querySelector(".main").click(); return; }
  if (e.target.matches("input") && e.key === "Enter" && mem.step < 4) { e.target.dispatchEvent(new Event("change")); acts.querySelector(".main").click(); return; }
  if (e.target.matches("input, textarea")) return;
  const key = e.key.toLowerCase();
  if (key === "e" && mem.step === 4) return sheet.open ? closeSheet() : ($("#everyone").click());
  if (sheet.open) return;
  if (key === "escape" && location.hash) { location.hash = ""; return; }
  if (key === "z") return undo();
  acts.querySelector(`[aria-keyshortcuts="${CSS.escape(key)}"]`)?.click();
});
let width = innerWidth;
addEventListener("resize", () => { if (width !== innerWidth && !moving && mem.step === 4) { width = innerWidth; const el = wall.firstElementChild; fit(el); strikes(el); } });

// ---- States from the address

function preset() {
  if (!show) {
    if (options.has("done") && mem.step < 4) Object.assign(mem, { step: 4, brief: { ...mem.brief, occasion: example } });
    if (options.has("done")) finishSearch();
    return;
  }
  Object.assign(mem, { step: 4, brief: { ...mem.brief, occasion: example } });
  if (show === "empty") Object.assign(mem, { found: byFound.filter((p) => p.verdict === "no").map((p) => p.id), finishedAt: clockNow() });
  if (show === "error") Object.assign(mem, { found: byFound.slice(0, 7).map((p) => p.id), error: clockNow() });
  if (show === "missing") {
    finishSearch();
    const p = data.person["mbeki-sorensen"];
    p.facts[0] = { ...p.facts[0], quote: null, source: null, state: "not confirmed" };
    mem.wall = p.id;
  }
  if (show === "refused") {
    travel("week");
    mem.log.push({ t: "regrets", id: event.places > LARGE ? invited(state())[0] : "nakashima" });
  }
}

prototypeLine();
await document.fonts.ready;
preset();
if (location.hash === "#everyone") history.replaceState(null, "", location.pathname + location.search);
draw();
if (mem.step === 4 && !mem.finishedAt && !mem.error) search();
