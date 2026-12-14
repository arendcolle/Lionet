import {CheckCheck,ChevronDown,ChevronUp,Globe,Search,Users,X} from 'lucide-react'
import type {Activity} from './activity'

type Props={title:string,steps:Activity[],open:boolean,toggle:()=>void}
export function SearchActivity({title,steps,open,toggle}:Props){
 const preparing=steps.at(-1)?.kind==='results'
 const actions=steps.filter(s=>s.kind!=='results')
 const visible=open?actions:actions.slice(-3)
 const Toggle=open?(title?ChevronDown:X):ChevronUp
 return <section className="activity float" aria-label="Search activity">
  <div className="activityTitle">
   {title&&<span className="runner"/>}
   <strong>{title||'Search activity'}</strong>
   {title&&preparing&&<span className="preparing">Preparing results</span>}
   {(open||actions.length>3)&&<button type="button" aria-label={open?'Close activity':'Show all steps'} aria-expanded={open} onClick={toggle}>
    {!open&&actions.length+' steps'}<Toggle/>
   </button>}
  </div>
  <div role="status" className="activitySteps">
   {!visible.length&&<div><Globe/>{preparing?'Receiving results':'Waiting for web results'}</div>}
   {visible.map(({kind,label},i)=>{
    const Icon=kind==='query'?Search:kind==='network'?Users:kind==='check'?CheckCheck:Globe
    return <div key={i}><Icon aria-label={kind==='query'?'Web search':kind==='page'?'Web page':undefined}/><span>{label}</span></div>
   })}
  </div>
 </section>
}
