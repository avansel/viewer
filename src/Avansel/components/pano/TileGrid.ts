import { Group, LinearFilter, Texture, type Material, type Mesh, type BufferGeometry } from 'three'
import type { Level, LoadHooks, TileResolver } from '../../Types'
import { pano } from '../../config.json'

export interface Cell {
  key: string
  level: number
  x: number
  y: number
  rect: [number,number,number,number]
}

export function checkGrid(levels: Level[]) {
  if (!Array.isArray(levels) || !levels.length || levels.length>pano.maxLevels) throw new RangeError('Invalid raster levels')
  for (const [index,{size,height,tileSize}] of levels.entries()) {
    if (![size,height,tileSize].every(n=>Number.isSafeInteger(n) && n>0) ||
        size <= (levels[index-1]?.size ?? 0) ||
        Math.ceil(size/tileSize)*Math.ceil(height/tileSize) > (index ? 4096 : 16))
      throw new RangeError('Invalid raster dimensions')
  }
}

export function cellsFor({size,height,tileSize}: Level,level: number) {
  const cells: Cell[] = []
  for (let y=0; y*tileSize<height; y++) for (let x=0; x*tileSize<size; x++) {
    const u=x*tileSize/size, v=y*tileSize/height
    const r=Math.min(1,(x+1)*tileSize/size), b=Math.min(1,(y+1)*tileSize/height)
    cells.push({x,y,level,key:[level,x,y].join('/'),rect:[u,v,r,b]})
  }
  return cells
}

type Surface = Mesh<BufferGeometry,Material>
type Entry = {image:HTMLImageElement,mesh?:Surface,texture?:Texture}

// A base grid stays visible while the next visible strip loads. The same
// cache and cancellation rules apply to projected panoramas and flat images.
export class TileGrid {
  readonly group = new Group()
  private cache = new Map<string,Entry>()
  private wanted = new Set<string>()
  private displayed = new Set<string>()
  private ready = false
  private detailed = false
  private disposed = false
  private cells: Cell[][]

  constructor(private levels: Level[], private resolve: TileResolver, private hooks: LoadHooks,
    private mesh: (cell:Cell,map:Texture)=>Surface, private refresh:()=>void) {
    checkGrid(levels)
    this.cells = levels.map(cellsFor)
  }

  update(target: number, visible: (cell:Cell)=>boolean) {
    if (this.disposed) return
    let idx=0
    if (this.ready) while(idx<this.levels.length-1 && this.levels[idx].size<target) idx++
    let detail:Cell[]=[]
    while(idx>0) {
      detail=this.cells[idx].filter(visible)
      if(detail.length<=48) break
      idx--
    }
    const active=idx ? this.cells[0].concat(detail) : this.cells[0]
    this.wanted=new Set(active.map(cell=>cell.key))
    for (const key of this.cache.keys()) {
      if (!this.wanted.has(key) && !this.displayed.has(key)) this.remove(key)
    }
    for (const cell of active) {
      const {key,level,x,y}=cell
      if (this.cache.has(key)) continue
      this.detailed=false
      const url=this.resolve('f',level,x,y)
      const image=new Image()
      const entry:Entry={image}
      this.cache.set(key,entry)
      image.crossOrigin='anonymous'
      image.onerror=()=>{
        if (this.cache.get(key)===entry) this.hooks.error(url,!level && !this.ready)
      }
      image.onload=()=>{
        if(this.cache.get(key)!==entry) return
        const map=entry.texture=new Texture(image)
        map.generateMipmaps=false
        map.minFilter=LinearFilter
        map.needsUpdate=true
        entry.mesh=this.mesh(cell,map)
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
      if (!this.disposed) this.refresh()
      return
    }
    for(const key of this.cache.keys()) if(!this.wanted.has(key)) this.remove(key)
    if(!this.detailed){ this.detailed=true; this.hooks.detail() }
  }

  private remove(key:string) {
    const {mesh,image,texture}=this.cache.get(key)
    this.cache.delete(key)
    image.onerror=image.onload=null
    if(!image.complete) image.removeAttribute('src')
    texture?.dispose()
    if(mesh) {
      mesh.material.dispose()
      mesh.geometry.dispose()
      mesh.removeFromParent()
    }
  }

  dispose() {
    this.disposed=true
    for(const key of this.cache.keys()) this.remove(key)
    this.group.removeFromParent()
  }
}
