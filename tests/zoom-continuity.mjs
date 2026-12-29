import { strict as assert } from 'node:assert'

// Red fallback, green medium detail and blue high detail. Check the pixels
// actually drawn by WebGL with the network deliberately held in both directions.
export async function zoomContinuity(page) {
  const pending = []
  const path = '**/held/*'
  await page.route(path, route => { pending.push(route) })
  const pixel = async () => {
    // Image.onload runs before WebKit presents the WebGL frame.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const png = await page.screenshot({clip:{x:120,y:155,width:4,height:4}})
    return page.evaluate(async b64 => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + b64
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image,0,0)
      return Array.from(ctx.getImageData(1,1,1,1).data).slice(0,3)
    },png.toString('base64'))
  }
  const ready = async z => page.waitForFunction(z =>
    v.pano.get().children.every(g=>g.name.startsWith('0-')||g.name.startsWith(z+'-')) &&
    v.pano.get().getObjectByName(z+'-f')?.children.every(t=>t.loaded),z,{timeout:6000})
  await page.evaluate(() => {
    window.levelColors = ['#f00','#0f0','#00f'].map(color => {
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0,0,300,150)
      return ctx.canvas.toDataURL()
    })
    window.blockLevel = -1
    v.setView({fov:60,lat:0,lng:90})
    v.multires(fx.levels(3),()=> (face,z,x,y)=>z===blockLevel?
      '/held/'+[z,face,x,y].join('-'):levelColors[z], {minFov:10})
  })
  await ready(1)
  for (const [from,to,fov] of [[1,2,24],[2,1,60]]) {
    const before = await pixel()
    assert(before[from]>240 && before[0]<10)
    const image = await page.evaluate(([level,fov])=>{
      window.blockLevel=level
      v.setView({fov})
      return levelColors[level].split(',')[1]
    },[to,fov])
    await page.waitForFunction(z=>!!v.pano.get().getObjectByName(z+'-f'),to,{timeout:5000})
    const n=await page.evaluate(z=>v.pano.get().getObjectByName(z+'-f').children.length,to)
    for(let step=0;step<100 && pending.length<n;step++) await page.waitForTimeout(20)
    assert.equal(pending.length,n)
    assert.deepEqual(await pixel(),before)
    await Promise.all(pending.splice(0).map(r=>r.fulfill({contentType:'image/png',body:Buffer.from(image,'base64')})))
    await ready(to)
    const after=await pixel()
    assert(after[to]>240 && after[0]<10, 'expected level '+to+', sampled '+after)
  }
  await page.unroute(path)
}
