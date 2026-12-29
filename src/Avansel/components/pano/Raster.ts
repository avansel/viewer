import { Frustum, Group, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, Sphere, Texture, Vector3 } from 'three'
import type { Coverage } from '../../../../index'
import type { Level, LoadHooks, TileResolver, TileSource } from '../../Types'
import type Controls from '../../systems/Controls'
import { latitude, patch } from '../coverage'
import { pano } from '../../config.json'

interface Cell {
  key: string
  level: number
  x: number
  y: number
  bounds: Sphere
  rect: [number,number,number,number]
}
type Entry = {image: HTMLImageElement, mesh?: Mesh<ReturnType<typeof patch>,MeshBasicMaterial>}

// Partial images stay in their native pixel grid. No empty cube faces or
// second full-resolution reprojection, even if the author moves the horizon.
export class Raster {
  private group = new Group()
  private cells: Cell[][]
  private cache = new Map<string,Entry>()
  private wanted = new Set<string>()
  private displayed = new Set<string>()
  private resolve: TileResolver
  private ready = false
  private detailed = false
  private disposed = false
  constructor(private levels: Level[], source: TileSource, private controls: Controls,
    private hooks: LoadHooks, readonly coverage: Coverage, private minimum?: number) {
    if (!levels.length || levels.length>pano.maxLevels) throw new RangeError('Invalid raster levels')
    this.levels = levels.map(l=>({...l}))
    this.cells = this.levels.map(({size,height,tileSize},level)=>{
      if (![size,height,tileSize].every(n=>Number.isSafeInteger(n) && n>0) ||
          size <= (levels[level-1]?.size ?? 0) ||
          Math.ceil(size/tileSize)*Math.ceil(height/tileSize) > (level ? 4096 : 16))
        throw new RangeError('Invalid raster dimensions')
      const cells: Cell[] = []
      for(let y=0; y*tileSize<height; y++) for(let x=0; x*tileSize<size; x++) {
        const u=x*tileSize/size, v=y*tileSize/height
        const r=Math.min(1,(x+1)*tileSize/size), b=Math.min(1,(y+1)*tileSize/height)
        const top=latitude(coverage,v), bottom=latitude(coverage,b)
        const rad=Math.PI/180, lat=(top+bottom)*rad/2
        const lng=(coverage.center+coverage.hfov*((u+r)/2-.5))*rad
        const radius=pano.tileBase-level
        const center=new Vector3(Math.cos(lng)*Math.cos(lat),Math.sin(lat),Math.sin(lng)*Math.cos(lat)).multiplyScalar(radius)
        // A meridian followed by the centre parallel bounds the chord length.
        const reach=Math.min(2,rad*((top-bottom)+Math.cos(lat)*coverage.hfov*(r-u))/2)
        cells.push({x,y,level,key:[level,x,y].join('/'),rect:[u,v,r,b],bounds:new Sphere(center,radius*reach)})
      }
      return cells
    })
    this.resolve=typeof source==='string'?()=>source:source()
    this.controls.canvas.addEventListener('viewChanged',this.update)
    try { this.update() } catch(error) { this.dispose(); throw error }
  }

  get(){ return this.group }
  minFov(){
    return this.minimum ?? Math.min(70,Math.max(1,this.controls.canvas.clientWidth)*this.coverage.hfov /
      (this.levels[this.levels.length-1].size*pano.pixelZoom))
  }

  private update=()=>{
    if(this.disposed) return
    const camera=this.controls.camera.get()
    const target=Math.max(1,this.controls.canvas.clientHeight)*this.coverage.hfov / camera.fov
    let idx=0
    if(this.ready) while(idx<this.levels.length-1 && this.levels[idx].size<target) idx++
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const visible=(cell:Cell)=>frustum.intersectsSphere(cell.bounds)
    let detail:Cell[]=[]
    while(idx>0) {
      detail=this.cells[idx].filter(visible)
      if(detail.length<=48) break
      idx--
    }
    const active=idx ? this.cells[0].concat(detail) : this.cells[0]
    this.wanted=new Set(active.map(cell=>cell.key))
    // Keep just the last complete level while the replacement loads.
    for (const key of this.cache.keys()) {
      if (!this.wanted.has(key) && !this.displayed.has(key)) this.remove(key)
    }
    for (const {key,level,x,y,rect} of active) {
      if (this.cache.has(key)) continue
      this.detailed=false
      const url=this.resolve('f',level,x,y)
      const image=new Image()
      const entry:Entry={image}
      this.cache.set(key,entry)
      image.crossOrigin='anonymous'
      image.onerror=()=>this.hooks.error(url,!level && !this.ready)
      image.onload=()=>{
        if(this.cache.get(key)!==entry) return
        const map=new Texture(image)
        map.generateMipmaps=false
        map.minFilter=LinearFilter
        map.needsUpdate=true
        entry.mesh=new Mesh(patch(this.coverage,pano.tileBase-level,...rect),new MeshBasicMaterial({map}))
        this.group.add(entry.mesh)
        this.complete()
      }
      image.src=url
    }
    this.complete()
  }

  private complete(){
    if(this.disposed || [...this.wanted].some(k=>!this.cache.get(k)?.mesh)) return
    this.displayed=this.wanted
    if(!this.ready) {
      this.ready=true
      this.hooks.ready()
      this.update()
      return
    }
    for(const key of this.cache.keys()) if(!this.wanted.has(key)) this.remove(key)
    if(!this.detailed){ this.detailed=true; this.hooks.detail() }
  }

  private remove(key:string) {
    const {mesh,image}=this.cache.get(key)
    this.cache.delete(key)
    image.onerror=image.onload=null
    if(!image.complete) image.removeAttribute('src')
    if(mesh) {
      mesh.material.map.dispose()
      mesh.material.dispose()
      mesh.geometry.dispose()
      mesh.removeFromParent()
    }
  }

  dispose() {
    this.disposed=true
    this.controls.canvas.removeEventListener('viewChanged',this.update)
    for(const key of this.cache.keys()) this.remove(key)
    this.group.removeFromParent()
  }
}
