import type { CaptionSettings, TextCue, TimelineCue, TimelineSpec } from '../../../../index'
import type { Avansel } from '../../Avansel'
import { time } from '../media/options'

export function language(value:string) {
  if (typeof value!=='string' || !value.trim()) throw new TypeError('Expected a caption language')
  return value
}

export function copyText(cue:TimelineCue,flat:boolean):TextCue {
  if (!('text' in cue) || typeof cue.text!=='string' || !cue.text.trim())
    throw new TypeError('Expected plain text')
  const {type,id,start,end,text,fadeIn=0,fadeOut=0}=cue
  if (time(fadeIn)+time(fadeOut)>end-start+1e-9) throw new RangeError('Fades exceed the cue duration')
  const base={id,start,end,text,fadeIn,fadeOut}
  if (type==='label') {
    const {lat,lng}=cue
    if (flat || ![lat,lng].every(Number.isFinite) || Math.abs(lat)>90)
      throw new RangeError('Expected a valid panorama direction')
    return {type,...base,lat,lng}
  }
  if (type==='caption') return {type,...base,language:language(cue.language)}
  if (type==='title'||type==='description') return {type,...base}
  throw new TypeError('Unknown text type')
}

export function opacity(cue:TextCue,seconds:number) {
  if (seconds<cue.start || seconds>=cue.end) return 0
  return Math.min(1,cue.fadeIn ? (seconds-cue.start)/cue.fadeIn : 1,cue.fadeOut ? (cue.end-seconds)/cue.fadeOut : 1)
}

function overlaps(a:DOMRect,b:DOMRect) {
  return b.width>0 && b.height>0 && a.left<b.right+5 && a.right>b.left-5 && a.top<b.bottom+5 && a.bottom>b.top-5
}

export class Captions implements CaptionSettings {
  private on=true
  private preference:string|null=null
  private fallback:string|null=null
  private choices:readonly string[]=Object.freeze([])
  private cues:TextCue[]=[]
  private nodes=new Map<TextCue,HTMLElement>()
  private root?:HTMLElement
  private top:HTMLElement
  private bottom:HTMLElement
  private sceneId:string
  private seconds=0
  private listeners?:AbortController
  private observer?:ResizeObserver
  private last?:string
  constructor(private viewer:Avansel) {}
  get enabled() {return this.on}
  get languages() {return this.choices}
  get language() {return this.choices.includes(this.preference) ? this.preference : this.fallback}
  setEnabled(value:boolean) {
    if (typeof value!=='boolean') throw new TypeError('Expected a boolean')
    this.on=value
    this.change()
  }
  setLanguage(value:string|null) {
    this.preference=value===null ? null : language(value)
    this.change()
  }
  private change() {
    this.at(this.seconds)
    const {enabled,language,languages}=this
    this.viewer.canvas.dispatchEvent(new CustomEvent('captionChange',{detail:{enabled,language,languages}}))
  }
  attach(sceneId:string,spec:TimelineSpec) {
    this.cues=spec.cues.filter((c):c is TextCue=>'text' in c)
    if (!this.cues.length) return
    this.sceneId=sceneId
    this.choices=Object.freeze([...new Set(this.cues.flatMap(c=>c.type==='caption'?[c.language]:[]))])
    this.fallback=spec.captionLanguage ?? this.choices[0] ?? null
    this.seconds=0
    this.listeners=new AbortController()
    const root=this.root=document.createElement('div')
    root.className='avansel-text'
    root.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;color:#fff;text-align:center;font:500 clamp(15px,1.6vw,22px)/1.35 system-ui,sans-serif'
    const stack=(side:string)=>{
      const box=document.createElement('div')
      box.className='avansel-text-'+side
      box.style.cssText='position:absolute;left:max(4%,env(safe-area-inset-left));right:max(4%,env(safe-area-inset-right));display:grid;justify-items:center;gap:4px;'+
        side+':calc(env(safe-area-inset-'+side+') + var(--avansel-safe-'+side+', 6%))'
      root.append(box)
      return box
    }
    this.top=stack('top')
    this.bottom=stack('bottom')
    this.bottom.setAttribute('aria-live','polite')
    this.bottom.setAttribute('aria-atomic','true')
    this.viewer.container.append(root)
    for (const event of ['viewChanged','transitionStart','transitionEnd','transitionCancel'])
      this.viewer.canvas.addEventListener(event,this.layout,{signal:this.listeners.signal})
    if (typeof ResizeObserver!=='undefined') {
      this.observer=new ResizeObserver(this.layout)
      for (const box of [root,this.top,this.bottom]) this.observer.observe(box)
    }
    this.change()
  }

  private add(cue:TextCue) {
    const el=document.createElement('div')
    this.nodes.set(cue,el)
    el.dataset.id=cue.id
    el.className='avansel-'+cue.type
    el.textContent=cue.text
    el.dir='auto'
    el.style.cssText='box-sizing:border-box;max-width:min(100%,48ch);white-space:pre-line;overflow-wrap:anywhere;padding:.28em .68em;background:#06121de0;border-radius:.42em;text-wrap:balance'
    if (cue.type==='caption') {
      el.lang=cue.language
      this.bottom.append(el)
    } else if (cue.type==='label') {
      el.style.cssText+=';position:absolute;width:max-content;max-width:60%;transform:translate(-50%,-100%);font-size:.82em;border:1px solid #ffffff55'
      this.root.append(el)
    } else {
      if (cue.type==='title') el.style.cssText+=';font-weight:700;font-size:1.32em'
      this.top.append(el)
    }
    return el
  }

  at(seconds:number) {
    if (!this.root) return
    this.seconds=seconds
    let changed=false
    for (const cue of this.cues) {
      const el=this.nodes.get(cue)
      if (seconds<cue.start || seconds>=cue.end || (cue.type==='caption' && (!this.on || cue.language!==this.language))) {
        if (el) {el.remove();this.nodes.delete(cue);changed=true}
        continue
      }
      if (!el) changed=true
      const node=el ?? this.add(cue)
      node.style.opacity=String(opacity(cue,seconds))
    }
    if (changed) {
      // Restore author order also when seeking backwards into overlapping text.
      for (const cue of this.cues) {
        const el=this.nodes.get(cue)
        if (el) el.parentElement.append(el)
      }
      this.layout()
    }
  }

  private layout=()=>{
    if (!this.root) return
    const {viewer,root}=this
    root.hidden=viewer.controls.transitioning
    const visible:TextCue[]=[]
    const labels=this.cues.filter(c=>c.type==='label' && this.nodes.has(c))
    if (!root.hidden && this.nodes.size) {
      const rect=root.getBoundingClientRect()
      const top=this.top.getBoundingClientRect().bottom
      const occupied=Array.from(viewer.container.querySelectorAll('.avansel-hotspot'),el=>el.getBoundingClientRect())
      if (this.bottom.childElementCount && occupied.length) {
        this.bottom.style.transform=''
        const area=this.bottom.getBoundingClientRect()
        let shift=0
        for (const marker of occupied.sort((a,b)=>b.top-a.top)) {
          const moved=new DOMRect(area.left,area.top-shift,area.width,area.height)
          if (overlaps(moved,marker)) shift=Math.max(shift,area.bottom-marker.top+8)
        }
        if (shift && area.top-shift>=top) this.bottom.style.transform='translateY(-'+shift+'px)'
      } else this.bottom.style.transform=''
      const bottom=this.bottom.getBoundingClientRect().top
      for (const cue of labels) {
        if (cue.type!=='label') continue
        const point=viewer.viewToScreen(cue)
        const el=this.nodes.get(cue)
        el.hidden=!point.visible
        if (point.visible) {
          // Size the label independently of its anchor, then slide it just inside either edge.
          const inset=el.offsetWidth/2+8
          const x=Math.max(inset,Math.min(point.x-rect.left,rect.width-inset))
          el.style.left=x+'px'
          el.style.top=(point.y-rect.top)+'px'
          const box=el.getBoundingClientRect()
          el.hidden=box.left<rect.left || box.right>rect.right || box.top<top || box.bottom>bottom ||
            occupied.some(b=>overlaps(box,b))
          if (!el.hidden) occupied.push(box)
        }
      }
    }
    if (!root.hidden) for (const cue of this.cues) {
      const el=this.nodes.get(cue)
      if (el && !el.hidden) visible.push(cue)
    }
    const key=JSON.stringify(visible.map(c=>c.id))
    if (key===this.last) return
    this.last=key
    const detail={sceneId:this.sceneId,cues:visible.map(c=>({...c}))}
    viewer.canvas.dispatchEvent(new CustomEvent('textChange',{detail}))
  }

  clear() {
    if (!this.root) return
    this.listeners.abort()
    this.observer?.disconnect()
    this.root.remove()
    this.root=this.top=this.bottom=undefined
    this.nodes.clear()
    this.choices=Object.freeze([])
    this.fallback=null
    this.cues=[]
    this.last=undefined
    this.viewer.canvas.dispatchEvent(new CustomEvent('textChange',{detail:{sceneId:this.sceneId,cues:[]}}))
  }
}
