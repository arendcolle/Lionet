import {cities} from './cityLabels'
import L from 'leaflet'
import {feature,mesh} from 'topojson-client'
import {coastlines} from './coastlines'
import {atlasPlaces} from './mapPlaces'
import type {Topology,Objects,GeometryCollection,MultiPolygon} from 'topojson-specification'
import worldUrl from 'world-atlas/countries-50m.json?url'
import statesUrl from 'us-atlas/states-10m.json?url'

const load=async(url:string)=>{
 const response=await fetch(url)
 if(!response.ok)throw Error('Atlas unavailable')
 return response.json()
}
let outlines:Promise<[Topology<Objects>,Topology<Objects>]>|undefined
function boundaries(){
 return outlines??=Promise.all([load(worldUrl),load(statesUrl)])
}
export async function mapRegions(){
 const [world,us]=await boundaries()
 return [...atlasPlaces(us,'states'),...atlasPlaces(world,'countries')]
}
async function geography(){
 const [[world,us],lakes]=await Promise.all([boundaries(),load('/lakes.json')])
 return {
  land:coastlines(feature(world,(world.objects.land as GeometryCollection).geometries[0] as MultiPolygon).geometry),
  borders:mesh(world,world.objects.countries,(a,b)=>a!==b),
  states:mesh(us,us.objects.states,(a,b)=>a!==b),
  lakes
 }
}
let data:ReturnType<typeof geography>|undefined

// Place labels in priority order. Avoid overlaps as country widths change with zoom.
type Label=[string,number,number,number?]
const regions:Label[]=[
 ['Canada',56,-107],['United States',39,-99],['Mexico',24,-103,3],['Brazil',-10,-52],
 ['Greenland',72,-42],['Russia',61,92],['China',36,104],['India',22,79],['Australia',-25,134],
 ['Algeria',28,2,3],['Egypt',26,30,3],['Nigeria',9,8,3],['South Africa',-30,24,3],
 ['Argentina',-40,-67,3],['Colombia',4,-73,3.5],['Peru',-10,-76,3.5],['Venezuela',7,-66,4],
 ['France',46.7,2,3.9],['Spain',40,-4,3.9],['Germany',51,10,4.2],['Italy',42.8,12,4.4],['Poland',52,19,4],
 ['Ukraine',49,32,3.5],['Türkiye',39,35,3.25],['Saudi Arabia',23,45,3.4],['Iran',32,54,3.5],
 ['Sudan',16,30,3.5],['Mali',17,-3,3.5],['Morocco',32,-6,4],['Libya',27,17,3.5],['Ethiopia',8,40,3.5],
 ['Kazakhstan',48,67,3],['Mongolia',47,104,3],['Japan',37,139,3.7],['Indonesia',-4,116,3.4],
 ['Sweden',62,15,4],['Finland',65,26,4],['Iceland',65,-19,3.8],['Norway',61,8,4.6],
 ['Cuba',22,-79,4.4],['Ireland',53,-8,5],['Belgium',50.7,4.5,5.5],['Romania',46,25,4.5],
 ['Pakistan',30,69,4],['New Zealand',-43,171,4],['Thailand',16,101,4.5],['Chile',-30,-71,4.5]
]
const oceans:Label[]=[
 ['North Atlantic',34,-39,2.8],['North Pacific',29,-153,2.8],['South Atlantic',-22,-17,2.8],
 ['Indian Ocean',-15,78,2.8],['South Pacific',-21,-119,2.8]
]
export type Place={point:L.LatLngTuple,city:string}
function labelLayer(map:L.Map,points:Place[]){
 const labels=L.layerGroup(),viewport=map.getPixelBounds()
 const boxes=points.map(({point})=>{
  const {x,y}=map.project(point)
  return L.bounds([x-23,y-23],[x+23,y+23])
 })
 const controls=map.getContainer().closest('main')?.querySelectorAll('header > *, .prompt, .zoom')
 const frame=map.getContainer().getBoundingClientRect()
 for(const control of controls||[]){
  const box=control.getBoundingClientRect()
  if(box.top>=frame.bottom||box.left>=frame.right||box.right<=frame.left)continue
  const x=viewport.min!.x-frame.left,y=viewport.min!.y-frame.top
  boxes.push(L.bounds([box.left+x-8,box.top+y-8],[box.right+x+8,box.bottom+y+8]))
 }
 const z=map.getZoom()
 // Place a city next to an isolated pin before filling the other labels.
 if(points.length<=12){
  for(const {point,city} of points){
   if(!city||city.length>24||points.some(other=>other.point!==point&&map.project(other.point).distanceTo(map.project(point))<46))continue
   const p=map.project(point),width=city.length*7+10
   for(const side of [1,-1]){
    const x=p.x+side*(30+width/2)
    const bounds=L.bounds([x-width/2,p.y-14],[x+width/2,p.y+14])
    if(!viewport.contains(bounds)||boxes.some(b=>b.intersects(bounds)))continue
    boxes.push(bounds)
    const label=document.createElement('span')
    label.textContent=city
    const icon=L.divIcon({className:'atlasLabel city nearby',html:label,iconSize:[width,18]})
    L.marker(map.unproject([x,p.y]),{icon,pane:'atlasLabels',interactive:false,keyboard:false}).addTo(labels)
    break
   }
  }
 }
 function add(list:Label[],type:string,min:number){
  for(const [text,lat,lon,start=min] of list){
   if(z<start)continue
   const {x,y}=map.project([lat,lon])
   const width=text.length*(type==='city'?6.4:9)+12
   const bounds=L.bounds([x-width/2-6,y-13],[x+width/2+6,y+13])
   if(!viewport.contains(bounds)||boxes.some(b=>b.intersects(bounds)))continue
   boxes.push(bounds)
   const icon=L.divIcon({className:'atlasLabel '+type,html:text,iconSize:[width,18]})
   L.marker([lat,lon],{icon,pane:'atlasLabels',interactive:false,keyboard:false}).addTo(labels)
  }
 }
 add(regions,'region',1)
 add(oceans,'ocean',2.8)
 add(cities,'city',2.5)
 return labels
}

export function addBasemap(m:L.Map,points:()=>Place[],onDetail:(detail:boolean)=>void,onError:(error:boolean)=>void){
 const pane=m.createPane('atlasLabels')
 pane.setAttribute('aria-hidden','true');pane.style.zIndex='405';pane.style.pointerEvents='none'
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,noWrap:true})
  .on('tileerror',()=>onError(true)).on('tileload',()=>onError(false))
 let overview:L.LayerGroup|undefined,labels:L.LayerGroup|undefined,disposed=false,fallback=false
 function sync(){
  const detail=fallback||m.getZoom()>=7.5
  labels?.remove()
  if(detail){
   overview?.remove()
   if(!m.hasLayer(tiles))tiles.addTo(m)
  }else if(overview){
   tiles.remove()
   overview.addTo(m)
   labels=labelLayer(m,points()).addTo(m)
   onError(false)
  }
  onDetail(detail)
 }
 m.on('moveend',sync)
 sync()
 data??=geography()
 data.then(atlas=>{
  if(disposed)return
  const renderer=L.canvas({padding:.2})
  const options={interactive:false,renderer,smoothFactor:.55}
  const layer=(shape:GeoJSON.GeoJsonObject,style:L.PathOptions)=>L.geoJSON(shape,{...options,style})
  overview=L.layerGroup([
   layer(atlas.land,{fillColor:'#e4e7e8',fillOpacity:1,stroke:false}),
   layer(atlas.states,{color:'#fff',weight:.85}),
   layer(atlas.borders,{color:'#fff',weight:1}),
   layer(atlas.lakes,{fillColor:'#fff',fillOpacity:1,stroke:false})
  ])
  sync()
 }).catch(()=>{if(!disposed){fallback=true;sync()}})
 return ()=>{disposed=true;m.off('moveend',sync)}
}
