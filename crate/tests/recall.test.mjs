import test from 'node:test'
import assert from 'node:assert/strict'
import {savedMatches,resultSnapshot,restoreSearch} from '../src/history.ts'
import {includeNames,merge,ranking} from '../src/discovery.ts'
import {SearchCache} from '../src/searchCache.ts'

const robin={id:'m',name:'Robin Sample Example',role:'Researcher',location:'Berkeley, CA',point:[37.87,-122.27],
 network:false,evidence:[{field:'name',url:'https://example.org/paper',quote:'Robin Sample Example'}],
 profile:{matched:true,facts:[],checkedAt:1},status:'confirmed',reason:'Coauthor',note:'Paper verified'}
const other={...robin,id:'other',name:'Robin Example'}
const entry=(terms,people,id='a')=>({id,group:id,steps:terms.map((text,i)=>({text,id:i,active:true,mode:i?'filter':'search'})),
 activity:[],at:1,networkOnly:false,...resultSnapshot(people)})

test('Robin survives a newer empty run and a fresh search across unrelated groups beyond the sidebar',()=>{
 const empty=entry(['Robin'],[])
 const history=[empty,entry(['x'],[]),entry(['y'],[]),entry(['robin'],[other]),entry(['Jordan Tester coauthors'],[robin],'b')]
 const saved=savedMatches(history,[' Robin '],[])
 assert.deepEqual(saved.map(p=>p.id),['other','m'])
 assert.equal(saved[1].profile,robin.profile)
 assert.equal(saved[1].status,undefined)
 assert.equal(saved[1].reason,undefined)
 assert.equal(saved[1].note,undefined)
 assert.deepEqual(restoreSearch(empty,history,[]).rows,[])
 assert.equal(history.at(-1).people[0].status,'confirmed')
})

test('history and network agree on whole name parts, case, accents, and partial full names',()=>{
 const history=[entry(['DAFx'],[robin])]
 for(const q of ['Robin','  ROBIN   Sample ','Sample','Sample Example','Robin Sample Example']){
  assert.equal(savedMatches(history,[q],[])[0].id,robin.id)
  assert.deepEqual(includeNames(q,[robin],[]),[robin])
 }
 for(const q of ['Robi','Robin in Seattle','-Robin','Berkeley','researcher']){
  assert.deepEqual(savedMatches(history,[q],[]),[])
  assert.deepEqual(includeNames(q,[robin],[]),[])
 }
 assert.equal(includeNames('Zoe',[{...robin,name:'Zoë Test'}],[]).length,1)
})

test('repeat semantic searches enforce every active criterion, while ignoring sort and inactive steps',()=>{
 const past=entry(['music  AI','in California'],[robin])
 past.steps.push({active:false,text:'LA',mode:'filter',id:4},{active:true,text:'recent first',mode:'sort',id:5})
 assert.deepEqual(savedMatches([past],['in California','Music AI'],[]),[robin])
 assert.deepEqual(savedMatches([past],['music AI','in LA'],[]),[])
 assert.deepEqual(savedMatches([past],['Robin','in LA'],[]),[])
 assert.deepEqual(savedMatches([past],['music AI','in California','2025'],[]),[])
})

test('saved network references require a currently accessible person and respect map bounds',()=>{
 const person={...robin,id:'network-id',network:true}
 const past=entry(['Robin'],[person])
 const west={west:-123,east:-122,south:37,north:38}
 const east={...west,west:-75,east:-73}
 assert.deepEqual(savedMatches([past],['Robin'],[]),[])
 assert.deepEqual(savedMatches([past],['Robin'],[person],east),[])
 assert.equal(savedMatches([past],['Robin'],[person],west)[0].id,person.id)
 assert.deepEqual(savedMatches([{...past,area:east}],['Robin'],[person]),[])
})

test('rediscovery preserves profile checks, separate namesakes, and earlier matches through verification',()=>{
 const saved=savedMatches([entry(['Robin'],[robin,other])],['Robin'],[])
 const rediscovered={...robin,id:'fresh',profile:undefined,status:'partial'}
 const namesake={...robin,id:'second',role:'Engineer',location:'Chicago, IL',evidence:[]}
 const merged=merge([],[rediscovered,namesake],saved)
 assert.equal(merged[0].profile,robin.profile)
 assert.deepEqual(merged.map(p=>p.id),['fresh','second','other'])
 const cache=new SearchCache()
 cache.remember('key',['Robin'],merged)
 const {patch,rank}=ranking('Robin',merge([],[{...rediscovered,status:'confirmed'},namesake],saved))
 cache.verify('key',patch,rank)
 assert.deepEqual(cache.get('key').map(p=>p.id),['fresh','second','other'])
})

test('history, current network, and web matches accumulate through empty and successful responses',()=>{
 const saved=savedMatches([entry(['coauthors'],[robin])],['Robin'],[])
 const contact={...other,id:'db',network:true}
 assert.deepEqual(merge([],[],saved).map(p=>p.id),['m'])
 assert.deepEqual(merge([contact],[],saved).map(p=>p.id),['db','m'])
 const web={...other,name:'Robin Three',id:'web'}
 assert.deepEqual(merge([contact],[web],saved).map(p=>p.id),['db','web','m'])
 const linked={...robin,networkId:'db-m'}
 const dbRobin={...robin,id:'db-m',network:true,location:'United States',role:'Student',profile:undefined,evidence:[]}
 const combined=merge([dbRobin],[linked],saved)
 assert.deepEqual(combined.map(p=>p.id),['db-m'])
 assert.equal(combined[0].profile,robin.profile)
})
