import { expect, it } from 'vitest'
import { fitFrame, framing, level, time } from './options'
import { sceneMap } from '../tour'
import { stereo } from './Mixer'
import { alignAxis, zoomLimit } from './FlatView'
import { cellsFor } from '../pano/TileGrid'
import type { SceneSpec } from '../../../../index'

it('fits by the media and display ratios, respecting normalized crop alignment', () => {
  expect(fitFrame(framing({}), 2, 1)).toEqual({w:1,h:.5,x:0,y:0})
  expect(fitFrame(framing({fit:'cover',x:0}), 2, 1)).toMatchObject({w:2,h:1,x:1})
  expect(fitFrame(framing({fit:'cover',y:0}), 1, 2)).toMatchObject({w:1,h:2,y:-1})
  expect(fitFrame(framing({zoom:2,x:1}), 2, 1)).toMatchObject({w:2,h:1,x:-1})
})

it('pans to the right for increasing longitude and crosses the seam continuously', () => {
  expect(stereo({lng:0,lat:0},270)).toBeCloseTo(1)
  expect(stereo({lng:0,lat:0},90)).toBeCloseTo(-1)
  expect(stereo({lng:1,lat:0},359)).toBeCloseTo(stereo({lng:3,lat:0},1))
  expect(stereo({lng:1,lat:90},0)).toBeCloseTo(0)
})

it('keeps the pixel under the cursor while scaling and clamps both sides during pan', () => {
  expect(alignAxis(1,.5,.75,.75,2,.5)).toBeCloseTo(.75)
  expect(alignAxis(2,.75,.75,.75,1.5,.5)).toBeCloseTo(.75)
  expect(alignAxis(2,.5,.25,.5,1,.5)).toBeCloseTo(.25)
  expect(alignAxis(2,.5,.2,.9,1,.5)).toBe(0)
  expect(alignAxis(2,.5,.9,.2,1,.5)).toBe(1)
  expect(alignAxis(1.1,.1,.25,.3,.8,.5)).toBe(.5)
})

it('allows more zoom for larger sources and uses the fitted dimension', () => {
  expect(zoomLimit('contain',4000,2000,1000,1000)).toBe(8)
  expect(zoomLimit('cover',4000,2000,1000,1000)).toBe(4)
  expect(zoomLimit('contain',200,300,1000,1000)).toBe(2)
  expect(zoomLimit('contain',2000,4000,1000,500)).toBe(16)
  expect(()=>framing({maxZoom:.9})).toThrow('maxZoom')
})

it('validates native photo tiles before loading and crops partial edge cells', () => {
  const levels = [{size:500,height:250,tileSize:512},{size:1500,height:750,tileSize:512}]
  const scene: SceneSpec = {id:'a',type:'image',source:()=>()=>'/tile',levels}
  const copy = sceneMap([scene]).get('a')
  const cells = cellsFor(levels[1],1)
  expect(cells).toHaveLength(6)
  expect(cells[5].rect).toEqual([1024/1500,512/750,1,1])
  levels[1].height = 200
  expect(copy).toMatchObject({levels:[{height:250},{height:750}]})
  expect(()=>sceneMap([scene])).toThrow('aspect ratio')
  expect(()=>sceneMap([{...scene,levels:[]}])).toThrow('levels')
})

it('rejects invalid media, gain and time before replacing a scene', () => {
  for (const value of [-1,NaN,Infinity]) {
    expect(() => time(value)).toThrow()
    expect(() => level(value)).toThrow()
  }
  const first: SceneSpec = {id:'a',type:'sphere',source:'a'}
  for (const options of [{defer:true},{poster:''},{volume:2},{loop:1},{zoom:.1},{x:-1},{fit:'stretch'}]) {
    expect(() => sceneMap([first,{id:'b',type:'video',source:'b',options} as SceneSpec])).toThrow()
  }
  for (const options of [{minFov:0},{coverage:{}},{yawOffset:NaN}]) {
    expect(() => sceneMap([first,{id:'b',type:'video360',source:'b',options}])).toThrow()
  }
  expect(() => sceneMap([{id:'b',type:'image',source:'b',
    hotspots:[{id:'h',label:'h',lat:0,lng:0}]}])).toThrow('panorama')
})

it('snapshots unvisited media options', () => {
  const options = {align:'center' as const,volume:.5,loop:true,minFov:30}
  const catalog = sceneMap([{id:'a',type:'video360',source:'clip',options}])
  options.volume = .2
  expect(catalog.get('a').options).toEqual({...options,volume:.5})
})

it('keeps hotspot inserts independent of caller mutations and checks their geometry', () => {
  const insert = {placement:'world' as const, type:'video' as const, source:'a', label:'Screen',
    width:30, lng:90, lat:0, options:{loop:true}}
  const hotspot = {id:'h',label:'Watch',lng:0,lat:0,insert}
  const scene: SceneSpec = {id:'a',source:'a',type:'sphere',hotspots:[hotspot]}
  const copy = sceneMap([scene]).get('a').hotspots[0]
  insert.options.loop = false
  expect(copy.insert).toMatchObject({options:{loop:true}})
  expect(() => sceneMap([{...scene,hotspots:[{...hotspot,target:'a'}]}])).toThrow('one hotspot action')
  insert.width = 180
  expect(() => sceneMap([scene])).toThrow('angular')
})
