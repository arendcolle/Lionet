import test from 'node:test'
import assert from 'node:assert/strict'
import {filterKey,prepareFilters,saveFilters,overlap} from '../src/filterPair.ts'
import {SearchCache,combine} from '../src/searchCache.ts'
import {restoreSearch,resultSnapshot,searchKeys} from '../src/history.ts'
import {criteriaOf} from '../src/filters.ts'

const steps=[{id:1,mode:'search',text:'researchers',active:true},{id:2,mode:'filter',text:'Berkeley',active:true}]
const criteria=criteriaOf(steps)
const [a,b]=criteria
const key=t=>filterKey(t,false)
const web={id:'1',name:'Alex Example',location:'Berkeley, CA',role:'Scientist',point:[37.87,-122.27],network:false,evidence:[]}
const copy={...web,id:'other',status:'confirmed',note:'Only verified for one filter'}
const left={...web,id:'left',name:'Lee Left'}
const right={...web,id:'right',name:'Ray Right'}
const joint={...web,id:'joint',name:'Robin Joint'}
const options=()=>({criteria,cache:new SearchCache(),logs:new Map(),only:false,signal:new AbortController().signal})

test('reuse A, prepare B, and preserve independent results, overlap, and joint-only discoveries',async()=>{
 const opts=options(),{cache,logs}=opts
 cache.remember(key(a),[a],[web,left])
 const calls=[]
 const pair=await prepareFilters({...opts,load:async text=>{calls.push(text);return {text,people:[copy,right],activity:[]}}})
 assert.deepEqual(calls,[b])
 assert.deepEqual(pair.common.map(p=>p.name),[web.name])
 assert.equal(pair.common[0].status,undefined)
 saveFilters(pair.singles,false,undefined,cache,logs)
 const {root}=searchKeys(steps,false)
 cache.remember(root,criteria,combine([joint],pair.common))
 assert.deepEqual(cache.get(root).map(p=>p.id),['joint','1'])
 assert.deepEqual(cache.get(key(a)).map(p=>p.id),['1','left','joint'])
 assert.deepEqual(cache.get(key(b)).map(p=>p.id),['other','right','joint'])
 const repeated=await prepareFilters({...opts,load:async text=>{calls.push(text)}})
 assert.deepEqual(calls,[b])
 assert.deepEqual(repeated.common.map(p=>p.id),['1'])
})

test('different people with the same name, ambiguous matches, and contradictory evidence stay separate',()=>{
 assert.deepEqual(overlap([web],[{...copy,location:'Miami, FL'}]),[])
 assert.deepEqual(overlap([web],[{...copy,status:'conflicting'}]),[])
 assert.deepEqual(overlap([web],[copy,{...copy,id:'3'}]),[])
 assert.equal(overlap([{...web,network:true}],[{...copy,networkId:web.id}])[0].network,true)
})

test('skip sorts, inactive chips, duplicate queries, and groups with more than two criteria',async()=>{
 const opts=options()
 const calls=[]
 const load=async text=>{calls.push(text);return {text,people:[],activity:[]}}
 for(const criteria of [[a],[a,' Researchers '],[a,b,'c']])assert.equal(await prepareFilters({...opts,criteria,load}),undefined)
 await prepareFilters({...opts,criteria:criteriaOf([...steps,{active:true,mode:'sort',text:'age'},{active:false,mode:'filter',text:'music'}]),load})
 assert.deepEqual(calls,[a,b])
})

test('scope, cancellation, and failures are isolated, including cached empty lists',async()=>{
 const opts=options(),controller=new AbortController()
 opts.cache.remember(key(a),[a],[])
 const load=async text=>{if(text===b)throw Error('Unavailable');return {text,people:[left],activity:[]}}
 const empty=await prepareFilters({...opts,load})
 assert.deepEqual(empty.singles.map(s=>s.people),[[]])
 const area={south:37,north:38,west:-123,east:-122}
 const scoped=await prepareFilters({...opts,area,load})
 assert.deepEqual(scoped.singles.map(s=>s.people),[[left]])
 const pending=prepareFilters({...opts,load,signal:controller.signal})
 controller.abort()
 assert.equal(await pending,undefined)
})

test('history restores both network filters and their intersection, keeping private data out of storage',async()=>{
 const opts=options()
 const privateRow={...web,network:true,email:'private@example.org'}
 const pair=await prepareFilters({...opts,only:true,load:async text=>({text,people:[privateRow],activity:[]})})
 const entry={id:'r',group:'g',steps,at:1,networkOnly:true,activity:[],...resultSnapshot(pair.common),
  filters:pair.singles.map(({text,people,activity})=>({text,...resultSnapshot(people),activity}))}
 assert.doesNotMatch(JSON.stringify(entry),/private@example.org/)
 const {cache,rows}=restoreSearch(entry,[],[privateRow])
 assert.equal(rows[0].id,privateRow.id)
 for(const text of criteria){
  assert.equal(cache.get(filterKey(text,true))[0].id,privateRow.id)
  assert.equal(cache.get(key(text)),undefined)
  assert.deepEqual(restoreSearch(entry,[],[]).cache.get(filterKey(text,true)),[])
 }
})
