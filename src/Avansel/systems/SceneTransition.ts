import type { PerspectiveCamera } from 'three'
import { controls } from '../config.json'
import type { TransitionOptions } from '../../../index'
import { Tweens } from './Tweens'

// A perspective camera scales distance from the optical center by zoom.
// Widen the projection without changing the authored FOV, or going past the viewer limit.
export function arrivalZoom(fov: number, scale: number) {
  const halfAngle = Math.PI / 360
  return Math.max(scale, Math.tan(fov * halfAngle) / Math.tan(controls.fovMax * halfAngle))
}

// Keep just one outgoing frame, at most 1 MP, regardless of devicePixelRatio.
// WebGL has a transient drawing buffer, so copy in the same task as render().
export function capture(canvas: HTMLCanvasElement, render: () => void, options: TransitionOptions) {
  if (options.type === 'none' || !options.duration || !canvas.width || !canvas.height ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const frame = document.createElement('canvas')
  try {
    const scale = Math.min(1, 1024 / Math.sqrt(canvas.width * canvas.height), 2048 / Math.max(canvas.width,canvas.height))
    frame.width = Math.max(1, Math.floor(canvas.width * scale))
    frame.height = Math.max(1, Math.floor(canvas.height * scale))
    const ctx = frame.getContext('2d')
    if (!ctx || ctx.isContextLost?.()) return
    render()
    ctx.drawImage(canvas,0,0,frame.width,frame.height)
    if (ctx.isContextLost?.()) return
    return frame
  } catch {
    // A missing canvas allocation or an unavailable drawing buffer is recoverable.
    frame.width = frame.height = 0
    return
  }
}

export class SceneTransition {
  private readonly timeline = new Tweens()
  private readonly listeners = new AbortController()
  private running = false
  get active() { return this.running }

  constructor(private canvas: HTMLCanvasElement, private camera: PerspectiveCamera, private block: (value: boolean) => void) {
    const options = {signal:this.listeners.signal}
    for (const event of ['pointerdown','wheel','webglcontextlost']) canvas.addEventListener(event, this.cancel, options)
    document.addEventListener('visibilitychange', this.cancel, options)
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', this.cancel, options)
  }

  start(frame: HTMLCanvasElement, options: TransitionOptions, requestId: number, render: () => void) {
    const {duration, easing, zoom, center = {x:.5,y:.5}} = options
    const type = options.type === 'fly-in' && !window.CSS?.supports('mask-image','radial-gradient(transparent, black)')
      ? 'crossfade' : options.type
    const walk = type === 'walk-in'
    const matched = walk && options.incomingZoom === undefined
    const startZoom = walk ? arrivalZoom(this.camera.fov, options.incomingZoom ?? 1 / zoom) : 1
    const movingArrival = startZoom < 1
    // When the FOV limit shortens the move, shorten both sides by the same amount.
    const endZoom = matched ? 1 / startZoom : zoom
    const project = (scale: number) => {
      if (this.camera.zoom === scale) return
      this.camera.zoom = scale
      // Match the outgoing CSS transform origin even for an off-center hotspot.
      // A full-size view offset shifts the optical center without rotating the camera.
      if (scale === 1) this.camera.clearViewOffset()
      else {
        const w = this.camera.aspect
        this.camera.setViewOffset(w, 1, (.5-center.x)*(1-scale)*w, (.5-center.y)*(1-scale), w, 1)
      }
      // Refresh the tile frustum and screen projections without changing the stored view.
      this.canvas.dispatchEvent(new Event('viewChanged'))
    }
    const origin = center.x*100 + '% ' + center.y*100 + '%'
    const clip = document.createElement('div')
    clip.className = 'avansel-transition'
    clip.setAttribute('aria-hidden','true')
    clip.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
    frame.style.cssText = 'display:block;width:100%;height:100%;transform-origin:' + origin
    clip.append(frame)
    this.canvas.after(clip)
    this.running = true
    this.block(true)
    const emit = (name:string) => this.canvas.dispatchEvent(new CustomEvent(name,{detail:{type,requestId}}))
    const finish = (name:string) => {
      if (movingArrival) {
        this.timeline.cancel(clip)
        // Stop and visibility changes may prevent the next frame from rendering.
        if (this.camera.zoom !== 1) {
          project(1)
          render()
        }
      }
      clip.remove()
      frame.width = frame.height = 0
      this.running = false
      this.block(false)
      emit(name)
    }
    if (movingArrival) {
      // Fade only while both views are cruising, between the two velocity ramps.
      frame.style.opacity = '1'
      this.timeline.start(clip, 'fade', {
        from:1, to:0, delay:duration*.2, duration:duration*.6, easing:'easeInOutSine',
        update: value => { frame.style.opacity = String(value) }
      })
    }
    this.timeline.start(this,'transition',{
      from:0, to:1, duration, easing,
      update: fraction => {
        const t = Math.max(0, Math.min(1, fraction))
        // A common exponential multiplier gives both images identical relative
        // motion at every screen radius, regardless of their starting scales.
        const scale = walk ? Math.pow(endZoom,t) : 1 + (zoom-1)*t
        if (type !== 'crossfade') frame.style.transform = 'scale(' + scale + ')'
        if (movingArrival) project(matched ? scale / endZoom : Math.pow(startZoom,1-t))
        else if (type === 'fly-in') {
          const edge = 116*t
          clip.style.maskImage = 'radial-gradient(circle farthest-corner at ' + origin +
            ',transparent ' + (edge-16) + '%,black ' + edge + '%)'
        } else frame.style.opacity = String(1-t)
      },
      onComplete: () => finish('transitionEnd'),
      onCancel: () => finish('transitionCancel')
    })
    if (movingArrival) project(startZoom)
    if (!this.running) return
    render()
    emit('transitionStart')
  }

  tick(delta: number) { this.timeline.tick(delta) }
  cancel = () => { this.timeline.cancel() }
  destroy() { this.listeners.abort(); this.cancel() }
}
