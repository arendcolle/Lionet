// Only accept complete top-level records from a length-limited discovery.
// Never try to repair a cut-off quote, source, or verification verdict.
function completePeople(text){
 const prefix=/^\s*\{\s*"people"\s*:\s*\[/.exec(text)
 if(!prefix)throw Error('Incomplete search')
 let depth=0,quoted=false,end=0
 for(let i=prefix[0].length;i<text.length;i++){
  const c=text[i]
  if(quoted&&c==='\\'){i++;continue}
  if(c==='"')quoted=!quoted
  if(quoted)continue
  if(c==='{'||c==='[')depth++
  if(c===']'&&depth===0)break
  if(c==='}'||c===']'){
   depth--
   if(depth===0&&c==='}')end=i+1
  }
 }
 if(!end)throw Error('Incomplete search')
 return text.slice(0,end)+']}'
}

// Allow only observable web actions across the browser boundary.
export async function readSearch(response,emit,allowPartial=false){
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
  const limited=allowPartial&&result?.status==='incomplete'&&result.incomplete_details?.reason==='max_output_tokens'
  if(result?.error||!limited&&result?.status&&result.status!=='completed')throw Error('Incomplete search')
  const output=result?.output||[]
  output.forEach(action)
  const answer=output.filter(x=>x.type==='message').flatMap(x=>x.content||[])
   .filter(x=>x.type==='output_text').map(x=>x.text).join('')||result?.output_text||text
  if(!limited)return answer
  const partial=completePeople(answer)
  emit({kind:'check',label:'Search stopped early. Showing complete profiles only.'})
  return partial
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
   if(e.error||['error','response.failed'].includes(e.type))throw Error('Search failed')
   if(e.type==='response.incomplete')return complete({...e.response,status:'incomplete'})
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
