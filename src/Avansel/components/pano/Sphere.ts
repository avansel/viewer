import { coverageOf, patch } from '../coverage'
import { SphereGeometry, Mesh, MeshBasicMaterial, Texture } from 'three'
import { pano, controls } from '../../config.json'
import type Controls from '../../systems/Controls'
import type { LoadHooks, ZoomOptions, SphereOptions } from '../../Types'

// Snapshot and validate before starting a load, including scenes not yet visited.
export function zoomOptions({minFov,coverage}: ZoomOptions = {}): ZoomOptions {
  if (minFov !== undefined &&
      (!Number.isFinite(minFov) || minFov < controls.fovMin || minFov > controls.fovMax))
    throw new RangeError('minFov must be between ' + controls.fovMin + ' and ' + controls.fovMax + ' degrees')
  return {...(minFov === undefined ? {} : {minFov}), ...(coverage === undefined ? {} : {coverage:coverageOf(coverage)})}
}

export function sphereOptions(options: SphereOptions = {}): SphereOptions {
  const validated = zoomOptions(options)
  const { yawOffset } = options
  if (yawOffset !== undefined && !Number.isFinite(yawOffset)) throw new RangeError('yawOffset must be finite')
  if (validated.coverage && (options.align === 'center' || yawOffset))
    throw new RangeError('Use coverage.center for the image heading')
  return {...options,...validated}
}

export function sphereMesh(options: SphereOptions) {
  const geometry = options.coverage ? patch(options.coverage,pano.tileBase) :
    new SphereGeometry(pano.tileBase, 64, 64).scale(-1,1,1)
  const mesh = new Mesh(geometry, new MeshBasicMaterial())
  mesh.rotation.y = ((options.align === 'center' ? 90 : 0) + (options.yawOffset ?? 0)) * Math.PI / 180
  return mesh
}

export function zoomFloor(canvas: HTMLCanvasElement, pixels: number, hfov = 360) {
  return Math.min(70, Math.max(1,canvas.clientWidth) * hfov / (pixels * pano.pixelZoom))
}

export default class Sphere {
  readonly coverage?: SphereOptions['coverage']
  private readonly minimum?: number
  private image = new Image()
  private instance: ReturnType<typeof sphereMesh>

  constructor(source: string, private controls: Controls, hooks: LoadHooks, options: SphereOptions) {
    this.coverage = options.coverage
    const map = new Texture()
    this.instance = sphereMesh(options)
    this.instance.material.map = map
    this.minimum = options.minFov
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
    if (this.minimum !== undefined) return this.minimum
    return zoomFloor(this.controls.canvas, this.image.naturalWidth, this.coverage?.hfov)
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
