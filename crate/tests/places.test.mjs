import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cityLookup,norm} from '../src/places.ts'
import {locateHistory,savedMatches,recentGroups,restoreSearch} from '../src/history.ts'
import {inView} from '../src/area.ts'

const rows=JSON.parse(readFileSync(new URL('../public/cities.json',import.meta.url)))
const {locate,cities}=cityLookup(rows)
const sf={north:37.82,south:37.71,west:-122.52,east:-122.36}
const old={id:'web',name:'Example Person',location:'San Francisco, CA',point:[37.621944,-122.381944],network:false,evidence:[]}
const center=[37.775,-122.4194444]

test('San Francisco maps to the city, separately from South San Francisco and Berkeley',()=>{
 for(const location of ['San Francisco, CA','San Francisco, California','San Francisco, CA, USA','San Francisco, CA, United States']){
  assert.deepEqual(locate({...old,location,point:undefined}).point,center)
  assert.deepEqual(locate({...old,location}).point,center)
 }
 assert.deepEqual(locate({...old,location:'South San Francisco, CA',point:undefined}).point,[37.65382,-122.4347])
 assert.deepEqual(locate({...old,location:'Berkeley, CA',point:undefined}).point,[37.8691,-122.2696])
 assert.deepEqual(inView([old],sf),[])
 assert.equal(inView([locate(old)],sf).length,1)
})

test('city and region keys are unique, all former duplicate coordinates resolve consistently',()=>{
 assert.equal(new Set(cities.map(([city])=>norm(city))).size,rows.length)
 const corrected=rows.filter(row=>row.former)
 assert.equal(corrected.length,125)
 const reverse=cityLookup([...rows].reverse())
 for(const {city,state,latitude,longitude,former} of corrected){
  const location=city+', '+state
  for(const point of former){
   const p={...old,location,point}
   assert.deepEqual(locate(p).point,[latitude,longitude])
   assert.deepEqual(reverse.locate({...p,network:true}).point,[latitude,longitude])
  }
 }
})

test('preserve specific coordinates and unmapped people',()=>{
 const exact={...old,network:true,point:[37.799,-122.403]}
 assert.equal(locate(exact),exact)
 const unknown={...old,location:'',point:undefined}
 assert.equal(locate(unknown),unknown)
})

test('history pins are corrected before map filtering, including past runs and repeat searches',()=>{
 const entry={id:'1',at:1,group:'1',steps:[{active:true,mode:'search',text:'team'}],networkOnly:false,area:sf,people:[old],count:0,activity:[]}
 const history=locateHistory([entry],locate)
 assert.equal(history[0].count,1)
 assert.deepEqual(recentGroups(history,[],'',sf)[0].people[0].point,center)
 assert.deepEqual(savedMatches(history,['team'],[],sf)[0].point,center)
 assert.deepEqual(restoreSearch(history[0],history,[]).rows[0].point,center)
 assert.equal(entry.count,0)
 assert.deepEqual(old.point,[37.621944,-122.381944])
})
