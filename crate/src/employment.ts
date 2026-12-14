import type {Person} from './people'

export type Employment={
 checkedAt:number,status:'current'|'unknown'|'conflicting',employer:string,title:string,
 sources:{url:string,quote:string,kind:'employer'|'profile'|'directory',asOf?:string}[]
}

export function latest<T extends {checkedAt:number}>(a?:T,b?:T){
 return !a||b&&b.checkedAt>a.checkedAt?b:a
}

export function employmentOf(p:Person){
 return latest(p.profile?.employment,p.employment)
}

// The discovery role is also an identity hint for matching. Leave it intact
// while presenting the checked employer and title together, or neither.
export function position(p:Person){
 const job=employmentOf(p)
 if(!job)return p.role
 return job.status==='current'?[job.title,job.employer].filter(Boolean).join(' · '):''
}
