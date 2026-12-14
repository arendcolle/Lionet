import type {Person} from './people'
import {samePerson} from './searchCache.ts'
import {normalizeQuery} from './discovery.ts'

export const isMember=(p:Person)=>!!(p.network||p.inNetwork||p.networkId)

// Resolve saved web results against the current account without copying private
// contact details into browser history. A name alone is insufficient.
export function membershipIndex(network:Person[]){
 const names=new Map<string,Person[]>()
 for(const contact of network){
  const key=normalizeQuery(contact.name)
  const matches=names.get(key)||[]
  matches.push(contact)
  names.set(key,matches)
 }
 return (p:Person)=>{
  if(isMember(p))return p
  const matches=names.get(normalizeQuery(p.name))?.filter(n=>samePerson(n,p))
  return matches?.length===1?{...p,inNetwork:true,networkId:matches[0].id}:p
 }
}

export function linkContact(p:Person,original:Person,contact:Person){
 if(isMember(p)||!samePerson(p,original))return p
 return {...p,inNetwork:true,networkId:contact.id}
}
