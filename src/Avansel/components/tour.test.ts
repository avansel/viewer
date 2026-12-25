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
