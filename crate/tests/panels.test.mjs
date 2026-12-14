import {test} from 'node:test'
import assert from 'node:assert/strict'
import {panelLayout} from '../src/panels.ts'

test('closing and reopening the map sidebar preserves the history fold',()=>{
 for(const mode of ['all','current']){
  const open=panelLayout(mode,false,true,true)
  assert.equal(open.results,true)
  assert.equal(open.recent,mode==='all')
  assert.equal(open.stacked,true)
  const closed=panelLayout(open.toggle,false,true,true)
  assert.equal(closed.results||closed.recent||closed.stacked,false)
  assert.equal(closed.available,true)
  assert.equal(closed.toggle,mode)
 }
})

test('the main list remains visible regardless of the map sidebar preference',()=>{
 for(const mode of ['all','current','hidden','hidden-current']){
  const pane=panelLayout(mode,true,true,true)
  assert.equal(pane.results,true)
  assert.equal(pane.stacked,false)
  assert.equal(pane.recent,mode==='all')
  assert.equal(panelLayout(pane.toggle,true,true,true).recent,!pane.recent)
 }
})

test('the home screen can always restore saved history and omits an empty panel',()=>{
 for(const list of [true,false]){
  for(const mode of ['all','current','hidden','hidden-current']){
   const empty=panelLayout(mode,list,false,false)
   assert.equal(empty.available||empty.open||empty.recent,false)
   const home=panelLayout(mode,list,false,true)
   assert.equal(home.available,true)
   assert.equal(panelLayout(home.toggle,list,false,true).recent,!home.recent)
  }
 }
})

test('a first search has a map panel toggle without a history fold or empty list sidebar',()=>{
 const map=panelLayout('all',false,true,false)
 assert.equal(map.available,true)
 assert.equal(map.stacked,false)
 assert.equal(panelLayout(map.toggle,false,true,false).open,false)
 assert.equal(panelLayout('all',true,true,false).available,false)
})
