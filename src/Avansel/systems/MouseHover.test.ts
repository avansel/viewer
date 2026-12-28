import { expect, it } from 'vitest'
import { MouseHover } from './MouseHover'

const rect = { left: 20, top: 30, width: 400, height: 200 } as DOMRect

it('is opt-in and rejects invalid updates atomically', () => {
  const hover = new MouseHover()
  hover.point(420, 30, rect)
  expect(hover.advance(1, 70)).toBe(false)
  for (const opts of [null, 1, [], {bad:true}, {enabled:1}, {maxAngle:16}, {smoothing:-1}, {maxAngle:NaN}, {smoothing:Infinity}])
    expect(() => hover.set(opts as never)).toThrow()
  expect(hover.enabled).toBe(false)
})

it('moves toward the pointer on both axes, is bounded at high zoom and returns to center', () => {
  const h = new MouseHover()
  h.set({enabled:true, maxAngle:3, smoothing:0})
  h.point(520, -100, rect)
  h.advance(.01, 70)
  expect([h.lng, h.lat]).toEqual([3,3])
  expect(h.advance(1,70)).toBe(false)
  h.point(20, 230, rect)
  h.advance(.1, 10)
  expect([h.lng,h.lat]).toEqual([-.8,-.8])
  h.point(220,130,rect)
  h.advance(.1,70)
  expect([h.lng,h.lat]).toEqual([0,0])
})

it('eases by elapsed time with no drift and clears stale input', () => {
  for (const frames of [1,30,60,120]) {
    const h = new MouseHover()
    h.set({enabled:true,smoothing:.3})
    h.point(420, 130, rect)
    for (let i=0;i<frames;i++) h.advance(.3/frames,70)
    expect(h.lng).toBeCloseTo(2*(1-Math.exp(-1)),8)
    h.leave()
    h.advance(.3,70)
    expect(h.lng).toBeCloseTo(2*(1-Math.exp(-1))/Math.E)
    h.reduced = true
    h.advance(.1,70)
    h.reduced = false
    expect(h.advance(.1,70)).toBe(false)
    expect(h.lng).toBe(0)
  }
})
