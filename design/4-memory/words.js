// Numbers, dates and the sentence that answers a question put to the drawer.
const ones = ["nobody", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const number = (n) => (n < 20 ? ones[n] : n < 100 ? tens[Math.floor(n / 10)] + (n % 10 ? `-${ones[n % 10]}` : "") : String(n));
export const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
export const count = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`;
export const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${number(n)} times`);

const parts = (date) => (typeof date === "string" ? date.split("-").map(Number) : [date.getFullYear(), date.getMonth() + 1, date.getDate()]);
export const day = (date) => { const [y, m, d] = parts(date); return `${d} ${months[m - 1]} ${y}`; };
export const month = (date) => { const [y, m] = parts(date); return `${months[m - 1]} ${y}`; };
export const monthIndex = (text) => { const [m, y] = text.split(" "); return Number(y) * 12 + months.indexOf(m); };
export const clock = (date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

export const DID = { came: "came", spoke: "spoke", declined: "sent regrets", "no answer": "never answered", asked: "invited", comes: "comes" };

// Turns the pressed handles into what they say about n guests, such as "know only Dries Claes and came in 2025".
export function clauses(keys, n, { colleague, noun }) {
  const of = (group) => keys.filter((k) => k.startsWith(`${group}:`)).map((k) => k.slice(group.length + 1));
  const s = n === 1;
  const [who, did, year, stand] = ["who", "did", "year", "stand"].map(of);
  const years = year.length ? ` in ${list(year.toSorted())}` : "";
  const out = [];
  if (of("word").length) out.push(`${s ? "matches" : "match"} "${of("word").join(" ")}"`);
  if (who.length) out.push(`${s ? "knows" : "know"} only ${list(who.map((id) => colleague[id].name))}`);
  for (const d of did) {
    if (d === "came") out.push(years ? `came${years}` : "came at least once");
    if (d === "declined") out.push(years ? `sent regrets${years}` : `${s ? "has" : "have"} sent regrets`);
    if (d === "no answer") out.push(years ? `did not answer${years}` : "never answered");
    if (d === "new") out.push(`${s ? "is" : "are"} new to us`);
  }
  if (years && !did.some((d) => d !== "new")) out.push(`${s ? "was" : "were"} asked${years}`);
  if (of("event").length) out.push(`${s ? "was" : "were"} asked`);
  for (const w of stand) {
    if (w === "fit") out.push(`${s ? "fits" : "fit"} this ${noun}`);
    if (w === "invite") out.push(`${s ? "is" : "are"} invited to this ${noun}`);
    if (w === "no") out.push(`${s ? "is" : "are"} not asked this time`);
    if (w === "out") out.push(`${s ? "was" : "were"} looked at and not proposed`);
    if (w === "later") out.push(`${s ? "waits" : "wait"} for later`);
  }
  return list(out);
}
