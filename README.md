# Avansel Viewer

A JavaScript viewer for interactive photos, video, 360° panoramas and virtual tours. Start with an equirectangular JPEG, add clickable points and regions, or load large panoramas as tiled cube faces. Built with Three.js and distributed as an ES module with TypeScript declarations.

[Live viewer](https://avansel.github.io/) · [Documentation](https://avansel.github.io/documentation/) · [Examples](https://avansel.github.io/examples/) · [Releases](https://github.com/avansel/viewer/releases)

[API reference](https://avansel.github.io/api/) · [Gyroscope](https://avansel.github.io/examples/gyroscope/) · [Navigation and transitions](https://avansel.github.io/examples/navigation/) · [Auto-rotate](https://avansel.github.io/examples/auto-rotate/) · [Tween animations](https://avansel.github.io/examples/tweens/)

## Guided tours in 0.13.0

[Take a guided walk in Poznań](https://avansel.github.io/examples/guided-tour/) or [try continuous playback](https://avansel.github.io/examples/continuous/). Drag to explore during narration. Choose **Return to guide** to rejoin the camera at the current time.

Use a [scene timeline](examples/timeline.md) to synchronize clips, audio, [camera moves](examples/camera.md), [subtitles and landmarks](examples/captions.md). Build an [ordered route](examples/route.md) with manual waits or automatic transitions. Mount the [optional toolbar](examples/controls.md) or [connect your own buttons](https://avansel.github.io/examples/custom-controls/). See the [guided tour tutorial](https://avansel.github.io/documentation/#guided-tours).

## Multimedia

[Read the media guide](https://avansel.github.io/documentation/#media). Add [photos](https://avansel.github.io/examples/photo/), [tiled images](https://avansel.github.io/examples/large-photo/), [video](https://avansel.github.io/examples/video/) and [360° video](https://avansel.github.io/examples/video360/) to the same scene catalog. Try [media inserts](https://avansel.github.io/examples/media-inserts/) and [audio mixing](https://avansel.github.io/examples/audio/). Playback starts on a user action. The host controls navigation.

## Walk through Poznań

[Open the four-scene example](https://avansel.github.io/examples/tour/) or [start on Plac Wolności](https://avansel.com/t/dd1b0fed-297b-5253-b3b4-03cd2fad01ec?scene=01a2b9a8-9f6b-7595-b470-967050b0550a&lang=en) in the published tour. Select **Fontanna Wolności** on the wooden walkway. Turn around after the step to see the way back. [Compare arrival modes](https://avansel.github.io/examples/navigation/) and [run the two-scene HTML example](https://avansel.github.io/documentation/#navigation).

[![Plac Wolności and the fountain walkway in Poznań](https://avansel.github.io/assets/previews/square.jpg)](https://avansel.github.io/examples/navigation/)

For Studio instructions without JavaScript, see [English](https://avansel.com/en/help) · [Русский](https://avansel.com/ru/help). Photographs © Roman Grinev. Use your own photographs in your project.

## Quick start

Install the [0.13.0 release](https://github.com/avansel/viewer/releases/tag/v0.13.0) from GitHub.

```sh
npm install https://github.com/avansel/viewer/releases/download/v0.13.0/avansel-0.13.0.tgz
```

Give the container a height. The viewer resizes with its container.

```html
<div id="pano" style="height: 480px"></div>
```

```js
import { Avansel } from 'avansel'

const viewer = new Avansel(document.querySelector('#pano'))
viewer.setView({ lat: 5, lng: 273.5, fov: 71 })
  .sphere('https://avansel.github.io/assets/images/poznan/avenue.jpg', { minFov: 12 })
  .start()
```

A smaller vertical field of view means a closer look. Set `minFov` to give phones, wide screens and embeds the same zoom limit. Leave it out for the automatic limit based on the image and the canvas width. Use `viewer.multires(levels, source, {minFov:12})` or `options:{minFov:12}` on a tiled scene to keep that same limit. Without this option the tiled viewer uses the largest level and the canvas height. The same vertical angle can show more of the scene on the sides of a wide screen.

See the [quick start for browsers](https://avansel.github.io/documentation/#start-here), [mouse modes](https://avansel.github.io/documentation/#mouse) and [release checklist](CONTRIBUTING.md).

### Show a partial panorama

[Try a cropped scene from Poznań](https://avansel.github.io/examples/partial/). For a 180° crop centred on the equator, use the following call in place of the full sphere above.

```js
const coverage = { projection: 'sphere', hfov: 180, center: 180, top: 45, bottom: -45 }
viewer.setView({lat: 0, lng: 180, fov: 60})
  .sphere('crop.jpg', { coverage, minFov: 12 })
  .start()
```

Angles are in degrees. `center` is the longitude at the image midpoint, measured from the seam. Only `hfov: 360` wraps. For a cylindrical photograph use `projection: 'cylinder'` with the actual edge latitudes, within ±89.9°. The vertical image coordinate then follows the tangent of latitude. The camera fits the entire visible frame inside the photograph.

Set the same `options.coverage` on a tour scene or pass it to `multires`. For the latter, split each native rectangular level into tiles from the top left. Each level has `size` (its width), `height` and `tileSize` in pixels. The resolver receives face `f` for this single grid. Omit coverage for a conventional six-face cube.

### Pair two hotspots

With the viewer above, replace the single sphere with two scenes. The angles are local to each panorama. Match each marker to the return marker in the other scene.

```js
const images = 'https://avansel.github.io/assets/images/poznan/'
viewer.setScenes([
  { id:'square', type:'sphere', options:{minFov:12}, source:images+'square.jpg', northLng:83.1,
    view:{lat:6,lng:174,fov:70},
    hotspots:[{id:'path', label:'Fontanna Wolności', target:'fountain',
      lat:-2.38, lng:173.12, reverseHotspotId:'return'}] },
  { id:'fountain', type:'sphere', options:{minFov:12}, source:images+'fountain.jpg', northLng:123.1,
    view:{lat:9,lng:223,fov:88},
    hotspots:[{id:'return', label:'Plac Wolności', target:'square',
      lat:-5.01, lng:33.08, reverseHotspotId:'path'}] }
], {
  navigation: 'walkthrough',
  transition: { type: 'walk-in', duration: 0.9 }
}).start()
```

`walkthrough` points the camera 180° away from the return marker. In this example the arrival longitude is 33.08° + 180° = 213.08°. The separate `walk-in` setting animates the step. For the more distant Stary Rynek the [full scene list](https://github.com/avansel/avansel.github.io/blob/main/source/_assets/js/poznan.js) uses a 0.6 second crossfade. The sample reference angles align the walkway approximately. They are optional for a paired walk.

## Development

With Node.js 24 installed, run the following from the repository root.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium firefox webkit
npm run test:browser
npm start
```

On headless Linux, run `xvfb-run -a npm run test:browser` with `LIBGL_ALWAYS_SOFTWARE=1` so Firefox has a display for WebGL.

Open [the local demo](http://127.0.0.1:3000). The four panels use locally generated fixtures. Use `npm run dev` to rebuild on changes.

Try the [scene timeline](http://127.0.0.1:3000/examples/timeline.html) after starting the development server. The [timeline guide](examples/timeline.md) covers source cuts, audio, timed inserts, events and the interactive hold at scene end.

In the local build, explore [camera keyframes](examples/camera.md), [captions and directional labels](examples/captions.md), [ordered routes](examples/route.md) and [optional playback controls](examples/controls.md). Compare the [standard toolbar](http://127.0.0.1:3000/examples/route.html?controls) with [two external buttons](http://127.0.0.1:3000/examples/route.html).

## Project

[Changelog](CHANGELOG.md) · [Issues](https://github.com/avansel/viewer/issues) · [Discussions](https://github.com/avansel/viewer/discussions) · [MIT license](LICENSE)

Partners include [Avansel](https://www.avansel.com/) and [Grinev Studio](https://grinev.studio/). For private security reports, email [Roman Grinev](mailto:roman@grinev.studio).

## Mouse hover

Try [mouse hover on a panorama](https://avansel.github.io/examples/mouse-hover/).
Use `viewer.setMouseHover({enabled:true, maxAngle:2, smoothing:0.18})` for a small
camera turn towards the pointer. The image moves in the opposite direction.
The offset is temporary and excluded from `getView()`. It is off by default
and respects reduced motion. Use `viewer.setMouseHover(false)` to disable it.
