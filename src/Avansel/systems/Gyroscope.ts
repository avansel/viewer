import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import type { Direction, GyroscopeOptions, GyroscopeState } from '../../../index'
import { normLat, normLng } from '../components/utils'

type Reading = Pick<DeviceOrientationEvent,'alpha'|'beta'|'gamma'>
const up = new Vector3(0,0,1)
const { degToRad, radToDeg } = MathUtils

// DeviceOrientation uses intrinsic Z, X', Y'' rotations. In earth coordinates
// +Z is up. Look through the back of the screen, keeping the panorama level.
export class RelativeOrientation {
  private angles = new Euler()
  private screen = new Quaternion()
  private raw = new Quaternion()
  private filtered = new Quaternion()
  private ray = new Vector3()
  private previous = new Vector3()
  private angle?: number
  private ready = false
  private pending = false

  reset() { this.ready = this.pending = false }

  sample({alpha,beta,gamma}:Reading, screenAngle:number) {
    if (![alpha,beta,gamma,screenAngle].every(Number.isFinite)) return false
    if (screenAngle !== this.angle) this.reset()
    this.angle = screenAngle
    this.raw.setFromEuler(this.angles.set(degToRad(beta),degToRad(gamma),degToRad(alpha),'ZXY'))
      .multiply(this.screen.setFromAxisAngle(up, -degToRad(screenAngle)))
    if (!this.ready) {
      // Take the baseline on the first reading, even if more readings arrive
      // before the first animation frame. Never queue older poses.
      this.filtered.copy(this.raw)
      this.previous.set(0,0,-1).applyQuaternion(this.raw)
      this.ready = true
    } else this.pending = true
    return true
  }

  advance(delta:number, smoothing:number, from:Direction): Direction | undefined {
    if (!this.pending) return
    if (smoothing > 0) this.filtered.slerp(this.raw, 1-Math.exp(-delta/smoothing))
    else {
      this.filtered.copy(this.raw)
      this.pending = false
    }
    const v = this.ray.set(0,0,-1).applyQuaternion(this.filtered)
    const p = this.previous
    // Heading becomes indeterminate when looking straight up or down. Ignore
    // azimuth at the pole and the half turn when crossing its singularity.
    const stable = Math.abs(v.z) < .999 && Math.abs(p.z) < .999
    const turn = stable ? radToDeg(Math.atan2(v.x*p.y-v.y*p.x, v.x*p.x+v.y*p.y)) : 0
    const yaw = Math.abs(turn) > 90 && Math.abs(v.z) > .95 && Math.abs(p.z) > .95 ? 0 : turn
    const pitch = (r: Vector3) => Math.atan2(r.z, Math.hypot(r.x,r.y))
    const tilt = radToDeg(pitch(v)-pitch(p))
    p.copy(v)
    if (Math.abs(yaw) + Math.abs(tilt) < 1e-9) return
    return {lng:normLng(from.lng+yaw), lat:normLat(from.lat+tilt)}
  }
}

type Sensor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }
type Policy = { allowsFeature?: (name:string) => boolean }

function sensor(): Sensor | undefined {
  const doc = document as Document & { permissionsPolicy?:Policy, featurePolicy?:Policy }
  const policy = doc.permissionsPolicy ?? doc.featurePolicy
  if (!window.isSecureContext || ['accelerometer','gyroscope'].some(key => policy?.allowsFeature?.(key) === false)) return
  return window.DeviceOrientationEvent as Sensor | undefined
}

export class Gyroscope {
  private readonly tracker = new RelativeOrientation()
  private state: GyroscopeState = 'disabled'
  private session = 0
  private listening = false
  private disposed = false
  private smoothing = 0
  private timeout = 3
  private timer?: ReturnType<typeof setTimeout>
  private lastSample = 0
  private resolve?: (value: GyroscopeState) => void
  private paused = false
  private granted = false

  constructor(private canvas: HTMLCanvasElement, private claim: () => void, private release?: () => void) {
    document.addEventListener('visibilitychange', this.visibility)
  }

  status(): GyroscopeState {
    if (this.disposed || this.state !== 'disabled') return this.state
    const api = sensor()
    if (!api) return 'unsupported'
    return api.requestPermission && !this.granted ? 'permission-required' : 'disabled'
  }

  get active() { return this.state === 'active' }

  private change(value: GyroscopeState) {
    const changed = value !== this.state
    if (changed && this.active) this.release?.()
    this.state = value
    if (value !== 'starting' && value !== 'requesting') {
      this.resolve?.(value)
      this.resolve = undefined
    }
    if (changed) this.canvas.dispatchEvent(new CustomEvent('gyroscopeChange',{detail:{state:value}}))
  }

  enable({smoothing = 0, timeout = 3}: GyroscopeOptions = {}): Promise<GyroscopeState> {
    if (this.disposed) throw new Error('Viewer has been destroyed')
    if (!Number.isFinite(smoothing) || smoothing < 0 || !Number.isFinite(timeout) || timeout <= 0 || timeout > 60)
      throw new RangeError('Expected nonnegative smoothing and timeout in (0,60] seconds')
    this.smoothing = smoothing
    this.timeout = timeout
    if (this.active) return Promise.resolve(this.state)
    const api = sensor()
    if (!api) {
      this.finish('unsupported')
      return Promise.resolve('unsupported')
    }
    this.detach()
    const id = ++this.session
    this.resolve?.('disabled')
    const result = new Promise<GyroscopeState>(resolve => { this.resolve = resolve })
    const accept = (permission:string) => {
      if (id !== this.session) return
      if (permission !== 'granted') { this.finish('denied'); return }
      this.granted = true
      this.listen()
    }
    if (api.requestPermission && !this.granted) {
      // Preserve transient activation. Do not await or prompt at construction.
      try {
        const permission = api.requestPermission()
        this.change('requesting')
        Promise.resolve(permission).then(accept, () => accept('denied'))
      } catch { this.finish('denied') }
    } else accept('granted')
    return result
  }

  private listen() {
    if (document.hidden || this.paused) { this.change('paused'); return }
    this.listening = true
    window.addEventListener('deviceorientation',this.read)
    this.timer = setTimeout(this.expire, this.timeout*1000)
    this.change('starting')
  }

  // One watchdog per session, never allocate a timer for each sensor event.
  private expire = () => {
    if (!this.listening) return
    const left = 10000 - (performance.now()-this.lastSample)
    if (!this.active || left <= 0) this.finish('error')
    else this.timer = setTimeout(this.expire, left)
  }

  private read = (event:DeviceOrientationEvent) => {
    const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0
    if (!this.listening || !this.tracker.sample(event,angle)) return
    this.lastSample = performance.now()
    if (!this.active) {
      this.claim()
      if (this.listening) this.change('active')
    }
  }

  advance(delta:number, from:Direction) {
    if (this.active) return this.tracker.advance(delta,this.smoothing,from)
  }

  recenter() { this.tracker.reset() }

  suspend(paused:boolean) {
    this.paused = paused
    this.visibility()
  }

  private visibility = () => {
    if (document.hidden || this.paused) {
      if (this.listening) {
        this.detach()
        this.change('paused')
      }
    } else if (this.state === 'paused') this.listen()
  }

  private detach() {
    this.listening = false
    clearTimeout(this.timer)
    window.removeEventListener('deviceorientation',this.read)
    this.tracker.reset()
  }

  private finish(state:GyroscopeState) {
    this.session++
    this.detach()
    this.change(state)
  }

  disable() { this.finish('disabled') }

  destroy() {
    this.disposed = true
    document.removeEventListener('visibilitychange', this.visibility)
    this.disable()
  }
}
