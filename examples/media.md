# Checking media scenes locally

Build this checkout with `npm run build`, then start `npm start` and open [the local media lab](http://127.0.0.1:3000/examples/media.html). The [standalone page](media.html) uses a two-second test chart with a quiet tone and a separate PCM test signal. It works without an account or an external service. The new types are local to this checkout until a release.

## Sources and playback

```ts
import { Avansel, type SceneSpec } from 'avansel'

const viewer = new Avansel(document.querySelector('#stage')!).start()
const scenes: SceneSpec[] = [
  {id:'intro', type:'video', source:'intro.webm', options:{poster:'intro.jpg',defer:true}},
  {id:'photo', type:'image', source:'detail.jpg', options:{fit:'cover',x:.3}},
  {id:'path', type:'video360', source:'path.webm', view:{lng:45,lat:0,fov:65},
    options:{minFov:25}, hotspots:[{id:'look',label:'Look around',lat:0,lng:55,target:'summit'}]},
  {id:'summit', type:'sphere', source:'summit.jpg'}
]
viewer.setScenes(scenes,{transition:'crossfade'})
document.querySelector('#next')!.addEventListener('click',()=>viewer.goToScene('path'))
document.querySelector('#play')!.addEventListener('click',async()=>{
  const media = viewer.media
  if (!media) return
  if (!media.paused) return media.pause()
  try { await (media.ended ? media.replay() : media.play()) }
  catch (error) { console.warn(error) }
})
```

Give the stage an explicit height. Use the existing scene catalog and navigation with any mix of the new types, spheres and tiled scenes. The previous scene stays active until a replacement has a drawable image. A failed replacement emits `panoError` and supports `retry()`. A successful change disposes the previous media. Read the current handle again after `sceneChanged`.

- `image` and `video` preserve aspect ratio. The default is `contain`. Use `cover` to crop. The default alignment is centered. Set `x` and `y` from 0 to 1 for left to right and top to bottom, and `zoom` from 1 upward. Angular annotations require a panorama.
- `video360` expects a mono equirectangular 360° × 180° source and a matching poster. Use the same projection and orientation as a full `sphere`. With legacy alignment the seam is at longitude 0° and the midpoint is 180°. Use `align:'center'`, `yawOffset`, `view` and `minFov` exactly as for stills. Drag, pinch, wheel, gyro, hotspots and polygons remain active while paused and at the last frame.
- Video starts paused. `poster` can display while the video loads. With `defer:true`, a poster is required and the video request waits for play or seek. Call `play()` from a user action. Use `currentTime`, `duration`, `paused`, `ended`, `seek(seconds)`, `pause()`, `replay()`, `setLoop(boolean)`, `setVolume(0…1)` and `setMuted(boolean)`. Initial `loop`, `volume` and `muted` default to false, 1 and false. Duration can be NaN before metadata arrives. End holds the frame. The host decides when to navigate.
- Keep `viewer.start()` running while viewing. `viewer.stop()` controls rendering independently of playback. Dispose all resources with `viewer.destroy()`.
- Use browser-decodable sources, correct MIME types and HTTP byte ranges for seeking. For a different origin, allow anonymous CORS on the media, poster and range responses. Use HTTPS outside localhost for sensors. The lab uses WebM VP9/Opus. Test the target codec and resolution on the actual device.

## Framing, zoom and drag

Wheel and pinch zoom towards the pointer or midpoint. A drag moves the enlarged image, including paused video. Zooming out stops at the fitted frame. The automatic zoom ceiling allows two CSS pixels per source pixel, with a minimum 2× ceiling for small sources. A larger initial zoom remains reachable. Provide `options.maxZoom` to override the ceiling, including 1 to lock zoom.

Flat and panoramic scenes share wheel smoothing, mouse velocity sampling and release decay. A brief flick coasts after release. A deliberate hold stops the glide. Flat images stop at each boundary independently. Use `setMouseMode('classic')` for smooth follow without momentum and `withTween(false)` for immediate response. Touch uses direct tracking as in the panorama controls.

Read `viewer.getFraming()` to inspect the current fit, alignment, zoom and limit. It returns null on a panorama. Subscribe to `framingChanged` on the canvas and read the same fields from `event.detail`. Use `resetFraming()` to restore the initial fit and alignment at 1×.

```ts
// Slide across a magnified frame, then move closer.
viewer.setFraming({zoom:1.8,x:0,y:.5})
const motion = viewer.animateFraming({x:1},{
  duration:4,
  onComplete:()=>viewer.animateFraming({zoom:2,x:.8,y:.3},{duration:1.5})
})
```

This animation uses the viewer clock, independently of the media clock. It defaults to easeInOutSine, accepts delay and duration in seconds and returns a pause/resume/cancel handle. Dragging, zooming, replacing the frame or leaving the scene interrupts the animation.

## Large flat photographs

For a native rectangular pyramid, provide the full width (`size`), height and tile edge in pixels for each level, ordered smallest first. Levels must preserve the source aspect ratio up to rounding. The resolver factory returns a function accepting face `f`, level, column and row. Indices start at zero. Crop edge tiles to the remaining pixels. The lowest level stays visible during zoom, with only visible detail tiles requested. Ordinary single-file photos and videos require no tiling.

```ts
viewer.setScenes([{
  id:'landscape', type:'image',
  levels:[1024,2048,4096,8192].map(size=>({size,height:size/2,tileSize:1024})),
  source:()=> (face,z,x,y)=>'/tiles/'+z+'/'+face+'/'+x+'_'+y+'.jpg'
}])
```

## Inserts

```ts
viewer.addHotspot({id:'watch', label:'Watch', lng:40, lat:0, insert:{
  type:'video', source:'interview.webm', label:'Interview', placement:'overlay'
}})
viewer.openMedia({type:'video', source:'screen.webm', label:'Projection',
  placement:'world', lng:30, lat:5, width:32, labels:{play:'Start',close:'Dismiss'}})
viewer.closeMedia()
```

Call these methods after a scene loads. A hotspot can have a target or an insert. Cancel `hotspotClick` to intercept activation. A single image or video insert can be open. Each new insert replaces the previous one. Inspect `viewer.insertMedia` for its video handle. Customize the control text with `labels.play`, `labels.pause` and `labels.close`.

An overlay suspends the scene video and camera input. Normal close or Escape returns focus and the saved view, and resumes a previously playing video. Independent soundtracks keep their own playback state. A world insert remains in the panorama while the camera moves. Set width and optional height in degrees between 0 and 180, exclusive. Omit height to preserve the source aspect ratio. A scene change disposes the insert.

## Sound

```ts
const {audio} = viewer
document.querySelector('#sound')!.addEventListener('click',async()=>{
  try {
    await audio.unlock()
    audio.setLanguage('en')
    const track = audio.getTrack('guide') ?? audio.addTrack({
      id:'guide', kind:'narration', language:'en', source:'guide.wav', offset:.5
    })
    await track.play()
  } catch (error) { console.warn(error) }
})
```

Tracks start paused. IDs are unique until removal. Add scene tracks after the scene commits. `scope:'tour'` persists across navigation. Use `audio.removeTrack(id)` to stop and release a track. Track controls match video controls, with `fadeTo(level, seconds)` for a linear gain ramp. Offset sets the initial playhead in seconds. Replay and native looping start at zero.

Master `audio.setMuted()` and `audio.setVolume()` cover independent tracks and native video sound. Levels use a linear 0–1 scale. Native video volume depends on platform support. Keeping video on its native audio path avoids silent WebM output through Web Audio on some WebKit builds. For separate tracks use Web Audio compatible sources such as PCM WAV. Call `unlock()` from a user action and handle promise rejection. A missing track leaves navigation available.

`narration` reduces `music` and `ambience` to 25% over 0.2 seconds by default. Configure the multiplier and ramp with `audio.setDucking(.3,.15)`. The last active audible voice releases ducking on pause, end, removal or failure. Effects and source videos retain their levels. Optional track `direction:{lng,lat}` pans in stereo relative to the horizontal camera heading. Use `setLanguage(tag)` to pause other tagged voices, then play the desired track. Untagged voices remain available. Pass null to clear the selection.

## Events on viewer.canvas

| Event | Meaning |
| --- | --- |
| `mediaReady` | The image, poster or video frame can be shown. A poster and a subsequent video can each fire this event. |
| `mediaChange` | Check `detail.event` for loadedmetadata, durationchange, play, playing, waiting, pause, seeking, seeked, timeupdate, loopchange and volumechange. |
| `mediaEnded` | Playback reached the end without looping. |
| `mediaBlocked` | Playback requires a gesture, mixer unlock or a different language selection. |
| `mediaError` | A committed source, insert or independent track failed. Initial scene failures use `panoError`. |
| `insertChanged` | The state is opening, ready or closed, with scene ID, placement and source. |

Use `detail.role` to distinguish scene, insert and track. Media events include `sceneId`, `source`, `playback` and the track `id` or `error` when applicable. See [the type declarations](../index.d.ts) for `MediaEventMap` and [browser checks](../tests/media.mjs) for a complete lifecycle.
