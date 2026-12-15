import {latest} from './employment.ts'
import type {Area} from './area'
import type {Person} from './people'
import type {Depth} from './searchDepth'

type Search={criteria:string[],people:Person[],area?:Area,depth:Depth}
const contains=(all:string[],required:string[])=>required.every(c=>all.includes(c))
const normalize=(s:string)=>s.trim().toLowerCase().normalize('NFC').replace(/\s+/g,' ')
export const nameKey=(s:string)=>normalize(s).normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,'').replace(/(\p{L})[-‐‑](?=\p{L})/gu,'$1 ')

export function samePerson(a:Person,b:Person){
 if(a.id===b.id)return true
 if(a.network&&b.network)return false
 if(a.networkId&&b.networkId)return a.networkId===b.networkId
 if(a.network&&b.networkId)return a.id===b.networkId
 if(b.network&&a.networkId)return b.id===a.networkId
 if(nameKey(a.name)!==nameKey(b.name))return false
 const links=[a.linkedin,a.website,...a.evidence.map(e=>e.url)]
 if([b.linkedin,b.website,...b.evidence.map(e=>e.url)].some(url=>url&&links.includes(url)))return true
 return !!a.location&&!!a.role&&normalize(a.location)===normalize(b.location)&&normalize(a.role)===normalize(b.role)
}

// Keep the broader ranking, then append people discovered under extra criteria.
export function combine(first:Person[],extra:Person[]){
 const out=[...first]
 for(const p of extra){
  const i=out.findIndex(q=>samePerson(q,p))
  if(i<0){out.push(p);continue}
  const a=out[i]
  const primary=p.network&&!a.network?p:a
  const other=primary===a?p:a
  const evidence=[...primary.evidence]
  for(const e of other.evidence){
   if(!evidence.some(s=>s.field===e.field&&s.url===e.url&&s.quote===e.quote))evidence.push(e)
  }
  out[i]={...primary,role:primary.role||other.role,location:primary.location||other.location,
   ...(!primary.network&&!primary.networkId&&(other.networkId||other.inNetwork)?{inNetwork:true,networkId:other.networkId}:{}),
   ...(other.profile?{profile:latest(primary.profile,other.profile)}:{}),
   ...(other.employment?{employment:latest(primary.employment,other.employment)}:{}),
   ...(!primary.photo&&other.photo?{photo:other.photo}:{}),
   point:primary.point||(!primary.location||primary.location===other.location?other.point:undefined),
   reason:primary.reason||other.reason,evidence}
 }
 return out
}

export class SearchCache {
 private searches=new Map<string,Search>()
 private orders=new Map<string,Person[]>()

 clear(){this.searches.clear();this.orders.clear()}

 depth(key:string){return this.searches.get(key)?.depth}

 direct(key:string,area?:Area,depth?:Depth){
  const saved=this.searches.get(key)
  if(depth&&saved?.depth!==depth)return
  const prev=saved?.area
  if(prev===area||prev&&area&&prev.north===area.north&&prev.south===area.south&&prev.west===area.west&&prev.east===area.east)return saved?.people
 }

 get(key:string){
  const search=this.searches.get(key)
  if(!search)return this.orders.get(key)
  return this.includeRefinements(search.criteria,search.people)
 }

 includeRefinements(criteria:string[],people:Person[]=[]){
  let result=people
  for(const search of this.searches.values()){
   if(search.people!==people&&contains(search.criteria,criteria))result=combine(result,search.people)
  }
  return result
 }

 remember(key:string,criteria:string[],people:Person[],area?:Area,depth:Depth='Standard'){
  const previous=this.searches.get(key)
  const direct=previous?combine(people,previous.people):people
  this.searches.set(key,{criteria,people:direct,area,depth})
  // Only orders derived from this search or one of its broader views can be stale.
  for(const [root,search] of this.searches){
   if(contains(criteria,search.criteria)){
    for(const order of this.orders.keys())if(order.startsWith(root))this.orders.delete(order)
   }
  }
  return this.includeRefinements(criteria,direct)
 }

 sort(key:string,people:Person[]){this.orders.set(key,people)}

 verify(root:string,patch:(people:Person[])=>Person[],rank=(people:Person[])=>people){
  const search=this.searches.get(root)
  if(search)search.people=rank(patch(search.people))
  for(const [key,people] of this.orders)if(key.startsWith(root))this.orders.set(key,patch(people))
 }
}
