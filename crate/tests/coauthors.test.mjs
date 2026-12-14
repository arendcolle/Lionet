import {test} from 'node:test'
import assert from 'node:assert/strict'
import {coauthorPlan} from '../api/_coauthors.mjs'
import {runModel} from '../api/people.mjs'
import {checkedPeople} from '../src/discovery.ts'
import {searchCoauthors,attachContacts} from '../src/coauthors.ts'
import {markResults,resultSnapshot,savedMatches} from '../src/history.ts'

const query='co Authors with Jeremy Sample, Red Belgian Connection.'
const author='Jeremy Sample',name='Milan Van Example'
const source={url:'https://example.org/paper',quote:author+', '+name+', Alex Example'}
const paper={name,reason:'Example paper',evidence:[source]}
const url='https://example.org/bio'
const belgium={field:'belgium',url,value:'Studied at Ghent University',quote:'He studied at Ghent University.'}
const confirmed={id:0,status:'confirmed',evidence:[{field:'name',url,quote:name}],facts:[belgium]}

test('publication lookup isolates person filters from venue, author, and year',()=>{
 for(const q of [query,'co-authors with belgain connection of Sample jeremy','Jeremy Sample coauthors with ties to Flanders','Belgian coauthors of Jeremy Sample']){
  const plan=coauthorPlan(q)
  assert.equal(plan.requireBelgium,true)
  assert.match(plan.papers,/jeremy sample|sample jeremy/i)
  assert.doesNotMatch(plan.papers,/Belg|Flanders|connection|Red /i)
 }
 const plan=coauthorPlan('People matching all of these criteria together.\n- Jeremy Sample coauthors at DAFx 2026\n- with Belgian connections')
 assert.equal(plan.papers,'Jeremy Sample coauthors at DAFx 2026')
 assert.equal(coauthorPlan('music researchers in Belgium'),undefined)
 assert.equal(coauthorPlan('Jeremy Sample coauthors at DAFx 2026').requireBelgium,false)
})

test('only people on shared bylines proceed, only documented personal connections surface',async t=>{
 const requests=[],shown=[]
 const answers=[{author,people:[paper,{...paper,name:author},{...paper,name:'Alex Example'},{...paper,name:'Absent Example'}]},
  {items:[confirmed,{...confirmed,id:1,evidence:[{field:'name',url,quote:'Alex Example'}],facts:[]},{...confirmed,id:16}]}]
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  requests.push(JSON.parse(req.body))
  return Response.json({output:[],output_text:JSON.stringify(answers.shift())})
 })
 async function call(mode,people=[]){
  const out=[]
  await runModel({activity:true,query,mode,people},{setHeader(){},flushHeaders(){this.headersSent=true},write(s){out.push(JSON.parse(s))},end(){}},'test')
  assert.ok(out.at(-1).result)
  return out.at(-1).result
 }
 const {people}=await searchCoauthors({requireBelgium:true,signal:new AbortController().signal,
  saved:[{...paper,status:'confirmed'}],report(){},show:rows=>shown.push(rows.map(p=>p.name)),
  discover:async()=> (await call('search')).people.map((p,i)=>({...p,id:String(i),network:false})),
  verify:async rows=>({checked:checkedPeople(rows,(await call('check',rows)).items)})
 })
 assert.equal(requests.length,2)
 assert.equal(requests[0].input,'co Authors with Jeremy Sample')
 assert.doesNotMatch(requests[0].instructions,/Belgium|Flanders|United States/i)
 assert.deepEqual(JSON.parse(requests[1].input).candidates.map(p=>p.name),[name,'Alex Example'])
 assert.match(requests[1].instructions,/personal connection to Belgium/)
 assert.deepEqual(shown,[[name]])
 assert.deepEqual(people.map(p=>p.name),[name])
 assert.equal(people[0].evidence.find(e=>e.field==='reason').url,source.url)
 assert.equal(people[0].evidence.find(e=>e.field==='belgium').url,url)
 const contact={id:'db',name,network:true,website:source.url,evidence:[]}
 const attached=attachContacts(people,[contact,{...contact,id:'db2',name:'Other Person'}])
 assert.deepEqual(attached.map(p=>p.id),['db'])
 const entry={steps:[{active:true,text:query,mode:'search'}],...resultSnapshot(attached)}
 assert.equal(savedMatches([entry],[query],[contact])[0].coauthorOf,author)
})

test('all coauthors are considered even after a failed batch, with no unverified fallback',async()=>{
 const roster=Array.from({length:14},(_,id)=>({id:String(id),name:'Person '+id,evidence:[],coauthorOf:author}))
 const seen=[]
 const result=await searchCoauthors({requireBelgium:true,signal:new AbortController().signal,report(){},show(){},saved:[],
  discover:async()=>roster,verify:async batch=>{
   seen.push(...batch)
   if(batch[0].id==='6')throw Error('offline')
   return {checked:batch.map(p=>p.id==='13'?{...p,status:'confirmed',evidence:[belgium]}:p)}
  }})
 assert.deepEqual(seen,roster)
 assert.deepEqual(result.people.map(p=>p.id),['13'])
 assert.match(result.warning,/6 of 14/)
})

test('first prompts mark only network rows, repeats mark only previously unseen identities',()=>{
 const contact={id:'network',network:true,name,role:'Member',location:'Berkeley, CA',evidence:[]}
 const web={...paper,id:'web',network:false,name:'Alex Example',location:'',role:''}
 const next={...web,id:'another',name:'Someone Else'}
 const steps=[{mode:'search',text:'Milan',active:true}]
 const first={id:'1',at:1,steps,people:['network',web]}
 const empty={...first,id:'2',at:2,people:[]}
 const last={...first,id:'3',at:3,steps:[{...steps[0],text:'  MILAN '},{mode:'sort',text:'name',active:true}],people:[next]}
 const history=[last,empty,first]
 const marks=(people,run)=>markResults(people,history,[contact],run.steps,run.id).map(p=>p.resultMark)
 assert.deepEqual(marks([contact,web],first),['network',undefined])
 assert.deepEqual(marks([contact,{...web,id:'new-id'},next],last),[undefined,undefined,'new'])
 assert.deepEqual(markResults([next],[empty],[],steps,'')[0].resultMark,'new')
 assert.equal(markResults([contact],[],[contact],[],'')[0].resultMark,undefined)
})
