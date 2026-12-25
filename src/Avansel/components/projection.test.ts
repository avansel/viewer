import { expect, it } from 'vitest'
import Camera from './Camera'
import { screenToView, viewToScreen } from './projection'
const rect = {left:73,top:180,width:800,height:450}
const camera = new Camera({clientWidth:800,clientHeight:450} as Element)
it('round trips client pixels across the seam and near a pole',()=>{
  for (const lng of [0,90,215,359]) for(const lat of [-87,0,60]) {
    camera.lookAt(lat,lng)
    const view=screenToView(camera.get(),rect,279,415)
    const point=viewToScreen(camera.get(),rect,view)
    expect(point.visible).toBe(true)
    expect(point.x).toBeCloseTo(279,5)
    expect(point.y).toBeCloseTo(415,5)
    expect(Math.hypot(view.x,view.y,view.z)).toBeCloseTo(1,8)
  }
})
it('hides directions behind the camera',()=>{
  camera.lookAt(0,90)
  expect(viewToScreen(camera.get(),rect,{lat:0,lng:270}).visible).toBe(false)
})
