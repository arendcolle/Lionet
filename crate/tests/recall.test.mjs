import test from 'node:test'
import assert from 'node:assert/strict'
import {savedMatches,resultSnapshot,restoreSearch} from '../src/history.ts'
import {includeNames,merge,ranking} from '../src/discovery.ts'
import {SearchCache} from '../src/searchCache.ts'

const milan={id:'m',name:'Milan Van Example',role:'Researcher',location:'Berkeley, CA',point:[37.87,-122.27],
 network:false,evidence:[{field:'name',url:'https://example.org/paper',quote:'Milan Van Example'}],
 profile:{matched:true,facts:[],checkedAt:1},status:'confirmed',reason:'Coauthor',note:'Paper verified'}
const other={...milan,id:'other',name:'Milan Example'}
const entry=(terms,people,id='a')=>({id,group:id,steps:terms.map((text,i)=>({text,id:i,active:true,mode:i?'filter':'search'})),
 activity:[],at:1,networkOnly:false,...resultSnapshot(people)})

test('Milan survives a newer empty run and a fresh search across unrelated groups beyond the sidebar',()=>{
 const empty=entry(['Milan'],[])
 const history=[empty,entry(['x'],[]),entry(['y'],[]),entry(['milan'],[other]),entry(['Jeremy Sample coauthors'],[milan],'b')]
 const saved=savedMatches(history,[' Milan '],[])
 assert.deepEqual(saved.map(p=>p.id),['other','m'])
 assert.equal(saved[1].profile,milan.profile)
 assert.equal(saved[1].status,undefined)
 assert.equal(saved[1].reason,undefined)
 assert.equal(saved[1].note,undefined)
 assert.deepEqual(restoreSearch(empty,history,[]).rows,[])
 assert.equal(history.at(-1).people[0].status,'confirmed')
})

test('history and network agree on whole name parts, case, accents, and partial full names',()=>{
 const history=[entry(['DAFx'],[milan])]
 for(const q of ['Milan','  MILAN   Van ','Van','Van Example','Milan Van Example']){
  assert.equal(savedMatches(history,[q],[])[0].id,milan.id)
  assert.deepEqual(includeNames(q,[milan],[]),[milan])
 }
 for(const q of ['Mila','Milan in Seattle','-Milan','Berkeley','researcher']){
  assert.deepEqual(savedMatches(history,[q],[]),[])
  assert.deepEqual(includeNames(q,[milan],[]),[])
 }
 assert.equal(includeNames('Zoe',[{...milan,name:'Zoë Test'}],[]).length,1)
})

test('repeat semantic searches enforce every active criterion, while ignoring sort and inactive steps',()=>{
 const past=entry(['music  AI','in California'],[milan])
 past.steps.push({active:false,text:'LA',mode:'filter',id:4},{active:true,text:'recent first',mode:'sort',id:5})
 assert.deepEqual(savedMatches([past],['in California','Music AI'],[]),[milan])
 assert.deepEqual(savedMatches([past],['music AI','in LA'],[]),[])
 assert.deepEqual(savedMatches([past],['Milan','in LA'],[]),[])
 assert.deepEqual(savedMatches([past],['music AI','in California','2025'],[]),[])
})

test('saved network references require a currently accessible person and respect map bounds',()=>{
 const person={...milan,id:'network-id',network:true}
 const past=entry(['Milan'],[person])
 const west={west:-123,east:-122,south:37,north:38}
 const east={...west,west:-75,east:-73}
 assert.deepEqual(savedMatches([past],['Milan'],[]),[])
 assert.deepEqual(savedMatches([past],['Milan'],[person],east),[])
 assert.equal(savedMatches([past],['Milan'],[person],west)[0].id,person.id)
 assert.deepEqual(savedMatches([{...past,area:east}],['Milan'],[person]),[])
})

test('rediscovery preserves profile checks, separate namesakes, and earlier matches through verification',()=>{
 const saved=savedMatches([entry(['Milan'],[milan,other])],['Milan'],[])
 const rediscovered={...milan,id:'fresh',profile:undefined,status:'partial'}
 const namesake={...milan,id:'second',role:'Engineer',location:'Chicago, IL',evidence:[]}
 const merged=merge([],[rediscovered,namesake],saved)
 assert.equal(merged[0].profile,milan.profile)
 assert.deepEqual(merged.map(p=>p.id),['fresh','second','other'])
 const cache=new SearchCache()
 cache.remember('key',['Milan'],merged)
 const {patch,rank}=ranking('Milan',merge([],[{...rediscovered,status:'confirmed'},namesake],saved))
 cache.verify('key',patch,rank)
 assert.deepEqual(cache.get('key').map(p=>p.id),['fresh','second','other'])
})

test('history, current network, and web matches accumulate through empty and successful responses',()=>{
 const saved=savedMatches([entry(['coauthors'],[milan])],['Milan'],[])
 const contact={...other,id:'db',network:true}
 assert.deepEqual(merge([],[],saved).map(p=>p.id),['m'])
 assert.deepEqual(merge([contact],[],saved).map(p=>p.id),['db','m'])
 const web={...other,name:'Milan Three',id:'web'}
 assert.deepEqual(merge([contact],[web],saved).map(p=>p.id),['db','web','m'])
 const linked={...milan,networkId:'db-m'}
 const dbMilan={...milan,id:'db-m',network:true,location:'United States',role:'Student',profile:undefined,evidence:[]}
 const combined=merge([dbMilan],[linked],saved)
 assert.deepEqual(combined.map(p=>p.id),['db-m'])
 assert.equal(combined[0].profile,milan.profile)
})
