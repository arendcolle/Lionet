import test from 'node:test'
import assert from 'node:assert/strict'
import {SearchCache} from '../src/searchCache.ts'
import {criteriaOf,isolate,plan,without} from '../src/filters.ts'

const name={id:1,active:true,mode:'search',text:'Milan'}
const surname={id:2,active:true,mode:'filter',text:'license'}
const city={id:3,active:true,mode:'filter',text:'Berkeley'}
const sort={id:4,active:true,mode:'sort',text:'alphabetical'}
const milan={id:'web-a',network:false,name:'Milan Van Example',location:'Berkeley, CA',role:'Researcher',point:[37,-122],evidence:[{field:'name',url:'https://example.org/milan'}]}
const other={...milan,id:'web-b',name:'Milan Test',evidence:[]}
const key=steps=>plan(steps,false).map(a=>JSON.stringify([a.mode,a.text])).join('')
const save=(cache,steps,people)=>cache.remember(key(steps),criteriaOf(steps),people)
const names=people=>people.map(p=>p.name)

test('Milan → license → remove license keeps the person after an initial miss',()=>{
 const cache=new SearchCache()
 const both=[name,surname]
 save(cache,[name],[])
 save(cache,both,[milan])
 assert.deepEqual(cache.get(key(without(both,2))),[milan])
 assert.deepEqual(cache.get(key(isolate(both,1))),[milan])
 assert.deepEqual(save(cache,[name],[]),[milan])
 cache.clear()
 assert.equal(cache.get(key([name])),undefined)
 assert.deepEqual(save(cache,[name],[]),[])
})

test('retention works across multiple levels and arbitrary chip removal',()=>{
 const cache=new SearchCache()
 save(cache,[name],[other])
 save(cache,[name,surname],[])
 save(cache,[name,surname,city],[milan])
 assert.deepEqual(names(cache.get(key([name]))),[other.name,milan.name])
 assert.deepEqual(cache.get(key([name,surname])),[milan])
 assert.deepEqual(save(cache,[name,city],[]),[milan])
 assert.deepEqual(save(cache,[city],[]),[milan])
 assert.deepEqual(save(cache,[name,{...city,text:'Seattle'}],[]),[])
 assert.deepEqual(save(cache,[{...name,text:'Mila'}],[]),[])
})

test('repeated discoveries preserve evidence and keep distinct namesakes',()=>{
 const cache=new SearchCache()
 const namesake={...milan,id:'web-x',location:'Seattle, WA',evidence:[]}
 save(cache,[name],[milan,namesake])
 save(cache,[name,surname],[{...milan,id:'web-new',evidence:[...milan.evidence,{field:'role',url:'https://example.org/lab'}]}])
 const broad=cache.get(key([name]))
 assert.deepEqual(broad.map(p=>p.id),[milan.id,namesake.id])
 assert.equal(broad[0].evidence.length,2)
 assert.equal(broad[1].evidence.length,0)
})

test('verification follows retained profiles and stale sorted lists are discarded',()=>{
 const cache=new SearchCache()
 save(cache,[name],[other])
 cache.sort(key([name,sort]),[other])
 save(cache,[name,surname],[milan])
 cache.verify(key([name,surname]),ps=>ps.map(p=>({...p,note:'Verified source'})))
 assert.equal(cache.get(key([name,sort])),undefined)
 const [first,second]=cache.get(key([name]))
 assert.equal(first.note,undefined)
 assert.equal(second.note,'Verified source')
 assert.deepEqual(second.point,milan.point)
})

test('network records keep separate IDs and take precedence over duplicate web profiles',()=>{
 const cache=new SearchCache()
 const network={...milan,id:'db-1',network:true}
 save(cache,[name],[milan])
 save(cache,[name,surname],[network,{...network,id:'db-2'}])
 assert.deepEqual(cache.get(key([name])).map(p=>p.id),['db-1','db-2'])
})
