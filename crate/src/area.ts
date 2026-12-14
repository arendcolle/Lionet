import {cities as labels} from './cityLabels.ts'
import type {Person} from './people'

export type Area={north:number,south:number,east:number,west:number}
export type City=[string,number,number]

// Use the footprint on the ground, so the cutoff works on phones and wide screens.
export function areaLevel(area?:Area){
 if(!area)return
 const {north,south,east,west}=area
 const height=(north-south)*69.1
 const width=(east-west)*69.1*Math.cos((north+south)*Math.PI/360)
 if(!(height>0&&width>0))return
 const miles=Math.max(width,height)
 if(miles<=60)return 'city'
 if(miles<=500)return 'state'
}

export function searchArea(area?:Area){
 return areaLevel(area)?area:undefined
}

export function inside(area:Area,[lat,lng]:[number,number]){
 return lat>=area.south&&lat<=area.north&&lng>=area.west&&lng<=area.east
}

export function inView(people:Person[],area?:Area){
 return area?people.filter(p=>p.point&&inside(area,p.point)):people
}

export function inAreaQuery(query:string,area:Area,cities:City[]){
 const level=areaLevel(area)
 if(!level)return query
 const {north,south,east,west}=area
 const latitude=(north+south)/2,longitude=(east+west)/2
 const scale=Math.cos(latitude*Math.PI/180)
 const distance=([,lat,lng]:[string,number,number,number?])=>Math.hypot(lat-latitude,(lng-longitude)*scale)*69.1
 const inBounds=([,lat,lng]:[string,number,number,number?])=>inside(area,[lat,lng])
 let region=''
 if(level==='state'){
  const nearby=cities.filter(inBounds)
  const states=new Set(nearby.flatMap(([name])=>name.match(/, ([A-Z]{2})$/)?.[1]??[]))
  if(states.size)region=[...states].sort().join(', ')+' (USA)'
  else region=[...labels.filter(inBounds),...nearby].sort((a,b)=>distance(a)-distance(b))[0]?.[0]??''
 }else{
  // A suburb or neighborhood may be in view without the metro center.
  const metro=labels.filter(city=>distance(city)<=35).sort((a,b)=>distance(a)-distance(b))[0]
  const anchor=metro??cities.filter(city=>distance(city)<=35).sort((a,b)=>distance(a)-distance(b))[0]
  if(anchor)region=anchor[0]+' metro area'
 }
 if(!region)return query
 return query+'\nUse the original search. Also look across '+region+' and the surrounding region. Treat the map as a discovery hint. Keep broader matches and honor explicit filters.'
}
