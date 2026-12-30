import { strict as assert } from 'node:assert'
import express from 'express'
import { once } from 'node:events'

// Real HTTP byte ranges are needed for seeking, especially in WebKit.
export async function testMedia(browser) {
  const app = express()
  app.use('/examples',express.static('examples'))
  app.use('/build',express.static('build'))
  app.get('/',(_,res)=>res.send('<style>body{margin:0}</style><div style="width:480px;height:360px"></div>'))
  const server = app.listen(0,'127.0.0.1')
  await once(server,'listening')
  const errors = []
  const touch = browser.browserType().name() !== 'firefox'
  const page = await browser.newPage({hasTouch:touch})
  // A pending HTMLMediaElement.play() never hits the waitForFunction timeout.
  // Surface the last events even when the browser does not settle its promise.
  const diagnostics = () => page.evaluate(()=>({
    events:window.events?.slice(-10).map(e=>[e.name,e.event,e.sceneId,e.time,e.error?.message]),
    clock:window.v?.media && [v.media.currentTime,v.media.duration,v.media.paused,v.media.ended],
    context:window.sound?.context?.state
  }))
  const watchdog = setTimeout(async()=>{
    console.error('Media test stalled',await diagnostics().catch(()=>errors))
    await page.close()
  },45000)
  const activate = locator => touch ? locator.tap() : locator.click()
  page.on('pageerror',e=>errors.push(e.message))
  const until = fn => page.waitForFunction(fn, null, {timeout:6000})
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.evaluate(async () => {
      const {Avansel} = await import('/build/avansel.js')
      const {chart,tiles,levels} = await import('/examples/fixture.js')
      window.host = document.querySelector('div')
      window.v = new Avansel(host).withTween(false).start()
      window.events = []
      for (const name of ['mediaReady','mediaBlocked','mediaEnded','mediaError','mediaChange','panoError','sceneChanged']) {
        v.canvas.addEventListener(name,e=>events.push({name,...e.detail,time:e.detail.playback?.currentTime}))
      }
      window.clip = '/examples/chart.webm'
      window.photo = chart('Photo',512,256)
      window.frameEvents = []
      v.canvas.addEventListener('framingChanged',e=>frameEvents.push(e.detail))
      window.requested = []
      const large = {id:'large',type:'image',options:{maxZoom:12},
        levels:[512,1024,2048,4096].map(size=>({size,height:size/2,tileSize:512})),
        source:()=> (face,z,x,y)=>{
          requested.push([face,z,x,y])
          return chart('Tile '+x+','+y,512,z?512:256,15+z*50)
        }}
      window.pixel = (x,y) => {
        v.render()
        const gl = v.renderer.get().getContext()
        const color = new Uint8Array(4)
        gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,color)
        return Array.from(color.slice(0,3))
      }
      const options = {minFov:20,align:'center',yawOffset:20}
      window.scenes = [
        {id:'flat',type:'video',source:clip},
        {id:'photo',type:'image',source:photo},
        {id:'defer',type:'video',source:clip,options:{poster:photo,defer:true}},
        {id:'pano',type:'video360',source:clip,options,hotspots:[{id:'next',label:'Next',lat:0,lng:90,target:'still'}]},
        {id:'still',type:'sphere',source:photo,options},
        {id:'tiles',type:'multires',source:tiles,levels:levels(1)},
        large,
        {id:'bad',type:'video360',source:'/missing.webm'}
      ]
      v.setScenes(scenes)
    })
    await until(()=>v.getSceneId()==='flat')
    assert.equal(await page.evaluate(()=>v.media.paused && v.media.duration>1),true)
    assert.deepEqual(await page.evaluate(()=>pixel(160,20)),[0,0,0])
    assert.ok(await page.evaluate(()=>pixel(160,190).some(c=>c>20)))
    await testFlatControls(page,until,browser.browserType().name()==='chromium')
    await page.evaluate(async()=>{
      const original=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('test','NotAllowedError'))
      try { await v.media.play() } catch {} finally { HTMLMediaElement.prototype.play=original }
    })
    assert.equal(await page.evaluate(()=>events.filter(e=>e.name==='mediaBlocked').length),1)
    await page.evaluate(async()=>{
      v.media.setMuted(true)
      v.media.setVolume(.25)
      await v.media.play()
      v.animateFraming({zoom:1.4,x:.8},{duration:.06})
      window.old = v.media
    })
    await until(()=>v.getFraming().zoom===1.4 && !v.media.paused && v.media.currentTime>0)
    await page.evaluate(()=>{v.goToScene('photo')})
    await until(()=>v.getSceneId()==='photo')
    assert.equal(await page.evaluate(()=>v.getFraming().zoom),1)
    await testInertia(page,until)
    assert.ok(await page.evaluate(()=>old.paused && !old.element.hasAttribute('src') && !v.media))
    assert.ok(await page.evaluate(()=>v.setFraming({fit:'cover'}) && pixel(160,20).some(c=>c>20)))
    await page.evaluate(()=>{host.style.width='240px'})
    await until(()=>v.canvas.clientWidth===240)
    assert.ok(await page.evaluate(()=>pixel(160,20).some(c=>c>20)))
    await page.evaluate(()=>{host.style.width='480px';v.goToScene('large')})
    await until(()=>v.getSceneId()==='large' && v.canvas.clientWidth===480)
    await page.evaluate(()=>{v.setFraming({zoom:10,x:0,y:0})})
    await until(()=>requested.some(([,z])=>z===3) && v.renderer.get().info.memory.textures>=2)
    assert.ok(await page.evaluate(()=>requested.every(([side,z,x])=>side==='f' && (z!==3 || x===0))))
    await page.evaluate(()=>{v.setFraming({x:1,y:1,zoom:40})})
    await until(()=>requested.some(([,z,x,y])=>z===3 && x===7 && y===3))
    assert.equal(await page.evaluate(()=>v.getFraming().zoom),12)
    await testInertia(page,until)
    await page.evaluate(()=>{
      window.trip = v.animateFraming({x:0,y:0},{duration:8})
      v.goToScene('tiles')
    })
    await until(()=>v.getSceneId()==='tiles')
    assert.ok(await page.evaluate(()=>trip.state==='cancelled' && v.getFraming()===null))
    await page.evaluate(()=>{v.goToScene('defer')})
    await until(()=>v.getSceneId()==='defer')
    assert.ok(await page.evaluate(()=>!v.media.element.hasAttribute('src')))
    await page.evaluate(()=>v.media.seek(.45))
    await until(()=>v.media.element.readyState>=2 && !v.media.element.seeking && v.media.currentTime>.35)
    await page.evaluate(()=>{v.goToScene('bad')})
    await until(()=>events.some(e=>e.name==='panoError' && e.fatal))
    assert.equal(await page.evaluate(()=>v.getSceneId()),'defer')
    await page.evaluate(()=>{v.goToScene('bad').goToScene('photo').goToScene('pano')})
    await until(()=>v.getSceneId()==='pano')
    await testInertia(page,until,true)
    assert.equal(await page.evaluate(()=>events.filter(e=>e.name==='panoError').length),1)
    assert.ok(await page.evaluate(()=>pixel(222,180).some(c=>c>20)))
    await page.evaluate(async()=>{
      window.orientation=v.pano.get().rotation.y
      v.media.setMuted(true)
      await v.media.play()
    })
    await until(()=>v.media.currentTime>.05 && !v.media.paused)
    await page.evaluate(()=>v.media.setLoop(true))
    assert.ok(await page.evaluate(()=>v.media.loop && v.media.element.loop))
    await page.mouse.move(60,140)
    await page.mouse.down()
    await page.mouse.move(170,140,{steps:4})
    await page.mouse.up()
    assert.notEqual(await page.evaluate(()=>v.getView().lng),90)
    await page.evaluate(()=>{
      v.media.pause()
      v.canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-240}))
    })
    assert.ok(await page.evaluate(()=>v.getView().fov<70))
    await page.evaluate(async()=>{
      v.media.setLoop(false)
      v.media.seek(v.media.duration-.22)
      await v.media.play()
    })
    await until(()=>v.media.ended && events.some(e=>e.name==='mediaEnded'))
    await page.evaluate(async()=>{await v.media.replay()})
    await until(()=>!v.media.paused && v.media.currentTime>.05)
    await page.evaluate(()=>v.media.pause())
    await page.evaluate(()=>{v.setView({lng:90,lat:0})})
    await activate(page.getByRole('button',{name:'Next'}))
    await until(()=>v.getSceneId()==='still')
    assert.ok(await page.evaluate(()=>orientation===v.pano.get().rotation.y))
    for (let i=0;i<3;i++) {
      await page.evaluate(()=>{v.goToScene('pano')})
      await until(()=>v.getSceneId()==='pano')
      await page.evaluate(()=>{v.goToScene('still')})
      await until(()=>v.getSceneId()==='still')
    }
    assert.equal(await page.evaluate(()=>v.renderer.get().info.memory.textures),1)
    await testInserts(page,until,activate)
    await testAudio(page,until)
    assert.ok(await page.evaluate(()=>{
      const active=v.media
      v.goToScene('pano')
      v.destroy()
      return active.paused && !active.element.hasAttribute('src') && !sound.inputs.size &&
        !sound.unlocked && !host.querySelector('canvas')
    }))
    assert.deepEqual(errors,[])
    console.log('Media playback, resize, navigation, projection and teardown passed')
  } catch (error) {
    if (!page.isClosed()) console.error(errors,await diagnostics())
    throw error
  } finally {
    clearTimeout(watchdog)
    await page.close()
    const closed = once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
}

async function testFlatControls(page,until,pinch) {
  await page.evaluate(()=>{
    window.wheelAt = (x,y,deltaY)=>v.canvas.dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaY,cancelable:true}))
    wheelAt(360,180,-1000*Math.log(2))
  })
  const zoomed = await page.evaluate(()=>v.getFraming())
  assert.ok(Math.abs(zoomed.zoom-2)<.001 && Math.abs(zoomed.x-.75)<.001)
  await page.mouse.move(375,180)
  await page.mouse.down()
  await page.mouse.move(25,10,{steps:3})
  await page.mouse.up()
  assert.ok(await page.evaluate(()=>v.getFraming().x===1 && v.getFraming().y===1))
  await page.evaluate(()=>{wheelAt(25,25,-5000)})
  assert.ok(await page.evaluate(()=>v.getFraming().zoom===v.getFraming().maxZoom && v.media.paused))
  await page.evaluate(()=>{wheelAt(380,180,5000)})
  assert.ok(await page.evaluate(()=>v.getFraming().zoom===1 && v.getFraming().x===.5 && frameEvents.length>2))
  if (pinch) {
    const session=await page.context().newCDPSession(page)
    const touch=(type,xs)=>session.send('Input.dispatchTouchEvent',{type,
      touchPoints:xs.map((x,id)=>({x,y:180,id}))})
    await touch('touchStart',[190,290])
    await touch('touchMove',[150,330])
    await touch('touchEnd',[])
    await until(()=>v.getFraming().zoom>1.6)
    await session.detach()
  }
  await page.evaluate(()=>{
    v.resetFraming().setFraming({zoom:2,x:0})
    window.slide=v.animateFraming({x:1},{duration:.12})
  })
  await until(()=>slide.state==='completed' && v.getFraming().x===1)
  await page.evaluate(()=>{
    window.interrupted=v.animateFraming({zoom:1,x:0},{duration:5})
    wheelAt(240,180,150)
  })
  assert.ok(await page.evaluate(()=>interrupted.state==='cancelled' && v.media.paused))
  await page.evaluate(()=>{v.withTween(true).resetFraming();wheelAt(240,180,-550)})
  await until(()=>v.getFraming().zoom>1.6)
  await page.evaluate(()=>{v.resetFraming().withTween(false)})
  await testInertia(page,until)
}

async function testInertia(page,until,spherical=false) {
  await page.evaluate(spherical=>{
    v.withTween(true).setMouseMode('inertia')
    if (!spherical) v.setFraming({zoom:2,x:.5,y:.5})
    window.release = null
    v.canvas.addEventListener('dragRelease',e=>{
      window.release={speed:e.detail.speed,position:v.getFraming()?.x ?? v.getView().lng}
    },{once:true})
  },spherical)
  await page.mouse.move(350,108)
  await page.mouse.down()
  await page.mouse.move(310,108,{steps:3})
  await page.mouse.up()
  await until(()=>release?.speed>0 && (v.getFraming()?.x ?? v.getView().lng)>release.position)
  await page.evaluate(spherical=>{
    if (spherical) v.setView({lng:90,lat:0,fov:70})
    else v.resetFraming()
    v.withTween(false)
  },spherical)
  assert.ok(await page.evaluate(()=>!v.controls.motion.moving && (!v.media || v.media.paused)))
}

async function testAudio(page,until) {
  await page.evaluate(async()=>{
    const sound = window.sound = v.audio
    window.tone = '/examples/tone.wav'
    window.bed = sound.addTrack({id:'bed',kind:'ambience',scope:'tour',source:tone,loop:true,volume:.2})
    try { await bed.play() } catch {}
    const button = document.createElement('button')
    button.textContent = 'Enable sound'
    button.onclick = () => sound.unlock()
    document.body.append(button)
  })
  assert.ok(await page.evaluate(()=>events.some(e=>e.name==='mediaBlocked' && e.id==='bed')))
  await page.getByRole('button',{name:'Enable sound'}).click()
  await until(()=>sound.unlocked)
  await page.evaluate(async()=>{
    sound.setVolume(.1)
    sound.setDucking(.3,.04)
    sound.setLanguage('ru')
    window.voice = sound.addTrack({id:'ru',kind:'narration',language:'ru',source:tone,offset:.3,loop:true})
    window.alt = sound.addTrack({id:'en',kind:'narration',language:'en',source:tone,loop:true})
    window.fx = sound.addTrack({id:'fx',kind:'effect',direction:{lat:0,lng:180},source:tone})
    window.other = sound.addTrack({id:'extra',kind:'narration',source:tone,loop:true})
    window.analyser = sound.context.createAnalyser()
    sound.master.connect(analyser)
    window.audible = () => {
      const values = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(values)
      return values.some(x=>Math.abs(x)>.00001)
    }
    await bed.play()
    await voice.play()
    try { await alt.play() } catch {}
  })
  await until(()=>sound.ducked && sound.background.gain.value<.31 && voice.currentTime>=.3)
  await until(()=>audible())
  assert.ok(await page.evaluate(()=>alt.paused && events.some(e=>e.name==='mediaBlocked' && e.id==='en')))
  await until(()=>sound.inputs.get(fx).pan.pan.value>.9)
  await page.evaluate(async()=>{
    v.setView({lng:270})
    await other.play()
    voice.pause()
    bed.fadeTo(.6,.08)
  })
  await until(()=>sound.inputs.get(fx).pan.pan.value<-.9 && sound.inputs.get(bed).gain.gain.value>.58)
  assert.ok(await page.evaluate(()=>sound.ducked && voice.paused))
  await page.evaluate(()=>{sound.removeTrack('extra');sound.setMuted(true)})
  await until(()=>!sound.ducked && sound.background.gain.value>.99 && !audible())
  await page.evaluate(async()=>{
    await voice.play()
    sound.setLanguage('en')
    await alt.play()
    alt.seek(.55)
    sound.setMuted(false)
  })
  await until(()=>voice.paused && sound.ducked && alt.currentTime>.5)
  await page.evaluate(()=>{alt.setLoop(false);alt.seek(alt.duration-.2)})
  await until(()=>alt.ended && !sound.ducked)
  await page.evaluate(async()=>{alt.setLoop(true);await alt.replay()})
  await until(()=>sound.ducked)
  await page.evaluate(async()=>{
    try {await sound.addTrack({id:'missing',kind:'effect',source:'/missing.ogg'}).play()} catch {}
    v.goToScene('bad')
  })
  await until(()=>events.some(e=>e.name==='mediaError' && e.id==='missing') &&
    events.filter(e=>e.name==='panoError').length===2)
  assert.ok(await page.evaluate(()=>sound.ducked && !alt.paused))
  await page.evaluate(()=>{sound.setMuted(true);v.goToScene('flat')})
  await until(()=>v.getSceneId()==='flat')
  assert.ok(await page.evaluate(()=>sound.getTrack('bed')===bed && !bed.paused && alt.paused &&
    !sound.getTrack('ru') && !sound.ducked && v.media.element.muted && sound.inputs.size===2))
  await page.evaluate(async()=>{
    v.openMedia(insert)
    await v.insertMedia.play()
  })
  assert.ok(await page.evaluate(()=>v.insertMedia.element.muted && sound.inputs.size===3))
  await page.evaluate(async()=>{
    v.closeMedia()
    sound.removeTrack('bed')
    sound.setMuted(false)
    await v.media.play()
  })
  await until(()=>v.media.currentTime>.04)
  assert.ok(await page.evaluate(()=>sound.inputs.size===1 && !v.media.element.muted &&
    !sound.inputs.get(v.media) && Math.abs(v.media.element.volume-.1)<.001))
}

async function testInserts(page,until,activate) {
  await page.evaluate(()=>{v.goToScene('pano')})
  await until(()=>v.getSceneId()==='pano')
  await page.evaluate(async()=>{
    window.insert = {type:'video',source:clip,placement:'overlay',label:'Interview',options:{muted:true}}
    v.addHotspot({id:'watch',label:'Watch',lng:70,lat:0,insert})
    v.media.setMuted(true)
    v.media.setLoop(true)
    await v.media.play()
    window.pose = v.getView()
  })
  const watch = page.getByRole('button',{name:'Watch'})
  await watch.focus()
  await page.keyboard.press('Enter')
  await until(()=>v.media.paused && v.insertMedia?.duration>0)
  await activate(page.getByRole('button',{name:'Play'}))
  await until(()=>v.insertMedia?.currentTime>.01)
  await page.keyboard.press('Escape')
  await until(()=>!v.insertMedia && !v.media.paused)
  assert.ok(await page.evaluate(()=>document.activeElement.dataset.id==='watch' &&
    JSON.stringify(v.getView())===JSON.stringify(pose)))
  await activate(watch)
  await page.getByRole('button',{name:'Close'}).click()
  await until(()=>!document.querySelector('dialog'))
  await page.evaluate(()=>{
    v.media.pause()
    window.world = {type:'image',source:'data:image/svg+xml,'+encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#fe00fe"/></svg>'),
      label:'Screen',placement:'world',lng:90,lat:0,width:30}
    v.openMedia(world)
    window.onScreen = () => pixel(240,180).every((c,i)=>Math.abs(c-[254,0,254][i])<=1)
  })
  await until(()=>onScreen())
  assert.ok(await page.evaluate(()=>{v.setView({lng:270});return !onScreen()}))
  assert.ok(await page.evaluate(()=>{v.setView({lng:90});return onScreen()}))
  await page.keyboard.press('Escape')
  await until(()=>!document.querySelector('.avansel-insert'))
  await page.evaluate(async()=>{
    v.openMedia({...world,type:'video',source:clip,options:{muted:true}})
    await v.insertMedia.play()
    window.screenMedia=v.insertMedia
    v.openMedia({...insert,source:'/missing.webm'})
  })
  await until(()=>events.some(e=>e.name==='mediaError' && e.role==='insert'))
  assert.ok(await page.evaluate(()=>screenMedia.paused && !v.insertMedia))
  await page.evaluate(()=>{v.openMedia(insert).goToScene('still')})
  await until(()=>v.getSceneId()==='still')
  assert.ok(await page.evaluate(()=>!v.insertMedia && !host.querySelector('dialog') && !v.controls.locked))
}
