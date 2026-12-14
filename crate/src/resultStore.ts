import {readHistory,type PastSearch} from './history'

// Each run has its own key. Finishing a source check updates only that run.
export async function openResultStore(key:string){
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open(key,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('runs',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
 })
 db.onversionchange=()=>db.close()
 function commit(before:PastSearch[],after:PastSearch[]){
  const old=new Map(before.map(s=>[s.id,s]))
  const ids=new Set(after.map(s=>s.id))
  const changed=after.filter(s=>s!==old.get(s.id))
  const deleted=before.filter(s=>!ids.has(s.id))
  return new Promise<void>((resolve,reject)=>{
   if(!changed.length&&!deleted.length)return resolve()
   const tx=db.transaction('runs','readwrite')
   const runs=tx.objectStore('runs')
   tx.oncomplete=()=>resolve()
   tx.onabort=()=>reject(tx.error)
   changed.forEach(s=>runs.put(s))
   deleted.forEach(s=>runs.delete(s.id))
  })
 }
 try{
  const saved=await new Promise<PastSearch[]>((resolve,reject)=>{
   const req=db.transaction('runs').objectStore('runs').getAll()
   req.onsuccess=()=>resolve(req.result)
   req.onerror=()=>reject(req.error)
  })
  const legacy=readHistory(key)
  if(legacy.length){
   const ids=new Set(saved.map(s=>s.id))
   const imported=legacy.filter(s=>!ids.has(s.id))
   await commit([],imported)
   saved.push(...imported)
   localStorage.removeItem(key)
  }
  return {saved:saved.sort((a,b)=>b.at-a.at),commit,close:()=>db.close()}
 }catch(error){db.close();throw error}
}
