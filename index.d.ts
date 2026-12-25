export interface CameraPosition { lat: number; lng: number; fov: number }
export interface Level { tileSize: number; size: number; fallback?: boolean }
export type TileResolver = (side: string, level: number, x: number, y: number) => string
export type TileSource = string | (() => TileResolver)
export type Direction = Pick<CameraPosition, 'lat' | 'lng'>
export interface SphereOptions { align?: 'legacy' | 'center'; yawOffset?: number }
export interface Hotspot extends Direction { id: string; label: string; target?: string }
export interface Polygon { id: string; label: string; vertices: Direction[]; target?: string }
export type SceneSpec = {
  id: string
  view?: Partial<CameraPosition>
  hotspots?: Hotspot[]
  polygons?: Polygon[]
} & ({type: 'sphere'; source: string; options?: SphereOptions}
  | {type: 'multires'; source: TileSource; levels: Level[]})

export class Avansel {
  constructor(container: Element)
  readonly container: Element
  readonly canvas: HTMLCanvasElement
  sphere(source: string, options?: SphereOptions): this
  multires(levels: Level[], source: TileSource): this
  withTween(enabled: boolean): this
  getView(): CameraPosition
  setView(view: Partial<CameraPosition>, smooth?: boolean): this
  screenToView(clientX: number, clientY: number): Direction & {x: number; y: number; z: number}
  viewToScreen(direction: Direction): {x: number; y: number; visible: boolean}
  setScenes(scenes: SceneSpec[], start?: string): this
  goToScene(id: string): this
  getSceneId(): string | null
  addHotspot(marker: Hotspot): this
  updateHotspot(id: string, changes: Partial<Hotspot>): this
  removeHotspot(id: string): this
  addPolygon(polygon: Polygon): this
  updatePolygon(id: string, changes: Partial<Polygon>): this
  removePolygon(id: string): this
  retry(): this
  render(): void
  start(): this
  stop(): void
  destroy(): void
}
