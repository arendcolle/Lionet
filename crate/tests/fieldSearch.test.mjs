import test from 'node:test'
import assert from 'node:assert/strict'
import {runModel} from '../api/people.mjs'
import {discoveryInstructions} from '../api/_discovery.mjs'
import {readSearch} from '../api/_activity.mjs'
import {readActivity} from '../src/activity.ts'
import {savedMatches,resultSnapshot} from '../src/history.ts'
import {merge,ranking,checkedPeople} from '../src/discovery.ts'
import {membershipIndex} from '../src/membership.ts'

const query='find Belgians working biotech in California'
const url='https://example.org/public/alumni'
const lead={id:'one',network:false,name:'Anne-Marie Example',role:'Bioprocess engineering graduate, trainee',location:'',
 evidence:[{field:'name',url,quote:'Anne-Marie Example, trainee'},
  {field:'reason',url,quote:'Awarded a BAEF fellowship'},
  {field:'location',url,quote:'Bioprocess engineering at a California university'}]}
function saved(person=lead,text='Anne-Marie'){
 return {id:'old',group:'old',at:1,steps:[{mode:'search',text,active:true,id:1}],...resultSnapshot([person])}
}
const replay=(person,criteria=[query],area)=>savedMatches([saved(person)],criteria,[],area)

test('blind discovery expands specialties, fellowships, and career stages without a person hint',async t=>{
 let payload
 t.mock.method(globalThis,'fetch',async(_,req)=>{
  payload=JSON.parse(req.body)
  return Response.json({output_text:JSON.stringify({people:[lead]})})
 })
 const lines=[]
 await runModel({mode:'search',query,activity:true},{setHeader(){},flushHeaders(){this.headersSent=true},write(s){lines.push(s)},end(){}},'test')
 assert.equal(payload.input,query)
 assert.doesNotMatch(payload.instructions,/Anne-Marie|example\.org|California university/)
 for(const item of ['bioprocess engineering','Belgian American Educational Foundation','interns','recent graduates','specialists'])assert.ok(payload.instructions.includes(item))
 const result=await readActivity(new Response(lines.join('')),()=>{})
 assert.deepEqual(result.people.map(p=>p.name),[lead.name])
 assert.match(discoveryInstructions('AI engineers in Texas'),/machine learning/)
 assert.equal(discoveryInstructions('researchers without biotech experience'),'')
})

test('history alone can recover a specialist for broader field and place filters, with no inferred pin',()=>{
 for(const criteria of [[query],['biotech people from Belgium in California'],['Belgians working biotech','in California'],['bioprocessing']]){
  const people=merge([],[],replay({...lead,status:'confirmed',reason:'Different prompt'},criteria))
  const checked=checkedPeople(people,[])
  const rows=ranking(criteria.join(' '),checked).rank(checked)
  assert.equal(rows.length,1)
  assert.equal(rows[0].name,lead.name)
  assert.equal(rows[0].location,'')
  assert.equal(rows[0].status,'unknown')
  assert.equal(rows[0].reason,undefined)
  assert.match(rows[0].note,/unverified/)
  assert.ok(rows[0].evidence.some(f=>f.quote.includes('BAEF')))
 }
})

test('matched work and connection facts can supply the field and country for an older search',()=>{
 const profile={matched:true,checkedAt:1,facts:[{field:'work',value:'Biomanufacturing intern'},{field:'belgium',value:'Studied in Ghent'}]}
 const p={...lead,role:'Intern',location:'Oakland, CA',evidence:[],profile}
 assert.equal(replay(p).length,1)
 assert.deepEqual(replay({...p,profile:{...profile,matched:false}}),[])
 assert.deepEqual(replay({...p,profile:undefined,email:'biotech@baef.example'}),[])
 assert.deepEqual(replay({...p,role:'',profile:{...profile,facts:[{field:'education',value:'Biotech in Belgium'}]}}),[])
 assert.equal(replay({...p,role:'Chip design engineer',bio:'Belgian'},['Belgian semiconductor engineers in CA']).length,1)
})

test('different state, missing ties, conflicts, stricter criteria, and map bounds stay excluded',()=>{
 for(const p of [{...lead,location:'Austin, TX'},{...lead,status:'conflicting'},{...lead,evidence:lead.evidence.filter(e=>e.field!=='reason')}]){
  assert.deepEqual(replay(p),[])
 }
 for(const q of [query+' in 2020',query+' excluding interns',query+' executives','bioprocessing in Texas']){
  assert.deepEqual(replay(lead,[q]),[])
 }
 assert.deepEqual(replay(lead,[query],{west:-123,east:-122,south:37,north:38}),[])
})

test('a specialist discovered only by an individual filter survives a later broad search',()=>{
 const record=saved()
 const past={...record,people:[],filters:[{text:'trainees',activity:[],people:[lead]}]}
 assert.equal(savedMatches([past],[query],[])[0].id,lead.id)
 assert.equal(savedMatches([{...past,filters:[...past.filters,...past.filters]}],[query],[]).length,1)
 assert.deepEqual(savedMatches([past],[query.replace('California','Indiana')],[]),[])
})

test('an account reference needs its current record and a matching hyphen variant needs corroboration',()=>{
 const member={...lead,id:'staff',network:true,name:'Anne Marie Example',linkedin:url}
 const history=[saved(member)]
 assert.deepEqual(savedMatches(history,[query],[]),[])
 assert.equal(savedMatches(history,[query],[member])[0].id,member.id)
 assert.equal(membershipIndex([member])(lead).networkId,member.id)
 const other={...lead,name:member.name,id:'other',location:'Boston, MA',evidence:[]}
 assert.equal(merge([],[other],replay(lead)).length,2)
 assert.equal(merge([],[{...lead,name:member.name,id:'fresh'}],replay(lead)).length,1)
 assert.equal(merge([member],[],replay(lead)).length,1)
})

test('token limits keep only closed discovery records, never partial citations or verification',async t=>{
 const row={...lead,role:'Scientist } ] "test"'}
 const delta='{"people":['+JSON.stringify(row)+',{"name":"Incomplete","evidence":[{"quote":"cut off'
 const stream=(reason,part=delta)=>new Response([{type:'response.output_text.delta',delta:part},
  {type:'response.incomplete',response:{status:'incomplete',incomplete_details:{reason}}}]
  .map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''))
 const lines=[]
 t.mock.method(globalThis,'fetch',async()=>stream('max_output_tokens'))
 await runModel({mode:'search',query,activity:true},{setHeader(){},flushHeaders(){this.headersSent=true},write(s){lines.push(s)},end(){}},'test')
 const steps=[]
 const result=await readActivity(new Response(lines.join('')),s=>steps.push(s))
 assert.deepEqual(result.people.map(p=>p.name),[lead.name])
 assert.ok(steps.some(s=>s.label.includes('stopped early')))
 assert.doesNotMatch(lines.join(''),/cut off/)
 await assert.rejects(readSearch(stream('content_filter'),()=>{},true))
 await assert.rejects(readSearch(stream('max_output_tokens'),()=>{}))
 await assert.rejects(readSearch(stream('max_output_tokens','{"people":[{"name":"Half'),()=>{},true))
})
