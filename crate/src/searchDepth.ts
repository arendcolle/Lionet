import type {Person} from './people'
import {combine} from './searchCache.ts'

export const depths=['Quick','Standard','Deep'] as const
export type Depth=typeof depths[number]
export type SearchPass='quick'|'standard'|'extended'

// Keep the standard search intact. A second independent search can reach
// different sources without feeding the first model's answers to the second.
export async function discoverAtDepth(
 depth:Depth,signal:AbortSignal,search:(pass:SearchPass)=>Promise<Person[]>,
 warn:(message:string)=>void,preview?:(people:Person[])=>void
){
 signal.throwIfAborted()
 if(depth!=='Deep')return search(depth==='Quick'?'quick':'standard')
 let shown=false
 const passes=await Promise.allSettled((['standard','extended'] as const).map(async pass=>{
  const rows=await search(pass)
  if(!shown&&rows.length&&!signal.aborted){
   shown=true
   preview?.(rows)
  }
  return rows
 }))
 signal.throwIfAborted()
 const [first,extra]=passes
 if(first.status==='rejected'&&extra.status==='rejected')throw first.reason
 if(first.status==='rejected'||extra.status==='rejected')warn('One of the two searches failed. Showing partial results.')
 return combine(first.status==='fulfilled'?first.value:[],extra.status==='fulfilled'?extra.value:[])
}
