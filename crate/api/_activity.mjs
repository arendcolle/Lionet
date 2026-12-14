// Allow only observable web actions across the browser boundary.
export async function readSearch(response,emit){
 const seen=new Set()
 let text='',writing=false
 function step(id,kind,value){
  if(typeof value!=='string'||!value.trim())return
  const label=value.trim().replace(/\s+/g,' ').slice(0,500)
  const key=JSON.stringify([id,kind,label])
  if(seen.has(key))return
  seen.add(key)
  emit({kind,label})
 }
 function action(item){
  if(item?.type!=='web_search_call'||!item.action)return
  const a=item.action
  if(a.type==='search'){
   const queries=Array.isArray(a.queries)&&a.queries.length?a.queries:[a.query]
   for(const q of queries)step(item.id,'query',q)
  }else if(a.type==='open_page'||a.type==='find_in_page'){
   let url
   try{url=new URL(a.url)}catch{return}
   if(!['http:','https:'].includes(url.protocol))return
   const domain=url.hostname.replace(/^www\./,'')
   step(item.id,'page',a.type==='find_in_page'&&typeof a.pattern==='string'?domain+' · '+a.pattern:domain)
  }
 }
 function complete(result){
  if(result?.error||result?.status&&result.status!=='completed')throw Error('Incomplete search')
  const output=result?.output||[]
  output.forEach(action)
  return output.filter(x=>x.type==='message').flatMap(x=>x.content||[])
   .filter(x=>x.type==='output_text').map(x=>x.text).join('')||result?.output_text||text
 }
 if(response.headers.get('content-type')?.includes('application/json'))return complete(await response.json())
 let buffer=''
 for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
  buffer+=chunk
  const events=buffer.split(/\r?\n\r?\n/)
  buffer=events.pop()
  for(const event of events){
   const data=event.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5).trimStart()).join('\n')
   if(!data||data==='[DONE]')continue
   const e=JSON.parse(data)
   if(e.error||['error','response.failed','response.incomplete'].includes(e.type))throw Error('Search failed')
   if(e.type==='response.output_item.added'||e.type==='response.output_item.done')action(e.item)
   if(e.type==='response.output_text.delta'){
    if(!writing){emit({kind:'results',label:'Preparing results'});writing=true}
    text+=e.delta
   }
   if(e.type==='response.completed')return complete(e.response)
  }
 }
 throw Error('Search interrupted')
}
