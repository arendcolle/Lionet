import test from 'node:test'
import assert from 'node:assert/strict'
import handler,{clean} from '../api/people.mjs'

test('anonymous requests cannot start paid searches',async()=>{
 const res={setHeader(){},status(code){this.code=code;return this},json(body){return body}}
 await handler({method:'POST',headers:{},body:{mode:'search',query:'Research'}},res)
 assert.equal(res.code,401)
})
test('sort keeps omitted people and ignores invalid or duplicate indexes',()=>{
 assert.deepEqual(clean('sort',{ids:[2,2,4,-1,0]},4).ids,[2,0,1,3])
})
test('filter only keeps supplied valid IDs',()=>{
 assert.deepEqual(clean('filter',{ids:[5,1,1,7]},2).ids,[1])
})
test('evidence requires a usable link and excerpt',()=>{
 const rows=clean('search',{people:[{name:'Test',evidence:[{url:'javascript:void(0)',quote:'Invalid'}]},{name:'Person',evidence:[{url:'https://example.org',quote:'Person'}]}]},0)
 assert.equal(rows.people.length,1)
 assert.equal(rows.people[0].name,'Person')
})
test('unsupported confirmations lose their confirmed label',()=>{
 assert.equal(clean('check',{items:[{id:0,status:'confirmed',evidence:[]}]},1).items[0].status,'unknown')
})

import {runModel} from '../api/people.mjs'

test('discovery, network filtering, and verification share defaults while preserving explicit criteria',async t=>{
 const res={status(code){this.code=code;return this},json(body){return body}}
 let messages
 t.mock.method(globalThis,'fetch',async(_,request)=>{
  messages=JSON.parse(request.body).messages
  const content=JSON.stringify({people:[],ids:[],items:[],answer:'Test'})
  return Response.json({choices:[{message:{content}}]})
 })
 const query='music researchers in Canada'
 for(const mode of ['search','match','filter','check','sort','ask']){
  await runModel({mode,query,people:[{name:'Test'}]},res,'test')
  assert.equal(res.code,200)
  const [system,user]=messages
  if(mode==='sort'||mode==='ask'){
   assert.doesNotMatch(system.content,/United States|Flanders|Belgium/)
   continue
  }
  assert.match(system.content,/based in the United States with a documented connection to Flanders or Belgium/)
  assert.match(system.content,/replace only the corresponding default/)
  assert.equal(mode==='search'?user.content:JSON.parse(user.content).query,query)
 }
})

async function mockSearch(t,people) {
 const response={status(code){this.code=code;return this},json(result){return {code:this.code,result}}}
 let sent
 t.mock.method(globalThis,'fetch',async(url,request)=>{
  sent=JSON.parse(request.body)
  return Response.json({choices:[{message:{content:JSON.stringify({people})}}]})
 })
 const result=await runModel({mode:'search',query:'A public speaker'},response,'test')
 assert.equal(sent.model,'openai/gpt-6.3-astra')
 assert.equal(sent.tools[0].parameters.engine,'native')
 assert.equal(sent.messages[1].content,'A public speaker')
 return result
}
test('Astra search retains a sourced candidate without a city',async t=>{
 const {code,result}=await mockSearch(t,[{name:'Test speaker',evidence:[{field:'name',url:'https://example.org/talk',quote:'Test speaker'}]}])
 assert.equal(code,200)
 assert.equal(result.people[0].name,'Test speaker')
 assert.equal(result.people[0].city,'')
})
test('a legitimate empty result stays empty',async t=>{
 assert.deepEqual(await mockSearch(t,[]),{code:200,result:{people:[]}})
})
test('a source failure is distinct from zero matches',async t=>{
 assert.equal((await mockSearch(t,[{name:'Test speaker'}])).code,502)
})

test('questions require one named person and an active staff session in the deployed API',async t=>{
 const res={setHeader(){},status(code){this.code=code;return this},json(body){return body}}
 const blocked=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected model call')})
 const body={mode:'ask',query:'What do they work on?',people:[{name:'Person'}]}
 await handler({method:'POST',headers:{},body},res)
 assert.equal(res.code,401)
 for(const people of [[],[{}],[{name:'A'},{name:'B'}]]){
  await runModel({...body,people},res,'test')
  assert.equal(res.code,400)
 }
 assert.equal(blocked.mock.callCount(),0)
})

test('ask sends the selected profile and recent follow-ups, preserving safe sources',async t=>{
 const res={status(code){this.code=code;return this},json(body){return body}}
 let sent
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  sent=JSON.parse(req.body)
  const content=JSON.stringify({answer:'A music researcher.',evidence:[{url:'https://example.org/bio',quote:'Music researcher'},{url:'javascript:broken',quote:'bad'}]})
  return Response.json({choices:[{message:{content}}]})
 })
 const person={name:'A Test',role:'Researcher',location:'Berkeley',email:'private@example.org',evidence:[{url:'https://example.org/bio',quote:'Music researcher'}]}
 const history=Array.from({length:8},(_,i)=>({question:String(i),answer:'Answer'}))
 const result=await runModel({mode:'ask',query:'Which field?',people:[person],history},res,'test')
 const payload=JSON.parse(sent.messages[1].content)
 assert.equal(res.code,200)
 assert.equal(sent.model,'openai/gpt-6.3-astra')
 assert.equal(payload.person.name,person.name)
 assert.equal(payload.person.email,undefined)
 assert.equal(payload.person.evidence[0].quote,'Music researcher')
 assert.deepEqual(payload.history,history.slice(-6))
 assert.equal(result.answer,'A music researcher.')
 assert.equal(result.evidence.length,1)
 assert.throws(()=>clean('ask',{answer:' '},1))
})
