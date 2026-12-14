import type {Mode} from './people'

export type Step={id:number,mode:Mode,text:string,active:boolean}

export function isolate(steps:Step[],id:number|null){
 return steps.map(s=>({...s,active:id===null||s.id===id}))
}

export function without(steps:Step[],id:number){
 const kept=steps.filter(s=>s.id!==id)
 return kept.some(s=>s.active)?kept:isolate(kept,null)
}

export function change(steps:Step[],step:Step){
 if(steps.some(s=>s.id===step.id))return steps.map(s=>s.id===step.id?step:s)
 return [...steps,step]
}

export function criteriaOf(steps:Step[]){
 return steps.filter(s=>s.active&&s.mode!=='sort').map(s=>s.text)
}

// Search all criteria together so a later filter can surface new candidates.
export function plan(steps:Step[],networkOnly:boolean):Pick<Step,'mode'|'text'>[]{
 const criteria=criteriaOf(steps)
 const order=steps.filter(s=>s.active&&s.mode==='sort')
 if(!criteria.length)return networkOnly?order:[]
 const text=criteria.length===1?criteria[0]:
  'People matching all of these criteria together. Apply every condition, including dates and exclusions.\n'+
  criteria.map(s=>'- '+s).join('\n')
 return [{mode:networkOnly?'filter':'search',text},...order]
}
