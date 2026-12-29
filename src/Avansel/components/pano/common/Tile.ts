import { Mesh, MeshBasicMaterial, PlaneGeometry, Texture, LinearFilter } from 'three'
import { pano } from '../../../config.json'
import type { SideBounds, TileInfo } from '../../utils'

export class Tile extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  private image = new Image()
  private readonly area: SideBounds
  loaded = false
  failed = false

  constructor(name: string, level: number, data: TileInfo, url: string, done: () => void) {
    const texture = new Texture()
    texture.generateMipmaps = false
    texture.minFilter = LinearFilter
    super(new PlaneGeometry(data.width, data.height), new MeshBasicMaterial({ map: texture }))
    this.name = name
    const half = (pano.tileBase + pano.maxLevels - level) / 2
    this.position.set(data.width / 2 - half + data.offsetX, half - data.height / 2 - data.offsetY, 0)
    this.area = {
      x: {min:data.offsetX/(2*half), max:(data.offsetX+data.width)/(2*half)},
      y: {min:data.offsetY/(2*half), max:(data.offsetY+data.height)/(2*half)}
    }
    this.visible = false
    this.image.crossOrigin = 'anonymous'
    this.image.onload = () => {
      texture.image = this.image
      texture.needsUpdate = true
      this.loaded = this.visible = true
      done()
    }
    this.image.onerror = () => {
      this.failed = true
      done()
    }
    this.image.src = url
  }

  intersects(bounds: SideBounds) {
    const {x, y} = this.area
    return x.min <= bounds.x.max && x.max >= bounds.x.min &&
      y.min <= bounds.y.max && y.max >= bounds.y.min
  }

  dispose() {
    this.image.onload = this.image.onerror = null
    if (!this.image.complete) this.image.removeAttribute('src')
    this.material.map.dispose()
    this.material.dispose()
    this.geometry.dispose()
    this.removeFromParent()
  }
}
