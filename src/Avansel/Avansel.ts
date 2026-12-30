import Renderer from './systems/Renderer'
import Loop from './systems/Loop'
import Controls from './systems/Controls'
import Resizer from './systems/Resizer'
import Camera from './components/Camera'
import Scene from './components/Scene'
import Sphere, { sphereOptions, zoomOptions } from './components/pano/Sphere'
import { Raster } from './components/pano/Raster'
import { Multires } from './components/pano/Multires'
import type Pano from './components/pano/Pano'
import { screenToView, viewToScreen } from './components/projection'
import Overlay from './components/hotspot/Overlay'
import { sceneMap } from './components/tour'
import { MediaScene } from './components/media/MediaScene'
import { FlatTiles } from './components/media/FlatTiles'
import { Insert } from './components/media/Insert'
import { Mixer } from './components/media/Mixer'
import { Timeline } from './components/timeline/Timeline'
import { Captions } from './components/timeline/Captions'
import { Route, type Destination } from './components/timeline/Route'
import type { RouteSpec, ControlsOptions } from '../../index'
import { Toolbar } from './components/timeline/Toolbar'
import { copyInsert, framing } from './components/media/options'
import type { Framing, MediaInsert, TweenTiming } from '../../index'
import { resolveArrival, copyLink, transitionOptions } from './components/navigation'
import { SceneTransition, capture } from './systems/SceneTransition'
import type { Arrival, GyroscopeOptions, LinkOptions, TourOptions, TransitionOptions } from '../../index'
import type { SceneSpec, Hotspot, Polygon, CameraPosition, Direction, ZoomOptions, SphereOptions, Level, LoadHooks, TileSource } from './Types'
import { Tweens } from './systems/Tweens'
import type { AutoRotateOptions, MouseHoverOptions, MouseMode, TweenOptions, TweenValue, ViewAnimationOptions } from '../../index'

type Visit = { defaults: TourOptions, arrival: Arrival, effect: TransitionOptions }

export { mapHeading, resolveArrival } from './components/navigation'
export { Tweens }
export { easings } from './systems/easings'

export class Avansel {
  private readonly tweens = new Tweens()
  readonly loop: Loop
  readonly controls: Controls
  readonly renderer: Renderer
  readonly resizer: Resizer
  readonly canvas: HTMLCanvasElement
  readonly audio: Mixer
  readonly captions: Captions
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
  private insert?: Insert
  private clock?: Timeline
  private itinerary?: Route
  private toolbar?: Toolbar
  private defaults: TourOptions = {}
  private transition: SceneTransition

  constructor(readonly container: Element) {
    if (!container) throw new TypeError('A panorama container is required')
    this.renderer = new Renderer(container)
    this.canvas = this.renderer.get().domElement
    this.camera = new Camera(container)
    this.resizer = new Resizer(container, this.camera, this.renderer)
    this.loop = new Loop(this.camera, this.scene, this.renderer)
    this.controls = new Controls(this.camera, this.canvas, this.tweens)
    this.audio = new Mixer(this.canvas, () => this.sceneId, () => this.controls.position().lng)
    this.captions = new Captions(this)
    this.loop.updatable.push(this.controls, this.tweens)
    this.overlay = new Overlay(this)
    this.transition = new SceneTransition(this.canvas, this.camera.get(), active => {
      this.overlay.block(active)
      this.controls.transitioning = active
      this.controls.gyro.recenter()
      if (this.clock?.camera || this.itinerary) this.clock?.visibility()
    })
    this.loop.updatable.push(this.transition,{tick:()=>this.clock?.tick()})
    this.canvas.addEventListener('viewChanged', this.updateLimits)
    this.render()
  }

  private updateLimits = () => {
    if (this.pano) {
      this.pano.flat?.resize()
      const c = this.pano.coverage
      const minimum = this.pano.minFov()
      // A narrow crop can fit entirely inside the normal zoom floor.
      this.controls.fovMin = c ? Math.max(0.0055, Math.min(minimum, c.hfov/12, (c.top-c.bottom)/8)) : minimum
      this.controls.setCoverage(this.pano.coverage)
    }
  }

  // Stage a replacement without hiding the last good panorama.
  private load(make: (hooks: LoadHooks) => Pano, scene?: SceneSpec, catalog = this.catalog, visit?: Visit, to?:Destination) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const requestId = ++this.sequence
    this.transition.cancel()
    if (this.sequence !== requestId || this.destroyed) return this
    this.pending?.dispose()
    this.pending = undefined
    this.lastRequest = () => this.load(make, scene, catalog, visit, to)
    this.controls.auto.loading()
    const next = make({
      ready: () => {
        if (next !== this.pending) return
        const previous = this.sceneId
        if (this.pano || scene) {
          this.tweens.cancel()
          if (next !== this.pending) return
          this.dismissInsert(false)
          if (next !== this.pending) return
          this.overlay.clear()
        }
        const frame = this.pano && visit && !this.loop.suspended &&
          !this.renderer.get().getContext().isContextLost() && capture(this.canvas, () => this.render(), visit.effect)
        const previousClock = this.clock
        this.clock = undefined
        previousClock?.dispose()
        if (next !== this.pending || this.destroyed) return
        this.pano?.dispose()
        this.audio.leaveScene()
        this.controls.stopDrag()
        this.pano = next
        this.controls.flat = next.flat
        this.pending = undefined
        this.scene.add(next.get())
        this.updateLimits()
        this.catalog = catalog
        this.controls.gyro.recenter()
        this.sceneId = scene?.id ?? null
        if (this.media) this.audio.attach(this.media)
        if (!scene && this.controls.fov < this.controls.fovMin) {
          this.controls.setView({fov:this.controls.fovMin})
        }
        if (scene) {
          this.defaults = visit.defaults
          this.controls.setView(visit.arrival.view)
          if (requestId !== this.sequence || this.destroyed) return
          for (const area of scene.polygons) this.overlay.addPolygon(area)
          for (const marker of scene.hotspots) this.overlay.add(marker)
          if (scene.timeline) {
            this.clock = new Timeline(this,scene.id,scene.timeline,()=>this.tweens.cancel(this.controls))
            this.clock.activate()
            if (requestId !== this.sequence || this.destroyed) return
          }
        }
        if (frame && !this.loop.suspended) {
          // Never charge snapshot capture, upload or decoding to the first animation step.
          this.loop.resetTime()
          this.transition.start(frame, next.coverage ? {...visit.effect,incomingZoom:1} : visit.effect, requestId, () => this.render())
        } else this.render()
        if (requestId !== this.sequence || this.destroyed) return
        this.itinerary?.commit(requestId)
        if (requestId !== this.sequence || this.destroyed) return
        if (scene || previous) this.canvas.dispatchEvent(new CustomEvent('sceneChanged', {
          detail: {previous, id:this.sceneId, requestId, mode:visit?.arrival.mode, fallback:visit?.arrival.fallback}
        }))
        if (requestId !== this.sequence || this.destroyed) return
        this.controls.auto.loaded()
        if (this.controls.gyro.active) this.controls.auto.interrupt()
        this.canvas.dispatchEvent(new CustomEvent('panoLoad', {detail:{ requestId, sceneId:scene?.id ?? null }}))
      },
      error: (url, fatal) => {
        if (fatal && next === this.pending) {
          this.controls.auto.failed()
          next.dispose()
          this.pending = undefined
          this.itinerary?.fail(requestId)
        }
        this.canvas.dispatchEvent(new CustomEvent('panoError', {detail:{ url, fatal, requestId, sceneId:scene?.id ?? null }}))
      },
      detail: () => {
        if (this.pano === next) this.canvas.dispatchEvent(new CustomEvent('panoDetail', {detail:{ requestId, sceneId:scene?.id ?? null }}))
      }
    })
    this.pending = next
    this.itinerary?.begin(requestId,scene?.id,to)
    if (requestId!==this.sequence || this.destroyed) return this
    if (this.pano || scene) this.tweens.cancel()
    return this
  }

  retry() {
    if (!this.lastRequest) throw new Error('No panorama to retry')
    this.lastRequest()
    return this
  }

  setScenes(scenes: SceneSpec[], start: string | TourOptions = scenes[0]?.id, defaults: TourOptions = {}) {
    if (typeof start !== 'string') {
      defaults = start
      start = scenes[0]?.id
    }
    const catalog=sceneMap(scenes)
    const options=copyLink(defaults)
    if (!catalog.has(start)) throw new Error('Unknown scene: '+start)
    this.toolbar?.destroy()
    this.itinerary?.dispose()
    this.itinerary=undefined
    return this.openScene(start,catalog,options,{})
  }

  get route() { return this.itinerary ?? null }

  mountControls(options:ControlsOptions={}) {
    if (!this.route || this.destroyed) throw new Error('Set a route before mounting playback controls')
    this.toolbar?.destroy()
    return this.toolbar=new Toolbar(this,options)
  }

  setRoute(scenes:SceneSpec[], spec:RouteSpec, defaults:TourOptions={}) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const catalog=sceneMap(scenes)
    const options=copyLink(defaults)
    const route=new Route(this,catalog,spec,(id,to)=>this.openScene(id,catalog,options,{},to))
    this.toolbar?.destroy()
    this.itinerary?.dispose()
    this.itinerary=route
    route.goTo(route.steps[0].id,false)
    return this
  }

  goToScene(id: string, options: LinkOptions = {}) {
    return this.openScene(id, this.catalog, this.defaults, options)
  }
  getSceneId() { return this.sceneId }
  get media() { return this.pano instanceof MediaScene ? this.pano.playback : null }
  get timeline() { return this.clock ?? null }
  get insertMedia() { return this.insert?.playback ?? this.clock?.insertMedia ?? null }

  private dismissInsert(restore: boolean, replacing = false) {
    const old = this.insert
    this.insert = undefined
    old?.dispose(restore)
    if (old && restore && !replacing && !this.insert) this.clock?.cover(false)
  }

  openMedia(insert: MediaInsert) {
    if (!this.pano || this.destroyed) throw new Error('Media inserts require a loaded scene')
    const spec = copyInsert(insert)
    if (spec.placement === 'world' && this.pano.flat)
      throw new Error('World placement requires a panorama')
    this.transition.cancel()
    this.dismissInsert(true,true)
    if (this.destroyed || this.insert) return this
    this.clock?.cover(true)
    if (this.destroyed || this.insert) return this
    if (spec.placement === 'overlay') this.tweens.cancel(this.controls)
    this.insert = new Insert(this, spec)
    if (this.insertMedia) this.audio.attach(this.insertMedia)
    this.insert.open()
    return this
  }

  closeMedia() { this.dismissInsert(true); return this }

  getFraming() { return this.pano?.flat?.snapshot() ?? null }

  private flatView() {
    if (!this.pano?.flat) throw new Error('Framing requires a flat scene')
    return this.pano.flat
  }

  setFraming(frame: Framing) {
    const flat = this.flatView()
    this.clock?.camera?.freeLook()
    this.controls.stopDrag()
    this.tweens.cancel(this.controls,'framing')
    flat.set(frame)
    this.render()
    return this
  }

  resetFraming() {
    const flat = this.flatView()
    this.clock?.camera?.freeLook()
    this.controls.stopDrag()
    this.tweens.cancel(this.controls,'framing')
    flat.reset()
    this.render()
    return this
  }

  animateFraming(frame: Omit<Framing,'fit'>, options: TweenTiming) {
    const flat = this.flatView()
    const start = flat.snapshot()
    const end = framing({...start,...frame})
    this.clock?.camera?.freeLook()
    const {duration, delay, easing = 'easeInOutSine', onComplete, onCancel} = options
    this.controls.stopDrag()
    return this.tweens.start(this.controls,'framing',{
      from:{x:start.x,y:start.y,zoom:start.zoom},
      to:{x:end.x,y:end.y,zoom:Math.min(end.zoom,start.maxZoom)},
      duration,delay,easing,onComplete,onCancel,
      update:({x,y,zoom})=>{
        flat.set({x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y)),zoom:Math.max(1,zoom)})
        if (!duration && !delay) this.render()
      }
    })
  }

  private openScene(id: string, catalog: Map<string, SceneSpec>, defaults: TourOptions, options: LinkOptions, to?:Destination) {
    const scene = catalog.get(id)
    if (!scene) throw new Error('Unknown scene: ' + id)
    // Capture intent now. Loading, retries or a later drag must not change arrival.
    const source = catalog === this.catalog ? catalog.get(this.sceneId) ?? null : null
    const policy = {...defaults, ...copyLink(options)}
    const arrival = resolveArrival(source, scene, this.getView(), policy)
    const effect = transitionOptions(policy.transition)
    if (!source) effect.type = 'none'
    if (!effect.center && 'lng' in options && 'lat' in options) {
      const point = this.viewToScreen(options as Hotspot)
      const rect = this.canvas.getBoundingClientRect()
      if (point.visible) effect.center = {x:(point.x-rect.left)/rect.width,y:(point.y-rect.top)/rect.height}
    }
    return this.load(hooks => {
      if (scene.type === 'sphere') return new Sphere(scene.source, this.controls, hooks, scene.options ?? {})
      if (scene.type === 'multires') return this.tiled(scene.levels, scene.source, hooks, scene.options)
      if (scene.type === 'image' && 'levels' in scene) return new FlatTiles(scene,this.controls,hooks)
      return new MediaScene(scene, this.controls, hooks)
    }, scene, catalog, {defaults, arrival, effect},to)
  }

  addHotspot(marker: Hotspot) {
    if (this.pano?.flat) throw new Error('Hotspots require a panorama')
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
    if (this.pano?.flat) throw new Error('Polygons require a panorama')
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
    this.clock?.camera?.freeLook()
    this.transition.cancel()
    this.controls.setView(view, smooth)
    if (!smooth) this.render()
    return this
  }

  animateView(view: Partial<CameraPosition>, options: ViewAnimationOptions) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.clock?.camera?.freeLook()
    this.transition.cancel()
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
    const snapshot = sphereOptions(options)
    return this.load(hooks => new Sphere(source, this.controls, hooks, snapshot))
  }

  multires(levels: Level[], source: TileSource, options: ZoomOptions = {}) {
    const saved = zoomOptions(options)
    return this.load(hooks => this.tiled(levels,source,hooks,saved))
  }

  private tiled(levels:Level[], source:TileSource, hooks:LoadHooks, options:ZoomOptions = {}) {
    if (options.coverage) return new Raster(levels,source,this.controls,hooks,options.coverage,options.minFov)
    if (levels.some(l=>l.height!==undefined)) throw new RangeError('Raster levels require coverage')
    return new Multires(levels,source,this.controls,hooks,options.minFov)
  }

  setMouseMode(mode: MouseMode) {
    this.controls.setMouseMode(mode)
    return this
  }

  setMouseHover(options: boolean | MouseHoverOptions) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.controls.setMouseHover(options)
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
  getAutoRotate() {
    return this.controls.auto.status(this.loop.suspended || this.controls.locked || !!this.controls.guide || !!this.controls.flat || this.controls.gyro.active || this.transition.active)
  }

  enableGyroscope(options?: GyroscopeOptions) {
    return this.controls.gyro.enable(options)
  }
  disableGyroscope() { this.controls.gyro.disable(); return this }
  recenterGyroscope() { this.controls.gyro.recenter(); return this }
  getGyroscopeState() { return this.controls.gyro.status() }

  withTween(enabled: boolean) {
    this.controls.setTween(enabled)
    return this
  }

  render() {
    if (!this.destroyed) this.renderer.get().render(this.scene.get(), this.camera.get())
  }

  start() {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const suspended = this.loop.suspended
    this.loop.start()
    if (suspended) this.clock?.visibility()
    this.controls.gyro.suspend(false)
    return this
  }

  stop() {
    this.controls.stopDrag()
    this.controls.gyro.suspend(true)
    this.loop.stop()
    this.clock?.visibility()
    this.transition.cancel()
    this.tweens.cancel()
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.lastRequest = undefined
    this.toolbar?.destroy()
    this.toolbar=undefined
    this.itinerary?.dispose()
    this.itinerary=undefined
    this.clock?.dispose()
    this.clock = undefined
    this.stop()
    this.dismissInsert(false)
    this.canvas.removeEventListener('viewChanged', this.updateLimits)
    this.transition.destroy()
    this.resizer.destroy()
    this.controls.destroy()
    this.overlay.destroy()
    this.catalog.clear()
    this.pending?.dispose()
    this.pano?.dispose()
    this.audio.dispose()
    this.pending = this.pano = undefined
    this.renderer.get().dispose()
    this.canvas.remove()
  }
}
