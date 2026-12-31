import { strict as assert } from 'node:assert'
import express from 'express'
import { once } from 'node:events'

export async function testTimeline(browser) {
  const app = express()
  let release
  const gate = new Promise(resolve=>{release=resolve})
  app.get('/slow.wav',async(req,res)=>{
    await gate
    res.sendFile('examples/tone.wav',{root:process.cwd()})
  })
  // Leave decoder read-ahead past the 2 s cut. Linux WebKit can report
  // native EOF during a seek while the Web Audio graph is still playing.
  // ffmpeg -stream_loop 1 -i examples/tone.wav -c:a copy -bitexact tests/fixtures/tone-4s.wav
  app.get('/voice.wav',(_,res)=>res.sendFile('tests/fixtures/tone-4s.wav',{root:process.cwd()}))
  app.use('/examples',express.static('examples'))
  app.use('/build',express.static('build'))
  app.get('/',(_,res)=>res.send('<div style="width:480px;height:360px"></div><button>Start</button>'))
  const server = app.listen(0,'127.0.0.1')
  await once(server,'listening')
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const until = fn=>page.waitForFunction(fn,null,{timeout:8500})
  const check = async fn=>assert.ok(await page.evaluate(fn),String(fn))
  const start = ()=>page.getByRole('button',{name:'Start'}).click()
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.evaluate(async()=>{
      const {Avansel} = await import('/build/avansel.js')
      const {chart} = await import('/examples/fixture.js')
      window.v = new Avansel(document.querySelector('div')).start()
      window.log = []
      window.ends = []
      window.changes = []
      window.failures = []
      window.trace = []
      v.canvas.addEventListener('mediaChange',({detail:d})=>{
        if (d.role!=='track' || d.event==='timeupdate') return
        const el=v.audio.getTrack(d.id)?.element
        if (!el) return
        const buffered=Array.from({length:el.buffered.length},(_,i)=>[el.buffered.start(i),el.buffered.end(i)])
        trace.push([v.timeline?.currentTime,d.id,d.event,el.currentTime,el.paused,el.readyState,buffered])
        if (trace.length>24) trace.shift()
      })
      for (const name of ['timelineError','timelineChange','timelineCues','timelineEnded','panoError']) {
        v.canvas.addEventListener(name,e=>{
          const d = e.detail
          log.push([name,d.sceneId,d.currentTime,d.state,d.activeCueIds,d.error?.message])
          if (name==='timelineEnded') ends.push(d.sceneId)
          if (name==='timelineCues') changes.push(d.activeCueIds.join(','))
          if (name==='timelineError') failures.push(d.id)
        })
      }
      document.querySelector('button').onclick = ()=>v.timeline.play()
      window.clip = '/examples/chart.webm'
      window.still = chart('Photo',512,256)
      const water = {id:'bed',source:'/examples/tone.wav',kind:'ambience',loop:true,continueAfterEnd:true,volume:.05}
      const voice = {id:'voice',source:'/voice.wav',kind:'narration',volume:.12,start:.65,out:2}
      const image = {type:'image',placement:'overlay',label:'Detail',source:still}
      const inset = {type:'video',placement:'world',label:'Screen',source:clip,lng:90,lat:0,width:25,options:{muted:true}}
      const options = {muted:true,minFov:20}
      const scenes = [
        {id:'guided',type:'video360',source:clip,options,timeline:{
          duration:2.95,tracks:[water,voice],
          cues:[{id:'before',type:'marker',start:0,end:.6},{id:'detail',type:'insert',start:.25,end:.6,insert:image},
            {id:'after',type:'marker',start:.6,end:2.8}]
        }},
        {id:'cut',type:'video',source:clip,options:{muted:true},timeline:{duration:2,video:{start:.2,in:.4,out:1.1}}},
        {id:'screen',type:'sphere',source:still,timeline:{duration:3,cues:[
          {id:'inset',type:'insert',start:.15,end:1.65,in:.25,out:1.5,insert:inset}
        ]}},
        {id:'wait',type:'video360',source:clip,options,timeline:{duration:3,tracks:[{...voice,start:0,source:'/slow.wav'}]}},
        {id:'missing',type:'image',source:still,timeline:{duration:1.25,tracks:[{...voice,start:0,source:'/missing.wav'}],
          cues:[{type:'insert',id:'missingImage',start:0,end:1,insert:{...image,source:'/missing.jpg'}}]}},
        {id:'bad',type:'image',source:'/missing.jpg'},
        {id:'tail',type:'sphere',source:still,timeline:{duration:3.25,
          tracks:[{...water,start:1,end:3.25}]}},
        {id:'plain',type:'sphere',source:still}
      ]
      v.setScenes(JSON.parse(JSON.stringify(scenes)))
    })
    await until(()=>v.timeline?.sceneId==='guided')
    await check(()=>v.timeline.paused && v.media.paused && v.timeline.activeCueIds[0]==='before')
    await start()
    await until(()=>v.timeline.currentTime>1.05 && !v.audio.getTrack('voice').paused)
    await page.evaluate(()=>v.timeline.pause())
    await check(()=>Math.abs(v.audio.getTrack('voice').duration-4)<.01)
    await check(()=>Math.abs(v.media.currentTime-v.timeline.currentTime)<.17 &&
      Math.abs(v.audio.getTrack('voice').currentTime+.65-v.timeline.currentTime)<.17)
    await check(()=>changes.join('/')==='before/before,detail/after')
    await page.evaluate(()=>{v.timeline.seek(.4);v.timeline.seek(.41)})
    await until(()=>document.querySelectorAll('.avansel-insert-timed img').length===1)
    await check(()=>v.media.paused && v.audio.getTrack('voice').paused && !v.controls.locked &&
      changes.filter(id=>id==='before,detail').length===2)
    await page.evaluate(()=>v.timeline.seek(1.5))
    await until(()=>!v.media.element.seeking && Math.abs(v.audio.getTrack('voice').currentTime-.85)<.04)
    await check(()=>!document.querySelector('.avansel-insert') && v.timeline.paused)
    await page.evaluate(()=>v.timeline.resume())
    // Check both decoders in the same frame. A buffering transition may
    // legitimately pause the voice between two browser evaluations.
    await until(()=>v.timeline.currentTime>2.15 && v.timeline.state==='playing' &&
      v.media.paused && v.media.currentTime>1.94 && !v.audio.getTrack('voice').paused)
    await page.evaluate(()=>{window.move=v.animateView({lng:175},{duration:5})})
    await until(()=>v.timeline.currentTime>=2.65 && v.audio.getTrack('voice').paused)
    await until(()=>v.timeline.ended)
    await check(()=>ends.length===1 && move.state==='cancelled' && v.timeline.currentTime===2.95 &&
      !v.audio.getTrack('bed').paused && v.audio.getTrack('voice').paused)
    await page.evaluate(()=>{v.stop()})
    await check(()=>v.audio.getTrack('bed').paused)
    await page.evaluate(()=>{v.start()})
    await until(()=>!v.audio.getTrack('bed').paused)
    await page.evaluate(()=>{v.setView({lng:42});v.timeline.seek(20)})
    await check(()=>ends.length===1 && v.getView().lng===42 && v.getSceneId()==='guided')
    await page.evaluate(()=>v.timeline.replay())
    await until(()=>v.timeline.currentTime>.1 && !v.media.paused)
    await page.evaluate(()=>{window.old=v.timeline;window.bed=v.audio.getTrack('bed');v.goToScene('cut')})
    await until(()=>v.timeline?.sceneId==='cut')
    await check(()=>!v.audio.getTrack('bed') && bed.paused && !document.querySelector('.avansel-insert'))
    await until(()=>!v.media.element.seeking && Math.abs(v.media.currentTime-.4)<.03)
    await page.evaluate(()=>{v.timeline.seek(.8)})
    await until(()=>!v.media.element.seeking && Math.abs(v.media.currentTime-1)<.03)
    await page.evaluate(()=>{v.timeline.seek(1.4)})
    await until(()=>!v.media.element.seeking && Math.abs(v.media.currentTime-1.099)<.03)
    await page.evaluate(()=>{v.timeline.seek(0)})
    await until(()=>!v.media.element.seeking && Math.abs(v.media.currentTime-.4)<.03)
    await start()
    await until(()=>v.timeline.currentTime>.4 && !v.media.paused)
    await page.evaluate(()=>{v.stop();window.at=v.timeline.currentTime})
    await page.waitForTimeout(180)
    await check(()=>v.timeline.state==='suspended' && v.media.paused && v.timeline.currentTime===at)
    await page.evaluate(()=>{v.start()})
    await until(()=>v.timeline.currentTime>1.13)
    await check(()=>v.media.paused && Math.abs(v.media.currentTime-1.099)<.04)
    await page.evaluate(()=>{v.goToScene('screen')})
    await until(()=>v.timeline?.sceneId==='screen')
    await page.evaluate(()=>{v.timeline.seek(.8)})
    await until(()=>v.insertMedia && !v.insertMedia.element.seeking && Math.abs(v.insertMedia.currentTime-.9)<.03 && v.insertMedia.element.readyState>=2)
    await start()
    await until(()=>!v.insertMedia.paused && v.timeline.currentTime>.9)
    await page.evaluate(()=>{v.openMedia({type:'image',placement:'overlay',label:'Map',source:still})})
    await check(()=>v.timeline.state==='suspended' && document.querySelectorAll('.avansel-insert').length===1)
    await page.evaluate(()=>{v.closeMedia()})
    await until(()=>v.insertMedia && !v.insertMedia.paused)
    await page.evaluate(()=>{v.timeline.seek(2);v.goToScene('wait')})
    await until(()=>v.timeline?.sceneId==='wait')
    const requested = page.waitForRequest(r=>r.url().endsWith('slow.wav'))
    await start()
    await requested
    await until(()=>v.timeline.state==='buffering' && v.media.paused)
    await page.evaluate(()=>{v.timeline.pause();v.timeline.seek(.55)})
    release()
    await until(()=>{
      const el=v.audio.getTrack('voice').element
      return el.readyState>=2 && !el.seeking && Math.abs(el.currentTime-.55)<.04
    })
    await check(()=>v.timeline.paused && v.media.paused && v.audio.getTrack('voice').paused && v.timeline.currentTime===.55)
    await start()
    await until(()=>v.timeline.currentTime>.7 && v.audio.getTrack('voice').element.currentTime>.6)
    await page.evaluate(()=>{v.goToScene('bad')})
    await until(()=>log.some(e=>e[0]==='panoError' && e[1]==='bad'))
    await check(()=>v.timeline.sceneId==='wait' && !v.timeline.paused)
    await page.evaluate(()=>{v.goToScene('missing')})
    await until(()=>v.timeline?.sceneId==='missing')
    await start()
    await until(()=>v.timeline.ended)
    await check(()=>failures.sort().join(',')==='missingImage,voice' && ends.join(',')==='guided,missing')
    await page.evaluate(()=>{v.goToScene('tail')})
    await until(()=>v.timeline?.sceneId==='tail')
    await start()
    await until(()=>v.timeline.state==='playing')
    await page.evaluate(()=>{v.timeline.seek(3.25)})
    await until(()=>v.timeline.ended && !v.audio.getTrack('bed').paused &&
      !v.audio.getTrack('bed').element.seeking && v.audio.getTrack('bed').element.readyState>=2)
    const tailStart=await page.evaluate(()=>v.audio.getTrack('bed').element.currentTime)
    await page.waitForFunction(time=>Math.abs(v.audio.getTrack('bed').element.currentTime-time)>.05,tailStart)
    await check(()=>ends.join(',')==='guided,missing,tail')
    await page.evaluate(()=>{v.goToScene('plain')})
    await until(()=>v.getSceneId()==='plain')
    await check(()=>v.timeline===null && !v.audio.getTrack('voice') && !document.querySelector('.avansel-insert'))
    await page.evaluate(()=>{v.goToScene('guided')})
    await until(()=>v.timeline?.sceneId==='guided')
    await start()
    await page.evaluate(()=>{window.at=log.length;v.destroy()})
    await page.waitForTimeout(100)
    await check(()=>v.timeline===null && log.length===at && !v.audio.unlocked)
    assert.deepEqual(errors,[])
    console.log('Timeline clock, hold, edits, cue restoration, stall, navigation and missing sources passed')
  } catch (error) {
    console.error('Recent audio events',await page.evaluate(()=>JSON.stringify(window.trace)))
    console.error(errors,await page.evaluate(()=>({
      state:[window.v?.timeline?.state,window.v?.timeline?.currentTime],
      sources:[window.v?.media,window.v?.audio.getTrack('voice'),window.v?.audio.getTrack('bed'),window.v?.insertMedia].map(p=>
        p && [p.currentTime,p.element.currentTime,p.duration,p.paused,p.element.seeking,p.element.readyState]),
      log:window.log?.slice(-10)
    })))
    throw error
  } finally {
    release()
    await page.close()
    const closed = once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
}
