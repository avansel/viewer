import { strict as assert } from 'node:assert'

export async function navigation(p) {
  await p.emulateMedia({reducedMotion:'no-preference'})
  const until = fn => p.waitForFunction(fn,null,{timeout:10000})
  await p.evaluate(async()=>{
    const {Avansel} = await import('/build/avansel.js')
    window.v = new Avansel(host).start()
    window.visits = []
    window.frames = []
    window.gyroEvents = []
    v.canvas.addEventListener('gyroscopeChange', e=>gyroEvents.push(e.detail.state))
    v.canvas.addEventListener('sceneChanged',e=>visits.push({...e.detail,...v.getView()}))
    for (const name of ['transitionStart','transitionEnd','transitionCancel']) {
      v.canvas.addEventListener(name, e=>{
        const frame = host.querySelector('.avansel-transition canvas')
        const pixel = frame && frame.getContext('2d').getImageData(12,12,1,1).data
        frames.push({name,...e.detail,bright:pixel && Math.max(...pixel.slice(0,3)),size:frame && frame.width*frame.height})
      })
    }
    v.setScenes([
      {id:'a',type:'sphere',source:first,options:{align:'center',yawOffset:90},northLng:0,
        view:{lat:6,lng:96,fov:80},
        hotspots:[{id:'out',lat:0,lng:90,label:'Forward',target:'b',reverseHotspotId:'back'}]},
      {id:'b',type:'multires',levels:fx.levels(2),source:fx.tiles,northLng:180,
        hotspots:[{id:'back',lat:-20,lng:85,label:'Back',target:'a'}]},
      {id:'missing',type:'sphere',source:'/missing'}
    ],{navigation:'walkthrough',transition:'crossfade'})
  })
  await until(()=>visits.length===1)
  assert.equal(await p.evaluate(()=>frames.length),0)
  await p.getByRole('button',{name:'Forward'}).click()
  await until(()=>frames.length===2)
  assert.deepEqual(await p.evaluate(()=>[visits[1].mode,visits[1].lng,visits[1].lat,visits[1].fov]),['walkthrough',265,6,80])
  assert(await p.locator('[data-id=back]').isHidden())
  assert(await p.evaluate(()=>frames[0].bright>0 && frames[0].size<=1024*1024 && frames[1].name==='transitionEnd'))
  await p.evaluate(()=>{
    v.setView({lng:85,lat:0}).updateHotspot('back',{transition:'walk-in'})
    window.walkFrames = []
    const sample = () => {
      const frame = host.querySelector('.avansel-transition canvas')
      if (!frame) return
      const camera = v.camera.get()
      const marker = v.viewToScreen({lat:0,lng:280})
      walkFrames.push({zoom:camera.zoom,x:marker.x,opacity:Number(frame.style.opacity || 1),
        outgoing:frame.style.transform,view:v.getView()})
    }
    v.canvas.addEventListener('viewChanged',sample)
    v.canvas.addEventListener('transitionEnd',()=>v.canvas.removeEventListener('viewChanged',sample),{once:true})
  })
  await p.getByRole('button',{name:'Back'}).click()
  await until(()=>frames.length===4)
  assert.deepEqual(await p.evaluate(()=>[visits[2].lng,frames[2].type,frames[3].name]),[270,'walk-in','transitionEnd'])
  const walk = await p.evaluate(()=>walkFrames)
  assert.equal(walk[0].zoom,1/1.15)
  const overlap = walk.filter(f=>f.opacity>0 && f.opacity<1)
  assert(overlap.length>1)
  for (const f of overlap) {
    const scale = Number(f.outgoing.slice(6,-1))
    assert(Math.abs(scale-f.zoom/walk[0].zoom)<.00001)
  }
  assert(walk.some(f=>f.opacity===0 && f.zoom<1))
  assert(walk.every(f=>f.view.lng===270 && f.view.lat===0 && f.view.fov===80))
  assert.equal(walk.at(-1).zoom,1)
  assert(walk.at(-1).x > walk[0].x)
  await p.evaluate(()=>{
    v.setView({lng:359,lat:18})
    v.goToScene('b',{navigation:'keep-direction',transition:{type:'fly-in',duration:3}})
    v.setView({lng:55})
  })
  await until(()=>frames.length===5)
  assert.equal(await p.evaluate(()=>visits[3].lng),179)
  assert(await p.evaluate(()=>frames[4].bright>0 && ['fly-in','crossfade'].includes(frames[4].type)))
  await p.evaluate(()=>{host.style.width='410px'})
  await until(()=>v.canvas.clientWidth===410)
  await p.mouse.click(45,122)
  assert.equal(await p.evaluate(()=>frames[5].name),'transitionCancel')
  assert.equal(await p.locator('.avansel-transition').count(),0)
  await p.evaluate(()=>{
    host.style.width='480px'
    window.bad=false
    v.canvas.addEventListener('panoError',e=>{if(e.detail.fatal)bad=true})
    v.goToScene('missing')
  })
  await until(()=>bad)
  assert.equal(await p.evaluate(()=>v.getSceneId()),'b')
  await p.evaluate(()=>{
    v.goToScene('a').goToScene('b',{transition:{type:'fly-in',duration:0},arrival:{lng:15,lat:112,fov:170}})
  })
  await until(()=>visits.length===5)
  assert.deepEqual(await p.evaluate(()=>[v.getView(),frames.length]),[{lng:15,lat:90,fov:130},6])
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>v.goToScene('a',{arrival:{lat:0,lng:90,fov:80}}))
  await until(()=>visits.length===6)
  assert.equal(await p.evaluate(()=>frames.length),6)
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.evaluate(()=>{
    v.addPolygon({id:'path',label:'Path',target:'b',arrival:{lng:102},transition:'none',
      vertices:[{lng:80,lat:10},{lng:100,lat:10},{lng:90,lat:-10}]})
  })
  await p.getByRole('button',{name:'Path'}).focus()
  await p.keyboard.press('Enter')
  await until(()=>visits.length===7)
  assert.deepEqual(await p.evaluate(()=>[visits[6].mode,v.getView().lng]),['custom-arrival',102])
  await p.evaluate(()=>{
    Object.defineProperty(window,'DeviceOrientationEvent',{configurable:true,value:class TestSensor {
      static requestPermission() { return Promise.resolve('granted') }
    }})
    window.sendReading = (alpha,beta=90)=>dispatchEvent(Object.assign(new Event('deviceorientation'),{alpha,beta,gamma:0}))
    v.setAutoRotate({enabled:true,delay:0,accelerationDuration:0})
    window.enabled=v.enableGyroscope()
  })
  await until(()=>v.getGyroscopeState()==='starting')
  const first = await p.evaluate(async()=>{
    const start = v.getView()
    sendReading(12)
    sendReading(10,92)
    sendReading(2,95)
    await new Promise(r=>requestAnimationFrame(r))
    return {start,view:v.getView()}
  })
  assert.equal(await p.evaluate(()=>enabled),'active')
  assert(Math.abs(first.view.lng-first.start.lng-10)<.01)
  assert(Math.abs(first.view.lat-first.start.lat-5)<.01)
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)))
  assert.deepEqual(await p.evaluate(()=>v.getView()),first.view)
  assert.equal(await p.evaluate(()=>v.getAutoRotate().state),'paused')
  const fov = await p.evaluate(()=>v.getView().fov)
  await p.mouse.wheel(0,-130)
  await p.waitForFunction(before=>v.getView().fov<before,fov)
  await p.evaluate(()=>{v.goToScene('a',{arrival:{lng:210},transition:'none'})})
  await until(()=>visits.length===8)
  await p.evaluate(()=>{sendReading(201)})
  await p.waitForTimeout(150)
  assert.equal(await p.evaluate(()=>v.getView().lng),210)
  await p.evaluate(()=>{v.stop();sendReading(28)})
  assert.equal(await p.evaluate(()=>v.getGyroscopeState()),'paused')
  await p.evaluate(()=>{v.start();sendReading(1);v.disableGyroscope().stopAutoRotate()})
  assert.equal(await p.evaluate(()=>v.getGyroscopeState()),'disabled')
  await p.evaluate(()=>{v.goToScene('b',{transition:{type:'fly-in',duration:.35}})})
  await until(()=>frames.length===8)
  assert.equal(await p.evaluate(()=>frames[7].name),'transitionEnd')
  await p.evaluate(()=>{v.goToScene('a',{transition:{type:'walk-in',duration:5}})})
  await until(()=>frames.length===9)
  await p.evaluate(()=>v.goToScene('b',{transition:{type:'crossfade',duration:5}}))
  await until(()=>frames.length===11)
  assert.equal(await p.evaluate(()=>frames[9].name),'transitionCancel')
  await p.evaluate(()=>v.stop())
  assert.equal(await p.locator('.avansel-transition').count(),0)
  await p.evaluate(()=>v.start().goToScene('a',{transition:{type:'crossfade',duration:5}}))
  await until(()=>frames.length===13)
  await p.evaluate(()=>v.destroy())
  assert.equal(await p.locator('.avansel-transition').count(),0)
  assert.equal(await p.evaluate(()=>frames[13].name),'transitionCancel')

  // Reverse the source types and interrupt a wider projection on a tiled panorama.
  await p.evaluate(async()=>{
    const {Avansel} = await import('/build/avansel.js')
    window.v = new Avansel(host).start()
    v.setScenes([{id:'start',type:'sphere',source:first},
      {id:'tiles',type:'multires',levels:fx.levels(2),source:fx.tiles}],
      {transition:{type:'walk-in',incomingZoom:.75,duration:4}})
  })
  await until(()=>v.getSceneId()==='start')
  await p.evaluate(()=>v.goToScene('tiles',{arrival:{lng:8,lat:12,fov:55}}))
  await until(()=>v.getSceneId()==='tiles' && v.camera.get().zoom<1)
  await p.evaluate(()=>v.setView({lng:15}))
  assert.deepEqual(await p.evaluate(()=>[v.getView(),v.camera.get().zoom]),[{lng:15,lat:12,fov:55},1])
  assert.equal(await p.locator('.avansel-transition').count(),0)
  await p.evaluate(()=>v.destroy())
}
