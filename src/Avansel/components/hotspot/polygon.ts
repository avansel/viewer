import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { copyLink } from '../navigation'
import { clip } from '../clip'
import { latLngToPos } from '../utils'
import type { Direction, Polygon } from '../../Types'

type Point = {x: number, y: number}

export function copyPolygon(data: Polygon): Polygon {
  if (!data.id || !data.label || !Array.isArray(data.vertices) || data.vertices.length < 3 ||
    !data.vertices.every(p => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng))) {
    throw new TypeError('Each polygon needs an id, label and at least three valid directions')
  }
  return {...data, ...copyLink(data), vertices:data.vertices.map(p => ({...p}))}
}

// Project unit directions, rather than interpolating longitude at the 0° seam.
export function projectPolygon(camera: PerspectiveCamera, vertices: Direction[]): Point[] {
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
    camera.projectionMatrix, camera.matrixWorldInverse
  ))
  const points = vertices.map(({lat, lng}) => {
    const {x,y,z} = latLngToPos(lat, lng)
    return {x:0, y:0, p:new Vector3(x,y,z)}
  })
  return clip(points, frustum).map(({p}) => {
    const {x,y} = p.clone().project(camera)
    return {x:(1+x)/2, y:(1-y)/2}
  })
}

export function contains(points: Point[], x: number, y: number) {
  let inside = false
  for (let i=0; i<points.length; i++) {
    const a = points[i], b = points[(i+1) % points.length]
    if ((a.y > y) !== (b.y > y) && x < a.x + (y-a.y)*(b.x-a.x)/(b.y-a.y)) inside = !inside
  }
  return inside
}
