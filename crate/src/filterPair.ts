import type {Activity} from './activity'
import {inView,type Area} from './area.ts'
import {normalizeQuery} from './discovery.ts'
import type {Person} from './people'
import type {Depth} from './searchDepth'
import {combine,samePerson,type SearchCache} from './searchCache.ts'

export type SingleFilter={text:string,people:Person[],activity:Activity[]}
export const filterKey=(text:string,only:boolean)=>JSON.stringify([only?'filter':'search',text])

// Compare independent results, before the cache adds discoveries from narrower searches.
export function overlap(a:Person[],b:Person[]){
 const matches:Person[]=[]
 for(const person of a){
  if(person.status==='conflicting')continue
  const other=b.filter(p=>samePerson(p,person))
  if(other.length!==1||other[0].status==='conflicting')continue
  if(a.filter(p=>samePerson(p,other[0])).length!==1)continue
  const [merged]=combine([person],other)
  // Each verdict belongs to a different question. Check the joint claim separately.
  matches.push({...merged,reason:undefined,status:undefined,note:undefined,
   evidence:merged.evidence.filter(e=>e.field!=='verification')})
 }
 return matches
}

type Options={
 depth?:Depth,
 criteria:string[],only:boolean,area?:Area,signal:AbortSignal,cache:SearchCache,logs:Map<string,Activity[]>,
 load:(text:string)=>Promise<SingleFilter>
}
export async function prepareFilters({criteria,only,area,signal,cache,logs,load,depth}:Options){
 if(criteria.length!==2||normalizeQuery(criteria[0])===normalizeQuery(criteria[1]))return
 const results=await Promise.allSettled(criteria.map(async text=>{
  const key=filterKey(text,only)
  const saved=cache.direct(key,area,depth)
  if(saved)return {text,people:inView(saved,area),activity:logs.get(key)??[]}
  const result=await load(text)
  return {...result,people:inView(result.people,area)}
 }))
 if(signal.aborted)return
 const singles=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[])
 return {singles,common:singles.length===2?overlap(singles[0].people,singles[1].people):[]}
}

export function saveFilters(singles:SingleFilter[],only:boolean,area:Area|undefined,cache:SearchCache,logs:Map<string,Activity[]>,depth?:Depth){
 for(const {text,people,activity} of singles){
  const key=filterKey(text,only)
  if(!cache.direct(key,area,depth))cache.remember(key,[text],people,area,depth)
  logs.set(key,activity)
 }
}
