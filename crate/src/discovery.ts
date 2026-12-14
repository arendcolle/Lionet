import {latest,type Employment} from './employment.ts'
import type {Person} from './people'
import {combine} from './searchCache.ts'

export const normalizeQuery=(text:string)=>text.toLowerCase().normalize('NFC').trim().replace(/\s+/g,' ')
const nameKey=(text:string)=>normalizeQuery(text).normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,'')

// Require complete, consecutive name parts. "Robin" matches "Robin Sample",
// while "Robi", "Robin in LA", and an employer in Robin don't qualify.
export function nameMatcher(query:string){
 const term=nameKey(query)
 return (p:Person)=>!!term&&(' '+nameKey(p.name)+' ').includes(' '+term+' ')
}

// Exact names in the network survive omissions from semantic matching.
export function includeNames(query:string,network:Person[],selected:Person[]){
 const exact=network.filter(nameMatcher(query))
 return Array.from(new Set([...exact,...selected]))
}

// Use the same merge during discovery and after source checks. Keep the
// network identity and contact fields when a public result matches it.
export function merge(network:Person[],fresh:Person[],saved:Person[]=[]){
 const net=combine(network,saved.filter(p=>p.network))
 const web=combine(fresh,saved.filter(p=>!p.network))
 const out=[...net]
 for(const w of web){
  const matches=net.filter(n=>w.networkId?n.id===w.networkId:nameKey(n.name)===nameKey(w.name))
  const n=matches.length===1?matches[0]:undefined
  const same=n&&(w.networkId===n.id||
   (w.location&&nameKey(w.location)===nameKey(n.location))||
   (w.role&&nameKey(w.role)===nameKey(n.role))||
   w.evidence.some(e=>e.url&&[n.website,n.linkedin].includes(e.url)))
  if(!n||!same){out.push(w);continue}
  const i=out.indexOf(n)
  if(i<0){out.push(w);continue}
  const publicSources=w.evidence.filter(e=>e.value||['reason','verification','name','role','location'].includes(e.field))
  out[i]={...n,coauthorOf:w.coauthorOf??n.coauthorOf,profile:latest(n.profile,w.profile),employment:latest(n.employment,w.employment),photo:n.photo||w.photo,
   reason:w.reason??n.reason,status:w.status??n.status,note:w.note??n.note,
   evidence:[...n.evidence,...publicSources]}
 }
 return out
}

type Check={id:number,employment?:Employment,networkId?:string,inNetwork?:boolean,status:string,note:string,evidence:Person['evidence']}
export function checkedPeople(rows:Person[],items:Check[]){
 const byId=new Map<number,Person>()
 for(const item of items){
  const p=rows[item.id]
  if(!p||byId.has(item.id))continue
  const evidence=[...p.evidence]
  for(const source of item.evidence){
   if(!evidence.some(s=>s.field===source.field&&s.url===source.url&&s.quote===source.quote&&s.value===source.value))evidence.push(source)
  }
  byId.set(item.id,{...p,employment:latest(item.employment,p.employment),networkId:item.networkId??p.networkId,inNetwork:item.inNetwork??p.inNetwork,status:item.status,note:item.note,evidence})
 }
 rows.forEach((p,i)=>{if(!byId.has(i))byId.set(i,{...p,status:'unknown'})})
 return [...byId.values()]
}

// Keep the verifier's relevance order inside each confidence level.
export function ranking(query:string,updated:Person[]){
 const term=nameKey(query)
 const byId=new Map(updated.map((p,i)=>[p.id,{p,i}]))
 function tier(p:Person){
  if(term.includes(' ')&&nameKey(p.name)===term)return 0
  if(p.status==='confirmed')return 1
  if(p.status==='conflicting')return 5
  if(p.network||p.status==='self-reported')return 2
  return p.status==='partial'?3:4
 }
 function patch(rows:Person[]){return rows.map(p=>byId.get(p.id)?.p||p)}
 function rank(rows:Person[]){
  return [...rows].sort((a,b)=>tier(a)-tier(b)||(byId.get(a.id)?.i??Infinity)-(byId.get(b.id)?.i??Infinity))
 }
 return {patch,rank}
}
