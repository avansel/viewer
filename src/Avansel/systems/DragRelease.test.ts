import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Camera from '../components/Camera'
import Controls from './Controls'
import { Tweens } from './Tweens'

let tweens: Tweens
let controls: Controls
let canvas: HTMLCanvasElement
let releases: number[]
let clicks: number

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', new EventTarget())
  canvas = Object.assign(new EventTarget(), {
    style: {},
    clientWidth: 1000,
    clientHeight: 700,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 700 }),
    setPointerCapture() {},
    hasPointerCapture: () => false
  }) as unknown as HTMLCanvasElement
  tweens = new Tweens()
  controls = new Controls(new Camera(canvas), canvas, tweens)
  releases = []
  clicks = 0
  canvas.addEventListener('dragRelease', (e) => releases.push((e as CustomEvent).detail.speed))
  canvas.addEventListener('panoClick', () => clicks++)
})

afterEach(() => {
  controls.destroy()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function pointer(type: string, buttons: number, x = 420, pointerType = 'mouse', pointerId = 1) {
  canvas.dispatchEvent(
    Object.assign(new Event(type), {
      buttons,
      pointerType,
      pointerId,
      clientX: x,
      clientY: 350,
      button: type === 'pointerdown' || type === 'pointerup' ? 0 : -1
    })
  )
}

function drag(type = 'mouse') {
  pointer('pointerdown', 1, 300, type)
  vi.advanceTimersByTime(60)
  pointer('pointermove', 1, 360, type)
  vi.advanceTimersByTime(60)
  pointer('pointermove', 1, 420, type)
}

it.each(['up first', 'loss then hover then up', 'loss then up', 'loss then hover'])(
  'coasts exactly once on mouse release (%s)',
  (order) => {
    drag()
    const end = controls.position()
    if (order === 'up first') pointer('pointerup', 0)
    pointer('lostpointercapture', 0)
    vi.advanceTimersByTime(1)
    if (order.includes('hover')) pointer('pointermove', 0, 630)
    if (order.endsWith('up')) pointer('pointerup', 0)
    expect(controls.isInteracting).toBe(false)
    expect(controls.position()).toEqual(end)
    expect(releases).toHaveLength(1)
    expect(releases[0]).toBeGreaterThan(0)
    expect(clicks).toBe(0)
    vi.advanceTimersByTime(100)
    controls.tick(0.1)
    expect(controls.position().lng).toBeLessThan(end.lng)
  }
)

it.each(['cancel', 'blur', 'menu', 'still pressed', 'timeout', 'unrelated pointer', 'destroy'])(
  'does not fling on interrupted capture (%s)',
  (interruption) => {
    drag()
    pointer('lostpointercapture', interruption === 'still pressed' ? 1 : 0)
    if (interruption === 'cancel') pointer('pointercancel', 0)
    if (interruption === 'blur') window.dispatchEvent(new Event('blur'))
    if (interruption === 'menu') canvas.dispatchEvent(new Event('contextmenu'))
    if (interruption === 'destroy') controls.destroy()
    if (interruption === 'unrelated pointer') pointer('pointerup', 0, 420, 'mouse', 9)
    if (interruption === 'timeout' || interruption === 'unrelated pointer') vi.advanceTimersByTime(100)
    pointer('pointerup', 0)
    expect(controls.isInteracting).toBe(false)
    expect(controls.motion.moving).toBe(false)
    expect(releases).toHaveLength(0)
    expect(clicks).toBe(0)
  }
)

it('does not let an old loss cancel a new drag with the same mouse ID', () => {
  drag()
  pointer('lostpointercapture', 0)
  drag()
  pointer('pointerup', 0)
  expect(releases).toHaveLength(1)
  expect(releases[0]).toBeGreaterThan(0)
})

it('keeps the intentional hold threshold after early loss', () => {
  drag()
  vi.advanceTimersByTime(350)
  pointer('lostpointercapture', 0)
  pointer('pointerup', 0)
  expect(releases).toEqual([0])
  expect(controls.motion.moving).toBe(false)
})

it.each(['touch', 'pen'])('keeps %s capture loss as cancellation', (type) => {
  drag(type)
  pointer('lostpointercapture', 0, 420, type)
  expect(controls.isInteracting).toBe(false)
  pointer('pointerup', 0, 420, type)
  expect(releases).toHaveLength(0)
})

it.each(['touch', 'pen', 'mouse without tween'])('keeps immediate %s input without coasting', (kind) => {
  const type = kind === 'mouse without tween' ? 'mouse' : kind
  if (type === 'mouse') controls.setTween(false)
  const start = controls.position()
  drag(type)
  const position = controls.position()
  expect(position).not.toEqual(start)
  pointer('pointerup', 0, 420, type)
  vi.advanceTimersByTime(100)
  controls.tick(0.1)
  expect(controls.position()).toEqual(position)
  expect(releases).toHaveLength(0)
})

it.each(['down', 'wheel', 'setView', 'blur', 'stop', 'disable'])('interrupts momentum on %s', (action) => {
  drag()
  pointer('pointerup', 0)
  expect(controls.motion.moving).toBe(true)
  if (action === 'down') pointer('pointerdown', 1)
  if (action === 'wheel')
    canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 30, deltaMode: 0 }))
  if (action === 'setView') controls.setView({ lng: 175 })
  if (action === 'blur') window.dispatchEvent(new Event('blur'))
  if (action === 'stop') controls.stopDrag()
  if (action === 'disable') controls.setTween(false)
  expect(controls.motion.moving).toBe(false)
  const { lng } = controls.position()
  vi.advanceTimersByTime(100)
  controls.tick(0.1)
  expect(controls.position().lng).toBe(lng)
})

it('does not turn a primary click into a fling', () => {
  pointer('pointerdown', 1)
  pointer('pointerup', 0)
  pointer('lostpointercapture', 0)
  expect(clicks).toBe(1)
  expect(releases).toHaveLength(0)
})

it.each([{duration: 0}, {duration: 0.1}, {duration: 0.1, delay: 0.2}])(
  'hands the camera from inertia to a tween without drift (%o)',
  options => {
    drag()
    pointer('pointerup', 0)
    expect(controls.motion.moving).toBe(true)
    const from = controls.position()
    const handle = controls.animateView({lng: 130}, options, () => {})
    expect(controls.motion.moving).toBe(false)
    vi.advanceTimersByTime(100)
    controls.tick(0.1)
    if (options.duration) expect(controls.position()).toEqual(from)
    tweens.tick(0.1)
    if (options.delay) {
      expect(controls.position()).toEqual(from)
      tweens.tick(0.2)
    }
    expect(handle.state).toBe('completed')
    controls.tick(0.1)
    expect(controls.position()).toEqual({...from, lng: 130})
  }
)

it('keeps coasting after invalid timing and cancels only the camera on a new drag', () => {
  drag()
  pointer('pointerup', 0)
  expect(() => controls.animateView({lng: 100}, {duration: -1}, () => {})).toThrow()
  expect(controls.motion.moving).toBe(true)
  const camera = controls.animateView({lng: 100}, {duration: 1}, () => {})
  const other = tweens.start({}, 'blend', {from: 0, to: 1, duration: 1, update() {}})
  tweens.tick(0.2)
  drag()
  pointer('pointerup', 0)
  expect(camera.state).toBe('cancelled')
  expect(controls.motion.moving).toBe(true)
  tweens.tick(0.8)
  expect(other.state).toBe('completed')
})

it('matches the 0.3.2 mouse scale and smoothing, then switches back to inertia', () => {
  controls.setMouseMode('classic')
  const start = controls.position()
  drag()
  expect(controls.position()).toEqual(start)
  pointer('pointerup', 0)
  controls.tick(0.1)
  const dx = -120 * start.fov * 1.5 / canvas.clientWidth
  expect(controls.position().lng).toBeCloseTo(start.lng + dx * (1 - Math.exp(-0.9)), 9)
  expect(releases).toEqual([])
  expect(controls.motion.moving).toBe(false)
  const stopped = controls.position()
  controls.setMouseMode('inertia')
  controls.tick(0.1)
  expect(controls.position()).toEqual(stopped)
  drag()
  expect(controls.position()).not.toEqual(stopped)
  pointer('pointerup', 0)
  expect(controls.motion.moving).toBe(true)
  controls.setMouseMode('inertia')
  expect(() => controls.setMouseMode('unknown' as never)).toThrow(TypeError)
  expect(controls.motion.moving).toBe(true)
  controls.setMouseMode('classic')
  expect(controls.motion.moving).toBe(false)
})

it('clears pending mouse release on mode change and leaves touch and animation alone', () => {
  drag()
  pointer('lostpointercapture', 0)
  controls.setMouseMode('classic')
  pointer('pointerup', 0)
  expect(controls.isInteracting).toBe(false)
  expect(releases).toEqual([])
  drag('touch')
  controls.setMouseMode('inertia')
  expect(controls.isInteracting).toBe(true)
  pointer('pointerup', 0, 420, 'touch')
  const camera = controls.animateView({lng: 110}, {duration: 1}, () => {})
  controls.setMouseMode('classic')
  tweens.tick(1)
  expect(camera.state).toBe('completed')
  expect(controls.position().lng).toBe(110)
})

it('counts idle time only after mouse momentum and the final pointer have stopped', () => {
  const a = controls.auto
  a.set({enabled:true,delay:0,accelerationDuration:0,resumeDelay:1})
  a.loaded()
  controls.tick(.1)
  drag()
  controls.tick(2)
  expect(a.status().remainingDelay).toBe(1)
  pointer('pointerup', 0)
  expect(controls.motion.moving).toBe(true)
  for (let i = 0; i < 100 && controls.motion.moving; i++) {
    vi.advanceTimersByTime(50)
    controls.tick(.05)
    expect(a.status().remainingDelay).toBe(1)
  }
  expect(controls.motion.moving).toBe(false)
  controls.tick(.5)
  expect(a.status().remainingDelay).toBeCloseTo(.5)
  controls.tick(.6)
  expect(a.status().velocity).toBe(3)
})

it('leaves yaw to the delayed, paused and running camera, independently of numeric channels', () => {
  const a = controls.auto
  a.set({enabled:true,delay:0,accelerationDuration:0,resumeDelay:.25})
  a.loaded()
  const h = controls.animateView({lng:359,lat:15,fov:65},{delay:.5,duration:.5},()=>{})
  const blend = tweens.start({}, 'blend', {from:0, to:1, duration:1, update() {}})
  h.pause()
  controls.tick(1)
  tweens.tick(1)
  expect(a.status().remainingDelay).toBe(.25)
  expect(blend.state).toBe('completed')
  h.resume()
  controls.tick(1)
  tweens.tick(1)
  expect(controls.position().lng).toBe(359)
  controls.tick(.25)
  controls.tick(1)
  expect(controls.position()).toEqual({lng:2,lat:15,fov:65})
  controls.setView({lng:60},true)
  controls.tick(.1)
  expect(a.status().remainingDelay).toBe(.25)
  for (let i = 0; i < 30 && controls.position().lng !== 60; i++) controls.tick(.1)
  expect(controls.position().lng).toBe(60)
  expect(a.status().remainingDelay).toBe(.25)
  controls.tick(1)
  expect(controls.position().lng).toBeCloseTo(62.25)
})
