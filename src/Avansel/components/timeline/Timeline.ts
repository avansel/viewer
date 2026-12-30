import type { SceneTimeline, TimelineError, TimelineSnapshot, TimelineSpec, TimelineState } from '../../../../index'
import type { Avansel } from '../../Avansel'
import { Insert } from '../media/Insert'
import { Channel } from './Channel'
import { Guide } from './Guide'
import { cuesAt } from './schedule'

export class Timeline implements SceneTimeline {
  readonly camera:Guide|null
  private cursor = 0
  private phase: TimelineState = 'paused'
  private ids: readonly string[] = Object.freeze([])
  private last?: number
  private wanted = false
  private continuing = false
  private unlocking = false
  private manual = false
  private disposed = false
  private operation = 0
  private revision = 0
  private video?: Channel
  private tracks = new Map<string,Channel>()
  private insert?: {id:string, view:Insert, video?:Channel}
  private skipped?: string
  private previous?: TimelineSnapshot

  constructor(private viewer: Avansel, readonly sceneId:string, private spec:TimelineSpec,
    private stopMotion:()=>void) {
    this.camera=spec.camera ? new Guide(viewer,this,spec.camera) : null
  }

  get duration() { return this.spec.duration }
  get currentTime() { return this.cursor }
  get activeCueIds() { return this.ids }
  get state() { return this.phase }
  get ended() { return this.cursor === this.duration }
  get paused() { return !this.wanted }
  get insertMedia() { return this.insert?.view.playback ?? null }
  private get suspended() { return this.manual || this.viewer.loop.suspended ||
    !!((this.camera || this.viewer.route) && this.viewer.controls.transitioning) }

  activate() {
    const {media,audio} = this.viewer
    this.viewer.captions?.attach(this.sceneId,this.spec)
    if (this.disposed) return
    if (media) this.video = new Channel(media,this.spec.video ?? {},error=>this.error('scene',error))
    for (const track of this.spec.tracks) {
      try {
        const player = audio.addTrack(track)
        this.tracks.set(track.id,new Channel(player,track,error=>this.error('track',error,track.id),
          track.continueAfterEnd))
      } catch (error) {
        // An independently managed tour track may already own this id.
        this.error('track',error,track.id)
        if (this.disposed) return
      }
    }
    document.addEventListener('visibilitychange',this.visibility)
    this.camera?.start()
    this.update()
  }

  private check() {
    if (this.disposed) throw new Error('Timeline has been disposed')
  }

  async play() {
    this.check()
    if (this.wanted || this.ended) return
    const token = ++this.operation
    this.wanted = true
    const audio = this.viewer.audio
    if (this.tracks.size && !audio.unlocked) {
      this.unlocking = true
      const ready = audio.unlock()
      this.update()
      try { await ready } catch (error) {
        if (token !== this.operation) return
        this.pause()
        this.error('audio',error)
        throw error
      }
      if (token !== this.operation) return
      this.unlocking = false
    }
    this.update('play')
  }

  resume() { return this.play() }

  pause() {
    this.check()
    ++this.operation
    this.wanted = this.continuing = this.unlocking = false
    this.update('pause')
  }

  seek(seconds:number) {
    this.check()
    if (!Number.isFinite(seconds)) throw new RangeError('Expected finite scene time')
    if (this.ended && seconds>=this.duration) return
    this.cursor = Math.max(0,Math.min(seconds,this.duration))
    this.last = undefined
    this.continuing = false
    this.update('seek')
  }

  replay() {
    this.check()
    this.skipped = undefined
    this.camera?.reset()
    this.seek(0)
    return this.play()
  }

  // A manually opened insert takes priority. Restore timed content on return.
  cover(active:boolean) {
    this.manual = active
    this.visibility()
  }

  visibility = () => {
    this.last = undefined
    this.update()
  }

  tick(now = performance.now()) {
    if (this.disposed || !this.wanted || this.suspended || this.unlocking) return
    // The renderer caps its animation delta. Media clocks require the actual
    // visible elapsed time, excluding paused, stalled and hidden intervals.
    if (this.last !== undefined && this.phase === 'playing' && !this.loading) {
      this.cursor = Math.min(this.duration,this.cursor+Math.max(0,now-this.last)/1000)
    }
    this.update('tick',now)
  }

  private get loading() {
    if (this.video?.loading || this.insert?.video?.loading) return true
    for (const track of this.tracks.values()) if (track.loading) return true
    return false
  }

  private error(role:TimelineError['role'], error:unknown, id?:string) {
    if (this.disposed) return
    if ((error as Error)?.name === 'NotAllowedError' && this.wanted) this.pause()
    const detail:TimelineError = {sceneId:this.sceneId,role,id,error}
    this.viewer.canvas.dispatchEvent(new CustomEvent('timelineError',{detail}))
  }

  private closeInsert() {
    const old = this.insert
    this.insert = undefined
    old?.video?.dispose()
    old?.view.dispose(false)
  }

  private resolveCues() {
    const cues = cuesAt(this.spec.cues,this.cursor)
    if (this.ids.length !== cues.length || cues.some((cue,index)=>this.ids[index]!==cue.id))
      this.ids = Object.freeze(cues.map(cue=>cue.id))
    const cue = cues.find(c=>c.type==='insert')
    if (!cue || cue.id!==this.skipped) this.skipped = undefined
    if (this.insert && (this.manual || cue?.id!==this.insert.id)) this.closeInsert()
    if (this.disposed || this.manual || !cue || this.insert || this.skipped) return
    const failed = (error:unknown)=>{
      if (this.insert?.view !== view) return
      this.skipped = cue.id
      this.closeInsert()
      this.error('insert',error,cue.id)
    }
    const view = new Insert(this.viewer,cue.insert,failed)
    const player = view.playback
    if (player) this.viewer.audio.attach(player)
    this.insert = {id:cue.id,view,video:player && new Channel(player,cue,failed)}
    view.open()
  }

  private update(action:'tick'|'seek'|'play'|'pause'='tick', now = performance.now()) {
    if (this.disposed) return
    // Pin native playheads to the exact paused frame, even when a decoder
    // was still starting. Only a user seek should finish a camera return.
    const seek = action!=='tick'
    const revision = ++this.revision
    const reached = this.ended && this.phase !== 'ended'
    if (reached) {
      this.continuing = this.wanted && !this.unlocking
      ++this.operation
      this.wanted = this.unlocking = false
      this.stopMotion()
    }
    if (revision !== this.revision) return
    this.camera?.update(action==='seek')
    if (revision !== this.revision) return
    this.resolveCues()
    if (revision !== this.revision) return
    this.viewer.captions?.at(this.cursor)
    if (revision !== this.revision) return
    const running = this.wanted && !this.unlocking && !this.suspended
    this.video?.align(this.cursor,running,seek || reached,true)
    this.insert?.video?.align(this.cursor,running,seek,true)
    const audio = this.viewer.audio
    for (const [id,channel] of this.tracks) {
      const player = audio.getTrack(id)
      if (player !== channel.player) {
        channel.dispose()
        this.tracks.delete(id)
      } else if (this.continuing && channel.tail) {
        // A seek may have skipped the track's start. Align once, then let
        // the loop continue independently while the visitor explores.
        if (reached) channel.align(this.cursor,!this.suspended,seek,false)
        if (this.suspended) channel.pause()
        else channel.run(true)
      } else if (!audio.selected(player)) channel.disable()
      else channel.align(this.cursor,running,seek,false)
    }
    if (revision !== this.revision) return
    const ready = !this.loading
    if (running) {
      this.video?.run(ready)
      this.insert?.video?.run(ready)
      for (const channel of this.tracks.values()) channel.run(ready)
    }
    this.phase = this.ended ? 'ended' : !this.wanted ? 'paused' : this.suspended ? 'suspended' :
      this.unlocking || !ready ? 'buffering' : 'playing'
    this.last = this.phase === 'playing' ? now : undefined
    this.publish(reached)
  }

  private publish(reached:boolean) {
    const old = this.previous
    if (old?.currentTime === this.cursor && old.state === this.phase && old.activeCueIds === this.ids) return
    const snapshot:TimelineSnapshot = Object.freeze({sceneId:this.sceneId,currentTime:this.cursor,
      duration:this.duration,state:this.phase,activeCueIds:this.ids})
    this.previous = snapshot
    const send = (name:string) => {
      if (this.previous === snapshot && !this.disposed)
        this.viewer.canvas.dispatchEvent(new CustomEvent(name,{detail:snapshot}))
    }
    if (old?.state !== this.phase) send('timelineChange')
    if (old?.activeCueIds !== this.ids) send('timelineCues')
    if (old?.currentTime !== this.cursor) send('timelineTime')
    if (reached) send('timelineEnded')
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    ++this.operation
    ++this.revision
    this.wanted = this.continuing = false
    document.removeEventListener('visibilitychange',this.visibility)
    this.camera?.dispose()
    this.viewer.captions?.clear()
    this.video?.dispose()
    this.video = undefined
    this.closeInsert()
    for (const [id,channel] of this.tracks) {
      channel.dispose()
      if (this.viewer.audio.getTrack(id) === channel.player) this.viewer.audio.removeTrack(id)
    }
    this.tracks.clear()
    this.stopMotion = undefined
    this.viewer = undefined
  }
}
