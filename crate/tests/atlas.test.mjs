import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {feature} from 'topojson-client'
import {coastlines} from '../src/coastlines.ts'
const atlas=createRequire(import.meta.url)('world-atlas/countries-50m.json')
test('the overview never draws a coastline through the whole viewport',()=>{
 const land=feature(atlas,atlas.objects.land).features[0].geometry
 const {coordinates}=coastlines(land)
 for(const polygon of coordinates)for(const ring of polygon){
  assert.deepEqual(ring[0],ring.at(-1))
  for(let i=1;i<ring.length;i++){
   const [x,y]=ring[i]
   assert.ok(Math.abs(x-ring[i-1][0])<=180||y===-90)
  }
 }
})
