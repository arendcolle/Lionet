import {employmentOf,position} from './employment.ts'
import type {Person,Source} from './people'

export const sections=[
 ['Connections',['belgium','Belgium / Flanders'],['us','United States'],['nationality','Nationality']],
 ['Contact',['email','Email'],['phone','Phone'],['instagram','Instagram'],['linkedin','LinkedIn'],['website','Website'],['address','Office address']],
 ['Work history',['work','Work']],
 ['Education',['education','Education']],
 ['About',['bio','Bio'],['reason','Search match'],['verification','Search verification']]
] as const

export function profileFields(p:Person,extra:Source[]){
 const job=employmentOf(p)
 const all=[...p.profile?.facts||[],...p.evidence,...extra].filter(s=>!job||s.field!=='role')
 if(job?.status==='current')for(const source of job.sources){
  all.push({field:'role',value:position(p),url:source.url,quote:source.quote,level:source.kind==='profile'?'self-reported':'sourced'})
 }
 const base:Record<string,string|undefined>={name:p.name,role:position(p),location:p.location,photo:p.photo,bio:p.bio,
  reason:p.reason,verification:p.note,email:p.email,phone:p.phone,linkedin:p.linkedin,website:p.website}
 function values(key:string){
  const refs=all.filter(s=>s.field===key)
  const raw=[base[key],...refs.map(s=>s.value)].filter((v):v is string=>!!v)
  return [...new Set(raw)].map(value=>{
   const sources=refs.filter(s=>s.value===value||(!s.value&&base[key]===value))
    .filter((s,i,a)=>i===a.findIndex(t=>t.quote===s.quote&&t.url===s.url))
   const level=sources.some(s=>s.level==='sourced')?'Sourced':sources.some(s=>s.level==='self-reported')?'Self-reported':
    p.network?'Network':sources.length?'Source':''
   return {value,sources,level}
  })
 }
 const groups=sections.map(([title,...fields])=>({title,fields:fields.map(([key,label])=>({key,label,items:values(key)}))}))
 const missing=groups.filter(g=>g.title!=='About').flatMap(g=>g.fields.filter(f=>!f.items.length).map(f=>f.label))
 const identity=['name','role','location','photo'].map(key=>({key,items:values(key)}))
 const others=all.filter(s=>!identity.some(x=>x.key===s.field&&x.items.length)&&!groups.some(g=>g.fields.some(f=>f.key===s.field&&f.items.length)))
 return {groups,identity,missing,others}
}
