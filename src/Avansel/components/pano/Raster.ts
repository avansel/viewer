import { Frustum, Matrix4, Mesh, MeshBasicMaterial, Sphere, Vector3 } from 'three'
import type { Coverage } from '../../../../index'
import type { Level, LoadHooks, TileSource } from '../../Types'
import type Controls from '../../systems/Controls'
import { latitude, patch } from '../coverage'
import { pano } from '../../config.json'
import { TileGrid, type Cell } from './TileGrid'

// Partial images stay in their native pixel grid. No empty cube faces or
// second full-resolution reprojection, even if the author moves the horizon.
export class Raster {
  private grid: TileGrid
  private bounds = new Map<Cell,Sphere>()

  constructor(private levels: Level[], source: TileSource, private controls: Controls,
    hooks: LoadHooks, readonly coverage: Coverage, private minimum?: number) {
    this.levels = levels.map(l=>({...l}))
    const resolve=typeof source==='string'?()=>source:source()
    this.grid=new TileGrid(this.levels,resolve,hooks,({level,rect},map)=>
      new Mesh(patch(coverage,pano.tileBase-level,...rect),new MeshBasicMaterial({map})),this.update)
    this.controls.canvas.addEventListener('viewChanged',this.update)
    try { this.update() } catch(error) { this.dispose(); throw error }
  }

  get(){ return this.grid.group }
  minFov(){
    return this.minimum ?? Math.min(70,Math.max(1,this.controls.canvas.clientWidth)*this.coverage.hfov /
      (this.levels[this.levels.length-1].size*pano.pixelZoom))
  }

  private bound(cell:Cell) {
    if (!this.bounds.has(cell)) {
      const {coverage}=this
      const [u,v,r,b]=cell.rect
      const top=latitude(coverage,v), bottom=latitude(coverage,b)
      const rad=Math.PI/180, lat=(top+bottom)*rad/2
      const lng=(coverage.center+coverage.hfov*((u+r)/2-.5))*rad
      const radius=pano.tileBase-cell.level
      const center=new Vector3(Math.cos(lng)*Math.cos(lat),Math.sin(lat),Math.sin(lng)*Math.cos(lat)).multiplyScalar(radius)
      // A meridian followed by the centre parallel bounds the chord length.
      const reach=Math.min(2,rad*((top-bottom)+Math.cos(lat)*coverage.hfov*(r-u))/2)
      this.bounds.set(cell,new Sphere(center,radius*reach))
    }
    return this.bounds.get(cell)
  }

  private update=()=>{
    const camera=this.controls.camera.get()
    const target=Math.max(1,this.controls.canvas.clientHeight)*this.coverage.hfov / camera.fov
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    this.grid.update(target,cell=>frustum.intersectsSphere(this.bound(cell)))
  }

  dispose() {
    this.controls.canvas.removeEventListener('viewChanged',this.update)
    this.grid.dispose()
  }
}
