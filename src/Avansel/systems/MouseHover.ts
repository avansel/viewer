import { MathUtils } from 'three'
import type { MouseHoverOptions } from '../../../index'

// A temporary projection offset. The base camera pose, manual motion and
// auto-rotation never integrate this displacement.
export class MouseHover {
  private settings = { enabled: false, maxAngle: 2, smoothing: .18 }
  private x = 0
  private y = 0
  lng = 0
  lat = 0
  reduced = false

  get enabled() { return this.settings.enabled && !this.reduced }

  set(options: boolean | MouseHoverOptions) {
    const patch = typeof options === 'boolean' ? { enabled: options } : options
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Expected mouse hover options')
    const next = {...this.settings, ...patch}
    for (const key of Object.keys(patch)) {
      if (!Object.hasOwnProperty.call(this.settings, key)) throw new TypeError('Unknown mouse hover option ' + key)
    }
    if (typeof next.enabled !== 'boolean') throw new TypeError('Expected a boolean for enabled')
    if (!Number.isFinite(next.maxAngle) || next.maxAngle < 0 || next.maxAngle > 15)
      throw new RangeError('maxAngle must be between 0 and 15 degrees')
    if (!Number.isFinite(next.smoothing) || next.smoothing < 0)
      throw new RangeError('smoothing must be finite and nonnegative')
    this.settings = next
  }

  point(clientX: number, clientY: number, rect: DOMRect) {
    if (!this.enabled || !rect.width || !rect.height) return
    this.x = MathUtils.clamp(2 * (clientX - rect.left) / rect.width - 1, -1, 1)
    this.y = MathUtils.clamp(1 - 2 * (clientY - rect.top) / rect.height, -1, 1)
  }

  leave = () => { this.x = this.y = 0 }

  reset() {
    this.leave()
    const changed = !!(this.lng || this.lat)
    this.lng = this.lat = 0
    return changed
  }

  advance(delta: number, fov: number) {
    if (!this.enabled) return this.reset()
    const {maxAngle, smoothing} = this.settings
    const limit = Math.min(maxAngle, fov * .08)
    const alpha = smoothing ? 1 - Math.exp(-delta / smoothing) : 1
    const approach = (a: number, b: number) => alpha === 1 || Math.abs(b - a) < .0001 ? b : a + (b - a) * alpha
    const lng = approach(this.lng, this.x * limit)
    const lat = approach(this.lat, this.y * limit)
    const changed = this.lng !== lng || this.lat !== lat
    this.lng = lng
    this.lat = lat
    return changed
  }
}
