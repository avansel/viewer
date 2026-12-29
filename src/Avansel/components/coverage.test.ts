import { expect,it } from 'vitest'
import { fit, latitude, coverageOf, patch } from './coverage'
import { screenToView } from './projection'
import { normLng } from './utils'
import Camera from './Camera'
import { sphereOptions } from './pano/Sphere'

const crop = {projection:'sphere' as const,hfov:160,center:355,top:45,bottom:-15}
it('fits corners and edge centres at different aspects even on shifted or narrow arcs',()=>{
  const camera = new Camera({clientWidth:1,clientHeight:1} as Element)
  for(const c of [crop,{...crop,hfov:25,top:84,bottom:32},{...crop,hfov:302,top:-10,bottom:-90},
    {...crop,hfov:360,top:90,bottom:50},{...crop,hfov:360,bottom:-90}]) {
    for(const aspect of [.36,1,2,4.2]) for (const lat of [-89,0,89]) for (const fov of [4,70,130]) {
      const p=fit(c,aspect,{lat,lng:143,fov})
      expect(p.fov).toBeGreaterThan(0)
      camera.setAspect(aspect)
      camera.setFov(p.fov)
      camera.lookAt(p.lat,p.lng)
      for(const x of [0,.5,1]) for(const y of [0,.5,1]) {
        const ray=screenToView(camera.get(),{top:0,left:0,width:1,height:1},x,y)
        expect(ray.lat).toBeGreaterThanOrEqual(c.bottom-.00001)
        expect(ray.lat).toBeLessThanOrEqual(c.top+.00001)
        expect(Math.abs(normLng(ray.lng-c.center+180)-180)).toBeLessThanOrEqual(c.hfov/2+.00001)
      }
    }
  }
})
it('keeps the horizon and longitude, maps the native cylinder ordinate and snapshots bounds',()=>{
  const c=coverageOf({...crop,projection:'cylinder',top:60,bottom:0})
  expect(latitude(c,.5)).toBeCloseTo(40.8934,3)
  expect(latitude(crop,.5)).toBe(15)
  expect(sphereOptions({coverage:c}).coverage).not.toBe(c)
  const mesh=patch(c,100)
  expect(mesh.parameters.phiLength).toBeCloseTo(160*Math.PI/180)
  expect(mesh.attributes.uv.getY(0)).toBeCloseTo(1)
  expect(mesh.attributes.uv.getY(mesh.attributes.uv.count-1)).toBeCloseTo(0)
  mesh.dispose()
  for(const invalid of [{top:91},{top:-40},{center:Infinity},{projection:'flat'},{hfov:0},{hfov:361},{top:90}])
    expect(()=>coverageOf({...c,...invalid} as typeof c)).toThrow()
})
