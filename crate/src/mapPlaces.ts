import type {Area,City} from './area'
import {codes,stateNames} from './places.ts'
import {feature} from 'topojson-client'
import type {Topology,Objects,GeometryCollection} from 'topojson-specification'

export type MapPlace={name:string,area:Area,kind:'City'|'State'|'Country'|'Region'}
export type WorldCity=[string,string,string,number,number,number]
const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const aliases:Record<string,string>={
 sf:'san francisco ca',nyc:'new york ny','new york city':'new york ny',la:'los angeles ca',
 brugge:'bruges',dc:'washington dc',gent:'ghent',brussel:'brussels',bruxelles:'brussels',
 antwerpen:'antwerp','silicon valley':'san jose ca', 'twin cities':'minneapolis mn','research triangle':'raleigh nc',usa:'united states',us:'united states',uk:'united kingdom',belgie:'belgium',
 'sf bay area':'san francisco bay area','bay area':'san francisco bay area',vlaanderen:'flanders'
}
const stateByCode=new Map(codes.map((code,i)=>[code.toLowerCase(),norm(stateNames[i])]))

// Use map geometry for regions. Frame the mainland when distant territories
// would otherwise zoom the map out to the whole world.
export function atlasPlaces(atlas:Topology<Objects>,layer:'states'|'countries'){
 const places:MapPlace[]=[]
 const shapes=feature(atlas,atlas.objects[layer] as GeometryCollection<{name:string}>)
 for(const {properties,geometry} of shapes.features){
  const name=properties?.name
  if(!name||!['Polygon','MultiPolygon'].includes(geometry.type))continue
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[]
  const area={south:90,north:-90,west:180,east:-180}
  for(const [ring] of polygons){
   for(const [x,y] of ring){
    if(name==='United States of America'&&(x< -126||x> -66||y<24||y>50))continue
    if(name==='France'&&(x< -6||x>10||y<41))continue
    if(name==='Netherlands'&&x<0)continue
    if((name==='Alaska'&&x>0)||(name==='Russia'&&x<0))continue
    area.south=Math.min(area.south,y);area.north=Math.max(area.north,y)
    area.west=Math.min(area.west,x);area.east=Math.max(area.east,x)
   }
  }
  if(area.north>area.south&&area.east>area.west)places.push({name,area,kind:layer==='states'?'State':'Country'})
 }
 return places
}

function city(name:string,lat:number,lng:number):MapPlace{
 const dy=.076,dx=dy/Math.cos(lat*Math.PI/180)
 return {name,kind:'City',area:{north:lat+dy,south:lat-dy,west:lng-dx,east:lng+dx}}
}

export function placeFinder(cities:City[],regions:MapPlace[],world:WorldCity[]){
 const entries:{key:string,short:string,full:string,place:MapPlace,population:number}[]=[]
 const seen=new Set<string>()
 function add(place:MapPlace,short=place.name,full=place.name,population=0){
  const key=norm(place.name),id=place.kind+key
  if(seen.has(id))return
  seen.add(id)
  entries.push({key,short:norm(short),full:norm(full),place,population})
 }
 for(const region of regions)add(region)
 add({name:'San Francisco Bay Area',kind:'Region',area:{west:-122.65,east:-121.75,south:37.22,north:38.05}})
 add({name:'Flanders',kind:'Region',area:{west:2.54,east:5.92,south:50.68,north:51.51}})
 const countries=new Intl.DisplayNames(['en'],{type:'region'})
 const display=new Map<string,string>()
 const local=new Map(cities.map(c=>[norm(c[0]),c]))
 for(const [name,country,state,lat,lng,population] of world){
  if(!display.has(country))display.set(country,countries.of(country)??country)
  const region=state||display.get(country)!
  const label=name+', '+region
  // Reuse the exact pin coordinates where the network already knows a city.
  const match=local.get(norm(label))
  const full=name+' '+(state?stateByCode.get(state.toLowerCase())||state:country)
  add(city(label,match?.[1]??lat,match?.[2]??lng),name,full,population)
 }
 for(const [label,lat,lng] of cities){
  const [name,state]=label.split(', ')
  if(!state&&world.length)continue
  add(city(label,lat,lng),name,state?name+' '+stateByCode.get(state.toLowerCase()):name)
 }
 return (query:string)=>{
  const raw=norm(query).replace(/ (usa|united states|us)$/,'')
  if(!raw)return []
  const q=aliases[raw]??raw
  const state=stateByCode.get(raw)
  const matches:{place:MapPlace,score:number,population:number}[]=[]
  for(const {place,key,short,full,population} of entries){
   let score:number
   if(key===q||full===q||short===q)score=place.kind==='City'&&population<100000?1:0
   else if(place.kind==='State'&&key===state)score=0
   else if(key.startsWith(q)||full.startsWith(q))score=2
   else continue
   matches.push({place,score,population})
  }
  return matches.sort((a,b)=>a.score-b.score||b.population-a.population||a.place.name.length-b.place.name.length).slice(0,5).map(m=>m.place)
 }
}
