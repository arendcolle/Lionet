// Loads the event and plays a search. Every design uses this and holds no data of its own.
const options = new URLSearchParams(location.search);

async function read(file) {
  const answer = await fetch(new URL(file, import.meta.url));
  if (!answer.ok) throw new Error(`${file} could not be read (${answer.status})`);
  return answer.json();
}

export async function load() {
  // `?data=panel.json` is the same subject with 40 places, `?data=local.json` a real search that stays out of git.
  let data = await read(options.get("data") || "event.json");
  if (data.people_from) data = { ...(await read(data.people_from)), ...data };
  data.person = Object.fromEntries(data.people.map((p) => [p.id, p]));
  data.colleague = Object.fromEntries(data.colleagues.map((c) => [c.id, c]));
  return data;
}

// Calls onPerson, onProgress and onDone as the search goes on. Returns a function that stops it.
// 165 seconds of searching take 40 on screen, 4 with ?fast and none with ?done.
export function play(data, { onPerson = () => {}, onProgress = () => {}, onDone = () => {} }) {
  const events = [
    ...data.people.map((p) => ({ at: p.found_at, run: () => onPerson(p) })),
    ...data.progress.map((p) => ({ at: p.at, run: () => onProgress(p) })),
  ].sort((a, b) => a.at - b.at);
  if (options.has("done")) {
    events.forEach((e) => e.run());
    onDone();
    return () => {};
  }
  const pace = (options.has("fast") ? 4 : 40) * 1000 / 165;
  const timers = events.map((e) => setTimeout(e.run, e.at * pace));
  timers.push(setTimeout(onDone, 168 * pace));
  return () => timers.forEach(clearTimeout);
}

// The next checked person for the same kind of place whom nobody has decided on yet.
export function next(data, person, taken) {
  const free = (p) => p.kind === person.kind && p.id !== person.id && !taken.has(p.id) && p.verdict !== "no";
  const named = data.people.find((p) => p.replaces === person.id && free(p));
  return named || data.people.filter(free).sort((a, b) => (a.verdict === "yes" ? 0 : 1) - (b.verdict === "yes" ? 0 : 1))[0] || null;
}

// Decisions stay in this browser, per design.
export function memory(design) {
  const key = `lionet-${design}`;
  return {
    read: () => JSON.parse(localStorage.getItem(key) || "{}"),
    write: (value) => localStorage.setItem(key, JSON.stringify(value)),
    clear: () => localStorage.removeItem(key),
  };
}
