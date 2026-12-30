import type { AudioMixer, AudioTrack, Direction, TrackSpec } from '../../../../index'
import { Transport, report } from './Transport'
import { level, playbackOptions, time } from './options'

export function copyTrack(spec: TrackSpec): TrackSpec {
  if (!spec || typeof spec.id !== 'string' || !spec.id.trim() || typeof spec.source !== 'string' ||
      !spec.source.trim() || !['narration','music','ambience','effect'].includes(spec.kind))
    throw new TypeError('Expected a track id, source and kind')
  if (spec.scope !== undefined && !['scene','tour'].includes(spec.scope)) throw new TypeError('Invalid track scope')
  if (spec.language !== undefined &&
      (spec.kind !== 'narration' || typeof spec.language !== 'string' || !spec.language.trim()))
    throw new TypeError('Only narration supports a language')
  playbackOptions(spec)
  if (spec.offset !== undefined) time(spec.offset)
  const d = spec.direction
  if (d !== undefined && (!d || ![d.lat,d.lng].every(Number.isFinite) || Math.abs(d.lat)>90))
    throw new RangeError('Invalid audio direction')
  return {...spec, direction:d && {...d}}
}

export function stereo(direction: Direction, heading: number) {
  return Math.sin((direction.lng-heading)*Math.PI/180)*Math.cos(direction.lat*Math.PI/180)
}

function ramp(param: AudioParam, value: number, seconds: number, now: number) {
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(seconds ? current : value,now)
  if (seconds) param.linearRampToValueAtTime(value,now+seconds)
}

class Track extends Transport implements AudioTrack {
  speaking = false
  get id() { return this.spec.id }

  constructor(readonly spec: TrackSpec, private mixer: Mixer) {
    super(new Audio(),spec.source,spec,(event,error) => mixer.changed(this,event,error),spec.offset)
  }

  async play() {
    this.check()
    if (!this.mixer.unlocked || !this.mixer.selected(this)) {
      const reason = this.mixer.unlocked ? 'Inactive narration language' : 'Call audio.unlock() from a user gesture'
      const error = new DOMException(reason,'NotAllowedError')
      this.notify('blocked',error)
      throw error
    }
    return super.play()
  }

  fadeTo(volume: number, seconds: number) {
    if (!this.mixer.unlocked) throw new Error('Unlock audio before fading')
    this.changeLevel(volume,time(seconds))
  }
}

type Channel = {
  source: MediaElementAudioSourceNode
  gain: GainNode
  pan?: StereoPannerNode
}

// Keep native video output. WebKit can decode WebM while handing only silence to
// MediaElementAudioSourceNode. Master mute and gain cover both output paths.
export class Mixer implements AudioMixer {
  private tracks = new Map<string,Track>()
  private inputs = new Map<Transport,Channel | null>()
  private context?: AudioContext
  private master?: GainNode
  private background?: GainNode
  private gain = 1
  private silent = false
  private locale: string | null = null
  private duck = false
  private reduction = .25
  private fade = .2
  private destroyed = false

  constructor(private canvas: HTMLCanvasElement, private sceneId: () => string | null, private heading: () => number) {
    canvas.addEventListener('viewChanged',this.pan)
  }

  get volume() { return this.gain }
  get muted() { return this.silent }
  get language() { return this.locale }
  get ducked() { return this.duck }
  get unlocked() { return !this.destroyed && this.context?.state === 'running' && !!this.master }

  async unlock() {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const ctx = this.context ??= new AudioContext()
    if (ctx.state !== 'running') {
      // Browsers can leave resume pending indefinitely when user activation is missing.
      let timer: ReturnType<typeof setTimeout>
      try {
        await Promise.race([ctx.resume(),new Promise<never>((_,reject)=>{
          timer = setTimeout(()=>reject(new DOMException('Audio needs a user gesture','NotAllowedError')),2000)
        })])
      } finally { clearTimeout(timer) }
    }
    if (this.destroyed || ctx.state !== 'running') throw new Error('Audio is unavailable')
    if (this.master) return
    this.master = ctx.createGain()
    this.background = ctx.createGain()
    this.background.connect(this.master)
    this.master.connect(ctx.destination)
    for (const input of this.inputs.keys()) this.connect(input)
    this.updateMaster()
    this.pan()
  }

  private connect(input: Transport) {
    if (!(input instanceof Track)) return
    const ctx = this.context
    const spec = input.spec
    const source = ctx.createMediaElementSource(input.element)
    const gain = ctx.createGain()
    const pan = spec.direction ? ctx.createStereoPanner() : undefined
    if (pan) source.connect(pan).connect(gain)
    else source.connect(gain)
    gain.connect(spec.kind === 'music' || spec.kind === 'ambience' ? this.background : this.master)
    this.inputs.set(input,{source,gain,pan})
    this.apply(input,0)
  }

  attach(input: Transport) {
    this.inputs.set(input,null)
    if (this.master) this.connect(input)
    input.route(seconds => this.apply(input,seconds), () => {
      const nodes = this.inputs.get(input)
      nodes?.source.disconnect()
      nodes?.pan?.disconnect()
      nodes?.gain.disconnect()
      this.inputs.delete(input)
    })
  }

  private apply(input: Transport, seconds: number) {
    const nodes = this.inputs.get(input)
    input.element.muted = input.muted || this.muted
    input.element.volume = nodes ? 1 : input.volume*this.volume
    if (nodes) ramp(nodes.gain.gain,input.volume,seconds,this.context.currentTime)
  }

  private updateMaster() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume
    for (const [input,nodes] of this.inputs) {
      input.element.muted = input.muted || this.muted
      if (!nodes) input.element.volume = input.volume*this.volume
    }
    const {muted,volume}=this
    this.canvas.dispatchEvent(new CustomEvent('audioChange',{detail:{muted,volume}}))
  }

  setVolume(value: number) { this.gain = level(value); this.updateMaster() }
  setMuted(value: boolean) { this.silent = !!value; this.updateMaster() }

  private pan = () => {
    for (const track of this.tracks.values()) {
      const node = this.inputs.get(track)?.pan
      if (node) node.pan.setTargetAtTime(stereo(track.spec.direction,this.heading()),this.context.currentTime,.02)
    }
  }

  addTrack(input: TrackSpec) {
    if (this.destroyed) throw new Error('Viewer has been destroyed')
    const spec = copyTrack(input)
    if (this.tracks.has(spec.id)) throw new Error('Duplicate audio track: ' + spec.id)
    const track = new Track(spec,this)
    this.tracks.set(track.id,track)
    this.attach(track)
    this.pan()
    return track
  }

  getTrack(id: string) { return this.tracks.get(id) ?? null }

  removeTrack(id: string) {
    const track = this.tracks.get(id)
    if (!track) return
    this.tracks.delete(id)
    track.dispose()
    this.updateDucking()
  }

  selected(track: Track) {
    return !this.language || !track.spec.language || track.spec.language === this.language
  }

  setLanguage(language: string | null) {
    if (language !== null && (typeof language !== 'string' || !language.trim())) throw new TypeError('Invalid language')
    this.locale = language
    for (const track of this.tracks.values()) if (!this.selected(track)) track.pause()
    this.updateDucking()
  }

  changed(track: Track, event: string, error?: unknown) {
    if (track.spec.kind === 'narration') {
      if (event === 'playing') track.speaking = true
      else if (['pause','ended','error','waiting','blocked'].includes(event)) track.speaking = false
      this.updateDucking()
    }
    report(this.canvas,{role:'track',id:track.id,sceneId:this.sceneId(),source:track.source},track,event,error)
  }

  setDucking(value: number, seconds = .2) {
    level(value)
    this.fade = time(seconds)
    this.reduction = value
    this.updateDucking(true)
  }

  private updateDucking(force = false) {
    const active = Array.from(this.tracks.values()).some(t =>
      t.speaking && !t.paused && !t.muted && t.volume > 0 && this.selected(t))
    if (this.duck === active && !force) return
    this.duck = active
    if (this.background) ramp(this.background.gain,active ? this.reduction : 1,this.fade,this.context.currentTime)
  }

  leaveScene() {
    for (const track of this.tracks.values()) if (track.spec.scope !== 'tour') this.removeTrack(track.id)
  }

  dispose() {
    this.destroyed = true
    this.canvas.removeEventListener('viewChanged',this.pan)
    for (const id of this.tracks.keys()) this.removeTrack(id)
    this.master?.disconnect()
    this.background?.disconnect()
    this.context?.close().catch(()=>{})
  }
}
