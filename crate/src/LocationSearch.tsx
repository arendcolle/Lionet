import {useEffect,useMemo,useState} from 'react'
import {ArrowUp,MapPin,Search} from 'lucide-react'
import {mapCities} from './people'
import {mapRegions} from './atlas'
import {placeFinder,type MapPlace,type WorldCity} from './mapPlaces'

let index:Promise<ReturnType<typeof placeFinder>>|undefined
type Props={initial:string,select:(place:MapPlace)=>void,cancel:()=>void}

export function LocationSearch({initial,select,cancel}:Props){
 const [query,setQuery]=useState(initial),[active,setActive]=useState(0)
 const [pending,setPending]=useState(false)
 const [find,setFind]=useState<ReturnType<typeof placeFinder>>()
 useEffect(()=>{
  index??=Promise.all([mapCities(),mapRegions().catch(()=>[]),fetch('/map-cities.json').then(r=>r.json() as Promise<WorldCity[]>).catch(()=>[])])
   .then(([cities,regions,world])=>placeFinder(cities,regions,world))
  void index.then(lookup=>setFind(()=>lookup))
 },[])
 const choices=useMemo(()=>find?.(query)??[],[query,find])
 const open=!!query.trim()
 useEffect(()=>{
  if(pending&&find){
   setPending(false)
   if(choices[0])select(choices[0])
  }
 },[pending,find,choices,select])
 return <>
  {open&&<div className="placeChoices float">
   <div id="places" role="listbox" aria-label="Locations">
    {choices.map((place,i)=><button key={place.kind+place.name} type="button" role="option" tabIndex={-1}
     id={'place-'+i} aria-selected={i===active} onClick={()=>select(place)}>
     <MapPin/><span>{place.name}</span><small>{place.kind}</small>
    </button>)}
   </div>
   {!choices.length&&<p role="status">{find?'No matching locations':'Loading locations…'}</p>}
  </div>}
  <form className="prompt float" onSubmit={e=>{
   e.preventDefault()
   if(choices[active])select(choices[active])
   else if(open&&!find)setPending(true)
  }}>
   <Search/>
   <input autoFocus autoComplete="off" value={query} onChange={e=>{setQuery(e.target.value);setActive(0);setPending(false)}}
    role="combobox" aria-label="Search locations" placeholder="Search locations..." aria-autocomplete="list"
    aria-expanded={open} aria-controls={open?'places':undefined} aria-activedescendant={choices[active]?'place-'+active:undefined}
    onKeyDown={e=>{
     if(choices.length&&['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault()
      setActive(i=>(i+choices.length+(e.key==='ArrowUp'?-1:1))%choices.length)
     }
    }}/>
   <button type="button" className="promptIcon" aria-label="Search locations" title="Back to people" aria-pressed="true" onClick={cancel}><MapPin/></button>
   <button type="submit" className="send" disabled={!open||!!find&&!choices.length} aria-label="Show on map"><ArrowUp/></button>
  </form>
 </>
}
