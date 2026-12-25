export interface CameraPosition { lat: number; lng: number; fov: number }
export interface Level { tileSize: number; size: number; fallback?: boolean }
export type TileResolver = (side: string, level: number, x: number, y: number) => string
export type TileSource = string | (() => TileResolver)
export interface LoadHooks {
  ready: () => void
  error: (url: string, fatal: boolean) => void
  detail: () => void
}
export type Direction = Pick<CameraPosition, 'lat' | 'lng'>
export interface SphereOptions { align?: 'legacy' | 'center'; yawOffset?: number }
export interface Hotspot extends Direction { id: string; label: string; target?: string }
export type SceneSpec = {
  id: string
  view?: Partial<CameraPosition>
  hotspots?: Hotspot[]
} & ({type: 'sphere'; source: string; options?: SphereOptions}
  | {type: 'multires'; source: TileSource; levels: Level[]})
