// Dates, numbers, names and kinds of places, in Lionet's words.
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SMALL = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

const at = (iso) => new Date(`${iso}T12:00:00Z`);

export const addDays = (iso, n) => new Date(at(iso).getTime() + n * 864e5).toISOString().slice(0, 10);

export const daysBetween = (from, to) => Math.round((at(to) - at(from)) / 864e5);

export function workday(iso, back = false) {
  const day = at(iso).getUTCDay();
  if (day === 6) return addDays(iso, back ? -1 : 2);
  return day === 0 ? addDays(iso, back ? -2 : 1) : iso;
}

export const date = (iso) => `${at(iso).getUTCDate()} ${MONTHS[at(iso).getUTCMonth()]}`;
export const longDate = (iso) => `${date(iso)} ${iso.slice(0, 4)}`;
export const weekday = (iso) => `${DAYS[at(iso).getUTCDay()]} ${date(iso)}`;
export const longWeekday = (iso) => `${weekday(iso)} ${iso.slice(0, 4)}`;
export const month = (iso) => `${MONTHS[at(iso).getUTCMonth()]} ${iso.slice(0, 4)}`;

export function number(n) {
  if (n < 20) return SMALL[n];
  if (n > 99) return String(n);
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${SMALL[n % 10]}` : "");
}

export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const Number_ = (n) => (n === 0 ? "Nobody" : capital(number(n)));
export const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`;
export const sum = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export const surname = (p) => p.name.split(" ").slice(1).join(" ");

// "Editor" is a job and an empty title is unknown: both get the full name.
const spoken = (p) => p.title && p.title !== "Editor";
export const polite = (p) => (spoken(p) ? `${p.title} ${surname(p)}` : p.name);
export const formal = (p) => (spoken(p) ? `${p.title} ${p.name}` : p.name);

const KINDS = {
  port_leader: ["port leader", "port leaders", "No port leader yet."],
  wind_developer: ["wind developer", "wind developers", "No wind developer yet."],
  researcher: ["researcher", "researchers", "No researcher yet."],
  public_official: ["public official", "public officials", "No public official yet."],
  press: ["from the press", "from the press", "Nobody from the press yet."],
  artist_writer: ["artist or writer", "artists or writers", "No artist or writer yet."],
};
export const kindCount = (seat, n) => `${n} ${KINDS[seat.kind]?.[n === 1 ? 0 : 1] ?? seat.label.toLowerCase()}`;
export const nobodyYet = (seat) => KINDS[seat.kind]?.[2] ?? `${seat.label}: nobody yet.`;

const [hour, minutes] = [(t) => Number(t.slice(0, 2)), (t) => t.slice(3)];
export const clock = (t) => `${hour(t) % 12 || 12}${minutes(t) === "00" ? "" : `.${minutes(t)}`} ${hour(t) < 12 ? "a.m." : "p.m."}`;

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const safe = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ENTITIES[c]);
