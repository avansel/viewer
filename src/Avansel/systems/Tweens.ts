import { easings } from './easings'
import type { TweenHandle, TweenOptions, TweenState, TweenValue } from '../../../index'

type Frame = number | Record<string, number>
type Job = {
  target: object
  channel: string
  advance: (delta: number) => boolean
  finish: (completed: boolean) => void
}

function seconds(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Expected finite nonnegative seconds')
}

function checkFrame(value: Frame, keys?: string[]) {
  if (keys === undefined) {
    if (Number.isFinite(value)) return
  } else if (value && typeof value === 'object' && !Array.isArray(value) &&
      keys.length && Object.keys(value).length === keys.length &&
      keys.every(key => Object.prototype.hasOwnProperty.call(value, key) && Number.isFinite(value[key]))) return
  throw new TypeError('Expected finite numbers or matching nonempty numeric records')
}

function interpolation(from: Frame, to: Frame, keys?: string[]) {
  const mix = (a: number, b: number, t: number) => a === b ? a : a * (1 - t) + b * t
  if (!keys) return (t: number) => mix(from as number, to as number, t)
  const start = from as Record<string, number>, end = to as Record<string, number>
  return (t: number) => Object.fromEntries(keys.map(key => [key, mix(start[key], end[key], t)]))
}

// A retained terminal handle must not retain its target, callbacks or the viewer.
class Handle implements TweenHandle {
  private status: TweenState
  get state() { return this.status }

  constructor(public job?: Job) { this.status = job ? 'running' : 'cancelled' }
  pause() { if (this.status === 'running') this.status = 'paused' }
  resume() { if (this.status === 'paused') this.status = 'running' }
  cancel() { this.end(false) }

  private end(completed: boolean) {
    const job = this.job
    if (!job) return
    this.job = undefined
    this.status = completed ? 'completed' : 'cancelled'
    try { job.finish(completed) } catch (error) { report(error) }
  }

  tick(delta: number) {
    if (this.status !== 'running') return
    try {
      if (this.job?.advance(delta)) this.end(true)
    } catch (error) {
      this.cancel()
      report(error)
    }
  }
}

// A user callback must not stop the renderer or other channels.
function report(error: unknown) {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error)
  else console.error(error)
}

export class Tweens {
  private active = new Set<Handle>()
  private cancelling?: (target: object, channel: string) => boolean

  start<T extends TweenValue<T>>(target: object, channel: string, options: TweenOptions<T>): TweenHandle
  start(target: object, channel: string, options: TweenOptions<Frame>): TweenHandle {
    const { duration, delay = 0, easing = 'linear', interpolate, update, onComplete, onCancel } = options
    seconds(duration)
    seconds(delay)
    if (!target || typeof target !== 'object' || typeof channel !== 'string' || !channel.trim())
      throw new TypeError('A target object and channel name are required')
    if (typeof update !== 'function' || [interpolate, onComplete, onCancel].some(
      fn => fn !== undefined && typeof fn !== 'function')) throw new TypeError('Invalid tween callback')
    if (typeof easing !== 'function' && (typeof easing !== 'string' ||
        !Object.prototype.hasOwnProperty.call(easings, easing))) throw new TypeError('Unknown easing')
    const ease = typeof easing === 'function' ? easing : easings[easing]
    const keys = typeof options.from === 'number' ? undefined : Object.keys(options.from)
    checkFrame(options.from, keys)
    checkFrame(options.to, keys)
    const copy = (value: Frame) => typeof value === 'number' ? value : {...value}
    const from = copy(options.from), to = copy(options.to)
    const sample = interpolation(from, to, keys)

    // Never let cleanup callbacks reintroduce a writer for a removed target.
    if (this.cancelling?.(target, channel)) return new Handle()

    let elapsed = 0, rounding = 0
    const handle = new Handle({
      target, channel,
      advance: delta => {
        // Compensated summation keeps long, high refresh-rate runs on time.
        const step = delta - rounding
        const next = elapsed + step
        rounding = (next - elapsed) - step
        elapsed = next
        const tolerance = Number.EPSILON * 16 * elapsed
        if (elapsed + tolerance < delay) return false
        const time = Math.max(0, elapsed - delay)
        const done = time + tolerance >= duration
        let value: Frame
        if (done || time === 0) value = copy(done ? to : from)
        else {
          const progress = ease(time / duration)
          if (!Number.isFinite(progress)) throw new RangeError('Easing must return a finite number')
          value = interpolate ? interpolate(copy(from), copy(to), progress) : sample(progress)
          checkFrame(value, keys)
        }
        if (handle.state === 'running') update(value)
        return done
      },
      finish: completed => {
        this.active.delete(handle)
        if (completed) onComplete?.()
        else onCancel?.()
      }
    })

    const previous = [...this.active].find(h => h.job?.target === target && h.job.channel === channel)
    this.active.add(handle)
    previous?.cancel()
    if (!duration && !delay) handle.tick(0)
    return handle
  }

  cancel(target?: object, channel?: string) {
    const previous = this.cancelling
    const matches = (owner: object, name: string) =>
      (target === undefined || target === owner) && (channel === undefined || name === channel)
    this.cancelling = (owner, name) => matches(owner, name) || previous?.(owner, name)
    try {
      for (const handle of [...this.active]) {
        const job = handle.job
        if (job && matches(job.target, job.channel)) handle.cancel()
      }
    } finally { this.cancelling = previous }
  }

  tick(delta: number) {
    seconds(delta)
    if (!this.active.size || !delta) return
    // A callback can start, cancel or replace another tween during this frame.
    for (const handle of [...this.active]) handle.tick(delta)
  }
}
