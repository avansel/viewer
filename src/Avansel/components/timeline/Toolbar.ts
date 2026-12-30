import type { ControlsOptions, PlaybackControls } from '../../../../index'
import type { Avansel } from '../../Avansel'
import { time } from '../media/options'

const icons={
  play:'M7 4L20 12 7 20Z',pause:'M8 5V19M16 5V19',
  back:'M15.5 5 8 12l7.5 7',next:'M8.5 5 16 12l-7.5 7',
  replay:'M4 10a8 8 0 1 1 1.2 7M4 4v6h6',
  mute:'M2 9h4l6-5v16l-6-5H2ZM16 9q3 3 0 6M19 6q6 6 0 12',
  silent:'M2 9h4l6-5v16l-6-5H2ZM16 9l6 6m-6 0 6-6',
  fullscreen:'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5',
  exit:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  guide:'M12 2v4m0 12v4m10-10h-4M6 12H2m18 0a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-6 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down:'M6 9l6 6 6-6'
}
function svg(icon:keyof typeof icons) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[icon]+'"/></svg>'
}
function button(id:keyof typeof icons,label:string) {
  return '<button type="button" id="'+id+'" title="'+label+'" aria-label="'+label+'">'+svg(id)+'</button>'
}
function stamp(seconds:number) {
  const s=Math.floor(seconds)
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}

const markup=`<style>
:host{display:block;position:absolute;inset:0;z-index:5;pointer-events:none;container-type:inline-size;font:500 14px/1.3 system-ui,sans-serif;color:white;color-scheme:dark;--accent:var(--avansel-accent,#acf3d6)}
:host([hidden]),[hidden]{display:none!important}
*{box-sizing:border-box}
section{position:absolute;bottom:calc(16px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(882px,calc(100% - 30px - env(safe-area-inset-left) - env(safe-area-inset-right)));pointer-events:auto;padding:9px 16px 13px;background:linear-gradient(105deg,#101e23ee,#0d161edf);border:1px solid #ffffff38;border-radius:23px;backdrop-filter:blur(22px);box-shadow:0 9px 42px #0003;transition:opacity .25s}
section.idle{opacity:0;pointer-events:none}
.row,button,label{display:flex;align-items:center;gap:6px}
.row+.row{margin-top:4px}
.row:first-of-type{display:grid;grid-template-columns:minmax(0,1fr) repeat(4,auto);border-bottom:1px solid #ffffff24;padding-bottom:6px}
label,button,select{font:inherit;color:inherit;cursor:pointer;white-space:nowrap;border:none;min-width:0;touch-action:manipulation}
button,label{border-radius:44px;background:none;justify-content:center;min-height:40px;padding:0 9px}
button:hover,label:hover{background:#fff2}
button:disabled{opacity:.32;cursor:default;background:none}
button:focus-visible,input:focus-visible,label:focus-within{outline:2px solid var(--accent);outline-offset:2px}
button svg,label svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
label{position:relative;padding:0 8px;overflow:hidden}
label svg{width:15px;color:#c4d5d8}
select{position:absolute;inset:0;appearance:none;margin:0;padding:0;width:100%;height:100%;max-width:100%;opacity:0}
#chapter{font-weight:640;font-size:15px;justify-content:flex-start;justify-self:start;width:100%;max-width:max-content}
#name,#language span{min-width:0;overflow:hidden;text-overflow:ellipsis}
#language span{max-width:5em}
#count{font-size:12px;color:var(--accent);font-weight:700;letter-spacing:.055em;margin-right:4px;font-variant-numeric:tabular-nums}
#setting{font-size:13px}
#guide,#cc{font-size:13px;font-weight:640}
button[aria-pressed=true]{color:var(--accent);background:#d2fff313}
#play,#next.ready{background:var(--accent);color:#092820;font-weight:720;min-width:46px;height:46px}
#play.play svg{fill:currentColor}
#play.again{background:#ffffff12;color:white}
#play.pause svg{stroke-width:4}
#next.ready{padding:0 13px;gap:3px}
#next.ready::before{content:'Next'}
#play:hover,#next.ready:hover{filter:brightness(1.08)}
time{font-size:13px;font-variant-numeric:tabular-nums;padding:0 4px;color:#d8e2e5}
input{appearance:none;min-width:0;height:36px;margin:0;padding:0;border:0;background:none;cursor:pointer;accent-color:var(--accent)}
input::-webkit-slider-runnable-track{background:linear-gradient(90deg,var(--accent) var(--fill),#ffffff45 var(--fill));border-radius:6px;height:5px}
input::-webkit-slider-thumb{appearance:none;border-radius:50%;background:white;width:13px;height:13px;margin-top:-4px}
input::-moz-range-track{height:5px;background:#ffffff45;border-radius:6px}
input::-moz-range-progress{background:var(--accent);height:5px}
input::-moz-range-thumb{border:none;width:13px;height:13px;background:white}
#seek{flex:1;width:0}
#level{width:74px}
#alert{position:absolute;bottom:100%;left:0;padding:8px 12px;border-radius:12px;background:#11202bf5;font-size:13px}
#alert:empty,.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;padding:0}
@container(max-width:760px){
 section{padding:6px 9px 9px;width:calc(100% - 18px);bottom:calc(9px + env(safe-area-inset-bottom));border-radius:18px}
 .row{gap:1px}button,label{padding:0 6px}#level,#guide span{display:none}
 #play,#next.ready{height:40px;min-width:40px}
 #chapter{font-size:13px;gap:4px}#setting,#guide,#cc{font-size:12px}time{font-size:11px}
}
@container(max-width:470px){
 #count{display:none}#setting,#language{gap:1px}#language span{max-width:2.5em}#next.ready::before{content:none}
 #next.ready{padding:0 5px;min-width:32px}button{padding:0 5px}
 #next,#back,#replay{min-width:31px}
 #elapsed{padding-left:6px}#total{display:none}
}
@container(max-width:350px){#replay{display:none}#chapter{padding:0 3px}#guide{padding:0 4px}}
@media(prefers-reduced-motion:reduce){section{transition:none}}
</style>
<section role="group" aria-label="Tour playback">
<p role="status" id="alert"></p><span class="sr" role="status" id="announce"></span>
<div class="row">
<label id="chapter"><span id="count"></span><span id="name"></span>${svg('down')}<select aria-label="Chapters" id="chapters"></select></label>
<label id="setting"><span id="policyName"></span>${svg('down')}<select aria-label="Advance" id="policy"><option value="manual">Manual</option><option value="auto">Continuous</option></select></label>
<button type="button" id="guide">${svg('guide')}<span></span></button>
<button type="button" id="cc" aria-label="Subtitles" title="Subtitles">CC</button>
<label id="language"><span></span>${svg('down')}<select id="languages" aria-label="Subtitle language"></select></label>
</div>
<div class="row">
${button('back','Previous step')}${button('play','Play')}${button('next','Next step')}${button('replay','Replay step')}
<time id="elapsed"></time><input id="seek" type="range" min="0" step="0.01" aria-label="Seek"><time id="total"></time>
${button('mute','Mute')}<input type="range" min="0" max="1" step=".01" id="level" aria-label="Volume">${button('fullscreen','Fullscreen')}
</div></section>`

export class Toolbar implements PlaybackControls {
  readonly element=document.createElement('div')
  private root=this.element.attachShadow({mode:'open'})
  private events=new AbortController()
  private timer?:ReturnType<typeof setTimeout>
  private watch?:ResizeObserver
  private delay:number
  private prior:string
  private panel:HTMLElement
  private host:HTMLElement
  private oldTab:string|null
  private languages=''
  private el=<T extends HTMLElement=HTMLElement>(id:string)=>this.root.getElementById(id) as T
  private input=(id:string)=>this.el<HTMLInputElement>(id)
  private select=(id:string)=>this.el<HTMLSelectElement>(id)
  private button=(id:string)=>this.el<HTMLButtonElement>(id)
  private listen=(target:EventTarget,event:string,fn:EventListener)=>target.addEventListener(event,fn,{signal:this.events.signal})
  constructor(private viewer:Avansel,{autoHide=3}:ControlsOptions) {
    this.delay=time(autoHide)*1000
    this.host=viewer.container as HTMLElement
    this.prior=this.host.style.getPropertyValue('--avansel-safe-bottom')
    this.oldTab=this.host.getAttribute('tabindex')
    if (this.oldTab===null) this.host.tabIndex=0
    this.element.className='avansel-controls'
    // Static markup only. Step names, languages and errors use textContent.
    this.root.innerHTML=markup
    this.panel=this.root.querySelector('section')
    const {route,canvas,audio,captions}=viewer
    route.steps.forEach((step,i)=>this.select('chapters').add(new Option((i+1)+' · '+(step.title || step.id),step.id)))
    const click=(id:string,fn:()=>void)=>this.listen(this.el(id),'click',fn)
    click('back',()=>route.previous())
    click('next',()=>route.next())
    click('play',this.toggle)
    click('replay',()=>route.replay().catch(this.blocked))
    click('cc',()=>captions.setEnabled(!captions.enabled))
    click('guide',()=>{
      const camera=viewer.timeline?.camera
      if (camera?.mode==='free') camera.returnToGuide()
      else camera?.freeLook()
    })
    click('mute',()=>{
      if (!audio.volume) { audio.setVolume(.8);audio.setMuted(false) }
      else audio.setMuted(!audio.muted)
    })
    click('fullscreen',this.fullscreen)
    this.listen(this.input('level'),'input',()=>{audio.setVolume(+this.input('level').value);audio.setMuted(false)})
    this.listen(this.input('seek'),'input',()=>{
      const seconds=+this.input('seek').value
      if (route.snapshot.policy==='auto') route.seekGlobal(seconds)
      else route.seek(seconds)
    })
    this.listen(this.select('chapters'),'change',()=>route.goTo(this.select('chapters').value))
    this.listen(this.select('policy'),'change',()=>route.setPolicy(this.select('policy').value==='auto'?'auto':'manual'))
    this.listen(this.select('languages'),'change',()=>{captions.setLanguage(this.select('languages').value);captions.setEnabled(true)})
    for(const name of ['routeChange','sceneChanged','guideChange','captionChange','audioChange'])
      this.listen(canvas,name,this.sync)
    this.listen(canvas,'routeTime',this.progress)
    this.listen(document,'fullscreenchange',this.sync)
    this.listen(canvas,'timelineError',e=>{
      const {error}= (e as CustomEvent).detail
      if (error?.name==='NotAllowedError') this.blocked()
      else this.message('A media file is unavailable. Navigation is still available.')
    })
    this.listen(this.host,'keydown',this.key)
    for(const name of ['pointermove','pointerdown','focusin','keydown','wheel']) this.listen(this.host,name,this.wake)
    this.host.append(this.element)
    if (typeof ResizeObserver!=='undefined') {
      this.watch=new ResizeObserver(this.reserve)
      this.watch.observe(this.panel)
    }
    this.sync()
    this.reserve()
  }
  private reserve=()=>{
    if (this.events.signal.aborted) return
    const space=this.element.hidden?this.prior:(this.panel.offsetHeight+34)+'px'
    this.host.style.setProperty('--avansel-safe-bottom',space)
    this.viewer.canvas.dispatchEvent(new Event('viewChanged'))
  }
  private wake=()=>{
    clearTimeout(this.timer)
    this.panel.classList.remove('idle')
    if (this.delay && !this.element.hidden && this.viewer.route.snapshot.state==='playing') {
      this.timer=setTimeout(()=>{
        if (this.root.activeElement?.matches(':focus-visible') || this.root.activeElement?.tagName==='SELECT') return
        if (this.viewer.route?.snapshot.state==='playing') this.panel.classList.add('idle')
      },this.delay)
    }
  }
  private key=(e:KeyboardEvent)=>{
    if (this.element.hidden || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.target!==this.host && e.target!==this.viewer.canvas) return
    const route=this.viewer.route
    const state=route.snapshot
    switch(e.key.toLowerCase()) {
      case ' ':this.toggle();break
      case 'arrowleft':case 'arrowright':{
        const delta=e.key==='ArrowLeft'?-5:5
        if (state.policy==='auto') route.seekGlobal(state.globalTime+delta)
        else route.seek(state.time+delta)
        break
      }
      case 'm':this.button('mute').click();break
      case 'c':this.button('cc').click();break
      case 'f':this.button('fullscreen').click();break
      case 'n':route.next();break
      case 'p':route.previous();break
      case 'g':this.button('guide').click();break
      default:return
    }
    e.preventDefault()
  }
  private message=(value:string)=>{this.el('alert').textContent=value;this.wake()}
  private blocked=()=>this.message('Press Play to allow playback.')
  private toggle=()=>{
    const {route}=this.viewer
    const {state}=route.snapshot
    if (state==='error') {this.viewer.retry();return}
    if (state==='waiting') {route.replay().catch(this.blocked);return}
    if (['playing','buffering','suspended'].includes(state)) route.pause()
    else route.play().catch(this.blocked)
  }
  private fullscreen=async()=>{
    try {
      if (document.fullscreenElement===this.host) await document.exitFullscreen()
      else await this.host.requestFullscreen()
    } catch {this.message('Fullscreen is unavailable in this window.')}
  }
  private icon(id:string,icon:keyof typeof icons,label:string) {
    const el=this.button(id)
    el.title=label
    el.setAttribute('aria-label',label)
    el.querySelector('path').setAttribute('d',icons[icon])
  }
  private fill(id:string,value:number,max:number) {
    const el=this.input(id)
    el.max=String(max || 1)
    el.value=String(value)
    el.style.setProperty('--fill',100*value/(max || 1)+'%')
  }
  private progress=()=>{
    const s=this.viewer.route.snapshot
    const global=s.policy==='auto'
    const now=global?s.globalTime:s.time
    const duration=global?s.globalDuration:s.duration
    this.fill('seek',now,duration)
    const elapsed=stamp(now===duration ? Math.round(now) : now)
    if (this.el('elapsed').textContent!==elapsed) this.el('elapsed').textContent=elapsed
    const total=stamp(Math.round(duration))
    if (this.el('total').textContent!==total) this.el('total').textContent=total
    const label=elapsed+' of '+total
    if (this.input('seek').getAttribute('aria-valuetext')!==label) this.input('seek').setAttribute('aria-valuetext',label)
  }
  private sync=()=>{
    const {route,captions,audio,timeline}=this.viewer
    if (!route) return
    const s=route.snapshot
    const loading=s.state==='loading'
    const active=['playing','buffering','suspended'].includes(s.state)
    const title=s.step?.title || s.step?.id || (loading?'Loading…':'Explore')
    this.el('name').textContent=title
    this.el('count').textContent=s.step?String(s.index+1).padStart(2,'0')+' / '+String(s.count).padStart(2,'0'):''
    this.el('announce').textContent=title+' · '+s.state
    this.select('chapters').value=s.step?.id ?? ''
    this.select('policy').value=s.policy
    this.el('policyName').textContent=s.policy==='auto'?'Continuous':'Manual'
    this.button('back').disabled=loading || !s.canPrevious
    this.button('next').disabled=loading || !s.canNext
    this.button('next').classList.toggle('ready',s.waiting)
    this.input('seek').disabled=!s.step || (loading && s.policy==='manual')
    this.button('replay').disabled=!s.step || loading
    this.button('play').disabled=loading
    this.button('play').classList.toggle('pause',active)
    const retry=s.state==='error',restart=s.state==='finished'
    this.button('play').classList.toggle('play',!active && !s.waiting && !restart && !retry)
    this.button('play').classList.toggle('again',s.waiting)
    this.button('replay').hidden=s.waiting
    this.icon('play',active?'pause':s.waiting||restart||retry?'replay':'play',
      active?'Pause':retry?'Retry':restart?'Restart tour':s.waiting?'Replay step':'Play')
    const muted=audio.muted || audio.volume===0
    this.icon('mute',muted?'silent':'mute',muted?'Unmute':'Mute')
    this.fill('level',audio.muted?0:audio.volume,1)
    const expanded=document.fullscreenElement===this.host
    this.button('fullscreen').hidden=!document.fullscreenEnabled || !this.host.requestFullscreen
    this.icon('fullscreen',expanded?'exit':'fullscreen',expanded?'Exit fullscreen':'Fullscreen')
    const guide=this.button('guide')
    guide.hidden=!timeline?.camera || timeline.ended || loading
    const free=timeline?.camera?.mode==='free'
    guide.title=free?'Return to guide':'Explore freely'
    guide.querySelector('span').textContent=free?'Return to guide':'Free look'
    guide.setAttribute('aria-label',guide.title)
    guide.setAttribute('aria-pressed',String(!free))
    this.button('cc').setAttribute('aria-pressed',String(captions.enabled))
    this.el('language').hidden=captions.languages.length<2
    const languages=JSON.stringify(captions.languages)
    if (languages!==this.languages) {
      this.languages=languages
      this.select('languages').replaceChildren(...captions.languages.map(x=>new Option(x,x)))
    }
    this.select('languages').value=captions.language ?? ''
    this.el('language').querySelector('span').textContent=captions.language
    if (retry) this.message('Scene unavailable. Retry or select a chapter.')
    else if (loading || active) this.el('alert').textContent=''
    this.progress()
    this.wake()
  }
  hide() {this.element.hidden=true;this.reserve()}
  show() {this.element.hidden=false;this.wake();this.reserve()}
  destroy() {
    if (this.events.signal.aborted) return
    clearTimeout(this.timer)
    this.watch?.disconnect()
    this.events.abort()
    this.element.remove()
    this.host.style.setProperty('--avansel-safe-bottom',this.prior)
    if (this.oldTab===null) this.host.removeAttribute('tabindex')
    this.viewer.canvas.dispatchEvent(new Event('viewChanged'))
  }
}
