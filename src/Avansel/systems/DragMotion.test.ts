import { expect, it } from 'vitest'
import { DragMotion, trackPoint } from './DragMotion'
import { screenToView, viewToScreen } from '../components/projection'
import Camera from '../components/Camera'

it('keeps momentum along a photo edge and stops at its corner without wrapping', () => {
  const motion = new DragMotion()
  const limits = {lng:3,lat:110}
  motion.launch({lng:1,lat:1},1,0)
  const next = motion.advance(50,{lng:2.99,lat:109.92,fov:1},limits)
  expect(next.lng).toBe(3)
  expect(next.lat).toBeGreaterThan(109.92)
  expect(motion.moving).toBe(true)
  expect(motion.advance(250,next,limits)).toEqual({...limits,fov:1})
  expect(motion.moving).toBe(false)
})

it('anchors a grabbed point while crossing the seam, also for off-center drags', () => {
  const rect = { left: 64, top: 45, width: 1200, height: 630 }
  const cam = new Camera({ clientWidth: 1200, clientHeight: 630 } as Element)
  for (const fov of [0.005, 25, 75, 110])
    for (const lat of [-25, 0, 31]) {
      const start = { lat, lng: 358, fov },
        down = { x: 590, y: 331 },
        to = { x: 741, y: 403 }
      cam.setFov(fov)
      cam.lookAt(lat, start.lng)
      const ray = screenToView(cam.get(), rect, down.x, down.y)
      const next = trackPoint(start, down, to, rect, 1)
      cam.lookAt(next.lat, next.lng)
      const pos = viewToScreen(cam.get(), rect, ray)
      expect(pos.x).toBeCloseTo(to.x, 5)
      expect(pos.y).toBeCloseTo(to.y, 5)
    }
})
function fling(hz: number, decayMs: number, pause = 0) {
  const m = new DragMotion()
  m.config = { direct: true, gain: 1, decayMs }
  const time = 819749268700
  const view = { lat: 0, lng: 0, fov: 65 }
  for (let i = 0; i < 6; i++) m.sample(time + i * 10, { ...view, lng: i })
  m.release(time + 50 + pause, view.fov, 300)
  let current = { ...view, lng: 5 }
  for (let i = 1; i <= hz * 4; i++) current = m.advance(300 + (1000 * i) / hz, current) ?? current
  expect(m.moving).toBe(false)
  return current.lng - 5
}
it('integrates the release motion consistently across 30/60/120/144 Hz', () => {
  for (const decay of [160, 360, 680]) {
    const results = [30, 60, 120, 144].map((hz) => fling(hz, decay))
    expect(Math.max(...results) - Math.min(...results)).toBeLessThan(0.025)
    expect(results[0]).toBeGreaterThan(5)
  }
  expect(fling(60, 680)).toBeGreaterThan(fling(60, 360))
  expect(fling(60, 360)).toBeGreaterThan(fling(60, 160))
})
it('keeps the velocity on a short release delay but stops after a deliberate hold', () => {
  expect(fling(60, 0)).toBe(0)
  expect(fling(60, 360, 95)).toBeCloseTo(fling(60, 360, 0))
  expect(fling(60, 360, 150)).toBeGreaterThan(12)
  expect(fling(60, 360, 240)).toBeLessThan(5)
  expect(fling(60, 360, 320)).toBe(0)
})
it('does not lose a flick in a single timer tick or a delayed first render', () => {
  const m = new DragMotion()
  m.config = { direct: true, gain: 1, decayMs: 680 }
  const start = { lat: 0, lng: 0, fov: 65 }
  m.sample(0, start)
  m.sample(0, { ...start, lng: 4 })
  m.sample(0, { ...start, lng: 5 })
  m.release(95, start.fov, 96)
  expect(m.moving).toBe(true)
  expect(m.advance(310, start)!.lng).toBeGreaterThan(10)
})
it('retains a smooth stroke through lift-off and ignores duplicate stationary events', () => {
  const m = new DragMotion()
  m.config = { direct: true, gain: 1, decayMs: 680 }
  const start = { lat: 0, lng: 0, fov: 65 }
  for (let i = 0; i <= 20; i++) m.sample(i * 12, { ...start, lng: 20 * (1 - (1 - i / 20) ** 2) })
  m.sample(322, { ...start, lng: 20 })
  m.release(325, start.fov)
  expect(m.speed).toBeGreaterThan(45)
  m.stop()
  m.sample(410, start)
  m.sample(430, { ...start, lng: 2 })
  m.sample(800, { ...start, lng: 2 })
  m.release(802, start.fov)
  expect(m.moving).toBe(false)
})
it('uses the final direction when the user reverses a stroke', () => {
  const m = new DragMotion()
  m.config = { direct: true, gain: 1, decayMs: 680 }
  const start = { lat: 0, lng: 0, fov: 65 }
  ;[0, 2, 4, 6, 8, 7, 6, 5].forEach((lng, i) => m.sample(i * 20, { ...start, lng }))
  m.release(185, start.fov, 185)
  expect(m.advance(205, start)!.lng).toBeLessThan(-0.8)
})
it('uses the new decay value while moving, and stops immediately at zero', () => {
  const m = new DragMotion()
  const start = { lat: 0, lng: 12, fov: 62 }
  m.config = { direct: true, gain: 1, decayMs: 680 }
  m.launch({ lat: 0, lng: -75 }, 62, 100)
  const a = m.advance(200, start)!
  expect(a.lng).toBeLessThan(6)
  m.config.decayMs = 20
  const b = m.advance(300, a)!
  expect(a.lng - b.lng).toBeLessThan(0.5)
  m.launch({ lat: 0, lng: 75 }, 62, 305)
  m.config.decayMs = 0
  expect(m.advance(325, b)).toBeUndefined()
  expect(m.moving).toBe(false)
})
it('reduces speed to ten percent over the selected time', () => {
  for (const decayMs of [160, 360, 680, 1000]) {
    const m = new DragMotion()
    m.config = { direct: true, gain: 1, decayMs }
    let pos = { lat: 0, lng: 0, fov: 62 }
    m.launch({ lat: 0, lng: 75 }, 62, 0)
    const step = decayMs / 10
    const first = m.advance(step, pos)!
    pos = first
    for (let k = 2; k <= 10; k++) pos = m.advance(k * step, pos)!
    const end = m.advance(11 * step, pos)!
    expect((end.lng - pos.lng) / first.lng).toBeCloseTo(0.1, 6)
  }
})
