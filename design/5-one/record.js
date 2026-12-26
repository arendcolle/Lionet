// What the office already knows about a person. The wall, the contact sheet, the letters and the print all read it here.
import { capital, month, sum } from "./words.js";

const LONG = { came: "Came to", spoke: "Spoke at", declined: "Sent regrets for", "no answer": "Did not answer for" };
const SHORT = { came: "Came in", spoke: "Spoke in", declined: "Sent regrets in", "no answer": "Did not answer in" };
const TWIN = "same family name as another guest";

export const past = (h) => `${LONG[h.outcome]} the ${h.event.charAt(0).toLowerCase()}${h.event.slice(1)}, ${month(h.date)}`;

// The whole history in one line, by outcome: "Came in May 2025. Sent regrets in November 2024."
export function history(p) {
  const months = (outcome) => p.history.filter((h) => h.outcome === outcome).map((h) => h.date).sort().map(month);
  return Object.keys(SHORT).filter((outcome) => months(outcome).length).map((outcome) => `${SHORT[outcome]} ${sum(months(outcome))}`).join(". ") || "Has not been at your events";
}

// The guest with the same family name, when that person is on the list too.
export const twin = (data, s, p) => p.flags.includes(TWIN) && data.people.find((x) => x.id !== p.id && x.name.split(" ").at(-1) === p.name.split(" ").at(-1) && s.people[x.id]?.mark === "invited");

export function cautions(data, s, p) {
  const other = twin(data, s, p);
  return [
    ...p.flags.filter((f) => f !== TWIN && f !== "speaks Dutch").map(capital),
    ...(other ? [`Same family name as ${other.name}, who is on the list`] : []),
  ];
}

// What someone should know before they invite this person.
export const warnings = (data, s, p) => [...p.history.filter((h) => ["declined", "no answer"].includes(h.outcome)).map(past), ...cautions(data, s, p)];

// What colleagues wrote: their own note, or else the remark in the office's list.
export function notes(data, p) {
  if (p.known) return [{ who: data.colleague[p.known.by].name, since: p.known.since, note: p.known.note }];
  const row = data.old_list_check.find((r) => r.state !== "duplicate" && data.old_list.find((o) => o.row === r.row && (o.name === p.name || r.now === p.name)));
  const remark = data.old_list.find((o) => o.row === row?.row)?.remark;
  return remark ? [{ note: remark }] : [];
}
