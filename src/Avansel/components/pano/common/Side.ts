import { clip } from '../../clip'
import { Group, Frustum, Vector3 } from 'three'
import { pano } from '../../../config.json'
import type { SideBounds } from '../../utils'
import { Tile } from './Tile'

const q = Math.PI / 2
const rotations: Record<string, [number, number, number]> = {
  f: [0, 2*q, 0], b: [0, 0, 0], l: [0, -q, 0], r: [0, q, 0],
  u: [-q, 2*q, 0], d: [q, 2*q, 0]
}

export function createSide(side: string, level: number) {
  const group = new Group()
  group.name = level + '-' + side
  group.rotation.set(...rotations[side])
  group.translateZ(-(pano.tileBase + pano.maxLevels - level) / 2)
  group.updateMatrix()
  return group
}

// Clip the face quad to all six camera planes. Keep UVs at each intersection
// so even a sliver at a cube seam maps to the correct high-resolution tiles.
export function faceBounds(group: Group, level: number, frustum: Frustum): SideBounds | null {
  const size = pano.tileBase + pano.maxLevels - level
  const points = clip([[0,0],[1,0],[1,1],[0,1]].map(([x, y]) => ({
    x, y, p: new Vector3((x-.5)*size, (.5-y)*size, 0).applyMatrix4(group.matrix)
  })), frustum)
  if (!points.length) return null
  const range = (k: 'x' | 'y') => {
    const values = points.map(p => p[k])
    return {min:Math.min(...values), max:Math.max(...values)}
  }
  return {x:range('x'), y:range('y')}
}

export function deleteSide(group: Group) {
  for (const tile of [...group.children] as Tile[]) tile.dispose()
  group.removeFromParent()
}
