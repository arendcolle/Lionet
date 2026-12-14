import type L from 'leaflet'

// Leaflet 1.9 uses these hooks for pinch gestures. Updating the existing layers
// until zoomend keeps the entire world atlas from being rebuilt on each frame.
type PinchMap = L.Map & {
 _stop():void
 _moveStart(zoom:boolean):void
 _move(center:L.LatLng,zoom:number,options:{pinch:boolean}):void
 _moveEnd(zoom:boolean):void
 _limitCenter(center:L.LatLng,zoom:number,bounds:L.LatLngBoundsExpression|undefined):L.LatLng
}

export function wheelStep(event:Pick<WheelEvent,'deltaY'|'deltaMode'|'ctrlKey'>){
 const pixels=event.deltaY*(event.deltaMode===1?20:event.deltaMode===2?120:1)
 // Browsers send precision trackpad pinches as logarithmic Ctrl+wheel deltas.
 const delta=event.ctrlKey?-pixels/(100*Math.LN2):-pixels/200
 return Math.max(-.65,Math.min(.65,delta))
}

export function mapZoom(map:L.Map){
 const m=map as PinchMap,el=m.getContainer()
 let frame=0,target=m.getZoom(),previous=0
 let focus:L.Point,anchor:L.LatLng
 function finish(){
  if(!frame)return
  cancelAnimationFrame(frame)
  frame=0
  m._moveEnd(true)
 }
 function tick(time:number){
  const gap=target-m.getZoom()
  const next=Math.abs(gap)<.002?target:target-gap*Math.exp(-Math.max(1,time-previous)/35)
  previous=time
  const offset=focus.subtract(m.getSize().divideBy(2))
  const center=m.unproject(m.project(anchor,next).subtract(offset),next)
  m._move(m._limitCenter(center,next,m.options.maxBounds),next,{pinch:next!==target})
  if(next===target)finish()
  else frame=requestAnimationFrame(tick)
 }
 function zoom(delta:number,point=m.getSize().divideBy(2)){
  if(!delta)return
  const from=frame?target:m.getZoom()
  target=Math.min(m.getMaxZoom(),Math.max(m.getMinZoom(),from+delta))
  if(target===from)return
  if(!frame||!point.equals(focus)){
   focus=point
   anchor=m.containerPointToLatLng(point)
  }
  if(!frame){
   m._stop()
   m._moveStart(true)
   previous=performance.now()-12
   frame=requestAnimationFrame(tick)
  }
 }
 function wheel(e:WheelEvent){
  if(e.defaultPrevented||!e.deltaY)return
  e.preventDefault()
  zoom(wheelStep(e),m.mouseEventToContainerPoint(e))
 }
 function doubleClick(e:L.LeafletMouseEvent){
  zoom(e.originalEvent.shiftKey?-1:1,e.containerPoint)
 }
 // Safari on macOS reports trackpad magnification as gesture events.
 let scale=1
 function gesture(event:Event){
  const e=event as MouseEvent & {scale:number}
  if(navigator.maxTouchPoints>0)return // Native Leaflet pinch on touchscreens.
  e.preventDefault()
  if(e.type==='gesturestart')scale=1
  if(e.scale>0){
   zoom(Math.log2(e.scale/scale),m.mouseEventToContainerPoint(e))
   scale=e.scale
  }
 }
 el.addEventListener('wheel',wheel,{passive:false})
 el.addEventListener('gesturestart',gesture,{passive:false})
 el.addEventListener('gesturechange',gesture,{passive:false})
 m.on('movestart',finish).on('dblclick',doubleClick)
 return {zoom,finish,dispose(){
  cancelAnimationFrame(frame)
  el.removeEventListener('wheel',wheel)
  el.removeEventListener('gesturestart',gesture)
  el.removeEventListener('gesturechange',gesture)
  m.off('movestart',finish).off('dblclick',doubleClick)
 }}
}
