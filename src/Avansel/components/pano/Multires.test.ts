import { describe, expect, it } from 'vitest'
import { Frustum, Matrix4 } from 'three'
import Camera from '../Camera'
import { sides, tilesFor } from '../utils'
import { createSide, faceBounds } from './common/Side'

describe('cube frustum and level addressing', () => {
  it('selects the right pixel at deep zoom, including exact edges', () => {
    for (let l = 0; l < 16; ++l) for (const p of [0, .5, .99999, 1]) {
      const n = 2**l
      const axis = {min:p, max:p}
      const cells = tilesFor(l, {size:n*512,tileSize:512}, {x:axis,y:axis})
      const index = Math.min(n-1, Math.floor(n*p))
      expect(cells).toHaveLength(1)
      expect(cells[0]).toMatchObject({x:index, y:index})
    }
  })
  it('updates visible faces before rendering and clips at the seam', () => {
    const cam = new Camera({clientWidth:512,clientHeight:512} as Element)
    const c = cam.get()
    const view = (lat: number, lng: number) => {
      cam.lookAt(lat, lng)
      const f = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
      return sides.filter(side=>faceBounds(createSide(side,15),15,f))
    }
    expect(view(0,90)).toEqual(['f'])
    expect(view(0,180)).toEqual(['r'])
    expect(view(0,135)).toEqual(['f','r'])
    expect(view(89,0)).toEqual(['u'])
    expect(view(-89,0)).toEqual(['d'])
    cam.setFov(.001)
    expect(view(0,270)).toEqual(['b'])
  })
})
