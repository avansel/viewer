import { expect, it } from 'vitest'
import { PerspectiveCamera } from 'three'
import { projectPolygon, contains } from './polygon'
import { sceneMap } from '../tour'

const vertices = [{lat:10,lng:350},{lat:10,lng:10},{lat:-10,lng:10},{lat:-10,lng:350}]
function looking(x: number, z: number, fov = 70) {
  const camera = new PerspectiveCamera(fov, 1, .1, 200)
  camera.lookAt(x,0,z)
  camera.updateMatrixWorld()
  return camera
}

it('selects the small region across the yaw seam and hides it behind the camera', () => {
  const points = projectPolygon(looking(1,0),vertices)
  expect(contains(points,.5,.5)).toBe(true)
  expect(contains(points,.05,.5)).toBe(false)
  expect(projectPolygon(looking(-1,0),vertices)).toEqual([])
})
it('keeps the intersection when all original vertices are off screen', () => {
  const points = projectPolygon(looking(1,0,.002),vertices)
  expect(points).toHaveLength(4)
  expect(contains(points,.001,.001)).toBe(true)
  expect(contains(points,.999,.999)).toBe(true)
})
it('validates areas and copies directions before opening scenes', () => {
  const scene = {type:'sphere' as const, id:'one',source:'/pano.jpg'}
  const poly = {id:'area', label:'Go', vertices}
  const check = (item: typeof poly & {target?:string}) => sceneMap([{...scene,polygons:[item]}])
  expect(()=>check({...poly,vertices:vertices.slice(0,2)})).toThrow('three')
  expect(()=>check({...poly,target:'missing'})).toThrow('Unknown target')
  expect(check(poly).get('one').polygons[0].vertices[0]).not.toBe(vertices[0])
})
