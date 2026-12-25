import { MathUtils } from 'three'
import Camera from '../components/Camera'
import { normLng, normLat } from '../components/utils'
import { controls } from '../config.json'
import type { ViewAnimationOptions, TweenHandle } from '../../../index'
import type { Tweens } from './Tweens'
import type { CameraPosition } from '../Types'

type Point = { x: number, y: number }

export default class Controls {
  tween = true
  fovMax = controls.fovMax
  fovMin = controls.fovMin
  lng = 90
  lat = 0
  fov = 70
  private target = this.current()
  private pointers = new Map<number, Point>()
  private anchor: Point
  private start: CameraPosition
  private distance = 0
  private moved = false
  private listeners = new AbortController()

  constructor(public camera: Camera, public canvas: HTMLCanvasElement, private tweens: Tweens) {
    const options = { signal: this.listeners.signal }
    canvas.style.touchAction = 'none'
    canvas.style.userSelect = 'none'
    canvas.addEventListener('pointerdown', this.down, options)
    canvas.addEventListener('pointermove', this.move, options)
    canvas.addEventListener('pointerup', this.up, options)
    canvas.addEventListener('pointercancel', this.cancel, options)
    canvas.addEventListener('contextmenu', this.contextMenu, options)
    canvas.addEventListener('lostpointercapture', this.cancel, options)
    canvas.addEventListener('wheel', this.wheel, { ...options, passive: false })
    window.addEventListener('blur', this.reset, options)
    camera.lookAt(this.lat, this.lng)
  }

  get isInteracting() { return this.pointers.size > 0 }
  private current() { return { lat: this.lat, lng: this.lng, fov: this.fov } }
  position(): CameraPosition { return { lat: this.lat, lng: normLng(this.lng), fov: this.fov } }

  setTween(enabled: boolean) {
    this.tween = enabled
    this.target = this.current()
  }

  setView(view: Partial<CameraPosition>, smooth = false) {
    const {lat = this.lat, lng = this.lng, fov = this.fov} = view
    if (![lat,lng,fov].every(Number.isFinite)) throw new RangeError('View fields must be finite')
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
    if (this.isInteracting) throw new Error('Cannot animate the camera during a gesture')
    const to = {
      lat: normLat(lat),
      lng: longitude === 'direct' ? lng : from.lng + normLng(lng - from.lng + 180) - 180,
      fov: MathUtils.clamp(fov, this.fovMin, this.fovMax)
    }
    const handle = this.tweens.start(this, 'view', {
      from, to, duration, delay, easing, onComplete, onCancel,
      update: frame => {
        // Keep the manual target synchronized, including after a resize or interruption.
        this.target = {
          lat: normLat(frame.lat), lng: normLng(frame.lng),
          fov: MathUtils.clamp(frame.fov, this.fovMin, this.fovMax)
        }
        this.apply(1)
        if (!duration && !delay) render()
      }
    })
    // Discard any remaining exponential motion, even during the initial delay.
    if (handle.state === 'running') this.target = this.current()
    return handle
  }

  private rebase() {
    const [a, b] = this.pointers.values()
    this.start = this.current()
    this.anchor = a
    this.distance = b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || this.pointers.size >= 2) return
    e.preventDefault()
    this.canvas.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    this.target = this.current()
    this.tweens.cancel(this)
    this.moved = this.pointers.size > 1
    this.rebase()
  }

  private move = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.cancel(e)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const [a, b] = this.pointers.values()
    if (b) {
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
      this.target.fov = MathUtils.clamp(this.start.fov * this.distance / distance, this.fovMin, this.fovMax)
    } else {
      const dx = this.anchor.x - a.x, dy = a.y - this.anchor.y
      if (!this.moved && Math.hypot(dx, dy) < 3) return
      this.moved = true
      const scale = this.start.fov * controls.moveFactor / Math.max(1, this.canvas.clientWidth)
      this.target.lng = this.start.lng + dx * scale
      this.target.lat = normLat(this.start.lat + dy * scale)
    }
    if (!this.tween || e.pointerType !== 'mouse') this.apply(1)
  }

  private up = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return
    const click = !this.moved && e.button === 0 &&
      Math.hypot(e.clientX - this.anchor.x, e.clientY - this.anchor.y) < 3
    this.cancel(e)
    if (click) this.canvas.dispatchEvent(new CustomEvent('panoClick', { detail: e }))
  }

  private cancel = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
    this.moved = true
    if (this.isInteracting) this.rebase()
  }

  private contextMenu = (event: MouseEvent) => {
    // A native menu can consume pointerup in WebKit. Leave ordinary right clicks alone.
    if (!this.isInteracting) return
    event.preventDefault()
    this.reset()
  }

  private reset = () => {
    for (const id of this.pointers.keys()) {
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    }
    this.pointers.clear()
    this.target = this.current()
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    e.stopPropagation()
    this.tweens.cancel(this)
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.canvas.clientHeight : 1
    const factor = Math.exp(MathUtils.clamp(e.deltaY * units / 1000, -2, 2))
    this.target.fov = MathUtils.clamp(this.target.fov * factor, this.fovMin, this.fovMax)
    if (!this.tween) this.apply(1)
  }

  tick(delta: number) {
    if (this.tween) this.apply(1 - Math.exp(-9 * delta))
  }

  private apply(alpha: number) {
    const approach = (from: number, to: number) =>
      alpha === 1 || Math.abs(to - from) < Math.max(1e-9, this.fov / 10000) ? to : from + (to - from) * alpha
    const lat = approach(this.lat, this.target.lat)
    const lng = approach(this.lng, this.target.lng)
    const fov = approach(this.fov, this.target.fov)
    const moved = lat !== this.lat || lng !== this.lng
    const zoomed = fov !== this.fov
    if (moved) {
      this.lng = lng
      this.lat = lat
      this.camera.lookAt(lat, lng)
    }
    if (zoomed) {
      this.fov = fov
      this.camera.setFov(fov)
    }
    if (moved || zoomed) {
      this.canvas.dispatchEvent(new Event('viewChanged'))
      if (moved) this.canvas.dispatchEvent(new CustomEvent('cameraMove', {detail: {lat, lng: normLng(lng)}}))
      if (zoomed) this.canvas.dispatchEvent(new CustomEvent('fovChanged', {detail: {fov}}))
    }
  }

  destroy() {
    this.listeners.abort()
    this.reset()
  }
}
