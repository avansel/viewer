import {strict as assert} from 'node:assert'

// Exercise the distributed module and the same live canvas used by the regression suite.
export async function animations(page) {
  const until = fn => page.waitForFunction(fn, null, {timeout: 10000})
  const curves = await page.evaluate(async () => {
    const {easings, Tweens} = await import('/build/avansel.js')
    const failures = []
    for (const [name, ease] of Object.entries(easings)) {
      for (const hz of [30, 60, 120]) {
        const scheduler = new Tweens()
        let value, ends = 0
        const h = scheduler.start({}, 'speed', {
          from: 0, to: 3, duration: 1, easing: name,
          update: n => value = n, onComplete: () => ends++
        })
        for (let i = 1; i <= hz; i++) {
          scheduler.tick(1 / hz)
          if (Math.abs(value - 3 * ease(i / hz)) > 1e-9) failures.push([name, hz, i])
        }
        if (value !== 3 || h.state !== 'completed' || ends !== 1) failures.push([name, hz, 'end'])
      }
    }
    return {size: Object.keys(easings).length, failures}
  })
  assert.deepEqual(curves, {size: 13, failures: []})

  await page.evaluate(() => {
    v.setView({lng:350, lat:0, fov:70})
    v.addHotspot({id:'sample', label:'Sample', lat:0, lng:348})
    window.point = host.querySelector('.avansel-hotspot')
    window.label = document.createElement('span')
    label.style.position = 'absolute'
    host.append(label)
    window.angles = []
    window.capture = () => angles.push(v.getView().lng)
    v.canvas.addEventListener('viewChanged', capture)
    const timing = {duration:.6, easing:'easeInOutCubic'}
    window.jobs = [
      v.animateView({lng:10, lat:5, fov:55}, timing),
      v.animate(point, 'position', {...timing, from:{lat:0, lng:348}, to:{lat:3, lng:373},
        update: value => v.updateHotspot('sample', value)}),
      v.animate(point, 'appearance', {...timing, from:{opacity:.4, scale:1}, to:{opacity:.9, scale:1.2},
        update: ({opacity, scale}) => {
          point.style.opacity = opacity
          point.style.scale = scale
        }}),
      v.animate(label, 'position', {...timing, from:{x:0,y:0}, to:{x:45,y:80},
        update: ({x,y}) => { label.style.left = x+'px'; label.style.top = y+'px' }}),
      v.animate(label, 'blend', {...timing, from:0, to:1, update:n => label.style.opacity = n})
    ]
  })
  await until(() => jobs.every(h => h.state === 'completed'))
  const result = await page.evaluate(() => {
    v.canvas.removeEventListener('viewChanged', capture)
    const projected = v.viewToScreen({lat:3, lng:13})
    return {
      view:v.getView(), count:angles.length, seam:angles.every(a => a >= 350 || a <= 10),
      aligned:!point.hidden && Math.abs(projected.x - parseFloat(point.style.left)) < .01 &&
        Math.abs(projected.y - parseFloat(point.style.top)) < .01,
      style:[point.style.opacity, point.style.scale, label.style.left, label.style.top, label.style.opacity]
    }
  })
  assert.deepEqual(result.view, {lng:10, lat:5, fov:55})
  assert(result.seam && result.count >= 3 && result.aligned)
  assert.deepEqual(result.style, ['0.9', '1.2', '45px', '80px', '1'])

  const limits = await page.evaluate(() => {
    v.animateView({lat:-100, fov:-1, lng:-1}, {duration:0})
    const min = v.getView()
    v.animateView({lat:100, fov:160}, {duration:0})
    return [min, v.controls.fovMin, v.getView()]
  })
  assert.deepEqual(limits[0], {lat:-90, lng:359, fov:limits[1]})
  assert.deepEqual(limits[2], {lat:90, lng:359, fov:130})

  await page.evaluate(() => {
    v.setView({lng:90, lat:0, fov:70})
    window.motion = v.animateView({lng:170}, {duration:3})
  })
  await until(() => v.getView().lng > 90)
  const paused = await page.evaluate(() => { motion.pause(); return v.getView() })
  await page.waitForTimeout(120)
  assert.deepEqual(await page.evaluate(() => v.getView()), paused)
  await page.evaluate(() => motion.resume())
  await page.waitForFunction(lng => v.getView().lng > lng, paused.lng)
  assert.deepEqual(await page.evaluate(() => {
    const start = v.getView().lng
    window.replacement = v.animateView({lng:45}, {duration:3})
    return [motion.state, v.getView().lng === start]
  }), ['cancelled',true])
  await page.mouse.move(60,100)
  await page.mouse.down()
  await page.mouse.move(140,110,{steps:3})
  await page.mouse.up()
  assert.equal(await page.evaluate(() => replacement.state), 'cancelled')
  await page.evaluate(() => {
    window.zoom = v.animateView({fov:95}, {delay:1,duration:1})
    window.independent = v.animate(point,'opacity',{duration:30,from:1,to:0,update:n=>point.style.opacity=n})
  })
  await page.mouse.wheel(0,-100)
  await until(() => zoom.state === 'cancelled' && v.getView().fov < 70)
  assert.equal(await page.evaluate(() => independent.state), 'running')
  await page.evaluate(() => {
    v.removeHotspot('sample')
    label.remove()
  })
  assert.equal(await page.evaluate(() => independent.state), 'cancelled')
  assert.deepEqual(await page.evaluate(() => {
    const smooth = v.animateView({lng:70},{duration:3})
    v.withTween(true).setView({lng:105}, true)
    const stopped = v.animateView({lat:10},{duration:3})
    stopped.pause()
    v.stop()
    v.withTween(false).start()
    return [smooth.state, stopped.state]
  }), ['cancelled', 'cancelled'])
}
