import {filterKey} from './filterPair.ts'
import {latest} from './employment.ts'
import {inside,inView} from './area.ts'
import type {Area} from './area'
import type {Person,ProfileCheck} from './people'
import type {Activity} from './activity'
import type {Depth} from './searchDepth'
import {criteriaOf,plan,type Step} from './filters.ts'
import {combine,samePerson,SearchCache} from './searchCache.ts'
import {nameMatcher,normalizeQuery} from './discovery.ts'
import {profileMatcher} from './profileMatch.ts'

type Finding=Pick<Person,'id'|'employment'|'coauthorOf'|'reason'|'status'|'note'|'evidence'|'profile'>
type SavedFilter={text:string,people:(Person|string)[],findings?:Finding[],activity:Activity[]}
export type PastSearch={
 depth?:Depth,
 parentId?:string|null,place?:string,
 filters?:SavedFilter[],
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
  if(evidence.length||p.profile||p.employment) findings.push({id:p.id,...(p.employment?{employment:p.employment}:{}),...(p.coauthorOf?{coauthorOf:p.coauthorOf}:{}),profile:p.profile,reason:p.reason,status:p.status,note:p.note,evidence})
 }
 return {people:snapshot(people),findings}
}

// Reproject saved public results before filtering them to a map area.
// Network references are resolved separately against the current account.
export function locateHistory(saved:PastSearch[],locate:(p:Person)=>Person){
 return saved.map(entry=>{
  const people=entry.people.map(p=>typeof p==='string'?p:locate(p))
  if(people.every((p,i)=>entry.people[i]===p))return entry
  const count=entry.area&&people.every(p=>typeof p!=='string')?inView(people,entry.area).length:entry.count
  return {...entry,people,count}
 })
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

function snapshotRows(entry:Pick<PastSearch,'people'|'findings'>,byId:Map<string,Person>){
 const findings=new Map(entry.findings?.map(f=>[f.id,f]))
 return entry.people.map(p=>{
  if(typeof p!=='string')return p
  const current=byId.get(p),match=findings.get(p)
  if(!current||!match)return current
  const {reason,status,note,evidence,profile}=match
  return {...current,...(match.employment?{employment:latest(match.employment,current.employment)}:{}),...(match.coauthorOf?{coauthorOf:match.coauthorOf}:{}),reason,status,note,profile:latest(profile,current.profile),evidence:[...current.evidence,...evidence]}
 }).filter((p):p is Person=>!!p)
}

const criteriaKey=(terms:string[])=>JSON.stringify(terms.map(normalizeQuery).sort())

function bounds(area?:Area){
 return area?[area.north,area.south,area.east,area.west].join(','):''
}

export function searchLabel(entry:PastSearch){
 return [criteriaOf(entry.steps).join(' + '),entry.area&&(entry.place||'Map area'),entry.networkOnly&&'Network']
  .filter(Boolean).join(' · ')
}

function changes(entry:PastSearch,previous?:PastSearch){
 const notes:string[]=[]
 const terms=criteriaOf(entry.steps).map(normalizeQuery)
 const off=entry.steps.filter(s=>!s.active&&s.mode!=='sort').map(s=>s.text)
 if(previous){
  const old=criteriaOf(previous.steps)
  const before=old.map(normalizeQuery)
  const removed=old.filter(text=>!terms.includes(normalizeQuery(text))&&!off.includes(text))
  const added=terms.some(text=>!before.includes(text))
  if(removed.length)notes.push(added?'Previously '+old.join(' + '):'Removed '+removed.join(' + '))
  if(previous.area&&!entry.area)notes.push('Removed '+(previous.place||'map area'))
  else if(previous.area&&bounds(entry.area)!==bounds(previous.area))notes.push('Map area changed')
 }
 if(off.length)notes.push('Off · '+off.join(' + '))
 const sort=entry.steps.filter(s=>s.active&&s.mode==='sort').map(s=>s.text)
 if(sort.length)notes.push('Sorted by '+sort.join(', '))
 return notes.join(' · ')
}

export function historyContext(history:PastSearch[]){
 const byId=new Map(history.map(s=>[s.id,s]))
 const last=new Map<string,PastSearch>()
 const notes=new Map<string,string>()
 const firstSeen=new Map<string,PastSearch>()
 for(const entry of [...history].sort((a,b)=>a.at-b.at)){
  // Older snapshots only recorded the search session. Never compare adjacent unrelated runs.
  const prior=entry.parentId===undefined?last.get(entry.group):entry.parentId?byId.get(entry.parentId):undefined
  notes.set(entry.id,changes(entry,prior?.group===entry.group?prior:undefined))
  last.set(entry.group,entry)
  // Each fresh web discovery gets a UUID. Only a reused result keeps that exact ID.
  // Shared network IDs can be retrieved independently under many different filters.
  for(const p of entry.people){
   if(typeof p!=='string'&&!p.network&&!firstSeen.has(p.id))firstSeen.set(p.id,entry)
  }
 }
 function origin(p:Person,steps:Step[],area?:Area){
  const source=firstSeen.get(p.id)
  if(!source||p.network)return
  if(criteriaKey(criteriaOf(steps))===criteriaKey(criteriaOf(source.steps))){
   if(bounds(source.area)===bounds(area))return
   if(source.area&&area&&!source.place)return 'earlier map area'
  }
  return searchLabel(source)
 }
 return {notes,origin}
}

// Derive labels for the run being viewed. Reopening history must compare only
// against earlier runs, never against later searches or the run itself.
export function markResults(rows:Person[],history:PastSearch[],network:Person[],steps:Step[],runId:string,scope?:{area?:Area,networkOnly:boolean}){
 const criteria=criteriaOf(steps)
 if(!criteria.length||!rows.length)return rows
 const key=criteriaKey(criteria)
 const current=history.find(s=>s.id===runId)
 const target=scope??current
 const prior=history.filter(s=>s.id!==runId&&(!current||s.at<current.at)
  &&!!s.networkOnly===!!target?.networkOnly&&bounds(s.area)===bounds(target?.area)
  &&criteriaKey(criteriaOf(s.steps))===key)
 if(!prior.length)return rows
 const byId=new Map(network.map(p=>[p.id,p]))
 const seen=prior.flatMap(s=>inView(snapshotRows(s,byId),s.area))
 const ids=new Set(prior.flatMap(s=>s.people.filter((p):p is string=>typeof p==='string')))
 return rows.map(p=>ids.has(p.id)||seen.some(old=>samePerson(old,p))?p:{...p,resultMark:'new' as const})
}

// Search the entire account's history, including
// older successful runs when the latest attempt returned zero people.
export function savedMatches(history:PastSearch[],criteria:string[],network:Person[],area?:Area){
 if(!criteria.length)return []
 const byId=new Map(network.map(p=>[p.id,p]))
 const wanted=criteriaKey(criteria),matches=nameMatcher(criteria.join(' '))
 const related=profileMatcher(criteria)
 const same:Person[]=[],named:Person[]=[],leads:Person[]=[]
 for(const run of history){
  // A prepared filter can hold matches absent from the final intersection.
  for(const entry of [run,...(run.filters||[])]){
   const repeat=criteriaKey('steps' in entry?criteriaOf(entry.steps):[entry.text])===wanted
   for(const p of inView(inView(snapshotRows(entry,byId),run.area),area)){
    if(repeat)same.push(p)
    else if(matches(p)){
     // A verification verdict for a different question doesn't apply here.
     named.push({...p,reason:undefined,status:undefined,note:undefined,
      evidence:p.evidence.filter(e=>e.field!=='reason'&&e.field!=='verification')})
    }else if(related&&p.status!=='conflicting'&&related(p)){
     // Keep the underlying public excerpts for the new check, not the old verdict.
     leads.push({...p,reason:undefined,status:undefined,coauthorOf:undefined,
      note:p.location?undefined:'Current location unverified.',
      evidence:p.evidence.filter(e=>e.field!=='verification')})
    }
   }
  }
 }
 return combine([], [...same,...named,...leads])
}

export function restoreSearch(entry:PastSearch,history:PastSearch[],network:Person[]){
 const byId=new Map(network.map(p=>[p.id,p]))
 const cache=new SearchCache(),logs=new Map<string,Activity[]>()
 const criteria=criteriaOf(entry.steps)
 // Prepared views belong to this run, without creating extra search history rows.
 for(const filter of entry.filters||[]){
  if(!criteria.includes(filter.text))continue
  const key=filterKey(filter.text,entry.networkOnly)
  cache.remember(key,[filter.text],snapshotRows(filter,byId),entry.area,entry.depth)
  logs.set(key,filter.activity)
 }
 // Seed broader views so removing a restored chip can reuse earlier results.
 for(const s of [entry,...history]){
  if(s.at>entry.at||s.group!==entry.group||s.networkOnly!==entry.networkOnly)continue
  const terms=criteriaOf(s.steps)
  if(!terms.every(t=>criteria.includes(t)))continue
  const {root}=searchKeys(s.steps,s.networkOnly)
  if(logs.has(root))continue
  const people=snapshotRows(s,byId)
  cache.remember(root,terms,people,s.area,s.depth)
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

export const recentPageSize=3

// Count only visible older groups. The current search already has its own rows.
export function recentPage(history:PastSearch[],network:Person[],activeRun:string,area?:Area,limit=recentPageSize){
 const groups:{entry:PastSearch,label:string,people:Person[]}[]=[]
 const byId=new Map(network.map(p=>[p.id,p]))
 const capacity=limit-Number(history.slice(0,recentPageSize).some(s=>s.id===activeRun))
 for(const entry of history){
  if(entry.id===activeRun)continue
  const people=inView(inView(snapshotRows(entry,byId),entry.area),area)
  if(!people.length)continue
  if(groups.length===capacity)return {groups,hasMore:true}
  if(entry.order){
   const rank=new Map(entry.order.map((id,index)=>[id,index]))
   people.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
  }
  const label=searchLabel(entry)
  groups.push({entry,label,people})
 }
 return {groups,hasMore:false}
}

export function recentGroups(history:PastSearch[],network:Person[],activeRun:string,area?:Area){
 return recentPage(history,network,activeRun,area).groups
}

export function saveCheck(history:PastSearch[],id:string,profile:ProfileCheck){
 return history.map(s=>{
  if(s.people.includes(id)){
   const findings=s.findings||[]
   const prior=findings.find(f=>f.id===id)
   if(prior?.profile&&prior.profile.checkedAt>=profile.checkedAt)return s
   return {...s,findings:[...findings.filter(f=>f.id!==id),{id,evidence:[],...prior,profile}]}
  }
  const needsUpdate=(p:Person|string):p is Person=>typeof p!=='string'&&p.id===id&&(!p.profile||p.profile.checkedAt<profile.checkedAt)
  if(!s.people.some(needsUpdate))return s
  return {...s,people:s.people.map(p=>needsUpdate(p)?{...p,profile}:p)}
 })
}
