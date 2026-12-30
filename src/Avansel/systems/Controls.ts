import { fit } from '../components/coverage'
import type { Coverage } from '../Types'
import { DragMotion, approach, smoothing, trackPoint, type DragSettings } from './DragMotion'
import { MouseHover } from './MouseHover'
import { Gyroscope } from './Gyroscope'
import { AutoRotate } from './AutoRotate'
import { MathUtils } from 'three'
import Camera from '../components/Camera'
import { normLng, normLat } from '../components/utils'
import { controls } from '../config.json'
import type { MouseHoverOptions, MouseMode, ViewAnimationOptions, TweenHandle } from '../../../index'
import type { Tweens } from './Tweens'
import type { CameraPosition } from '../Types'
import type { FlatView } from '../components/media/FlatView'

type Point = { x: number, y: number }
const releaseConfirmationMs = 50

export default class Controls {
  readonly motion = new DragMotion()
  private readonly hover = new MouseHover()
  readonly auto = new AutoRotate()
  readonly gyro: Gyroscope
  transitioning = false
  guide?: { readonly mode: string, interrupt(reason: 'pointer'|'wheel'):void }
  locked = false
  flat?: FlatView
  private viewJob?: TweenHandle

  setMouseHover(options: boolean | MouseHoverOptions) {
    this.hover.set(options)
    if (!this.hover.enabled) this.clearHover()
  }

  private coverage?: Coverage
  private aspect = 0
  private turn = 1

  setCoverage(c?: Coverage) {
    const aspect = this.camera.get().aspect
    if (this.coverage === c && aspect === this.aspect) return
    this.coverage = c
    this.aspect = aspect
    this.turn = 1
    if (c) {
      this.target = this.current()
      this.apply(1)
      this.orient()
    }
  }

  private orient() {
    const lat = normLat(this.lat + this.hover.lat), lng = this.lng + this.hover.lng
    const direction = this.coverage ? fit(this.coverage,this.aspect,{lat,lng,fov:this.fov}) : {lat,lng}
    this.camera.lookAt(direction.lat,direction.lng)
  }

  private clearHover() {
    if (this.hover.reset()) {
      this.orient()
      this.canvas.dispatchEvent(new Event('viewChanged'))
    }
  }

  setMouseMode(mode: MouseMode) {
    if (mode !== 'classic' && mode !== 'inertia') throw new TypeError('Expected "classic" or "inertia"')
    const direct = mode === 'inertia'
    if (direct !== this.motion.config.direct) this.setDrag({...this.motion.config, direct})
  }

  setDrag(settings: DragSettings) {
    if (settings.direct!==this.motion.config.direct) this.flat?.stop()
    if ([...this.pointers.values()].some(p => p.pointerType === 'mouse')) this.reset()
    else if (settings.direct !== this.motion.config.direct) {
      this.motion.stop()
      // Drop residual classic panning without interrupting zoom, touch or explicit tweens.
      this.target.lng = this.lng
      this.target.lat = this.lat
    } else if (settings.decayMs <= 0) this.motion.stop()
    this.motion.config = {...settings}
  }

  tween = true
  fovMax = controls.fovMax
  fovMin = controls.fovMin
  lng = 90
  lat = 0
  fov = 70
  private target = this.current()
  private pointers = new Map<number, Point & { pointerType: string }>()
  private captureLossTimer?: ReturnType<typeof setTimeout>
  private anchor: Point
  private start: CameraPosition
  private distance = 0
  private moved = false
  private listeners = new AbortController()

  constructor(public camera: Camera, public canvas: HTMLCanvasElement, private tweens: Tweens) {
    this.gyro = new Gyroscope(canvas, () => {
      this.clearHover()
      this.auto.interrupt()
      this.motion.stop()
      this.target = this.current()
      this.tweens.cancel(this)
    }, this.auto.interrupt)
    const options = { signal: this.listeners.signal }
    canvas.style.touchAction = 'none'
    canvas.style.userSelect = 'none'
    canvas.addEventListener('pointerdown', this.down, options)
    canvas.addEventListener('pointermove', this.move, options)
    // Moving onto an overlay button must not make it retreat from the pointer.
    const surface = canvas.parentElement ?? canvas
    surface.addEventListener('pointerleave', this.hover.leave, options)
    canvas.addEventListener('pointerup', this.up, options)
    canvas.addEventListener('pointercancel', this.cancel, options)
    canvas.addEventListener('contextmenu', this.contextMenu, options)
    canvas.addEventListener('lostpointercapture', this.lostCapture, options)
    canvas.addEventListener('wheel', this.wheel, { ...options, passive: false })
    canvas.addEventListener('hotspotClick', this.auto.interrupt, options)
    canvas.addEventListener('polygonClick', this.auto.interrupt, options)
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (preference) {
      const sync = () => {
        this.auto.reducedMotion(preference.matches)
        this.hover.reduced = preference.matches
        if (preference.matches) this.clearHover()
      }
      sync()
      preference.addEventListener?.('change', sync, options)
    }
    window.addEventListener('blur', this.reset, options)
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset() }, options)
    camera.lookAt(this.lat, this.lng)
  }

  get isInteracting() { return this.pointers.size > 0 }
  private useMouseMotion(pointerType: string) {
    return pointerType === 'mouse' && this.tween && this.motion.config.direct
  }
  private current() { return { lat: this.lat, lng: this.lng, fov: this.fov } }
  position(): CameraPosition { return { lat: this.lat, lng: normLng(this.lng), fov: this.fov } }

  setTween(enabled: boolean) {
    this.flat?.stop()
    this.motion.stop()
    this.tween = enabled
    this.target = this.current()
  }

  setView(view: Partial<CameraPosition>, smooth = false) {
    const {lat = this.lat, lng = this.lng, fov = this.fov} = view
    if (![lat,lng,fov].every(Number.isFinite)) throw new RangeError('View fields must be finite')
    this.clearHover()
    this.gyro.recenter()
    this.auto.interrupt()
    this.motion.stop()
    this.tweens.cancel(this)
    this.target = {
      lat: normLat(lat),
      lng: this.lng + normLng(lng - this.lng + 180) - 180,
      fov: MathUtils.clamp(fov, this.fovMin, this.fovMax)
    }
    if (!smooth || !this.tween) this.apply(1)
    if (this.isInteracting) this.rebase()
  }

  animateView(view: Partial<CameraPosition>, options: ViewAnimationOptions, render: () => void): TweenHandle {
    const from = this.position()
    const {lat = from.lat, lng = from.lng, fov = from.fov} = view
    const {longitude = 'shortest', duration, delay, easing, onComplete, onCancel} = options
    if (![lat, lng, fov].every(Number.isFinite)) throw new RangeError('View fields must be finite')
    if (longitude !== 'shortest' && longitude !== 'direct') throw new TypeError('Unknown longitude mode')
    if (this.gyro.active) throw new Error('Disable the gyroscope before animating the camera')
    if (this.isInteracting) throw new Error('Cannot animate the camera during a gesture')
    const to = {
      lat: normLat(lat),
      lng: longitude === 'direct' ? lng : from.lng + normLng(lng - from.lng + 180) - 180,
      fov: MathUtils.clamp(fov, this.fovMin, this.fovMax)
    }
    this.clearHover()
    const handle = this.tweens.start(this, 'view', {
      from, to, duration, delay, easing, onComplete, onCancel,
      update: frame => {
        // Zero-duration jobs may complete before start() returns.
        if (!duration && !delay) {
          this.auto.interrupt()
          this.motion.stop()
        }
        // Keep the manual target synchronized, including after a resize or interruption.
        this.target = {
          lat: normLat(frame.lat),
          // Use the requested endpoint to avoid rounding drift from shortest-arc arithmetic.
          lng: normLng(frame.lng === to.lng ? lng : frame.lng),
          fov: MathUtils.clamp(frame.fov, this.fovMin, this.fovMax)
        }
        this.apply(1)
        if (!duration && !delay) render()
      }
    })
    // Discard any remaining exponential motion, even during the initial delay.
    if (handle.state === 'running') {
      this.auto.interrupt()
      this.viewJob = handle
      this.motion.stop()
      this.target = this.current()
    }
    return handle
  }

  private rebase() {
    const [a, b] = this.pointers.values()
    this.start = this.current()
    this.anchor = a
    this.distance = b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0
  }

  private down = (e: PointerEvent) => {
    if (this.locked || this.guide?.mode==='scripted' || (this.flat && this.transitioning)) return
    if (this.captureLossTimer !== undefined) this.reset()
    if (e.button !== 0 || this.pointers.size >= 2) return
    e.preventDefault()
    this.guide?.interrupt('pointer')
    this.flat?.stop()
    this.auto.interrupt()
    this.motion.stop()
    if (e.pointerType !== 'mouse') this.clearHover()
    else this.hover.leave()
    this.canvas.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType })
    this.gyro.recenter()
    this.target = this.current()
    this.tweens.cancel(this)
    this.moved = this.pointers.size > 1
    this.rebase()
    if (!this.moved && this.useMouseMotion(e.pointerType))
      this.motion.sample(performance.now(),this.flat?.position() ?? this.start)
  }

  private dragTo(view:Pick<CameraPosition,'lat'|'lng'>, time=performance.now()) {
    this.target = {...this.current(), ...view}
    this.apply(1)
    this.motion.sample(time,this.current())
  }

  private releaseDrag(pointerType: string, time=performance.now()) {
    const pause = this.motion.release(time,this.flat ? 1 : this.fov)
    this.canvas.dispatchEvent(new CustomEvent('dragRelease', {
      detail: {pointerType,pause,speed:this.motion.speed}
    }))
  }

  private move = (e: PointerEvent) => {
    if (this.locked) return
    if (!this.pointers.has(e.pointerId)) {
      if (!this.guide && !this.flat && this.hover.enabled && e.pointerType === 'mouse' && !e.buttons && !this.isInteracting &&
          !this.transitioning && !this.gyro.active && !this.motion.moving &&
          this.viewJob?.state !== 'running' && this.viewJob?.state !== 'paused') {
        this.hover.point(e.clientX, e.clientY, this.canvas.getBoundingClientRect())
      }
      return
    }
    // A mouse can report the released buttons before pointerup reaches us.
    if (e.pointerType === 'mouse' && e.buttons === 0) return this.finish(e, false)
    if (this.captureLossTimer !== undefined) return this.cancel(e)
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.cancel(e)
    this.moveTo(e,performance.now())
  }

  private moveTo(e: PointerEvent, time: number) {
    if (this.flat) {
      const previous = this.pointers.get(e.pointerId)
      const next = {x:e.clientX,y:e.clientY,pointerType:e.pointerType}
      if (!this.moved && Math.hypot(next.x-previous.x,next.y-previous.y)<3) return
      this.moved = true
      this.pointers.set(e.pointerId,next)
      const [a,b] = this.pointers.values()
      if (!b) {
        const inertia = this.useMouseMotion(e.pointerType)
        const flat = this.flat
        flat.drag(previous,next,e.pointerType==='mouse' && this.tween && !inertia,inertia ? this.motion.config.gain : 1)
        if (inertia && this.flat===flat) this.motion.sample(time,flat.position())
        return
      }
      const fixed = a === next ? b : a
      const center = (p:Point) => ({x:(p.x+fixed.x)/2,y:(p.y+fixed.y)/2})
      const span = (p:Point) => Math.max(1,Math.hypot(p.x-fixed.x,p.y-fixed.y))
      this.flat.gesture(center(previous),center(next),span(next)/span(previous))
      return
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType })
    const [a, b] = this.pointers.values()
    if (b) {
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
      this.target.fov = MathUtils.clamp(this.start.fov * this.distance / distance, this.fovMin, this.fovMax)
    } else {
      const dx = this.anchor.x - a.x, dy = a.y - this.anchor.y
      if (!this.moved && Math.hypot(dx, dy) < 3) return
      this.moved = true
      if (this.useMouseMotion(e.pointerType)) {
        const view = trackPoint(this.start, this.anchor, a, this.canvas.getBoundingClientRect(),this.motion.config.gain)
        this.dragTo(view,time)
        return
      }
      const scale = this.start.fov * controls.moveFactor / Math.max(1, this.canvas.clientWidth)
      this.target.lng = this.start.lng + dx * scale
      this.target.lat = normLat(this.start.lat + dy * scale)
    }
    if (!this.tween || e.pointerType !== 'mouse') this.apply(1)
  }

  private up = (e: PointerEvent) => {
    this.finish(e,true)
  }

  private finish(e: PointerEvent, explicitUp: boolean) {
    const prev=this.pointers.get(e.pointerId)
    if (!prev) return
    const time=performance.now()
    const primary=!explicitUp || e.button===0 || (e.pointerType==='mouse' && e.button===-1)
    const single=primary && this.pointers.size===1 && this.useMouseMotion(prev.pointerType)
    // Some browsers report the final displacement only on pointerup. A
    // buttons=0 fallback can be a later hover, so never use its position.
    if ((single || this.flat) && explicitUp && Math.hypot(e.clientX-prev.x,e.clientY-prev.y)>=2)
      this.moveTo(e,time)
    const click = explicitUp && !this.moved && e.button === 0 &&
      Math.hypot(e.clientX - this.anchor.x, e.clientY - this.anchor.y) < 3
    const fling = this.moved && single
    this.releasePointer(e)
    if (fling) this.releaseDrag(e.pointerType,time)
    else this.motion.stop()
    if (click && !this.flat) this.canvas.dispatchEvent(new CustomEvent('panoClick', { detail: e }))
  }

  private lostCapture = (e: PointerEvent) => {
    const pointer = this.pointers.get(e.pointerId)
    if (!pointer) return
    // A mouse release may arrive as loss -> hover (buttons=0) -> up.
    // Keep the samples only until hover/up confirms release. Never fling
    // on capture loss alone, or use its coordinates as a final movement.
    if (this.useMouseMotion(pointer.pointerType) && e.buttons === 0 && this.moved &&
        this.pointers.size === 1) {
      this.captureLossTimer ??= setTimeout(() => this.cancel(e), releaseConfirmationMs)
      return
    }
    this.cancel(e)
  }

  private clearCaptureLoss() {
    if (this.captureLossTimer === undefined) return
    clearTimeout(this.captureLossTimer)
    this.captureLossTimer = undefined
  }

  private cancel = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return
    this.motion.stop()
    this.releasePointer(e)
  }

  private releasePointer(e: PointerEvent) {
    if (!this.pointers.delete(e.pointerId)) return
    this.clearCaptureLoss()
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
    this.moved = true
    this.gyro.recenter()
    if (this.isInteracting) this.rebase()
  }

  private contextMenu = (event: MouseEvent) => {
    // A native menu can consume pointerup in WebKit. Leave ordinary right clicks alone.
    if (!this.isInteracting) return
    event.preventDefault()
    this.reset()
  }

  stopDrag() {
    this.flat?.stop()
    this.clearHover()
    if (this.isInteracting) this.reset()
    else this.motion.stop()
  }

  takeCamera() {
    this.stopDrag()
    this.target = this.current()
    this.auto.interrupt()
    this.gyro.recenter()
    this.tweens.cancel(this)
  }

  showCamera(view: CameraPosition) {
    this.target = {lng:normLng(view.lng),lat:normLat(view.lat),
      fov:MathUtils.clamp(view.fov,this.fovMin,this.fovMax)}
    this.apply(1)
  }

  private reset = () => {
    this.flat?.stop()
    this.clearHover()
    this.clearCaptureLoss()
    this.motion.stop()
    for (const id of this.pointers.keys()) {
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    }
    this.pointers.clear()
    this.target = this.current()
  }

  private wheel = (e: WheelEvent) => {
    if (this.locked || (this.flat && this.transitioning)) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.deltaY || this.guide?.mode==='scripted') return
    this.guide?.interrupt('wheel')
    this.hover.leave()
    this.auto.interrupt()
    this.motion.stop()
    this.tweens.cancel(this)
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.canvas.clientHeight : 1
    const factor = Math.exp(MathUtils.clamp(e.deltaY * units / 1000, -2, 2))
    if (this.flat) return this.flat.wheel(e,1/factor)
    this.target.fov = MathUtils.clamp(this.target.fov * factor, this.fovMin, this.fovMax)
    if (!this.tween) this.apply(1)
  }

  tick(delta: number) {
    if (this.guide || this.transitioning || this.locked) return
    if (this.flat) return this.flat.tick(delta)
    if (this.gyro.active && (this.isInteracting || this.motion.moving ||
        this.target.lng !== this.lng || this.target.lat !== this.lat)) this.gyro.recenter()
    if (this.motion.moving && !this.isInteracting) {
      const view = this.motion.advance(performance.now(),this.current())
      if(view){ this.target = view; this.apply(1) }
      return
    }
    if (this.gyro.active && !this.isInteracting && this.target.lng === this.lng && this.target.lat === this.lat) {
      const view = this.gyro.advance(delta,this.position())
      if (view) {
        // A simultaneous wheel zoom keeps its own smoothing.
        const fov = this.target.fov
        this.target = {...view,fov:this.fov}
        this.apply(1)
        this.target.fov = fov
      }
    }
    if (this.target.lng !== this.lng || this.target.lat !== this.lat || this.target.fov !== this.fov) {
      if (this.tween) this.apply(smoothing(delta))
      return
    }
    // Idle time excludes gestures, inertia, manual smoothing and camera tweens.
    if (this.gyro.active || this.isInteracting || this.viewJob?.state === 'running' || this.viewJob?.state === 'paused') return
    const changed = this.hover.advance(delta, this.fov)
    const degrees = this.auto.advance(delta)
    if (degrees) {
      const before = this.lng
      this.target.lng = this.coverage?.hfov < 360 ? this.lng + degrees*this.turn : normLng(this.lng + degrees)
      this.apply(1)
      if (this.coverage?.hfov < 360 && before === this.lng) this.turn *= -1
    } else if (changed) {
      this.orient()
      this.canvas.dispatchEvent(new Event('viewChanged'))
    }
  }

  private apply(alpha: number) {
    if (this.coverage) this.target=fit(this.coverage,this.aspect,this.target)
    let lat = approach(this.lat, this.target.lat,alpha,this.fov)
    let lng = approach(this.lng, this.target.lng,alpha,this.fov)
    let fov = approach(this.fov, this.target.fov,alpha,this.fov)
    if (this.coverage) ({lat,lng,fov}=fit(this.coverage,this.aspect,{lat,lng,fov}))
    const moved = lat !== this.lat || lng !== this.lng
    const zoomed = fov !== this.fov
    if (moved) {
      this.lng = lng
      this.lat = lat
    }
    if (zoomed) {
      this.fov = fov
      this.camera.setFov(fov)
    }
    if (moved || zoomed) {
      if (moved || this.coverage) this.orient()
      this.canvas.dispatchEvent(new Event('viewChanged'))
      if (moved) this.canvas.dispatchEvent(new CustomEvent('cameraMove', {detail: {lat, lng: normLng(lng)}}))
      if (zoomed) this.canvas.dispatchEvent(new CustomEvent('fovChanged', {detail: {fov}}))
    }
  }

  destroy() {
    this.flat = undefined
    this.gyro.destroy()
    this.auto.destroy()
    this.listeners.abort()
    this.reset()
  }
}
