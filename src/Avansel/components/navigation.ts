import type { Arrival, CameraPosition, LinkOptions, SceneSpec, TransitionOptions, TourOptions } from '../../../index'
import { easings } from '../systems/easings'
import { normLat, normLng } from './utils'

function finite(...values: number[]) {
  if (!values.every(Number.isFinite)) throw new RangeError('Expected finite camera angles')
}

// Texture alignment is already represented in the local longitudes.
export function mapHeading(lng: number, sourceNorth: number, targetNorth: number) {
  finite(lng, sourceNorth, targetNorth)
  return normLng(normLng(lng) - normLng(sourceNorth) + normLng(targetNorth))
}

// Integrate a raised-cosine velocity ramp at either end. The central 60%
// has constant speed, so the dissolve happens without accelerating either view.
export function walkProgress(t: number) {
  const ramp = .2
  const rise = (u: number) => (u - ramp / Math.PI * Math.sin(Math.PI * u / ramp)) / (2 * (1-ramp))
  if (t < ramp) return rise(t)
  if (t > 1-ramp) return 1-rise(1-t)
  return (t - ramp/2) / (1-ramp)
}

export function transitionOptions(input: TourOptions['transition'] = 'none'): TransitionOptions {
  const settings = typeof input === 'string' ? {type: input} : input
  const { type, duration = type === 'walk-in' ? 1.2 : .6, speed = 1, incomingZoom,
    easing = type === 'walk-in' ? walkProgress : 'easeInOutCubic', center } = settings
  if (!Number.isFinite(speed) || speed < 0) throw new RangeError('Expected nonnegative walk-in speed')
  const automatic = type === 'walk-in' ? Math.min(2, Math.pow(1.15, speed * duration / 1.2)) : 1.25
  const {zoom = automatic} = settings
  if (!['none','crossfade','walk-in','fly-in'].includes(type)) throw new TypeError('Invalid transition')
  if (!Number.isFinite(duration) || duration < 0 || !Number.isFinite(zoom) || zoom < 1 || zoom > 2)
    throw new RangeError('Expected nonnegative duration and zoom between 1 and 2')
  if (incomingZoom !== undefined && (!Number.isFinite(incomingZoom) || incomingZoom < .5 || incomingZoom > 1))
    throw new RangeError('Expected incomingZoom between 0.5 and 1')
  if (center !== undefined && (!center || ![center.x, center.y].every(x => Number.isFinite(x) && x >= 0 && x <= 1)))
    throw new RangeError('Expected normalized transition center')
  if (typeof easing !== 'function' && !(typeof easing === 'string' && Object.prototype.hasOwnProperty.call(easings, easing)))
    throw new TypeError('Invalid transition easing')
  return {type, duration, zoom, incomingZoom, easing, center: center && {...center}}
}

export function copyLink(input: LinkOptions): LinkOptions {
  const {navigation, transition, arrival, reverseHotspotId} = input
  const output: LinkOptions = {}
  if (navigation !== undefined) {
    const n = typeof navigation === 'string' ? {mode:navigation} : navigation
    if (!n || !['default-view','keep-direction','walkthrough'].includes(n.mode) ||
        [n.keepFov,n.keepPitch].some(flag => flag !== undefined && typeof flag !== 'boolean'))
      throw new TypeError('Invalid navigation policy')
    output.navigation = {...n}
  }
  if (transition !== undefined) output.transition = transitionOptions(transition)
  if (arrival !== undefined) {
    if (!arrival || typeof arrival !== 'object' || Array.isArray(arrival) ||
        !Object.keys(arrival).length || Object.keys(arrival).some(key => !['lat','lng','fov'].includes(key)))
      throw new TypeError('Expected a destination view')
    finite(...Object.values(arrival) as number[])
    output.arrival = {...arrival}
  }
  if (reverseHotspotId !== undefined) {
    if (!reverseHotspotId || typeof reverseHotspotId !== 'string') throw new TypeError('Expected a reverse hotspot id')
    output.reverseHotspotId = reverseHotspotId
  }
  return output
}

export function resolveArrival(source: SceneSpec | null, target: SceneSpec, current: CameraPosition,
  options: LinkOptions = {}): Arrival {
  const {navigation = 'default-view', arrival, reverseHotspotId} = copyLink(options)
  const {mode, keepFov = true, keepPitch = true} = typeof navigation === 'string' ? {mode:navigation} : navigation
  const view = {lat:0, lng:90, fov:70, ...target.view, ...arrival}
  finite(view.lat, view.lng, view.fov)
  view.lng = normLng(view.lng)
  view.lat = normLat(view.lat)
  // The active panorama determines the final FOV limits at commit time.
  if (arrival) return {mode:'custom-arrival', view}
  if (!source || mode === 'default-view') return {mode:'default-view', view}
  const retained = (lng: number): CameraPosition => ({
    lng, lat: keepPitch ? normLat(current.lat) : view.lat, fov: keepFov ? current.fov : view.fov
  })
  let fallback: Arrival['fallback']
  if (mode === 'walkthrough') {
    const back = (target.hotspots ?? []).filter(h => h.target === source.id &&
      (reverseHotspotId === undefined || h.id === reverseHotspotId))
    if (back.length === 1) return {mode, view:retained(normLng(back[0].lng + 180))}
    fallback = back.length ? 'ambiguous-backlink' : 'missing-backlink'
  }
  if (source.northLng !== undefined && target.northLng !== undefined) {
    const lng = mapHeading(current.lng, source.northLng, target.northLng)
    return {mode:'keep-direction', view:retained(lng), ...(fallback && {fallback})}
  }
  return {mode:'default-view', view, fallback: fallback ?? 'missing-calibration'}
}
