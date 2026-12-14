import {identifies} from './_profile.mjs'

const relationship=/\b(?:co[\s‐‑-]*author(?:s|ed|ing|ship)?|co[\s‐‑-]*(?:wrote|written|writers?)|(?:published|wrote papers) (?:together )?with)\b/i
const belgian=/\b(?:belgians?|belgain|belgium|belgie|flanders|flemish|vlaanderen|vlaams(?:e)?)\b/iu

export function coauthorPlan(query){
 const terms=query.split('\nUse the original search.')[0]
 if(!relationship.test(terms))return
 const requireBelgium=belgian.test(terms.replace(/ë/gi,'e'))&&!/(?:without|no|excluding|except|non)[ -]+(?:a |any )?(?:belgi|belga|flemish|flanders)/i.test(terms)
 // Keep the publication constraints, including venue and year, in pass one.
 const papers=terms.split('\n').filter(line=>!line.startsWith('People matching all of these criteria together.'))
  .map(line=>line.replace(/^- /,'')
   .replace(/\b(?:(?:with|having|have|has|from|in|red|and|a|an|any|no|without)\s+)*(?:(?:ties?|connections?|links?|affiliations?)\s+(?:to|with|in)\s+)?(?:belgians?|belgain|belgium|belgi[eë]|flanders|flemish|vlaanderen|vlaamse?)(?:\s+(?:ties?|connections?|links?|affiliations?))?/giu,' ')
   .replace(/\s+/g,' ').replace(/^[ ,.+]+|[ ,.+]+$/g,'').trim())
  .filter(Boolean).join(' ')
 return {papers,requireBelgium}
}

export const papersPrompt=`Build the complete coauthor list from publications. Identify the named researcher from the request, including reversed name order. Return their name as supplied, in given-name-first order. Look up their papers and inspect author lists in proceedings, publisher pages, preprints, and bibliographies. Respect any explicit venue, paper title, or date. Search for the author and publications only. Ignore all other person filters in this pass. Never look for individual backgrounds or use geographic criteria. Distinguish namesakes. Collect every other person on each shared paper. Exclude the named researcher, cited authors, editors, and unrelated people. Merge repeat authors.
Return {"author":"full name of requested researcher","people":[{"name":"full name","reason":"shared paper title, venue, and year","evidence":[{"url":"paper URL","quote":"exact author byline containing BOTH full names"}]}]}. Include one record for every coauthor, even when the same byline supports multiple people. Copy an author byline, never an affiliation list or a references section. Return an empty list if there are no papers.`

const key=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function paperRoster(plan,author,people){
 if(typeof author!=='string')return []
 const name=key(author)
 const tokens=name.split(' ')
 const query=' '+key(plan.papers)+' '
 if(tokens.length<2||![name,[...tokens].reverse().join(' '),[tokens.at(-1),...tokens.slice(0,-1)].join(' ')].some(s=>query.includes(' '+s+' ')))return []
 return people.flatMap(p=>{
  if(key(p.name)===name||!p.reason)return []
  const evidence=p.evidence.filter(e=>identifies(e.quote,author)&&identifies(e.quote,p.name))
   .map(e=>({...e,field:'reason'}))
  return evidence.length?[{...p,coauthorOf:author,evidence}]:[]
 })
}

export function connectionPrompt(plan){
 return `The supplied people are the entire candidate set from shared paper bylines. Check ONLY these coauthors, one by one. Use the byline and paper as identity context. Search by each candidate's full name, then inspect their own academic or professional bio, CV, or institutional profile. Never discover new people or search for the original author's background.
${plan.requireBelgium?'Require a documented personal connection to Belgium or Flanders. Check education, employment, residence, or sustained affiliation. Another author’s affiliation, a talk, a conference location, a surname, or a passing mention does not qualify. A US base is a ranking preference unless explicitly requested.':'Check any additional conditions in the query. Prefer documented US and Belgian ties when available. A missing default tie alone does not disqualify a coauthor. When only coauthorship is requested, the paper byline itself can supply name evidence.'}
Keep the publication constraints and explicit filters. Include every supplied id once. Use confirmed for supported matches, self-reported for personal biographies, unknown for insufficient evidence, and conflicting for contradictions. Identify the person by full name in an exact quote on the same page as their connection. Include the specific evidence for the connection as a fact. Use a separate fact for current city and state if documented. Skip unrelated contact research.
Return {"items":[{"id":0,"status":"confirmed|self-reported|unknown|conflicting","note":"concise evidence for the requested tie","evidence":[{"field":"name","url":"...","quote":"exact excerpt with full name"}],"facts":[{"field":"belgium|us|location","value":"specific connection or location","url":"...","quote":"exact supporting excerpt","level":"sourced|self-reported"}]}]}.`
}

export function checkedCoauthors(plan,items,candidates){
 return items.filter(item=>{
  if(!['confirmed','self-reported'].includes(item.status)||items.filter(i=>i.id===item.id).length!==1)return false
  const p=candidates[item.id]
  if(!p?.evidence.some(e=>e.field==='reason'&&identifies(e.quote,p.name)))return false
  const identity=item.evidence.filter(e=>e.field==='name'&&identifies(e.quote,p.name)&&URL.canParse(e.url))
  if(!identity.length)return false
  if(!plan.requireBelgium)return true
  return item.evidence.some(f=>f.field==='belgium'&&f.value&&
   identity.some(e=>new URL(e.url).href===f.url)&&
   !/\b(?:unverified|unconfirmed|unknown|no evidence|no (?:documented )?(?:belgian |flemish )?(?:connection|tie|link))\b/i.test(f.value))
 })
}
