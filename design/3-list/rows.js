// What Lionet reads in a pasted list, what it found per row, and what each row becomes after a decision.
import { parse } from "./clipboard.js";

export const ROLES = {
  name: "Name", first: "First name", last: "Last name", title: "Title", job: "Job", organisation: "Organisation",
  city: "City", mail: "Mail address", phone: "Phone", remark: "Remark", other: "Other",
};
export const SENT = ["name", "first", "last", "title", "job", "organisation", "city"];
export const EXTRA = ["What changed", "Source", "Checked on"];
export const ANSWERS = { invite: "Invited", no: "Not this time", later: "Later", comes: "Comes", regrets: "Sent regrets" };

const HEADERS = {
  first: /^(first ?name|given name|voornaam|prenom)/,
  last: /^(last ?name|surname|family ?name|achternaam|familienaam|nom de famille)/,
  name: /^(name|full name|guest|contact|naam|gast|genodigde|nom)\b/,
  job: /^(job|function|functie|role|position|fonction)/,
  title: /^(title|titel|salutation|aanspreking|aanhef|prefix|civilite)/,
  organisation: /^(org|company|bedrijf|firm|employer|instelling|institution|societe)/,
  city: /^(city|town|stad|gemeente|plaats|place|location|ville)/,
  mail: /^(e ?mail|mail|courriel)/,
  phone: /^(phone|tel|mobile|gsm)/,
  remark: /^(remark|note|comment|opmerking|nota|remarque)/,
};
const HONORIFIC = /^(mr|mrs|ms|mx|dr|prof|professor|ir|ing|sir|dame|dhr|de heer|mevr|mevrouw|mw|m|mme)\.?$/i;
const FIRM = /\b(authority|commission|council|corporation|company|trust|office|institute|university|univ|laboratory|lab|port|terminal|offshore|energy|wind|renewables|group|circle|association|foundation|ledger|agency|ministry|department|bank|llc|inc|ltd|nv|bv|vzw|gmbh)\b/i;

export const words = (s) => s.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
const sameName = (s) => words(s).split(" ").sort().join(" ");

export function read(text) {
  const lines = parse(text);
  if (!lines.length) return { rows: [], roles: [] };
  const known = (line) => line.filter((c) => Object.values(HEADERS).some((h) => h.test(words(c)))).length;
  const filled = (line) => line.filter((c) => c.trim()).length;
  const head = lines.slice(0, 5).findIndex((l) => known(l) >= Math.min(2, filled(l)) && filled(l) && !l.some((c) => c.includes("@")));
  const first = head < 0 ? 2 : 1;
  const rows = lines.map((cells, i) => ({
    n: i + first,
    kind: i === head ? "header" : i < head ? "above" : filled(cells) ? "guest" : "blank",
    cells,
  }));
  return { rows, roles: guess(rows) };
}

export function guess(rows) {
  const head = rows.find((r) => r.kind === "header")?.cells.map(words);
  const guests = rows.filter((r) => r.kind === "guest");
  const roles = rows[0].cells.map((_, i) => (head && EXTRA.some((e) => words(e) === head[i]) ? "ours" : null));
  const column = (i) => guests.map((r) => r.cells[i].trim()).filter(Boolean);
  const share = (i, test) => column(i).filter(test).length / (column(i).length || 1);
  const varied = (i) => new Set(column(i)).size / (column(i).length || 1);
  const give = (role, score) => {
    if (roles.includes(role)) return;
    const best = roles.map((r, i) => (r ? 0 : score(i))).reduce((a, s, i) => (s > a.s ? { s, i } : a), { s: 0.34, i: -1 });
    if (best.i > -1) roles[best.i] = role;
  };
  if (head) for (const [role, test] of Object.entries(HEADERS)) give(role, (i) => (test.test(head[i]) ? 1 : 0));
  // A column called Title can hold Ms and Dr, or a job.
  const title = roles.indexOf("title");
  if (title > -1 && column(title).length && share(title, (c) => HONORIFIC.test(c)) < 0.3) roles[title] = roles.includes("job") ? "other" : "job";
  const person = (c) => /^\p{Lu}[\p{L}.'’-]*( [\p{L}.'’-]+){1,3}$/u.test(c) && !FIRM.test(c);
  give("mail", (i) => share(i, (c) => c.includes("@")));
  give("phone", (i) => share(i, (c) => /^[+\d][\d\s()./-]{6,}$/.test(c)));
  give("title", (i) => share(i, (c) => HONORIFIC.test(c)));
  if (!roles.includes("first") && !roles.includes("last")) give("name", (i) => share(i, person) * varied(i));
  give("organisation", (i) => share(i, (c) => FIRM.test(c)));
  give("city", (i) => share(i, (c) => /^\p{Lu}[\p{L}.'’-]+( \p{L}+){0,2}$/u.test(c)));
  give("remark", (i) => (column(i).length ? 0.5 : 0));
  return roles.map((r) => r || "other");
}

export const get = (list, row, role) => (list.roles.includes(role) ? row.cells[list.roles.indexOf(role)].replace(/\s+/g, " ").trim() : "");
export const nameOf = (list, row) => get(list, row, "name") || `${get(list, row, "first")} ${get(list, row, "last")}`.trim();

function set(roles, cells, role, value) {
  if (role === "name" && !roles.includes("name")) {
    const [first, ...rest] = value.split(" ");
    set(roles, cells, "first", first);
    set(roles, cells, "last", rest.join(" "));
  } else if (roles.includes(role)) cells[roles.indexOf(role)] = value;
}

export function write(roles, cells, person) {
  const values = { name: person.name, title: person.title, job: person.role, organisation: person.org, city: person.city };
  for (const [role, value] of Object.entries(values)) set(roles, cells, role, value);
  return cells;
}

// Finds each row in the example list by the name on it, so the order of rows and columns does not matter.
export function check(list, data) {
  const answers = new Map(data.old_list.map((r, i) => [sameName(r.name), data.old_list_check[i]]));
  const people = new Map(data.people.map((p) => [sameName(p.name), p]));
  const guests = list.rows.filter((r) => r.kind === "guest");
  const rowOf = (name, before) => guests.find((r) => r !== before && sameName(nameOf(list, r)) === sameName(name));
  const seen = new Map();
  for (const row of guests) {
    if (list.asked) { row.check = lookUp(row, data); continue; }
    const name = sameName(nameOf(list, row));
    const answer = answers.get(name);
    const twin = seen.get(name) || (answer?.state === "duplicate" && rowOf(answer.now, row));
    if (name && !seen.has(name)) seen.set(name, row);
    if (twin) row.check = { state: "duplicate", field: "name", before: nameOf(list, row), now: nameOf(list, twin), twin: twin.n, because: answer?.state === "duplicate" ? answer.because.replace(/row \d+/, `row ${twin.n}`) : `Same person as row ${twin.n}.`, source: null };
    else if (!answer || answer.state === "duplicate") row.check = { state: "not checked", because: "", source: null };
    else row.check = weigh(list, row, answer, people.get(name), data, rowOf);
  }
}

function weigh(list, row, answer, person, data, rowOf) {
  const done = answer.field && answer.now && words(answer.field === "name" ? nameOf(list, row) : get(list, row, answer.field)) === words(answer.now);
  const before = answer.field === "name" ? nameOf(list, row) : answer.field ? get(list, row, answer.field) : "";
  const same = done && (answer.field !== "name" || nameOf(list, row) === answer.now);
  const fact = answer.field !== "title" && person?.facts.find((f) => f.source.url === answer.source?.url);
  const other = answer.replacement && data.person[answer.replacement];
  return {
    ...answer,
    state: same ? "right" : answer.state,
    before,
    quote: fact?.quote || null,
    sure: fact?.state || (answer.source ? "one source" : null),
    other: other && { person: other, sameFirm: words(other.org) === words(get(list, row, "organisation")), row: rowOf(other.name)?.n || null },
  };
}

function lookUp(row, data) {
  const asked = ` ${words(row.cells[0])} `;
  const scores = data.people.filter((p) => p.verdict !== "no").map((p) => {
    const firm = asked.includes(` ${words(p.org)} `) ? 10 : 0;
    const role = words(p.role).split(" ");
    const hit = role.filter((w) => asked.includes(` ${w} `)).length / role.length;
    return { p, score: firm || hit === 1 ? firm + hit + (p.verdict === "yes" ? 0.5 : 0) : 0 };
  });
  const best = scores.reduce((a, b) => (b.score > a.score ? b : a), { score: 0 });
  if (!best.p) return { state: "not found", because: "This prototype knows only the companies in the example.", source: null };
  const fact = best.p.facts[0];
  return { state: "found", field: "name", now: best.p.name, before: "", because: `${best.p.role}, ${best.p.org}.`, source: fact.source, quote: fact.quote, sure: fact.state, person: best.p };
}

export const needsYou = (row) => row.kind === "guest" && !!row.check && !["right", "not checked"].includes(row.check.state);

// The list as it goes back: one entry per row, plus the rows a decision added. The screen, the print and Excel all use this.
// `places` holds the answer of each guest who has a place at the event, by the key of the row.
export function finish(list, decided, invited = [], places = new Map()) {
  const out = [];
  const merged = [];
  const { roles } = list;
  const width = roles.length;
  const add = (person, after, note) => out.push({ key: `new-${person.id}`, n: "+", kind: "guest", raw: null, cells: write(roles, Array(width).fill(""), person), added: true, person, state: "new", act: "added", note, source: person.facts[0].source, after });
  for (const row of list.rows) {
    const c = row.check;
    const act = decided.get(`r${row.n}`) || null;
    const cells = [...row.cells];
    const line = { key: `r${row.n}`, n: row.n, kind: row.kind, raw: row.cells, cells, state: c?.state || null, act, off: false, note: "", source: c?.source || null };
    out.push(line);
    if (row.kind !== "guest" || !c) continue;
    const label = c.field ? ROLES[c.field] : "";
    const mail = roles.includes("mail") && get(list, row, "mail");
    if (act === "take" && c.state === "duplicate") {
      line.off = true;
      line.note = c.because;
      merged.push([row, c.twin]);
    } else if (act === "take" && c.state === "found") {
      write(roles, cells, c.person);
      line.note = `Found. ${c.because}`;
    } else if (act === "take" || act === "person" || act === "both") {
      set(roles, cells, c.field, c.now);
      line.note = `${c.before ? `${label} was ${c.before}.` : `${label} added.`} ${c.because}`;
      if (c.field === "organisation" && c.before && mail) line.note += " The mail address is still the old one.";
      if (act === "both") add(c.other.person, row.n, `New. ${c.other.person.role}, ${c.other.person.org}.`);
    } else if (act === "job") {
      write(roles, cells, c.other.person);
      set(roles, cells, "mail", "");
      set(roles, cells, "phone", "");
      line.source = c.other.person.facts[0].source;
      line.note = `Was ${nameOf(list, row)}. ${c.because} ${c.other.person.role} now: ${c.other.person.name}.`;
      if (mail) line.note += " Old mail address taken out.";
      if (get(list, row, "remark")) line.note += ` The remark was written about ${nameOf(list, row)}.`;
    } else if (act === "off" || act === "else") {
      line.off = true;
      line.note = c.because;
      if (act === "else") add(c.other.person, row.n, `New. ${c.other.person.role}, ${c.other.person.org}.`);
    } else if (c.state === "right") line.note = `No change. ${c.because}`;
    else if (c.state === "not checked") line.note = "Not checked.";
    else if (c.state === "not found") line.note = `${act === "keep" ? "Kept. " : ""}Not found. ${c.because}`;
    else line.note = `${act === "keep" ? "Kept as it was" : "Not decided yet"}. ${c.because}`;
  }
  for (const [row, n] of merged) {
    const twin = out.find((l) => l.n === n);
    const at = roles.indexOf("remark");
    if (at > -1 && row.cells[at].trim()) twin.cells[at] = [twin.cells[at].trim(), row.cells[at].trim()].filter(Boolean).join("; ");
    twin.note += ` Row ${row.n} was the same person.`;
  }
  for (const { person, kind } of invited) add(person, null, `New (${kind.toLowerCase()}). ${person.reason}`);
  for (const line of out) line.place = places.get(line.key) || null;
  return out;
}

export const day = (iso) => new Date(`${iso}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function forExcel(list, finished, today) {
  const own = list.roles.map((r, i) => (r === "ours" ? -1 : i)).filter((i) => i > -1);
  return finished.filter((l) => !l.off).map((l) => {
    const extra = l.kind === "header" ? EXTRA
      : l.kind === "guest" && l.state ? [`${l.place ? `${ANSWERS[l.place]}. ` : ""}${l.note}`, l.source ? `${l.source.name}, ${day(l.source.date)}, ${l.source.url}` : "", l.state === "not checked" ? "" : today]
        : ["", "", ""];
    return [...own.map((i) => l.cells[i]), ...extra];
  });
}
