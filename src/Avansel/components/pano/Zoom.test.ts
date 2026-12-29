import { afterEach, expect, it, vi } from 'vitest'
import Camera from '../Camera'
import { Multires } from './Multires'
import type { Tile } from './common/Tile'
import type Controls from '../../systems/Controls'

afterEach(() => vi.unstubAllGlobals())

function setup() {
  class TestImage {
    complete = false
    removeAttribute() {}
  }
  vi.stubGlobal('Image', TestImage)
  const canvas = Object.assign(new EventTarget(), {clientHeight:360, clientWidth:360})
  const camera = new Camera(canvas as unknown as Element)
  camera.lookAt(0,90)
  camera.setFov(60)
  const hooks = {ready:vi.fn(), detail:vi.fn(), error:vi.fn()}
  const pano = new Multires([512,1024,2048,4096].map(size=>({size,tileSize:512})),
    () => (side,z,x,y) => [z,side,x,y].join('-'), {camera,canvas} as unknown as Controls, hooks)
  const zoom = (fov:number) => {
    camera.setFov(fov)
    canvas.dispatchEvent(new Event('viewChanged'))
  }
  const tiles = (z:number) => pano.get().children.flatMap(g=>g.children as Tile[]).filter(t=>t.name.startsWith(z+'-'))
  const load = (z:number) => tiles(z).filter(t=>!t.loaded).forEach(t=>t['image'].onload(new Event('load')))
  load(0)
  load(1)
  return {pano, zoom, tiles, hooks, load}
}

it('keeps detail through the last replacement in both zoom directions', () => {
  const {pano, zoom, tiles, hooks} = setup()
  for (const [from,to,fov] of [[1,2,24],[2,1,60]]) {
    const old = tiles(from)
    const disposed = vi.spyOn(old[0].geometry,'dispose')
    zoom(fov)
    const pending = tiles(to)
    expect(pending.length).toBeGreaterThan(1)
    for (const tile of pending.slice(0,-1)) tile['image'].onload(new Event('load'))
    expect(tiles(from)).toEqual(old)
    expect(old.every(t=>t.loaded && t.visible)).toBe(true)
    expect(disposed).not.toHaveBeenCalled()
    pending[pending.length-1]['image'].onload(new Event('load'))
    expect(tiles(from)).toHaveLength(0)
    expect(disposed).toHaveBeenCalledOnce()
  }
  expect(hooks.ready).toHaveBeenCalledOnce()
  expect(hooks.detail).toHaveBeenCalledTimes(3)
  pano.dispose()
})

it('keeps detail on error, cancels abandoned requests and reuses the old level on reversal', () => {
  const {pano, zoom, tiles, hooks} = setup()
  const old = tiles(1)
  zoom(24)
  const pending = tiles(2)
  pending[0]['image'].onerror(new Event('error'))
  pending[1]['image'].onload(new Event('load'))
  expect(hooks.error).toHaveBeenCalledOnce()
  expect(hooks.detail).toHaveBeenCalledOnce()
  expect(tiles(1)).toEqual(old)
  zoom(60)
  expect(tiles(2)).toHaveLength(0)
  expect(tiles(1)).toEqual(old)
  expect(pending.every(t=>!t['image'].onload && !t['image'].onerror)).toBe(true)
  zoom(10)
  pano.dispose()
  expect(pano.get().children).toHaveLength(0)
})
