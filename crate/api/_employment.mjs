import {identifies} from './_profile.mjs'

export function employmentInstructions(){
 return `Verify current employment independently as of ${new Date().toISOString().slice(0,10)}. Search the full name first without the proposed job title or employer. Check newer employers, promotions, and departures before checking a specific title. Treat supplied positions, dated announcements, event bios, and aggregator entries as leads. Compare effective dates, not crawl dates. A joining announcement proves a role at that time only. Put earlier positions in work history with their original employer. If the query requires a current employer, mark an outdated match conflicting.
Include "employment":[{"employer":"verbatim organization name","title":"exact current job title or empty string","kind":"employer|profile|directory","current":true,"asOf":"YYYY-MM-DD or empty","url":"...","quote":"exact excerpt with full name, employer, and title if known"}] for each person. Use employer for a live employer staff page, profile for the person's own active professional profile, and directory for independent listings. Include competing current evidence. Use asOf only for an explicit effective date, never the retrieval date. Exclude prior positions and future appointments. Keep titles tied to their specific employer. Return an empty array for missing evidence. Do not infer a title from a company, occupation, seniority, or older role.`
}
const text=(x,max)=>typeof x==='string'?x.trim().slice(0,max):''
const key=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const contains=(excerpt,value)=>!!key(value)&&(' '+key(excerpt)+' ').includes(' '+key(value)+' ')
const historical=/\b(?:former(?:ly)?|previous(?:ly)?|ex[- ]employee|served as|used to|was|left|until|joins?|joined|joining|will (?:be|join)|appointed|stepped down|departed|no longer)\b|\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:[a-z]+\.?\s+)?(?:19|20)\d{2}\b/i
const directories=/(?:^|\.)(?:insideorg\.com|theorg\.com|rocketreach\.co|zoominfo\.com|signalhire\.com|contactout\.com|apollo\.io)$/

// A title and employer must come from the same current source. Independent
// directories can corroborate the employer but cannot supply the title.
export function checkEmployment(raw,name,checkedAt=Date.now()){
 const unknown={checkedAt,status:'unknown',employer:'',title:'',sources:[]}
 const rows=[]
 for(const x of Array.isArray(raw)?raw:[]){
  if(x?.current!==true||!['profile','employer','directory'].includes(x.kind))continue
  const quote=text(x.quote,800),employer=text(x.employer,180),title=text(x.title,180)
  if(!identifies(quote,name)||!contains(quote,employer)||historical.test(quote))continue
  let url
  try{url=new URL(text(x.url,1000))}catch{continue}
  if(url.protocol!=='https:'||!url.hostname.includes('.')||url.username||url.password||url.hostname.endsWith('.local'))continue
  const host=url.hostname.replace(/^www\./,'')
  const linkedin=/(^|\.)linkedin\.com$/.test(host)
  if(linkedin&&/^\/(?:posts|feed|pulse)\//.test(url.pathname))continue
  const directory=directories.test(host)||linkedin&&!url.pathname.startsWith('/in/')||x.kind==='directory'
  const kind=directory?'directory':linkedin?'profile':x.kind
  const date=text(x.asOf,10)
  if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||Date.parse(date)>checkedAt))continue
  const domain=linkedin?'linkedin.com':host.split('.').slice(-2).join('.')
  rows.push({employer,title:!directory&&contains(quote,title)?title:'',quote,url:url.href,kind,date,domain})
 }
 if(!rows.length)return unknown
 const primary=rows.filter(r=>r.kind!=='directory')
 const candidates=primary.length?primary:rows
 const newest=candidates.map(r=>r.date).sort().at(-1)
 const current=candidates.filter(r=>!r.date||r.date===newest)
 const employer=current[0].employer
 if(current.some(r=>key(r.employer)!==key(employer)))return {...unknown,status:'conflicting'}
 if(!primary.length&&new Set(rows.filter(r=>key(r.employer)===key(employer)).map(r=>r.domain)).size<2)return unknown
 const supporting=rows.filter(r=>key(r.employer)===key(employer))
 const alternatives=rows.filter(r=>key(r.employer)!==key(employer)&&(!newest||!r.date||r.date>=newest))
 if(new Set(alternatives.map(r=>r.domain)).size>=2)return {...unknown,status:'conflicting'}
 const titles=current.filter(r=>r.title)
 const title=new Set(titles.map(r=>key(r.title))).size===1?titles[0].title:''
 const sources=supporting.filter(r=>!title||current.includes(r)&&key(r.title)===key(title))
  .map(({url,quote,kind,date})=>({url,quote,kind,asOf:date}))
 return {checkedAt,status:'current',employer,title,sources}
}
