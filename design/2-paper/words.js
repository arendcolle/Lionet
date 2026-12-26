const ones = "no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = ", , twenty, thirty, forty, fifty, sixty, seventy, eighty, ninety".split(", ").map((t) => t.trim());

export const count = (n) => (n < 20 ? ones[n] : n > 99 ? String(n) : tens[Math.floor(n / 10)] + (n % 10 ? `-${ones[n % 10]}` : ""));
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "’" })[c]);
export const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
export const day = (d) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
export const month = (d) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(new Date(d));
export const hour = (d) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(d));

export const full = (p) => [p.title, p.name].filter(Boolean).join(" ");
export const family = (p) => p.name.split(" ").slice(1).join(" ");
export const post = (p) => `${p.role}, ${p.org === "Independent" ? "independent" : p.org}`;

const one = { press: "reporter", artist_writer: "artist or writer" };
const many = { press: "reporters", artist_writer: "artists or writers" };
export const kindOf = (seat) => one[seat.kind] || low(seat.label).replace(/s$/, "");
export const kinds = (seat, n, figures) => `${figures ? n : count(n)} ${n === 1 ? kindOf(seat) : many[seat.kind] || low(seat.label)}`;

const lead = { Subject: "On ", Who: ", for " };
// The understood lines as one paragraph: fixed words around parts that can be typed in.
export function paragraph(understood) {
  return understood.map(({ label, value }, i) => {
    if (label === "Subject" || label === "Who") return { label, before: lead[label], value: low(value), after: understood[i + 1]?.label === "Who" ? "" : ". " };
    if (label === "Flanders") return { label, before: "", value: value.replace(/^A link /, "A link with Flanders "), after: "." };
    return { label, before: "", value, after: ". " };
  });
}

const lastTime = (p) => [...p.history].sort((a, b) => b.date.localeCompare(a.date))[0];
export const isNew = (p) => !p.history.length && !p.known;

// What Lionet doubts: short for the line itself, long for the answer in the margin.
export function doubts(p, others) {
  const out = [];
  for (const flag of p.flags) {
    if (flag === "speaks Dutch") continue;
    if (flag === "same family name as another guest") {
      const twin = others.find((o) => o.p.id !== p.id && o.p.flags.includes(flag) && o.p.name.split(" ").at(-1) === p.name.split(" ").at(-1));
      if (twin) out.push({ short: `Same family name as line ${twin.n}.`, long: `Same family name as ${full(twin.p)}, line ${twin.n}. I found no page that says whether they are related.` });
    } else if (flag === "moved in 2026") out.push({ short: "Changed jobs in 2026.", long: "Changed jobs in 2026. An older address will be wrong.", sure: true });
    else out.push({ short: `${cap(flag.replace("outspoken ", "").replace("the host's", "our"))}, no source.`, long: `${cap(flag.replace("the host's", "our"))}. I have no page for this. Check it before you use it.` });
  }
  const last = lastTime(p);
  if (last?.outcome === "declined") out.push({ short: "Sent regrets last time.", long: `Sent regrets for “${last.event}” in ${month(last.date)}. I do not know why.` });
  if (last?.outcome === "no answer") out.push({ short: "Did not answer last time.", long: `Never answered the invitation to “${last.event}” in ${month(last.date)}.` });
  if (p.facts.some((f) => f.state === "not confirmed" && f.source)) out.push({ short: "One fact not confirmed.", long: "" });
  return out;
}

export function past(p) {
  const came = p.history.filter((h) => h.outcome === "came" || h.outcome === "spoke");
  if (!came.length) return "";
  const last = came.map((h) => h.date).sort().at(-1);
  return `Our guest ${came.length === 1 ? "once" : came.length === 2 ? "twice" : `${count(came.length)} times`}, ${came.length === 1 ? "in" : "last in"} ${month(last)}.`;
}
