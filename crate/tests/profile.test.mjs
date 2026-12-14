import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cleanFacts,cleanProfile} from '../api/_profile.mjs'
import {runModel} from '../api/people.mjs'
import {ProfileChecks} from '../src/profileChecks.ts'
import {profileFields} from '../src/profileFacts.ts'
import {saveCheck,restoreSearch} from '../src/history.ts'

const url='https://example.org/staff'
const person={name:'Alex Example',id:'web-1',network:false,location:'Boston, MA',role:'Director',evidence:[]}
const identity={url,quote:'Alex Example, Director'}
const claim=(field,value,quote=value)=>({field,value,url,quote})
const facts=[
 claim('belgium','Studied in Ghent'),claim('us','Works in Boston'),claim('nationality','Belgian','Citizenship: Belgian'),
 claim('work','2020–present · Director'),claim('work','2015–2020 · Researcher'),claim('education','2014 · Ghent University'),
 claim('email','alex@example.org','Work email: alex@example.org'),claim('phone','+1 617 555 0100'),
 claim('instagram','https://www.instagram.com/alex.example/','Instagram @alex.example'),claim('location','Boston, MA'),
 claim('address','One Example Square','Office: One Example Square'),
 claim('photo','https://example.org/alex.jpg','Alex Example, Director')
]
const {profile}=cleanProfile({identity,facts},person.name)
test('each supported field retains its source, including distinct employment and education entries',()=>{
 assert.equal(profile.facts.length,13)
 assert.equal(profile.facts.every(f=>f.url&&f.quote&&f.level==='sourced'),true)
 const {groups}=profileFields({...person,profile},[])
 assert.equal(groups.find(g=>g.title==='Work history').fields[0].items.length,2)
 assert.equal(groups.find(g=>g.title==='Education').fields[0].items.length,1)
})
test('a namesake, missing surname, or missing identity citation cannot supply profile details',()=>{
 for(const name of ['Alex','Alex Other'])assert.deepEqual(cleanProfile({identity,facts},name).profile.facts,[])
 assert.equal(cleanProfile({identity:null,facts},person.name).profile.matched,false)
})
test('rejects guessed contacts, citizenship inferred from geography, and mismatched images',()=>{
 const invalid=[
  claim('email','alex@example.org','fakealex@example.org'),claim('phone','+1 555 111 1111','Office'),
  claim('nationality','Belgian','Works at a Belgian company'),claim('address','One Example Square','Home address: One Example Square'),
  claim('instagram','https://instagram.com/other/','Instagram @alex.example'),
  claim('instagram','https://instagram.com/p/','Instagram @p'),
  claim('photo','https://example.org/team.jpg','Other Person'),claim('photo','https://different.org/picture.jpg','Alex Example'),
  {...claim('us','Boston'),url:'javascript:broken'},claim('work','Director','')
 ]
 assert.deepEqual(cleanFacts(invalid,person.name),[])
})
test('a deep check accepts one person, sends limited context, and uses real response cleaning',async t=>{
 const res={status(code){this.code=code;return this},json(body){return body}}
 let payload
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  payload=JSON.parse(req.body)
  return Response.json({choices:[{message:{content:JSON.stringify({identity,facts})}}]})
 })
 const body={mode:'profile',query:'Check public profile',people:[{...person,email:'private',bio:'private',context:'private',evidence:[{field:'phone',url,quote:'private'}]}]}
 for(const people of [[],[person,person]]){await runModel({...body,people},res,'test');assert.equal(res.code,400)}
 const response=await runModel(body,res,'test')
 assert.deepEqual(response.profile.facts,profile.facts)
 assert.deepEqual(JSON.parse(payload.messages[1].content),{name:person.name,location:person.location,sources:[]})
 assert.match(payload.messages[0].content,/education/)
 assert.equal(payload.model,'openai/gpt-6.1-terra')
})
const tick=()=>new Promise(resolve=>setImmediate(resolve))
test('automatic checks cover the ranked five with two workers. A click promotes once and reuses results',async()=>{
 const order=[],finish=[]
 const queue=new ProfileChecks(p=>new Promise(resolve=>{order.push(p.id);finish.push(()=>resolve({profile}))}),()=>{})
 const people=Array.from({length:8},(_,i)=>({...person,id:String(i)}))
 queue.top(people)
 assert.deepEqual(order,['0','1'])
 assert.equal(queue.state(people[5]),'idle')
 queue.open(people[6]);queue.open(people[6])
 finish.shift()();await tick()
 assert.deepEqual(order,['0','1','6'])
 while(finish.length){finish.shift()();await tick()}
 queue.open(people[0]);queue.open(people[6])
 assert.deepEqual(order,['0','1','6','2','3','4'])
 queue.open({...people[7],profile})
 assert.equal(order.length,6)
})
test('queued checks stop on navigation and failed profiles can be retried',async()=>{
 const calls=[]
 const queue=new ProfileChecks(async p=>{calls.push(p.id);throw Error('unavailable')},()=>{})
 queue.top([person,{...person,id:'b'},{...person,id:'c'}]);queue.cancel()
 await tick()
 assert.equal(calls.length,2)
 queue.open(person);await tick()
 assert.equal(queue.state(person),'failed')
 queue.open(person);await tick()
 assert.equal(calls.length,4)
})
test('saved public checks reload for web and authorized network profiles only',()=>{
 const search={id:'1',group:'a',at:100,networkOnly:false,people:[person,'db'],steps:[{mode:'search',id:1,text:'Alex',active:true}],activity:[]}
 const [saved]=saveCheck(saveCheck([search],person.id,profile),'db',profile)
 const network=[{...person,id:'db',network:true}]
 assert.deepEqual(restoreSearch(saved,[saved],network).rows.map(p=>p.profile),[profile,profile])
 assert.equal(restoreSearch(saved,[saved],[]).rows.length,1)
})

test('navigation keeps active checks and clicked profiles, dropping only unstarted suggestions',async()=>{
 const people=Array.from({length:5},(_,i)=>({...person,id:String(i)}))
 const finish=[],started=[],saved=[]
 const queue=new ProfileChecks((p,signal)=>new Promise(resolve=>{
  started.push(p.id)
  finish.push(()=>{assert.equal(signal.aborted,false);resolve({profile})})
 }),(id,result)=>{if(result)saved.push(id)})
 queue.top(people)
 queue.open(people[4])
 queue.navigate()
 queue.open(people[0])
 assert.deepEqual(started,['0','1'])
 while(finish.length){finish.shift()();await tick()}
 assert.deepEqual(started,['0','1','4'])
 assert.deepEqual(saved,started)
 assert.equal(queue.state(people[4]),'done')
})

test('an expired profile refreshes once across repeated visits and preserves prior facts until complete',async()=>{
 const p={...person,evidence:[{...identity,field:'name'}],profile:{...profile,checkedAt:Date.now()-7*86400000}}
 const calls=[]
 let finish
 const queue=new ProfileChecks((p,signal,manual)=>new Promise(resolve=>{
  calls.push(manual)
  finish=()=>resolve({profile})
 }),()=>{})
 queue.top([p]);queue.navigate();queue.open({...p,id:'second'})
 assert.equal(queue.state(p),'checking')
 assert.equal(queue.get(p),p.profile)
 finish();await tick()
 queue.open(p)
 assert.deepEqual(calls,[false])
 assert.equal(queue.get(p),profile)
 queue.refresh(p)
 assert.deepEqual(calls,[false,true])
 finish();await tick()
})

test('browser database reuses the last check across sessions and preserves it if a refresh fails',async()=>{
 const stale={...profile,checkedAt:Date.now()-8*86400000}
 const records=new Map()
 const db={readCheck:async key=>records.get(key),saveProfile:async(key,value)=>records.set(key,value)}
 const p={...person,network:true}
 let calls=0
 const visit=async()=>{
  const queue=new ProfileChecks(async()=>{if(++calls>1)throw Error('Offline');return {profile}},()=>{},()=>db)
  queue.open(p)
  await tick()
  return queue
 }
 assert.equal((await visit()).get(p),profile)
 assert.equal((await visit()).get(p),profile)
 assert.equal(calls,1)
 records.set('network:'+person.id,stale)
 const failed=await visit()
 assert.equal(failed.get(p),stale)
 assert.equal(failed.state(p),'failed')
 assert.equal(calls,2)
})
