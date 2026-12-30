import {it,expect} from 'vitest'
import {makePlan,locate} from './Route'
import {sceneMap} from '../tour'
const catalog=sceneMap([{id:'a',type:'sphere',source:'test',timeline:{duration:2}},
  {id:'b',type:'image',source:'test',timeline:{duration:4}},{id:'c',type:'sphere',source:'test'}])
const first={id:'first',sceneId:'a'}
const steps=[first,{id:'middle',sceneId:'b'},{id:'last',sceneId:'a'}]
it('maps continuous time to distinct visits, including the final boundary',()=>{
  const {offsets,duration}=makePlan(catalog,{steps})
  expect(offsets).toEqual([0,2,6])
  expect(duration).toEqual(8)
  expect([-1,1,2,5.5,6,9].map(t=>locate(offsets,duration,t))).toEqual([
    {index:0,time:0},{index:0,time:1},{index:1,time:0},{index:1,time:3.5},{index:2,time:0},{index:2,time:2}])
  expect(()=>locate(offsets,duration,NaN)).toThrow()
})
it('rejects duplicate steps, missing timelines and unknown policy',()=>{
  for (const list of [[],[first,first],[{...first,sceneId:'c'}],[{...first,sceneId:'z'}]])
    expect(()=>makePlan(catalog,{steps:list})).toThrow()
  expect(()=>makePlan(catalog,{steps,policy:'bad' as 'manual'})).toThrow()
})
