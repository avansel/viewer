export type { CameraPosition, Direction, Level, TileResolver, TileSource, SphereOptions, Hotspot, Polygon, SceneSpec } from '../../index'
export interface LoadHooks {
  ready: () => void
  error: (url: string, fatal: boolean) => void
  detail: () => void
}
