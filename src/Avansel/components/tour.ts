import { sphereOptions, zoomOptions } from './pano/Sphere'
import { copyPolygon } from './hotspot/polygon'
import type { SceneSpec } from '../Types'
import { copyHotspot } from './hotspot/Overlay'
import { framing, videoOptions } from './media/options'
import { checkGrid } from './pano/TileGrid'
import { copyTimeline } from './timeline/schedule'

export function sceneMap(scenes: SceneSpec[]) {
  const map = new Map<string, SceneSpec>()
  for (const scene of scenes) {
    if (!scene.id || map.has(scene.id)) throw new Error('Each scene must have a unique id')
    if (!scene.source || !['sphere','multires','image','video','video360'].includes(scene.type) ||
        (scene.type !== 'multires' && !(scene.type === 'image' && 'levels' in scene) &&
          (typeof scene.source !== 'string' || !scene.source.trim())))
      throw new TypeError('Expected a valid scene type and source')
    if (!Object.values(scene.view ?? {}).every(Number.isFinite))
      throw new TypeError('Scene view must contain finite numbers')
    if (scene.northLng !== undefined && !Number.isFinite(scene.northLng))
      throw new TypeError('northLng must be finite')
    const ids = new Set<string>()
    const hotspots = (scene.hotspots ?? []).map(marker => {
      const data = copyHotspot(marker)
      if (ids.has(marker.id)) throw new Error('Duplicate hotspot id: ' + marker.id)
      ids.add(marker.id)
      return data
    })
    const polygons = (scene.polygons ?? []).map(copyPolygon)
    if (new Set(polygons.map(p => p.id)).size !== polygons.length) throw new Error('Duplicate polygon id')
    const copy = {...scene,view:{...scene.view},hotspots,polygons}
    if (scene.timeline !== undefined) copy.timeline = copyTimeline(scene.timeline,scene.type)
    if (copy.type === 'sphere' && copy.options) copy.options = sphereOptions(copy.options)
    if (copy.type === 'multires' && copy.options) copy.options = zoomOptions(copy.options)
    if (copy.type === 'video360') {
      if (copy.options && 'coverage' in copy.options) throw new TypeError('Video requires full sphere coverage')
      videoOptions(copy.options ?? {})
      copy.options = {...copy.options,...sphereOptions(copy.options)}
    }
    if (copy.type === 'image' || copy.type === 'video') {
      if (hotspots.length || polygons.length) throw new TypeError('Angular annotations require a panorama')
      framing(copy.options ?? {})
      if (copy.type === 'video') videoOptions(copy.options ?? {})
      if (copy.type === 'image' && 'levels' in copy) {
        if (typeof copy.source !== 'function') throw new TypeError('Tiled photos require a tile resolver factory')
        checkGrid(copy.levels)
        const full = copy.levels[copy.levels.length-1]
        if (copy.levels.some(l=>Math.abs(l.height - full.height*l.size/full.size) >= 1))
          throw new RangeError('Photo levels must have the same aspect ratio')
        copy.levels = copy.levels.map(l=>({...l}))
      }
      copy.options = {...copy.options}
    }
    map.set(scene.id,copy)
  }
  for (const scene of map.values()) for (const marker of [...scene.hotspots, ...scene.polygons]) {
    if (marker.target && !map.has(marker.target)) throw new Error('Unknown target: ' + marker.target)
  }
  return map
}
