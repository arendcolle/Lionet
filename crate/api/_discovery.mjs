export function discoveryInstructions(query){
 const term=query.normalize('NFC').trim()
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
