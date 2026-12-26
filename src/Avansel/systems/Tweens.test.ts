import { afterEach, describe, expect, it, vi } from 'vitest'
import { Tweens } from './Tweens'
import { easings } from './easings'
import type { TweenOptions } from '../../../index'

const scalar = {from: 0, to: 1, duration: 1, update: (_value: number) => {}}

describe('easings', () => {
  it.each(Object.entries(easings))('%s has exact endpoints and the expected shape', (name, ease) => {
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    for (let i = 1; i <= 100; i++) expect(ease(i / 100)).toBeGreaterThan(ease((i - 1) / 100))
    if (name === 'linear') expect(ease(.25)).toBe(.25)
    else if (name.startsWith('easeInOut')) {
      expect(ease(.25)).toBeLessThan(.25)
      expect(ease(.5)).toBe(.5)
      expect(ease(.75)).toBeGreaterThan(.75)
    } else if (name.startsWith('easeIn')) expect(ease(.5)).toBeLessThan(.5)
    else expect(ease(.5)).toBeGreaterThan(.5)
  })
})

describe('Tweens', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([24, 30, 60, 90, 120, 144])('counts seconds at %i Hz', hz => {
    const group = new Tweens()
    let value = 0
    const handle = group.start({}, 'speed', {...scalar, to: 3, easing: 'easeInQuad', update: n => value = n})
    for (let i = 0; i < hz / 2; i++) group.tick(1 / hz)
    expect(value).toBeCloseTo(.75, 12)
    for (let i = 0; i < hz / 2; i++) group.tick(1 / hz)
    expect(value).toBe(3)
    expect(handle.state).toBe('completed')
  })

  it('preserves constants and completes long runs at high refresh rates', () => {
    const group = new Tweens()
    let changes = 0
    const h = group.start({}, 'view', {
      from:{lng:10, fov:70}, to:{lng:50, fov:70}, duration:60,
      update: frame => { if (frame.fov !== 70) changes++ }
    })
    for (let i = 0; i < 60 * 144; i++) group.tick(1 / 144)
    expect(changes).toBe(0)
    expect(h.state).toBe('completed')
  })

  it('snapshots named values, preserves exact endpoints and separates custom easing from mixing', () => {
    const group = new Tweens()
    const from = {x: 2, opacity: 1}
    const to = {x: 10, opacity: 0}
    const updates = []
    group.start({}, 'label', {
      from, to, duration: 2, delay: .5, easing: t => t * t,
      interpolate: (a, b, t) => ({x: a.x + (b.x - a.x) * t, opacity: Math.sqrt(1 - t)}),
      update: frame => updates.push(frame)
    })
    from.x = 100
    to.opacity = 5
    group.tick(.5)
    group.tick(1)
    group.tick(1.2)
    expect(updates).toEqual([{x: 2, opacity: 1}, {x: 4, opacity: Math.sqrt(.75)}, {x: 10, opacity: 0}])
  })

  it('preserves delay and progress across pauses, completes and calls back only once', () => {
    const group = new Tweens()
    const onComplete = vi.fn(), onCancel = vi.fn(), update = vi.fn()
    const h = group.start({}, 'blend', {...scalar, delay: .5, onComplete, onCancel, update})
    group.tick(.25)
    h.pause()
    group.tick(50)
    expect(update).not.toHaveBeenCalled()
    h.resume()
    group.tick(.75)
    expect(update).toHaveBeenLastCalledWith(.5)
    h.pause()
    h.pause()
    group.tick(7)
    h.resume()
    h.resume()
    group.tick(.5)
    h.cancel()
    h.resume()
    group.tick(2)
    expect(h.state).toBe('completed')
    expect(update.mock.calls).toEqual([[.5], [1]])
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('completes zero duration synchronously or when its delay expires', () => {
    const group = new Tweens()
    const update = vi.fn()
    const h = group.start({}, 'x', {...scalar, duration: 0, update})
    expect(h.state).toBe('completed')
    const next = group.start({}, 'y', {...scalar, duration: 0, delay: 1, update})
    expect(update).toHaveBeenCalledTimes(1)
    group.tick(1)
    expect(next.state).toBe('completed')
    expect(update.mock.calls).toEqual([[1], [1]])
  })

  it('replaces only matching targets and channels, including paused writers', () => {
    const group = new Tweens(), a = {}, b = {}
    const update = vi.fn(), onCancel = vi.fn()
    const old = group.start(a, 'position', {...scalar, onCancel, update})
    const parallel = group.start(a, 'opacity', scalar)
    const other = group.start(b, 'position', scalar)
    group.tick(.25)
    old.pause()
    const next = group.start(a, 'position', scalar)
    old.resume()
    old.cancel()
    group.tick(.25)
    expect(old.state).toBe('cancelled')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(update.mock.calls).toEqual([[.25]])
    expect(parallel.state).toBe('running')
    group.cancel(a)
    expect([next.state, parallel.state, other.state]).toEqual(['cancelled','cancelled','running'])
    group.tick(.5)
    expect(other.state).toBe('completed')
  })

  it('defers new jobs to the next tick and does not resurrect deleted targets', () => {
    const group = new Tweens(), target = {}
    const update = vi.fn()
    const create = () => group.start(target, 'x', {...scalar, update})
    group.start(target, 'x', {...scalar, onComplete: create})
    group.tick(1)
    expect(update).not.toHaveBeenCalled()
    group.tick(.5)
    expect(update).toHaveBeenCalledWith(.5)
    group.start(target, 'y', {...scalar, onCancel: create})
    group.cancel(target)
    group.tick(1)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('validates before replacing and isolates runtime errors from other channels', () => {
    const group = new Tweens(), target = {}
    const good = group.start(target, 'x', scalar)
    for (const invalid of [
      {duration: NaN}, {duration: -1}, {delay: Infinity}, {delay: -.1},
      {from: NaN}, {to: Infinity}, {from: {}, to: {}}, {from: {x:1}, to:{y:2}},
      {from: {x:1}, to:{x:NaN}}, {easing:'toString'}, {easing:'unknown'}, {update:null}
    ]) {
      expect(() => group.start(target, 'x', {...scalar, ...invalid} as TweenOptions<number>)).toThrow()
    }
    expect(() => group.tick(-1)).toThrow()
    const report = vi.fn()
    vi.stubGlobal('reportError', report)
    const bad = group.start(target, 'y', {...scalar, easing: () => NaN})
    const error = group.start(target, 'z', {...scalar, interpolate: () => Infinity})
    group.tick(.5)
    group.tick(.5)
    expect(report).toHaveBeenCalledTimes(2)
    expect([bad.state, error.state, good.state]).toEqual(['cancelled', 'cancelled', 'completed'])
  })
})
