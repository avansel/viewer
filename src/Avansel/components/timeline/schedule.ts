import type { SceneSpec, TimelineCue, TimelineRange, TimelineSpec, TimelineTrack } from '../../../../index'
import { copyTrack } from '../media/Mixer'
import { copyCamera } from './Guide'
import { copyText, language } from './Captions'
import { copyInsert, time } from '../media/options'

function checkRange(range: TimelineRange, duration: number) {
  if (!range || typeof range !== 'object' || Array.isArray(range)) throw new TypeError('Expected a time range')
  const {start=0,end=duration,in:from=0,out} = range
  if (time(start) >= time(end) || end > duration) throw new RangeError('Expected 0 ≤ start < end ≤ duration')
  if (time(from) >= (out === undefined ? Infinity : time(out))) throw new RangeError('Expected 0 ≤ in < out')
}

// Validate the entire catalog before replacing anything, including unvisited scenes.
export function copyTimeline(input: TimelineSpec, type: SceneSpec['type']): TimelineSpec {
  if (!input || !time(input.duration)) throw new RangeError('Expected a positive scene duration')
  const {duration,video,tracks=[],cues=[]} = input
  if (video !== undefined) {
    if (type !== 'video' && type !== 'video360') throw new TypeError('Video timing requires a video scene')
    checkRange(video,duration)
  }
  if (!Array.isArray(tracks) || !Array.isArray(cues)) throw new TypeError('Expected track and cue lists')
  const ids = new Set<string>()
  const add = (id:string) => {
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error('Expected a unique timeline id')
    ids.add(id)
  }
  const audio = tracks.map((track):TimelineTrack => {
    checkRange(track,duration)
    if ('scope' in track || 'offset' in track) throw new TypeError('Timeline tracks use scene time and source in')
    const copy = copyTrack(track)
    add(track.id)
    if (track.continueAfterEnd !== undefined && typeof track.continueAfterEnd !== 'boolean')
      throw new TypeError('Expected a boolean continueAfterEnd')
    if (track.continueAfterEnd && (track.kind !== 'ambience' || !track.loop ||
        (track.end ?? duration) !== duration || track.in || track.out !== undefined))
      throw new RangeError('Only full looping ambience can continue at the end')
    return {...track,direction:copy.direction}
  })
  const intervals = cues.map((cue):TimelineCue => {
    checkRange(cue,duration)
    time(cue.start)
    time(cue.end)
    add(cue.id)
    if (cue.type === 'marker') return {type:'marker',id:cue.id,start:cue.start,end:cue.end}
    if ('text' in cue || ['title','description','caption','label'].includes(cue.type))
      return copyText(cue,type==='image'||type==='video')
    if (cue.type !== 'insert') throw new TypeError('Unknown timeline cue')
    const insert = copyInsert(cue.insert)
    if (insert.placement === 'world' && (type === 'image' || type === 'video'))
      throw new TypeError('World placement requires a panorama')
    if (insert.type === 'image' && (cue.in !== undefined || cue.out !== undefined))
      throw new TypeError('Only videos accept source cuts')
    return {...cue,insert}
  }).sort((a,b)=>a.start-b.start)
  let end = 0
  for (const cue of intervals) if (cue.type === 'insert') {
    if (cue.start < end) throw new RangeError('Timed inserts cannot overlap')
    end = cue.end
  }
  const camera = input.camera === undefined ? undefined : copyCamera(input.camera,duration,type==='image'||type==='video')
  const captionLanguage = input.captionLanguage===undefined ? undefined : language(input.captionLanguage)
  if (captionLanguage && !intervals.some(c=>c.type==='caption' && c.language===captionLanguage))
    throw new RangeError('The default caption language has no cues')
  return {duration,video:video && {...video},tracks:audio,cues:intervals,camera,captionLanguage}
}

// All intervals are half-open. Derive state from the absolute playhead, not a list
// of callbacks: a long frame or a seek never replays an interval that was skipped.
export function cuesAt(cues: TimelineCue[], seconds: number) {
  return cues.filter(cue=>cue.start<=seconds && seconds<cue.end)
}

export function sample(range: TimelineRange, seconds: number, duration: number, loop: boolean) {
  const {start=0,end=Infinity,in:from=0,out=Infinity} = range
  const length = Number.isFinite(duration) ? duration : Infinity
  const stop = Math.min(out,length)
  const span = stop-from
  const elapsed = Math.max(0,Math.min(seconds,end)-start)
  const active = seconds>=start && seconds<end && span>0 && (loop || elapsed<span)
  const position = loop && span>0 ? elapsed%span : elapsed
  const target = Math.min(stop,from+position)
  // Keep the held frame inside the cut, even if the next shot starts exactly at out.
  const offset = target>=stop ? Math.max(0,stop-Math.min(.001,Math.max(0,span)/2)) : target
  return {active,offset}
}
