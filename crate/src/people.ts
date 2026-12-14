import {inAreaQuery,type Area,type City} from './area'
import {combine} from './searchCache'
import {checkedPeople} from './discovery'
import {createClient} from '@supabase/supabase-js'
import {readActivity,type Report} from './activity'

export type ProfileCheck={matched:boolean,facts:Source[],checkedAt:number}
export type Source={field:string,value?:string,level?:'sourced'|'self-reported'|'network',url?:string,quote?:string,label?:string}
export type Person={id:string,resultMark?:'new'|'network',coauthorOf?:string,networkId?:string,profile?:ProfileCheck,phone?:string,name:string,role:string,location:string,point?:[number,number],bio?:string,email?:string,website?:string,linkedin?:string,photo?:string,reason?:string,network:boolean,inNetwork?:boolean,evidence:Source[],status?:string,note?:string}
export type Account={id:string,edit:boolean}
export type Mode='search'|'filter'|'sort'
export const db=import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY ? createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY):null
export const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
export const initials=(s:string)=>s.split(/\s+/).filter((_,i,a)=>i===0||i===a.length-1).map(w=>w[0]).join('').toUpperCase()
export const safe=(s?:string)=>s&&/^https?:\/\//i.test(s)?s:undefined
export const join=(...s:(string|undefined)[])=>s.filter(Boolean).join(', ')
export const localWeb=import.meta.env.DEV&&import.meta.env.VITE_LOCAL_SEARCH===true
const places=new Map<string,[number,number]>()
const more:[string,number,number][]=[['Brussels',50.85,4.35],['Ghent',51.05,3.72],['Leuven',50.88,4.7],['Antwerp',51.22,4.4],['London',51.51,-.13],['Paris',48.86,2.35],['Amsterdam',52.37,4.9],['Toronto',43.65,-79.38],['Montreal',45.5,-73.57],['Vancouver',49.28,-123.12]]
const cityIndex:City[]=[...more]
const ready=fetch('/cities.json').then(r=>r.json()).then((rows:{city:string,state:string,latitude:number,longitude:number}[])=>{
 for(const r of rows) if(Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)){
  places.set(norm(join(r.city,r.state)),[r.latitude,r.longitude])
  cityIndex.push([join(r.city,r.state),r.latitude,r.longitude])
 }
 for(const [city,x,y] of more)places.set(norm(city),[x,y])
}).catch(()=>{})
export async function areaQuery(query:string,area:Area){
 await ready
 return inAreaQuery(query,area,cityIndex)
}
export function locate(p:Person):Person {
 if(p.point||!p.location)return p
 const loc=p.location.replace(/, (USA|United States)$/i,'')
 return {...p,point:places.get(norm(loc))||places.get(norm(loc.split(',')[0]))}
}
export async function loadNetwork(){
 if(!db)throw Error('Network unavailable.')
 await ready
 const result:Person[]=[]
 for(let start=0;;start+=500){
  const {data,error}=await db.from('people').select('id,name,current_position,occupation,bio,email,phone,linkedin_url,website_url,profile_photo_url,current_location_city,current_location_country,us_network_status,locations(city,state,latitude,longitude)').order('name').order('id').range(start,start+499)
  if(error)throw Error(error.message)
  for(const r of data){
   const l=r.us_network_status==='us_connected_abroad'?null:Array.isArray(r.locations)?r.locations[0]:r.locations
   const location=join(l?.city,l?.state)||join(r.current_location_city,r.current_location_country)
   result.push(locate({id:r.id,name:r.name,network:true,location,point:l?.latitude!=null&&l?.longitude!=null?[+l.latitude,+l.longitude]:undefined,role:r.current_position||r.occupation||'',bio:r.bio,email:r.email,phone:r.phone,linkedin:r.linkedin_url,website:r.website_url,photo:r.profile_photo_url,evidence:[]}))
  }
  if(data.length<500)return result
 }
}
export async function sources(p:Person){
 if(!db||!p.network)return {facts:[],partial:false}
 const results=await Promise.all([
  db.from('person_profile_sources').select('*').eq('person_id',p.id).eq('is_current',true).neq('verification_status','rejected'),
  db.from('person_contact_details').select('*').eq('person_id',p.id).neq('verification_status','rejected'),
  db.from('person_experiences').select('*').eq('person_id',p.id).neq('verification_status','rejected'),
  db.from('person_flemish_connections').select('role,source_url,evidence_excerpt,flemish_connections(name)').eq('person_id',p.id),
  db.from('person_us_connections').select('connection_label,source_url,evidence_excerpt,locations(city,state)').eq('person_id',p.id)
 ])
 const aliases:Record<string,string>={about:'bio',current_position:'role',occupation:'role',current_location:'location',linkedin_url:'linkedin',website_url:'website',instagram_url:'instagram'}
 const facts:Source[]=[]
 for(const [index,result] of results.entries()){
  for(const s of result.data||[]){
   let field=s.field_name||s.contact_type,value=s.field_value||s.contact_value
   if(index===2){
    field=s.experience_type==='education'?'education':'work'
    const dates=[s.start_date?.slice(0,4),s.is_current?'Present':s.end_date?.slice(0,4)].filter(Boolean).join('–')
    value=[dates,join(s.title,s.organization_name),join(s.location_city,s.location_state||s.location_country)].filter(Boolean).join(' · ')
   }
   if(index===3){field='belgium';value=join(s.flemish_connections?.name,s.role)||s.evidence_excerpt}
   if(index===4){field='us';value=join(s.connection_label,s.locations?.city,s.locations?.state)||s.evidence_excerpt}
   if(field==='other'&&/instagram/i.test(s.source_label||value))field='instagram'
   facts.push({field:aliases[field]||field,value,url:s.source_url,quote:s.evidence_excerpt||value,label:s.source_label||'Network record',level:'network'})
  }
 }
 return {facts,partial:results.some(r=>r.error)}
}
export async function add(p:Person){
 if(!db)throw Error('Network unavailable.')
 const [city,region]=p.location.split(',').map(s=>s.trim())
 let loc:string|null=null
 if(city&&region&&region.length===2&&places.has(norm(p.location))){
  const {data}=await db.from('locations').select('id').ilike('city',city).eq('state',region.toUpperCase()).limit(1)
  loc=data?.[0]?.id||null
 }
 const {data,error}=await db.from('people').insert({name:p.name,current_position:p.role||null,location_id:loc,current_location_city:loc?null:p.location||null,us_network_status:loc?'us_based':'needs_review',email:p.email||null,bio:p.bio||null,data_source:'manual'}).select('id').single()
 if(error)throw Error(error.message)
 const saved={...p,id:data.id,network:true}
 const refs=p.evidence.map(e=>({person_id:data.id,field_name:({role:'current_position',bio:'about'} as Record<string,string>)[e.field]||e.field,source_type:e.url?'web':'manual',source_label:e.label||'Web search',source_url:safe(e.url)||null,evidence_excerpt:e.quote||null,verification_status:e.url?'sourced':'unverified'}))
 const warning=refs.length&&(await db.from('person_profile_sources').insert(refs)).error
 return {saved,warning:warning?'Person saved. Some sources could not be saved.':''}
}
export type Turn={question:string,answer:string,evidence:Source[]}
type ResponseData={profile?:ProfileCheck,answer?:string,evidence?:Source[],people?:{name:string,coauthorOf?:string,role:string,city:string,region:string,reason:string,evidence:Source[]}[],ids?:number[],warning?:string,items?:{id:number,networkId?:string,inNetwork?:boolean,status:string,note:string,evidence:Source[]}[],error?:string}
async function call(mode:string,query:string,rows:Person[],signal:AbortSignal,history?:Turn[],report?:Report):Promise<ResponseData>{
 const token=(await db?.auth.getSession())?.data.session?.access_token
 if(!token&&!localWeb)throw Error('Sign in to search.')
 const people=rows.map(p=>mode==='profile'?{
  name:p.name,role:p.role,location:p.location,networkId:p.network?p.id:p.networkId,
  evidence:p.evidence.filter(s=>s.url&&s.quote&&['name','role','location','verification'].includes(s.field)).slice(0,6)
 }:mode==='ask'?{
  name:p.name,role:p.role,location:p.location,website:p.website,linkedin:p.linkedin,
  context:[p.bio,p.reason,p.note].filter(Boolean).join(' ').slice(0,1800),
  evidence:[...p.profile?.facts||[],...p.evidence].filter(s=>s.url&&s.quote&&!/email|phone|contact/i.test(s.field)).slice(0,12)
 }:mode==='check'?{
  name:p.name,role:p.role,location:p.location,context:p.reason,
  evidence:p.evidence.filter(s=>s.url&&s.quote&&!/email|phone|contact/i.test(s.field)).slice(0,4)
 }:{name:p.name,role:p.role,location:p.location,context:[p.bio,p.reason,p.note].filter(Boolean).join(' ').slice(0,450)})
 const r=await fetch('/api/people',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({mode,query,people,activity:!!report,history:history?.slice(-6).map(({question,answer})=>({question,answer}))}),signal})
 if(report&&r.headers.get('content-type')?.includes('application/x-ndjson'))return readActivity<ResponseData>(r,report)
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Search service unavailable. Reload the page and try again.')
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'Search failed.')
 return data
}
export async function checkProfile(p:Person,signal:AbortSignal){
 const result=await call('profile','Check public profile',[p],signal)
 if(!result.profile)throw Error('Missing profile')
 return {profile:result.profile,warning:result.warning}
}
export async function askPerson(p:Person,question:string,history:Turn[],signal:AbortSignal):Promise<Turn>{
 const result=await call('ask',question,[p],signal,history)
 if(!result.answer)throw Error('Could not get an answer. Try again.')
 return {question,answer:result.answer,evidence:result.evidence||[]}
}
export async function discover(query:string,signal:AbortSignal,report:Report):Promise<Person[]>{
 const [{people}]=await Promise.all([call('search',query,[],signal,undefined,report),ready])
 const found=(people||[]).map(p=>locate({id:'web-'+crypto.randomUUID(),network:false,name:p.name,coauthorOf:p.coauthorOf,role:p.role,location:join(p.city,p.region),reason:p.reason,evidence:p.evidence}))
 return combine([],found)
}
export async function verify(query:string,rows:Person[],signal:AbortSignal,report:Report){
 const web=rows.filter(p=>!p.network)
 if(!web.length)return {checked:[],warning:undefined}
 const {items,warning}=await call('check',query,web,signal,undefined,report)
 return {checked:checkedPeople(web,items||[]),warning}
}
export function local(mode:Mode| 'match',q:string,rows:Person[]){
 const query=norm(q), desc=/reverse|descending|z to a|z a/.test(query)
 if(mode==='sort'&&/name|alphabet|city|location|role|job|a z|z a/.test(query)){
  const key=(p:Person)=>/city|location/.test(query)?p.location:/role|job/.test(query)?p.role:/last name/.test(query)?p.name.split(' ').at(-1)!:p.name
  return [...rows].sort((a,b)=>Number(!key(a))-Number(!key(b))||(desc?-1:1)*key(a).localeCompare(key(b)))
 }
 const terms=query.replace(/california/g,'ca').replace(/massachusetts/g,'ma').replace(/texas/g,'tx').split(' ').filter(t=>!['in','by','at','from','people','with','who','the','are','first','only','show','me','is','a','and','please','belgians','belgian'].includes(t)).map(t=>t.length>3?t.replace(/s$/,''):t)
 const score=(p:Person)=>{
  if(/(no|without|missing|unknown) (a )?location|unmapped/.test(query))return p.location?0:Math.max(1,terms.length)
  const txt=norm(join(p.name,p.role,p.location,p.bio,p.reason)).split(' ')
  return terms.filter(t=>txt.some(w=>w.startsWith(t))).length
 }
 if(mode==='sort')return [...rows].sort((a,b)=>score(b)-score(a))
 return rows.filter(p=>score(p)>=Math.max(1,terms.length)).sort((a,b)=>score(b)-score(a))
}
export async function select(mode:'match'|'filter'|'sort',query:string,rows:Person[],signal:AbortSignal,report?:Report){
 if(!rows.length)return []
 if(rows.length>350&&mode!=='sort'){
  const output:Person[]=[]
  for(let i=0;i<rows.length;i+=300){
   signal.throwIfAborted()
   report?.({kind:'network',label:`Network profiles ${i+1}–${Math.min(rows.length,i+300)} of ${rows.length}`})
   output.push(...await select(mode,query,rows.slice(i,i+300),signal))
  }
  return output
 }
 report?.({kind:'network',label:`Checking ${rows.length} network profile${rows.length===1?'':'s'}`})
 const {ids}=await call(mode,query,rows,signal)
 const ranked=(ids||[]).map(i=>rows[i]).filter(Boolean)
 return mode==='filter'?rows.filter(p=>ranked.includes(p)):ranked
}
