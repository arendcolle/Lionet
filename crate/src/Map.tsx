import {isMember} from './membership'
import {inside,searchArea,type Area} from './area'
import {useEffect,useRef,useState} from 'react'
import L from 'leaflet'
import {addBasemap,type Place} from './atlas'
import {mapZoom} from './mapZoom'
import {LocateFixed,Plus,Minus} from 'lucide-react'
import {Person,initials} from './people'

type Props={onAdd:(p:Person)=>void,area?:Area,onArea:(area?:Area)=>void,people:Person[],active:string,onAsk:(p:Person)=>void,onSelect:(p:Person)=>void,onHover:(id:string)=>void}
function mapName(node:HTMLElement,p:Person,tooltip=false){
 node.textContent=p.name
 if(tooltip&&isMember(p)){
  const icon=document.createElement('img')
  icon.className='networkEarth';icon.src='/network.svg';icon.alt='Shared network';icon.title=icon.alt
  node.append(icon)
 }
 if(p.resultMark==='new'){
  const badge=document.createElement('span')
  badge.className='newMatch';badge.textContent='New';node.append(badge)
 }
}

export default function PeopleMap({onAdd,area,onArea,people,active,onSelect,onHover,onAsk}:Props){
 const node=useRef<HTMLDivElement>(null),map=useRef<L.Map>(),markers=useRef(new Map<string,L.Marker>()),reset=useRef(()=>{})
 const [failed,setFailed]=useState(false),[detail,setDetail]=useState(false)
 const locations=useRef<Place[]>([])
 const controls=useRef<ReturnType<typeof mapZoom>>()
 const manual=useRef(!!area),automatic=useRef(false),currentArea=useRef<Area>()
 const previousPoints=useRef<string>()
 const [limit,setLimit]=useState<'min'|'max'|null>(null)
 locations.current=people.flatMap(p=>p.point?[{point:p.point,city:p.location.split(',')[0]}]:[])
 const callbacks=useRef({onSelect,onHover,onAsk,onArea,onAdd})
 callbacks.current={onSelect,onHover,onAsk,onArea,onAdd}
 useEffect(()=>{
  const m=L.map(node.current!,{zoomControl:false,attributionControl:false,zoomSnap:0,minZoom:1,maxZoom:17,
   scrollWheelZoom:false,doubleClickZoom:false,bounceAtZoomLimits:false,zoomAnimation:false,fadeAnimation:false,
   maxBounds:[[-85,-180],[85,180]],maxBoundsViscosity:1}).setView([38,-46],3)
  map.current=m
  controls.current=mapZoom(m)
  let gesture=false
  m.on('zoomstart dragstart',()=>{if(!automatic.current)gesture=true})
  m.on('moveend',()=>{
   if(automatic.current||!gesture)return
   gesture=false
   const bounds=m.getBounds()
   const next=searchArea({north:bounds.getNorth(),south:bounds.getSouth(),west:bounds.getWest(),east:bounds.getEast()})
   if(!next&&!currentArea.current)return
   manual.current=!!next
   currentArea.current=next
   callbacks.current.onArea(currentArea.current)
  })
  m.on('zoomend zoomlevelschange',()=>setLimit(m.getZoom()<=m.getMinZoom()?'min':m.getZoom()>=m.getMaxZoom()?'max':null))
  const dispose=addBasemap(m,()=>locations.current,setDetail,setFailed)
  const observer=new ResizeObserver(()=>{
   controls.current?.finish()
   automatic.current=true
   m.invalidateSize({animate:false})
   m.setMinZoom(minZoom(m))
   if(!manual.current)reset.current()
   else if(currentArea.current){
    const a=currentArea.current
    m.fitBounds([[a.south,a.west],[a.north,a.east]],{animate:false})
   }
   automatic.current=false
  })
  observer.observe(node.current!)
  return ()=>{observer.disconnect();controls.current?.dispose();dispose();m.remove();map.current=undefined}
 },[])
 useEffect(()=>{
  const m=map.current!
  const group=L.layerGroup().addTo(m)
  const pts=people.filter(p=>p.point)
  const home=()=>{
   automatic.current=true
   controls.current?.finish()
   manual.current=false
   currentArea.current=undefined
   const {x:w,y:h}=m.getSize()
   if(!w||!h){automatic.current=false;return}
   const compact=w<630
   m.setMinZoom(minZoom(m))
   const main=m.getContainer().closest('main')
   const dock=main?.querySelector('.dock')?.getBoundingClientRect()
   const top=Math.min(h*.48,(main?.querySelector('header')?.clientHeight??0)+30)
   const overlap=dock?m.getContainer().getBoundingClientRect().bottom-dock.top:0
   const bottom=Math.min(h*.42,Math.max(42,overlap+32))
   if(pts.length){
    m.fitBounds(pts.map(p=>p.point!),{paddingTopLeft:[compact?36:72,top],paddingBottomRight:[compact?36:72,bottom],maxZoom:10,animate:false})
   }else{
    const zoom=Math.log2(w/256*360/(compact?85:186))
    m.setView(compact?[39,-97]:[36,-45],Math.max(zoom,m.getMinZoom()),{animate:false})
   }
   automatic.current=false
  }
  function draw(){
   group.clearLayers();markers.current.clear()
   const clusters:{pos:L.Point,items:Person[]}[]=[]
   for(const p of pts){
    if(currentArea.current&&!inside(currentArea.current,p.point!))continue
    const pos=m.latLngToLayerPoint(p.point!)
    const near=clusters.find(c=>c.pos.distanceTo(pos)<46)
    if(near)near.items.push(p)
    else clusters.push({pos,items:[p]})
   }
   for(const {items} of clusters){
    const many=items.length>1
    const icon=document.createElement('span')
    icon.className='pin'+(many?' cluster':'')
    icon.textContent=many?String(items.length):initials(items[0].name)
    const marker=L.marker(items[0].point!,{icon:L.divIcon({className:'marker',html:icon,iconSize:many?[39,39]:[38,38]}),title:many?items.length+' people':items[0].name})
    marker.on('click',()=>{
     if(!many){callbacks.current.onSelect(items[0]);return}
     const bounds=L.latLngBounds(items.map(p=>p.point!))
     if(!bounds.getNorthEast().equals(bounds.getSouthWest())&&m.getZoom()<16){
      m.fitBounds(bounds,{padding:[65,85],maxZoom:16,animate:false});return
     }
     const list=document.createElement('div');list.className='pinlist'
     for(const p of items){
      const button=document.createElement('button');mapName(button,p)
      button.onclick=()=>{m.closePopup();callbacks.current.onSelect(p)}
      const ask=document.createElement('button');ask.textContent='Ask';ask.setAttribute('aria-label','Ask about '+p.name)
      ask.onclick=()=>{m.closePopup();callbacks.current.onAsk(p)}
      const member=isMember(p)
      const action=document.createElement(member?'span':'button')
      action.className='contactAction'
      if(member){
       const icon=document.createElement('img')
       icon.className='networkEarth';icon.src='/network.svg';icon.alt='Shared network'
       action.title='In shared network';action.append(icon)
      }else{
       action.title='Add to network';action.setAttribute('aria-label','Add '+p.name+' to network')
       action.textContent='+';action.onclick=()=>{m.closePopup();callbacks.current.onAdd(p)}
      }
      list.append(button,action,ask)
     }
     L.popup({closeButton:false,offset:[0,-15]}).setLatLng(items[0].point!).setContent(list).openOn(m)
    })
    marker.on('mouseover',()=>callbacks.current.onHover(items[0].id))
    marker.on('mouseout',()=>callbacks.current.onHover(''))
    if(!many){const label=document.createElement('span');mapName(label,items[0],true);marker.bindTooltip(label,{direction:'top',offset:[0,-18]})}
    marker.addTo(group)
    for(const p of items)markers.current.set(p.id,marker)
   }
  }
  const points=pts.map(p=>p.point!.join(',')).sort().join(';')
  reset.current=home
  if(!manual.current&&points!==previousPoints.current)home()
  previousPoints.current=points
  draw();m.on('moveend',draw)
  return ()=>{m.off('moveend',draw);m.closePopup();group.remove()}
 },[people])
 useEffect(()=>{
  if(!area){
   if(manual.current)reset.current()
   return
  }
  if(currentArea.current===area)return
  manual.current=true
  automatic.current=true
  currentArea.current=area
  map.current?.fitBounds([[area.south,area.west],[area.north,area.east]],{animate:false})
  automatic.current=false
 },[area])
 useEffect(()=>{
  const marker=markers.current.get(active)
  if(marker){marker.getElement()?.classList.add('hot');marker.setZIndexOffset(800)}
  return ()=>{if(marker){marker.getElement()?.classList.remove('hot');marker.setZIndexOffset(0)}}
 },[active,people])
 const resetLabel=locations.current.length?'Fit all people':'Reset map'
 return <div className="geography">
  {/* Keep street tiles gray and let the white background show through cyan water. */}
  <svg aria-hidden="true" style={{position:'absolute',width:0,height:0}}>
   <filter id="map-grayscale" colorInterpolationFilters="sRGB">
    <feColorMatrix values=".15 .5 .05 0 .25
                           .15 .5 .05 0 .25
                           .15 .5 .05 0 .25
                             6  0  -6 1.2 0"/>
   </filter>
  </svg>
  <div ref={node} className="map" aria-label="Map of people" />
  <div className="zoom float">
   <button aria-label="Zoom in" title="Zoom in" disabled={limit==='max'} onClick={()=>controls.current?.zoom(1)}><Plus/></button>
   <button aria-label="Zoom out" title="Zoom out" disabled={limit==='min'} onClick={()=>controls.current?.zoom(-1)}><Minus/></button>
   <button aria-label={resetLabel} title={resetLabel} onClick={()=>{reset.current();onArea()}}><LocateFixed/></button>
  </div>
  <div className="credits">{detail?<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>:<a href="/credits.txt" target="_blank" rel="noreferrer">Natural Earth</a>}</div>
  {failed&&<span className="maperror">Map tiles unavailable</span>}
 </div>
}

function minZoom(map:L.Map){
 const {x,y}=map.getSize()
 return Math.log2(Math.max(x,y,256)/256)
}
