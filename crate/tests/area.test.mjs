import {test} from 'node:test'
import assert from 'node:assert/strict'
import {areaLevel,searchArea,inAreaQuery,inView} from '../src/area.ts'
import {rememberSearch,restoreSearch} from '../src/history.ts'

const area={south:26.83589,north:43.48232,west:-111.29582,east:-82.10697}
const cities=[['Bowlegs, OK',35.1,-96.7],['Chicago, IL',41.88,-87.63],['Boston, MA',42.36,-71.06]]
const a={id:'a',name:'A',point:[41.88,-87.63],network:false,evidence:[]}
const b={...a,id:'b',point:[42.36,-71.06]}
const c={...a,id:'c',point:undefined}

test('a viewport includes edge pins, preserves order, and clears without losing unmapped profiles',()=>{
 const edge={...a,id:'d',point:[area.south,area.east]}
 const rows=[c,edge,b,a]
 assert.deepEqual(inView(rows,area),[edge,a])
 assert.equal(inView(rows),rows)
 assert.deepEqual(inView(rows,{...area,east:-90}),[])
})

test('world, national and multi-state views clear the scope and leave the query alone',()=>{
 for(const wide of [
  {south:-80,north:80,west:-180,east:180},
  {south:25,north:49,west:-125,east:-66},
  area,
  {south:30,north:31,west:-115,east:-90},
  {south:30,north:50,west:-90,east:-89}
 ]){
  assert.equal(searchArea(wide),undefined)
  assert.equal(inAreaQuery('Paul',wide,cities),'Paul')
  assert.deepEqual(inView([a,b,c],searchArea(wide)),[a,b,c])
 }
})
test('state views use the places in view and retain explicit search criteria',()=>{
 const state={south:38,north:43,west:-91,east:-86}
 assert.equal(areaLevel(state),'state')
 assert.equal(searchArea(state),state)
 const query=inAreaQuery('Paul\n- law',state,cities)
 assert.ok(query.startsWith('Paul\n- law\n'))
 for(const word of ['original search','IL','surrounding region','broader matches'])assert.ok(query.includes(word),word)
 assert.doesNotMatch(query,/Bowlegs|Boston|New York|Denver|Latitude|longitude|must also be within|Chicago/)
})
test('local searches include small places when zoomed in',()=>{
 const town={north:35.2,south:35,east:-96.6,west:-96.8}
 assert.equal(areaLevel(town),'city')
 const query=inAreaQuery('Paul',town,cities)
 assert.match(query,/surrounding region/)
 assert.match(query,/Bowlegs, OK/)
 assert.doesNotMatch(query,/Denver|Chicago|Boston/)
})
test('history keeps a scoped search separate and can restore its visible subset',()=>{
 const original={id:'1',group:'g',steps:[{id:1,mode:'search',text:'Paul',active:true}],networkOnly:false,people:[a,b,c],view:'map',activity:[]}
 const scoped={...original,id:'2',area,count:1}
 const history=rememberSearch([original],scoped)
 assert.equal(history.length,2)
 assert.deepEqual(inView(restoreSearch(scoped,history,[]).rows,scoped.area),[a])
 assert.deepEqual(restoreSearch(original,history,[]).rows,[a,b,c])
})

test('a tight Berkeley view expands discovery to the Bay Area without requiring specific towns',()=>{
 const view={south:37.85,north:37.89,west:-122.3,east:-122.24}
 const query=inAreaQuery('music AI researchers',view,[['Berkeley, CA',37.87,-122.27],['Albany, CA',37.88,-122.29]])
 assert.match(query,/^music AI researchers\n/)
 assert.match(query,/San Francisco metro area/)
 assert.doesNotMatch(query,/Berkeley|Albany|37\.8|122\.2|must|within/)
 assert.deepEqual(inView([a,b,c],view),[])
})
test('an unrecognized area preserves the original prompt',()=>{
 assert.equal(inAreaQuery('Paul',{north:1,south:0,east:1,west:0},[]),'Paul')
})
