import {profileKey,freshProfile} from '../api/_profileCache.mjs'
import {latest} from './employment.ts'
import type {Person,ProfileCheck} from './people'

type Result={profile:ProfileCheck,warning?:string}
type Run=(p:Person,signal:AbortSignal,refresh:boolean)=>Promise<Result>
type Database={
 readCheck:(key:string)=>Promise<ProfileCheck|undefined>
 saveProfile:(key:string,profile:ProfileCheck)=>Promise<void>
}
type Task={person:Person,opened:boolean,refresh:boolean}

export class ProfileChecks {
 private pending:Task[]=[]
 private running=new Map<string,AbortController>()
 private done=new Map<string,ProfileCheck>()
 private failed=new Set<string>()
 private database:()=>Database|undefined
 private run:Run
 private update:(id:string,result?:Result)=>void
 constructor(run:Run,update:(id:string,result?:Result)=>void,database:()=>Database|undefined=()=>undefined){
  this.database=database
  this.run=run
  this.update=update
 }
 get(p:Person){return latest(this.done.get(profileKey(p)),p.profile)}
 state(p:Person){
  const key=profileKey(p)
  if(this.failed.has(key))return 'failed'
  if(this.running.has(key)||this.pending.some(x=>profileKey(x.person)===key))return 'checking'
  return this.get(p)?'done':'idle'
 }
 top(people:Person[]){
  for(const p of people.slice(0,5))this.enqueue(p,false)
 }
 open(p:Person){this.enqueue(p,true)}
 refresh(p:Person){this.enqueue(p,true,true)}
 private enqueue(p:Person,opened:boolean,refresh=false){
  const key=profileKey(p)
  if(this.running.has(key))return
  const existing=this.get(p)
  if(!refresh&&existing&&freshProfile(existing)){
   this.done.set(key,existing)
   return
  }
  const queued=this.pending.findIndex(x=>profileKey(x.person)===key)
  if(queued>=0){
   if(!opened)return
   refresh||=this.pending[queued].refresh
   this.pending.splice(queued,1)
  }
  this.failed.delete(key)
  const task={person:p,opened,refresh}
  if(opened)this.pending.unshift(task)
  else this.pending.push(task)
  this.update(p.id)
  this.pump()
 }
 private pump(){
  while(this.running.size<2&&this.pending.length){
   const {person:p,refresh}=this.pending.shift()!
   const key=profileKey(p)
   const controller=new AbortController()
   this.running.set(key,controller)
   void this.check(p,key,controller,refresh)
  }
 }
 private async check(p:Person,key:string,controller:AbortController,refresh:boolean){
  const {signal}=controller
  const db=this.database()
  let completed:Result|undefined
  try{
   if(db){
    const saved=await db.readCheck(key).catch(()=>undefined)
    if(signal.aborted)return
    if(saved&&latest(this.get(p),saved)===saved){
     this.done.set(key,saved)
     if(!refresh&&freshProfile(saved)){completed={profile:saved};return}
     this.update(p.id)
    }
   }
   const result=await this.run(p,signal,refresh)
   if(signal.aborted)return
   if(!result.profile.matched&&this.get(p)?.matched){
    this.failed.add(key)
    return
   }
   this.done.set(key,result.profile)
   completed=result
   if(db)try{await db.saveProfile(key,result.profile)}
   catch{result.warning??='Could not save the profile check in this browser.'}
  }catch{
   if(!signal.aborted)this.failed.add(key)
  }finally{
   if(this.running.get(key)===controller){
    this.running.delete(key)
    this.update(p.id,completed)
    this.pump()
   }
  }
 }
 // Only discard speculative work that has not started. An opened profile
 // keeps its place even when both workers were busy at the time of the click.
 navigate(){
  this.pending=this.pending.filter(task=>task.opened)
 }
 cancel(){
  this.pending=[]
  for(const controller of this.running.values())controller.abort()
  this.running.clear()
 }
}
