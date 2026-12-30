import {it,expect} from 'vitest'
import type { CameraKeyframe, CameraPosition } from '../../../../index'
import { copyCamera, shotAt } from './Guide'
const a={time:0,lng:350,lat:0,fov:70,hold:1}
const b={time:3,lng:10,lat:20,fov:50}
const sample=(keys:CameraKeyframe[],time:number)=>shotAt(copyCamera({keyframes:keys},5,false),time) as CameraPosition
it('holds frames, crosses either seam by the short arc and samples absolute time',()=>{
  expect(sample([a,b],.9).lng).toBe(350)
  expect(sample([a,b],3.1).lng).toBe(10)
  expect(sample([a,b],2).lng).toBeCloseTo(360)
  expect(sample([a,b],2).lat).toBeCloseTo(10)
  expect(sample([a,b],2).fov).toBeCloseTo(60)
  expect(sample([{...a,lng:10},{...b,lng:350}],2).lng).toBeCloseTo(0)
  expect(sample([a,{...b,longitude:'direct'}],2).lng).toBeCloseTo(180)
  expect(sample([a,{...b,easing:'easeInQuad'}],2).lng).toBe(355)
})
it('retains a snapshot of flat keyframes',()=>{
  const frame={time:2,x:1,y:0,zoom:2,easing:'linear'} as const
  const track=copyCamera({keyframes:[{time:0,x:0,y:1,zoom:1},frame]},3,true)
  Object.assign(frame,{zoom:3})
  expect(shotAt(track,1)).toEqual({x:.5,y:.5,zoom:1.5})
})
it('rejects invalid ranges, incompatible coordinates and unknown curves',()=>{
  for(const frame of [{time:1},{time:6},{fov:0},{lat:-91},{lng:NaN},{easing:'constructor'},{hold:4}]){
    expect(()=>sample([a,{...b,...frame} as CameraKeyframe],1)).toThrow()
  }
  expect(()=>copyCamera({keyframes:[a]},5,true)).toThrow()
  expect(()=>sample([b],1)).toThrow()
  expect(()=>sample([],1)).toThrow()
})
