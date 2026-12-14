import test from 'node:test'
import assert from 'node:assert/strict'
import {checkEmployment} from '../api/_employment.mjs'
import {clean,runModel} from '../api/people.mjs'
import {checkedPeople} from '../src/discovery.ts'
import {position} from '../src/employment.ts'
import {profileFields} from '../src/profileFacts.ts'
import {ProfileChecks} from '../src/profileChecks.ts'
import {saveCheck,restoreSearch,resultSnapshot} from '../src/history.ts'
import {combine} from '../src/searchCache.ts'

const name='Alex Example'
const old={name,role:'Strategist',id:'web-1',network:false,location:'Berkeley, CA',
 evidence:[{field:'role',url:'https://old.example/news',quote:'Alex Example joined Old Corp as Strategist.'}]}
const current={current:true,kind:'employer',employer:'New Corp',title:'Manager',quote:'Alex Example, Manager at New Corp',url:'https://new.example/team'}
const identity={field:'name',quote:current.quote,url:current.url}
const check=rows=>checkEmployment(rows,name,Date.UTC(2026,11,14))
test('a joining announcement, closed role, future appointment, or namesake cannot be a current job',()=>{
 for(const quote of ['Alex Example joins New Corp as Manager','Alex Example, Manager at New Corp, 2021–2024','Alex Example was a Manager at New Corp','Alex Other, Manager at New Corp']){
  assert.equal(check([{...current,quote}]).status,'unknown')
 }
 assert.equal(check([{...current,asOf:'2027-01-01'}]).status,'unknown')
 assert.equal(check([{...current,current:false}]).status,'unknown')
 assert.equal(check([{...current,url:'javascript:test'}]).status,'unknown')
})

test('prefer newer dated primary evidence, withhold conflicting titles and employers',()=>{
 const prior={...current,employer:'Old Corp',quote:'Alex Example, Strategist at Old Corp',title:'Strategist',url:'https://old.example/team'}
 assert.equal(check([prior,current]).status,'conflicting')
 const latest=check([{...current,asOf:'2026-10-01'},{...prior,asOf:'2026-01-01'}])
 assert.deepEqual([latest.employer,latest.title],['New Corp','Manager'])
 const tied=check([current,{...current,title:'Engineer',quote:'Alex Example, Engineer at New Corp'}])
 assert.equal(tied.employer,'New Corp')
 assert.equal(tied.title,'')
})
test('independent directories can corroborate an employer only, never inherit the old title',()=>{
 const a={...current,kind:'directory',url:'https://one.example/people'}
 const b={...a,url:'https://two.example/list'}
 assert.equal(check([a,{...a,url:'https://nl.one.example/bio'}]).status,'unknown')
 const job=check([a,b])
 assert.equal(job.title,'')
 assert.equal(position({...old,employment:job}),'New Corp')
 assert.equal(position({...old,employment:check([a])}),'')
 assert.equal(check([{...current,quote:'Alex Example at New Corp'}]).title,'')
})

test('batch and deep verification separate current role evidence from past work',async t=>{
 const raw={id:0,employment:[current],status:'confirmed',facts:[],evidence:[identity]}
 const {items}=clean('check',{items:[raw]},1,[old])
 const [person]=checkedPeople([old],items)
 assert.equal(position(person),'Manager · New Corp')
 const facts=[{...old.evidence[0],field:'work',value:'2024 · Strategist, Old Corp'}]
 const {profile}=clean('profile',{identity,employment:[{...current,title:''}],facts},1,[old])
 const updated={...person,profile}
 assert.equal(position(updated),'New Corp')
 const fields=profileFields(updated,[])
 assert.deepEqual(fields.identity.find(i=>i.key==='role').items[0].sources.map(s=>s.url),[current.url])
 assert.equal(fields.groups.find(g=>g.title==='Work history').fields[0].items[0].value,facts[0].value)
 assert.equal(clean('profile',{identity:null,employment:[current],facts:[]},1,[old]).profile.employment.status,'unknown')
 let instructions
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  instructions=JSON.parse(req.body).messages[0].content
  return Response.json({choices:[{message:{content:JSON.stringify({items:[raw]})}}]})
 })
 await runModel({mode:'check',query:'current staff',people:[old]},{status(){return this},json(x){return x}},'test')
 assert.match(instructions,/without the proposed job title or employer/)
})

test('an explicit recheck supersedes a saved profile once and survives history and rediscovery',async()=>{
 const profile={matched:true,checkedAt:Date.now(),facts:[],employment:check([current])}
 const previous={...old,profile:{matched:true,checkedAt:profile.checkedAt-5000,facts:[]}}
 let calls=0
 const queue=new ProfileChecks(async()=>{calls++;return {profile}},()=>{})
 queue.open(previous)
 assert.equal(calls,0)
 queue.refresh(previous);queue.refresh(previous)
 assert.equal(queue.state(previous),'checking')
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(calls,1)
 assert.equal(queue.get(previous),profile)
 const entry={id:'1',group:'g',steps:[{mode:'search',text:'team',active:true}],at:1,networkOnly:false,...resultSnapshot([previous]),activity:[]}
 const [saved]=saveCheck([entry],previous.id,profile)
 const [restored]=restoreSearch(saved,[],[]).rows
 assert.equal(position(restored),'Manager · New Corp')
 assert.equal(position(combine([previous],[restored])[0]),'Manager · New Corp')
 assert.equal(saveCheck([saved],previous.id,previous.profile)[0],saved)
})

test('a failed identity recheck protects previously matched facts',async()=>{
 const previous={...old,profile:{matched:true,checkedAt:100,facts:[identity]}}
 const queue=new ProfileChecks(async()=>({profile:{matched:false,checkedAt:200,facts:[]}}),()=>{})
 queue.refresh(previous)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(queue.state(previous),'failed')
 assert.equal(queue.get(previous),previous.profile)
})
