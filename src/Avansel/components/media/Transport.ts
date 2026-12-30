import type { Playback, PlaybackOptions, MediaEventDetail } from '../../../../index'
import { level, time } from './options'

export type MediaOrigin = Pick<MediaEventDetail, 'role' | 'source' | 'sceneId' | 'id'>
export type Notify = (event: string, error?: unknown) => void

export function report(canvas: HTMLCanvasElement, origin: MediaOrigin, playback: Playback | null,
  event: string, error?: unknown) {
  const detail: MediaEventDetail = {...origin, playback, event, error}
  const type = event === 'blocked' ? 'mediaBlocked' : event === 'error' ? 'mediaError' :
    event === 'ended' ? 'mediaEnded' : event === 'ready' ? 'mediaReady' : 'mediaChange'
  canvas.dispatchEvent(new CustomEvent(type, {detail}))
}

// Shared clock for a video surface, an insert or an independent audio track.
// Starting a request is separate from play so a deferred poster needs no decoder.
export class Transport implements Playback {
  private readonly events = new AbortController()
  private pendingTime?: number
  private requested = false
  private cancelRewind?: () => void
  private gain: number
  private silent: boolean
  private output?: (seconds: number) => void
  private disconnect?: () => void

  constructor(readonly element: HTMLMediaElement, readonly source: string, options: PlaybackOptions,
    protected notify: Notify, offset?: number) {
    element.crossOrigin = 'anonymous'
    element.preload = 'auto'
    element.loop = options.loop ?? false
    this.gain = options.volume ?? 1
    this.silent = options.muted ?? false
    this.pendingTime = offset
    this.applyLevel()
    const {signal} = this.events
    element.addEventListener('loadedmetadata', () => {
      if (this.pendingTime !== undefined) this.seek(this.pendingTime)
    }, {signal})
    for (const name of ['loadedmetadata','durationchange','play','playing','waiting','pause','seeking',
      'seeked','timeupdate','ended','error']) {
      element.addEventListener(name, () => this.notify(name, element.error ?? undefined), {signal})
    }
  }

  protected check() {
    if (this.events.signal.aborted) throw new Error('Playback has been disposed')
  }

  load() {
    this.check()
    if (!this.requested) {
      this.requested = true
      this.element.src = this.source
    }
  }

  get paused() { return this.element.paused }
  get ended() { return this.element.ended }
  get duration() { return this.element.duration }
  get currentTime() { return this.pendingTime ?? this.element.currentTime }
  get volume() { return this.gain }
  get muted() { return this.silent }
  get loop() { return this.element.loop }

  route(output: (seconds: number) => void, disconnect: () => void) {
    this.output = output
    this.disconnect = disconnect
    this.applyLevel()
  }

  private applyLevel(seconds = 0) {
    if (this.output) return this.output(seconds)
    this.element.muted = this.silent
    this.element.volume = this.gain
  }

  setVolume(value: number) { this.changeLevel(value, 0) }

  protected changeLevel(value: number, seconds: number) {
    this.check()
    this.gain = level(value)
    this.applyLevel(seconds)
    this.notify('volumechange')
  }

  setMuted(muted: boolean) {
    this.check()
    this.silent = !!muted
    this.applyLevel()
    this.notify('volumechange')
  }

  setLoop(loop: boolean) {
    this.check()
    this.element.loop = loop
    this.notify('loopchange')
  }

  async play() {
    this.cancelRewind?.()
    this.load()
    try {
      await this.element.play()
    } catch (error) {
      if (!this.events.signal.aborted && error.name !== 'AbortError' && !this.element.error)
        this.notify(error.name === 'NotAllowedError' ? 'blocked' : 'error', error)
      throw error
    }
  }

  pause() { this.check(); this.cancelRewind?.(); this.element.pause() }

  seek(seconds: number) {
    time(seconds)
    this.cancelRewind?.()
    this.load()
    if (!this.element.readyState) this.pendingTime = seconds
    else {
      this.pendingTime = undefined
      this.element.currentTime = Number.isFinite(this.duration) ? Math.min(seconds, this.duration) : seconds
    }
  }

  async replay() {
    const media = this.element
    const atEnd = media.ended || (media.duration > 0 && media.currentTime >= media.duration)
    this.seek(0)
    // WebKit can still deliver the end-of-stream pause while rewinding, aborting
    // an immediate play(). Keep initial playback synchronous with the gesture.
    if (atEnd && media.seeking) {
      const wait = new AbortController()
      const {signal} = wait
      try {
        await new Promise<void>((resolve,reject) => {
          this.cancelRewind = () => {
            wait.abort()
            reject(new DOMException('Replay cancelled','AbortError'))
          }
          media.addEventListener('seeked',()=>resolve(),{signal})
          media.addEventListener('error',()=>reject(media.error),{signal})
        })
        if (signal.aborted) throw new DOMException('Replay cancelled','AbortError')
      } finally {
        if (!signal.aborted) this.cancelRewind = undefined
        wait.abort()
      }
    }
    return this.play()
  }

  dispose() {
    this.cancelRewind?.()
    this.events.abort()
    this.disconnect?.()
    this.output = this.disconnect = undefined
    this.notify = () => {}
    this.element.pause()
    this.element.removeAttribute('src')
    this.element.load()
  }
}
