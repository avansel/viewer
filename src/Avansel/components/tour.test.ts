import { expect, it } from 'vitest'
import { sceneMap } from './tour'
import type { SceneSpec } from '../Types'

const scene: SceneSpec = {id:'one',type:'sphere',source:'one.jpg'}
const marker = {id:'a',label:'Continue',lat:0,lng:90,target:'two'}
it('validates navigation before replacing the current scene',()=>{
  expect(()=>sceneMap([scene,scene])).toThrow('unique')
  expect(()=>sceneMap([{...scene,hotspots:[marker]}])).toThrow('Unknown target')
  expect(()=>sceneMap([{...scene,hotspots:[marker,marker]}])).toThrow('Duplicate hotspot')
})
it('copies valid references and accepts a reverse link',()=>{
  const start={...scene,hotspots:[marker]}
  const result=sceneMap([start,{...scene,id:'two',hotspots:[{...marker,target:'one'}]}])
  expect(result.get('one').hotspots[0]).not.toBe(marker)
  expect(result.get('two').hotspots[0].target).toBe('one')
})

it('preserves fixed sphere limits independently of caller mutations', () => {
  const options = {minFov:12, yawOffset:20}
  const copy = sceneMap([{...scene, options}]).get('one')
  options.minFov = 44
  expect(copy.type === 'sphere' && copy.options).toEqual({minFov:12,yawOffset:20})
  for (const minFov of [0.0055, 70, 130]) {
    expect(()=>sceneMap([{...scene, options:{minFov}}])).not.toThrow()
  }
})

it('rejects an invalid sphere limit even in a later scene', () => {
  for (const minFov of [NaN, Infinity, -1, 0, 0.005, 131, null, '20']) {
    expect(()=>sceneMap([scene,{...scene,id:'later',options:{minFov:minFov as number}}])).toThrow('minFov')
  }
})

it('copies tiled zoom limits and rejects invalid limits before visiting', () => {
  const options = {minFov:12}
  const tiles: SceneSpec = {id:'tiles',type:'multires',levels:[{tileSize:512,size:512}],source:'tile.jpg',options}
  const copy = sceneMap([tiles]).get('tiles')
  options.minFov = 0
  expect(copy.options).toEqual({minFov:12})
  expect(()=>sceneMap([scene,tiles])).toThrow('minFov')
})
