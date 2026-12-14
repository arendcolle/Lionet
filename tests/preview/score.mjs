// The expected identity and roster are scoring inputs. Never send them to discovery.
const normalize = name => name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')

export function grade(test, people, steps) {
  const names = people.map(p => normalize(p.name))
  const rank = names.indexOf(normalize(test.expected)) + 1 || null
  const queries = steps.filter(s => s.kind === 'query').length
  const cited = people.length > 0 && people.every(p => p.evidence.some(e =>
    URL.canParse(e.url) && ['https:', 'http:'].includes(new URL(e.url).protocol) && e.quote.trim()))
  const roster = (test.roster || []).map(normalize)
  const recovered = roster.filter(name => names.includes(name)).length
  const extras = roster.length ? names.filter(name => !roster.includes(name)).length : undefined
  const pass = !!rank && rank <= (test.maxRank ?? 10) && cited && queries > 0 &&
    recovered === roster.length && !extras && new Set(names).size === names.length
  return {queries, count: names.length, rank, cited, recovered, extras, pass}
}

// Reserve before each request. This client-side check uses reported charges, so a
// separate provider key limit is appropriate for enforcing a hard billing ceiling.
export function mayStart(spent) {
  return Number.isFinite(spent) && spent >= 0 && spent + 1.50 <= 2
}
