import {useState} from 'react'
import {Search,Users,X} from 'lucide-react'
import {Dialog} from './Profile'
import {resultNames,searchLabel,type PastSearch} from './history'

const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
type Props={items:PastSearch[],notes:Map<string,string>,close:()=>void,open:(item:PastSearch)=>void,change:(items:PastSearch[])=>void}

export function HistoryDialog({items,notes,close,open,change}:Props){
 const [confirm,setConfirm]=useState(false)
 return <Dialog title="Search history" close={close}>
  {!items.length?<p>No searches yet.</p>:<>
   <div className="pastSearches">
    {items.map(item=>{
     const label=searchLabel(item)
     const count=item.count??item.people.length
     const names=resultNames(item)
     const Icon=item.networkOnly?Users:Search
     return <div key={item.id} className="pastRow">
      <button className="pastOpen" onClick={()=>open(item)}>
       <Icon/><span><strong>{label}</strong>
        {notes.get(item.id)&&<small>{notes.get(item.id)}</small>}
        {names&&<small className="pastNames">{names}</small>}
        <small>{date.format(item.at)} · {count} {count===1?'person':'people'}{item.depth&&' · '+item.depth}</small>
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
