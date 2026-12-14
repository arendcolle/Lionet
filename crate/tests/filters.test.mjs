import {test} from 'node:test'
import assert from 'node:assert/strict'
import {isolate,without,change} from '../src/filters.ts'
const search={mode:'search',text:'researchers',id:1,active:true}
const city={mode:'filter',text:'Berkeley',id:2,active:true}
const field={mode:'filter',text:'music',id:3,active:true}
const all=[search,city,field]
test('isolate preserves all chips in order and apply all restores them',()=>{
 const selected=isolate(all,2)
 assert.deepEqual(selected.filter(s=>s.active),[city])
 assert.deepEqual(isolate(selected,null),all)
})
test('editing replaces the same chip, without duplicating it',()=>{
 const edited={...city,text:'San Francisco'}
 assert.deepEqual(change(all,edited),[search,edited,field])
})
test('add to the active filters and keep the others available',()=>{
 const selected=isolate([search,city],2)
 assert.deepEqual(change(selected,field),[{...search,active:false},city,field])
})
test('removing a chip preserves the rest, including after isolation',()=>{
 assert.deepEqual(without(all,1),[city,field])
 assert.deepEqual(without(isolate(all,2),2),[search,field])
 assert.deepEqual(without([search],1),[])
})
import {plan} from '../src/filters.ts'
test('new filters produce a single fresh discovery query with every active criterion',()=>{
 const actions=plan(all,false)
 assert.equal(actions.length,1)
 assert.equal(actions[0].mode,'search')
 assert.match(actions[0].text,/all of these criteria/)
 assert.deepEqual(actions[0].text.split('\n').slice(1),['- researchers','- Berkeley','- music'])
 assert.deepEqual(plan(isolate(all,2),false),[{mode:'search',text:'Berkeley'}])
 assert.deepEqual(plan(isolate(all,2),true),[{mode:'filter',text:'Berkeley'}])
 assert.deepEqual(plan(without(all,1),false)[0].text.split('\n').slice(1),['- Berkeley','- music'])
})
test('sorting follows discovery and stays out of the query',()=>{
 const order={mode:'sort',text:'alphabetically',id:4,active:true}
 const [query,sort]=plan([search,order,city],false)
 assert.deepEqual(query,plan([search,city],false)[0])
 assert.deepEqual(sort,order)
})
test('a new filter alongside an isolated one excludes paused criteria',()=>{
 const actions=plan(change(isolate([search,city],2),field),false)
 assert.deepEqual(actions[0].text.split('\n').slice(1),['- Berkeley','- music'])
})
