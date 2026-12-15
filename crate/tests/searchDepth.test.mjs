import test from 'node:test'
import assert from 'node:assert/strict'
import {discoverAtDepth} from '../src/searchDepth.ts'
import {runModel} from '../api/people.mjs'
import {SearchCache} from '../src/searchCache.ts'
import {filterKey,prepareFilters,saveFilters} from '../src/filterPair.ts'
import {restoreSearch} from '../src/history.ts'

const signal=new AbortController().signal
const a={id:'a',name:'First Example',network:false,location:'NYC',role:'Programmer',evidence:[]}
const b={...a,id:'b',name:'Second Example'}
const fail=()=>{throw Error('Unexpected warning')}
const query='theater programmers in NYC'
async function request(body){
 const res={setHeader(){},flushHeaders(){this.headersSent=true},end(){},write(){},
  status(code){this.code=code;return this},json(data){return data}}
 await runModel({query,mode:'search',activity:true,...body},res,'test')
 return res.code
}

test('depth changes web effort while preserving queries and leaving model output length to the provider',async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',async(_,opts)=>{
  calls.push(JSON.parse(opts.body))
  return Response.json({output_text:'{"people":[],"items":[]}'})
 })
 for(const depth of ['Quick','Standard','Deep']){
  await discoverAtDepth(depth,signal,async searchPass=>{await request({searchPass});return []},fail)
 }
 assert.deepEqual(calls.map(c=>c.tools[0].parameters.max_uses),[3,8,8,8])
 assert.ok(calls.every(c=>c.input===query))
 assert.equal(calls[0].max_tool_calls,3)
 assert.deepEqual(calls[1],calls[2])
 assert.match(calls[3].instructions,/local-language sources/)
 assert.match(calls[3].instructions,/current roles/)
 const legacy=await request({})
 assert.equal(legacy,undefined)
 assert.deepEqual(calls.at(-1),calls[1])
 await request({mode:'check',searchPass:'quick',people:[a]})
 assert.equal(calls.at(-1).tools[0].parameters.max_uses,8)
 assert.ok(calls.every(c=>!('max_output_tokens' in c||'max_tokens' in c||'max_completion_tokens' in c)))
 assert.equal(await request({searchPass:'untrusted text'}),400)
 assert.equal(calls.length,6)
})

test('deep coauthor discovery keeps the paper first and the affiliation check separate',async t=>{
 let body
 t.mock.method(globalThis,'fetch',async(_,opts)=>{
  body=JSON.parse(opts.body)
  return Response.json({output_text:'{"author":"Alex Example","people":[]}'})
 })
 await request({searchPass:'extended',query:'Alex Example coauthors with Belgian connections'})
 assert.match(body.input,/Alex Example/)
 assert.doesNotMatch(body.input,/Belgian/)
 assert.match(body.instructions,/byline/)
 assert.match(body.instructions,/repositories/)
})

test('both deep passes start together and return one ranked list with combined evidence',async()=>{
 const calls=[],previews=[]
 let finish
 const run=discoverAtDepth('Deep',signal,pass=>{
  calls.push(pass)
  if(pass==='standard')return new Promise(resolve=>{finish=resolve})
  return Promise.resolve([b,{...a,id:'duplicate',evidence:[{field:'name',url:'https://example.org'}]}])
 },fail,rows=>previews.push(rows))
 assert.deepEqual(calls,['standard','extended'])
 await Promise.resolve()
 finish([a])
 const rows=await run
 assert.equal(previews[0][0],b)
 assert.deepEqual(rows.map(p=>p.id),['a','b'])
 assert.equal(rows[0].evidence.length,1)
})

test('one failed pass preserves the other, both failures surface, and cancellation suppresses partial results',async()=>{
 for(const failed of ['standard','extended']){
  const warnings=[]
  const found=await discoverAtDepth('Deep',signal,async pass=>{
   if(pass===failed)throw Error('Timeout')
   return [a]
  },s=>warnings.push(s))
  assert.deepEqual(found,[a])
  assert.equal(warnings.length,1)
 }
 await assert.rejects(discoverAtDepth('Deep',signal,async()=>{throw Error('Timeout')},fail),/Timeout/)
 const controller=new AbortController()
 const run=discoverAtDepth('Deep',controller.signal,async()=>[a],fail,fail)
 controller.abort()
 await assert.rejects(run,{name:'AbortError'})
})

test('changing depth refreshes both filter searches and history restores the saved depth',async()=>{
 const cache=new SearchCache(),logs=new Map(),criteria=['theater','NYC'],loaded=[]
 const key=filterKey(criteria[0],false)
 cache.remember(key,[criteria[0]],[a],undefined,'Quick')
 const load=async text=>{loaded.push(text);return {text,people:[b],activity:[]}}
 const opts={criteria,depth:'Deep',signal,cache,logs,only:false,load}
 const pair=await prepareFilters(opts)
 assert.deepEqual(loaded,criteria)
 saveFilters(pair.singles,false,undefined,cache,logs,'Deep')
 await prepareFilters(opts)
 assert.deepEqual(loaded,criteria)
 assert.deepEqual(cache.get(key).map(p=>p.id),['b','a'])
 const entry={id:'test',at:1,group:'one',people:[b],networkOnly:false,depth:'Deep',filters:pair.singles,
  steps:criteria.map((text,id)=>({text,id,active:true,mode:id?'filter':'search'})),activity:[]}
 const restored=restoreSearch(entry,[],[])
 assert.equal(restored.cache.depth(restored.root),'Deep')
 assert.equal(restored.cache.depth(key),'Deep')
 const old=restoreSearch({...entry,depth:undefined},[],[])
 assert.equal(old.cache.depth(old.root),'Standard')
})
