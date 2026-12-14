import {test} from 'node:test'
import assert from 'node:assert/strict'
import {saveConfirmed} from '../api/_network.mjs'
import {runModel} from '../api/people.mjs'

const person={id:0,name:'Alex Example',role:'Director',location:'Boston, MA',email:'private',context:'private'}
const cite={field:'name',url:'https://example.org/bio',quote:'Alex Example is director in Boston.'}
const employment={status:'current',employer:'Example',title:'Director',sources:[{kind:'employer',url:cite.url,quote:'Alex Example, Director at Example'}]}
const check={id:0,status:'confirmed',employment,evidence:[cite,{...cite,field:'role'},{...cite,field:'location'}]}
function database(initial=[],fail=''){
 const tables={people:[...initial],person_profile_sources:[]}
 return {tables,from(table){
  return {
   select(){return this},order(){return this},ilike(){return this},eq(){return this},
   limit(){return {data:[{id:'city'}]}},
   range(){return {data:tables.people}},
   insert(row){
    if(table===fail)return {error:new Error('Denied')}
    if(tables[table].some(s=>s.id===row.id))return {error:{code:'23505'}}
    tables[table].push(row)
    return {error:null}
   },
   upsert(rows,opts){
    assert.deepEqual(opts,{onConflict:'id',ignoreDuplicates:true})
    if(table===fail)return {error:new Error('Denied')}
    for(const row of [rows].flat()){
     if(!tables[table].some(s=>s.id===row.id))tables[table].push(row)
    }
    return {error:null}
   }
  }
 }}
}
test('confirmed people and supporting sources are idempotent, with no private fields',async()=>{
 const db=database()
 await Promise.all([saveConfirmed(db,[person],[check]),saveConfirmed(db,[person],[check])])
 await saveConfirmed(db,[person],[check])
 assert.equal(db.tables.people.length,1)
 assert.equal(db.tables.people[0].location_id,'city')
 assert.equal(db.tables.people[0].current_position,'Director')
 assert.equal(db.tables.person_profile_sources.length,3)
 assert.doesNotMatch(JSON.stringify(db.tables),/private/)
})
test('weak, ambiguous, or unsupported matches stay out of the shared network',async()=>{
 const db=database()
 for(const status of ['self-reported','partial','unknown','conflicting'])await saveConfirmed(db,[person],[{...check,status}])
 await saveConfirmed(db,[{...person,name:'Alex'}],[check])
 await saveConfirmed(db,[person],[{...check,evidence:[{...cite,quote:'Someone else'}]}])
 await saveConfirmed(db,[person],[{...check,evidence:[{...cite,url:'javascript:fake'}]}])
 await saveConfirmed(db,[person,{...person,id:1}],[check,{...check,id:1}])
 assert.equal(db.tables.people.length,0)
})
test('existing names are protected even across capitalization and accents',async()=>{
 const db=database([{id:'original',name:'Álex EXAMPLE'}])
 await saveConfirmed(db,[person],[check])
 assert.deepEqual(db.tables.people,[{id:'original',name:'Álex EXAMPLE'}])
 assert.equal(db.tables.person_profile_sources.length,0)
})
test('verification still returns when a shared write fails, and only editors can save',async t=>{
 const res={status(){return this},json(body){return body}}
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify({items:[check]})}}]}))
 const request={mode:'check',query:'Alex',people:[person]}
 const guest=await runModel(request,res,'test')
 assert.equal(guest.items[0].inNetwork,undefined)
 const denied=await runModel(request,res,'test',database([],'people'))
 assert.match(denied.warning,/could not be saved/)
 assert.equal(denied.items[0].status,'confirmed')
 assert.equal(denied.items[0].inNetwork,undefined)
 const editor=await runModel(request,res,'test',database())
 assert.equal(editor.items[0].inNetwork,true)
})

test('a previous title or company-only evidence never populates the current title',async()=>{
 for(const employment of [undefined,{status:'current',employer:'New employer',title:'',sources:[]}]){
  const db=database()
  await saveConfirmed(db,[person],[{...check,employment}])
  assert.equal(db.tables.people.length,1)
  assert.equal(db.tables.people[0].current_position,undefined)
  assert.equal(db.tables.person_profile_sources.some(s=>s.field_name==='current_position'),false)
 }
})
