import type {Person,ProfileCheck} from './people'

type Result={profile:ProfileCheck,warning?:string}
type Run=(p:Person,signal:AbortSignal)=>Promise<Result>
export class ProfileChecks {
 private pending:Person[]=[]
 private running=new Map<string,AbortController>()
 private done=new Map<string,ProfileCheck>()
 private failed=new Set<string>()
 private run:Run
 private update:(id:string,result?:Result)=>void
 constructor(run:Run,update:(id:string,result?:Result)=>void){
  this.run=run
  this.update=update
 }
 get(p:Person){return p.profile||this.done.get(p.id)}
 state(p:Person){
  if(this.get(p))return 'done'
  if(this.failed.has(p.id))return 'failed'
  if(this.running.has(p.id)||this.pending.some(x=>x.id===p.id))return 'checking'
  return 'idle'
 }
 top(people:Person[]){
  for(const p of people.slice(0,5))this.enqueue(p,false)
 }
 open(p:Person){this.enqueue(p,true)}
 private enqueue(p:Person,first:boolean){
  if(this.get(p)||this.running.has(p.id))return
  const queued=this.pending.findIndex(x=>x.id===p.id)
  if(queued>=0){
   if(!first)return
   this.pending.splice(queued,1)
  }
  this.failed.delete(p.id)
  if(first)this.pending.unshift(p)
  else this.pending.push(p)
  this.update(p.id)
  this.pump()
 }
 private pump(){
  while(this.running.size<2&&this.pending.length){
   const p=this.pending.shift()!
   const controller=new AbortController()
   this.running.set(p.id,controller)
   this.run(p,controller.signal).then(result=>{
    if(controller.signal.aborted)return
    this.done.set(p.id,result.profile)
    this.update(p.id,result)
   }).catch(()=>{
    if(controller.signal.aborted)return
    this.failed.add(p.id)
    this.update(p.id)
   }).finally(()=>{
    if(this.running.get(p.id)===controller)this.running.delete(p.id)
    this.pump()
   })
  }
 }
 cancel(){
  this.pending=[]
  for(const controller of this.running.values())controller.abort()
  this.running.clear()
 }
}
