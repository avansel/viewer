import { describe, expect, it } from 'vitest'
import { AutoRotate } from './AutoRotate'
import { easings } from './easings'
import type { AutoRotateOptions, EasingName } from '../../../index'

function play(options: AutoRotateOptions = {}) {
  const a = new AutoRotate()
  a.set({enabled:true, delay:0, accelerationDuration:0, ...options})
  a.loaded()
  return a
}

describe('automatic panorama rotation', () => {
  it('waits for the first image and counts only its own delay, including a partial frame', () => {
    const a = new AutoRotate()
    expect(a.advance(120)).toBe(0)
    expect(a.status()).toMatchObject({enabled:false, running:false, state:'disabled'})
    a.set(true)
    expect(a.advance(90)).toBe(0)
    a.loaded()
    expect(a.advance(2.95)).toBe(0)
    expect(a.status().remainingDelay).toBeCloseTo(.05)
    expect(a.advance(.05)).toBeCloseTo(0)
    expect(a.status().state).toBe('accelerating')
    a.advance(1)
    expect(a.status().velocity).toBeCloseTo(1.5)
    a.advance(1)
    expect(a.status()).toMatchObject({state:'rotating', velocity:3})
    a.loading()
    expect(a.advance(20)).toBe(0)
    a.loaded()
    a.set({accelerationDuration:0})
    expect(a.advance(3.1)).toBeCloseTo(.3)
  })

  it.each([24,30,60,90,120,144])('integrates three turns to the left at %i Hz', hz => {
    const a = play({direction:'left', delay:1, accelerationDuration:2})
    let degrees = 0
    for (let i = 0; i < 362 * hz; i++) degrees += a.advance(1 / hz)
    expect(degrees).toBeCloseTo(-1080, 5)
    expect(a.status()).toMatchObject({velocity:-3, state:'rotating', running:true})
  })

  it.each(Object.keys(easings) as EasingName[])('eases and brakes with %s', easing => {
    const a = play({speed:10, accelerationDuration:1, accelerationEasing:easing, decelerationEasing:easing})
    a.advance(.25)
    expect(a.status().velocity).toBeCloseTo(10 * easings[easing](.25), 8)
    a.advance(.75)
    a.stop()
    expect(a.status()).toMatchObject({enabled:false, state:'decelerating'})
    a.advance(.25)
    expect(a.status().velocity).toBeCloseTo(10 * (1 - easings[easing](.25)), 8)
    a.advance(.75)
    expect(a.status()).toMatchObject({state:'disabled', running:false, velocity:0})
    a.interrupt()
    a.resume()
    a.loading()
    a.loaded()
    a.set({speed:9})
    expect(a.advance(30)).toBe(0)
    a.start()
    expect(a.advance(1)).toBeGreaterThan(0)
  })

  it('retargets from actual velocity, including reversal and a stop during acceleration', () => {
    const a = play({accelerationDuration:2, accelerationEasing:'linear', speed:8, decelerationEasing:'linear'})
    expect(a.advance(1)).toBeCloseTo(2)
    a.set({direction:'left', speed:4})
    expect(a.status().velocity).toBeCloseTo(4)
    expect(a.advance(1)).toBeCloseTo(2)
    expect(a.status().velocity).toBeCloseTo(0)
    expect(a.advance(.5)).toBeCloseTo(-.5)
    a.stop()
    expect(a.advance(3)).toBeCloseTo(-1)
    expect(a.status().state).toBe('disabled')
  })

  it('supports a custom easing, instant start and immediate stop', () => {
    const a = play({accelerationDuration:1, accelerationEasing:t=>t*t, decelerationDuration:0})
    a.advance(.5)
    expect(a.status().velocity).toBeCloseTo(.75)
    a.set(false)
    expect(a.advance(2)).toBe(0)
    expect(a.status().state).toBe('disabled')
    a.set({enabled:true, accelerationDuration:0, speed:5})
    expect(a.advance(.1)).toBeCloseTo(.5)
  })

  it('restarts the quiet period after each interrupt and respects manual pause', () => {
    const a = play()
    a.advance(.5)
    a.interrupt()
    expect(a.status().velocity).toBe(0)
    expect(a.advance(4.9)).toBe(0)
    a.interrupt()
    a.advance(2)
    a.pause()
    expect(a.advance(60)).toBe(0)
    expect(a.status()).toMatchObject({state:'paused', remainingDelay:3})
    a.resume()
    expect(a.advance(3)).toBe(0)
    expect(a.advance(.1)).toBeCloseTo(.3)
    a.set({resumeAfterInteraction:false})
    a.interrupt()
    expect(a.advance(100)).toBe(0)
    expect(a.status().state).toBe('paused')
    a.resume()
    expect(a.advance(.5)).toBeCloseTo(1.5)
    a.pause()
    a.loading()
    a.loaded()
    expect(a.advance(10)).toBe(0)
    a.resume()
    expect(a.advance(.5)).toBeCloseTo(1.5)
  })

  it('freezes the ramp, suppresses reduced motion until opt-in and cleans up', () => {
    const a = play({accelerationDuration:1})
    a.advance(.5)
    a.pause()
    expect(a.advance(2)).toBe(0)
    a.resume()
    expect(a.status().velocity).toBeCloseTo(1.5)
    a.reducedMotion(true)
    expect(a.advance(3)).toBe(0)
    expect(a.status()).toMatchObject({reducedMotion:true, state:'paused'})
    a.set({allowReducedMotion:true})
    expect(a.advance(1)).toBeGreaterThan(0)
    a.set({allowReducedMotion:false})
    expect(a.advance(1)).toBe(0)
    a.destroy()
    expect(a.advance(2)).toBe(0)
    expect(() => a.start()).toThrow()
  })

  it('never applies a partially invalid configuration', () => {
    const a = play()
    for (const invalid of [{speed:-1},{direction:'reverse'},{resumeDelay:NaN},{delay:Infinity},
      {accelerationEasing:'bad'},{decelerationEasing:'constructor'},{resumeAfterInteraction:0},
      {allowReducedMotion:1},{enabled:1},{accelerationDuration:-1},{decelerationDuration:-1},
      {extra:true}, null]) {
      expect(() => a.set(invalid as AutoRotateOptions)).toThrow()
    }
    expect(a.advance(.1)).toBeCloseTo(.3)
  })
})
