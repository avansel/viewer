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
import Overlay from './components/hotspot/Overlay'
import { sceneMap } from './components/tour'
import type { SceneSpec, Hotspot, Polygon, CameraPosition, Direction, SphereOptions, Level, LoadHooks, TileSource } from './Types'
import { Tweens } from './systems/Tweens'
import type { AutoRotateOptions, MouseMode, TweenOptions, TweenValue, ViewAnimationOptions } from '../../index'

export { Tweens }
export { easings } from './systems/easings'

export class Avansel {
  private readonly tweens = new Tweens()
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
  private lastRequest?: () => void
  private catalog = new Map<string, SceneSpec>()
  private sceneId: string | null = null
  private overlay: Overlay

  constructor(readonly container: Element) {
    if (!container) throw new TypeError('A panorama container is required')
    this.renderer = new Renderer(container)
    this.canvas = this.renderer.get().domElement
    this.camera = new Camera(container)
    this.resizer = new Resizer(container, this.camera, this.renderer)
    this.loop = new Loop(this.camera, this.scene, this.renderer)
    this.controls = new Controls(this.camera, this.canvas, this.tweens)
    this.loop.updatable.push(this.controls, this.tweens)
    this.overlay = new Overlay(this)
    this.canvas.addEventListener('viewChanged', this.updateLimits)
    this.render()
  }

  private updateLimits = () => {
    if (this.pano) this.controls.fovMin = this.pano.minFov()
  }

  // Stage a replacement without hiding the last good panorama.
  private load(make: (hooks: LoadHooks) => Pano, scene?: SceneSpec, catalog = this.catalog) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.pending?.dispose()
    this.pending = undefined
    this.lastRequest = () => this.load(make, scene, catalog)
    const requestId = ++this.sequence
    this.controls.auto.loading()
    const next = make({
      ready: () => {
        if (next !== this.pending) return
        const previous = this.sceneId
        if (this.pano || scene) {
          this.tweens.cancel()
          if (next !== this.pending) return
          this.overlay.clear()
        }
        this.pano?.dispose()
        this.controls.stopDrag()
        this.pano = next
        this.pending = undefined
        this.scene.add(next.get())
        this.updateLimits()
        this.catalog = catalog
        this.sceneId = scene?.id ?? null
        if (!scene && this.controls.fov < this.controls.fovMin) {
          this.controls.setView({fov:this.controls.fovMin})
        }
        if (scene) {
          this.controls.setView({lat:0,lng:90,fov:70,...scene.view})
          for (const area of scene.polygons) this.overlay.addPolygon(area)
          for (const marker of scene.hotspots) this.overlay.add(marker)
        }
        this.render()
        if (scene || previous) this.canvas.dispatchEvent(new CustomEvent('sceneChanged', {
          detail: {previous, id:this.sceneId, requestId}
        }))
        if (requestId !== this.sequence || this.destroyed) return
        this.controls.auto.loaded()
        this.canvas.dispatchEvent(new CustomEvent('panoLoad', {detail:{ requestId, sceneId:scene?.id ?? null }}))
      },
      error: (url, fatal) => {
        if (fatal && next === this.pending) {
          this.controls.auto.failed()
          next.dispose()
          this.pending = undefined
        }
        this.canvas.dispatchEvent(new CustomEvent('panoError', {detail:{ url, fatal, requestId, sceneId:scene?.id ?? null }}))
      },
      detail: () => {
        if (this.pano === next) this.canvas.dispatchEvent(new CustomEvent('panoDetail', {detail:{ requestId, sceneId:scene?.id ?? null }}))
      }
    })
    this.pending = next
    if (this.pano || scene) this.tweens.cancel()
    return this
  }

  retry() {
    if (!this.lastRequest) throw new Error('No panorama to retry')
    this.lastRequest()
    return this
  }

  setScenes(scenes: SceneSpec[], start = scenes[0]?.id) {
    return this.openScene(start, sceneMap(scenes))
  }

  goToScene(id: string) { return this.openScene(id, this.catalog) }
  getSceneId() { return this.sceneId }

  private openScene(id: string, catalog: Map<string, SceneSpec>) {
    const scene = catalog.get(id)
    if (!scene) throw new Error('Unknown scene: ' + id)
    return this.load(hooks => scene.type === 'sphere'
      ? new Sphere(scene.source, this.controls, hooks, scene.options ?? {})
      : new Multires(scene.levels, scene.source, this.controls, hooks), scene, catalog)
  }

  addHotspot(marker: Hotspot) {
    if (marker.target && !this.catalog.has(marker.target)) throw new Error('Unknown target: ' + marker.target)
    this.overlay.add(marker)
    return this
  }

  updateHotspot(id: string, changes: Partial<Hotspot>) {
    if (changes.target && !this.catalog.has(changes.target)) throw new Error('Unknown target: ' + changes.target)
    this.overlay.update(id, changes)
    return this
  }

  removeHotspot(id: string) { this.overlay.remove(id); return this }

  addPolygon(area: Polygon) {
    if (area.target && !this.catalog.has(area.target)) throw new Error('Unknown target: ' + area.target)
    this.overlay.addPolygon(area)
    return this
  }

  updatePolygon(id: string, changes: Partial<Polygon>) {
    if (changes.target && !this.catalog.has(changes.target)) throw new Error('Unknown target: ' + changes.target)
    this.overlay.updatePolygon(id, changes)
    return this
  }

  removePolygon(id: string) { this.overlay.removePolygon(id); return this }

  getView() { return this.controls.position() }

  setView(view: Partial<CameraPosition>, smooth = false) {
    this.controls.setView(view, smooth)
    if (!smooth) this.render()
    return this
  }

  animateView(view: Partial<CameraPosition>, options: ViewAnimationOptions) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    return this.controls.animateView(view, options, () => this.render())
  }

  animate<T extends TweenValue<T>>(target: object, channel: string, options: TweenOptions<T>) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    return this.tweens.start(target, channel, options)
  }

  cancelAnimations(target: object) {
    if (!target || typeof target !== 'object') throw new TypeError('A target object is required')
    this.tweens.cancel(target)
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

  setMouseMode(mode: MouseMode) {
    this.controls.setMouseMode(mode)
    return this
  }

  setAutoRotate(options: boolean | AutoRotateOptions) {
    this.controls.auto.set(options)
    return this
  }

  startAutoRotate() { this.controls.auto.start(); return this }
  stopAutoRotate() { this.controls.auto.stop(); return this }
  pauseAutoRotate() { this.controls.auto.pause(); return this }
  resumeAutoRotate() { this.controls.auto.resume(); return this }
  getAutoRotate() { return this.controls.auto.status(this.loop.suspended) }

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

  stop() {
    this.controls.stopDrag()
    this.loop.stop()
    this.tweens.cancel()
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.lastRequest = undefined
    this.stop()
    this.canvas.removeEventListener('viewChanged', this.updateLimits)
    this.resizer.destroy()
    this.controls.destroy()
    this.overlay.destroy()
    this.catalog.clear()
    this.pending?.dispose()
    this.pano?.dispose()
    this.pending = this.pano = undefined
    this.renderer.get().dispose()
    this.canvas.remove()
  }
}
