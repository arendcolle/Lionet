import {employmentOf,position} from './employment.ts'
import {norm,stateNames,codes} from './places.ts'
import type {Person,Source} from './people'

// Make related fields searchable without indexing contacts or earlier verdicts.
// Expand from a specialty to a broader field, never in the opposite direction.
const topics:[RegExp,string][]=[
 [/\b(?:bioprocess(?:ing|es)?|biomanufacturing|biopharma\w*|bioreactors?|biotech(?:nology)?)\b/,'biotech'],
 [/\b(?:machine learning|deep learning|artificial intelligence)\b/,'ai'],
 [/\b(?:microelectronics|chip design)\b/,'semiconductor'],
 [/\b(?:solar|wind power|energy storage)\b/,'cleantech']
]
const fields=new Set(['role','work','education','belgium','nationality','us','location','bio','name','reason','verification'])
export function professionalFacts(p:Person){
 return [...(p.profile?.matched?p.profile.facts:[]),...p.evidence].filter(f=>fields.has(f.field))
}
const factText=(f:Source)=>[f.value,f.quote].filter(Boolean).join(' ')
const canonical=(text:string)=>norm(text)
 .replace(/\bbio (tech|process|manufacturing)/g,'bio$1')
 .replace(/\bbiotechnology\b/g,'biotech').replace(/\bbioprocessing\b/g,'bioprocess')
 .replace(/\bartificial intelligence\b/g,'ai')
 .replace(/\b(engineer|scientist|researcher|founder|intern|fellow|semiconductor)s\b/g,'$1')
const states=new Map(stateNames.map((name,i)=>[norm(name),codes[i].toLowerCase()]))
const statePattern=new RegExp('\\b('+[...states.keys()].sort((a,b)=>b.length-a.length).join('|')+')\\b','g')
const stateCodes=(text:string)=>text.replace(statePattern,name=>'state_'+states.get(name))
const ignored=new Set('find me show list people persons someone who working work works based living live from in the at with a for and of to is are connection connections'.split(' '))
const belgian=/\b(?:belgians?|belgium|flemish|flanders|vlamingen|belgie)\b/g
const ties=/\b(?:belgian|belgium|flemish|flanders|baef|belgie|ku leuven|ghent university|ugent|uclouvain|vrije universiteit brussel)\b/

// A local candidate is a lead for verification. Leave complex predicates to
// discovery rather than interpreting a negative or a date as a bag of words.
export function profileMatcher(criteria:string[]){
 const raw=criteria.join(' ')
 if(/\b(?:not|without|except|exclude|excluding|before|after|former|or|co-?authors?|\d{4})\b|(?:^|\s)-\w/i.test(raw))return
 const query=stateCodes(canonical(raw))
 const connection=query.search(belgian)>=0
 const tokens=query.replace(belgian,' ').split(/ +/).filter(t=>t&&!ignored.has(t))
 const stateToken=(t:string)=>t.startsWith('state_')||codes.includes(t.toUpperCase())
 const places=tokens.filter(stateToken).map(t=>t.replace(/^state_/,''))
 const terms=tokens.filter(t=>!stateToken(t))
 if(!terms.length||(!connection&&!places.length&&terms.length===1&&!topics.some(([rx])=>rx.test(terms[0]))))return
 return (p:Person)=>{
  const facts=professionalFacts(p)
  const location=norm(facts.find(f=>f.field==='location')?.value||p.location||'')
  // A university or fellowship can be a lead when the current city is unknown.
  // Never overwrite a current location or move the person's pin.
  const specific=location&&!/^(?:united states|usa|us)$/.test(location)
  const place=specific?location:norm(facts.filter(f=>['location','us','education','work'].includes(f.field)).map(factText).join(' '))
  const locationWords=stateCodes(place).split(' ')
  if(!places.every(code=>locationWords.includes('state_'+code)||specific&&locationWords.includes(code)))return false
  const role=position(p)||(employmentOf(p)?.status==='unknown'?p.role:'')
  if(/\bwork(?:s|ing)?\b/i.test(raw)&&!role&&!facts.some(f=>['work','role'].includes(f.field)))return false
  const text=canonical([role,p.bio,...facts.map(factText)].filter(Boolean).join(' '))
  if(connection){
   if(!facts.some(f=>f.field==='belgium'&&factText(f))&&!ties.test(text))return false
   if(/\b(?:no|unverified|without) (?:known |confirmed )?(?:belgian|flemish) (?:link|tie|connection)/.test(text))return false
  }
  const words=new Set(text.split(' '))
  for(const [rx,topic] of topics)if(rx.test(text))words.add(topic)
  return terms.every(t=>words.has(t))
 }
}
