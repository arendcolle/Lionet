const week=7*24*60*60*1000
export function freshProfile(profile,now=Date.now()){
 const time=profile?.checkedAt
 return Number.isFinite(time)&&time>0&&time<=now&&now-time<week
}

const norm=s=>String(s??'').normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ')

// A web result gets a new ID on every search. A name alone cannot identify it.
export function profileKey(p){
 const networkId=p.network?p.id:p.networkId
 if(networkId)return 'network:'+networkId
 const links=(p.evidence??[]).filter(e=>e.url&&e.field==='name').map(e=>e.url.trim()).sort()
 const reference=links[0]||p.evidence?.find(e=>e.url)?.url
 if(reference)return JSON.stringify(['web',norm(p.name),reference])
 return p.id?'result:'+p.id:null
}
