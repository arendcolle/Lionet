import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {cityLookup} from '../src/places.ts'
import {inside,areaLevel} from '../src/area.ts'
import {atlasPlaces,placeFinder} from '../src/mapPlaces.ts'

const require=createRequire(import.meta.url)
const regions=[
 ...atlasPlaces(require('us-atlas/states-10m.json'),'states'),
 ...atlasPlaces(require('world-atlas/countries-50m.json'),'countries')
]
const {cities}=cityLookup(require('../public/cities.json'))
const find=placeFinder(cities,regions,require('../public/map-cities.json'))

test('city navigation uses the local pin coordinates with full or abbreviated state names',()=>{
 const sf=find('SF')[0]
 assert.equal(sf.name,'San Francisco, CA')
 assert.equal(areaLevel(sf.area),'city')
 assert.equal(find('San Francisco, California, USA')[0],sf)
 assert.equal(find('san fran')[0],sf)
 assert(inside(sf.area,[37.775,-122.4194444]))
 assert(!inside(sf.area,[37.8691,-122.2696]))
 assert(inside(find('Bay Area')[0].area,[37.8691,-122.2696]))
})

test('cities with the same name retain distinct options and honor an explicit region',()=>{
 assert.equal(find('Paris')[0].name,'Paris, France')
 assert.equal(find('Paris, Texas')[0].name,'Paris, TX')
 assert.equal(find('Milan')[0].name,'Milan, Italy')
 assert.deepEqual(find('berkeley').slice(0,2).map(p=>p.name),['Berkeley, CA','Berkeley, IL'])
 assert.equal(find('New York')[0].kind,'City')
 assert.equal(find('New York')[1].kind,'State')
})

test('Belgian place names support common local spellings and diacritics',()=>{
 assert.equal(find('gent')[0].name,'Ghent, Belgium')
 assert.equal(find('Liège')[0],find('liege')[0])
 assert.equal(find('Brussel')[0].name,'Brussels, Belgium')
 assert.equal(find('Leuven, Belgium')[0].name,'Leuven, Belgium')
 assert(inside(find('Vlaanderen')[0].area,[50.88,4.7]))
})

test('states and countries use atlas bounds, and unknown places produce no match',()=>{
 assert.equal(find('CA')[0].kind,'State')
 assert(inside(find('california')[0].area,[37.775,-122.4194444]))
 assert.equal(find('Belgium')[0].kind,'Country')
 assert.equal(areaLevel(find('USA')[0].area),undefined)
 assert.deepEqual(find(' '),[])
 assert.deepEqual(find('zzzzunknownplace'),[])
})
