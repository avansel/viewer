import type { TiledImage } from '../../../../index'
import type { LoadHooks } from '../../Types'
import type Controls from '../../systems/Controls'
import { TileGrid } from '../pano/TileGrid'
import { FlatView } from './FlatView'

export class FlatTiles {
  readonly flat: FlatView
  private grid: TileGrid

  constructor(scene: TiledImage, private controls: Controls, hooks: LoadHooks) {
    const {levels} = scene
    const full = levels[levels.length-1]
    this.flat = new FlatView(controls,scene.options ?? {},this.update)
    this.grid = new TileGrid(levels,scene.source(),hooks,({rect,level},map)=>{
      const mesh = this.flat.mesh(...rect)
      mesh.material.uniforms.map.value = map
      mesh.renderOrder = level
      return mesh
    },this.update)
    try { this.flat.resize(full.size,full.height) }
    catch (error) { this.dispose(); throw error }
  }

  private update = () => {
    const {w,h,left,top} = this.flat.rect
    const target = this.controls.canvas.width * w
    this.grid.update(target,({rect:[u,v,r,b]})=>
      left+r*w>0 && left+u*w<1 && top+b*h>0 && top+v*h<1)
  }

  get() { return this.grid.group }
  minFov() { return 1 }
  dispose() { this.grid.dispose() }
}
