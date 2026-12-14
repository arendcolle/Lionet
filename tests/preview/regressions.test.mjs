// Offline contracts for the separately maintained Lionet preview.
import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const load = file => import(pathToFileURL(resolve(process.env.LIONET_PREVIEW_DIR || 'crate', file)))
const {runModel, clean} = await load('api/people.mjs')
const {readActivity} = await load('src/activity.ts')
const {historyContext, recentPage, markResults, resultSnapshot, restoreSearch, savedMatches} = await load('src/history.ts')
const {ranking, merge} = await load('src/discovery.ts')
const {position} = await load('src/employment.ts')
const {ProfileChecks} = await load('src/profileChecks.ts')
const {profileFields} = await load('src/profileFacts.ts')
const {searchCoauthors} = await load('src/coauthors.ts')
const url = 'https://example.org/staff'
const person = (id, name) => ({id, name, network:false, role:'Engineer', location:'Oakland, CA',
  point:[37.8,-122.27], evidence:[{field:'name', url, quote:name}]})
const a = person('a','Ada Sample'), b = person('b','Bea Sample')
const scope = {west:-123, east:-122, south:37, north:38}
const steps = terms => terms.map((text,i)=>({id:i+1, text, mode:i?'filter':'search', active:true}))
const run = (at, terms, rows, extra={}) => ({id:String(at), at, group:'g', networkOnly:false,
  steps:steps(terms), view:'map', activity:[], ...resultSnapshot(rows), ...extra})

test('removing a filter and repeating the search preserves provenance without relabeling a fresh namesake',()=>{
  const joint=run(1,['Ada','researchers'],[a],{area:scope})
  const solo=run(2,['researchers'],[a],{parentId:'1'})
  const next=run(3,['researchers'],[b,a],{group:'other',parentId:null})
  const history=JSON.parse(JSON.stringify([next,solo,joint]))
  const {notes,origin}=historyContext(history)
  assert.equal(notes.get('2'),'Removed Ada · Removed map area')
  assert.equal(notes.get('3'),'')
  assert.equal(origin(a,next.steps),'Ada + researchers · Map area')
  assert.equal(origin({...a,id:'other'},next.steps),undefined)
  const people=restoreSearch(history[0],history,[]).rows
  assert.deepEqual(markResults(people,history,[],next.steps,next.id).map(p=>p.resultMark),['new',undefined])
  assert.deepEqual(restoreSearch(history[2],history,[]).rows,[a])
})

test('branch edits, sorting, and a deleted parent cannot attribute the wrong filters',()=>{
  const parent=run(1,['music'],[a])
  const unrelated=run(2,['biotech'],[a])
  const edit=run(3,['audio'],[b],{parentId:parent.id})
  edit.steps.push({id:2,text:'recent first',mode:'sort',active:true})
  assert.equal(historyContext([edit,unrelated,parent]).notes.get('3'),'Previously music · Sorted by recent first')
  assert.equal(historyContext([edit,unrelated]).notes.get('3'),'Sorted by recent first')
  assert.equal(historyContext([edit,unrelated]).origin(b,edit.steps),undefined)
})

test('all sidebar pages preserve order, bounds, and account isolation with sparse runs',()=>{
  const contact={...a,id:'member',network:true,email:'staff@example.org'}
  const far={...b,point:[40,-75]}
  const data=Array.from({length:43},(_,i)=>run(43-i,['topic '+i],[[contact],[b],[],[far]][i%4]))
  assert.equal(JSON.stringify(data).includes(contact.email),false)
  for(const network of [[],[contact]]){
    const expected=data.filter((_,i)=>i%4===1 || (network.length && i%4===0)).map(r=>r.id)
    for(let limit=3;limit<=expected.length+3;limit+=3){
      const {groups,hasMore}=recentPage(data,network,'',scope,limit)
      assert.deepEqual(groups.map(g=>g.entry.id),expected.slice(0,limit))
      assert.equal(hasMore,limit<expected.length)
    }
  }
  assert.deepEqual(restoreSearch(data[0],data,[]).rows,[])
  const current={...contact,email:'updated@example.org',evidence:[]}
  const restored=restoreSearch(data[0],data,[current]).rows
  assert.deepEqual(restored.map(p=>[p.id,p.email]),[[current.id,current.email]])
  assert.deepEqual(restored[0].evidence,contact.evidence)
  const {identity}=profileFields(restored[0],contact.evidence)
  assert.deepEqual(identity.find(field=>field.key==='name').items[0].sources,contact.evidence)
})

test('New is relative to the same area and network scope, even after reordering filters',()=>{
  const cur=run(5,['engineers','founders'],[b],{area:scope})
  for(const [options,expected] of [[{},undefined],[{area:{...scope,north:39}},undefined],
      [{area:scope,networkOnly:true},undefined],[{area:{...scope}},'new']]){
    const prior=run(2,[' FOUNDERS ','Engineers'],[a],options)
    assert.equal(markResults([b],[cur,prior],[],cur.steps,cur.id)[0].resultMark,expected)
  }
})

test('an empty rerun keeps a known full name first among 66 weak candidates, without duplicating a network hit',()=>{
  const member={...a,id:'member',network:true}
  const previous=run(1,['Ada Sample'],[a])
  const empty=run(2,['Ada Sample'],[])
  const saved=savedMatches([empty,previous],['ada sample'],[member])
  const noise=Array.from({length:66},(_,i)=>({...person(String(i),'Other '+i),status:'confirmed'}))
  const people=merge([member],noise,saved)
  const ranked=ranking(a.name,people).rank([...people].reverse())
  assert.equal(ranked.length,67)
  assert.equal(ranked[0].id,'member')
  assert.equal(ranked.filter(p=>p.name===a.name).length,1)
})

test('a roster timeout in the first batch still checks all later coauthors and excludes unrelated saved hits',async()=>{
  const roster=Array.from({length:13},(_,i)=>({...person(String(i),'Researcher '+i),coauthorOf:'Alex Example'}))
  const seen=[]
  const result=await searchCoauthors({signal:new AbortController().signal,requireBelgium:true,
    saved:[{...a,status:'confirmed'}],report(){},show(){},discover:async()=>roster,
    verify:async batch=>{
      seen.push(...batch.map(p=>p.id))
      if(batch[0].id==='0')throw Error('offline')
      return {checked:batch.map(p=>({...p,status:'confirmed',evidence:p.id==='12'
        ? [{field:'belgium',url,quote:'Researcher 12 studied in Belgium',value:'Studied in Belgium'}]:[]}))}
    }})
  assert.deepEqual(seen,roster.map(p=>p.id))
  assert.deepEqual(result.people.map(p=>p.id),['12'])
  assert.match(result.warning,/6 of 13/)
})

test('profile navigation, duplicate clicks, a database write error, and retry preserve checked facts',async()=>{
  const first=Promise.withResolvers(), finished=Promise.withResolvers(), retry=Promise.withResolvers()
  const profile={matched:true,checkedAt:Date.now(),facts:a.evidence}
  let calls=0
  const checks=new ProfileChecks(async()=>{
    if(++calls===1)return first.promise
    throw Error('temporarily unavailable')
  },(id,result)=>{
    if(result)finished.resolve(result)
    if(checks.state(a)==='failed')retry.resolve(id)
  },()=>({readCheck:async()=>undefined,saveProfile:async()=>{throw Error('quota')}}))
  checks.open(a)
  checks.open({...a,id:'second-id'})
  checks.navigate()
  first.resolve({profile})
  assert.match((await finished.promise).warning,/could not save/i)
  checks.open(a)
  assert.equal(calls,1)
  checks.refresh(a)
  assert.equal(await retry.promise,a.id)
  assert.equal(calls,2)
  assert.deepEqual(checks.get(a),profile)
})

test('a newer employer without a title supersedes an old title in every evidence order',()=>{
  const old={employer:'Old Labs',title:'Director',url,quote:'Ada Sample, Director, Old Labs',
             kind:'employer',current:true,asOf:'2024-01-01'}
  const current={...old,employer:'New Labs',url:'https://example.net/ada',
                 quote:'Ada Sample, New Labs',asOf:'2025-01-01'}
  for(const employment of [[old,current],[current,old]]){
    const {profile}=clean('profile',{identity:a.evidence[0],facts:[],employment},1,[a])
    assert.equal(position({...a,role:'Director at Old Labs',profile}),'New Labs')
    assert.equal(profile.employment.title,'')
  }
})

test('the response stream rejects truncated results and emits a single cleaned final payload',async t=>{
  const message={type:'message',content:[{type:'output_text',text:JSON.stringify({people:[a,b]})}]}
  const events=[{type:'response.output_text.delta',delta:'unvalidated'},
    {type:'response.completed',response:{status:'completed',output:[message]}}]
  const payload=events.map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('')
  let sse
  t.mock.method(globalThis,'fetch',async()=>new Response(sse))
  for(const end of [0,1,16,payload.length-5,payload.length]){
    sse=payload.slice(0,end)
    let stream=''
    const res={setHeader(){},flushHeaders(){this.headersSent=true},write(s){stream+=s},end(){}}
    await runModel({mode:'search',query:'researchers',activity:true},res,'fake')
    assert.doesNotMatch(stream,/unvalidated|fake/)
    const read=readActivity(new Response(stream),()=>{})
    if(end===payload.length){
      assert.deepEqual((await read).people.map(p=>p.name),[a.name,b.name])
      assert.equal(stream.split('"result":').length,2)
    }else await assert.rejects(read,/complete|interrupted/i)
  }
})
