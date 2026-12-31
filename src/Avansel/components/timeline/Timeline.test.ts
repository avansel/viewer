import { afterEach, expect, it, vi } from 'vitest'
import type { SceneSpec, TimelineCue, TimelineSpec } from '../../../../index'
import type { Avansel } from '../../Avansel'
import { Transport } from '../media/Transport'
import { sceneMap } from '../tour'
import { copyTimeline, cuesAt, sample } from './schedule'
import { Timeline } from './Timeline'
import { Channel } from './Channel'

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})

const cues:TimelineCue[] = [
  {id:'a',type:'marker',start:0,end:1},
  {id:'b',type:'marker',start:.5,end:1.75},
  {id:'c',type:'marker',start:1,end:2}
]

it('resolves exact boundaries, gaps and overlaps independently of direction',()=>{
  expect([0,.5,1,1.75,2,1,0].map(t=>cuesAt(cues,t).map(c=>c.id).join('')))
    .toEqual(['a','ab','bc','c','','bc','a'])
})

it('maps a delayed cut, a held frame, a short file and a repeating range',()=>{
  const cut = {start:2,in:4,out:7}
  expect(sample(cut,0,12,false)).toEqual({active:false,offset:4})
  expect(sample(cut,2.75,12,false)).toEqual({active:true,offset:4.75})
  expect(sample(cut,5,12,false)).toEqual({active:false,offset:6.999})
  expect(sample(cut,9,6,false)).toEqual({active:false,offset:5.999})
  expect(sample(cut,5.5,12,true)).toEqual({active:true,offset:4.5})
  expect(sample({start:2,end:4},5,10,false)).toEqual({active:false,offset:2})
  expect(sample({in:1},3,NaN,false)).toEqual({active:true,offset:4})
})

it('copies the timeline, tracks, directions and nested insert settings at setScenes time',()=>{
  const spec:TimelineSpec = {duration:5,video:{in:.25},tracks:[
    {id:'rain',source:'rain.wav',kind:'ambience',direction:{lng:0,lat:2},loop:true,continueAfterEnd:true}
  ],cues:[{id:'frame',type:'insert',start:3,end:4,insert:{
    type:'video',source:'screen.webm',placement:'world',lng:42,lat:0,width:20,label:'Screen',options:{muted:true}
  }}]}
  const scenes:SceneSpec[] = [{id:'one',type:'sphere',source:'one'},{id:'two',type:'video360',source:'two',timeline:spec}]
  const snapshot = sceneMap(scenes).get('two').timeline
  const before = JSON.stringify(snapshot)
  spec.video.in=1
  spec.tracks[0].direction.lng=90
  const [cue] = spec.cues
  if (cue.type==='insert' && cue.insert.type==='video') cue.insert.options.muted=false
  expect(JSON.stringify(snapshot)).toBe(before)
  expect(JSON.parse(before)).toMatchObject({duration:5,video:{in:.25},tracks:[{direction:{lng:0}}]})
})

it('rejects invalid or ambiguous schedules before a scene loads',()=>{
  const track = {id:'t',kind:'narration',source:'words.wav'} as const
  const insert = {id:'s',type:'insert',start:1,end:2,insert:{type:'image',placement:'overlay',label:'Map',source:'a.jpg'}} as const
  for (const spec of [
    {duration:NaN},{duration:0},{duration:Infinity},{duration:-1},
    {duration:2,video:{start:2}},{duration:2,video:{in:2,out:2}},{duration:2,video:{in:-1}},
    {duration:2,tracks:[track,track]},{duration:2,tracks:[{...track,continueAfterEnd:true}]},
    {duration:2,cues:[{...insert,start:1,end:.8}]},{duration:2,cues:[{...insert,end:3}]},
    {duration:2,cues:[insert,{...insert,id:'next',start:1.5}]}
  ]) expect(()=>copyTimeline(spec,'video')).toThrow()
  expect(()=>copyTimeline({duration:2,video:{}},'image')).toThrow()
  expect(()=>copyTimeline({duration:2,cues:[{...insert,insert:{...insert.insert,placement:'world',lng:0,lat:0,width:40}}]},'video')).toThrow()
})

function setup() {
  const doc = new EventTarget()
  vi.stubGlobal('document',doc)
  let now = 0
  vi.spyOn(performance,'now').mockImplementation(()=>now)
  const canvas = new EventTarget()
  const events:string[] = []
  for (const type of ['timelineEnded','timelineTime','timelineCues','timelineChange','timelineError']) {
    canvas.addEventListener(type,()=>events.push(type))
  }
  const el = Object.assign(new EventTarget(),{
    currentTime:0,duration:4,readyState:4,paused:true,ended:false,seeking:false,
    play:vi.fn(async()=>{el.paused=false}),pause:vi.fn(()=>{el.paused=true})
  })
  const media = new Transport(el as unknown as HTMLMediaElement,'video',{},()=>{})
  const loop = {suspended:false}
  const viewer = {media,canvas,loop,audio:{}} as unknown as Avansel
  const stopMotion = vi.fn()
  const scene = new Timeline(viewer,'one',copyTimeline({duration:2,cues},'video'),stopMotion)
  scene.activate()
  const step = (delta:number)=>{now+=delta;scene.tick()}
  const background = (hidden:boolean)=>{loop.suspended=hidden;doc.dispatchEvent(new Event('visibilitychange'))}
  return {scene,el,events,step,background,stopMotion,canvas,viewer,media}
}

it('does not seek a looping decoder back across a natural wrap, but honors explicit seeks',()=>{
  const {scene,el,media}=setup()
  scene.dispose()
  media.setLoop(true)
  const channel=new Channel(media,{},vi.fn())
  channel.align(3.91,true,true,false)
  el.currentTime=.009
  channel.align(3.9998,true,false,false)
  expect(el.currentTime).toBe(.009)
  channel.align(3.9998,true,true,false)
  expect(el.currentTime).toBe(3.9998)
  channel.align(4.01,true,false,false)
  expect(el.currentTime).toBe(3.9998)
  channel.dispose()
})

it('pins paused media to the scene clock even during decoder startup',async()=>{
  const {scene,step,el}=setup()
  await scene.play()
  step(185)
  scene.pause()
  expect(el.currentTime).toBeCloseTo(.185)
  expect(el.paused).toBe(true)
  scene.dispose()
})

it('lets a starting decoder settle before correcting drift without delaying explicit seeks',async()=>{
  const {scene,step,el}=setup()
  await scene.play()
  step(150)
  expect(el.currentTime).toBe(0)
  step(100)
  expect(el.currentTime).toBeCloseTo(.25)
  scene.seek(1.8)
  expect(el.currentTime).toBeCloseTo(1.8)
  scene.dispose()
})

it('keeps a two-second narration active over the held video after seeking until its natural end',async()=>{
  const {scene,viewer,el,stopMotion}=setup()
  scene.dispose()
  el.duration=2.008
  const sound=Object.assign(new EventTarget(),{
    currentTime:0,duration:2,readyState:4,paused:true,ended:false,seeking:false,
    play:async()=>{sound.paused=false},pause:()=>{sound.paused=true}
  })
  const voice=new Transport(sound as unknown as HTMLMediaElement,'voice.wav',{},()=>{})
  const host={...viewer,audio:{
    unlocked:true,addTrack:()=>voice,getTrack:()=>voice,selected:()=>true,removeTrack:()=>{}
  }} as unknown as Avansel
  const clock=new Timeline(host,'walk',copyTimeline({duration:2.95,tracks:[
    {id:'voice',source:'voice.wav',kind:'narration',start:.65}
  ]},'video360'),stopMotion)
  clock.activate()
  clock.seek(1.5)
  expect(sound.currentTime).toBeCloseTo(.85)
  await clock.resume()
  clock.tick(0)
  clock.tick(700)
  expect(clock.currentTime).toBeCloseTo(2.2)
  expect(el.paused).toBe(true)
  expect(sound.paused).toBe(false)
  clock.tick(1151)
  expect(sound.paused).toBe(true)
  expect(clock.ended).toBe(false)
  clock.dispose()
})

it('positions delayed ambience when skipping directly to the end, respecting a paused seek',async()=>{
  const {scene,viewer,media,el,stopMotion,background} = setup()
  scene.dispose()
  media.setLoop(true)
  const host = {...viewer,media:null,audio:{
    unlocked:true,addTrack:()=>media,getTrack:()=>media,selected:()=>true,removeTrack:()=>{}
  }} as unknown as Avansel
  const clock = new Timeline(host,'lake',copyTimeline({duration:8,tracks:[
    {id:'water',kind:'ambience',source:'water.wav',start:2,end:8,loop:true,continueAfterEnd:true}
  ]},'sphere'),stopMotion)
  clock.activate()
  clock.seek(8)
  expect(el.paused).toBe(true)
  await clock.replay()
  expect(el.paused).toBe(true)
  el.duration=NaN
  el.readyState=0
  clock.seek(8)
  expect(el.paused).toBe(false)
  el.duration=4
  el.readyState=4
  el.dispatchEvent(new Event('loadedmetadata'))
  expect(el.currentTime).toBe(2)
  el.currentTime=3
  background(true)
  expect(el.paused).toBe(true)
  background(false)
  expect(el.paused).toBe(false)
  expect(el.currentTime).toBe(3)
  clock.pause()
  expect(el.paused).toBe(true)
  clock.dispose()
})

it('follows a progressing decoder at HAVE_CURRENT_DATA and freezes on a real stall',async()=>{
  const {scene,el,step}=setup()
  el.readyState=2
  await scene.play()
  step(300)
  expect(scene.state).toBe('buffering')
  el.currentTime=.02
  step(20)
  expect(scene.state).toBe('playing')
  el.currentTime=.04
  step(20)
  expect(scene.currentTime).toBeCloseTo(.02)
  step(300)
  expect(scene.state).toBe('buffering')
  expect(scene.currentTime).toBeCloseTo(.02)
  el.currentTime=.06
  step(20)
  expect(scene.state).toBe('playing')
  el.dispatchEvent(new Event('waiting'))
  step(5)
  expect(scene.state).toBe('buffering')
  scene.seek(.7)
  step(50)
  expect(scene.state).toBe('buffering')
  expect(scene.currentTime).toBeCloseTo(.7)
  scene.dispose()
})

it('uses fully buffered audio at HAVE_CURRENT_DATA but never skips a gap or an active seek',async()=>{
  const {scene,el,step}=setup()
  let from=.2, to=4
  Object.assign(el,{tagName:'AUDIO',readyState:2,buffered:{length:1,start:()=>from,end:()=>to}})
  await scene.play()
  step(20)
  expect(scene.state).toBe('buffering')
  from=0
  to=1
  step(20)
  expect(scene.state).toBe('buffering')
  to=4
  el.seeking=true
  step(20)
  expect(scene.state).toBe('buffering')
  el.seeking=false
  step(20)
  expect(scene.state).toBe('playing')
  step(20)
  expect(scene.currentTime).toBeCloseTo(.02)
  scene.dispose()
})

it('starts a delayed track without a metadata seek for frame jitter but honors explicit cuts',()=>{
  const {scene,el,media}=setup()
  scene.dispose()
  el.readyState=0
  const channel=new Channel(media,{start:.65},vi.fn())
  channel.align(.659,true,false,false)
  expect(media.currentTime).toBe(0)
  channel.align(.659,false,true,false)
  expect(media.currentTime).toBeCloseTo(.009)
  channel.dispose()
})

it('runs on visible time, handles pause during buffering, and never skips on return',async()=>{
  const {scene,el,step,background} = setup()
  await scene.play()
  step(400)
  expect(scene.currentTime).toBeCloseTo(.4)
  el.dispatchEvent(new Event('waiting'))
  step(10000)
  expect(scene.state).toBe('buffering')
  scene.pause()
  el.dispatchEvent(new Event('canplay'))
  step(10000)
  expect(scene.state).toBe('paused')
  expect(scene.currentTime).toBeCloseTo(.4)
  await scene.resume()
  background(true)
  expect(el.paused).toBe(true)
  expect(scene.state).toBe('suspended')
  step(60000)
  background(false)
  step(200)
  expect(scene.currentTime).toBeCloseTo(.6)
  scene.dispose()
})

it('publishes only changed cues and completes once, even after a long idle period',async()=>{
  const {scene,step,events,stopMotion} = setup()
  expect(scene.activeCueIds).toEqual(['a'])
  scene.seek(1)
  scene.seek(1.1)
  expect(scene.activeCueIds).toEqual(['b','c'])
  scene.seek(-1)
  expect(events.filter(e=>e==='timelineCues')).toHaveLength(3)
  expect(()=>scene.seek(NaN)).toThrow()
  await scene.play()
  step(2500)
  step(600000)
  scene.seek(10)
  expect(scene.state).toBe('ended')
  expect(scene.currentTime).toBe(2)
  expect(events.filter(e=>e==='timelineEnded')).toHaveLength(1)
  expect(stopMotion).toHaveBeenCalledTimes(1)
  await scene.replay()
  expect(scene.currentTime).toBe(0)
  step(2100)
  expect(events.filter(e=>e==='timelineEnded')).toHaveLength(2)
  scene.dispose()
  expect(()=>scene.seek(0)).toThrow()
})

it('honors a synchronous replay from an end listener',async()=>{
  const {scene,step,canvas} = setup()
  canvas.addEventListener('timelineEnded',()=>scene.replay(),{once:true})
  await scene.play()
  step(2000)
  expect(scene.state).toBe('playing')
  expect(scene.currentTime).toBe(0)
  scene.dispose()
})

it('emits a single end event even when a host pauses on the last time update',async()=>{
  const {scene,step,canvas,events} = setup()
  canvas.addEventListener('timelineTime',()=>{if (scene.ended) scene.pause()})
  await scene.play()
  step(2500)
  step(3000)
  expect(events.filter(e=>e==='timelineEnded')).toHaveLength(1)
  scene.dispose()
})

it('restores the clipped source after a stall and reports a blocked play only once',async()=>{
  const {scene,el,events,step} = setup()
  el.play.mockRejectedValueOnce(new DOMException('Requires a gesture','NotAllowedError'))
  await scene.play()
  await vi.waitFor(()=>expect(scene.state).toBe('paused'))
  step(1000)
  expect(events.filter(e=>e==='timelineError')).toHaveLength(1)
  await scene.resume()
  step(500)
  el.readyState=2
  step(8000)
  expect(scene.state).toBe('buffering')
  el.readyState=4
  step(10)
  expect(scene.currentTime).toBeCloseTo(.5)
  step(300)
  expect(scene.currentTime).toBeCloseTo(.8)
  scene.dispose()
})

it('does not restart from a stale play promise after a pause or disposal',async()=>{
  const {scene,step,el,events} = setup()
  let reject:(error:unknown)=>void
  el.play.mockImplementationOnce(()=>new Promise<void>((_,fail)=>{el.paused=false;reject=fail}))
  await scene.play()
  scene.pause()
  scene.dispose()
  reject(new DOMException('Blocked','NotAllowedError'))
  await Promise.resolve()
  step(20000)
  expect(events).not.toContain('timelineError')
  expect(el.paused).toBe(true)
  expect(el.play).toHaveBeenCalledTimes(1)
})
