import { strict as assert } from 'node:assert'
import express from 'express'
import { once } from 'node:events'

// Use the built package and real byte-range responses for video and voice.
export async function withViewer(browser,run) {
  const app=express()
  for (const path of ['build','examples']) app.use('/'+path,express.static(path))
  app.get('/',(_,res)=>res.send('<style>body{margin:0}#stage{position:relative;width:100vw;height:100vh}</style><div id=stage></div>'))
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  const errors=[]
  const page=await browser.newPage({viewport:{width:800,height:600},hasTouch:browser.browserType().name()!=='firefox'})
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.evaluate(async()=>{
      window.lib=await import('/build/avansel.js')
      const {chart}=await import('/examples/fixture.js')
      window.p=chart('Lookout',1024,512)
      window.v=new lib.Avansel(document.getElementById('stage')).start()
      window.clip='/examples/chart.webm'
      window.waitScene=id=>new Promise(resolve=>{
        v.canvas.addEventListener('sceneChanged',()=>resolve(),{once:true})
        v.goToScene(id)
      })
    })
    await run(page,fn=>page.waitForFunction(fn),async fn=>assert.ok(await page.evaluate(fn),String(fn)))
    await page.evaluate(()=>v.destroy())
    assert.deepEqual(errors,[])
  } finally {
    await page.close()
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
}

export async function testGuide(browser) {
  await withViewer(browser,async(page,until,check)=>{
    await page.evaluate(()=>{
      window.breaks=[]
      v.canvas.addEventListener('guideInterrupted',e=>breaks.push(e.detail.reason))
      const camera={keyframes:[{time:0,lng:350,lat:0,fov:70},{time:4,lng:10,lat:20,fov:50,easing:'linear'}]}
      const tracks=[{id:'voice',source:'/examples/tone.wav',kind:'narration',loop:true,volume:.05}]
      const timeline={duration:5,camera,tracks}
      v.setMouseHover(true).setAutoRotate({enabled:true,delay:0}).setScenes([
        {id:'still',type:'sphere',source:p,timeline,options:{minFov:20}},
        {id:'film',type:'video360',source:clip,timeline,options:{muted:true,minFov:20}},
        {id:'locked',type:'sphere',source:p,timeline:{...timeline,camera:{...camera,mode:'scripted'}}},
        {id:'flat',type:'image',source:p,timeline:{duration:3,camera:{keyframes:[
          {time:0,x:.1,y:.5,zoom:1},{time:2,x:.9,y:.5,zoom:2,easing:'linear'}]}}},
        {id:'plain',type:'sphere',source:p}
      ],{transition:{type:'crossfade',duration:.15}})
    })
    await until(()=>v.timeline?.camera)
    for (const id of ['still','film']) {
      if(id==='film') await page.evaluate(()=>waitScene('film'))
      await page.evaluate(()=>{v.timeline.seek(2)})
      await check(()=>Math.abs(v.getView().lat-10)<.01 && v.getView().lng===0 && !v.getAutoRotate().running)
      await page.evaluate(()=>v.timeline.replay())
      await until(()=>v.timeline.currentTime>.1)
      await page.mouse.move(270,250)
      await page.mouse.down()
      await page.mouse.move(400,260,{steps:3})
      await page.mouse.up()
      await check(()=>v.timeline.camera.mode==='free' && breaks.at(-1)==='pointer')
      await until(()=>v.timeline.state==='playing' && !v.audio.getTrack('voice').paused)
      await page.evaluate(()=>v.timeline.camera.returnToGuide(2))
      await until(()=>v.timeline.camera.returning)
      await page.mouse.wheel(0,-85)
      await until(()=>!v.timeline.camera.returning && breaks.at(-1)==='wheel')
      await page.evaluate(()=>{v.timeline.camera.returnToGuide(.3);v.timeline.pause()})
      const paused=await page.evaluate(()=>v.getView())
      await page.waitForTimeout(130)
      assert.deepEqual(await page.evaluate(()=>v.getView()),paused)
      await check(()=>{v.timeline.resume();return v.timeline.camera.returning})
      await until(()=>!v.timeline.camera.returning && v.timeline.camera.mode==='guided')
      await check(()=>Math.abs(v.getView().lat-v.timeline.currentTime*5)<.1)
      await page.evaluate(()=>{v.timeline.seek(5)})
      await check(()=>v.timeline.camera.mode==='free')
      await page.evaluate(()=>{v.timeline.seek(1)})
      await check(()=>v.timeline.camera.mode==='guided' && v.getView().lat===5)
    }
    await page.evaluate(()=>waitScene('locked'))
    await page.mouse.wheel(0,110)
    await page.mouse.click(325,245)
    await check(()=>v.timeline.camera.mode==='scripted' && v.getView().fov===70)
    await page.evaluate(()=>waitScene('flat'))
    await page.evaluate(()=>v.timeline.seek(1))
    await check(()=>v.getFraming().zoom===1.5 && v.getFraming().x===.5)
    await page.emulateMedia({reducedMotion:'reduce'})
    await until(()=>v.timeline.camera.mode==='free')
    await page.evaluate(()=>{v.timeline.seek(2)})
    await check(()=>v.getFraming().zoom===1.5)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(()=>waitScene('still'))
    await page.evaluate(()=>{v.setAutoRotate(false);v.setMouseHover(false);v.setView({lng:98})})
    await page.evaluate(()=>v.timeline.play())
    await until(()=>v.timeline.currentTime>.1)
    await page.evaluate(()=>{v.timeline.camera.returnToGuide();window.old=v.timeline.camera;return waitScene('plain')})
    await until(()=>!v.controls.transitioning)
    const arrival=await page.evaluate(()=>v.getView())
    // Wrapping a fractional longitude can leave a few ulps of round-off.
    assert.ok(Math.abs(arrival.lng-90)<1e-9,JSON.stringify(arrival))
    await page.evaluate(()=>old.returnToGuide())
    await page.waitForTimeout(280)
    await check(()=>v.timeline===null && !v.controls.guide)
    assert.deepEqual(await page.evaluate(()=>v.getView()),arrival)
  })
  console.log('Guided camera, return, manual and reduced motion checks passed')
}

export async function testText(browser) {
  await withViewer(browser,async(page,until,check)=>{
    await page.evaluate(()=>{
      v.audio.setLanguage('ru')
      v.audio.setMuted(true)
      const cue={type:'caption',start:.2,end:3,fadeIn:.4,text:'<img src=x>\nRidge',language:'en',id:'en'}
      const timeline={duration:4,captionLanguage:'en',tracks:[
        {id:'r',source:'/examples/tone.wav',kind:'narration',language:'ru',loop:true}
      ],cues:[cue,{...cue,id:'ru',language:'ru',text:'Склон'},
        {id:'overlap',type:'caption',start:1,end:2,text:'Second line',language:'en'},
        {id:'top',type:'title',start:0,end:2,text:'Lookout'},
        {id:'label',type:'label',start:.1,end:3,lng:90,lat:0,text:'Aleje Marcinkowskiego'}]}
      v.setScenes([{id:'a',type:'sphere',source:p,timeline},{id:'b',type:'sphere',source:p}])
      window.q=selector=>document.querySelector('.avansel-'+selector)
    })
    await until(()=>v.timeline?.sceneId==='a')
    await page.evaluate(()=>{v.timeline.seek(.4)})
    await check(()=>q('caption').textContent==='<img src=x>\nRidge' && !q('text img') &&
      Math.abs(+q('caption').style.opacity-.5)<.001 && q('title') && !q('label').hidden)
    // A projected name must not reflow into a narrow column as it enters a portrait view.
    await page.setViewportSize({width:550,height:886})
    await until(()=>v.canvas.clientWidth===550 && v.canvas.clientHeight===886)
    const positions=await page.evaluate(()=>{
      const rect=v.canvas.getBoundingClientRect()
      const target=v.screenToView(rect.right-30,rect.top+rect.height/2)
      return [90,180-target.lng,target.lng,90].map(lng=>{
        v.setView({lng})
        const label=q('label')
        const box=label.getBoundingClientRect()
        return {hidden:label.hidden,width:box.width,height:box.height,left:box.left-rect.left,right:rect.right-box.right}
      })
    })
    const [center,right,left,back]=positions
    assert.ok(center.width>60 && center.height<40)
    assert.deepEqual(back,center)
    for(const box of [right,left]){
      assert.ok(!box.hidden && box.width===center.width && box.height===center.height,JSON.stringify(box))
      assert.ok(box.left>=0 && box.right>=0)
    }
    assert.ok(right.right<30 && left.left<30)
    await page.evaluate(()=>{v.timeline.seek(1.5);v.setView({lng:270})})
    await check(()=>document.querySelectorAll('.avansel-caption').length===2 && q('label').hidden)
    await page.evaluate(()=>{v.captions.setLanguage('ru');v.setView({lng:90})})
    await check(()=>q('caption').textContent==='Склон' && !q('label').hidden)
    await page.evaluate(()=>{v.captions.setEnabled(false)})
    await check(()=>!q('caption') && !!q('title'))
    await page.evaluate(()=>{v.captions.setLanguage(null);v.captions.setEnabled(true);v.timeline.seek(2)})
    await check(()=>v.captions.language==='en' && v.audio.language==='ru' && v.audio.muted && !q('title'))
    await page.setViewportSize({width:320,height:540})
    await until(()=>q('caption').getBoundingClientRect().right<=320)
    await page.evaluate(()=>v.timeline.play())
    await until(()=>!v.audio.getTrack('r').paused && !!q('caption'))
    await page.evaluate(()=>{v.timeline.pause();v.timeline.seek(3)})
    await check(()=>!q('caption') && !q('label'))
    await page.evaluate(()=>{v.timeline.seek(1);return waitScene('b')})
    await check(()=>!q('text') && v.captions.languages.length===0)
  })
  console.log('Timed text, safe rendering, languages, projection and cleanup passed')
}

export async function testRoute(browser) {
  await withViewer(browser,async(page,until,check)=>{
    await page.evaluate(()=>{
      window.seen=[]
      window.steps=[{id:'first',sceneId:'a'},{id:'middle',sceneId:'b'},{id:'last',sceneId:'a'}]
      window.scenes=[{id:'a',type:'sphere',source:p,timeline:{duration:.5},hotspots:[{id:'exit',lat:0,lng:90,label:'Map',target:'outside'}]},
        {id:'b',type:'image',source:p,timeline:{duration:.65}},
        {id:'bad',type:'image',source:'/absent.png',timeline:{duration:1}},
        {id:'outside',type:'sphere',source:p}]
      v.canvas.addEventListener('sceneChanged',e=>seen.push(e.detail.id))
      v.setScenes(scenes)
    })
    await until(()=>v.getSceneId()==='a')
    await page.evaluate(()=>{seen.length=0;v.setRoute(scenes,{steps});window.route=v.route;window.s=()=>route.snapshot})
    await until(()=>s().state==='paused')
    await page.evaluate(()=>route.play())
    await until(()=>s().waiting)
    await page.waitForTimeout(200)
    await check(()=>seen.join('')==='a' && s().canNext && !s().canPrevious)
    await check(()=>route.next() && !route.next())
    await until(()=>s().index===1 && s().state==='playing')
    await page.evaluate(()=>{route.pause();route.seek(.25);window.saved=route.save();route.previous()})
    await until(()=>s().index===0 && s().state!=='loading')
    await page.evaluate(()=>{route.resume(saved,false)})
    await until(()=>s().index===1 && s().state==='paused')
    await check(()=>s().globalTime===.75 && s().time===.25)
    await page.evaluate(()=>{route.seekGlobal(1.25)})
    await until(()=>s().index===2 && s().state==='paused')
    await check(()=>Math.abs(s().time-.1)<.001)
    await page.evaluate(()=>{route.goTo('middle');route.goTo('last',false)})
    await until(()=>s().state==='paused' && s().step.id==='last')
    await page.locator('.avansel-hotspot').click()
    await until(()=>s().state==='off-route')
    await check(()=>!route.next() && route.save()===null)
    await page.evaluate(()=>{seen.length=0;route.setPolicy('auto');route.goTo('first')})
    await until(()=>s().state==='finished')
    await check(()=>seen.join('')==='aba' && !s().canNext && s().globalTime===s().globalDuration)
    await page.evaluate(()=>{
      v.setRoute(scenes,{policy:'auto',steps:[{...steps[0],advance:'manual'},{id:'missing',sceneId:'bad'},steps[2]]})
      window.route=v.route
      route.play()
    })
    await until(()=>s().waiting)
    await page.evaluate(()=>route.next())
    await until(()=>s().state==='error')
    await check(()=>v.getSceneId()==='a' && route.save().stepId==='first')
    await page.evaluate(()=>{route.goTo('last');route.pause()})
    await until(()=>s().state==='paused' && s().step.id==='last')
    await page.evaluate(()=>{v.setScenes(scenes)})
    await until(()=>!v.route && v.timeline?.sceneId==='a')
    await check(()=>{try{route.next();return false}catch{return true}})
  })
  console.log('Ordered waits, continuous playback, resume, skips, off-route and failure checks passed')
}

export async function testToolbar(browser) {
  await withViewer(browser,async(page,until,check)=>{
    await page.evaluate(()=>{
      const camera={keyframes:[{time:0,lat:0,lng:90,fov:70},{time:2.5,lat:5,lng:95,fov:70}]}
    // Exercise the real auto-hide delay. Software WebGL may take multiple
    // frames to paint the panel and let Playwright hit-test the next button.
    const duration=12
    const cues=['en','ru'].map(language=>({id:language,type:'caption',language,text:'Follow the trail.',start:0,end:duration}))
    const timeline={duration,camera,cues}
      v.setRoute([{id:'a',type:'sphere',source:p,timeline},{id:'b',type:'sphere',source:p,timeline}],
        {steps:[{id:'a',sceneId:'a',title:'First viewpoint on a long hiking trail'},{id:'b',sceneId:'b',title:'Second'}]})
      window.ui=v.mountControls()
      window.uiEl=id=>ui.element.shadowRoot.getElementById(id)
    })
    await until(()=>v.route.snapshot.state==='paused')
    for(const [width,height] of [[320,588],[375,810],[844,390],[1280,760]]){
      await page.setViewportSize({width,height})
      await page.waitForTimeout(90)
      const rows=await page.evaluate(()=>[...ui.element.shadowRoot.querySelectorAll('.row')].map(row=>({
        width:row.clientWidth,scroll:row.scrollWidth,
        children:[...row.children].map(el=>[el.id,el.clientWidth,el.scrollWidth])
      })))
      assert.ok(rows.every(row=>row.scroll<=row.width+1),JSON.stringify({width,rows}))
      await check(()=>document.querySelector('.avansel-caption').getBoundingClientRect().bottom <
        ui.element.shadowRoot.querySelector('section').getBoundingClientRect().top)
    }
    await page.locator('#languages').selectOption('ru')
    await check(()=>v.captions.language==='ru')
    await page.locator('#cc').click()
    await check(()=>!v.captions.enabled && !document.querySelector('.avansel-caption'))
    await page.locator('#stage').focus()
    await page.keyboard.press('c')
    await page.keyboard.press('m')
    await check(()=>v.captions.enabled && v.audio.muted)
    await page.keyboard.press('Space')
    await until(()=>v.route.snapshot.state==='playing')
    await until(()=>ui.element.shadowRoot.querySelector('section').classList.contains('idle'))
    await page.mouse.move(150,180)
    await until(()=>!ui.element.shadowRoot.querySelector('section').classList.contains('idle'))
    await page.locator('#guide').click()
    await check(()=>v.timeline.camera.mode==='free')
    await page.locator('#guide').click()
    await check(()=>v.timeline.camera.mode==='guided')
    await page.locator('#play').click()
    await check(()=>v.timeline.paused)
    await page.locator('#seek').focus()
    await page.keyboard.press('End')
    await until(()=>v.route.snapshot.waiting)
    await check(()=>uiEl('next').classList.contains('ready') && !uiEl('next').disabled)
    await page.locator('#next').click()
    await until(()=>v.route.snapshot.index===1 && v.route.snapshot.state==='playing')
    await page.locator('#back').click()
    await until(()=>v.route.snapshot.index===0 && v.route.snapshot.state==='playing')
    await page.locator('#policy').selectOption('auto')
    await check(()=>uiEl('seek').max==='24')
    await page.locator('#chapters').selectOption('b')
    await until(()=>v.route.snapshot.index===1 && v.route.snapshot.state==='playing')
    await page.evaluate(()=>{v.route.seek(v.route.snapshot.duration)})
    await check(()=>v.route.snapshot.state==='finished' && uiEl('play').title==='Restart tour')
    await page.locator('#play').click()
    await until(()=>v.route.snapshot.index===0)
    await page.evaluate(()=>{ui.hide();ui.show();ui.destroy();v.route.pause()})
    await check(()=>!document.querySelector('.avansel-controls') && !v.container.style.getPropertyValue('--avansel-safe-bottom'))
  })
  console.log('Optional toolbar, keyboard, waits, compact layout and teardown passed')
}
