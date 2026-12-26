# Avansel Viewer

A JavaScript viewer for 360° photographs and virtual tours. Start with an equirectangular JPEG, add clickable points and regions, or load large panoramas as tiled cube faces. Built with Three.js and distributed as an ES module with TypeScript declarations.

[Live viewer](https://avansel.github.io/) · [Documentation](https://avansel.github.io/documentation/) · [Examples](https://avansel.github.io/examples/) · [Releases](https://github.com/avansel/viewer/releases)

## Interactive examples

| Demo | Try it |
| --- | --- |
| [Virtual tour](https://avansel.github.io/examples/tour/) | Travel between scenes with a button or a highlighted region. |
| [Hotspots](https://avansel.github.io/examples/hotspots/) | Select a point to learn about a feature in the park. |
| [Polygons](https://avansel.github.io/examples/polygons/) | Select a region and drag the view to see how it follows the landscape. |
| [Single panorama](https://avansel.github.io/examples/sphere/) | Look around a 2:1 equirectangular photograph. |
| [Multiresolution image](https://avansel.github.io/examples/multires-1/) | Zoom into a photograph with five resolution levels. |
| [Calibration cube](https://avansel.github.io/examples/multires-2/) | Jump to level 16 and inspect the tile coordinates. |

## Quick start

Install the [0.3.3 release](https://github.com/avansel/viewer/releases/tag/v0.3.3) from GitHub.

```sh
npm install https://github.com/avansel/viewer/releases/download/v0.3.3/avansel-0.3.3.tgz
```

Give the container a height. The viewer resizes with its container.

```html
<div id="pano" style="height: 480px"></div>
```

```js
import { Avansel } from 'avansel'

const viewer = new Avansel(document.querySelector('#pano'))
viewer.sphere('/images/overlook.jpg').start()
```

For a page without a bundler, use the [standalone browser example](https://avansel.github.io/documentation/#start-here). Use a browser with WebGL. When hosting images on a different origin, enable CORS for your site.

## Camera and input

Drag to rotate. Release the mouse while moving to coast, or hold it still for 300 ms before releasing to stop. Press again or zoom with the wheel to interrupt the glide. Call `withTween(false)` to disable mouse inertia and interpolation. Touch panning and pinch zoom still respond directly.

```js
viewer.setView({ lat: 10, lng: 135, fov: 65 })
const saved = viewer.getView()
viewer.setView({ lng: 350 }, true) // animate while running

viewer.canvas.addEventListener('panoClick', ({ detail }) => {
  const ray = viewer.screenToView(detail.clientX, detail.clientY)
  console.log(ray.lat, ray.lng, ray.x, ray.y, ray.z)
  console.log(viewer.viewToScreen(ray)) // x, y and visible
})
```

Angles are in degrees. Positive latitude looks up. Longitude 90 faces the front cube face and 180 faces right. The field of view is vertical. Screen positions use viewport pixels. Use `sphere(url, { align: 'center' })` to match the JPEG center to the front face of the converter below. The default orientation preserves older tours. Use `yawOffset` for a different conversion convention.

## Tours, hotspots and polygons

```js
viewer.setScenes([
  {
    id: 'canyon', type: 'sphere', source: '/images/overlook.jpg',
    hotspots: [
      { id: 'go', label: 'Visit the park', lat: 9, lng: 90, target: 'park' }
    ],
    polygons: [{
      id: 'river', label: 'Go to the park', target: 'park',
      vertices: [
        { lat: -11, lng: 65 }, { lat: -5, lng: 87 }, { lat: -3.5, lng: 101 },
        { lat: -6, lng: 98 }, { lat: -8, lng: 103 }, { lat: -11, lng: 96 }
      ]
    }]
  },
  {
    id: 'park', type: 'sphere', source: '/images/park.jpg',
    view: { lat: 0, lng: 90, fov: 70 },
    hotspots: [
      { id: 'back', label: 'Back to the canyon', lat: 0, lng: 90, target: 'canyon' }
    ]
  }
], 'canyon')
```

Call `goToScene(id)` to switch scenes and `getSceneId()` to read the displayed one. A sphere accepts `options`. A tiled scene uses `type: 'multires'`, `levels` and a tile source.

| Active scene | Add | Edit | Remove |
| --- | --- | --- | --- |
| Point | `addHotspot(marker)` | `updateHotspot(id, changes)` | `removeHotspot(id)` |
| Region | `addPolygon(area)` | `updatePolygon(id, changes)` | `removePolygon(id)` |

A point takes an ID, label, latitude and longitude. A polygon takes an ID, label and at least three ordered vertices bounding a simple region within one hemisphere. Edges follow short arcs across longitude zero. A target scene ID is optional. For persistent edits, also update your scene definitions.

Style buttons with `.avansel-hotspot` and regions with `.avansel-polygon`. Enter and Space activate focused controls. Call `event.preventDefault()` in a `hotspotClick` or `polygonClick` handler to intercept navigation.

## Convert a panorama locally

Use a 2:1 equirectangular JPEG, Node.js, FFmpeg with the v360 filter and ImageMagick 7. Choose a new output directory.

```sh
node node_modules/avansel/examples/convert.mjs input.jpg tiles
```

The [script](examples/convert.mjs) generates 30 JPEGs. Serve them at `/tiles/`. Faces are front, right, back, left, up and down. Each has a base tile and four detail tiles in row-major order.

```js
viewer.multires([
  { tileSize: 512, size: 512, fallback: true },
  { tileSize: 512, size: 1024 }
], () => (side, level, x, y) => {
  const face = 'frblud'.indexOf(side)
  return level === 0
    ? `/tiles/base-${face}.jpg`
    : `/tiles/level-${face}-${x + 2*y}.jpg`
}).start()
```

Levels, columns and rows start at zero. Supply up to 16 increasing face sizes. Keep the fallback level small, up to 8 × 8 tiles per face. See [tile formats](https://avansel.github.io/documentation/#multires) and the [calibration generator](https://tiles.grinev.studio/).

## Events and cleanup

Subscribe on `viewer.canvas` before loading. A pending replacement keeps the current scene visible. A newer request cancels the previous pending request.

| Event | Detail |
| --- | --- |
| `panoLoad` | First frame of a sphere or complete fallback cube. |
| `panoDetail` | Visible detail tiles are ready. May repeat after movement. |
| `panoError` | Failed URL and `fatal` flag. A failed detail tile leaves the fallback visible. |
| `cameraMove`, `fovChanged` | Latitude and longitude, or vertical field of view. |
| `panoClick` | Pointer event for a click or tap without dragging. |
| `hotspotClick`, `polygonClick` | Object ID, optional target and scene ID. |
| `sceneChanged` | Previous and current scene IDs after navigation. |

Load, detail and error events include `detail.requestId` and `detail.sceneId`. Use `retry()` to repeat the latest request. Call `stop()` to pause rendering and `start()` to resume. Call `destroy()` when unmounting to release listeners, images, textures and the renderer.

## Development

With Node.js 24 installed, run the following from the repository root.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium webkit
npm run test:browser
npm start
```

Open [the local demo](http://127.0.0.1:3000). The four panels use locally generated fixtures. Use `npm run dev` to rebuild on changes.

## Project

[Changelog](CHANGELOG.md) · [Issues](https://github.com/avansel/viewer/issues) · [Discussions](https://github.com/avansel/viewer/discussions) · [MIT license](LICENSE)

Partners include [Avansel](https://www.avansel.com/) and [Grinev Studio](https://grinev.studio/). For private security reports, email [Roman Grinev](mailto:roman@grinev.studio).
