export type Activity={kind:'query'|'page'|'network'|'results'|'check',label:string}
export type Report=(step:Activity)=>void

export async function readActivity<T>(response:Response,report:Report):Promise<T>{
 if(!response.body)throw Error('Search unavailable.')
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let buffer=''
 try{
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   buffer+=value
   const lines=buffer.split('\n')
   buffer=lines.pop()!
   for(const line of lines){
    if(!line.trim())continue
    const event=JSON.parse(line)
    if(event.error)throw Error(event.error)
    if(event.result)return event.result
    if(event.step)report(event.step)
   }
  }
  throw Error('Search interrupted. Try again.')
 }finally{reader.releaseLock()}
}
