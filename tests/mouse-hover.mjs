import { strict as assert } from 'node:assert'

export async function mouseHover(page) {
  const until = fn => page.waitForFunction(fn,null,{timeout:6000})
  const pose = () => page.evaluate(() => v.getView())
  const center = () => page.evaluate(() => v.screenToView(240,180))
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.evaluate(() => {
    host.style.width = '480px'
    v.setScenes([
      {id:'hover',type:'sphere',source:first,view:{lng:90,lat:0,fov:70},
        hotspots:[{id:'hoverpin',label:'Visit',lat:0,lng:90,target:'end'}]},
      {id:'end',type:'sphere',source:first,view:{lng:28,lat:-4,fov:70}}
    ])
  })
  await until(()=>v.getSceneId()==='hover' && v.canvas.clientWidth===480)
  const base = await pose()
  await page.mouse.move(415,80)
  assert(Math.abs((await center()).lng-90)<.001)
  await page.evaluate(()=>{v.setMouseHover({enabled:true,maxAngle:3,smoothing:.06})})
  await page.mouse.move(460,30,{steps:3})
  await until(()=>v.screenToView(240,180).lng>92.6 && v.screenToView(240,180).lat>2.4)
  assert.deepEqual(await pose(),base)
  const button = page.getByRole('button',{name:'Visit'})
  const box = await button.boundingBox()
  assert(box.x+box.width/2 < 234 && box.y+box.height/2 > 186)
  const projected = await page.evaluate(()=>v.viewToScreen({lat:0,lng:90}))
  assert(Math.abs(box.x+box.width/2-projected.x)<1)
  await page.mouse.move(570,120)
  await until(()=>Math.abs(v.screenToView(240,180).lng-90)<.001)
  await page.mouse.move(10,320)
  await until(()=>v.screenToView(240,180).lng<89)
  await page.emulateMedia({reducedMotion:'reduce'})
  await until(()=>Math.abs(v.screenToView(240,180).lng-90)<.001)
  await page.mouse.move(420,65)
  assert.deepEqual(await pose(),base)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await until(()=>!v.getAutoRotate().reducedMotion)
  await page.mouse.move(30,85)
  await until(()=>v.screenToView(240,180).lng<89)
  await page.mouse.down()
  await page.mouse.move(165,85,{steps:5})
  await page.mouse.up()
  await until(()=>v.getView().lng!==90)
  await page.evaluate(()=>{ v.setView({lng:90,lat:0}).setAutoRotate({enabled:true,delay:0,speed:4,accelerationDuration:0}) })
  await page.mouse.move(458,65)
  await until(()=>v.getView().lng>90 && v.screenToView(240,180).lng>v.getView().lng+1)
  await page.evaluate(()=>{v.setAutoRotate({decelerationDuration:0}).stopAutoRotate().setView({lng:90})})
  await button.focus()
  await page.keyboard.press('Enter')
  await until(()=>v.getSceneId()==='end')
  assert(Math.abs((await center()).lng-28)<.001)
  await page.evaluate(()=>{v.setMouseHover(false); host.style.width='330px'})
}
