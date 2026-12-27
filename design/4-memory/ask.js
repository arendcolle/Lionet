// The ask line: which handles and which names the typed words mean.
const SKIP = new Set("a all an and at by did everybody everyone for from guest guests has have how in is knew know knows me my of on only or our people person show that the their them they this to us was we were what when which who whom with".split(" "));

export const tokens = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter((t) => t && !SKIP.has(t));
export const hit = (typed, word) => word.startsWith(typed) || (word.length > 3 && typed.startsWith(word));

export function read(text, { options, people, says, one }) {
  let left = tokens(text);
  if (!left.length) return { q: [], lost: text.trim() ? [text.trim()] : [] };
  const caught = (o) => left.filter((t) => o.words.some((w) => hit(t, w)));
  // A full name wins from a handle that catches only a part of it.
  const named = (words) => { const found = people.filter((p) => says(p, words)); return found.length === 1 ? [`card:${found[0].id}`] : found.length ? [`word:${words.join(" ")}`] : null; };
  if (!options.some((o) => caught(o).length === left.length) && named(left)) return { q: named(left), lost: [] };
  const q = [];
  while (left.length) {
    const free = options.filter((o) => !one.some((g) => o.key.startsWith(`${g}:`) && q.some((k) => k.startsWith(`${g}:`))));
    const best = free.toSorted((a, b) => caught(b).length - caught(a).length)[0];
    if (!best || !caught(best).length) break;
    q.push(best.key);
    left = left.filter((t) => !caught(best).includes(t));
  }
  if (left.length && people.some((p) => says(p, left))) return { q: [...q, `word:${left.join(" ")}`], lost: [] };
  return { q, lost: left };
}
