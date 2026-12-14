import test from 'node:test'
import assert from 'node:assert/strict'
import {grade, mayStart} from './score.mjs'

const a = {name:'Zoë Test', evidence:[{url:'https://example.org',quote:'Zoë Test'}]}
const b = {...a,name:'Lee Example'}
const question = {expected:'Zoe Test',maxRank:1}
const steps = [{kind:'query'}]

test('inclusion, first rank, source presence, and observable search activity are separate requirements',()=>{
  assert.equal(grade(question,[a],steps).pass,true)
  const empty=grade(question,[],steps)
  assert.deepEqual([empty.pass,empty.rank,empty.cited],[false,null,false])
  assert.equal(grade(question,[b,a],steps).rank,2)
  assert.equal(grade(question,[b,a],steps).pass,false)
  assert.equal(grade(question,[a],[]).pass,false)
  assert.equal(grade(question,[a,{...b,evidence:[]}],steps).pass,false)
})

test('a complete roster must include every expected name exactly once and exclude bystanders',()=>{
  const roster={...question,roster:[a.name,b.name]}
  assert.equal(grade(roster,[a,b],steps).pass,true)
  for(const rows of [[a],[a,a],[a,b,b],[a,b,{...b,name:'Other Person'}]]){
    assert.equal(grade(roster,rows,steps).pass,false)
  }
})

test('charge reserve fails closed at missing, invalid, and over-budget amounts',()=>{
  for(const value of [undefined,null,NaN,Infinity,-1,'0',0.50001,2])assert.equal(mayStart(value),false)
  for(const value of [0,0.25,0.5])assert.equal(mayStart(value),true)
})
