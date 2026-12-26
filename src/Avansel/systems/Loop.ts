import type { WebGLRenderer } from 'three'
import type Camera from '../components/Camera'
import type Scene from '../components/Scene'
import type Renderer from './Renderer'

export default class Loop {
  readonly updatable: { tick(delta: number): void }[] = []
  private renderer: WebGLRenderer
  private last?: number
  private running = false
  get suspended() { return !this.running || document.hidden }
  private inFrame = false

  constructor(private camera: Camera, private scene: Scene, renderer: Renderer) {
    this.renderer = renderer.get()
  }

  private resetTime = () => { this.last = undefined }

  private frame = (now: number) => {
    if (!this.running || document.hidden) return
    // Ignore suspended time and bound the effect of a single unusually slow frame.
    const delta = Math.min(.1, Math.max(0, (now - (this.last ?? now)) / 1000))
    this.last = now
    this.inFrame = true
    try {
      for (const object of this.updatable) {
        if (!this.running) break
        object.tick(delta)
      }
      if (this.running) this.renderer.render(this.scene.get(), this.camera.get())
    } finally {
      this.inFrame = false
    }
  }

  start() {
    if (this.running) return
    this.running = true
    document.addEventListener('visibilitychange', this.resetTime)
    this.renderer.setAnimationLoop(this.frame)
  }

  stop() {
    if (!this.running) return
    this.running = false
    // Three r143 schedules its next frame after our callback returns. A synchronous
    // stop from an update/completion callback would cancel the preceding request.
    if (this.inFrame) {
      queueMicrotask(() => { if (!this.running) this.renderer.setAnimationLoop(null) })
    } else this.renderer.setAnimationLoop(null)
    document.removeEventListener('visibilitychange', this.resetTime)
    this.resetTime()
  }
}
