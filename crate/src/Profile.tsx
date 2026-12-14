import {isMember} from './membership'
import {employmentOf,position} from './employment'
import {profileFields} from './profileFacts'
import {useState,useRef,useEffect,FormEvent,ReactNode} from 'react'
import {Plus,X,ArrowLeft,BookOpen,ExternalLink,MessageCircle,MapPin} from 'lucide-react'
import {Account,db,Person,initials,sources,safe,Source,locate,add,norm} from './people'

export function Avatar({p}:{p:Person}){
 const [failed,setFailed]=useState(false)
 useEffect(()=>setFailed(false),[p.photo])
 return <span className="avatar">{safe(p.photo)&&!failed?<img alt="" referrerPolicy="no-referrer" src={p.photo} onError={()=>setFailed(true)}/>:initials(p.name)}</span>
}
function ResultMark({p}:{p:Person}){
 if(p.resultMark==='new')return <span className="newMatch">New</span>
 return null
}
export type AddContact=(p:Person)=>void
export function NetworkAction({p,onAdd}:{p:Person,onAdd:AddContact}){
 if(isMember(p))return <span className="contactAction" title="In shared network"><img className="networkEarth" src="/network.svg" alt="Shared network"/></span>
 return <button type="button" className="contactAction" title="Add to network" aria-label={'Add '+p.name+' to network'} onClick={()=>onAdd(p)}><Plus/></button>
}
export function Row({p,origin,list,hot,select,hover,ask,onAdd}:{onAdd:AddContact,ask:()=>void,p:Person,origin?:string,list:boolean,hot:boolean,select:()=>void,hover:(id:string)=>void}){
 return <div className={'personRow'+(hot?' hot':'')} onMouseEnter={()=>hover(p.id)} onMouseLeave={()=>hover('')}>
 <button className="row" onClick={select} title="View profile">
 <Avatar p={p}/><span className="who"><span className="resultName"><strong>{p.name}</strong><ResultMark p={p}/></span><span className="mini">{p.location||'Location unknown'}</span>
 {origin&&<small className="filterOrigin">From {origin}</small>}</span>
 {list&&<><span className="job">{position(p)||'—'}</span><span className="place">{p.location||'Location unknown'}</span></>}
 </button>
 <NetworkAction p={p} onAdd={onAdd}/>
 <button className="askButton" title={'Ask about '+p.name} aria-label={'Ask about '+p.name} onClick={ask}><MessageCircle/>Ask</button>
 </div>
}
export function Citation({s}:{s:Source}){
 const url=safe(s.url)
 let title=s.label||'Source'
 if(url)try{title=new URL(url).hostname.replace(/^www\./,'')}catch{ /* Preserve the label. */ }
 return <div className="citation">{url?<a href={url} target="_blank" rel="noreferrer">{title} <ExternalLink/></a>:<b>{title}</b>}{s.quote&&<p>{s.quote}</p>}</div>
}
function Value({field,value}:{field:string,value:string}){
 if(field==='email'&&/^[^\s@?#]+@[^\s@?#]+$/.test(value))return <a href={'mailto:'+value}>{value}</a>
 if(field==='phone'&&/^[+()\d. -]+$/.test(value))return <a href={'tel:'+value.replace(/[^+\d]/g,'')}>{value}</a>
 if(field==='address')return <a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(value)} target="_blank" rel="noreferrer">{value}</a>
 if(safe(value)){
  const handle=field==='instagram'&&value.match(/instagram\.com\/([^/?#]+)/i)?.[1]
  return <a href={value} target="_blank" rel="noreferrer">{handle?'@'+handle:value.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'')}</a>
 }
 return <span>{value}</span>
}

type ProfileProps={ask:()=>void,p:Person,back:()=>void,onAdd:AddContact,state:string,retry:()=>void}
export function Profile({p,back,onAdd,ask,state,retry}:ProfileProps){
 const [extra,setExtra]=useState<Source[]>([]),[warning,setWarning]=useState(''),[expand,setExpand]=useState(false)
 useEffect(()=>{
  let ok=true
  sources(p).then(({facts,partial})=>{
   if(ok){setExtra(facts);if(partial)setWarning('Some network sources are unavailable.')}
  }).catch(()=>{if(ok)setWarning('Network sources are unavailable.')})
  return()=>{ok=false}
 },[p.id])
 const job=employmentOf(p),title=position(p)
 const {groups,identity,missing,others}=profileFields(p,extra)
 const photo=p.photo||extra.find(s=>s.field==='photo')?.value
 const location=p.location||extra.find(s=>s.field==='location')?.value
 return <div className="profile">
  <div className="bar"><button onClick={back}><ArrowLeft/>People</button><button onClick={ask} aria-label={'Ask about '+p.name}><MessageCircle/>Ask</button><button aria-pressed={expand} onClick={()=>setExpand(!expand)}><BookOpen/>Sources</button></div>
  <div className="identity"><Avatar key={photo} p={{...p,photo}}/><h2>{p.name}<ResultMark p={p}/><NetworkAction p={p} onAdd={onAdd}/></h2>{title&&<p>{title}</p>}<span><MapPin/>{location||'Location unknown'}</span>
   {job&&job.status!=='current'&&state!=='checking'&&<small>{job.status==='conflicting'?'Conflicting employment sources':'Current position unverified'}</small>}
   <small role="status">
    {p.profile&&<>Checked {new Date(p.profile.checkedAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})} · </>}
    {state==='checking'?(p.profile?'Updating…':'Checking profile…'):
      <button className="retryCheck" onClick={retry}>{state==='failed'?'Retry profile check':'Recheck profile'}</button>}
   </small>
   {p.profile&&!p.profile.matched&&<small>Identity unconfirmed</small>}
  </div>
  {warning&&<p role="alert">{warning}</p>}
  {expand&&identity.map(({key,items})=>items.length>0&&<div className="fact" key={key}>
   <span>{{name:'Name',role:'Position',location:'Location',photo:'Photo'}[key]}</span>
   {items.map(({sources,value})=><div key={value}>
    {sources.length?sources.map((s,i)=><Citation key={i} s={s}/>):<p>{p.network?'Network record':'Source unavailable'}</p>}
   </div>)}
  </div>)}
  {groups.map(({title,fields})=>fields.some(f=>f.items.length)&&<section className="profileSection" key={title}>
   <h3>{title}</h3>
   {fields.map(({key,label,items})=>items.length>0&&<div className="profileField" key={key}>
    {fields.length>1&&<div className="fieldLabel">{label}{key==='verification'&&p.status?' · '+p.status:''}</div>}
    {items.map(({value,sources,level})=><div className="claim" key={value}>
     <Value field={key} value={value}/>
     {sources.length>0&&<details key={String(expand)} open={expand}>
      <summary>{level==='Self-reported'?'Self-reported · ':''}{sources.length} source{sources.length===1?'':'s'}</summary>
      {sources.map((s,i)=><Citation s={s} key={i}/>)}
     </details>}
    </div>)}
   </div>)}
  </section>)}
  {missing.length>0&&<details className="fact"><summary>Unknown ({missing.length})</summary><p>{missing.join(' · ')}</p></details>}
  {!!others.length&&<details className="fact" key={'extra'+expand} open={expand}><summary>Other sources ({others.length})</summary>{others.map((s,i)=><Citation key={i} s={s}/>)}</details>}
 </div>
}
export function Dialog({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{ref.current?.showModal()},[])
 return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="pad"><div className="bar"><h2>{title}</h2><button aria-label="Close" onClick={close}><X/></button></div>{children}</div></dialog>
}
export function Login({close}:{close:()=>void}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 async function login(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(!db)return setError('Sign-in is available on the Vercel preview.')
  const f=new FormData(e.currentTarget)
  setBusy(true)
  try{
   const {error}=await db.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('password'))})
   if(error)throw error
  }catch(e){setError(e instanceof Error?e.message:'Sign-in failed.')}finally{setBusy(false)}
 }
 return <Dialog title="Sign in" close={close}><p>Use your Flemish Network account for live search and your saved people.</p><form onSubmit={login}>
 <label>Email<input type="email" name="email" autoComplete="username" required/></label>
 <label>Password<input type="password" name="password" autoComplete="current-password" required/></label>
 {error&&<p role="alert">{error}</p>}<button className="solid" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form></Dialog>
}
type Props={account:Account,network:Person[],person?:Person,checking:boolean,member:boolean,close:()=>void,saved:(p:Person,msg:string)=>void}
export function AddPerson({account,network,person,checking,member,close,saved}:Props){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy||checking||member)return
  const f=new FormData(e.currentTarget),v=(k:string)=>String(f.get(k)||'').trim()
  const name=v('name'),location=v('location'),role=v('role'),email=v('email')
  if(!name)return setError('Enter a name.')
  if(v('source')&&!safe(v('source')))return setError('Use an http or https source URL.')
  if(network.some(p=>norm(p.name)===norm(name)&&norm(p.location)===norm(location)&&norm(p.role)===norm(role)))return setError('This person is already in your network.')
  const fields={name,location,role,email}
  const evidence=person?.evidence.filter(s=>!(s.field in fields)||fields[s.field as keyof typeof fields]===person[s.field as keyof Person])||[]
  for(const [field,value] of Object.entries(fields))if(value&&(v('source')||!evidence.some(s=>s.field===field)))evidence.push({field,url:v('source'),label:'Manual entry',quote:value})
  const p=locate({...fields,id:crypto.randomUUID(),network:true,evidence})
  setBusy(true)
  try{
   if(!account.edit)throw Error('Editor access required.')
   const result=await add(p)
   saved(result.saved,result.warning)
  }catch(e){setError(e instanceof Error?e.message:'Could not save this person.')}finally{setBusy(false)}
 }
 return <Dialog title="Add to network" close={()=>{if(!busy)close()}}>
  <form onSubmit={submit}>
  <label>Full name<input required name="name" defaultValue={person?.name} maxLength={120}/></label>
  <label>Position<input name="role" defaultValue={person?position(person):''} maxLength={180}/></label>
  <label>Location<input name="location" defaultValue={person?.location} placeholder="City, state or country" maxLength={140}/></label>
  <label>Email<input type="email" name="email" defaultValue={person?.email}/></label>
  <label>Source URL<input type="url" name="source" placeholder="https://"/></label>
  {error&&<p role="alert">{error}</p>}
  <button className="solid" disabled={busy||checking||member}>{busy?'Saving…':member?'Already in your network':checking?'Checking sources…':'Add to network'}</button>
 </form></Dialog>
}
