import {useEffect,useRef} from 'react'
import {ArrowUpDown,MapPin,Search,SlidersHorizontal,X} from 'lucide-react'
import type {Step} from './filters'

type Props={
 area:boolean,place?:string,clearArea:()=>void,searchHere?:()=>void,steps:Step[],editing:number|null,busy:boolean,
 isolate:(id:number|null)=>void,edit:(step:Step)=>void,remove:(id:number)=>void
}

export function Chips({area,place,clearArea,searchHere,steps,editing,busy,isolate,edit,remove}:Props){
 const timer=useRef<number>()
 const tray=useRef<HTMLDivElement>(null)
 const clear=()=>window.clearTimeout(timer.current)
 useEffect(()=>clear,[steps,editing,busy])
 useEffect(()=>{
  const node=tray.current
  if(node)node.scrollTop=node.scrollHeight
 },[steps.length])
 if(!area&&!steps.some(s=>s.id!==editing))return null
 const isolated=steps.some(s=>!s.active)
 return <div ref={tray} className="chips" role="group" aria-label="Search filters">
  {area&&<div className="chip float mapScope">
   {(place||!searchHere)&&<span className="filterText"><MapPin/><span>{place||'Map area'}</span></span>}
   {searchHere&&<button type="button" className="filterText" disabled={busy} onClick={searchHere}>{!place&&<MapPin/>}Search here</button>}
   <button type="button" className="remove" aria-label="Remove map area" title="Remove map area" disabled={busy} onClick={clearArea}><X/></button>
  </div>}
  {isolated&&<button type="button" className="restore float" onClick={()=>{clear();isolate(null)}} disabled={busy}>Apply all</button>}
  {steps.map(s=>{
   if(s.id===editing)return null
   const solo=s.active&&steps.every(other=>other===s||!other.active)
   const Icon=s.mode==='sort'?ArrowUpDown:s.mode==='search'?Search:SlidersHorizontal
   const activate=()=>isolate(solo?null:s.id)
   return <div key={s.id} className={'chip float'+(s.active?'':' muted')}>
    <button type="button" className="filterText" aria-pressed={s.active} disabled={busy}
     title={s.text+' · '+(solo&&isolated?'Click to apply all':'Click to apply alone')+' · Double-click to edit'}
     onClick={e=>{
      clear()
      if(!e.detail)activate()
      else if(e.detail===1)timer.current=window.setTimeout(activate,350)
     }}
     onDoubleClick={()=>{clear();edit(s)}}
     onKeyDown={e=>{
      if(e.key==='F2'||e.key==='Enter'){e.preventDefault();clear();edit(s)}
      if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();clear();remove(s.id)}
     }}>
     <Icon/><span>{s.text}</span>
    </button>
    <button type="button" className="remove" disabled={busy} aria-label={'Remove '+s.text}
     onClick={()=>{clear();remove(s.id)}}><X/></button>
   </div>
  })}
 </div>
}
