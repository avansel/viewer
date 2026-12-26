import { Tweens } from './Tweens'
import { easings } from './easings'
import type { AutoRotateOptions, AutoRotateState, AutoRotateStatus, TweenHandle } from '../../../index'

type Settings = Required<AutoRotateOptions>
const defaults: Settings = {
  enabled: false, delay: 3, speed: 3, direction: 'right',
  accelerationDuration: 2, accelerationEasing: 'easeInOutCubic',
  resumeAfterInteraction: true, resumeDelay: 5,
  decelerationDuration: 1, decelerationEasing: 'easeOutCubic',
  allowReducedMotion: false
}

function configure(current: Settings, patch: AutoRotateOptions): Settings {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Expected auto-rotation options')
  const next = {...current, ...patch}
  for (const key of Object.keys(patch)) {
    if (!Object.hasOwnProperty.call(defaults, key)) throw new TypeError('Unknown auto-rotation option ' + key)
    const value = next[key as keyof Settings]
    if (key === 'direction') {
      if (value !== 'left' && value !== 'right') throw new TypeError('Expected left or right')
    } else if (key.endsWith('Easing')) {
      if (typeof value !== 'function' && !(typeof value === 'string' && Object.hasOwnProperty.call(easings, value)))
        throw new TypeError('Invalid ' + key)
    } else if (typeof defaults[key as keyof Settings] === 'boolean') {
      if (typeof value !== 'boolean') throw new TypeError('Invalid ' + key)
    } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new RangeError(key + ' must be finite and nonnegative')
    }
  }
  return next
}

// The viewer loop supplies the only clock. A scoped Tween group lets us advance
// just the velocity envelope in small steps, without ticking user jobs twice.
export class AutoRotate {
  private readonly ramp = new Tweens()
  private job?: TweenHandle
  private settings = {...defaults}
  private phase: AutoRotateState = 'disabled'
  private velocity = 0
  private remaining = 0
  private ready = false
  private reduced = false
  private held = false
  private interrupted = false
  private destroyed = false

  private get blocked() { return this.reduced && !this.settings.allowReducedMotion }
  private get target() { return this.settings.speed * (this.settings.direction === 'left' ? -1 : 1) }

  status(suspended = false): AutoRotateStatus {
    const { enabled } = this.settings
    const paused = this.held || this.blocked || suspended || (this.phase === 'rotating' && !this.velocity) ||
      (this.interrupted && !this.settings.resumeAfterInteraction)
    const state = paused && this.phase !== 'disabled' ? 'paused' : this.phase
    return {
      enabled, state, reducedMotion: this.reduced,
      running: state === 'accelerating' || state === 'rotating' || state === 'decelerating',
      velocity: state === 'paused' ? 0 : this.velocity,
      remainingDelay: this.phase === 'waiting' ? this.remaining : 0
    }
  }

  private reset() {
    this.job?.cancel()
    this.job = undefined
    this.velocity = 0
    this.remaining = 0
    this.phase = 'disabled'
  }

  private wait(seconds: number) {
    this.reset()
    if (!this.settings.enabled) return
    this.phase = 'waiting'
    this.remaining = seconds
  }

  // Called on request, including retries. A failed load never re-arms the clock.
  loading() {
    this.ready = false
    this.interrupted = false
    this.wait(this.settings.delay)
  }

  loaded() {
    this.ready = true
    this.interrupted = false
    this.wait(this.settings.delay)
  }

  failed() {
    this.ready = false
    this.reset()
    if (this.settings.enabled) this.phase = 'paused'
  }

  reducedMotion(reduce: boolean) {
    if (reduce === this.reduced) return
    this.reduced = reduce
    if (this.blocked) this.wait(this.interrupted ? this.settings.resumeDelay : this.settings.delay)
  }

  set(options: boolean | AutoRotateOptions) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const patch = typeof options === 'boolean' ? {enabled: options} : options
    const old = this.settings
    const next = configure(old, patch)
    this.settings = next
    if (patch.enabled === false) {
      if (old.enabled) this.stop()
      return
    }
    if (!next.enabled) return
    if (this.blocked && old.allowReducedMotion) {
      this.wait(this.interrupted ? next.resumeDelay : next.delay)
    } else if (!old.enabled) {
      this.interrupted = false
      this.wait(next.delay)
    } else if (this.phase === 'paused') {
      return
    } else if (this.phase === 'waiting') {
      if (this.interrupted && old.resumeDelay !== next.resumeDelay) this.remaining = next.resumeDelay
      if (!this.interrupted && old.delay !== next.delay) this.remaining = next.delay
    } else if (old.speed !== next.speed || old.direction !== next.direction ||
        (this.phase === 'accelerating' && (old.accelerationDuration !== next.accelerationDuration ||
          old.accelerationEasing !== next.accelerationEasing))) {
      this.transition(false)
    }
  }

  start() {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    this.settings.enabled = true
    this.held = this.interrupted = false
    if (!this.ready || this.blocked) this.wait(this.settings.delay)
    else if (this.phase === 'decelerating') this.transition(false)
    else if (this.phase !== 'rotating' && this.phase !== 'accelerating') this.wait(0)
  }

  stop() {
    if (this.phase === 'decelerating') return
    this.settings.enabled = false
    const brake = !this.held && !this.blocked && this.velocity !== 0
    this.held = this.interrupted = false
    if (brake) this.transition(true)
    else this.reset()
  }

  pause() {
    if (this.settings.enabled) this.held = true
    else this.reset()
  }

  resume() {
    if (!this.settings.enabled) return
    const manuallyPaused = this.held
    this.held = false
    if (this.interrupted && (!manuallyPaused || !this.settings.resumeAfterInteraction)) {
      this.interrupted = false
      this.wait(0)
    }
  }

  interrupt = () => {
    if (this.phase === 'disabled') return
    this.interrupted = this.ready && this.settings.enabled
    this.wait(this.interrupted ? this.settings.resumeDelay : this.settings.delay)
  }

  private transition(stopping: boolean) {
    const s = this.settings
    const duration = stopping ? s.decelerationDuration : s.accelerationDuration
    const easing = stopping ? s.decelerationEasing : s.accelerationEasing
    const to = stopping ? 0 : this.target
    this.phase = stopping ? 'decelerating' : 'accelerating'
    this.remaining = duration
    this.job = this.ramp.start(this, 'velocity', {
      from: this.velocity, to, duration,
      easing: typeof easing === 'function' ? t => {
        const fraction = easing(t)
        if (!Number.isFinite(fraction)) throw new RangeError('Invalid auto-rotation easing result')
        return Math.min(1, Math.max(0, fraction))
      } : easing,
      update: value => { this.velocity = value },
      onComplete: () => { this.phase = stopping ? 'disabled' : 'rotating' }
    })
  }

  // Return signed degrees. Split frames at delay/ramp boundaries so a partial
  // frame never counts as a full frame at cruising speed.
  advance(delta: number): number {
    if (!this.ready || this.held || this.blocked || this.phase === 'disabled' ||
        (this.interrupted && !this.settings.resumeAfterInteraction)) return 0
    if (this.phase === 'waiting') {
      const elapsed = Math.min(delta, this.remaining)
      this.remaining -= elapsed
      if (this.remaining > 1e-10) return 0
      delta -= elapsed
      this.interrupted = false
      this.transition(false)
    }
    let distance = 0
    while (delta > 0 && this.job?.state === 'running') {
      const dt = Math.min(delta, this.remaining || delta, 1 / 120)
      const before = this.velocity
      const job = this.job
      this.ramp.tick(dt)
      if (job !== this.job) return 0
      if (job.state === 'cancelled') {
        this.settings.enabled = false
        this.reset()
        return 0
      }
      distance += (before / 2 + this.velocity / 2) * dt
      this.remaining = Math.max(0, this.remaining - dt)
      delta -= dt
    }
    return distance + this.velocity * delta
  }

  destroy() {
    this.destroyed = true
    this.settings.enabled = false
    this.ready = false
    this.reset()
  }
}
