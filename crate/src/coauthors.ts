import type {Person} from './people'
import type {Report} from './activity'
import {combine} from './searchCache.ts'
import {merge,normalizeQuery,ranking} from './discovery.ts'

type CheckBatch=(people:Person[])=>Promise<{checked:Person[],warning?:string}>
type Options={
 requireBelgium:boolean,signal:AbortSignal,report:Report,
 discover:()=>Promise<Person[]>,verify:CheckBatch,
 saved:Person[],show:(matches:Person[])=>void
}

// Only the publication lookup can nominate candidates. Neither a broad network
// match nor an older unverified search can add people to the checked list.
export async function searchCoauthors(options:Options){
 const {requireBelgium,signal,report,discover,verify,show}=options
 function eligible(p:Person){
  return p.coauthorOf&&['confirmed','self-reported'].includes(p.status||'')&&
   (!requireBelgium||p.evidence.some(e=>e.field==='belgium'&&e.url&&e.quote&&e.value))
 }
 const previous=options.saved.filter(eligible)
 if(previous.length)show(previous)
 report({kind:'check',label:'Reading paper author lists'})
 let roster:Person[]
 try{roster=await discover()}
 catch(error){
  signal.throwIfAborted()
  if(!previous.length)throw error
  return {people:previous,warning:'Paper search failed. Showing previous matches.'}
 }
 signal.throwIfAborted()
 const count=roster.length
 report({kind:'check',label:count+' coauthor'+(count===1?'':'s')+' found'})
 const matches:Person[]=[]
 let warning:string|undefined
 let failed=0
 // Native web search allows eight actions per request. Leave room for follow-up
 // sources and check the full roster, including people outside the top five.
 for(let i=0;i<count;i+=6){
  signal.throwIfAborted()
  const batch=roster.slice(i,i+6)
  const label=requireBelgium?'Checking Belgian connections':'Checking coauthors'
  report({kind:'check',label:label+' · '+(i+1)+'–'+(i+batch.length)+' of '+count})
  try{
   const result=await verify(batch)
   signal.throwIfAborted()
   warning=result.warning||warning
   matches.push(...result.checked.filter(eligible))
   if(matches.length)show(combine(matches,previous))
  }catch{
   signal.throwIfAborted()
   failed+=batch.length
  }
 }
 if(failed)warning='Could not check '+failed+' of '+count+' coauthors.'
 const people=combine(matches,previous)
 report({kind:'check',label:people.length+(requireBelgium?' with a Belgian connection':' matching coauthors')})
 return {people:ranking('',people).rank(people),warning}
}

export function attachContacts(people:Person[],contacts:Person[]){
 const byName=new Map<string,Person[]>()
 for(const p of contacts){
  const key=normalizeQuery(p.name)
  const list=byName.get(key)||[]
  list.push(p);byName.set(key,list)
 }
 return people.map(p=>{
  if(p.network)return p
  const candidates=byName.get(normalizeQuery(p.name))||[]
  const rows=merge(candidates,[p])
  return rows.length===candidates.length?rows.find(r=>r.coauthorOf)??p:p
 })
}
