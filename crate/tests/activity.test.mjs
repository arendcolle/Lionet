import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readSearch} from '../api/_activity.mjs'
import {runModel} from '../api/people.mjs'
import {readActivity} from '../src/activity.ts'

function chunks(text){
 const bytes=new TextEncoder().encode(text)
 return new Response(new ReadableStream({start(controller){
  for(let i=0;i<bytes.length;i+=7)controller.enqueue(bytes.slice(i,i+7))
  controller.close()
 }}))
}
const stream=events=>chunks(events.map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join(''))
const search={id:'w1',type:'web_search_call',action:{type:'search',query:'One',queries:['One','België']}}
const page={id:'w2',type:'web_search_call',action:{type:'open_page',url:'https://www.example.org/page?token=private'}}
const done={type:'response.completed',response:{status:'completed',output:[search,page,{type:'message',content:[{type:'output_text',text:'{"people":[]}'}]}]}}

test('only public web actions and the cleaned result cross the stream',async t=>{
 const out=[]
 const res={setHeader(){},flushHeaders(){this.headersSent=true},write(s){out.push(s)},end(){}}
 t.mock.method(globalThis,'fetch',async(url,request)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/responses')
  const body=JSON.parse(request.body)
  assert.equal(body.input,'Speaker')
  assert.match(body.instructions,/Flanders or Belgium/)
  assert.equal(body.stream,true)
  assert.equal(body.store,false)
  assert.equal(body.tools[0].parameters.engine,'native')
  return stream([
   {type:'response.output_item.added',item:search},
   {type:'response.output_item.done',item:search},
   {type:'response.output_item.done',item:page},
   {type:'response.reasoning_text.delta',delta:'private'},
   {type:'response.output_text.delta',delta:'unvalidated text'},done])
 })
 await runModel({mode:'search',query:'Speaker',activity:true},res,'test')
 const steps=[]
 const result=await readActivity(chunks(out.join('')),s=>steps.push(s))
 assert.deepEqual(steps.map(s=>s.label),['One','België','example.org','Preparing results'])
 assert.doesNotMatch(out.join(''),/private|unvalidated/)
 assert.deepEqual(result,{people:[]})
})

test('verification reports a page lookup and handles output text deltas',async()=>{
 const steps=[]
 const result=await readSearch(stream([
  {type:'response.output_item.done',item:{type:'web_search_call',action:{type:'find_in_page',pattern:'Speaker',url:'https://example.org/bio'}}},
  {type:'response.output_text.delta',delta:'{"items":'},
  {type:'response.output_text.delta',delta:'[]}'},
  {type:'response.completed',response:{status:'completed'}}]),s=>steps.push(s))
 assert.equal(result,'{"items":[]}')
 assert.deepEqual(steps.map(s=>s.label),['example.org · Speaker','Preparing results'])
})
test('partial streams and provider errors cannot look like zero matches',async()=>{
 await assert.rejects(readSearch(stream([{type:'response.output_item.done',item:search}]),()=>{}),/interrupted/)
 await assert.rejects(readSearch(stream([{type:'response.failed'}]),()=>{}),/failed/)
 await assert.rejects(readActivity(chunks('{"error":"Search failed"}\n'),()=>{}),/failed/)
 await assert.rejects(readActivity(chunks('{"step":{"kind":"query","label":"Test"}}\n'),()=>{}),/interrupted/)
})
