import type {City} from './area'
import type {Person} from './people'

type Point=[number,number]
export type CityRow={city:string,state:string,latitude:number,longitude:number,former?:Point[]}
export const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
export const stateNames='Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming'.split('|')
export const codes='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ')
const states=new Map(stateNames.map((name,i)=>[norm(name),codes[i]]))

export function cityLookup(rows:CityRow[],international:City[]=[]){
 const cities:City[]=[...international]
 const places=new Map<string,Point>(),former=new Map<string,Point[]>()
 for(const row of rows){
  if(!Number.isFinite(row.latitude)||!Number.isFinite(row.longitude))continue
  const name=row.city+', '+row.state,key=norm(name)
  if(places.has(key))continue
  places.set(key,[row.latitude,row.longitude])
  if(row.former)former.set(key,row.former)
  cities.push([name,row.latitude,row.longitude])
 }
 const overseas=new Map(international.map(([name,x,y])=>[norm(name),[x,y] as Point]))
 function locate(p:Person):Person{
  if(!p.location)return p
  const loc=p.location.replace(/,\s*(?:U\.?S\.?A?\.?|United States(?: of America)?)$/i,'')
  const [city,region]=loc.split(',').map(norm)
  const state=states.get(region)
  const key=state?norm(city+' '+state):norm(loc)
  const point=places.get(key)??overseas.get(city)
  if(!point)return p
  // Preserve manually placed pins. Only replace coordinates from the old city table.
  const old=p.point
  if(old&&!former.get(key)?.some(([x,y])=>Math.abs(old[0]-x)<1e-6&&Math.abs(old[1]-y)<1e-6))return p
  return {...p,point}
 }
 return {locate,cities,hasCity:(location:string)=>places.has(norm(location))}
}
