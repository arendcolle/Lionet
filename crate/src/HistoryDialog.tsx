import {useState} from 'react'
import {Search,Users,X} from 'lucide-react'
import {Dialog} from './Profile'
import {criteriaOf} from './filters'
import {resultNames,type PastSearch} from './history'

const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
type Props={items:PastSearch[],close:()=>void,open:(item:PastSearch)=>void,change:(items:PastSearch[])=>void}

export function HistoryDialog({items,close,open,change}:Props){
 const [confirm,setConfirm]=useState(false)
 return <Dialog title="Search history" close={close}>
  {!items.length?<p>No searches yet.</p>:<>
   <div className="pastSearches">
    {items.map(item=>{
     const label=criteriaOf(item.steps).join(' + ')+(item.area?' · Map area':'')
     const count=item.count??item.people.length
     const names=resultNames(item)
     const sort=item.steps.filter(s=>s.active&&s.mode==='sort').map(s=>s.text).join(', ')
     const Icon=item.networkOnly?Users:Search
     return <div key={item.id} className="pastRow">
      <button className="pastOpen" onClick={()=>open(item)}>
       <Icon/><span><strong>{label}</strong>
        {names&&<small className="pastNames">{names}</small>}
        {sort&&<small>Sorted by {sort}</small>}
        <small>{item.networkOnly&&'Network · '}{date.format(item.at)} · {count} {count===1?'person':'people'}</small>
       </span>
      </button>
      <button className="pastRemove" aria-label={'Remove '+label+' from history'} title="Remove from history" onClick={()=>change(items.filter(s=>s.id!==item.id))}><X/></button>
     </div>
    })}
   </div>
   <div className="pastActions">
    {confirm?<><button onClick={()=>setConfirm(false)}>Cancel</button><button className="clearPast" onClick={()=>change([])}>Clear all searches</button></>:
     <button onClick={()=>setConfirm(true)}>Clear history</button>}
   </div>
  </>}
 </Dialog>
}
