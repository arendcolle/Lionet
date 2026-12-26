// What needs the user now. The log of what they did is the only thing stored, and everything else follows from it.
import { next } from "../shared/lionet.js";
import { addDays, workday } from "./words.js";

export const TODAY = "2026-12-26";
export const LARGE = 16;
export const ROUND = 8;
export const REASONS = {
  far: "Too far away",
  faces: "Always the same faces",
  close: "Too close to someone we have",
  none: "No reason",
};

// Why someone is not on the list, in the words of whoever said no.
export const because = (m) => (m.by === "head" ? m.said : m.why && m.why !== "none" ? REASONS[m.why] : "") || "";

export const lettersDay = (brief) => addDays(brief.date, -56);

// The places per kind, scaled when the user asks for another number than the example has.
export function seatsFor(data, places) {
  const total = data.seats.reduce((n, s) => n + s.count, 0);
  const exact = data.seats.map((s) => ({ ...s, share: (s.count * places) / total }));
  const seats = exact.map((s) => ({ ...s, count: Math.floor(s.share) }));
  const rest = places - seats.reduce((n, s) => n + s.count, 0);
  [...seats].sort((a, b) => (b.share % 1) - (a.share % 1)).slice(0, rest).forEach((s) => s.count++);
  return seats.filter((s) => s.count > 0);
}

export function replay(data, brief, log) {
  const s = {
    today: TODAY, people: {}, seats: seatsFor(data, brief.places), left: {}, gaps: [], reasons: {}, course: {},
    asking: null, crossed: [], same: null, shown: false, writing: false, rest: null, stage: null, seen: 0, asked: 0, closed: false,
  };
  const at = (id) => (s.people[id] ??= {});
  const kind = (s.kindOf = (id) => data.person[id].kind);
  const invite = (id) => {
    const gap = s.gaps.find((g) => g.kind === kind(id) && !g.by);
    Object.assign(at(id), { mark: "invited", on: s.today, instead: gap && at(gap.of).mark === "regrets" ? gap.of : null });
    s.shown = false;
    if (gap) {
      gap.by = id;
      if (s.stage?.includes(gap.of)) s.stage = s.stage.map((x) => (x === gap.of ? id : x));
    }
    s.same = null;
  };
  const send = (ids) => ids.forEach((id) => Object.assign(at(id), { sent: s.today, ask: workday(addDays(s.today, 7)), asks: 0 }));
  const approve = () => Object.values(s.people).filter((p) => p.mark === "invited").forEach((p) => (p.approved = true));
  const unsent = () => Object.keys(s.people).filter((id) => at(id).mark === "invited" && !at(id).sent);

  const steps = {
    invite(a) { invite(a.id); s.seen++; if (a.write) s.writing = true; },
    no(a) { Object.assign(at(a.id), { mark: "no", on: s.today, why: null, by: null }); s.asking = a.id; s.same = kind(a.id); s.seen++; },
    why(a) { at(a.id).why = a.why; s.asking = null; s.reasons[a.why] = (s.reasons[a.why] ?? 0) + 1; },
    later(a) { const p = at(a.id); Object.assign(p, { mark: "later", on: s.today, times: (p.times ?? 0) + 1 }); s.same = null; s.seen++; },
    course(a) { s.course[a.why] = a.yes; },
    leave(a) {
      s.left[a.kind] = (s.left[a.kind] ?? 0) + a.n;
      const gap = s.gaps.find((g) => g.kind === a.kind && !g.by);
      if (gap) gap.by = "left";
      s.same = null;
    },
    stop() { for (const seat of s.seats) s.left[seat.kind] = (s.left[seat.kind] ?? 0) + open(s, seat); s.gaps.forEach((g) => (g.by ??= "left")); s.same = null; },
    shown() { s.shown = true; },
    // The head approves the list, or approves it except for the names in a.out.
    write() { approve(); s.writing = true; s.rest = null; },
    cross(a) {
      a.out.forEach((id) => { Object.assign(at(id), { mark: "no", on: s.today, by: "head", said: "" }); s.gaps.push({ of: id, kind: kind(id), by: null }); });
      approve();
      s.crossed = [...a.out];
    },
    said(a) { at(a.id).said = a.text; s.crossed.shift(); },
    rest(a) { s.rest = a.until; },
    round() { s.seen = 0; s.asked = 0; },
    stage(a) { s.stage = a.ids; },
    sent(a) {
      if (a.reminder) a.ids.forEach((id) => (at(id).reminded = s.today));
      else send(a.ids);
    },
    skip(a) { a.ids.forEach((id) => (at(id).reminded = "no")); },
    comes(a) {
      const p = at(a.id);
      const gap = s.gaps.find((g) => g.of === a.id && !g.by);
      if (gap) s.gaps.splice(s.gaps.indexOf(gap), 1);
      Object.assign(p, { mark: "invited", answer: "comes", answered: s.today });
      s.asked++;
    },
    regrets(a) {
      Object.assign(at(a.id), { mark: "regrets", answer: "regrets", answered: s.today });
      s.gaps.push({ of: a.id, kind: kind(a.id), by: null });
      s.asked++;
    },
    nothing(a) { a.ids.forEach((id) => { const p = at(id); p.asks++; p.ask = workday(addDays(s.today, 7)); }); s.asked += a.ids.length; },
    travel(a) {
      a.picks.forEach((id) => invite(id));
      s.gaps.forEach((g) => (g.by ??= "left"));
      for (const seat of s.seats) s.left[seat.kind] = (s.left[seat.kind] ?? 0) + Math.max(0, open(s, seat));
      approve();
      Object.assign(s, { writing: true, rest: null, asking: null, crossed: [], same: null, asked: 0, seen: 0 });
      s.stage ??= a.stage;
      if (a.to === "letters") { s.today = a.today; return; }
      if (unsent().length) { s.today = a.posted; send(unsent()); }
      s.today = a.today;
    },
    came(a) { a.ids.forEach((id) => (at(id).came = !a.absent.includes(id))); s.closed = true; },
  };
  for (const action of log) steps[action.t](action);
  return s;
}

const marked = (s, mark) => Object.keys(s.people).filter((id) => s.people[id].mark === mark);
const total = (s, count) => s.seats.reduce((n, seat) => n + count(seat), 0);
export const invited = (s, kind) => marked(s, "invited").filter((id) => !kind || s.kindOf(id) === kind);
// The names the head still has to see, in the order of the list.
export const unseen = (s) => s.seats.flatMap((seat) => invited(s, seat.kind)).filter((id) => !s.people[id].approved);
export const places = (s) => total(s, (seat) => seat.count);
export const empty = (s) => total(s, (seat) => s.left[seat.kind] ?? 0);
export const free = (s) => places(s) - empty(s) - invited(s).length;
export const open = (s, seat) => Math.max(0, seat.count - (s.left[seat.kind] ?? 0) - invited(s, seat.kind).length);

// The next person for a kind of place: who fits before who fits partly, and first those the user leans to.
export function pick(data, s, c, kind, of) {
  const orgs = new Set(invited(s).map((id) => data.person[id].org));
  const leaning = (p) => (!s.course.far || p.local) && (!s.course.faces || !p.history.length) && (!s.course.close || !orgs.has(p.org));
  const fits = (p) => p.verdict === "yes";
  const waiting = (p) => c.found.has(p.id) && !s.people[p.id]?.mark;
  for (const wanted of [(p) => fits(p) && leaning(p), fits, leaning, () => true]) {
    const taken = new Set(data.people.filter((p) => !waiting(p) || !wanted(p)).map((p) => p.id));
    const found = next(data, { id: of, kind }, taken);
    if (found) return { id: found.id };
  }
  const later = marked(s, "later").filter((id) => s.kindOf(id) === kind);
  const again = later.find((id) => s.people[id].on < s.today || s.people[id].times === 1);
  return again ? { id: again, again: true } : later.length ? { tomorrow: true } : null;
}

// Everyone else who stands ready for the same place, in the order they would come.
export function queue(data, s, c, kind, but) {
  const found = new Set([...c.found].filter((id) => id !== but));
  const ids = [];
  for (let t = pick(data, s, { found }, kind); t?.id && !t.again; t = pick(data, s, { found }, kind)) { ids.push(t.id); found.delete(t.id); }
  return [...ids, ...marked(s, "later").filter((id) => s.kindOf(id) === kind && id !== but)];
}

// Letters that wait for the user, in the order they should go out.
export function letters(data, s) {
  const early = (id) => /\bearly\b/i.test(`${data.person[id].known?.note} ${data.old_list.find((r) => r.name === data.person[id].name)?.remark}`);
  const byTable = (a, b) => s.seats.findIndex((x) => x.kind === s.kindOf(a)) - s.seats.findIndex((x) => x.kind === s.kindOf(b));
  const unsent = invited(s).filter((id) => !s.people[id].sent).sort((a, b) => early(b) - early(a) || byTable(a, b));
  const silent = invited(s).filter((id) => s.people[id].asks >= 2 && !s.people[id].answer && !s.people[id].reminded);
  const instead = unsent.filter((id) => s.people[id].instead);
  const others = unsent.filter((id) => !s.people[id].instead);
  const large = places(s) > LARGE;
  const speaks = (id) => s.stage?.includes(id);
  const single = (id) => ({ type: speaks(id) ? "stage" : large ? "group" : "invite", to: [id], early: early(id), instead: s.people[id].instead });
  const list = instead.map(single);
  if (large) {
    list.push(...others.filter(speaks).map(single));
    const rest = others.filter((id) => !speaks(id));
    if (rest.length) list.push({ type: "group", to: rest });
    if (silent.length) list.push({ type: "reminder", to: silent });
  } else {
    list.push(...others.map(single), ...silent.map((id) => ({ type: "reminder", to: [id] })));
  }
  return list;
}

// One person of each kind, from the kinds that decide first.
export const proposeStage = (data, s) => s.seats.map((seat) => invited(s, seat.kind)[0]).filter(Boolean).slice(0, data.event.on_stage);

export function answersDue(data, s) {
  const before = (id) => data.person[id].history.toSorted((a, b) => (a.date < b.date ? 1 : -1))[0]?.outcome;
  const risk = (id) => (["declined", "no answer"].includes(before(id)) ? 0 : 1);
  const order = (id) => s.seats.findIndex((x) => x.kind === s.kindOf(id));
  return invited(s)
    .filter((id) => s.people[id].sent && !s.people[id].answer && s.people[id].ask <= s.today)
    .sort((a, b) => risk(a) - risk(b) || order(a) - order(b));
}

// c: found (ids of checked people), finished, error, hanging (id of the person on the wall), looked (kinds searched twice)
export function now(data, brief, s, c) {
  const large = places(s) > LARGE;
  if (s.asking) return { is: "why", id: s.asking };
  if (s.crossed.length) return { is: "crossed", id: s.crossed[0] };
  if (s.today > brief.date) return { is: s.closed ? "closed" : "after" };
  if (c.error) return { is: "error" };
  const why = ["far", "faces", "close"].find((w) => s.reasons[w] >= 3 && !(w in s.course));
  if (why) return { is: "course", why };
  if (s.rest > s.today) return { is: "nothing", until: s.rest };

  let tomorrow = false;
  for (const gap of s.gaps.filter((g) => !g.by)) {
    const found = pick(data, s, c, gap.kind, gap.of);
    if (!found) return { is: "nobody", kind: gap.kind, n: 1, of: gap.of };
    if (found.id) return { is: "person", ...found, of: gap.of };
    tomorrow = true;
  }

  const due = s.writing ? letters(data, s) : [];
  if (due.length) {
    const needsStage = large && data.event.on_stage && !s.stage && invited(s).length > data.event.on_stage;
    return needsStage ? { is: "stage" } : { is: "letter", ...due[0], waiting: due.length };
  }

  const gone = new Set(s.gaps.filter((g) => !g.by).map((g) => g.kind));
  const wanting = free(s) > 0 ? s.seats.filter((seat) => open(s, seat) > 0 && !gone.has(seat.kind)) : [];
  if (wanting.length) {
    const offers = wanting.map((seat) => ({ seat, found: pick(data, s, c, seat.kind) }));
    const share = (o) => invited(s, o.seat.kind).length / o.seat.count;
    const partly = (o) => (o.found.again ? 2 : data.person[o.found.id].verdict === "yes" ? 0 : 1);
    const real = offers.filter((o) => o.found?.id).sort((a, b) => partly(a) - partly(b) || share(a) - share(b));
    if (!real.length && c.finished && !Object.keys(s.people).length) return { is: "empty" };
    const same = offers.find((o) => o.seat.kind === s.same);
    const hanging = real.find((o) => c.hanging && s.kindOf(c.hanging) === o.seat.kind && c.found.has(c.hanging) && !s.people[c.hanging]?.mark);
    if (same && !same.found && c.finished) return { is: "nobody", kind: same.seat.kind, n: open(s, same.seat) };
    const chosen = same?.found?.id ? same : hanging ?? real[0];
    if (chosen && large && s.seen >= ROUND) return { is: "round", what: "people" };
    if (chosen) return { is: "person", id: chosen === hanging ? c.hanging : chosen.found.id, again: chosen.found.again, same: chosen === same };
    if (!c.finished) return { is: "wait" };
    const none = offers.find((o) => !o.found);
    if (none) return { is: "nobody", kind: none.seat.kind, n: open(s, none.seat) };
    tomorrow = true;
  }
  if (!invited(s).length && !tomorrow) return { is: "empty" };
  if (!s.writing && !tomorrow) return { is: s.shown ? "head" : "full" };

  const asks = answersDue(data, s);
  if (asks.length) return large && s.asked >= ROUND ? { is: "round", what: "answers", n: asks.length } : { is: "answer", id: asks[0], waiting: asks.length };

  const dates = invited(s).filter((id) => s.people[id].sent && !s.people[id].answer).map((id) => s.people[id].ask);
  if (tomorrow) dates.push(workday(addDays(s.today, 1)));
  const until = [...dates, addDays(brief.date, 1)].sort()[0];
  return { is: "nothing", until, later: tomorrow };
}
