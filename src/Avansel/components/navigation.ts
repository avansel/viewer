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

export function transitionOptions(input: TourOptions['transition'] = 'none'): TransitionOptions {
  const { type, duration = .6, zoom = 1.25, easing = 'easeInOutCubic', center } =
    typeof input === 'string' ? {type: input} : input
  if (!['none','crossfade','walk-in','fly-in'].includes(type)) throw new TypeError('Invalid transition')
  if (!Number.isFinite(duration) || duration < 0 || !Number.isFinite(zoom) || zoom < 1 || zoom > 2)
    throw new RangeError('Expected nonnegative duration and zoom between 1 and 2')
  if (center !== undefined && (!center || ![center.x, center.y].every(x => Number.isFinite(x) && x >= 0 && x <= 1)))
    throw new RangeError('Expected normalized transition center')
  if (typeof easing !== 'function' && !(typeof easing === 'string' && Object.prototype.hasOwnProperty.call(easings, easing)))
    throw new TypeError('Invalid transition easing')
  return {type, duration, zoom, easing, center: center && {...center}}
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
