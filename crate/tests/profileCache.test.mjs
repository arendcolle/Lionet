import test from 'node:test'
import assert from 'node:assert/strict'
import {freshProfile,profileKey} from '../api/_profileCache.mjs'

const week=7*24*60*60*1000
const now=Date.UTC(2026,11,14,12)
test('a profile expires exactly seven days after the check, including across month boundaries',()=>{
 assert(freshProfile({checkedAt:now-week+1},now))
 assert.equal(freshProfile({checkedAt:now-week},now),false)
 for(const checkedAt of [undefined,null,'yesterday',0,NaN,now+1])assert.equal(freshProfile({checkedAt},now),false)
})
test('cache keys survive new discovery IDs, separate namesakes, and resolve network links',()=>{
 const p={name:'Alex Example',id:'one',evidence:[{field:'name',url:'https://example.org/a'}]}
 assert.equal(profileKey(p),profileKey({...p,id:'two',name:' alex   example '}))
 assert.notEqual(profileKey(p),profileKey({...p,evidence:[{field:'name',url:'https://example.org/b'}]}))
 assert.notEqual(profileKey({...p,evidence:[]}),profileKey({...p,evidence:[],id:'two'}))
 assert.equal(profileKey({...p,network:true}),profileKey({...p,networkId:'one',id:'two'}))
})
