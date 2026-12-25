import Renderer from './systems/Renderer'
import Loop from './systems/Loop'
import Controls from './systems/Controls'
import Resizer from './systems/Resizer'
import Camera from './components/Camera'
import Scene from './components/Scene'
import Sphere from './components/pano/Sphere'
import { Multires } from './components/pano/Multires'
import type Pano from './components/pano/Pano'
import { screenToView, viewToScreen } from './components/projection'
import type { CameraPosition, Direction, SphereOptions, Level, LoadHooks, TileSource } from './Types'

export class Avansel {
  readonly loop: Loop
  readonly controls: Controls
  readonly renderer: Renderer
  readonly resizer: Resizer
  readonly canvas: HTMLCanvasElement
  readonly camera: Camera
  readonly scene = new Scene()
  pano?: Pano
  private pending?: Pano
  private destroyed = false
  private sequence = 0
  private lastRequest?: (hooks: LoadHooks) => Pano

  constructor(readonly container: Element) {
    if (!container) throw new TypeError('A panorama container is required')
    this.renderer = new Renderer(container)
    this.canvas = this.renderer.get().domElement
    this.camera = new Camera(container)
    this.resizer = new Resizer(container, this.camera, this.renderer)
    this.loop = new Loop(this.camera, this.scene, this.renderer)
    this.controls = new Controls(this.camera, this.canvas)
    this.loop.updatable.push(this.controls)
    this.canvas.addEventListener('viewChanged', this.updateLimits)
    this.render()
  }

  private updateLimits = () => {
    if (this.pano) this.controls.fovMin = this.pano.minFov()
  }

  // Stage a replacement without hiding the last good panorama.
  private load(make: (hooks: LoadHooks) => Pano) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.pending?.dispose()
    this.pending = undefined
    this.lastRequest = make
    const requestId = ++this.sequence
    const next = make({
      ready: () => {
        if (next !== this.pending) return
        this.pano?.dispose()
        this.pano = next
        this.pending = undefined
        this.scene.add(next.get())
        this.updateLimits()
        this.render()
        this.canvas.dispatchEvent(new CustomEvent('panoLoad', {detail:{ requestId }}))
      },
      error: (url, fatal) => {
        if (fatal && next === this.pending) {
          next.dispose()
          this.pending = undefined
        }
        this.canvas.dispatchEvent(new CustomEvent('panoError', {detail:{ url, fatal, requestId }}))
      },
      detail: () => {
        if (this.pano === next) this.canvas.dispatchEvent(new CustomEvent('panoDetail', {detail:{ requestId }}))
      }
    })
    this.pending = next
    return this
  }

  retry() {
    if (!this.lastRequest) throw new Error('No panorama to retry')
    return this.load(this.lastRequest)
  }

  getView() { return this.controls.position() }

  setView(view: Partial<CameraPosition>, smooth = false) {
    this.controls.setView(view, smooth)
    if (!smooth) this.render()
    return this
  }

  screenToView(clientX: number, clientY: number) {
    return screenToView(this.camera.get(), this.canvas.getBoundingClientRect(), clientX, clientY)
  }

  viewToScreen(direction: Direction) {
    return viewToScreen(this.camera.get(), this.canvas.getBoundingClientRect(), direction)
  }

  sphere(source: string, options: SphereOptions = {}) {
    if (!source) throw new TypeError('A panorama URL is required')
    return this.load(hooks => new Sphere(source, this.controls, hooks, options))
  }

  multires(levels: Level[], source: TileSource) {
    return this.load(hooks => new Multires(levels, source, this.controls, hooks))
  }

  withTween(enabled: boolean) {
    this.controls.setTween(enabled)
    return this
  }

  render() {
    if (!this.destroyed) this.renderer.get().render(this.scene.get(), this.camera.get())
  }

  start() {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.loop.start()
    return this
  }

  stop() { this.loop.stop() }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.lastRequest = undefined
    this.stop()
    this.canvas.removeEventListener('viewChanged', this.updateLimits)
    this.resizer.destroy()
    this.controls.destroy()
    this.pending?.dispose()
    this.pano?.dispose()
    this.pending = this.pano = undefined
    this.renderer.get().dispose()
    this.canvas.remove()
  }
}
