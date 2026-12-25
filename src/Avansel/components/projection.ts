import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Direction } from '../Types'
import { latLngToPos, normLng } from './utils'

type Viewport = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function screenToView(camera: PerspectiveCamera, rect: Viewport, x: number, y: number) {
  if (!rect.width || !rect.height) throw new RangeError('The panorama has no visible area')
  const ray = new Vector3(
    2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height, .5
  ).unproject(camera).sub(camera.position).normalize()
  return {
    lat: MathUtils.radToDeg(Math.asin(MathUtils.clamp(ray.y, -1, 1))),
    lng: normLng(MathUtils.radToDeg(Math.atan2(ray.z, ray.x))),
    x: ray.x, y: ray.y, z: ray.z
  }
}

export function viewToScreen(camera: PerspectiveCamera, rect: Viewport, direction: Direction) {
  const {x,y,z} = latLngToPos(direction.lat, direction.lng)
  const point = new Vector3(x,y,z).project(camera)
  return {
    x: rect.left + (point.x + 1) * rect.width / 2,
    y: rect.top + (1 - point.y) * rect.height / 2,
    visible: rect.width > 0 && rect.height > 0 &&
      Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1
  }
}
