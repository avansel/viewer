import type { TransitionOptions } from '../../../index'
import { Tweens } from './Tweens'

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

  constructor(private canvas: HTMLCanvasElement, private block: (value: boolean) => void) {
    const options = {signal:this.listeners.signal}
    for (const event of ['pointerdown','wheel','webglcontextlost']) canvas.addEventListener(event, this.cancel, options)
    document.addEventListener('visibilitychange', this.cancel, options)
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', this.cancel, options)
  }

  start(frame: HTMLCanvasElement, options: TransitionOptions, requestId: number) {
    const {duration, easing, zoom, center = {x:.5,y:.5}} = options
    const type = options.type === 'fly-in' && !window.CSS?.supports('mask-image','radial-gradient(transparent, black)')
      ? 'crossfade' : options.type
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
      clip.remove()
      frame.width = frame.height = 0
      this.running = false
      this.block(false)
      emit(name)
    }
    this.timeline.start(this,'transition',{
      from:0, to:1, duration, easing,
      update: fraction => {
        const t = Math.max(0, Math.min(1, fraction))
        if (type !== 'crossfade') frame.style.transform = 'scale(' + (1 + (zoom - 1)*t) + ')'
        if (type === 'fly-in') {
          const edge = 116*t
          clip.style.maskImage = 'radial-gradient(circle farthest-corner at ' + origin +
            ',transparent ' + (edge-16) + '%,black ' + edge + '%)'
        } else frame.style.opacity = String(1-t)
      },
      onComplete: () => finish('transitionEnd'),
      onCancel: () => finish('transitionCancel')
    })
    emit('transitionStart')
  }

  tick(delta: number) { this.timeline.tick(delta) }
  cancel = () => { this.timeline.cancel() }
  destroy() { this.listeners.abort(); this.cancel() }
}
