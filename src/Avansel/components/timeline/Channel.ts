import type { TimelineRange } from '../../../../index'
import type { Transport } from '../media/Transport'
import { sample } from './schedule'

const decoderStartupMs = 240

// A timeline owns playback only while this channel belongs to the current scene.
// Native play promises can settle long after a pause, seek or replacement.
export class Channel {
  private listeners = new AbortController()
  private generation = 0
  private starting = false
  private waiting = false
  private failed = false
  private active = false
  private readonly loop: boolean
  private initialized = false
  private pendingLoopTime?: number
  private correctAfter=0
  private sampleTime=NaN
  private movingUntil=0

  constructor(readonly player: Transport, private range: TimelineRange,
    private report: (error: unknown) => void, readonly tail = false) {
    const el = player.element
    this.loop = player.loop
    // A continuing ambience track owns the end boundary as well.
    if (tail) this.range = {...range,end:undefined}
    if (this.loop && (range.in || range.out !== undefined)) player.setLoop(false)
    const {signal} = this.listeners
    el.addEventListener('loadedmetadata',()=>{
      // Seeking over a delayed start may be the first request for this file.
      // Resolve its loop position once the decoder knows the actual duration.
      if (this.pendingLoopTime === undefined || !Number.isFinite(player.duration)) return
      const {offset} = sample(this.range,this.pendingLoopTime,player.duration,true)
      this.pendingLoopTime = undefined
      player.seek(offset)
    },{signal})
    el.addEventListener('waiting',()=>{
      if (!el.paused) this.waiting = true
      this.resetProgress()
    },{signal})
    el.addEventListener('seeking',()=>this.resetProgress(),{signal})
    for (const name of ['canplay','playing','seeked','ended']) {
      el.addEventListener(name,()=>{this.waiting = false},{signal})
    }
    el.addEventListener('error',()=>this.fail(el.error),{signal})
  }

  private fail(error: unknown) {
    if (this.failed || this.listeners.signal.aborted) return
    this.failed = true
    this.pause()
    this.report(error)
  }

  private resetProgress() {
    this.sampleTime=NaN
    this.movingUntil=0
  }

  get loading() {
    const el = this.player.element
    if (!this.active || this.failed || el.ended) return false
    if (el.seeking || el.readyState<2) {
      this.resetProgress()
      return true
    }
    if (!this.waiting && el.readyState>=3) {
      this.resetProgress()
      return false
    }
    // WebKit with GStreamer can keep reporting HAVE_CURRENT_DATA while the
    // native decoder plays. Trust actual progress between samples, never a
    // pending seek. Freeze again if the playhead stops or waiting fires.
    // The Web Audio graph can also have decoded the entire remaining
    // soundtrack while the media element is still at HAVE_CURRENT_DATA.
    // At this point there is no missing range for the network to supply.
    if (el.tagName==='AUDIO' && Number.isFinite(el.duration)) {
      const ranges=el.buffered
      for (let i=0;i<ranges.length;i++) {
        if (ranges.start(i)<=el.currentTime && ranges.end(i)>=el.duration-.001) return false
      }
    }
    if (el.paused) return true
    const now=performance.now()
    const current=el.currentTime
    if (current>this.sampleTime) this.movingUntil=now+120
    this.sampleTime=current
    return now>=this.movingUntil
  }

  // Write the playhead only on entry, a discontinuity or a significant clock
  // difference. Seeking on every frame prevents native decoders from progressing.
  align(seconds: number, run: boolean, seek: boolean, visual: boolean) {
    if (this.failed) return
    const p = this.player
    const el = p.element
    if (el.error) return this.fail(el.error)
    const {active,offset} = sample(this.range,seconds,p.duration,this.loop)
    this.pendingLoopTime = this.loop && !Number.isFinite(p.duration) && offset>0 ? seconds : undefined
    const changed = active !== this.active
    this.active = active
    if (!active || !run) this.pause()
    if (!active && !visual && !(seek && el.readyState)) return
    if (!run && !seek && !this.range.in) return
    if (visual && seconds<(this.range.start ?? 0) && !seek && !this.range.in) return

    const diff = Math.abs(p.currentTime-offset)
    // A native loop may wrap a frame before or after the scene clock. Treat
    // the two sides of the boundary as neighbours, or seeking back to the
    // final millisecond can stall the entire scene at every audio loop.
    const drift = p.loop && Number.isFinite(p.duration) ? Math.min(diff,Math.abs(p.duration-diff)) : diff
    // WebKit can report a stationary playhead for several frames after
    // play/seek. Correcting that transient lag restarts the decoder, which in
    // turn pauses every sibling. Explicit timeline edits still take effect now.
    const correct = active && drift>.12 && performance.now()>=this.correctAfter && !this.loading
    const adjust = !this.initialized || seek || changed || correct
    this.initialized = true
    // A delayed track normally enters a few milliseconds after its start.
    // Don't queue a seek during metadata loading for this sub-frame offset.
    const startingNearZero = !visual && !seek && changed && !this.range.in &&
      !el.readyState && offset<.05
    if (adjust && diff>.002 && !startingNearZero) {
      // WebKit may need a fresh decoder when seeking back from natural EOF.
      if (el.ended && offset < p.duration-.01) el.load()
      this.correctAfter=performance.now()+decoderStartupMs
      this.resetProgress()
      p.seek(offset)
    } else if (active && run) p.load()
  }

  run(allowed: boolean) {
    if (!this.active || this.failed || this.listeners.signal.aborted) return
    const p = this.player
    // Let an unready source acquire data. Freeze its ready siblings at the
    // common playhead until every active source can move again.
    if (!allowed && !this.loading) return this.pause()
    if (this.starting || !p.paused || (p.ended && !this.loop)) return
    this.starting = true
    this.correctAfter=performance.now()+decoderStartupMs
    const generation = ++this.generation
    p.play().then(()=>{
      if (this.generation === generation) this.starting = false
    },error=>{
      if (this.generation !== generation) return
      this.starting = false
      if (error.name === 'NotAllowedError') this.report(error)
      else if (error.name !== 'AbortError') this.fail(error)
    })
  }

  disable() {
    this.active = false
    this.pause()
  }

  pause() {
    ++this.generation
    this.resetProgress()
    this.starting = this.waiting = false
    if (!this.player.paused) this.player.pause()
  }

  dispose() {
    this.listeners.abort()
    this.pause()
  }
}
