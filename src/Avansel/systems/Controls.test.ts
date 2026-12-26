import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Camera from '../components/Camera'
import Controls from './Controls'
import { Tweens } from './Tweens'
import Loop from './Loop'
import type Scene from '../components/Scene'
import type Renderer from './Renderer'

describe('camera animation', () => {
  let controls: Controls, group: Tweens, canvas: HTMLCanvasElement
  const render = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', new EventTarget())
    canvas = Object.assign(new EventTarget(), {style: {}, clientWidth: 400, clientHeight: 300}) as HTMLCanvasElement
    group = new Tweens()
    controls = new Controls(new Camera(canvas), canvas, group)
    render.mockClear()
  })
  afterEach(() => {
    controls.destroy()
    vi.unstubAllGlobals()
  })

  it('crosses the seam on the shortest arc, clamps and emits ordinary view events', () => {
    controls.fovMin = 30
    controls.setView({lng: 350})
    const events = []
    for (const name of ['cameraMove', 'fovChanged', 'viewChanged'])
      canvas.addEventListener(name, event => events.push(event.type))
    controls.animateView({lng: 10, lat: 110, fov: 0}, {duration: 1}, render)
    group.tick(.5)
    expect(controls.position()).toEqual({lng: 0, lat: 45, fov: 50})
    expect(events).toEqual(['viewChanged','cameraMove','fovChanged'])
    group.tick(.5)
    expect(controls.position()).toEqual({lng: 10, lat: 90, fov: 30})
    controls.animateView({lng: 350, lat: -100, fov: 200}, {duration: 0}, render)
    expect(controls.position()).toEqual({lng: 350, lat: -90, fov: 130})
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('supports explicitly directed turns, retargets from the display and respects live limits', () => {
    const h = controls.animateView({lng: 810}, {duration: 2, longitude: 'direct'}, render)
    group.tick(.25)
    expect(controls.position().lng).toBe(180)
    const next = controls.animateView({lng: 140, fov: 10}, {duration: 1}, render)
    expect(h.state).toBe('cancelled')
    group.tick(.5)
    expect(controls.position().lng).toBe(160)
    controls.fovMin = 50
    group.tick(.5)
    expect(next.state).toBe('completed')
    expect(controls.position()).toEqual({lat: 0, lng: 140, fov: 50})
  })

  it('leaves legacy smoothing independent and never resumes a stale manual target', () => {
    controls.setView({lng: 120}, true)
    controls.tick(.1)
    const displayed = controls.position().lng
    expect(displayed).toBeCloseTo(90 + 30 * (1 - Math.exp(-.9)), 10)
    const h = controls.animateView({lng: 10}, {duration: 1, delay: .5}, render)
    controls.tick(1)
    expect(controls.position().lng).toBe(displayed)
    group.tick(1)
    expect(controls.position().lng).toBeCloseTo((displayed + 10) / 2, 10)
    controls.setView({lng: 120}, true)
    expect(h.state).toBe('cancelled')
    controls.tick(1)
    expect(controls.position().lng).toBeGreaterThan(119)
    controls.setTween(false)
    controls.setView({lng: 270}, true)
    expect(controls.position().lng).toBe(270)
    controls.animateView({lng: 300}, {duration: 1}, render)
    group.tick(.5)
    expect(controls.position().lng).toBe(285)
    expect(() => controls.animateView({lng: NaN}, {duration: 1}, render)).toThrow()
    group.tick(.5)
    expect(controls.position().lng).toBe(300)
  })

  it('detaches after a completion callback stops the renderer inside a frame', async () => {
    const setAnimationLoop = vi.fn()
    const loop = new Loop(controls.camera, {get: () => ({})} as Scene,
      {get: () => ({render, setAnimationLoop})} as unknown as Renderer)
    loop.updatable.push(group)
    loop.start()
    controls.animateView({lng:100}, {duration:.1, onComplete: () => loop.stop()}, render)
    const frame = setAnimationLoop.mock.calls[0][0]
    frame(0)
    frame(100)
    expect(setAnimationLoop).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(setAnimationLoop).toHaveBeenLastCalledWith(null)
  })

  it('starts a transition with a fresh frame after a slow panorama upload', () => {
    const setAnimationLoop = vi.fn()
    const loop = new Loop(controls.camera, {get: () => ({})} as Scene,
      {get: () => ({render, setAnimationLoop})} as unknown as Renderer)
    const tick = vi.fn()
    loop.updatable.push({tick})
    loop.start()
    const frame = setAnimationLoop.mock.calls[0][0]
    frame(10)
    loop.resetTime()
    frame(90)
    frame(106)
    expect(tick.mock.calls).toEqual([[0],[0],[.016]])
    loop.stop()
  })

  it('uses one loop, resets on visibility changes and bounds long frames', () => {
    const doc = Object.assign(new EventTarget(), {hidden: false})
    vi.stubGlobal('document', doc)
    const setAnimationLoop = vi.fn()
    const loop = new Loop(controls.camera, {get: () => ({})} as Scene,
      {get: () => ({render, setAnimationLoop})} as unknown as Renderer)
    loop.updatable.push(controls, group)
    loop.start()
    loop.start()
    expect(setAnimationLoop).toHaveBeenCalledTimes(1)
    controls.animateView({lng: 190}, {duration: 1}, render)
    const frame = setAnimationLoop.mock.calls[0][0]
    frame(0)
    frame(50)
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
    frame(5050)
    doc.hidden = false
    doc.dispatchEvent(new Event('visibilitychange'))
    frame(6000)
    expect(controls.position().lng).toBe(95)
    frame(7000)
    expect(controls.position().lng).toBe(105)
    loop.stop()
    frame(8000)
    expect(controls.position().lng).toBe(105)
    expect(setAnimationLoop).toHaveBeenLastCalledWith(null)
  })
})

it('freezes auto-rotation across visibility and render loop changes without a catch-up turn', () => {
  vi.stubGlobal('window', new EventTarget())
  const doc = Object.assign(new EventTarget(), {hidden:false})
  vi.stubGlobal('document', doc)
  const setAnimationLoop = vi.fn()
  const canvas = Object.assign(new EventTarget(), {style:{},clientWidth:400,clientHeight:300}) as HTMLCanvasElement
  const camera = new Camera(canvas)
  const group = new Tweens()
  const controls = new Controls(camera, canvas, group)
  const loop = new Loop(camera, {get:()=>({})} as Scene,
    {get:()=>({render:vi.fn(), setAnimationLoop})} as unknown as Renderer)
  try {
    controls.auto.set({enabled:true,delay:0,accelerationDuration:0})
    controls.auto.loaded()
    loop.updatable.push(controls, group)
    loop.start()
    const frame = setAnimationLoop.mock.calls[0][0]
    frame(0)
    frame(100)
    expect(controls.position().lng).toBeCloseTo(90.3)
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
    frame(10000)
    expect(controls.auto.status(loop.suspended).state).toBe('paused')
    doc.hidden = false
    doc.dispatchEvent(new Event('visibilitychange'))
    frame(12000)
    expect(controls.position().lng).toBeCloseTo(90.3)
    loop.stop()
    loop.start()
    frame(20000)
    frame(20100)
    expect(controls.position().lng).toBeCloseTo(90.6)
  } finally {
    loop.stop()
    controls.destroy()
    vi.unstubAllGlobals()
  }
})
