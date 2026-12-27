// The sentence above the room: the one thing the room lacks. The first rule that applies wins.

const ONES = "nobody one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

export function count(n) {
  if (n < 20) return ONES[n];
  if (n > 99) return String(n);
  return TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

export const capital = (s) => s[0].toUpperCase() + s.slice(1);

const WORDS = {
  port_leader: ["port leader", "port leaders"],
  wind_developer: ["wind developer", "wind developers"],
  researcher: ["researcher", "researchers"],
  public_official: ["public official", "public officials"],
  press: ["reporter", "reporters"],
  artist_writer: ["artist or writer", "artists or writers"],
};

export function people(seat, n) {
  const words = WORDS[seat.kind] || [seat.label.toLowerCase(), seat.label.toLowerCase()];
  return words[n === 1 ? 0 : 1];
}

function nobody(seat) {
  if (seat.kind === "press") return ["Nobody from ", "the press"];
  return WORDS[seat.kind] ? ["No ", people(seat, 1)] : ["Nobody yet for ", seat.label.toLowerCase()];
}

const names = (list) => list.map((p) => p.name).join(list.length > 2 ? ", " : " and ");
const atDoor = (n, what) => (n ? `${capital(count(n))} of the others ${n === 1 ? "is" : "are"} ${what}.` : "");
const ready = (list) => (list.length ? `${capital(count(list.length))} ${list.length === 1 ? "stands" : "stand"} ready.` : "");
const isKnown = (p) => p.known || p.history.length > 0;

// room: { seats, invited, ready, waiting, places, open, finished, stage, fine }
// ready holds the people who stand at a place and are not invited yet.
// waiting holds the people who still can be invited, open counts the empty places. wanted in the answer names who would solve it.
export function lack(room) {
  const { seats, invited, waiting, finished } = room;
  const filled = (kind) => invited.filter((p) => p.kind === kind).length;
  const can = (kind) => waiting.some((p) => p.kind === kind);
  const standing = (kind) => (room.ready || []).filter((p) => p.kind === kind);
  const asked = seats.filter((s) => s.count > 0);
  const total = room.places;
  if (!total) return { before: "A room without places.", rule: "none" };
  if (room.drawn) return { before: `${capital(count(total))} ${room.unit}, and nobody in the room.`, more: `I have no example people for a ${room.drawn}.`, rule: "drawn" };
  if (!invited.length && !waiting.length) {
    if (!finished) return { before: `${capital(count(total))} places, and nobody in the room yet.`, more: "I am looking for the first guests.", rule: "start" };
    return { before: `${capital(count(total))} places stay empty.`, more: "I found nobody I would put there.", rule: "gaps" };
  }

  const without = asked.filter((s) => !filled(s.kind));
  const first = without.find((s) => can(s.kind)) || without[0];
  if (first) {
    const [before, key] = nobody(first);
    const gone = finished && !can(first.kind);
    const here = standing(first.kind);
    return { before, key, after: here.length ? " invited yet." : gone ? "." : " yet.", more: ready(here) || (gone ? "I found nobody I would put there." : first.why), kind: first.kind, rule: "kind" };
  }

  const houses = Map.groupBy(invited.filter((p) => p.org !== "Independent"), (p) => p.org);
  const twice = [...houses].find(([org, list]) => list.length > 1 && !room.fine.includes(`org ${org}`));
  if (twice) return { before: `${capital(count(twice[1].length))} people from `, key: twice[0], after: ".", more: `${names(twice[1])}.`, people: twice[1].map((p) => p.id), fine: `org ${twice[0]}`, rule: "org" };

  if (!invited.some((p) => p.link) && !room.fine.includes("link")) return { before: "Nobody here has a tie with Flanders.", more: room.flanders ? `${room.flanders}.` : "", wanted: waiting.filter((p) => p.link).map((p) => p.id), fine: "link", rule: "link" };
  if (invited.every(isKnown) && !room.fine.includes("new")) return { before: "Everyone here has met you before.", more: atDoor(waiting.filter((p) => !isKnown(p)).length, "new to you"), wanted: waiting.filter((p) => !isKnown(p)).map((p) => p.id), fine: "new", rule: "new" };
  if (!invited.some(isKnown) && !room.fine.includes("new")) return { before: "Nobody here has met you before.", more: atDoor(waiting.filter(isKnown).length, "known to you"), wanted: waiting.filter(isKnown).map((p) => p.id), fine: "new", rule: "new" };

  if (room.stage && !room.stage.some(Boolean)) return { before: "Nobody on ", key: "the stage", after: " yet.", more: `${capital(count(room.stage.length))} of these people speak.`, stage: true, rule: "stage" };

  if (!room.open) return { before: `${capital(count(total))} places, ${count(total)} people.`, more: "I would open the door.", rule: "full" };

  const short = asked.map((s) => ({ s, n: s.count - filled(s.kind) })).filter((x) => x.n > 0 && (can(x.s.kind) || !finished)).sort((a, b) => b.n - a.n)[0];
  const here = short && standing(short.s.kind);
  if (here?.length) return { before: `${capital(count(short.n))} more `, key: people(short.s, short.n), after: " to invite.", more: ready(here), kind: short.s.kind, rule: "missing" };
  if (short) return { before: `${capital(count(short.n))} `, key: people(short.s, short.n), after: short.n === 1 ? " is still missing." : " are still missing.", more: short.s.why, kind: short.s.kind, rule: "missing" };
  return { before: `${capital(count(room.open))} ${room.open === 1 ? "place stays" : "places stay"} empty.`, more: "I found nobody I would put there.", rule: "gaps" };
}

// What to know before you decide on someone: old regrets, a flag, and what a colleague asks you to do.
const PAST = { declined: "Sent regrets", "no answer": "Did not answer" };
const HARMLESS = ["speaks Dutch", "moved in 2026"];
const lastName = (p) => p.name.slice(p.name.indexOf(" ") + 1);
export function warnings(p, others = []) {
  const isShared = others.some((x) => x.id !== p.id && lastName(x) === lastName(p));
  const flags = p.flags.filter((f) => !HARMLESS.includes(f) && (f !== "same family name as another guest" || isShared));
  const past = p.history.filter((h) => PAST[h.outcome]).map((h) => `${PAST[h.outcome]} in ${h.date.slice(0, 4)}`);
  const asks = (p.known?.note || "").split(/\.\s*/).filter((s) => /^(Do not|Never|Agree|Ask) /.test(s));
  return [...flags.map(capital), ...past, ...asks];
}

// Two guests a colleague wants apart.
export const rivals = (p, q) => /not seat beside competitors/i.test(p.known?.note) && p.kind === q.kind && p.org !== q.org;

// What the room loses without this person, judged against everyone who stands in it.
export function without(person, standing, seat) {
  const rest = standing.filter((p) => p.id !== person.id);
  const same = rest.filter((p) => p.kind === person.kind).length;
  if (!same) return seat.kind === "press" ? "nobody from the press" : `no ${people(seat, 1)}`;
  if (person.link && !rest.some((p) => p.link)) return "nobody with a tie with Flanders";
  if (!isKnown(person) && rest.every(isKnown)) return "nobody new to you";
  return `${count(same)} ${people(seat, same)} ${same === 1 ? "is" : "are"} left`;
}
