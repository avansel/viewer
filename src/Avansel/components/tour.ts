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
    const ids = new Set<string>()
    const hotspots = (scene.hotspots ?? []).map(marker => {
      validateHotspot(marker)
      if (ids.has(marker.id)) throw new Error('Duplicate hotspot id: ' + marker.id)
      ids.add(marker.id)
      return {...marker}
    })
    map.set(scene.id,{...scene,view:{...scene.view},hotspots})
  }
  for (const scene of map.values()) for (const marker of scene.hotspots) {
    if (marker.target && !map.has(marker.target)) throw new Error('Unknown target: ' + marker.target)
  }
  return map
}
