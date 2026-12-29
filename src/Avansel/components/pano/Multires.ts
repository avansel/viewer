import { Frustum, Group, Matrix4 } from 'three'
import { createSide, deleteSide, faceBounds } from './common/Side'
import { Tile } from './common/Tile'
import { sides, tilesFor } from '../utils'
import { pano } from '../../config.json'
import type Controls from '../../systems/Controls'
import type { Level, LoadHooks, TileResolver, TileSource } from '../../Types'

const whole = {x:{min:0,max:1}, y:{min:0,max:1}}

export class Multires {
  private instance = new Group()
  private faces = new Map<string, Group>()
  private active = new Set<string>()
  private resolve: TileResolver
  private base: number
  private ready = false
  private detailed = false
  private disposed = false
  private levels: Level[]

  constructor(levels: Level[], source: TileSource, private controls: Controls, private hooks: LoadHooks, private readonly minimum?: number) {
    this.levels = levels.map(l => ({...l}))
    if (!levels.length || levels.length > pano.maxLevels || levels.some((l,i) =>
      !Number.isSafeInteger(l.size) || !Number.isSafeInteger(l.tileSize) ||
      l.tileSize <= 0 || l.size <= 0 || (i > 0 && levels[i-1].size >= l.size))) {
      throw new RangeError('Expected 1–16 increasing cube levels with positive integer sizes')
    }
    this.base = Math.max(0, levels.findIndex(l => l.fallback))
    const fallback = levels[this.base]
    if (Math.ceil(fallback.size / fallback.tileSize) > 8)
      throw new RangeError('Provide a smaller fallback level (up to 8 × 8 tiles per face)')
    this.resolve = typeof source === 'string' ? () => source : source()
    this.instance.name = 'multires-pano'
    this.controls.canvas.addEventListener('viewChanged', this.update)
    try { this.update() } catch (error) { this.dispose(); throw error }
  }

  get() { return this.instance }

  minFov() {
    if (this.minimum !== undefined) return this.minimum
    const { size } = this.levels[this.levels.length - 1]
    return Math.min(70, Math.max(1, this.controls.canvas.clientHeight) * 100 / (size * .9 * pano.pixelZoom))
  }

  private update = () => {
    if (this.disposed) return
    const camera = this.controls.camera.get()
    camera.updateMatrixWorld()
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse
    ))
    const target = Math.max(1, this.controls.canvas.clientHeight) * 100 / (.9 * camera.fov)
    // One complete fallback plus the closest detailed level. Skip intermediate
    // downloads when the user jumps directly to a deep zoom.
    let detail = this.levels.findIndex(l => l.size >= target)
    if (detail < 0) detail = this.levels.length - 1
    const active = new Set<string>()
    for (const level of new Set([this.base, detail])) {
      for (const side of sides) {
        const key = level + '-' + side
        const face = this.faces.get(key) ?? createSide(side, level)
        const bounds = level === this.base ? whole : faceBounds(face, level, frustum)
        if (!bounds) continue
        active.add(key)
        if (!this.faces.has(key)) {
          this.faces.set(key, face)
          this.instance.add(face)
        } else if (level === this.base) continue
        const existing = new Map((face.children as Tile[]).map(tile => [tile.name, tile]))
        for (const data of tilesFor(level, this.levels[level], bounds)) {
          const name = [key,data.x,data.y].join('-')
          if (existing.delete(name)) continue
          const url = this.resolve(side, level, data.x, data.y)
          this.detailed = false
          const tile = new Tile(name, level, data, url, () => {
            if (tile.failed) this.hooks.error(url, level === this.base && !this.ready)
            this.checkLoaded()
          })
          face.add(tile)
        }
        for (const tile of existing.values()) tile.dispose()
      }
    }
    // Keep the visible part of the outgoing level while the next one loads.
    // Never fetch tiles on its behalf. An immediate reversal can reuse them.
    this.active = active
    for (const [key, face] of this.faces) {
      if (active.has(key)) continue
      const level = Number(key.split('-')[0])
      const bounds = faceBounds(face, level, frustum)
      for (const tile of [...face.children] as Tile[]) {
        if (!tile.loaded || !bounds || !tile.intersects(bounds)) tile.dispose()
      }
      if (!face.children.length) this.drop(key, face)
    }
    this.checkLoaded()
  }

  private drop(key: string, face: Group) {
    deleteSide(face)
    this.faces.delete(key)
  }

  private checkLoaded() {
    if (this.disposed) return
    const complete = (g: Group) => (g.children as Tile[]).every(t => t.loaded)
    if (!this.ready && sides.every(s => complete(this.faces.get(this.base + '-' + s)))) {
      this.ready = true
      this.hooks.ready()
    }
    if (!this.ready || this.disposed) return
    for (const key of this.active) if (!complete(this.faces.get(key))) return
    // Commit in one turn before the next draw, also when the lower level
    // was already loaded. A failed replacement leaves the old detail intact.
    for (const [key, face] of this.faces) {
      if (!this.active.has(key)) this.drop(key, face)
    }
    if (!this.detailed) {
      this.detailed = true
      this.hooks.detail()
    }
  }

  dispose() {
    this.disposed = true
    this.controls.canvas.removeEventListener('viewChanged', this.update)
    for (const face of this.faces.values()) deleteSide(face)
    this.faces.clear()
    this.active.clear()
    this.instance.removeFromParent()
  }
}
