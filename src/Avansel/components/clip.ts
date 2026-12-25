import type { Frustum, Vector3 } from 'three'

// Clip in world space before projecting. Interpolate face UVs at every cut.
export function clip(points: {x: number, y: number, p: Vector3}[], frustum: Frustum) {
  for (const plane of frustum.planes) {
    const polygon: typeof points = []
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length]
      const da = plane.distanceToPoint(a.p), db = plane.distanceToPoint(b.p)
      if (da >= 0) polygon.push(a)
      if ((da < 0) !== (db < 0)) {
        const t = da / (da - db)
        polygon.push({x:a.x + (b.x - a.x)*t, y:a.y + (b.y - a.y)*t, p:a.p.clone().lerp(b.p, t)})
      }
    }
    if (!polygon.length) return []
    points = polygon
  }
  return points
}
