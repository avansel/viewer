import { SphereGeometry, Mesh, MeshBasicMaterial, Texture } from 'three'
import { pano } from '../../config.json'
import type Controls from '../../systems/Controls'
import type { LoadHooks, SphereOptions } from '../../Types'

export default class Sphere {
  private image = new Image()
  private instance: Mesh<SphereGeometry, MeshBasicMaterial>

  constructor(source: string, private controls: Controls, hooks: LoadHooks, options: SphereOptions) {
    const geometry = new SphereGeometry(pano.tileBase, 64, 64)
    geometry.scale(-1, 1, 1)
    const map = new Texture()
    this.instance = new Mesh(geometry, new MeshBasicMaterial({ map }))
    const offset = options.yawOffset ?? 0
    if (!Number.isFinite(offset)) throw new RangeError('yawOffset must be finite')
    this.instance.rotation.y = ((options.align === 'center' ? 90 : 0) + offset) * Math.PI / 180
    this.image.crossOrigin = 'anonymous'
    this.image.onload = () => {
      map.image = this.image
      map.needsUpdate = true
      hooks.ready()
      hooks.detail()
    }
    this.image.onerror = () => hooks.error(source, true)
    this.image.src = source
  }

  minFov() {
    const width = Math.max(1, this.controls.canvas.clientWidth)
    return Math.min(70, width * 360 / (this.image.naturalWidth * pano.pixelZoom))
  }

  get() { return this.instance }

  dispose() {
    this.image.onload = this.image.onerror = null
    if (!this.image.complete) this.image.removeAttribute('src')
    this.instance.removeFromParent()
    this.instance.geometry.dispose()
    this.instance.material.map.dispose()
    this.instance.material.dispose()
  }
}
