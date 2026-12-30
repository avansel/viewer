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
export interface Framing {
  fit?: 'contain' | 'cover'
  /** Alignment in available or cropped space. 0 = left/top, 1 = right/bottom. */
  x?: number
  y?: number
  /** Magnification relative to the fitted frame, at least 1. */
  zoom?: number
}
export interface FlatOptions extends Framing {
  /** Optional fixed zoom limit. Defaults to a limit based on source and viewport pixels. */
  maxZoom?: number
}
export type FramingState = Required<FlatOptions>
export type FlatLevel = Level & {height: number}
export interface PlaybackOptions {
  volume?: number
  muted?: boolean
  loop?: boolean
}
export interface VideoOptions extends PlaybackOptions {
  poster?: string
  /** Wait for play or seek before fetching video. Requires a poster. */
  defer?: boolean
}
export interface Playback {
  readonly paused: boolean
  readonly ended: boolean
  readonly duration: number
  readonly currentTime: number
  readonly muted: boolean
  readonly volume: number
  readonly loop: boolean
  play(): Promise<void>
  pause(): void
  replay(): Promise<void>
  seek(seconds: number): void
  setVolume(volume: number): void
  setMuted(muted: boolean): void
  setLoop(loop: boolean): void
}
export interface MediaEventDetail {
  sceneId: string | null
  source: string
  role: 'scene' | 'insert' | 'track'
  id?: string
  playback: Playback | null
  event: string
  error?: unknown
}
export interface TrackSpec extends PlaybackOptions {
  id: string
  source: string
  kind: 'narration' | 'music' | 'ambience' | 'effect'
  /** Defaults to scene. Tour tracks survive successful scene changes. */
  scope?: 'scene' | 'tour'
  /** Initial position in the source, in seconds. */
  offset?: number
  /** Optional voice language, e.g. ru or en. */
  language?: string
  /** World direction for stereo panning. */
  direction?: Direction
}
export interface AudioTrack extends Playback {
  readonly id: string
  fadeTo(volume: number, seconds: number): void
}
export interface AudioMixer {
  readonly unlocked: boolean
  readonly volume: number
  readonly muted: boolean
  readonly ducked: boolean
  readonly language: string | null
  /** Call directly inside a user gesture, before playing independent tracks. */
  unlock(): Promise<void>
  addTrack(spec: TrackSpec): AudioTrack
  getTrack(id: string): AudioTrack | null
  removeTrack(id: string): void
  setVolume(volume: number): void
  setMuted(muted: boolean): void
  setDucking(level: number, seconds?: number): void
  /** Pause other tagged voices. Start the chosen track explicitly. */
  setLanguage(language: string | null): void
}
export type FlatSource =
  | {type: 'image'; source: string; options?: FlatOptions}
  | {type: 'video'; source: string; options?: VideoOptions & FlatOptions}
/** A native rectangular tile pyramid. The resolver receives face 'f' and zero-based indices. */
export type TiledImage = {
  type: 'image'
  levels: FlatLevel[]
  source: () => TileResolver
  options?: FlatOptions
}
/** Full mono equirectangular video. The legacy seam and orientation match sphere. */
export type VideoSphere = {
  type: 'video360'
  source: string
  options?: VideoOptions & Omit<SphereOptions, 'coverage'>
}
export type MediaInsert = {
  label: string
  labels?: {play?: string; pause?: string; close?: string}
} & ({type: 'image'; source: string} | {type: 'video'; source: string; options?: VideoOptions}) & (
  {placement: 'overlay'} |
  /** Angular size in degrees. Omit height to preserve the media aspect ratio. */
  ({placement: 'world'; width: number; height?: number} & Direction)
)
export interface InsertEventDetail {
  sceneId: string | null
  placement: MediaInsert['placement']
  source: string
  state: 'opening' | 'ready' | 'closed'
}
/** Seconds. start/end are on the scene clock, in/out on the source clock. */
export interface TimelineRange {
  start?: number
  end?: number
  in?: number
  out?: number
}
export type TimelineTrack = Omit<TrackSpec,'scope'|'offset'> & TimelineRange & {
  /** Only for untrimmed looping ambience that runs up to the scene end. */
  continueAfterEnd?: boolean
}
export type TextCue = {
  id:string
  start:number
  end:number
  text:string
  fadeIn?:number
  fadeOut?:number
} & ({type:'caption'; language:string} | {type:'title'|'description'} | ({type:'label'} & Direction))
export interface CaptionSettings {
  readonly enabled:boolean
  readonly language:string | null
  readonly languages:readonly string[]
  setEnabled(enabled:boolean):void
  /** Null restores the scene default. Voice selection is independent. */
  setLanguage(language:string|null):void
}
/** A marker identifies an interval for the host. Inserts and text display automatically. */
export type TimelineCue = {id: string; start: number; end: number} & (
  {type: 'marker'} |
  TextCue |
  {type: 'insert'; insert: MediaInsert; in?: number; out?: number}
)
export type CameraMode = 'guided' | 'scripted' | 'free'
export type Crop = Required<Pick<Framing,'x'|'y'|'zoom'>>
export type CameraKeyframe = {
  time: number
  hold?: number
  /** Curve for the move into this frame. */
  easing?: EasingName
} & ((CameraPosition & {longitude?: 'shortest' | 'direct'}) | Crop)
export interface CameraTrack {
  mode?: CameraMode
  keyframes: CameraKeyframe[]
  returnDuration?: number
}
export interface GuideCamera {
  readonly mode: CameraMode
  readonly returning: boolean
  freeLook(): void
  returnToGuide(seconds?: number): void
}
export interface GuideChange {
  sceneId: string
  mode: CameraMode
  returning: boolean
  reason: 'start' | 'pointer' | 'wheel' | 'host' | 'reduced-motion' | 'return' | 'joined' | 'end'
}
export interface TimelineSpec {
  duration: number
  camera?: CameraTrack
  captionLanguage?: string
  video?: TimelineRange
  tracks?: TimelineTrack[]
  cues?: TimelineCue[]
}
export type TimelineState = 'paused' | 'buffering' | 'playing' | 'suspended' | 'ended'
export interface TimelineSnapshot {
  readonly sceneId: string
  readonly currentTime: number
  readonly duration: number
  readonly state: TimelineState
  readonly activeCueIds: readonly string[]
}
export interface SceneTimeline extends TimelineSnapshot {
  readonly camera: GuideCamera | null
  readonly paused: boolean
  readonly ended: boolean
  play(): Promise<void>
  pause(): void
  resume(): Promise<void>
  replay(): Promise<void>
  /** Clamp to the scene. Preserve play intent except when seeking to the end. */
  seek(seconds: number): void
}
export interface TimelineError {
  sceneId: string
  role: 'scene' | 'insert' | 'track' | 'audio'
  id?: string
  error: unknown
}
export type AdvancePolicy='manual'|'auto'
export interface RouteStep {
  id:string
  sceneId:string
  title?:string
  advance?:AdvancePolicy
}
export interface RouteSpec {
  steps:RouteStep[]
  policy?:AdvancePolicy
}
export interface Bookmark {stepId:string; time:number}
export interface ControlsOptions {
  /** Seconds before hiding during playback. Zero keeps the toolbar visible. */
  autoHide?:number
}
export interface PlaybackControls {
  readonly element:HTMLElement
  show():void
  hide():void
  destroy():void
}
export interface RouteSnapshot {
  state:TimelineState|'waiting'|'finished'|'off-route'|'loading'|'error'
  step:Readonly<RouteStep>|null
  index:number
  count:number
  policy:AdvancePolicy
  advance:AdvancePolicy
  waiting:boolean
  canNext:boolean
  canPrevious:boolean
  time:number
  duration:number
  globalTime:number
  globalDuration:number
}
export interface TourRoute {
  readonly steps:readonly Readonly<RouteStep>[]
  readonly snapshot:Readonly<RouteSnapshot>
  setPolicy(policy:AdvancePolicy):void
  play():Promise<void>
  pause():void
  replay():Promise<void>
  next():boolean
  previous():boolean
  goTo(stepId:string,play?:boolean):void
  seek(seconds:number):void
  seekGlobal(seconds:number):void
  save():Bookmark|null
  resume(bookmark:Bookmark,play?:boolean):void
}
export type MediaEventMap = {
  [K in 'mediaReady' | 'mediaChange' | 'mediaEnded' | 'mediaBlocked' | 'mediaError']: CustomEvent<MediaEventDetail>
} & {
  [K in 'timelineChange' | 'timelineTime' | 'timelineCues' | 'timelineEnded']: CustomEvent<TimelineSnapshot>
} & {
  timelineError: CustomEvent<TimelineError>
  routeChange: CustomEvent<Readonly<RouteSnapshot>>
  routeTime: CustomEvent<Readonly<RouteSnapshot>>
  audioChange: CustomEvent<{muted:boolean;volume:number}>
  guideChange: CustomEvent<GuideChange>
  guideInterrupted: CustomEvent<GuideChange>
  captionChange: CustomEvent<{enabled:boolean;language:string|null;languages:readonly string[]}>
  textChange: CustomEvent<{sceneId:string;cues:readonly TextCue[]}>
  insertChanged: CustomEvent<InsertEventDetail>
  framingChanged: CustomEvent<FramingState>
}
export type ViewerCanvas = {
  addEventListener<K extends keyof MediaEventMap>(type: K, listener: (this: HTMLCanvasElement, event: MediaEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void
  removeEventListener<K extends keyof MediaEventMap>(type: K, listener: (this: HTMLCanvasElement, event: MediaEventMap[K]) => void, options?: boolean | EventListenerOptions): void
} & HTMLCanvasElement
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

export interface Hotspot extends Direction, LinkOptions {
  id: string
  label: string
  target?: string
  /** Mutually exclusive with target. Cancel hotspotClick to intercept either action. */
  insert?: MediaInsert
}
export interface Polygon extends LinkOptions { id: string; label: string; vertices: Direction[]; target?: string }
export type SceneSpec = {
  id: string
  /** Opt in to a single, initially paused scene clock. */
  timeline?: TimelineSpec
  northLng?: number
  view?: Partial<CameraPosition>
  hotspots?: Hotspot[]
  polygons?: Polygon[]
} & ({type: 'sphere'; source: string; options?: SphereOptions}
  | {type: 'multires'; source: TileSource; levels: Level[]; options?: ZoomOptions}
  | FlatSource | TiledImage | VideoSphere)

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
  readonly canvas: ViewerCanvas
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
  /** Load the first stop paused. Each route scene needs a timeline. */
  setRoute(scenes: SceneSpec[], route: RouteSpec, defaults?: TourOptions): this
  readonly route: TourRoute | null
  /** Mount an optional, keyboard-accessible toolbar for the current route. */
  mountControls(options?:ControlsOptions):PlaybackControls
  goToScene(id: string, options?: LinkOptions): this
  getSceneId(): string | null
  /** Video for the committed scene. Remains available on the final frame. */
  readonly media: Playback | null
  /** Available after the guided scene commits. Read again on sceneChanged. */
  readonly timeline: SceneTimeline | null
  readonly captions: CaptionSettings
  readonly audio: AudioMixer
  readonly insertMedia: Playback | null
  openMedia(insert: MediaInsert): this
  closeMedia(): this
  setFraming(frame: Framing): this
  /** Snapshot of the active flat frame, or null for panoramic scenes. */
  getFraming(): FramingState | null
  resetFraming(): this
  /** Move the crop and zoom independently of video playback. Duration is in seconds. */
  animateFraming(frame: Omit<Framing,'fit'>, options: TweenTiming): TweenHandle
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
