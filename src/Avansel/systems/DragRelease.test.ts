import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Camera from '../components/Camera'
import Controls from './Controls'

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
  controls = new Controls(new Camera(canvas), canvas)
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
