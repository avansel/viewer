# A clock for one scene

In a source checkout run `npm run build` and `npm start`. With the release archive, serve the extracted `package` directory over HTTP, for example with `python3 -m http.server 3000 --bind 127.0.0.1` inside that directory.

Open the [local timeline example](http://127.0.0.1:3000/examples/timeline.html). It reads the two scenes in [timeline.json](timeline.json) and uses the small test chart and tone in this directory. Try dragging across the insert in **Source cut**, including while paused. **Short video** leaves a still, interactive panorama under the rest of the sound.

A tour without `scene.timeline` keeps the existing behavior and `viewer.timeline` is null.

## A serializable scene

This example expects an HTML element named `stage` with a nonzero size and buttons named `start` and `replay`. In the local example directory the media URLs below resolve relative to the page.

```ts
import { Avansel, type SceneSpec } from 'avansel'

const scene = {
  id:'lookout', type:'video360', source:'./chart.webm',
  view:{lng:90,lat:0,fov:68}, options:{muted:true,minFov:25},
  timeline:{
    duration:4,
    video:{start:0.2, in:0.3, out:1.6},
    tracks:[{
      id:'guide', kind:'narration', source:'./tone.wav',
      start:1, in:0.1, volume:0.3
    }],
    cues:[
      {id:'landmark',type:'marker',start:0.5,end:3},
      {id:'screen',type:'insert',start:1.5,end:3.5,in:0.25,out:1.5,
        insert:{placement:'world',lng:90,lat:5,width:32,label:'Detail',
          type:'video',source:'./chart.webm',options:{muted:true}}}
    ]
  }
} satisfies SceneSpec

const json = JSON.stringify([scene])
const viewer = new Avansel(document.getElementById('stage')!).start()
viewer.canvas.addEventListener('timelineCues', ({detail}) => {
  const visible = detail.activeCueIds.includes('landmark')
  console.log(detail.sceneId, visible)
})
viewer.canvas.addEventListener('timelineEnded', ({detail}) => {
  console.log('Explore freely',detail.sceneId)
})
viewer.canvas.addEventListener('timelineError', ({detail}) => {
  console.warn(detail.role, detail.id, detail.error)
})
viewer.setScenes(JSON.parse(json))

document.getElementById('start')!.onclick = async () => {
  const clock = viewer.timeline
  if (!clock) return
  if (!clock.paused) return clock.pause()
  try { await clock.resume() } catch (error) { console.warn(error) }
}
document.getElementById('replay')!.onclick = () => {
  viewer.timeline?.replay().catch(console.warn)
}
```

## Timing rules

- All times are seconds. Set a positive, finite `duration` on the scene timeline. The visitor can stay at the end indefinitely. Navigation always belongs to the host.
- The optional `video` range applies to the scene video. Each audio track has its own range. `start` and `end` use scene time, defaulting to zero and the end of the scene. `in` and `out` trim the source, defaulting to zero and the end of the file. A source can also stop early at the scene boundary.
- At scene time 0.7 in the example, the video position is 0.3 + (0.7 − 0.2) = 0.8. The video holds its first selected frame until 0.2 and its last selected frame from 1.5. Paused and held frames still accept drag and zoom. The voice starts at scene time 1.0.
- Audio is silent outside its interval. A shorter file stops, or repeats its selected range with `loop:true`. Set the scene video loop in `scene.options` and an insert video loop in `insert.options`. Use the timeline to coordinate playback while it owns a source.
- Tracks are scene-local. Use unique IDs and avoid IDs already held by tour tracks. Use `start` and `in` instead of the independent mixer's `offset`. For sound across visits add an independent `scope:'tour'` track to `viewer.audio`.
- Set `kind:'ambience',loop:true,continueAfterEnd:true` on an untrimmed track that spans the scene end to keep it audible after playback. Pausing, hiding the page or leaving the scene stops the sound. A seek to the end from pause stays quiet.
- Cue intervals include `start` and exclude `end`. Marker IDs identify active intervals for custom host logic. Seeking computes the destination set directly. It does not briefly run cues that were skipped. Markers can overlap. Only one timed insert can be visible at a time.
- Timed overlays leave the scene interactive. A world insert needs a panorama. A manually opened insert suspends the timeline, then the timed content returns when it closes. Style timed overlays via `.avansel-insert-timed`.

## Controls and events

Use the current `viewer.timeline` after `sceneChanged`. A new visit starts paused. Call `play()` or `resume()` in a user gesture. The promise covers mixer unlock and the playback request. Watch `state` for actual readiness. `pause()` also cancels pending play intent. `seek(seconds)` clamps to the scene and preserves play or pause until the end. `replay()` starts at zero. At the end, use replay or seek back before resuming.

The viewer render loop drives the clock. Keep `viewer.start()` active. Active sources wait for each other during buffering. The clock also suspends on `viewer.stop()` and while the page is hidden. It excludes suspended time when playback resumes. Without a timeline, rendering and media playback remain independent.

Listen on `viewer.canvas`. The first four events provide `sceneId`, `state`, `currentTime`, `duration` and `activeCueIds` in `event.detail`.

| Event | When it fires |
| --- | --- |
| `timelineChange` | Initial status or a change between paused, buffering, playing, suspended and ended. |
| `timelineTime` | Initial time, playback progress and changes to the playhead. |
| `timelineCues` | Initial active set and changes to that set, including backwards seeks. |
| `timelineEnded` | Once on reaching the end, including by seeking. Scripted viewer motion stops. |
| `timelineError` | A track, video, insert or mixer fails. Inspect role, optional id and error. |

A failed optional source is skipped. If playback is blocked, resume from a gesture. Initial scene load failures use `panoError` and keep the previous scene. Successful changes dispose the old clock and its tracks. Call `viewer.destroy()` on unmount. See [camera keyframes](camera.md), [timed text](captions.md) and [route controls](controls.md).

See the [deterministic tests](https://github.com/avansel/viewer/blob/v0.13.0/src/Avansel/components/timeline/Timeline.test.ts) and [browser checks](https://github.com/avansel/viewer/blob/v0.13.0/tests/timeline.mjs).
