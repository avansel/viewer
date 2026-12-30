import { zoomContinuity } from './zoom-continuity.mjs'
import { mouseHover } from './mouse-hover.mjs'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { autoRotate } from './auto-rotate.mjs'
import { navigation } from './navigation.mjs'
import { animations } from './animation.mjs'
import { testMedia } from './media.mjs'
import { testTimeline } from './timeline.mjs'
import { testGuide, testText, testRoute, testToolbar } from './guide.mjs'

const channel = process.env.AVANSEL_BROWSER
const engines = channel === 'chrome' || channel === 'msedge' ? [chromium] : [chromium, firefox, webkit]
for (const engine of engines) {
  // On Linux, Firefox needs a display (Xvfb in CI) for software WebGL.
  const browser = await engine.launch(engine === chromium ? {channel,args:['--enable-unsafe-swiftshader']} :
    engine === firefox && process.platform === 'linux' ?
      {headless:false, firefoxUserPrefs:{'webgl.force-enabled':true}} : {})
  console.log(channel || engine.name(), browser.version())
  try {
    // Firefox touch emulation suppresses mouse PointerEvents. Exercise touch separately.
    const hasTouch = engine !== firefox
    const p = await browser.newPage({viewport:{width:1050,height:840},hasTouch})
    const errors = []
    p.on('pageerror', e=>errors.push(e.message))
    const serve = r=>{
      const path = new URL(r.request().url()).pathname
      if (path==='/test') return r.fulfill({contentType:'text/html',body:'<style>body{margin:0}</style><div id="p" style="width:480px;height:360px"></div>'})
      if (['/index.html','/build/avansel.js','/build/main.js','/examples/fixture.js'].includes(path))
        return r.fulfill({path:resolve('.'+path)})
      return r.fulfill({status:404,body:'no image'})
    }
    await p.route('**/*', serve)
    await p.goto('https://viewer.test/index.html')
    await p.waitForFunction(()=>document.querySelectorAll('canvas').length===4,null,{timeout:5000})
    await p.waitForTimeout(450)
    assert.deepEqual(errors, [])
    await p.goto('https://viewer.test/test')
    await p.evaluate(async()=>{
      const {Avansel}=await import('/build/avansel.js')
      window.fx=await import('/examples/fixture.js')
      window.host=document.querySelector('#p')
      window.v=new Avansel(host).withTween(false).start()
      window.count={}
      for (const key of ['cameraMove','panoClick','fovChanged','panoError','panoLoad','panoDetail','sceneChanged','hotspotClick','polygonClick']) {
        count[key]=0
        v.canvas.addEventListener(key,()=>count[key]++)
      }
      v.canvas.addEventListener('wheel',()=>{},{passive:true})
      window.first=fx.chart('first',2048,1024)
      v.sphere(first)
    })
    const until = fn => p.waitForFunction(fn,null,{timeout:5000})
    await until(()=>v.pano && v.renderer.get().info.memory.textures===1)
    await p.mouse.click(120,110)
    if (hasTouch) await p.touchscreen.tap(120,110)
    else await p.mouse.click(120,110)
    await until(()=>count.panoClick===2)
    assert.equal(await p.evaluate(()=>count.panoClick),2)
    await p.mouse.move(140,150)
    await p.mouse.down()
    await p.mouse.move(690,180,{steps:6})
    await p.mouse.up()
    const moves = await p.evaluate(()=>count.cameraMove)
    await p.mouse.move(150,110)
    assert(moves>0)
    assert.equal(await p.evaluate(()=>count.cameraMove),moves)
    assert.equal(await p.evaluate(()=>count.panoClick),2)
    // Right-click during a primary drag can open a native menu and swallow pointerup.
    await p.mouse.down()
    await p.mouse.move(210,160)
    await p.mouse.down({button:'right'})
    await p.mouse.move(620,150)
    await p.mouse.up({button:'right'})
    await p.mouse.up()
    const released = await p.evaluate(()=>v.getView().lng)
    await p.mouse.move(200,150)
    assert.equal(await p.evaluate(()=>v.controls.isInteracting), false)
    assert.equal(await p.evaluate(()=>v.getView().lng), released)
    assert(await p.evaluate(()=>v.canvas.dispatchEvent(new MouseEvent('contextmenu',{cancelable:true}))))
    await p.mouse.down()
    await p.mouse.move(105,140)
    await p.mouse.up()
    assert.notEqual(await p.evaluate(()=>v.getView().lng), released)
    assert.equal(await p.evaluate(()=>count.panoClick),2)
    await p.mouse.wheel(0,-190)
    await until(()=>count.fovChanged>0 && v.controls.fov<70)
    if (engine === chromium) {
      const session = await p.context().newCDPSession(p)
      const touch = (type, xs) => session.send('Input.dispatchTouchEvent',{
        type,touchPoints:xs.map((x,i)=>({x,y:140,id:i+1}))
      })
      const fov = await p.evaluate(()=>{
        window.pinch = v.animateView({lng:60},{duration:3})
        return v.getView().fov
      })
      await touch('touchStart',[140,240])
      await touch('touchMove',[90,290])
      await touch('touchEnd',[])
      await until(()=>!v.controls.isInteracting)
      assert(await p.evaluate(()=>v.getView().fov)<fov)
      assert.equal(await p.evaluate(()=>count.panoClick),2)
      assert.equal(await p.evaluate(()=>pinch.state),'cancelled')
      await p.evaluate(()=>{ v.setAutoRotate({enabled:true,delay:0,accelerationDuration:0,resumeAfterInteraction:false}) })
      await until(()=>v.getAutoRotate().running)
      await touch('touchStart',[140,240])
      await touch('touchMove',[100,280])
      await until(()=>v.getAutoRotate().state==='paused')
      await touch('touchEnd',[])
      await p.evaluate(()=>{ v.setAutoRotate(false) })
      await session.detach()
    }
    const before=await p.evaluate(()=>{v.withTween(true);return v.controls.position()})
    await p.waitForTimeout(100)
    assert.deepEqual(await p.evaluate(()=>v.controls.position()),before)
    // Exercise the shipping defaults, including loss before the final mouseup.
    await p.evaluate(() => {
      window.releaseSpeeds = []
      v.canvas.addEventListener('dragRelease', e => releaseSpeeds.push(e.detail.speed))
      v.canvas.addEventListener('pointerdown', e => { window.mouseId = e.pointerId })
      v.setView({lat:0, lng:90, fov:70})
    })
    await p.mouse.move(170, 140)
    await p.mouse.down()
    await p.mouse.move(245, 140, {steps: 5})
    const end = await p.evaluate(() => {
      const lng = v.getView().lng
      v.canvas.dispatchEvent(new PointerEvent('lostpointercapture', {
        pointerId: mouseId, pointerType: 'mouse', buttons: 0
      }))
      v.canvas.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: mouseId, pointerType: 'mouse', buttons: 0, clientX: 245, clientY: 140
      }))
      return lng
    })
    await p.mouse.up()
    await p.waitForFunction(lng => v.getView().lng < lng, end, {timeout: 5000})
    assert(await p.evaluate(() => releaseSpeeds.length === 1 && releaseSpeeds[0] > 0))
    await p.mouse.down()
    const stopped = await p.evaluate(() => v.getView())
    await p.waitForTimeout(80)
    assert.deepEqual(await p.evaluate(() => v.getView()), stopped)
    await p.mouse.move(175, 140, {steps: 5})
    await p.waitForTimeout(340)
    await p.mouse.up()
    assert(await p.evaluate(() => releaseSpeeds.length === 2 && releaseSpeeds[1] === 0))
    assert(await p.evaluate(() => v.setMouseMode('classic') === v))
    await p.mouse.down()
    await p.mouse.move(225, 140, {steps: 4})
    await p.mouse.up()
    await until(() => !v.controls.isInteracting)
    assert.equal(await p.evaluate(() => releaseSpeeds.length), 2)
    assert(await p.evaluate(() => v.setMouseMode('inertia') === v))
    await p.evaluate(() => { v.setView({lat:0, lng:90, fov:70}) })
    await p.evaluate(()=>host.style.width='330px')
    await until(()=>v.canvas.clientWidth===330)
    await p.evaluate(()=>{v.sphere('/missing.jpg')})
    await until(()=>count.panoError===1)
    assert.equal(await p.evaluate(()=>v.pano.get().material.map.image.src===first),true)
    await p.evaluate(()=>{v.withTween(false).multires(fx.levels(16),fx.tiles)})
    await until(()=>v.pano.get().isGroup)
    await p.evaluate(()=>{window.deepZoom=v.animateView({lng:90,lat:0,fov:.002},{duration:.35})})
    await until(()=>deepZoom.state==='completed')
    await until(()=>v.pano.get().getObjectByName('15-f-16384-16384')?.loaded)
    const deep = await p.evaluate(()=>v.pano.get().children.flatMap(g=>g.children.map(m=>m.name)))
    assert(deep.includes('15-f-16383-16383'))
    assert(deep.every(key=>/^(0-|15-)/.test(key)) && deep.length <= 22)
    await p.evaluate(()=>{v.setView({fov:70})})
    for(let i=0;i<12;i++){
      await p.mouse.move(300,150)
      await p.mouse.down()
      await p.mouse.move(35,150)
      await p.mouse.up()
    }
    await p.waitForTimeout(250)
    const memory=await p.evaluate(()=>({
      textures:v.renderer.get().info.memory.textures,
      meshes:v.pano.get().children.reduce((n,g)=>n+g.children.length,0),
      objects:v.scene.get().children.length
    }))
    assert.equal(memory.objects,1)
    assert(memory.textures>0 && memory.textures<=memory.meshes)
    await zoomContinuity(p)
    await p.evaluate(()=>{v.sphere(fx.chart('superseded',1024,512)).sphere(first)})
    await until(()=>v.pano.get().isMesh && v.renderer.get().info.memory.textures===1)
    assert.equal(await p.evaluate(()=>v.pano.get().material.map.image.src===first),true)
    await p.evaluate(()=>{v.setView({lat:12,lng:357,fov:55})})
    const center=await p.evaluate(()=>v.screenToView(165,180))
    assert(Math.abs(center.lng-357)<1e-5 && Math.abs(center.lat-12)<1e-5)
    assert(await p.evaluate(()=>v.viewToScreen(v.getView()).visible))
    assert.equal(await p.evaluate(()=>count.panoLoad),4)
    await p.evaluate(()=>{v.sphere(first,{align:'center'})})
    await until(()=>count.panoLoad===5 && count.panoDetail>=4)
    assert.equal(await p.evaluate(()=>v.pano.get().rotation.y),Math.PI/2)
    await p.evaluate(()=>{v.retry()})
    await until(()=>count.panoLoad===6)
    await animations(p)
    console.log(engine.name(), 'curves, camera, overlay channels and interruption passed')
    await p.evaluate(()=>{v.setScenes([
      {id:'one',type:'sphere',source:first,hotspots:[{id:'a',label:'Go',lat:0,lng:90,target:'two'}]},
      {id:'two',type:'multires',levels:fx.levels(2),source:fx.tiles,view:{lng:180},hotspots:[{id:'b',label:'Back',lat:0,lng:180,target:'one'}]},
      {id:'broken',type:'sphere',source:'/missing.jpg'}
    ])})
    await until(()=>v.getSceneId()==='one')
    await p.evaluate(()=>{
      window.leaving = v.animateView({lng:120},{duration:5, delay:3})
      window.fade = v.animate(host.querySelector('.avansel-hotspot'), 'fade',
        {from:0, to:1, duration:4, update:()=>{}})
    })
    await p.getByRole('button',{name:'Go'}).click({timeout:4000})
    await until(()=>v.getSceneId()==='two')
    assert.deepEqual(await p.evaluate(()=>[leaving.state,fade.state]), ['cancelled','cancelled'])
    assert.equal(await p.evaluate(()=>v.getView().lng),180)
    const back = p.getByRole('button',{name:'Back'})
    if (hasTouch) await back.tap({timeout:4000})
    else await back.click({timeout:4000})
    await until(()=>v.getSceneId()==='one')
    await p.evaluate(()=>{v.goToScene('broken')})
    await until(()=>count.panoError===2)
    assert.equal(await p.evaluate(()=>v.getSceneId()),'one')
    assert.equal(await p.evaluate(()=>count.hotspotClick),2)
    assert.equal(await p.evaluate(()=>count.sceneChanged),3)
    await p.evaluate(()=>{v.updateHotspot('a',{label:'New label',lng:270})})
    assert(await p.locator('.avansel-hotspot').isHidden())
    await p.evaluate(()=>{v.removeHotspot('a').addHotspot({id:'text',label:'<b>Title</b>',lat:0,lng:90})})
    assert.equal(await p.locator('.avansel-hotspot').textContent(),'<b>Title</b>')
    await p.evaluate(()=>{
      v.removeHotspot('text').setView({lat:0,lng:0,fov:65})
      v.addPolygon({id:'door',label:'Door',target:'two',vertices:[
        {lat:10,lng:350},{lat:10,lng:10},{lat:-10,lng:10},{lat:-10,lng:350}
      ]})
      v.canvas.addEventListener('polygonClick',e=>e.preventDefault(),{once:true})
    })
    await p.mouse.click(165,180)
    await p.mouse.click(12,14)
    assert.equal(await p.evaluate(()=>count.polygonClick),1)
    assert.equal(await p.evaluate(()=>v.getSceneId()),'one')
    await p.evaluate(()=>{v.updatePolygon('door',{label:'Enter'}).setView({lng:180})})
    assert(await p.locator('.avansel-polygon').isHidden())
    await p.evaluate(()=>{v.setView({lng:0})})
    await p.getByRole('button',{name:'Enter'}).focus({timeout:3000})
    await p.keyboard.press('Enter')
    await until(()=>v.getSceneId()==='two')
    assert.equal(await p.locator('.avansel-polygon').count(),0)
    assert.equal(await p.evaluate(()=>count.polygonClick),2)
    await mouseHover(p)
    console.log(engine.name(), 'hover offset, projections, reduced motion, drag and scene changes passed')
    await autoRotate(p)
    console.log(engine.name(), 'automatic rotation, interruptions, scene change and reduced motion passed')
    assert.deepEqual(await p.evaluate(()=>{
      const active = v.animateView({lng:45},{duration:1})
      const pending = v.animate(host,'progress',{from:0,to:1,delay:1,duration:1,update:()=>{}})
      v.destroy()
      v.destroy()
      return [host.childElementCount,active.state,pending.state]
    }),[0,'cancelled','cancelled'])
    await navigation(p)
    // The same saved angle must work before any interaction on a wide screen.
    await p.evaluate(async () => {
      const {Avansel} = await import('/build/avansel.js')
      host.style.width = '1624px'
      window.v = new Avansel(host).withTween(false).start()
      v.setScenes([
        {id:'auto', type:'sphere', source:first, view:{fov:27}},
        {id:'tiled', type:'multires', levels:fx.levels(2), source:fx.tiles, view:{fov:19}, options:{minFov:12}},
        {id:'detail', type:'sphere', source:first, view:{fov:27}, options:{minFov:12}}
      ],'detail')
    })
    await until(()=>v.getSceneId()==='detail')
    assert.equal(await p.evaluate(()=>v.getView().fov),27)
    assert.equal(await p.evaluate(()=>v.setView({fov:1}).getView().fov),12)
    await p.evaluate(()=>{v.goToScene('tiled')})
    await until(()=>v.getSceneId()==='tiled')
    assert.equal(await p.evaluate(()=>v.getView().fov),19)
    assert.equal(await p.evaluate(()=>v.setView({fov:1}).getView().fov),12)
    await assert.rejects(p.evaluate(()=>{v.multires(fx.levels(2),fx.tiles,{minFov:131})}),/minFov/)
    await p.evaluate(()=>{v.goToScene('auto')})
    await until(()=>v.getSceneId()==='auto')
    assert.equal(await p.evaluate(()=>v.getView().fov),70)
    await p.evaluate(()=>{host.style.width='320px'; v.goToScene('detail')})
    await until(()=>v.getSceneId()==='detail')
    assert.equal(await p.evaluate(()=>v.getView().fov),27)
    await assert.rejects(p.evaluate(()=>{v.sphere(first,{minFov:-1})}),/minFov/)
    await p.evaluate(()=>new Promise(done=>{
      v.canvas.addEventListener('panoLoad',()=>done(),{once:true})
      v.sphere(first,{minFov:36})
    }))
    assert.equal(await p.evaluate(()=>v.getView().fov),36)
    await p.evaluate(()=>new Promise(done=>{
      v.canvas.addEventListener('panoLoad',()=>done(),{once:true})
      v.multires(fx.levels(2),fx.tiles,{minFov:39})
    }))
    assert.equal(await p.evaluate(()=>v.getView().fov),39)
    await p.evaluate(()=>v.destroy())
    await p.evaluate(async()=>{
      const {Avansel}=await import('/build/avansel.js')
      window.v=new Avansel(host).withTween(false).start()
      const coverage={projection:'cylinder',center:180,hfov:140,top:42,bottom:-25}
      const options={coverage,minFov:3}
      const src=document.createElement('canvas')
      src.width=256; src.height=128
      const ctx=src.getContext('2d')
      ctx.fillStyle='#40de43'; ctx.fillRect(0,0,256,128)
      const image=src.toDataURL()
      v.setScenes([
        {id:'strip',type:'sphere',source:image,options,view:{lng:210,lat:0,fov:30}},
        {id:'grid',type:'multires',source:()=>()=>image,options,
          levels:[{size:256,height:128,tileSize:256},{size:1040,height:520,tileSize:256}]},
        {id:'whole',type:'sphere',source:first,options:{minFov:5}}
      ])
      coverage.hfov=10
    })
    for (const scene of ['strip','grid']) {
      if(scene==='grid') await p.evaluate(()=>v.goToScene('grid'))
      await until(()=>['grid','strip'].includes(v.getSceneId()))
      await p.waitForFunction(id=>v.getSceneId()===id,scene)
      if(scene==='grid') await until(()=>v.pano.get().children.length>1)
      for(const w of [340,880]){
        await p.evaluate(width=>{host.style.width=width+'px';v.resizer.setSize()},w)
        for(const [lng,lat] of [[300,89],[58,-87],[176,0]]){
          const edge = await p.evaluate(([lng,lat])=>{
            v.setView({lng,lat,fov:115})
            v.render()
            const gl=v.renderer.get().getContext()
            const color=new Uint8Array(4)
            let green=255
            for(const x of [.01,.5,.99]) for(const y of [.01,.5,.99]){
              gl.readPixels(Math.floor(x*gl.drawingBufferWidth),Math.floor(y*gl.drawingBufferHeight),1,1,gl.RGBA,gl.UNSIGNED_BYTE,color)
              green=Math.min(green,color[1])
            }
            return {green,...v.getView()}
          },[lng,lat])
          assert.ok(edge.green>130 && edge.fov <= 67 && edge.fov > 12, JSON.stringify(edge))
        }
      }
    }
    await p.evaluate(()=>v.goToScene('whole'))
    await until(()=>v.getSceneId()==='whole')
    assert.equal(await p.evaluate(()=>v.setView({fov:100}).getView().fov),100)
    await p.evaluate(()=>v.destroy())
    console.log(engine.name(),'heading, walkthrough, transitions, sensor replay and cleanup passed')
    await p.close()
    const touch = await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
    touch.on('pageerror', e=>errors.push(e.message))
    await touch.route('**/*', serve)
    await touch.goto('https://viewer.test/test')
    await touch.evaluate(async()=>{
      const {Avansel} = await import('/build/avansel.js')
      const host = document.querySelector('#p')
      host.style.cssText = 'width:100vw;height:100vh'
      window.v = new Avansel(host).start()
      window.taps = 0
      v.canvas.addEventListener('panoClick',()=>taps++)
    })
    for (const [width,height] of [[390,844],[844,390]]) {
      await touch.setViewportSize({width,height})
      await touch.waitForFunction(w=>v.canvas.clientWidth===w,width)
      await touch.evaluate(() => {
        v.setAutoRotate({enabled:true,delay:0,accelerationDuration:0,resumeAfterInteraction:false,allowReducedMotion:true})
          .sphere('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="green"/></svg>'))
      })
      await touch.waitForFunction(()=>v.getAutoRotate().running)
      await touch.touchscreen.tap(120,110)
      await touch.waitForFunction(()=>v.getAutoRotate().state==='paused')
      await touch.evaluate(()=>{window.motion=v.animateView({lng:150},{duration:5})})
      await touch.touchscreen.tap(120,110)
      await touch.waitForFunction(()=>motion.state==='cancelled')
    }
    assert.equal(await touch.evaluate(()=>{v.destroy();return taps}),4)
    assert.deepEqual(errors,[])
    await testMedia(browser)
    await testTimeline(browser)
    await testGuide(browser)
    await testText(browser)
    await testRoute(browser)
    await testToolbar(browser)
    console.log(engine.name(),'passed',memory)
  } finally {await browser.close()}
}
