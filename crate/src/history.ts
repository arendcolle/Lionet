import {inside,inView} from './area.ts'
import type {Area} from './area'
import type {Person,ProfileCheck} from './people'
import type {Activity} from './activity'
import {criteriaOf,plan,type Step} from './filters.ts'
import {combine,samePerson,SearchCache} from './searchCache.ts'
import {nameMatcher,normalizeQuery} from './discovery.ts'

type Finding=Pick<Person,'id'|'coauthorOf'|'reason'|'status'|'note'|'evidence'|'profile'>
export type PastSearch={
 findings?:Finding[],
 area?:Area,count?:number,id:string,group:string,at:number,steps:Step[],view:'list'|'map',networkOnly:boolean,
 people:(Person|string)[],order?:string[],activity:Activity[]
}
export const storageKey=(user?:string)=>'lionet.searches.v1.'+(user||'guest')
export const snapshot=(people:Person[])=>people.map(p=>p.network?p.id:p)

// Network profiles stay behind the account check. Only keep the public web findings.
export function resultSnapshot(people:Person[]){
 const findings:Finding[]=[]
 for(const p of people){
  if(!p.network)continue
  const evidence=p.evidence.filter(e=>e.url&&e.quote&&(['name','reason','verification','role','location'].includes(e.field)||e.value&&e.level==='sourced'))
   .map(({field,url,quote,value,level})=>({field,url,quote,...(value?{value,level}:{})}))
  if(evidence.length||p.profile) findings.push({id:p.id,...(p.coauthorOf?{coauthorOf:p.coauthorOf}:{}),profile:p.profile,reason:p.reason,status:p.status,note:p.note,evidence})
 }
 return {people:snapshot(people),findings}
}

export function searchKeys(steps:Step[],networkOnly:boolean){
 const actions=plan(steps,networkOnly)
 const keys=actions.map(a=>JSON.stringify([a.mode,a.text]))
 return {root:keys[0],full:keys.join('')}
}

export function rememberSearch(history:PastSearch[],entry:PastSearch){
 return [entry,...history.filter(s=>s.id!==entry.id)]
}

export function resultNames(entry:PastSearch){
 const visible=entry.people.filter((p):p is Person=>typeof p!=='string'&&(!entry.area||!!p.point&&inside(entry.area,p.point)))
 const order=new Map(entry.order?.map((id,i)=>[id,i]))
 if(order.size)visible.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity))
 return visible.slice(0,3).map(p=>p.name).join(', ')
}

export function readHistory(key:string):PastSearch[]{
 try{
  const items=JSON.parse(localStorage.getItem(key)||'[]')
  if(!Array.isArray(items))return []
  return items.filter(s=>s&&typeof s.id==='string'&&typeof s.group==='string'&&Number.isFinite(s.at)
   &&Array.isArray(s.steps)&&s.steps.every((t:Step)=>t&&typeof t.text==='string'&&Number.isInteger(t.id)&&['search','filter','sort'].includes(t.mode))
   &&criteriaOf(s.steps).length&&Array.isArray(s.people)&&s.people.every((p:Person|string)=>typeof p==='string'||(p&&p.network===false&&typeof p.name==='string'&&Array.isArray(p.evidence)))
   &&(!s.findings||Array.isArray(s.findings)&&s.findings.every((f:Finding)=>f&&typeof f.id==='string'&&Array.isArray(f.evidence)))
   &&Array.isArray(s.activity)&&(!s.order||Array.isArray(s.order)))
 }catch{return []}
}

export function writeHistory(key:string,history:PastSearch[]){
 if(!history.length)localStorage.removeItem(key)
 else localStorage.setItem(key,JSON.stringify(history))
}

function snapshotRows(entry:PastSearch,byId:Map<string,Person>){
 const findings=new Map(entry.findings?.map(f=>[f.id,f]))
 return entry.people.map(p=>{
  if(typeof p!=='string')return p
  const current=byId.get(p),match=findings.get(p)
  if(!current||!match)return current
  const {reason,status,note,evidence,profile}=match
  return {...current,...(match.coauthorOf?{coauthorOf:match.coauthorOf}:{}),reason,status,note,profile:profile??current.profile,evidence:[...current.evidence,...evidence]}
 }).filter((p):p is Person=>!!p)
}

const criteriaKey=(terms:string[])=>JSON.stringify(terms.map(normalizeQuery).sort())

// Derive labels for the run being viewed. Reopening history must compare only
// against earlier runs, never against later searches or the run itself.
export function markResults(rows:Person[],history:PastSearch[],network:Person[],steps:Step[],runId:string){
 const criteria=criteriaOf(steps)
 if(!criteria.length||!rows.length)return rows
 const key=criteriaKey(criteria)
 const current=history.find(s=>s.id===runId)
 const prior=history.filter(s=>s.id!==runId&&(!current||s.at<current.at)&&criteriaKey(criteriaOf(s.steps))===key)
 if(!prior.length)return rows.map(p=>p.network?{...p,resultMark:'network' as const}:p)
 const byId=new Map(network.map(p=>[p.id,p]))
 const seen=prior.flatMap(s=>inView(snapshotRows(s,byId),s.area))
 const ids=new Set(prior.flatMap(s=>s.people.filter((p):p is string=>typeof p==='string')))
 return rows.map(p=>ids.has(p.id)||seen.some(old=>samePerson(old,p))?p:{...p,resultMark:'new' as const})
}

// The sidebar shows three runs. Search the entire account's history, including
// older successful runs when the latest attempt returned zero people.
export function savedMatches(history:PastSearch[],criteria:string[],network:Person[],area?:Area){
 if(!criteria.length)return []
 const byId=new Map(network.map(p=>[p.id,p]))
 const wanted=criteriaKey(criteria),matches=nameMatcher(criteria.join(' '))
 const same:Person[]=[],named:Person[]=[]
 for(const entry of history){
  const repeat=criteriaKey(criteriaOf(entry.steps))===wanted
  for(const p of inView(inView(snapshotRows(entry,byId),entry.area),area)){
   if(repeat)same.push(p)
   else if(matches(p)){
    // A verification verdict for a different question doesn't apply here.
    named.push({...p,reason:undefined,status:undefined,note:undefined,
     evidence:p.evidence.filter(e=>e.field!=='reason'&&e.field!=='verification')})
   }
  }
 }
 return combine([], [...same,...named])
}

export function restoreSearch(entry:PastSearch,history:PastSearch[],network:Person[]){
 const byId=new Map(network.map(p=>[p.id,p]))
 const cache=new SearchCache(),logs=new Map<string,Activity[]>()
 const criteria=criteriaOf(entry.steps)
 // Seed broader views so removing a restored chip can reuse earlier results.
 for(const s of [entry,...history]){
  if(s.at>entry.at||s.group!==entry.group||s.networkOnly!==entry.networkOnly)continue
  const terms=criteriaOf(s.steps)
  if(!terms.every(t=>criteria.includes(t)))continue
  const {root}=searchKeys(s.steps,s.networkOnly)
  if(logs.has(root))continue
  const people=snapshotRows(s,byId)
  cache.remember(root,terms,people)
  logs.set(root,s.activity)
 }
 const {root,full}=searchKeys(entry.steps,entry.networkOnly)
 let rows=cache.get(root)||[]
 if(entry.order){
  const rank=new Map(entry.order.map((id,index)=>[id,index]))
  rows=[...rows].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
  cache.sort(full,rows)
 }
 return {cache,logs,root,rows}
}

// Restore each saved run independently so later refinements cannot change its list.
export function recentGroups(history:PastSearch[],network:Person[],activeRun:string,area?:Area){
 return history.slice(0,3).filter(entry=>entry.id!==activeRun).map(entry=>{
  const {rows}=restoreSearch(entry,[],network)
  const people=inView(inView(rows,entry.area),area)
  const label=criteriaOf(entry.steps).join(' + ')+(entry.area?' · Map area':'')
  return {entry,label,people}
 }).filter(group=>group.people.length)
}

export function saveCheck(history:PastSearch[],id:string,profile:ProfileCheck){
 return history.map(s=>{
  if(s.people.includes(id)){
   const findings=s.findings||[]
   const prior=findings.find(f=>f.id===id)
   if(prior?.profile)return s
   return {...s,findings:[...findings.filter(f=>f.id!==id),{id,evidence:[],...prior,profile}]}
  }
  if(!s.people.some(p=>typeof p!=='string'&&p.id===id&&!p.profile))return s
  return {...s,people:s.people.map(p=>typeof p!=='string'&&p.id===id?{...p,profile}:p)}
 })
}
