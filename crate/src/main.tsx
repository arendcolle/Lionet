import {isMember,linkContact,membershipIndex} from './membership'
import {ProfileChecks} from './profileChecks'
import {openResultStore} from './resultStore'
import {inView,searchArea,type Area} from './area'
import {includeNames,merge,ranking} from './discovery'
import {coauthorPlan} from '../api/_coauthors.mjs'
import {attachContacts,searchCoauthors} from './coauthors'
import {useEffect,useMemo,useRef,useState,FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {Map as MapIcon,ArrowUpRight,List,Users,Plus,Search,ArrowUp,ArrowUpDown,SlidersHorizontal,X,LogIn,LogOut,History,Activity as Pulse,MapPin,PanelRightClose,PanelRightOpen,ChevronDown,ChevronUp} from 'lucide-react'
import {panelLayout,type PanelMode} from './panels'
import '@fontsource-variable/inter'
import 'leaflet/dist/leaflet.css'
import './style.css'
import PeopleMap from './Map'
import {LocationSearch} from './LocationSearch'
import type {MapPlace} from './mapPlaces'
import {Person,Account,Mode,db,localWeb,checkProfile,locate,ready,areaQuery,loadNetwork,discover,select,local,verify} from './people'
import {Questions,threadKey,type Conversation} from './Questions'
import {Chips} from './Chips'
import {SearchActivity} from './SearchActivity'
import type {Activity,Report} from './activity'
import {type Step,change,criteriaOf,isolate,plan,without} from './filters'
import {SearchCache,combine} from './searchCache'
import {depths,discoverAtDepth,type Depth} from './searchDepth'
import {prepareFilters,saveFilters,filterKey} from './filterPair'
import {HistoryDialog} from './HistoryDialog'
import {type PastSearch,historyContext,locateHistory,readHistory,writeHistory,storageKey,resultSnapshot,rememberSearch,restoreSearch,searchKeys,recentPage,recentPageSize,saveCheck,savedMatches,markResults} from './history'
import {AddPerson,Login,Profile,Row,Dialog} from './Profile'

type Pending={contact?:Person,area?:Area,query:string,view:'list'|'map',depth?:Depth}

function App(){
 const pending=useRef<Pending|null>(null)
 const [account,setAccount]=useState<Account|null>(null),[authError,setAuthError]=useState(''),[loading,setLoading]=useState(true)
 useEffect(()=>{
  let version=0, current:string|null|undefined
  async function session(id?:string){
   if(current===(id||null))return
   current=id||null
   const n=++version
   setAccount(null);setLoading(!!id)
   if(!db||!id)return
   const {data,error}=await db.from('staff_users').select('status,role,password_reset_required').eq('user_id',id).maybeSingle()
   if(n!==version)return
   if(error||data?.status!=='active'||data.password_reset_required){
    setAuthError(data?.password_reset_required?'Update your password in Flemish Network first.':'An active staff account is required.')
    await db.auth.signOut({scope:'local'})
   }else{setAuthError('');setAccount({id,edit:['editor','admin'].includes(data.role)})}
   setLoading(false)
  }
  if(!db){setLoading(false);return}
  const {data}=db.auth.onAuthStateChange((event,s)=>{
   if(['SIGNED_IN','SIGNED_OUT','INITIAL_SESSION'].includes(event))setTimeout(()=>void session(s?.user.id),0)
  })
  return ()=>{version++;data.subscription.unsubscribe()}
 },[])
 if(loading)return <div className="loading" role="img" aria-label="Loading Lionet"/>
 return <Workspace key={account?.id||'guest'} pending={pending} account={account} authError={authError}/>
}
function Workspace({account,authError,pending}:{account:Account|null,authError:string,pending:React.MutableRefObject<Pending|null>}){
 const [home,setHome]=useState(true)
 const [depth,setDepth]=useState<Depth>(pending.current?.depth??'Standard')
 const [area,setArea]=useState<Area|undefined>(searchArea(pending.current?.area))
 const [findingPlace,setFindingPlace]=useState(false)
 const [destination,setDestination]=useState<MapPlace>()
 const [searchedArea,setSearchedArea]=useState<Area>()
 const networkLoad=useRef<Promise<Person[]>|null>(null)
 const [network,setNetwork]=useState<Person[]>([]),[rows,setRows]=useState<Person[]>([])
 const [steps,setSteps]=useState<Step[]>([]),[mode,setMode]=useState<Mode>('search'),[text,setText]=useState('')
 const [view,setView]=useState<'list'|'map'>(pending.current?.view||'map'),[active,setActive]=useState(''),[person,setPerson]=useState('')
 const [modal,setModal]=useState<'login'|'add'|'save'|'logout'|'history'|null>(null)
 const [toSave,setToSave]=useState<Person>()
 const historyKey=storageKey(account?.id)
 const [history,setHistory]=useState<PastSearch[]>([])
 const group=useRef(''),activeRun=useRef('')
 const [loaded,setLoaded]=useState(false)
 const store=useRef<Awaited<ReturnType<typeof openResultStore>>>()
 const persisted=useRef<PastSearch[]>([])
 useEffect(()=>{
  let closed=false
  async function load(entries:PastSearch[]){
   await ready
   if(closed)return
   const saved=locateHistory(entries,locate)
   persisted.current=saved
   setHistory(prev=>prev.length?[...prev,...saved]:saved)
   setLoaded(true)
  }
  openResultStore(historyKey).then(db=>{
   if(closed)return db.close()
   store.current=db
   load(db.saved)
  }).catch(()=>{if(!closed)load(readHistory(historyKey))})
  return ()=>{closed=true;store.current?.close()}
 },[historyKey])
 useEffect(()=>{
  if(!loaded||persisted.current===history)return
  const before=persisted.current
  persisted.current=history
  async function save(){
   if(store.current)await store.current.commit(before,history)
   else writeHistory(historyKey,history)
  }
  save().catch(()=>{
   if(persisted.current===history)persisted.current=before
   setNotice('Could not save the latest search history in this browser.')
  })
 },[historyKey,history,loaded])
 const [busy,setBusy]=useState(''),[notice,setNotice]=useState(authError),[checking,setChecking]=useState(false)
 const [activity,setActivity]=useState<Activity[]>([]),[expanded,setExpanded]=useState(false)
 const [revision,redraw]=useState(0)
 const deep=useMemo(()=>new ProfileChecks(checkProfile,(id,result)=>{
  if(result){
   setHistory(prev=>saveCheck(prev,id,result.profile))
   if(result.warning)setNotice(result.warning)
  }
  redraw(n=>n+1)
 },()=>store.current),[])
 const pendingRank=useRef('')
 const membership=useMemo(()=>membershipIndex(network),[network])
 const linked=useRef(new Map<string,string>())
 useEffect(()=>()=>deep.cancel(),[deep])
 function enrich(p:Person):Person{
  const linkedId=linked.current.get(p.id)
  p=membership(linkedId?{...p,inNetwork:true,networkId:linkedId}:p)
  const profile=deep.get(p)
  const facts=[...profile?.facts||[],...p.evidence]
  const photo=p.photo||facts.find(f=>f.field==='photo')?.value
  const location=(!p.point&&facts.find(f=>f.field==='location')?.value)||p.location
  return locate({...p,photo,location,profile})
 }
 const logs=useRef(new Map<string,Activity[]>())
 const input=useRef<HTMLInputElement>(null),job=useRef<AbortController>(),checks=useRef<AbortController>()
 const [editing,setEditing]=useState<number|null>(null)
 const nextId=useRef(0),networkOnly=useRef(false)
 const displayedRoot=useRef(''),displayedKey=useRef('')
 const cache=useRef(new SearchCache())
 const scroll=useRef<HTMLDivElement>(null)
 const conversations=useRef(new Map<string,Conversation>())
 const [asking,setAsking]=useState('')
 const list=view==='list'
 const currentRunId=activeRun.current
 const context=useMemo(()=>historyContext(history),[history])
 const enriched=useMemo(()=>markResults(rows,history,network,steps,currentRunId,{area:searchedArea,networkOnly:networkOnly.current}).map(enrich),[rows,history,network,steps,currentRunId,searchedArea,revision])
 const [recentLimit,setRecentLimit]=useState(recentPageSize)
 const panelKey=historyKey+'.panel'
 const [panelMode,setPanelMode]=useState<PanelMode>(()=>{
  try{
   const value=localStorage.getItem(panelKey)
   if(value==='current'||value==='hidden'||value==='hidden-current')return value
  }catch{/* Storage is optional. */}
  return 'all'
 })
 function changePanel(mode:PanelMode){
  setPanelMode(mode)
  setActive('')
  try{localStorage.setItem(panelKey,mode)}catch{/* Keep the in-memory choice. */}
 }
 // In Map view the active search is already in the right panel.
 const sidebarRun=list?'':currentRunId
 const {groups,hasMore}=useMemo(()=>recentPage(history,network,sidebarRun,area,recentLimit),
  [history,network,sidebarRun,area,recentLimit])
 const recent=useMemo(()=>groups.map(g=>({...g,people:markResults(g.people,history,network,g.entry.steps,g.entry.id).map(enrich)})),
  [groups,history,network,revision])
 const [sourceRun,setSourceRun]=useState('')
 const sourceRows=recent.find(g=>g.entry.id===sourceRun)?.people
 const subject=asking?(sourceRows||enriched).find(p=>threadKey(p)===asking):undefined
 useEffect(()=>{
  if(account&&!destination&&history.some(s=>s.people.length)&&!networkLoad.current){
   void getNetwork().catch(()=>setNotice('Could not load saved network profiles.'))
  }
 },[account,history,destination])
 const opener=useRef<HTMLElement|null>(null)
 function ask(p:Person,origin=''){
  setSourceRun(origin)
  const key=threadKey(p)
  if(!conversations.current.has(key))conversations.current.set(key,{turns:[],draft:''})
  opener.current=document.activeElement as HTMLElement
  if(asking===key)document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()
  if(person&&person!==p.id)setPerson('')
  setAsking(key)
 }
 function closeQuestions(){
  setAsking('')
  requestAnimationFrame(()=>{if(opener.current?.isConnected)opener.current.focus();else input.current?.focus()})
 }
 function showProfile(p:Person,origin=''){
  if(!list&&panelMode.startsWith('hidden'))changePanel('current')
  deep.open(p)
  setSourceRun(origin)
  if(asking!==threadKey(p))setAsking('')
  setPerson(p.id)
 }
 const visible=inView(enriched,area)
 useEffect(()=>{
  if(!pendingRank.current||busy||checking||pendingRank.current!==currentRunId)return
  pendingRank.current=''
  deep.top(visible)
 },[busy,checking,currentRunId,deep,visible])
 const selected=(sourceRows||visible).find(p=>p.id===person)
 function showPlace(place:MapPlace){
  setFindingPlace(false);setDestination(place);setView('map')
  setArea(searchArea(place.area));setSearchedArea(undefined)
  setPerson('');setSourceRun('');setAsking('');setActive('');setText('')
  scroll.current?.scrollTo(0,0)
 }
 function moveArea(next?:Area){
  setDestination(undefined)
  setArea(next)
  if(!next)setSearchedArea(undefined)
  setPerson('');setActive('')
  scroll.current?.scrollTo(0,0)
 }
 const canAdd=account?.edit
 const mapped=visible.filter(p=>p.point).length
 const close=()=>{pending.current=null;setToSave(undefined);setModal(null)}
 const choose=(m:Mode)=>{setFindingPlace(false);setEditing(null);setMode(m);setText('');input.current?.focus()}
 const cancel=()=>{job.current?.abort();setBusy('');setExpanded(false)}
 function goHome(){
  reset([],false);setHome(true);setView('map')
 }
 function reset(people:Person[],isNetwork=true){
  setRecentLimit(recentPageSize)
  group.current='';activeRun.current='';setSourceRun('');pendingRank.current='';deep.navigate()
  setFindingPlace(false);setDestination(undefined);setArea(undefined);setSearchedArea(undefined)
  logs.current.clear();setActivity([])
  networkOnly.current=isNetwork
  setAsking('');cache.current.clear();displayedRoot.current='';setEditing(null)
  setHome(false)
  cancel();checks.current?.abort();setChecking(false);setNotice('');setMode('search');setText('');setRows(people);setSteps([]);setPerson('');setActive('')
 }
 function getNetwork(){
  if(!networkLoad.current){
   networkLoad.current=loadNetwork().then(people=>{setNetwork(people);return people})
    .catch(error=>{networkLoad.current=null;throw error})
  }
  return networkLoad.current
 }
 async function openPast(entry:PastSearch,targetView=entry.view){
  close();cancel()
  const controller=new AbortController()
  job.current=controller
  try{
   setBusy('Opening search')
   const needsNetwork=entry.networkOnly||entry.people.length>0||entry.filters?.some(f=>f.people.length)||history.some(s=>s.group===entry.group&&s.people.some(p=>typeof p==='string'))
   let unavailable=false
   const contacts=account&&needsNetwork?await getNetwork().catch(error=>{
    if(entry.networkOnly||!entry.people.some(p=>typeof p!=='string'))throw error
    unavailable=true
    return []
   }):[]
   if(controller.signal.aborted)return
   const restored=restoreSearch(entry,history,contacts)
   reset(restored.rows,entry.networkOnly)
   setDepth(entry.depth&&depths.includes(entry.depth)?entry.depth:'Standard')
   const savedArea=searchArea(entry.area)
   setArea(savedArea);setSearchedArea(savedArea)
   cache.current=restored.cache;logs.current=restored.logs
   displayedRoot.current=entry.networkOnly?'':restored.root
   group.current=entry.group;activeRun.current=entry.id
   nextId.current=Math.max(nextId.current,...entry.steps.map(s=>s.id))
   setSteps(entry.steps);setView(targetView);setActivity(entry.activity)
   if(unavailable)setNotice('Network unavailable. Showing saved matches.')
   else if(restored.rows.length<entry.people.length)setNotice('Some network profiles are no longer available.')
  }catch{
   if(!controller.signal.aborted){setBusy('');setNotice('Could not open this search. Try again.')}
  }
 }
 async function addContact(p:Person){
  if(isMember(p))return
  if(!account){pending.current={query:'/add',contact:p,view};setModal('login');return}
  if(!account.edit){setNotice('Editor access required to add people.');return}
  try{
   const current=await getNetwork()
   if(isMember(membershipIndex(current)(p))){setNotice('Already in your network.');return}
   setToSave(p);setModal('save')
  }catch{setNotice('Could not load your network. Try again.')}
 }
 async function networkAction(add=false){
  if(!account){pending.current={query:add?'/add':'/network',view};setModal('login');return}
  cancel()
  const controller=new AbortController();job.current=controller
  setBusy('Loading network');setNotice('')
  try{
   const people=await getNetwork()
   if(controller.signal.aborted)return
   if(add){setModal('add');setText('')}else reset(people)
  }catch{if(!controller.signal.aborted)setNotice('Could not load your network. Try again.')}
  finally{if(!controller.signal.aborted)setBusy('')}
 }
 useEffect(()=>{
  const next=pending.current
  if(loaded&&account&&next){
   pending.current=null
   if(next.contact)void addContact(next.contact)
   else{setText(next.query);void run(next.query)}
  }
 },[loaded])
 useEffect(()=>()=>{job.current?.abort();checks.current?.abort()},[])
 useEffect(()=>{scroll.current?.scrollTo(0,0);setActive('')},[steps,person,view])
 useEffect(()=>{
  function keys(e:KeyboardEvent){
   if(modal)return
   if(findingPlace){
    if(e.key==='Escape')setFindingPlace(false)
    return
   }
   if(e.key==='Escape'&&expanded){setExpanded(false);return}
   if(e.key==='Escape'&&asking){closeQuestions();return}
   if((e.key==='/'&&document.activeElement!==input.current)||((e.ctrlKey||e.metaKey)&&e.key==='k')){
    e.preventDefault();input.current?.focus()
   }
   if(e.key==='Escape'){if(person)setPerson('');else if(editing!==null||mode!=='search')choose('search');else if(text)setText('');else input.current?.blur()}
  }
  window.addEventListener('keydown',keys)
  return ()=>{window.removeEventListener('keydown',keys)}
 },[modal,person,mode,text,editing,asking,expanded,findingPlace])
 async function retrieve(query:string,criteria:string[],signal:AbortSignal,first:Step|null,root:string,report:Report,warn:(msg:string)=>void){
  function webSearch(term:string,preview?:(people:Person[])=>void){
   if(depth==='Deep')report({kind:'check',label:'Searching two sets of sources'})
   return discoverAtDepth(depth,signal,pass=>discover(term,signal,report,pass),warn,preview)
  }
  const coauthors=coauthorPlan(query)
  if(coauthors){
   if(account&&!networkLoad.current)report({kind:'network',label:'Loading network profiles'})
   const networkRows=account?await getNetwork().catch(()=>undefined):[]
   signal.throwIfAborted()
   const result=await searchCoauthors({
    requireBelgium:coauthors.requireBelgium,signal,report,
    saved:savedMatches(history,criteria,networkRows||[],area),
    discover:()=>webSearch(query),
    verify:batch=>verify(query,batch,signal,report),
    show:matches=>{
     if(!first||signal.aborted)return
     displayedRoot.current=root;displayedKey.current=root
     setRows(inView(matches.map(enrich),area));setHome(false);setSteps([first]);setText('')
    }
   })
   signal.throwIfAborted()
   if(result.people.some(p=>p.inNetwork)||result.warning)networkLoad.current=null
   if(result.warning)warn(result.warning)
   else if(!networkRows)warn('Network unavailable.')
   const people=attachContacts(result.people.map(enrich),networkRows||[])
   return {people:inView(people.map(enrich),area),scoped:query,roster:true}
  }
  const nameQuery=criteria.join(' ')
  let saved=savedMatches(history,criteria,[],area)
  let net:Person[]=[],web:Person[]=[]
  function showEarly(){
   if(!first||signal.aborted||!(saved.length||net.length||web.length))return
   displayedRoot.current=root;displayedKey.current=root;setRows(merge(net,web,saved));setHome(false)
   setSteps([first]);setText('')
  }
  if(saved.length){
   report({kind:'network',label:saved.length+' match'+(saved.length===1?'':'es')+' from search history'})
   showEarly()
  }
  const scoped=area?await areaQuery(query,area):query
  signal.throwIfAborted()
  async function match(){
   if(!account)return
   if(!networkLoad.current)report({kind:'network',label:'Loading network profiles'})
   const contacts=await getNetwork()
   signal.throwIfAborted()
   const people=inView(contacts,area)
   saved=savedMatches(history,criteria,contacts,area)
   net=includeNames(nameQuery,people,[])
   showEarly()
   try{
    net=includeNames(nameQuery,people,await select('match',scoped,people,signal,report))
    report({kind:'network',label:net.length+' network match'+(net.length===1?'':'es')})
   }
   catch{
    signal.throwIfAborted()
    warn('Showing keyword matches from your network.')
    net=includeNames(nameQuery,people,local('match',query,people))
   }
  }
  function showWeb(people:Person[]){web=inView(people,area);showEarly()}
  const [internal,external]=await Promise.allSettled([
   match().then(showEarly),
   webSearch(scoped,showWeb).then(showWeb)
  ])
  signal.throwIfAborted()
  const combined=merge(net,web,saved)
  if(external.status==='rejected'){
   if(!combined.length)throw external.reason
   warn('Web search failed. Showing saved matches.')
  }else if(internal.status==='rejected')warn('Network unavailable.')
  return {people:combined,scoped,roster:false,net,web,saved}
 }
 async function search(query:string,criteria:string[],signal:AbortSignal,first:Step|null,root:string,runId:string){
  let log:Activity[]=[]
  setActivity(log)
  const reporter=(request:AbortSignal):Report=>step=>{
   if(request.aborted)return
   log=[...log,step];setActivity(log)
   if(request!==signal)logs.current.set(root,log)
  }
  const report=reporter(signal)
  const only=networkOnly.current
  async function lookup(text:string,terms:string[],progress:Report,primary:boolean){
   if(only){
    const candidates=inView(network,area).map(enrich)
    const hits=await select('filter',text,candidates,signal,progress)
    return {people:includeNames(terms.join(' '),candidates,hits),scoped:text,roster:false}
   }
   return retrieve(text,terms,signal,primary?first:null,root,progress,primary?setNotice:label=>progress({kind:'check',label}))
  }
  const webDepth=only?undefined:depth
  const prepared=prepareFilters({criteria,only,area,depth:webDepth,signal,cache:cache.current,logs:logs.current,
   load:async text=>{
    const activity:Activity[]=[]
    report({kind:'check',label:'Searching separately · '+text})
    const {people}=await lookup(text,[text],step=>activity.push(step),false)
    return {text,people,activity}
   }
  })
  const [joint,pair]=await Promise.all([lookup(query,criteria,report,true).catch(error=>({error})),prepared])
  signal.throwIfAborted()
  if(pair){
   saveFilters(pair.singles,only,area,cache.current,logs.current,webDepth)
   if(pair.singles.length<2)setNotice('One or more individual searches failed. Select a filter to retry.')
  }
  // Coauthor matches must come from the checked paper roster.
  const common=coauthorPlan(query)&&!only?[]:pair?.common||[]
  if('error' in joint){
   if(!common.length)throw joint.error
   setNotice('Combined search failed. Showing people found by both filters.')
  }
  const combined=combine('people' in joint?joint.people:[],common)
  const scoped='scoped' in joint?joint.scoped:query
  if(pair){
   const count=(label:string,rows:Person[])=>{
    const n=inView(rows,area).length
    report({kind:'check',label:label+' · '+n+(n===1?' result':' results')})
   }
   for(const {text,people} of pair.singles)count(text,combine(cache.current.includeRefinements([text],people),combined))
   count('Both filters',cache.current.includeRefinements(criteria,combined))
  }
  setSearchedArea(area)
  logs.current.set(root,log)
  if(only||'roster' in joint&&joint.roster)return combined
  const {net=[],web:discovered=[],saved=[]}='web' in joint?joint:{}
  const web=combine(discovered,[...common,...saved.filter(p=>!p.status)].filter(p=>!p.network))
  if(web.length){
   const controller=new AbortController();checks.current=controller;setChecking(true)
   const checkingStep=reporter(controller.signal)
   checkingStep({kind:'check',label:'Checking sources for '+web.length+(web.length===1?' person':' people')})
   verify(scoped,web,controller.signal,checkingStep).then(({checked,warning})=>{
    const shared=checked.filter(p=>p.inNetwork).length
    if(shared||warning)networkLoad.current=null
    if(controller.signal.aborted)return
    if(warning)setNotice(warning)
    if(shared)checkingStep({kind:'network',label:shared+(shared===1?' verified person':' verified people')+' saved to network'})
    const {patch,rank}=ranking(query,merge(net,checked,saved))
    cache.current.verify(root,patch,rank)
    const visible=cache.current.get(displayedKey.current)
    if(displayedRoot.current===root&&visible)setRows(visible)
    const people=cache.current.get(root)
    if(people)setHistory(prev=>prev.map(s=>s.id===runId?
     {...s,...resultSnapshot(people.map(enrich)),count:inView(people,s.area).length,activity:log}:s))
   }).catch(()=>{if(!controller.signal.aborted)setNotice('Verification unavailable. Original sources retained.')})
    .finally(()=>{if(!controller.signal.aborted)setChecking(false)})
  }
  return combined
 }
 function edit(step:Step){
  setNotice('');setPerson('');setEditing(step.id);setMode(step.mode);setText(step.text)
  input.current?.focus()
  requestAnimationFrame(()=>input.current?.select())
 }
 async function apply(next:Step[],refresh=false,switchView=false){
  const actions=plan(next,networkOnly.current)
  const criteria=criteriaOf(next)
  let failed=false,fresh=false
  if(!actions.length){
   if(networkOnly.current)reset(network)
   else{reset([],false);setHome(true)}
   return
  }
  cancel()
  const controller=new AbortController(),signal=controller.signal
  job.current=controller
  setNotice('');setPerson('')
  let result=networkOnly.current?network:[]
  let key='',root=''
  const current=history.find(s=>s.id===activeRun.current)
  const sameRun=!refresh&&current&&current.area===area&&searchKeys(next,networkOnly.current).root===searchKeys(current.steps,current.networkOnly).root
  const id=sameRun?current.id:crypto.randomUUID()
  try{
   for(const action of actions){
    const parent=key
    key+=JSON.stringify([action.mode,action.text])
    if(action.mode!=='sort')root=key
    const saved=refresh?undefined:cache.current.get(key)
    if(saved){
     if(action.mode!=='sort'){
      if(root!==displayedRoot.current){checks.current?.abort();setChecking(false)}
      setActivity(logs.current.get(root)||[])
     }
     result=saved;continue
    }
    try{
     if(action.mode!=='sort'){
      fresh=true;pendingRank.current='';deep.navigate()
      checks.current?.abort();setChecking(false)
      setBusy(action.mode==='search'?'Searching':'Filtering')
      result=await search(action.text,criteria,signal,home?next[0]:null,key,id)
     }else{
      setBusy('Sorting')
      const selected=await select('sort',action.text,result.map(enrich),signal)
      const current=cache.current.get(parent)||result
      result=selected.map(p=>current.find(x=>x.id===p.id)||p)
     }
    }catch(error){
     if(signal.aborted)return
     if(action.mode==='sort')throw error
     const retained=cache.current.includeRefinements(criteria)
     if(!retained.length)throw error
     result=retained
     failed=true
     setNotice('Search failed. Showing previous matches.')
     continue
    }
    if(signal.aborted)return
    if(action.mode==='sort')cache.current.sort(key,result)
    else result=cache.current.remember(key,criteria,result,area,networkOnly.current?undefined:depth)
   }
   if(signal.aborted)return
   displayedRoot.current=root;displayedKey.current=key
   const runDepth=networkOnly.current?undefined:cache.current.depth(root)
   if(!fresh&&runDepth&&switchView)setDepth(runDepth)
   // Choosing a prepared view is navigation within the same run.
   if(criteria.length&&!failed&&!(switchView&&!fresh&&current?.filters?.length===2)){
    const only=networkOnly.current
    const keys=searchKeys(next,only)
    if(fresh){pendingRank.current=id;setRecentLimit(recentPageSize)}
    activeRun.current=id
    group.current||=crypto.randomUUID()
    const filters=criteria.length===2?criteria.flatMap(text=>{
     const key=filterKey(text,only),people=cache.current.direct(key,area,runDepth)
     return people?[{text,...resultSnapshot(people),activity:logs.current.get(key)||[]}]:[]
    }):undefined
    const entry:PastSearch={id,depth:runDepth,filters,group:group.current,at:current?.id===id?current.at:Date.now(),steps:next,networkOnly:only,view,area,count:inView(result,area).length,
     parentId:current?.id===id?current.parentId:current?.id??null,
     place:area?(destination?.name??(current?.area===area?current.place:undefined)):undefined,
     ...resultSnapshot((cache.current.get(keys.root)||result).map(enrich)),order:keys.full!==keys.root?result.map(p=>p.id):undefined,
     activity:logs.current.get(keys.root)||[]}
    setHistory(prev=>rememberSearch(prev,entry))
   }
   setSourceRun('');setAsking('');setRows(result);setSteps(next);setHome(false);setText('');setMode('search');setEditing(null)
  }catch(e){if(!signal.aborted)setNotice(e instanceof Error?e.message:'Could not update results.')}
  finally{if(!signal.aborted)setBusy('')}
 }
 function focusFilter(id:number|null){
  if(id!==null&&steps.find(s=>s.id===id)?.mode==='sort'){
   const step=steps.find(s=>s.id===id)!
   edit(step);return
  }
  const next=isolate(steps,id)
  if(next.some((s,i)=>s.active!==steps[i].active))void apply(next,false,true)
 }
 function remove(id:number){
  const remaining=without(steps,id)
  const needsQuery=!networkOnly.current&&remaining.some(s=>s.mode!=='sort')&&!remaining.some(s=>s.active&&s.mode!=='sort')
  void apply(needsQuery?isolate(remaining,null):remaining)
 }
 async function searchHere(){
  if(!area||busy||networkOnly.current)return
  if(text.trim())return run(text.trim())
  if(!criteriaOf(steps).length)return run('People')
  await apply(steps,true)
 }
 const showDepth=!networkOnly.current&&mode!=='sort'&&!steps.some(s=>s.id===editing&&s.mode==='sort')
 const rerun=showDepth&&editing===null&&!text.trim()&&criteriaOf(steps).length>0&&depth!==cache.current.depth(displayedRoot.current)
 async function submit(e:FormEvent){
  e.preventDefault()
  if(rerun&&loaded&&!busy)return apply(steps,true)
  await run(text.trim())
 }
 async function run(q:string){
  if(!q||busy||!loaded)return
  if(/^\/network$/i.test(q))return networkAction()
  if(/^\/add$/i.test(q)){
   if(account&&!canAdd){setNotice('Editor access required.');return}
   return networkAction(true)
  }
  if(!account&&!localWeb){
   if(!db){setNotice('Search is unavailable. Check the server configuration.');return}
   pending.current={query:q,view,area,depth};setModal('login');return
  }
  const previous=steps.find(s=>s.id===editing)
  const action:Mode=previous?.mode??(home?'search':q.startsWith('/sort ')?'sort':q.startsWith('/filter ')?'filter':mode==='sort'?'sort':'filter')
  const value=previous?q:q.replace(/^\/(filter|sort) /,'').trim()
  if(!value)return
  const id=previous?.id??++nextId.current
  await apply(change(steps,{mode:action,text:value,id,active:true}),action!=='sort')
 }
 function saved(p:Person,msg:string){
  const all=[p,...network];networkLoad.current=Promise.resolve(all);setNetwork(all)
  if(toSave){
   linked.current.set(toSave.id,p.id)
   setHistory(prev=>prev.map(entry=>{
    const people=entry.people.map(row=>typeof row==='string'?row:linkContact(row,toSave,p))
    return people.some((row,i)=>row!==entry.people[i])?{...entry,people}:entry
   }))
  }
  if(!toSave||(home&&!recent.some(g=>g.people.some(row=>row.id===toSave.id)))){
   if(!list&&panelMode.startsWith('hidden'))changePanel('current')
   reset(all);setPerson(p.id)
  }
  setNotice(msg);close()
 }
 const controls=<div className="tools">
  <button disabled={!rows.length||!!busy} aria-pressed={mode==='sort'} onClick={()=>choose(mode==='sort'?'search':'sort')}><ArrowUpDown/>Sort</button>
  <button disabled={!!busy||(networkOnly.current&&!rows.length)} aria-pressed={mode==='filter'} onClick={()=>choose(mode==='filter'?'search':'filter')}><SlidersHorizontal/>Filter</button>
 </div>
 const lastActive=steps.filter(s=>s.active&&s.mode!=='sort').at(-1)||steps.at(-1)
 const panel=panelLayout(panelMode,list,!home||!!selected,recent.length>0)
 const showResults=panel.results
 const hasSidebar=showResults||panel.recent
 const panelLabel=(panel.open?'Hide ':'Show ')+(list||home&&!selected?'recent searches':'right panel')
 const historyPanel=(panel.recent||panel.stacked)&&<aside className={'recentPanel'+(panel.recent?'':' collapsed')} aria-label="Recent searches">
    <h2>{panel.stacked?<button className="foldRecent" aria-expanded={panel.recent}
     aria-label={panel.recent?'Hide recent searches':'Show recent searches'}
     onClick={()=>changePanel(panel.recent?'current':'all')}>
     Recent searches {panel.recent?<ChevronDown/>:<ChevronUp/>}
    </button>:'Recent searches'}</h2>
    {panel.recent&&<div className="rows recent" key={currentRunId}>
      {recent.map(({entry,label,people})=><section key={entry.id} aria-label={label}>
       <button className="recentQuery" disabled={!!busy} title={'Open search · '+label} onClick={()=>void openPast(entry,view)}>
        <span>{label}</span><small>{people.length}</small><ArrowUpRight/>
        {context.notes.get(entry.id)&&<small className="filterChange">{context.notes.get(entry.id)}</small>}
       </button>
       {people.map(p=><Row onAdd={addContact} key={p.id} p={p} origin={context.origin(p,entry.steps,entry.area)} list={false} hot={active===p.id||subject?.id===p.id} hover={setActive}
        select={()=>showProfile(p,entry.id)} ask={()=>ask(p,entry.id)}/>)}
      </section>)}
      {hasMore&&<button type="button" className="moreHistory" onClick={()=>setRecentLimit(n=>n+recentPageSize)}>
       <Plus aria-hidden="true"/>Show more searches
      </button>}
    </div>}
  </aside>
 const activityTitle=busy==='Searching'?busy:checking&&!busy?'Checking sources':''
 const toggleActivity=()=>setExpanded(value=>!value)
 return <main className={(list?'listView':'mapView')+(!hasSidebar?' home':'')+(subject?' asking':'')+(panel.recent?' withRecent':'')}>
  <header>
    <button className="logo" title="Back to search" aria-label="Lionet home" onClick={goHome}><img alt="" src="/lion.svg"/></button>
   <nav aria-label="View">
    <button aria-pressed={!list} onClick={()=>setView('map')}><MapIcon/>Map</button>
    <button aria-pressed={list} onClick={()=>setView('list')}><List/>List</button>
   </nav>
   <div className="account">
    {(account||localWeb)&&<button disabled={!loaded} title="Search history" aria-label="Search history" onClick={()=>setModal('history')}><History/></button>}
    {account?<button className="network" onClick={()=>void networkAction()} title="Show my network" aria-label="Network"><Users/><span>Network</span></button>:
     db&&<button className="network login" onClick={()=>setModal('login')}><LogIn/>Sign in</button>}
    {canAdd&&<button className="plus" aria-label="Add person" title="Add person" onClick={()=>void networkAction(true)}><Plus/></button>}
    {account&&<button className="logout" title="Sign out" aria-label="Sign out" onClick={()=>setModal('logout')}><LogOut/></button>}
    {panel.available&&<button aria-label={panelLabel} title={panelLabel} aria-expanded={panel.open}
     onClick={()=>changePanel(panel.toggle)}>{panel.open?<PanelRightClose/>:<PanelRightOpen/>}</button>}
   </div>
  </header>
  {home&&list&&!selected&&!busy&&!notice&&<div className="listStart"><List/><span>Search to see people here</span></div>}
  {!list&&<PeopleMap onAdd={addContact} area={destination?.area??area} onArea={moveArea} people={enriched} active={active||person||subject?.id||''} onAsk={ask} onSelect={showProfile} onHover={setActive}/>}
  {hasSidebar&&<div className="panels">
  {showResults&&<section className={'results'+(selected?' detail':'')} aria-label="People">
   {selected?<Profile key={selected.id} p={selected} state={deep.state(selected)} retry={()=>deep.refresh(selected)} ask={()=>ask(selected,sourceRun)} back={()=>setPerson('')} onAdd={addContact}/>:<>
    <div className="bar heading"><h1>People <span>{visible.length}</span></h1>{controls}</div>
    {list&&<div className="labels"><span>Name</span><span>Position</span><span>Location</span></div>}
    <div className="rows" ref={scroll}>
     {!home&&(!visible.length?<div className="empty"><Users/><strong>{busy?busy+'…':area?'No people in view':steps.length?'No matching people':'Your network is empty'}</strong>
     {!busy&&(area?<button onClick={()=>moveArea()}>Clear map area</button>:lastActive?<button onClick={()=>remove(lastActive.id)}>Clear {lastActive.mode}</button>:canAdd&&<button onClick={()=>setModal('add')}>Add a person</button>)}</div>:
     visible.map(p=><Row onAdd={addContact} key={p.id} p={p} origin={context.origin(p,steps,searchedArea)} list={list} hot={active===p.id||subject?.id===p.id} hover={setActive} select={()=>showProfile(p)} ask={()=>ask(p)}/>))}
    </div>
    {!list&&visible.length>0&&<div className="foot">
     <span>{!mapped?'Map pins require a known city':mapped+' on map'+(visible.length>mapped?' · '+(visible.length-mapped)+' unmapped':'')}</span>
    </div>}
   </>}
  </section>}
  {historyPanel}
  </div>}
  <div className="dock">
   {findingPlace?<LocationSearch initial={text} select={showPlace} cancel={()=>setFindingPlace(false)}/>:<>
   {(activityTitle||expanded)&&<SearchActivity title={activityTitle} steps={activity} open={expanded} toggle={toggleActivity}/>}
   {!activityTitle&&(busy||notice)&&<div role="status" className="status float">{busy&&<span className="runner"/>}{busy||notice}
   {notice&&!busy&&<button aria-label="Dismiss" onClick={()=>setNotice('')}><X/></button>}</div>}
   <Chips area={!!area||!!destination} place={destination?.name} clearArea={()=>moveArea()} searchHere={!list&&!networkOnly.current&&area&&area!==searchedArea&&mode!=='sort'?searchHere:undefined} steps={steps} editing={editing} busy={!!busy} isolate={focusFilter} edit={edit} remove={remove}/>
   <form className="prompt float" onSubmit={submit}>
    {mode==='search'&&editing===null?<Search/>:<button type="button" className="tag" aria-label={editing!==null?'Cancel edit':'Cancel '+mode} onClick={()=>choose('search')}>{editing!==null?'Edit':mode==='sort'?'Sort':'Filter'}<X/></button>}
    <input ref={input} readOnly={!!busy} value={text} onChange={e=>setText(e.target.value)} maxLength={750} aria-label={mode==='search'?'Search people':mode==='sort'?'Sort people':'Filter people'} placeholder={mode==='sort'?'e.g. founders first':mode==='filter'?'e.g. only people in California':'Search...'} />
    {!busy&&!checking&&activity.some(s=>s.kind!=='results')&&<button type="button" className="promptIcon" title="Search activity" aria-label="Search activity" aria-expanded={expanded} onClick={toggleActivity}><Pulse/></button>}
    {!busy&&mode==='search'&&editing===null&&<button type="button" className="promptIcon" aria-label="Search locations" title="Search locations" aria-pressed="false"
     onClick={()=>{setExpanded(false);setFindingPlace(true)}}><MapPin/></button>}
    {showDepth&&<label className="searchDepth" title={depth==='Deep'?'Deep search runs two web searches per query and can cost more.':'Search depth'}>
     <span>{depth}</span>
     <input type="range" min="0" max="2" step="1" value={depths.indexOf(depth)} disabled={!!busy}
      aria-label="Search depth" aria-valuetext={depth} onChange={e=>setDepth(depths[e.currentTarget.valueAsNumber])}/>
    </label>}
    {busy?<button key="cancel" type="button" className="send" aria-label="Cancel" onClick={cancel}><X/></button>:<button key="apply" type="submit" className="send" disabled={!loaded||!text.trim()&&!rerun} aria-label={rerun?'Search again at '+depth+' depth':'Apply'}><ArrowUp/></button>}
   </form>
   </>}
  </div>
  {subject&&<Questions onAdd={addContact} key={asking} p={subject} thread={conversations.current.get(asking)!} close={closeQuestions}
   profile={()=>{showProfile(subject,sourceRun);if(window.matchMedia('(max-width: 1040px)').matches)setAsking('')}}/>}
  {modal==='login'&&<Login close={close}/>}
  {modal==='history'&&<HistoryDialog items={history} notes={context.notes} close={close} open={openPast} change={setHistory}/>}
  {modal==='logout'&&<Dialog title="Sign out?" close={close}><button className="solid" onClick={()=>void db?.auth.signOut({scope:'local'})}>Sign out</button></Dialog>}
  {account&&(modal==='add'||modal==='save')&&<AddPerson account={account} network={network} person={toSave}
   checking={!!toSave&&(!!busy||checking)} member={!!toSave&&isMember(enriched.find(p=>p.id===toSave.id)??enrich(toSave))}
   close={close} saved={saved}/>}
 </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
