export interface CameraPosition { lat: number; lng: number; fov: number }
export interface MouseHoverOptions {
  /** Off by default. Only applies to an unpressed mouse, with reduced motion off. */
  enabled?: boolean
  /** Maximum per-axis displacement in degrees, 0–15 (default 2), capped at 8% of FOV. */
  maxAngle?: number
  /** Exponential easing time constant in seconds, 0 for immediate (default 0.18). */
  smoothing?: number
}
export type MouseMode = 'classic' | 'inertia'
export interface Level { tileSize: number; size: number; fallback?: boolean; height?: number }
/** Source image bounds in degrees. Latitude is positive above the horizon. */
export interface Coverage {
  projection: 'sphere' | 'cylinder'
  center: number
  hfov: number
  top: number
  bottom: number
}
export type TileResolver = (side: string, level: number, x: number, y: number) => string
export type TileSource = string | (() => TileResolver)
export type Direction = Pick<CameraPosition, 'lat' | 'lng'>
export interface ZoomOptions {
  /** For a native partial JPEG or a rectangular tile pyramid with a height on every level. */
  coverage?: Coverage
  /** Optional fixed minimum vertical field of view in degrees (0.0055–130). Defaults to a resolution-based limit. */
  minFov?: number
}
export interface SphereOptions extends ZoomOptions {
  align?: 'legacy' | 'center'
  yawOffset?: number
}
export type GyroscopeState = 'unsupported' | 'permission-required' | 'disabled' | 'requesting' |
  'starting' | 'active' | 'paused' | 'denied' | 'error'
export interface GyroscopeOptions {
  /** Optional smoothing time constant in seconds. Default 0 uses the latest reading directly. */
  smoothing?: number
  /** Maximum wait for a first valid reading in seconds. */
  timeout?: number
}
export type NavigationMode = 'default-view' | 'keep-direction' | 'walkthrough'
export interface NavigationOptions {
  mode: NavigationMode
  keepPitch?: boolean
  keepFov?: boolean
}
export type TransitionType = 'none' | 'crossfade' | 'walk-in' | 'fly-in'
export interface TransitionOptions {
  type: TransitionType
  duration?: number
  easing?: EasingName | Easing
  /** Walk-in speed multiplier. Default 1. Use duration for the total time in seconds. */
  speed?: number
  /** Fixed outgoing magnification from 1 to 2. Overrides speed. */
  zoom?: number
  /** Optional independent walk-in start scale (0.5–1). Omit to match outgoing speed. */
  incomingZoom?: number
  /** Fraction of viewport width and height, measured from top left. */
  center?: { x: number, y: number }
}
export interface TourOptions {
  navigation?: NavigationMode | NavigationOptions
  transition?: TransitionType | TransitionOptions
}
export interface LinkOptions extends TourOptions {
  reverseHotspotId?: string
  arrival?: Partial<CameraPosition>
}
export interface Arrival {
  view: CameraPosition
  mode: NavigationMode | 'custom-arrival'
  fallback?: 'missing-calibration' | 'missing-backlink' | 'ambiguous-backlink'
}
export function mapHeading(lng: number, sourceNorth: number, targetNorth: number): number
export function resolveArrival(source: SceneSpec | null, target: SceneSpec, current: CameraPosition, options?: LinkOptions): Arrival

export interface Hotspot extends Direction, LinkOptions { id: string; label: string; target?: string }
export interface Polygon extends LinkOptions { id: string; label: string; vertices: Direction[]; target?: string }
export type SceneSpec = {
  id: string
  northLng?: number
  view?: Partial<CameraPosition>
  hotspots?: Hotspot[]
  polygons?: Polygon[]
} & ({type: 'sphere'; source: string; options?: SphereOptions}
  | {type: 'multires'; source: TileSource; levels: Level[]; options?: ZoomOptions})

export type Easing = (progress: number) => number
export type EasingName = 'linear' | `ease${'In' | 'Out' | 'InOut'}${'Quad' | 'Cubic' | 'Sine' | 'Expo'}`
export const easings: Readonly<Record<EasingName, Easing>>

export type AutoRotateState = 'disabled' | 'waiting' | 'accelerating' | 'rotating' | 'decelerating' | 'paused'
/** Partial updates. Times are visible seconds. Automatic motion is off by default. */
export interface AutoRotateOptions {
  enabled?: boolean
  delay?: number
  /** Nonnegative degrees per second, default 3. */
  speed?: number
  direction?: 'left' | 'right'
  accelerationDuration?: number
  accelerationEasing?: EasingName | Easing
  resumeAfterInteraction?: boolean
  resumeDelay?: number
  decelerationDuration?: number
  decelerationEasing?: EasingName | Easing
  /** Set only after the visitor opts into motion. */
  allowReducedMotion?: boolean
}
export interface AutoRotateStatus {
  enabled: boolean
  running: boolean
  state: AutoRotateState
  /** Signed degrees per second, positive to the right. */
  velocity: number
  remainingDelay: number
  reducedMotion: boolean
}

export type TweenState = 'running' | 'paused' | 'completed' | 'cancelled'
export interface TweenHandle {
  readonly state: TweenState
  pause(): void
  resume(): void
  /** Leave the last displayed value in place. */
  cancel(): void
}
export interface TweenTiming {
  /** Seconds of active motion. Zero applies the destination after the delay. */
  duration: number
  /** Seconds before motion starts (default 0). */
  delay?: number
  /** Defaults to linear. Custom functions receive normalized time. */
  easing?: EasingName | Easing
  onComplete?: () => void
  onCancel?: () => void
}
export type TweenValue<T> = number | Record<keyof T, number>
export type TweenFrame<T> = T extends number ? number : { [K in keyof T]: number }
export interface TweenOptions<T extends TweenValue<T>> extends TweenTiming {
  from: T
  to: TweenFrame<T>
  update: (value: TweenFrame<T>) => void
  interpolate?: (from: TweenFrame<T>, to: TweenFrame<T>, progress: number) => TweenFrame<T>
}
export interface ViewAnimationOptions extends TweenTiming {
  /** Use the shortest arc (default) or an unwrapped destination relative to the displayed 0–360° start. */
  longitude?: 'shortest' | 'direct'
}

/** Independent scheduler. Supply elapsed seconds from one clock. */
export class Tweens {
  start<T extends TweenValue<T>>(target: object, channel: string, options: TweenOptions<T>): TweenHandle
  cancel(target?: object, channel?: string): void
  tick(delta: number): void
}

export class Avansel {
  constructor(container: Element)
  readonly container: Element
  readonly canvas: HTMLCanvasElement
  sphere(source: string, options?: SphereOptions): this
  multires(levels: Level[], source: TileSource, options?: ZoomOptions): this
  /** Use 0.3.2 drag smoothing or the default direct drag with release inertia. */
  setMouseMode(mode: MouseMode): this
  /** Toggle the visual offset or patch its settings. getView() retains the base pose. */
  setMouseHover(options: boolean | MouseHoverOptions): this
  /** Pass true to enable defaults, false to brake or an object to patch settings. */
  setAutoRotate(options: boolean | AutoRotateOptions): this
  startAutoRotate(): this
  stopAutoRotate(): this
  pauseAutoRotate(): this
  resumeAutoRotate(): this
  getAutoRotate(): AutoRotateStatus
  enableGyroscope(options?: GyroscopeOptions): Promise<GyroscopeState>
  disableGyroscope(): this
  recenterGyroscope(): this
  getGyroscopeState(): GyroscopeState
  withTween(enabled: boolean): this
  getView(): CameraPosition
  setView(view: Partial<CameraPosition>, smooth?: boolean): this
  animateView(view: Partial<CameraPosition>, options: ViewAnimationOptions): TweenHandle
  /** Start or replace a channel on the viewer's render loop. */
  animate<T extends TweenValue<T>>(target: object, channel: string, options: TweenOptions<T>): TweenHandle
  cancelAnimations(target: object): void
  screenToView(clientX: number, clientY: number): Direction & {x: number; y: number; z: number}
  viewToScreen(direction: Direction): {x: number; y: number; visible: boolean}
  setScenes(scenes: SceneSpec[], start?: string | TourOptions, defaults?: TourOptions): this
  goToScene(id: string, options?: LinkOptions): this
  getSceneId(): string | null
  addHotspot(marker: Hotspot): this
  updateHotspot(id: string, changes: Partial<Hotspot>): this
  removeHotspot(id: string): this
  addPolygon(polygon: Polygon): this
  updatePolygon(id: string, changes: Partial<Polygon>): this
  removePolygon(id: string): this
  retry(): this
  render(): void
  start(): this
  stop(): void
  destroy(): void
}
