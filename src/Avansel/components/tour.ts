import { sphereOptions, zoomOptions } from './pano/Sphere'
import { copyLink } from './navigation'
import { copyPolygon } from './hotspot/polygon'
import type { SceneSpec } from '../Types'
import { validateHotspot } from './hotspot/Overlay'

export function sceneMap(scenes: SceneSpec[]) {
  const map = new Map<string, SceneSpec>()
  for (const scene of scenes) {
    if (!scene.id || map.has(scene.id)) throw new Error('Each scene must have a unique id')
    if (!scene.source || !['sphere','multires'].includes(scene.type))
      throw new TypeError('Expected a sphere or multires source')
    if (!Object.values(scene.view ?? {}).every(Number.isFinite))
      throw new TypeError('Scene view must contain finite numbers')
    if (scene.northLng !== undefined && !Number.isFinite(scene.northLng))
      throw new TypeError('northLng must be finite')
    const ids = new Set<string>()
    const hotspots = (scene.hotspots ?? []).map(marker => {
      validateHotspot(marker)
      if (ids.has(marker.id)) throw new Error('Duplicate hotspot id: ' + marker.id)
      ids.add(marker.id)
      return {...marker, ...copyLink(marker)}
    })
    const polygons = (scene.polygons ?? []).map(copyPolygon)
    if (new Set(polygons.map(p => p.id)).size !== polygons.length) throw new Error('Duplicate polygon id')
    const copy = {...scene,view:{...scene.view},hotspots,polygons}
    if (copy.type === 'sphere' && copy.options) copy.options = sphereOptions(copy.options)
    if (copy.type === 'multires' && copy.options) copy.options = zoomOptions(copy.options)
    map.set(scene.id,copy)
  }
  for (const scene of map.values()) for (const marker of [...scene.hotspots, ...scene.polygons]) {
    if (marker.target && !map.has(marker.target)) throw new Error('Unknown target: ' + marker.target)
  }
  return map
}
