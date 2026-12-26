import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { transitionOptions, walkProgress } from '../components/navigation'
import { arrivalZoom, SceneTransition } from './SceneTransition'

describe('two-sided walk-in', () => {
  let camera: PerspectiveCamera
  let canvas: HTMLCanvasElement
  let frame: HTMLCanvasElement
  let transition: SceneTransition
  const render = vi.fn()
  const block = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('window',new EventTarget())
    vi.stubGlobal('document',Object.assign(new EventTarget(), {
      createElement:()=>({style:{},setAttribute(){},append(){},remove(){}})
    }))
    canvas = Object.assign(new EventTarget(),{after(){}}) as HTMLCanvasElement
    frame = {style:{},width:800,height:400} as HTMLCanvasElement
    camera = new PerspectiveCamera(70,2,.1,200)
    block.mockClear()
    render.mockClear().mockImplementation(()=>camera.zoom)
    transition = new SceneTransition(canvas,camera,block)
  })
  afterEach(() => {
    transition.destroy()
    vi.unstubAllGlobals()
  })

  it('uses the wider projection before first render, fades by 80% and moves to the exact end',()=>{
    const original = camera.projectionMatrix.clone()
    const options = transitionOptions('walk-in')
    expect(options).toMatchObject({zoom:1.15, duration:1.2, easing:walkProgress})
    transition.start(frame,options,7,render)
    expect(render).toHaveReturnedWith(1/1.15)
    expect(camera.fov).toBe(70)
    expect(camera.getEffectiveFOV()).toBeGreaterThan(70)
    transition.tick(.6)
    expect(camera.zoom).toBeCloseTo(1/Math.sqrt(1.15))
    expect(frame.style.transform).toBe('scale('+Math.sqrt(1.15)+')')
    expect(+frame.style.opacity).toBeGreaterThan(0)
    expect(+frame.style.opacity).toBeLessThan(1)
    transition.tick(.36)
    expect(frame.style.opacity).toBe('0')
    expect(camera.zoom).toBeGreaterThan(.95)
    expect(camera.zoom).toBeLessThan(1)
    expect(transition.active).toBe(true)
    transition.tick(.24)
    expect(transition.active).toBe(false)
    expect(camera.projectionMatrix.equals(original)).toBe(true)
    expect(block).toHaveBeenLastCalledWith(false)
    expect(frame.width).toBe(0)
  })

  it.each([24,60,120])('keeps both radial speeds identical at %i fps around an offset link',fps=>{
    const center = {x:.22,y:.63}
    const point = new Vector3(.38,.2,-1)
    const project = () => {
      const p = point.clone().project(camera)
      return [(1+p.x)/2-center.x, (1-p.y)/2-center.y]
    }
    const final = project()
    transition.start(frame,transitionOptions({type:'walk-in',zoom:1.35,center,duration:1}),1,render)
    const initial = project()
    let prev = 1
    for (let i=1;i<=fps;i++) {
      transition.tick(1/fps)
      const out = Number(frame.style.transform.slice(6,-1))
      const arrived = project()
      for (const axis of [0,1]) expect(arrived[axis]/initial[axis]).toBeCloseTo(out,10)
      if (i/fps<=.8 && (i-1)/fps>=.2)
        expect(Math.log(out/prev)*fps).toBeCloseTo(Math.log(1.35)/.8,9)
      prev = out
    }
    expect(project()).toEqual(final)
    expect(camera.view.enabled).toBe(false)
  })

  it('changes duration without changing the middle speed, and supports manual overrides',()=>{
    const pace = (duration:number,speed=1)=>Math.log(transitionOptions({type:'walk-in',duration,speed}).zoom)/duration
    expect(pace(.6)).toBeCloseTo(pace(2.4),10)
    expect(pace(1.2,2)).toBeCloseTo(2*pace(1.2),10)
    expect(transitionOptions({type:'walk-in',zoom:1.36,speed:0}).zoom).toBe(1.36)
    expect(transitionOptions({type:'walk-in',duration:120}).zoom).toBe(2)
    expect(transitionOptions({type:'walk-in',speed:0}).zoom).toBe(1)
    for (const speed of [-1,NaN,Infinity]) expect(()=>transitionOptions({type:'walk-in',speed})).toThrow('speed')
    expect(transitionOptions('fly-in')).toMatchObject({zoom:1.25,duration:.6,easing:'easeInOutCubic'})
    expect(walkProgress(0)).toBe(0)
    expect(walkProgress(.0001)/.0001).toBeLessThan(.001)
    expect((1-walkProgress(.9999))/.0001).toBeLessThan(.001)
    expect(walkProgress(1)).toBe(1)
  })

  it('reduces both zoom factors equally when the destination is near its limit',()=>{
    camera.fov=128
    transition.start(frame,transitionOptions({type:'walk-in',duration:1,zoom:1.8}),1,render)
    const initial = camera.zoom
    expect(camera.getEffectiveFOV()).toBeCloseTo(130)
    transition.tick(.5)
    expect(Number(frame.style.transform.slice(6,-1))).toBeCloseTo(camera.zoom/initial,10)
  })

  it('keeps field of view within 130° at very wide angles',()=>{
    camera.fov=120
    camera.zoom=arrivalZoom(camera.fov,.5)
    expect(camera.getEffectiveFOV()).toBeCloseTo(130)
    expect(arrivalZoom(130,.9)).toBe(1)
  })

  it.each([.49,0,-1,1.001,NaN,Infinity,null,'0.9'])('rejects invalid incomingZoom %s',value=>{
    expect(()=>transitionOptions({type:'walk-in',incomingZoom:value as number})).toThrow('incomingZoom')
  })

  it.each(['crossfade','fly-in','walk-in'] as const)('keeps the static projection for %s with no incoming motion',type=>{
    const options = transitionOptions({type,incomingZoom:type==='walk-in'?1:.7,duration:1,easing:'linear'})
    transition.start(frame,options,7,render)
    transition.tick(.5)
    expect(camera.zoom).toBe(1)
    expect(frame.style.opacity).toBe('0.5')
  })

  it.each(['pointerdown','wheel','webglcontextlost','visibilitychange','destroy'])('restores projection on %s',reason=>{
    const end = vi.fn()
    canvas.addEventListener('transitionCancel',end)
    transition.start(frame,transitionOptions({type:'walk-in',duration:1,easing:'linear',incomingZoom:.8}),1,render)
    transition.tick(.5)
    expect(camera.zoom).toBeCloseTo(Math.sqrt(.8))
    if (reason==='destroy') transition.destroy()
    else (reason==='visibilitychange'?document:canvas).dispatchEvent(new Event(reason))
    transition.tick(2)
    expect(camera.zoom).toBe(1)
    expect(render).toHaveLastReturnedWith(1)
    expect(end).toHaveBeenCalledOnce()
    expect(transition.active).toBe(false)
  })
})
