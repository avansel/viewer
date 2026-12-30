import type { CameraMode, CameraPosition, CameraTrack, Crop, GuideCamera, GuideChange } from '../../../../index'
import type { Avansel } from '../../Avansel'
import type { Timeline } from './Timeline'
import { easings } from '../../systems/easings'
import { normLng } from '../utils'
import { framing, time } from '../media/options'
import { controls } from '../../config.json'

type Shot = CameraPosition | Crop
const arc = (degrees:number) => normLng(degrees+180)-180
const mix = (a:number,b:number,t:number) => a+(b-a)*t

export function copyCamera(track:CameraTrack,duration:number,flat:boolean):CameraTrack {
  if (!track || !Array.isArray(track.keyframes) || !track.keyframes.length)
    throw new TypeError('Expected camera keyframes')
  const {mode='guided',returnDuration=.95} = track
  if (!['free','guided','scripted'].includes(mode)) throw new TypeError('Unknown camera mode')
  time(returnDuration)
  let previous = -1
  const keyframes = track.keyframes.map((key,index)=>{
    const {time:at,hold=0,easing='easeInOutSine'} = key
    if (time(at)<=previous || at+time(hold)>duration || (!index && at!==0))
      throw new RangeError('Start at zero and allow time between camera holds')
    if (typeof easing!=='string' || !Object.prototype.hasOwnProperty.call(easings,easing))
      throw new TypeError('Expected a named camera easing')
    previous=at+hold
    if (flat) {
      if (!('zoom' in key) || 'lng' in key || ![key.x,key.y,key.zoom].every(Number.isFinite))
        throw new TypeError('Flat frames require x, y and zoom')
      const {x,y,zoom} = framing(key)
      return {time:at,hold,easing,x,y,zoom}
    }
    if (!('lng' in key) || 'zoom' in key) throw new TypeError('Expected spherical camera angles')
    const {lng,lat,fov,longitude='shortest'} = key
    if (![lng,lat,fov].every(Number.isFinite) || Math.abs(lat)>90 || fov<controls.fovMin || fov>controls.fovMax ||
        !['shortest','direct'].includes(longitude)) throw new RangeError('Invalid spherical keyframe')
    return {time:at,hold,easing,lng,lat,fov,longitude}
  })
  return {mode,returnDuration,keyframes}
}

function blend(a:Shot,b:Shot,t:number,direct=false):Shot {
  if ('lng' in a && 'lng' in b) return {
    lat:mix(a.lat,b.lat,t),lng:a.lng+(direct ? b.lng-a.lng : arc(b.lng-a.lng))*t,fov:mix(a.fov,b.fov,t)
  }
  if ('zoom' in a && 'zoom' in b) return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),zoom:mix(a.zoom,b.zoom,t)}
  throw new TypeError('Inconsistent camera frames')
}

// Resolve the entire path at the requested scene time, including backwards seeks.
export function shotAt({keyframes}:CameraTrack,seconds:number):Shot {
  const next=keyframes.findIndex(k=>k.time>seconds)
  const a=keyframes[next<0 ? keyframes.length-1 : Math.max(0,next-1)]
  const start=a.time+(a.hold ?? 0)
  if (next<=0 || seconds<=start) return a
  const b=keyframes[next]
  const t=easings[b.easing ?? 'easeInOutSine']((seconds-start)/(b.time-start))
  return blend(a,b,t,'longitude' in b && b.longitude==='direct')
}

export class Guide implements GuideCamera {
  private current: CameraMode = 'free'
  private join?: {start:number, duration:number, from:Shot, last?:number}
  private preference=window.matchMedia?.('(prefers-reduced-motion: reduce)')
  private disposed=false
  private released=false
  get mode() { return this.current }
  get returning() { return !!this.join }
  constructor(private viewer:Avansel,private clock:Timeline,private track:CameraTrack) {}

  start() {
    this.preference?.addEventListener?.('change',this.reduced)
    this.reset()
  }

  reset() {
    if (this.disposed) return
    this.released=false
    this.join=undefined
    this.set(this.preference?.matches ? 'free' : this.track.mode,'start')
  }

  private reduced=()=>{ if (this.preference.matches) this.interrupt('reduced-motion') }

  private set(mode:CameraMode,reason:GuideChange['reason'],interrupted=false) {
    const c=this.viewer.controls
    this.current=mode
    if (mode==='free') {
      this.join=undefined
      if (c.guide===this) {
        c.guide=undefined
        c.gyro.recenter()
        c.auto.interrupt()
      }
    } else if (c.guide!==this) {
      c.guide=this
      c.takeCamera()
    }
    if (this.disposed || this.mode!==mode) return
    const detail:GuideChange={sceneId:this.clock.sceneId,mode,returning:this.returning,reason}
    this.viewer.canvas.dispatchEvent(new CustomEvent('guideChange',{detail}))
    if (interrupted && !this.disposed) this.viewer.canvas.dispatchEvent(new CustomEvent('guideInterrupted',{detail}))
  }

  interrupt(reason:GuideChange['reason']) {
    this.released=false
    if (!this.disposed && this.mode!=='free') this.set('free',reason,true)
  }

  freeLook() { this.interrupt('host') }

  returnToGuide(seconds=this.track.returnDuration) {
    time(seconds)
    if (this.disposed || this.clock.ended || this.mode!=='free') return
    const from=this.viewer.getFraming() ?? this.viewer.getView()
    const start=this.clock.currentTime
    const duration=Math.min(seconds,this.clock.duration-start)
    // A paused seek is a frame preview. Reduced motion allows an explicit
    // one-shot recenter, never starts automatic motion.
    if (this.preference?.matches) {
      this.viewer.controls.takeCamera()
      this.apply(shotAt(this.track,start))
      return
    }
    if (duration && !this.clock.paused) this.join={start,duration,from}
    this.set(this.track.mode==='scripted'?'scripted':'guided','return')
    this.update(false)
  }

  private apply(shot:Shot) {
    if (this.disposed) return
    if ('lng' in shot) this.viewer.controls.showCamera(shot)
    else this.viewer.controls.flat.set(shot)
  }

  update(seek:boolean) {
    if (this.disposed) return
    if (this.released && seek && !this.clock.ended) this.reset()
    if (this.current==='free') return
    const now=this.clock.currentTime
    let shot=shotAt(this.track,now)
    const join=this.join
    if (join) {
      const fraction=(now-join.start)/join.duration
      if (seek || fraction>=1 || this.clock.ended) {
        this.join=undefined
        this.set(this.current,'joined')
        if (this.disposed || this.mode==='free') return
      } else {
        // Keep the moving destination on the same revolution even at the
        // antipode of the visitor's starting direction.
        if ('lng' in shot && 'lng' in join.from) {
          const reference=join.last ?? join.from.lng
          join.last=reference+arc(shot.lng-reference)
          shot={...shot,lng:join.last}
        }
        shot=blend(join.from,shot,easings.easeInOutSine(Math.max(0,fraction)),true)
      }
    }
    this.apply(shot)
    if (this.clock.ended && !this.disposed && this.mode!=='free') {
      this.released=true
      this.set('free','end')
    }
  }

  dispose() {
    this.disposed=true
    this.preference?.removeEventListener?.('change',this.reduced)
    if (this.viewer.controls.guide===this) {
      this.viewer.controls.guide=undefined
      this.viewer.controls.gyro.recenter()
    }
    this.join=undefined
    this.viewer=undefined
  }
}
