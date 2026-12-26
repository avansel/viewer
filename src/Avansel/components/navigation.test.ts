import { expect, it } from 'vitest'
import type { SceneSpec } from '../../../index'
import { mapHeading, resolveArrival, transitionOptions } from './navigation'
import { sceneMap } from './tour'

const view = {lng:359,lat:17,fov:44}
const a: SceneSpec = {id:'a',type:'sphere',source:'a.jpg',northLng:0,options:{align:'center',yawOffset:45}}
const b: SceneSpec = {id:'b',type:'multires',levels:[{size:512,tileSize:512}],source:'b.jpg',northLng:180,view:{lng:123}}
const back = {id:'back',target:'a',lat:-75,lng:270,label:'Back'}
const walk = {navigation:'walkthrough'} as const
const keep = {navigation:'keep-direction'} as const

it.each([[359,0,180,179], [2,5,0,357], [90,90,180,180], [-720,360,-1,359]])(
  'maps local yaw %s from %s to %s', (lng,from,to,expected) => expect(mapHeading(lng,from,to)).toBe(expected)
)
it('does not apply sphere texture alignment or a yaw offset twice', () => {
  const there = resolveArrival(a,b,view,keep)
  expect(there.view).toEqual({...view,lng:179})
  expect(resolveArrival(b,a,there.view,keep).view).toEqual(view)
  const c = {...a,northLng:42}
  expect(resolveArrival(c,a,resolveArrival(b,c,there.view,keep).view,keep).view).toEqual(view)
})
it('distinguishes missing from zero, and preserves the legacy view on first entry', () => {
  expect(resolveArrival(null,b,view,walk).view).toEqual({lng:123,lat:0,fov:70})
  expect(resolveArrival(a,b,view).mode).toBe('default-view')
  expect(resolveArrival({...a,northLng:undefined},b,view,keep).fallback).toBe('missing-calibration')
})
it('arrives opposite the paired link, preserving pitch and FOV independently', () => {
  const target = {...b,hotspots:[back],northLng:undefined}
  expect(resolveArrival(a,target,view,walk).view).toEqual({...view,lng:90})
  expect(resolveArrival(a,target,view,{navigation:{mode:'walkthrough',keepPitch:false}}).view)
    .toEqual({lng:90,lat:0,fov:44})
  expect(resolveArrival(a,target,view,{navigation:{mode:'walkthrough',keepFov:false}}).view)
    .toEqual({lng:90,lat:17,fov:70})
  expect(resolveArrival(a,target,view,{...walk,arrival:{lat:-95,lng:367}}))
    .toEqual({view:{lng:7,lat:-90,fov:70},mode:'custom-arrival'})
})
it('does not guess between duplicate paths, unrelated links, or a missing pair', () => {
  const target = {...b,hotspots:[back,{...back,id:'other',lng:130}]}
  expect(resolveArrival(a,target,view,walk)).toMatchObject({mode:'keep-direction',fallback:'ambiguous-backlink'})
  expect(resolveArrival(a,target,view,{...walk,reverseHotspotId:'other'}).view.lng).toBe(310)
  expect(resolveArrival(a,target,view,{...walk,reverseHotspotId:'absent'}).fallback).toBe('missing-backlink')
  expect(resolveArrival({...a,northLng:undefined},b,view,walk).mode).toBe('default-view')
})
it('copies calibration and link options and rejects invalid tours before navigation', () => {
  const marker = {...back,arrival:{lng:10},transition:{type:'fly-in' as const,center:{x:.1,y:.7}}}
  const catalog = sceneMap([a,{...b,hotspots:[marker]}])
  marker.transition.center.x = .9
  marker.arrival.lng = 1
  expect(catalog.get('b').hotspots[0]).toMatchObject({lng:270,arrival:{lng:10},transition:{center:{x:.1}}})
  for (const bad of [{arrival:{lat:NaN}},{navigation:'invalid'},{reverseHotspotId:''},{transition:{type:'fly-in',zoom:5}}])
    expect(()=>sceneMap([a,{...b,hotspots:[{...back,...bad}]}] as SceneSpec[])).toThrow()
  expect(()=>sceneMap([{...a,northLng:NaN}])).toThrow()
  expect(()=>mapHeading(0,Infinity,1)).toThrow()
})
it('validates transition inputs, honors zero and defaults to an instant switch', () => {
  expect(transitionOptions().type).toBe('none')
  expect(transitionOptions({type:'walk-in',duration:0}).duration).toBe(0)
  for (const bad of [{duration:-1},{zoom:Infinity},{center:{x:-1,y:0}},{easing:'guess'},{type:'warp'}])
    expect(()=>transitionOptions({type:'fly-in',...bad} as any)).toThrow()
})
