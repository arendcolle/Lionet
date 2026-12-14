import {test} from 'node:test'
import assert from 'node:assert/strict'
import {wheelStep} from '../src/mapZoom.ts'

test('small trackpad movements stay proportional and reverse cleanly',()=>{
 const step=deltaY=>wheelStep({deltaY,deltaMode:0,ctrlKey:false})
 assert.equal(step(2),2*step(1))
 assert.equal(step(2)+step(-2),0)
 assert.ok(step(-1)>0&&step(-1)<.01)
})

test('one wheel event stays below one zoom level across delta modes',()=>{
 for(const deltaMode of [0,1,2]){
  const step=wheelStep({deltaY:1200,deltaMode,ctrlKey:false})
  assert.ok(step<0&&step>-1)
 }
 assert.equal(wheelStep({deltaY:3,deltaMode:1}),wheelStep({deltaY:60,deltaMode:0}))
})

test('precision pinch moves the map by the requested scale',()=>{
 const step=wheelStep({deltaY:-100*Math.log(1.2),deltaMode:0,ctrlKey:true})
 assert.ok(Math.abs(2**step-1.2)<1e-8)
})
