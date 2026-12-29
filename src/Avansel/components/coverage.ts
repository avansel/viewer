import { MathUtils, SphereGeometry } from 'three'
import type { Coverage, CameraPosition } from '../../../index'
import { normLng } from './utils'

const rad = Math.PI / 180
export function coverageOf(c: Coverage): Coverage {
  if (!c || !['sphere','cylinder'].includes(c.projection) ||
      ![c.hfov,c.center,c.top,c.bottom].every(Number.isFinite) ||
      c.hfov < 1 || c.hfov > 360 || Math.abs(c.center) > 360 ||
      c.top > 90 || c.bottom < -90 || c.top - c.bottom < 1 ||
      (c.projection === 'cylinder' && (c.top > 89.9 || c.bottom < -89.9)))
    throw new RangeError('Invalid panorama coverage')
  return {...c}
}

// The rays at the top and bottom corners are closer to the equator than
// their row centres. Measure the entire perspective frame, including poles.
function bounds(c: Coverage, aspect: number, fov: number) {
  const half = fov / 2
  const dx = aspect * Math.sin(half*rad)
  const factor = Math.hypot(1, dx)
  const edge = (angle: number) => angle < 0 ? Math.asin(Math.sin(angle*rad)*factor)/rad : angle
  const arc = c.hfov < 360
  const tilt = arc ? Math.acos(dx / Math.tan(Math.min(c.hfov,179.98)*rad/2))/rad - half : 90
  const low = Math.max(-tilt, c.bottom === -90 && !arc ? -90 : -edge(-c.bottom)+half)
  const high = Math.min(tilt, c.top === 90 && !arc ? 90 : edge(c.top)-half)
  return {low,high,dx,half}
}

export function fit(c: Coverage, aspect: number, view: CameraPosition): CameraPosition {
  let {lat,lng,fov} = view
  let b = bounds(c, aspect, fov)
  if (!(b.low <= b.high)) {
    let min = 0, max = fov
    for (let i=0; i<28; i++) {
      const mid = (min+max)/2
      const candidate = bounds(c,aspect,mid)
      if (candidate.low <= candidate.high) min = mid
      else max = mid
    }
    fov = min
    b = bounds(c,aspect,fov)
  }
  lat = MathUtils.clamp(lat,b.low,b.high)
  if (c.hfov < 360) {
    const span = Math.atan2(b.dx,Math.cos((Math.abs(lat)+b.half)*rad))/rad
    const limit = Math.max(0,c.hfov/2-span)
    const delta = lng-c.center
    lng = c.center+MathUtils.clamp(Math.abs(delta)<=180 ? delta : normLng(delta+180)-180,-limit,limit)
  }
  return {lat,lng,fov}
}

// Image coordinates have their origin at the upper left. A cylinder's
// vertical coordinate is linear in tan(latitude), not in latitude.
export function latitude(c: Coverage, v: number) {
  if (c.projection === 'sphere') return c.top + (c.bottom-c.top)*v
  return Math.atan(Math.tan(c.top*rad)*(1-v)+Math.tan(c.bottom*rad)*v)/rad
}

export function patch(c: Coverage, radius: number, u0=0, v0=0, u1=1, v1=1) {
  const angle = c.hfov*(u1-u0)
  const top = latitude(c,v0), bottom = latitude(c,v1)
  const cols = Math.max(3,Math.ceil(angle/1.5))
  const rows = Math.max(2,Math.ceil((top-bottom)/1.5))
  const g = new SphereGeometry(radius,cols,rows,(c.center+c.hfov*(u0-.5))*rad,
    angle*rad,(90-top)*rad,(top-bottom)*rad)
  g.scale(-1,1,1)
  const uv = g.attributes.uv
  for (let j=0; j<=rows; j++) {
    let y = j/rows
    if (c.projection === 'cylinder') {
      const t = Math.tan(top*rad), b = Math.tan(bottom*rad)
      y = (t-Math.tan((top+(bottom-top)*y)*rad))/(t-b)
    }
    for(let i=0; i<=cols; i++) uv.setXY(j*(cols+1)+i,i/cols,1-y)
  }
  return g
}
