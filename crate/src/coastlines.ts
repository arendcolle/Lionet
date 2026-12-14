import type {MultiPolygon,Position} from 'geojson'

// Natural Earth joins islands across ±180°. Leaflet draws straight segments, so
// continue each ring on the same side of the map and repeat it at the other edge.
export function coastlines(land:MultiPolygon):MultiPolygon{
 const coordinates=land.coordinates.flatMap(polygon=>{
  const ring=polygon[0]
  if(!ring.some(([x],i)=>i>0&&Math.abs(x-ring[i-1][0])>180))return [polygon]
  const path:Position[]=[]
  let shift=0
  for(const [x,y] of ring){
   const last=path.at(-1)?.[0]??x
   if(x+shift-last>180)shift-=360
   else if(x+shift-last < -180)shift+=360
   path.push([x+shift,y])
  }
  // Antarctica surrounds the pole. Close its outline along the map's bottom edge.
  if(shift){
   path.push([path.at(-1)![0],-90],[path[0][0],-90],path[0])
   return [[path]]
  }
  const offset=path.some(([x])=>x>180)?-360:360
  return [[path],[path.map(([x,y])=>[x+offset,y])]]
 })
 return {type:'MultiPolygon',coordinates}
}
