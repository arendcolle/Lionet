import {test} from 'node:test'
import assert from 'node:assert/strict'
import {recentGroups,rememberSearch,restoreSearch,searchKeys,snapshot,resultSnapshot,resultNames,storageKey,readHistory,writeHistory} from '../src/history.ts'

const base={id:1,mode:'search',text:'music',active:true}
const location={id:2,mode:'filter',text:'in Berkeley',active:true}
const sort={id:3,mode:'sort',text:'researchers first',active:true}
const first={id:'web-1',name:'Test A',network:false,evidence:[],role:'Founder',location:'Berkeley'}
const second={...first,id:'web-2',name:'Test B',role:'Researcher'}
const broad={id:'1',group:'a',at:1,steps:[base],view:'map',networkOnly:false,people:[first],activity:[]}
const refined={...broad,id:'2',steps:[base,location,sort],view:'list',people:[first,second],order:[second.id,first.id],activity:[{kind:'query',label:'music Berkeley'}]}

test('sort changes keep the latest order in a single search entry',()=>{
 const recent=rememberSearch([broad,{...refined,steps:[base,location]}],refined)
 assert.deepEqual(recent,[refined,broad])
 const {rows,cache,logs,root}=restoreSearch(recent[0],recent,[])
 assert.deepEqual(rows,[second,first])
 assert.deepEqual(logs.get(root),refined.activity)
 assert.deepEqual(cache.get(root),[first,second])
 assert.deepEqual(cache.get(searchKeys([base],false).root).map(p=>p.id),[first.id,second.id])
})

test('only network IDs are persisted and restored against accessible contacts',()=>{
 const saved={...first,id:'db-1',network:true,email:'old@example.org',bio:'private'}
 const entry={...broad,people:snapshot([saved,second])}
 assert.deepEqual(entry.people,['db-1',second])
 assert.deepEqual(restoreSearch(entry,[entry],[]).rows,[second])
 const latest={...saved,email:'new@example.org'}
 assert.deepEqual(restoreSearch(entry,[entry],[latest]).rows,[latest,second])
})

test('restoring a refinement excludes other search sessions',()=>{
 const {cache}=restoreSearch(refined,[{...broad,group:'b'},refined],[])
 assert.equal(cache.get(searchKeys([base],false).root),undefined)
})

test('history survives reload, is isolated per account, and clears',()=>{
 const data=new Map()
 const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
 }})
 try{
  const key=storageKey('one')
  writeHistory(key,[refined,broad])
  assert.deepEqual(readHistory(key),[refined,broad])
  assert.deepEqual(readHistory(storageKey('two')),[])
  assert.deepEqual(readHistory(storageKey()),[])
  writeHistory(key,[])
  assert.deepEqual(readHistory(key),[])
  data.set(key,'{')
  assert.deepEqual(readHistory(key),[])
 }finally{
  if(before)Object.defineProperty(globalThis,'localStorage',before)
  else delete globalThis.localStorage
 }
})
test('history keeps runs beyond the old 30-entry limit, including empty results',()=>{
 let entries=[]
 for(let i=0;i<40;i++)entries=rememberSearch(entries,{...broad,id:String(i),steps:[{...base,text:'query '+i}],people:[]})
 assert.equal(entries.length,40)
 assert.equal(entries[0].id,'39')
 assert.equal(entries.at(-1).id,'0')
})

test('repeated queries preserve earlier results and their own ranking',()=>{
 const previous={...broad,at:100}
 const later={...broad,id:'run2',at:200,people:[first,second],order:[second.id,first.id]}
 const entries=rememberSearch([previous],later)
 assert.equal(entries.length,2)
 assert.equal(resultNames(entries[0]),'Test B, Test A')
 assert.equal(resultNames(entries[1]),'Test A')
 assert.deepEqual(restoreSearch(previous,entries,[]).rows,[first])
 assert.deepEqual(restoreSearch(later,entries,[]).rows,[second,first])
 const after=rememberSearch(entries,{...later,order:undefined})
 assert.equal(after.length,2)
 assert.equal(resultNames(after[0]),'Test A, Test B')
})

test('matched network profiles regain public sources and checks only with current network access',()=>{
 const profile={...first,network:true,id:'id-only',email:'private',bio:'private'}
 const web={url:'https://example.org/role',quote:'Researcher',field:'verification'}
 const match={...profile,reason:'Search match',status:'confirmed',note:'Current',evidence:[web,{field:'email',quote:'private',url:'https://example.org'}]}
 const entry={...broad,...resultSnapshot([match])}
 assert.doesNotMatch(JSON.stringify(entry),/private|Test A/)
 assert.deepEqual(restoreSearch(entry,[entry],[]).rows,[])
 const [restored]=restoreSearch(entry,[entry],[{...profile,role:'Updated'}]).rows
 assert.equal(restored.status,'confirmed')
 assert.equal(restored.note,'Current')
 assert.equal(restored.role,'Updated')
 assert.deepEqual(restored.evidence,[web])
})

test('the map sidebar keeps the three latest prompts in their saved order',()=>{
 const archived={...broad,id:'oldest'}
 const latest={...broad,id:'third',people:[first,second],order:[second.id,first.id]}
 const history=[latest,refined,broad,archived]
 const groups=recentGroups(history,[],'')
 assert.deepEqual(groups.map(r=>r.entry.id),['third','2','1'])
 assert.deepEqual(groups.map(r=>r.label),['music','music + in Berkeley','music'])
 assert.deepEqual(groups[0].people,[second,first])
 assert.deepEqual(groups[2].people,[first])
 assert.deepEqual(recentGroups(history,[],'third').map(r=>r.entry.id),['2','1'])
})
test('sidebar respects saved map bounds, live area filters, and staff access',()=>{
 const area={north:38,south:37,east:-122,west:-123}
 const local={...first,point:[37.85,-122.25]}
 const contact={...second,network:true,point:[40,-70]}
 const item={...broad,people:[local,contact.id]}
 assert.deepEqual(recentGroups([item],[],'')[0].people,[local])
 assert.deepEqual(recentGroups([item],[contact],'')[0].people,[local,contact])
 assert.deepEqual(recentGroups([item],[contact],'',area)[0].people,[local])
 assert.deepEqual(recentGroups([{...item,area}],[contact],'')[0].people,[local])
})
