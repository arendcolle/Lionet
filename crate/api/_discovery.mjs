// These are ways to discover people, never extra conditions for inclusion.
const sectors=[
 [/\b(?:bio[- ]?tech(?:nology)?|biopharma\w*|life sciences?|bioprocess\w*|biomanufacturing)\b/i,'bioprocess engineering','biomanufacturing, process development, therapeutics, and diagnostics'],
 [/\b(?:ai|machine learning|artificial intelligence)\b/i,'machine learning','applied research, data science, and research engineering'],
 [/\b(?:semiconductors?|microelectronics|chip design)\b/i,'microelectronics','chip design, fabrication, and process engineering'],
 [/\b(?:cleantech|clean energy|renewable energy)\b/i,'energy storage','solar, wind, and grid engineering']
]

function sectorPlan(term){
 const sector=sectors.find(([pattern])=>pattern.test(term))
 if(!sector||/\b(?:excluding|except|without|not|only|co-?authors?)\b/i.test(term))return ''
 const [,specialty,related]=sector
 return `For an industry search, cover distinct career stages and specialties in the first search batch. Preserve explicit restrictions, including seniority, employer, geography, and dates.
For a Belgian connection in the US, run these discovery queries first, replacing [place] with the requested location or United States:
"${specialty}" "Belgian American Educational Foundation" [place]
"${specialty}" Belgium [place] LinkedIn BAEF
Also search the original sector broadly, then look for ${related} where relevant. For other regions, use the applicable local programs instead.
Extract the names in public profiles, graduation posts, and fellowship announcements before moving on. Include relevant interns, recent graduates with jobs, specialists, and senior staff. Follow leads from education to industry. A fellowship supports a connection, not citizenship. A degree alone does not establish current employment. Label uncertain dates and roles. Do not require a fellowship or a specific specialty.`
}

export function discoveryInstructions(query){
 const term=query.normalize('NFC').trim()
 const sector=sectorPlan(term)
 if(sector)return sector
 if(!/^\p{L}[\p{L}\p{M}’'-]+$/u.test(term))return ''
 const name=term.charAt(0).toUpperCase()+term.slice(1)
 const searches=[
  name+' Belgium Flanders United States',
  '"'+name+'" Belgian living in USA',
  '"'+name+'" Vlaming in Amerika',
  '"'+name+'" Belgium USA LinkedIn'
 ]
 return `If the single term is a given name, including when it also names a city, start with broad searches such as:
${searches.join('\n')}
Expand beyond these examples using varied phrasing and leads from the results. Extract every plausible person with that given name, including multiple matches per source. Ignore unrelated mentions, place names, and organizations. Leave individual background checks to verification.
For a role, topic, or explicit geographic filter instead, skip these templates and follow the original criteria.`
}

export function discoveryPlan(query,pass,base,papers){
 if(pass==='extended'){
  const extra=papers
   ?'Search conference programs, proceedings, alternate versions, and institutional paper repositories. Keep the original author, date, venue, and byline requirements.'
   :'Look beyond prominent results. Start with official directories, local-language sources, specialist associations, program archives, and participant lists relevant to the request. Try equivalent job titles and field terminology. Follow leads to current primary sources. Keep the same eligibility criteria, map scope, and dates. Distinguish past from current roles.'
  return base+'\n'+extra
 }
 const plan=papers?base:base+'\n'+discoveryInstructions(query)
 return pass==='quick'
  ?plan+'\nPrioritize direct primary sources and high-yield rosters. Use up to three web actions. Return every supported match you discover.'
  :plan
}
