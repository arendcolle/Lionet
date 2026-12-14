import test from 'node:test'
import assert from 'node:assert/strict'
import {runModel} from '../api/people.mjs'
import {discoveryInstructions} from '../api/_discovery.mjs'
import {checkedPeople,includeNames,ranking} from '../src/discovery.ts'
import {combine,SearchCache} from '../src/searchCache.ts'

const paul={id:'1',name:'Paul Sample',location:'New York, NY',role:'Representative',network:false,evidence:[{field:'name',url:'https://example.org/profile',quote:'Paul Sample'}]}
const other={...paul,id:'2',name:'Paul Demo'}
const third={...paul,id:'3',name:'Paul Example'}

for(const input of ['Paul','robin','Zoë']){
 test(input+' uses a broad name plan before verification',async t=>{
  let payload
  t.mock.method(globalThis,'fetch',async(_,req)=>{
   payload=JSON.parse(req.body)
   return Response.json({choices:[{message:{content:'{"people":[]}'}}]})
  })
  await runModel({mode:'search',query:input},{status(){return this},json(result){return result}},'test')
  const name=input[0].toUpperCase()+input.slice(1)
  assert.equal(payload.messages[1].content,input)
  const instructions=payload.messages[0].content
  assert.ok(instructions.includes([
   name+' Belgium Flanders United States',
   '"'+name+'" Belgian living in USA',
   '"'+name+'" Vlaming in Amerika',
   '"'+name+'" Belgium USA LinkedIn'
  ].join('\n')))
  assert.doesNotMatch(instructions,/site:|Brussels|Leuven|university|engineers|Sample|Placeholder|Testerson/i)
 })
}
test('specific searches and compound filters retain the original instructions',()=>{
 for(const input of ['Paul Sample','Robin in Canada','April 2025','- paul\n- sample','Jordan Tester coauthors at DAFx 2026'])assert.equal(discoveryInstructions(input),'')
})
test('network first names survive semantic omissions, including when the model selects nobody',()=>{
 assert.deepEqual(includeNames('paul',[paul,other,third],[other]),[paul,other,third])
 assert.deepEqual(includeNames('Paul Sample',[other,paul],[]),[paul])
 assert.deepEqual(includeNames('Paul in Seattle',[paul],[]),[])
})
test('deduplication merges sources before verification and keeps namesakes distinct',()=>{
 const extra={...paul,id:'4',evidence:[{field:'role',url:'https://example.org/role',quote:'Representative'}]}
 const namesake={...extra,id:'5',role:'Musician',location:'Seattle, WA',evidence:[]}
 const rows=combine([],[paul,extra,paul,namesake])
 assert.deepEqual(rows.map(p=>p.id),['1','5'])
 assert.equal(rows[0].evidence.length,2)
})
test('verification sees public identity context and skips private contacts',async t=>{
 let payload
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  payload=JSON.parse(req.body)
  return Response.json({choices:[{message:{content:'{"items":[]}'}}]})
 })
 await runModel({mode:'check',query:'Paul',people:[{...paul,email:'private',bio:'private',evidence:[...paul.evidence,{field:'phone',url:'https://example.org',quote:'private'}]}]},{status(){return this},json(result){return result}},'test')
 assert.doesNotMatch(JSON.stringify(payload),/private/)
 const [p]=JSON.parse(payload.messages[1].content).candidates
 assert.equal(p.role,paul.role)
 assert.equal(p.location,paul.location)
 assert.deepEqual(p.evidence,paul.evidence)
})
test('verification ranks the base list, preserves omitted people, and respects an explicit sort',()=>{
 const cache=new SearchCache()
 const original=[other,third,paul]
 cache.remember('root',['Paul'],original)
 cache.sort('root-sort',original)
 const updated=checkedPeople(original,[{id:0,status:'partial',evidence:[]},{id:2,status:'confirmed',evidence:paul.evidence}])
 const {patch,rank}=ranking('Paul',updated)
 cache.verify('root',patch,rank)
 assert.deepEqual(cache.get('root').map(p=>p.id),['1','2','3'])
 assert.deepEqual(cache.get('root-sort').map(p=>p.id),['2','3','1'])
 assert.equal(cache.get('root-sort')[2].status,'confirmed')
 assert.equal(cache.get('root')[0].evidence.length,1)
 assert.equal(cache.get('root')[2].status,'unknown')
})

test('a first-name search can expand beyond the starter queries and retain a full roster through ranking',async t=>{
 const roster=Array.from({length:12},(_,i)=>({
  name:'Paul Member '+i,role:'Member',city:'Boston',region:'MA',
  evidence:[{field:'name',url:'https://example.org/roster',quote:'Paul Member '+i}]
 }))
 const queries=Array.from({length:6},(_,i)=>'Paul search '+i)
 let instructions
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  instructions=JSON.parse(req.body).instructions
  return Response.json({
   output:[{type:'web_search_call',id:'batch',action:{type:'search',queries}}],
   output_text:JSON.stringify({people:[...roster,roster[0]]})
  })
 })
 const events=[]
 const res={setHeader(){},flushHeaders(){this.headersSent=true},write(s){events.push(JSON.parse(s))},end(){}}
 await runModel({mode:'search',query:'Paul',activity:true},res,'test')
 assert.doesNotMatch(instructions,/only these searches|four web searches|top four/i)
 assert.match(instructions,/Expand beyond these examples/)
 assert.deepEqual(events.filter(e=>e.step?.kind==='query').map(e=>e.step.label),queries)
 const people=combine([],events.at(-1).result.people.map((p,i)=>({...p,id:String(i),location:p.city,network:false})))
 assert.deepEqual(people.map(p=>p.name),roster.map(p=>p.name))
 const checked=checkedPeople(people,[{id:11,status:'confirmed',note:'Verified',evidence:roster[11].evidence}])
 const {rank,patch}=ranking('Paul',checked)
 const ranked=rank(patch(people))
 assert.equal(ranked.length,12)
 assert.equal(ranked[0].name,roster[11].name)
})
