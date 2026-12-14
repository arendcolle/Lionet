import {useEffect,useRef,useState,FormEvent} from 'react'
import {ArrowUp,X} from 'lucide-react'
import {askPerson,type Person,type Turn} from './people'
import {Avatar,Citation,NetworkAction,type AddContact} from './Profile'

export type Conversation={turns:Turn[],draft:string}
export function threadKey(p:Person){
 // A fresh web lookup can rediscover the same profile under a new ID.
 return p.network?'saved:'+p.id:JSON.stringify([p.name,p.role,p.location,p.evidence[0]?.url||p.id])
}
type Props={onAdd:AddContact,p:Person,thread:Conversation,close:()=>void,profile:()=>void}
export function Questions({onAdd,p,thread,close,profile}:Props){
 const panel=useRef<HTMLDialogElement>(null),input=useRef<HTMLTextAreaElement>(null)
 const log=useRef<HTMLDivElement>(null),request=useRef<AbortController>()
 const [draft,setDraft]=useState(thread.draft),[pending,setPending]=useState(''),[error,setError]=useState('')
 const [turns,setTurns]=useState(thread.turns)
 function compose(value:string){thread.draft=value;setDraft(value);setError('')}
 useEffect(()=>{
  const node=panel.current!,small=window.matchMedia('(max-width: 1040px)')
  function display(){
   node.close()
   if(small.matches)node.showModal()
   else node.show()
   input.current?.focus()
  }
  display()
  small.addEventListener('change',display)
  return ()=>{request.current?.abort();node.close();small.removeEventListener('change',display)}
 },[])
 useEffect(()=>{
  if(log.current)log.current.scrollTop=log.current.scrollHeight
 },[pending,turns,error])
 useEffect(()=>{
  const box=input.current!
  box.style.height='auto'
  box.style.height=box.scrollHeight+'px'
 },[draft,pending])
 function stop(){
  request.current?.abort();request.current=undefined;setPending('')
  input.current?.focus()
 }
 async function send(e:FormEvent){
  e.preventDefault()
  const question=draft.trim()
  if(!question||request.current)return
  const controller=new AbortController()
  request.current=controller
  setPending(question);setError('')
  try{
   const turn=await askPerson(p,question,turns,controller.signal)
   if(controller.signal.aborted)return
   thread.turns=[...turns,turn]
   setTurns(thread.turns);compose('')
  }catch(e){
   if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not answer. Try again.')
  }finally{
   if(request.current===controller){
    request.current=undefined;setPending('');input.current?.focus()
   }
  }
 }
 return <dialog ref={panel} className="questions" aria-label={'Ask about '+p.name}
  onCancel={e=>{e.preventDefault();close()}}
  onClick={e=>{if(e.target===panel.current&&e.clientX>panel.current.getBoundingClientRect().right)close()}}
  onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close()}}}>
  <div className="questionHeader">
   <button className="subject" onClick={profile} title="View profile" aria-label={'View profile of '+p.name}>
    <Avatar p={p}/><span><small>Ask about</small><strong>{p.name}</strong></span>
   </button>
   <NetworkAction p={p} onAdd={onAdd}/>
   <button aria-label="Close questions" onClick={close}><X/></button>
  </div>
  <div className="messages" role="log" aria-label="Conversation" ref={log}>
   {!turns.length&&!pending&&<div className="suggestions">
    {['What do they work on?','Who have they worked with?'].map(q=>
     <button key={q} onClick={()=>{compose(q);input.current?.focus()}}>{q}</button>)}
   </div>}
   {turns.map((turn,i)=><div key={i}>
    <p className="question">{turn.question}</p>
    <p className="answer">{turn.answer}</p>
    {!!turn.evidence.length&&<details><summary>Sources ({turn.evidence.length})</summary>
     {turn.evidence.map((s,j)=><Citation key={j} s={s}/>)}
    </details>}
   </div>)}
   {pending&&<><p className="question">{pending}</p><div className="waiting" role="status"><span className="runner"/>Looking into it…</div></>}
   {error&&<p role="alert">{error}</p>}
  </div>
  <form className="composer" onSubmit={send}>
   <textarea aria-label={'Question about '+p.name} ref={input} placeholder={turns.length?'Ask a follow-up…':'Ask a question…'} rows={1} maxLength={1000}
    value={pending?'':draft} readOnly={!!pending} onChange={e=>compose(e.target.value)}
    onKeyDown={e=>{
     if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}
    }}/>
   {pending?<button key="stop" type="button" aria-label="Stop answer" className="send" onClick={stop}><X/></button>:
    <button key="send" type="submit" className="send" aria-label="Send question" disabled={!draft.trim()}><ArrowUp/></button>}
  </form>
 </dialog>
}
