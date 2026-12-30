import { ShaderMaterial, type Texture } from 'three'
import type { FlatSource, VideoSphere } from '../../../../index'
import { sphereMesh, zoomFloor } from '../pano/Sphere'
import type { LoadHooks } from '../../Types'
import type Controls from '../../systems/Controls'
import { FlatView } from './FlatView'
import { Visual } from './Visual'
import { report } from './Transport'

export class MediaScene {
  readonly flat?: FlatView
  private mesh: ReturnType<FlatView['mesh']> | ReturnType<typeof sphereMesh>
  private visual: Visual
  private committed = false
  private disposed = false

  constructor(private scene: (FlatSource | VideoSphere) & {id:string}, private controls: Controls, private hooks: LoadHooks) {
    if (scene.type === 'video360') this.mesh = sphereMesh(scene.options ?? {})
    else {
      this.flat = new FlatView(controls,scene.options ?? {})
      this.mesh = this.flat.mesh()
    }
    this.visual = new Visual(scene.type, scene.source, scene.type !== 'image' ? scene.options ?? {} : {},
      this.show, this.notify)
  }

  get playback() { return this.visual.playback }
  get() { return this.mesh }
  minFov() {
    if (this.scene.type !== 'video360') return 1
    return this.scene.options?.minFov ?? zoomFloor(this.controls.canvas, this.visual.width)
  }

  private notify = (event: string, error?: unknown) => {
    if (this.disposed) return
    if (event === 'error' && !this.committed) {
      this.hooks.error(this.scene.source, true)
      return
    }
    if (this.committed) report(this.controls.canvas, {role:'scene', source:this.scene.source, sceneId:this.scene.id},
      this.playback, event, error)
  }

  private show = (texture: Texture) => {
    const {material} = this.mesh
    if (material instanceof ShaderMaterial) material.uniforms.map.value = texture
    else material.map = texture
    this.flat?.resize(this.visual.width,this.visual.height)
    if (!this.committed) {
      this.committed = true
      this.hooks.ready()
    } else {
      this.controls.canvas.dispatchEvent(new Event('viewChanged'))
    }
    if (this.disposed) return
    this.notify('ready')
    if (!this.disposed) this.hooks.detail()
  }

  dispose() {
    this.disposed = true
    this.visual.dispose()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
