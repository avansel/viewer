import type { AdvancePolicy, Bookmark, RouteSnapshot, RouteSpec, RouteStep, SceneSpec, TourRoute } from '../../../../index'
import type { Avansel } from '../../Avansel'
import type { Timeline } from './Timeline'

export type Destination={index:number,time:number,play:boolean}

function policy(value:AdvancePolicy) {
  if (value!=='manual' && value!=='auto') throw new TypeError('Expected manual or auto advance')
  return value
}

export function makePlan(scenes:Map<string,SceneSpec>,spec:RouteSpec) {
  if (!Array.isArray(spec?.steps) || !spec.steps.length) throw new TypeError('Expected a nonempty route')
  if (spec.policy!==undefined) policy(spec.policy)
  const ids=new Set<string>()
  let duration=0
  const offsets=spec.steps.map(step=>{
    if (typeof step?.id!=='string' || !step.id.trim() || ids.has(step.id)) throw new Error('Expected unique step IDs')
    ids.add(step.id)
    const clock=scenes.get(step.sceneId)?.timeline
    if (!clock) throw new Error('Each route step requires a scene with a timeline')
    if (step.title!==undefined && (typeof step.title!=='string' || !step.title.trim())) throw new Error('Invalid step title')
    if (step.advance!==undefined) policy(step.advance)
    const start=duration
    duration+=clock.duration
    if (!Number.isFinite(duration)) throw new RangeError('Invalid route duration')
    return start
  })
  return {steps:Object.freeze(spec.steps.map(s=>Object.freeze({...s}))),offsets,duration}
}

export function locate(offsets:number[],duration:number,seconds:number) {
  if (!Number.isFinite(seconds)) throw new RangeError('Expected finite route time')
  const at=Math.max(0,Math.min(duration,seconds))
  const next=offsets.findIndex(t=>t>at)
  const index=next<0 ? offsets.length-1 : next-1
  return {index,time:at-offsets[index]}
}

// Only the scene that committed may advance. Pending requests and asynchronous
// end handlers carry independent tokens so that a later host command always wins.
export class Route implements TourRoute {
  readonly steps:readonly Readonly<RouteStep>[]
  private index=-1
  private pending?:Destination & {request:number}
  private clock?:Timeline
  private failed=false
  private disposed=false
  private intent=false
  private ticket=0
  private listeners=new AbortController()
  private policy:AdvancePolicy
  private previousSnapshot?:Readonly<RouteSnapshot>
  private plan:ReturnType<typeof makePlan>

  constructor(private viewer:Avansel,scenes:Map<string,SceneSpec>,spec:RouteSpec,
    private navigate:(id:string,to:Destination)=>void) {
    this.plan=makePlan(scenes,spec)
    this.steps=this.plan.steps
    this.policy=spec.policy ?? 'manual'
    const options={signal:this.listeners.signal}
    for (const name of ['timelineChange','timelineTime','timelineEnded'])
      viewer.canvas.addEventListener(name,this.changed,options)
  }

  private check() {
    if (this.disposed) throw new Error('Route has been disposed')
  }

  get snapshot():Readonly<RouteSnapshot> {
    const {clock,index,steps,policy}=this
    const step=steps[index] ?? null
    const time=clock?.currentTime ?? 0
    const canNext=index>=0 && index<steps.length-1
    const state=this.pending?'loading':this.failed?'error':!clock?'off-route':
      clock.ended ? (canNext?'waiting':'finished') : clock.state
    return Object.freeze({state,step,index,count:steps.length,policy,advance:step?.advance ?? policy,
      waiting:state==='waiting',canPrevious:index>0,canNext,time,duration:clock?.duration ?? 0,
      globalTime:time+(this.plan.offsets[index] ?? 0),globalDuration:this.plan.duration})
  }

  private publish() {
    if (this.disposed) return
    const old=this.previousSnapshot
    const detail=this.previousSnapshot=this.snapshot
    const canvas=this.viewer.canvas
    if (!old || old.state!==detail.state || old.index!==detail.index || old.policy!==detail.policy)
      canvas.dispatchEvent(new CustomEvent('routeChange',{detail}))
    if (!this.disposed && this.previousSnapshot===detail && (!old || old.time!==detail.time || old.index!==detail.index))
      canvas.dispatchEvent(new CustomEvent('routeTime',{detail}))
  }

  private changed=(e:Event)=>{
    if (this.pending || !this.clock || this.clock!==this.viewer.timeline) return
    if (!this.clock.ended) this.intent=!this.clock.paused
    if (e.type==='timelineEnded' && this.intent && this.snapshot.canNext && this.snapshot.advance==='auto') {
      const token=this.ticket
      queueMicrotask(()=>{
        if (!this.disposed && token===this.ticket && this.intent && this.clock?.ended &&
            this.snapshot.advance==='auto') this.next()
      })
    }
    this.publish()
  }

  begin(request:number,id:string|undefined,to?:Destination) {
    ++this.ticket
    this.pending={...(to ?? {index:this.steps.findIndex(s=>s.sceneId===id),time:0,play:false}),request}
    this.viewer.timeline?.pause()
    this.publish()
  }
  fail(request:number) {
    if (this.pending?.request!==request) return
    this.pending=undefined
    this.failed=true
    this.intent=false
    this.publish()
  }
  commit(request:number) {
    if (this.pending?.request!==request) return
    const {index,time,play}=this.pending
    this.index=index
    this.clock=index<0 ? undefined : this.viewer.timeline
    this.failed=false
    this.intent=false
    const token=this.ticket
    if (time) this.clock.seek(time)
    if (this.disposed || this.ticket!==token) return
    this.pending=undefined
    if (play && this.clock && !this.clock.ended) void this.clock.play().catch(()=>{}) // timelineError
    this.publish()
  }

  setPolicy(value:AdvancePolicy) {
    this.check()
    this.policy=policy(value)
    this.publish()
  }
  async play() {
    this.check()
    if (this.pending) {this.pending.play=true;return}
    this.failed=false
    if (!this.clock || (this.clock.ended && !this.snapshot.canNext)) return this.jump(0,0,true)
    if (this.clock.ended) {this.next();return}
    await this.clock.play()
    this.publish()
  }
  pause() {
    this.check()
    this.intent=false
    if (this.pending) this.pending.play=false
    this.clock?.pause()
  }
  async replay() {
    this.check()
    if (this.pending) {this.pending.play=true;this.pending.time=0;return}
    this.failed=false
    if (!this.clock) return this.jump(0,0,true)
    await this.clock.replay()
    this.publish()
  }
  private find(id:string) {
    const index=this.steps.findIndex(s=>s.id===id)
    if (index<0) throw new Error('Unknown step: '+id)
    return index
  }
  private jump(index:number,time:number,play:boolean) {
    this.check()
    this.navigate(this.steps[index].sceneId,{index,time,play})
  }
  next() {
    this.check()
    if (this.pending || !this.snapshot.canNext) return false
    this.jump(this.index+1,0,true)
    return true
  }
  previous() {
    this.check()
    if (this.pending || this.index<=0) return false
    this.jump(this.index-1,0,true)
    return true
  }
  goTo(stepId:string,play=true) { this.jump(this.find(stepId),0,play) }
  seek(seconds:number) {
    this.check()
    if (!Number.isFinite(seconds)) throw new RangeError('Expected finite step time')
    if (this.pending) {this.pending.time=Math.max(0,seconds);return}
    this.failed=false
    this.clock?.seek(seconds)
    this.publish()
  }
  seekGlobal(seconds:number) {
    this.check()
    const {index,time}=locate(this.plan.offsets,this.plan.duration,seconds)
    if (this.pending?.index===index) {this.pending.time=time;return}
    if (!this.pending && index===this.index) return this.seek(time)
    this.jump(index,time,this.pending?.play ?? (!!this.clock && !this.clock.paused))
  }
  save() {
    this.check()
    if (!this.clock) return null
    return {stepId:this.steps[this.index].id,time:this.clock.currentTime}
  }
  resume(bookmark:Bookmark,play=true) {
    if (!Number.isFinite(bookmark.time) || bookmark.time<0) throw new RangeError('Invalid saved time')
    this.jump(this.find(bookmark.stepId),bookmark.time,play)
  }
  dispose() {
    this.disposed=true
    ++this.ticket
    this.listeners.abort()
    this.pending=undefined
    this.clock=undefined
    this.viewer=undefined
    this.navigate=undefined
  }
}
