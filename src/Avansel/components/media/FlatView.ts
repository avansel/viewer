import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three'
import type { FlatOptions, Framing, FramingState } from '../../../../index'
import type Controls from '../../systems/Controls'
import { approach, smoothing } from '../../systems/DragMotion'
import { pano } from '../../config.json'
import { fitFrame, framing } from './options'

type Point = {x:number, y:number}
type Frame = Required<Framing>
const clamp = (n:number, min:number, max:number) => Math.min(max,Math.max(min,n))

// The same source pixel stays under the pointer, unless an edge would enter
// the viewport. A letterboxed axis keeps its authored alignment.
export function alignAxis(size: number, alignment: number, from: number, to: number,
  factor: number, initial: number) {
  const next = size*factor
  if (next <= 1) return initial
  const source = clamp((from-(1-size)*alignment)/size,0,1)
  return clamp((to-source*next)/(1-next),0,1)
}

export function zoomLimit(fit: Frame['fit'], width: number, height: number, viewportW: number, viewportH: number) {
  const scale = fit === 'contain' ? Math.max : Math.min
  return Math.max(2,pano.pixelZoom * scale(width/viewportW,height/viewportH))
}

// Each plane occupies its own rectangle in the original, unprojected image.
// All levels share one clip-space transform so their edges line up during zoom.
export class FlatView {
  private frame: Frame
  private readonly initial: Frame
  private width = 0
  private height = 0
  private limit = 1
  private transform = new Vector4(1,1,0,0)
  private wheelTarget?: {zoom:number, point:Point}
  private panTarget?: {lat:number, lng:number}

  constructor(private controls: Controls, private options: FlatOptions, private layout?: () => void) {
    this.initial = this.frame = framing(options)
  }

  mesh(u=0,v=0,r=1,b=1) {
    const material = new ShaderMaterial({
      uniforms:{frame:{value:this.transform},map:{value:null}},
      depthTest:false, depthWrite:false,
      vertexShader:'uniform vec4 frame; varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy*frame.xy+frame.zw,0.,1.);}',
      fragmentShader:'uniform sampler2D map; varying vec2 vUv; void main(){gl_FragColor=texture2D(map,vUv);}'
    })
    const mesh = new Mesh(new PlaneGeometry(2*(r-u),2*(b-v)).translate(u+r-1,1-v-b,0), material)
    mesh.frustumCulled = false
    return mesh
  }

  snapshot(): FramingState { return {...this.frame,maxZoom:this.limit} }
  get rect() {
    const {x,y,z,w} = this.transform
    return {w:x,h:y,left:(1-x+z)/2,top:(1-y-w)/2}
  }

  resize(width=this.width,height=this.height,frame=this.frame) {
    const previous = this.frame
    const previousLimit = this.limit
    this.width = width
    this.height = height
    const clientWidth = Math.max(1,this.controls.canvas.clientWidth)
    const clientHeight = Math.max(1,this.controls.canvas.clientHeight)
    if (!width || !height) return
    this.limit = this.options.maxZoom ?? Math.max(this.initial.zoom,
      zoomLimit(frame.fit,width,height,clientWidth,clientHeight))
    this.frame = {...frame,zoom:Math.min(this.limit,frame.zoom)}
    const {w,h,x,y} = fitFrame(this.frame,width/height,clientWidth/clientHeight)
    this.transform.set(w,h,x,y)
    this.layout?.()
    if (this.limit !== previousLimit || this.frame.zoom !== previous.zoom ||
        frame.fit !== previous.fit || frame.x !== previous.x || frame.y !== previous.y) this.changed()
  }

  private changed() {
    if (this.controls.flat === this)
      this.controls.canvas.dispatchEvent(new CustomEvent('framingChanged',{detail:this.snapshot()}))
  }

  stop() { this.wheelTarget = this.panTarget = undefined }
  reset() { this.set({...this.initial,zoom:1}) }

  set(frame: Framing) {
    this.stop()
    this.resize(this.width,this.height,framing({...this.frame,...frame}))
  }

  // Use viewport heights for both axes. A fling travels the same screen
  // distance at any image resolution or zoom and uses the panorama decay.
  private bounds() {
    const {clientWidth,clientHeight} = this.controls.canvas
    return {lng:Math.max(0,this.transform.x-1)*clientWidth/Math.max(1,clientHeight),
      lat:Math.max(0,this.transform.y-1)}
  }

  position() {
    const {lng,lat} = this.bounds()
    return {lng:this.frame.x*lng,lat:this.frame.y*lat,fov:1}
  }

  private panTo({lng,lat}: {lng:number,lat:number}) {
    const size = this.bounds()
    const x = size.lng ? clamp(lng/size.lng,0,1) : this.frame.x
    const y = size.lat ? clamp(lat/size.lat,0,1) : this.frame.y
    if (x!==this.frame.x || y!==this.frame.y)
      this.resize(this.width,this.height,{...this.frame,x,y})
  }

  drag(from: Point, to: Point, smooth: boolean, gain: number) {
    const start = this.panTarget ?? this.position()
    const bounds = this.bounds()
    const scale = gain / Math.max(1,this.controls.canvas.getBoundingClientRect().height)
    const end = {
      lng:clamp(start.lng+(from.x-to.x)*scale,0,bounds.lng),
      lat:clamp(start.lat+(from.y-to.y)*scale,0,bounds.lat)
    }
    if (smooth) this.panTarget = end
    else this.panTo(end)
  }

  // Pinch around the moving midpoint in viewport coordinates.
  gesture(from: Point, to: Point, factor: number) {
    const rect = this.controls.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const point = (p:Point) => ({x:(p.x-rect.left)/rect.width,y:(p.y-rect.top)/rect.height})
    this.move(point(from),point(to),this.frame.zoom*factor)
  }

  private move(from: Point, to: Point, requested: number) {
    const zoom = clamp(requested,1,this.limit)
    const factor = zoom/this.frame.zoom
    const x = alignAxis(this.transform.x,this.frame.x,from.x,to.x,factor,this.initial.x)
    const y = alignAxis(this.transform.y,this.frame.y,from.y,to.y,factor,this.initial.y)
    this.resize(this.width,this.height,{...this.frame,x,y,zoom})
  }

  wheel(event: WheelEvent, factor: number) {
    this.panTarget = undefined
    const rect = this.controls.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const point = {x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}
    const zoom = clamp((this.wheelTarget?.zoom ?? this.frame.zoom)*factor,1,this.limit)
    if (this.controls.tween) this.wheelTarget = {point,zoom}
    else this.move(point,point,zoom)
  }

  tick(delta: number) {
    if (this.controls.motion.moving && !this.controls.isInteracting) {
      const next = this.controls.motion.advance(performance.now(),this.position(),this.bounds())
      if (next) this.panTo(next)
      return
    }
    const alpha = smoothing(delta)
    if (this.panTarget) {
      const current = this.position()
      const bounds = this.bounds()
      this.panTarget.lng = Math.min(bounds.lng,this.panTarget.lng)
      this.panTarget.lat = Math.min(bounds.lat,this.panTarget.lat)
      const lng = approach(current.lng,this.panTarget.lng,alpha,1)
      const lat = approach(current.lat,this.panTarget.lat,alpha,1)
      if (lng===this.panTarget.lng && lat===this.panTarget.lat) this.panTarget = undefined
      this.panTo({lng,lat})
      return
    }
    if (!this.wheelTarget) return
    const {point,zoom} = this.wheelTarget
    const goal = Math.min(this.limit,zoom)
    const span = 1/this.frame.zoom
    const next = approach(span,1/goal,alpha,span)
    if (next===1/goal) this.stop()
    this.move(point,point,this.wheelTarget ? 1/next : goal)
  }
}
