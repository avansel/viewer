import type { Easing, EasingName } from '../../../index'

const reverse = (easeIn: Easing): Easing => t => 1 - easeIn(1 - t)
const symmetric = (easeIn: Easing): Easing => t =>
  t < .5 ? easeIn(2 * t) / 2 : 1 - easeIn(2 - 2 * t) / 2

const easeInQuad: Easing = t => t * t
const easeInCubic: Easing = t => t * t * t
const easeInSine: Easing = t => t === 1 ? 1 : 1 - Math.cos(t * Math.PI / 2)
const easeInExpo: Easing = t => t === 0 ? 0 : 2 ** (10 * (t - 1))

export const easings: Readonly<Record<EasingName, Easing>> = Object.freeze({
  linear: (t: number) => t,
  easeInQuad, easeOutQuad: reverse(easeInQuad), easeInOutQuad: symmetric(easeInQuad),
  easeInCubic, easeOutCubic: reverse(easeInCubic), easeInOutCubic: symmetric(easeInCubic),
  easeInSine, easeOutSine: reverse(easeInSine), easeInOutSine: symmetric(easeInSine),
  easeInExpo, easeOutExpo: reverse(easeInExpo), easeInOutExpo: symmetric(easeInExpo)
})
