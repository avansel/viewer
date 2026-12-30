import { MathUtils } from 'three'
import type { CameraPosition } from '../Types'

type Sample = { lat: number; lng: number; time: number }
type Point = { x: number; y: number }
type Velocity = { lat: number; lng: number }

const { degToRad, radToDeg, clamp } = MathUtils
const historyMs = 160
const holdMs = 300
export type DragSettings = { direct: boolean; gain: number; decayMs: number }

// Both projection modes approach the target in field-of-view units.
export const smoothing = (seconds: number) => 1 - Math.exp(-9 * seconds)
export function approach(from: number, to: number, alpha: number, span: number) {
  return alpha === 1 || Math.abs(to-from) < Math.max(1e-9,span/10000) ? to : from+(to-from)*alpha
}

// Project the grabbed ray back onto the pointer's new screen position.
// With a level horizon and a perspective camera its elevation satisfies
// sin(elevation) = (sin(pitch) + v*cos(pitch))/sqrt(1 + u*u + v*v).
export function trackPoint(
  start: CameraPosition,
  origin: Point,
  to: Point,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  gain: number
) {
  const f = Math.max(1, rect.height) / (2 * Math.tan(degToRad(start.fov / 2)))
  const u0 = (origin.x - rect.left - rect.width / 2) / f
  const v0 = (rect.top + rect.height / 2 - origin.y) / f
  const u = u0 + ((to.x - origin.x) * gain) / f
  const v = v0 - ((to.y - origin.y) * gain) / f
  const p0 = degToRad(start.lat)
  const alt = (Math.sin(p0) + v0 * Math.cos(p0)) / Math.hypot(1, u0, v0)
  const value = (alt * Math.hypot(1, u, v)) / Math.hypot(1, v)
  const p = Math.asin(clamp(value, -1, 1)) - Math.atan(v)
  const d0 = Math.cos(p0) - v0 * Math.sin(p0)
  const d = Math.cos(p) - v * Math.sin(p)
  // A level horizon cannot track every off-axis ray near a pole.
  // Blend into angular drag before the exact solution becomes singular.
  const weight = MathUtils.smoothstep(Math.min(d0, d), 0.08, 0.36)
  const flatYaw = Math.atan(u0) - Math.atan(u)
  const exactYaw = Math.atan2(u0, Math.max(1e-8, d0)) - Math.atan2(u, Math.max(1e-8, d))
  const flatPitch = p0 + Math.atan(v0) - Math.atan(v)
  return {
    lat: clamp(radToDeg(flatPitch + (p - flatPitch) * weight), -89.99, 89.99),
    lng: start.lng + radToDeg(flatYaw + (exactYaw - flatYaw) * weight)
  }
}

export class DragMotion {
  config: DragSettings = { direct: true, gain: 1, decayMs: 360 }
  private samples: Sample[] = []
  private velocity?: Velocity
  private stamp = 0

  get moving() {
    return !!this.velocity
  }
  get speed() {
    return this.velocity ? Math.hypot(this.velocity.lat, this.velocity.lng) : 0
  }
  stop() {
    this.samples = []
    this.velocity = undefined
  }
  sample(time: number, { lat, lng }: CameraPosition) {
    const a = this.samples
    const prev = a[a.length - 1]
    // A stationary mouse can keep emitting events. Time the pause from the
    // last actual change, and keep the origin if a flick fits in one tick.
    if (prev && lat === prev.lat && lng === prev.lng) return
    if (prev && time <= prev.time) {
      time = prev.time
      if (a.length > 1) a.pop()
    }
    a.push({ time, lat, lng })
    while (a.length > 2 && a[1].time <= time - historyMs) a.shift()
  }
  release(time: number, fov: number, now = performance.now()) {
    const a = this.samples
    this.stop()
    const last = a[a.length - 1]
    const idle = last ? Math.max(0, time - last.time) : 0
    if (!this.config.direct || this.config.decayMs <= 0 || a.length < 2 || idle >= holdMs) return idle
    // Average over the last continuous stroke. Lifting a finger often slows
    // the last few pixels. A deliberate reversal starts a new stroke.
    let lat = 0,
      lng = 0,
      elapsed = 0
    for (let i = a.length - 1; i > 0 && elapsed < historyMs; i--) {
      const dt = a[i].time - a[i - 1].time
      const dy = a[i].lat - a[i - 1].lat,
        dx = a[i].lng - a[i - 1].lng
      if (i < a.length - 1 && dt >= historyMs) break
      if (Math.hypot(lat, lng) > fov * 0.008 && dy * lat + dx * lng < 0) break
      const fraction = dt > 0 ? Math.min(1, (historyMs - elapsed) / dt) : 1
      lat += dy * fraction
      lng += dx * fraction
      elapsed += dt * fraction
    }
    const k = ((1 - MathUtils.smoothstep(idle, 110, holdMs)) * 1000) / Math.max(elapsed, 16)
    this.launch({ lat: lat * k, lng: lng * k }, fov, now)
    return idle
  }
  launch({ lat, lng }: Velocity, fov: number, now = performance.now()) {
    this.stop()
    if (!this.config.direct || this.config.decayMs <= 0) return
    const speed = Math.hypot(lat, lng)
    if (speed < fov * 0.04) return
    const scale = Math.min(1, (3.25 * fov) / speed)
    this.velocity = { lat: lat * scale, lng: lng * scale }
    // Event timestamps can have a different time origin from the render loop in WebKit.
    this.stamp = now
  }
  advance(now: number, current: CameraPosition, bounds?: Velocity) {
    if (!this.velocity) return
    if (this.config.decayMs <= 0) {
      this.stop()
      return
    }
    const dt = Math.max(0, now - this.stamp)
    if (!dt) return
    this.stamp = now
    // decayMs is the time until 10% of the release velocity remains.
    const tau = this.config.decayMs / Math.LN10
    const friction = Math.exp(-dt / tau)
    const travel = (tau * (1 - friction)) / 1000
    const velocity = this.velocity
    const lat = current.lat + velocity.lat * travel
    const lng = current.lng + velocity.lng * travel
    const next = {...current,
      lat: bounds ? clamp(lat,0,bounds.lat) : clamp(lat,-89.99,89.99),
      lng: bounds ? clamp(lng,0,bounds.lng) : lng
    }
    // Stop only the blocked component so diagonal motion can slide along an edge.
    if (bounds ? lat<=0 || lat>=bounds.lat : Math.abs(next.lat)>=89.99) velocity.lat = 0
    if (bounds && (lng<=0 || lng>=bounds.lng)) velocity.lng = 0
    velocity.lng *= friction
    velocity.lat *= friction
    if (Math.hypot(velocity.lng, velocity.lat) < current.fov * 0.008) this.stop()
    return next
  }
}
