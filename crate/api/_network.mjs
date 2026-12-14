import {createHash} from 'node:crypto'

const key=name=>name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()

// Stable IDs let concurrent searches insert once using the existing primary keys.
function stableId(value){
 const b=createHash('sha256').update('lionet:discovery:'+value).digest()
 b[6]=(b[6]&15)|128
 b[8]=(b[8]&63)|128
 const hex=b.toString('hex')
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-')
}

function usable(e){
 try{
  const link=new URL(e.url)
  return ['http:','https:'].includes(link.protocol)&&!link.username&&!link.password&&link.hostname.includes('.')&&e.quote.trim()
 }catch{return false}
}

export async function saveConfirmed(db,candidates,items){
 const proposed=[]
 for(const item of items){
  const p=candidates[item.id]
  if(!p||item.status!=='confirmed'||items.filter(x=>x.id===item.id).length!==1)continue
  const name=key(p.name)
  if(name.split(' ').length<2||!name.split(' ').every(w=>/\p{L}/u.test(w)))continue
  const refs=item.evidence.filter(e=>['name','location','verification'].includes(e.field)&&usable(e))
  if(!refs.some(e=>(' '+key(e.quote)+' ').includes(' '+name+' ')))continue
  // Discovery titles are hints. Only independently supported current titles
  // may populate current_position on a newly verified network contact.
  const job=item.employment
  if(job?.status==='current'&&job.title){
   for(const source of job.sources)if(source.kind==='employer'&&usable(source))
    refs.push({field:'role',url:source.url,quote:source.quote})
  }
  proposed.push({p,name,refs,job,id:stableId('person:'+name)})
 }
 if(!proposed.length)return {saved:[],failed:0}
 const known=new Set()
 for(let start=0;;start+=500){
  const {data,error}=await db.from('people').select('name').order('id').range(start,start+499)
  if(error)throw error
  for(const row of data)known.add(key(row.name))
  if(data.length<500)break
 }
 const saved=[]
 let failed=0
 for(const {p,name,refs,job,id} of proposed){
  // A namesake or an existing manual profile requires human review.
  if(proposed.filter(x=>x.name===name).length!==1||known.has(name))continue
  try{
   const row={id,name:p.name,data_source:'discovery_agent',us_network_status:'needs_review'}
   if(job?.title&&refs.some(e=>e.field==='role'))row.current_position=job.title
   if(p.location&&refs.some(e=>e.field==='location')){
    const [city,region]=p.location.split(',').map(s=>s.trim())
    row.current_location_city=p.location
    if(city&&/^[A-Z]{2}$/.test(region)){
     const {data}=await db.from('locations').select('id').ilike('city',city).eq('state',region).limit(1)
     if(data?.length){row.location_id=data[0].id;row.us_network_status='us_based';row.current_location_city=null}
    }
   }
   const insert=await db.from('people').insert(row)
   if(insert.error?.code==='23505')continue
   if(insert.error)throw insert.error
   const sources=refs.map(e=>({
    id:stableId(JSON.stringify([id,e.field,e.url,e.quote])),person_id:id,
    field_name:({name:'name',role:'current_position',location:'current_location'})[e.field]||'verification',
    source_type:'web',source_label:'Web verification',source_url:e.url,
    evidence_excerpt:e.quote,verification_status:'sourced'
   }))
   const {error}=await db.from('person_profile_sources').upsert(sources,{onConflict:'id',ignoreDuplicates:true})
   if(error)throw error
   items.find(x=>x.id===p.id).networkId=id
   saved.push(p.id)
   await storeFacts(db,id,items.find(x=>x.id===p.id).evidence)
  }catch{failed++}
 }
 return {saved,failed}
}

// Append attributable public evidence only. Keep curated profile fields intact.
async function storeFacts(db,id,facts){
 const rows=facts.filter(f=>f.value&&f.field!=='name'&&f.level==='sourced'&&usable(f)).map(f=>({
  id:stableId(JSON.stringify([id,f.field,f.value,f.url])),person_id:id,
  field_name:f.field,field_value:f.value,source_type:'web',source_label:'Web verification',
  source_url:f.url,evidence_excerpt:f.quote,verification_status:'sourced'
 }))
 if(!rows.length)return
 const {error}=await db.from('person_profile_sources').upsert(rows,{onConflict:'id',ignoreDuplicates:true})
 if(error)throw error
}

export async function saveProfileFacts(db,id,name,facts){
 if(typeof id!=='string'||!/^[-a-f0-9]{36}$/i.test(id))return
 const {data,error}=await db.from('people').select('name,data_source').eq('id',id).maybeSingle()
 if(error)throw error
 if(!data||key(data.name)!==key(name)||data.data_source!=='discovery_agent'||stableId('person:'+key(name))!==id)return
 await storeFacts(db,id,facts)
}
