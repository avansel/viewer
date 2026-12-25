# Avansel Viewer

Avansel Viewer is an open source JavaScript panorama viewer built on top of Three.js.

View a single equirectangular JPEG or a tiled cube. Connect scenes with accessible hotspots and polygon regions. Avansel handles mouse, wheel, touch, pinch, camera animation and container resizing.

- [16-level calibration cube](https://avansel.github.io/examples/multires-2/)
- [Tour with hotspots and polygons](https://avansel.github.io/examples/tour/)
- [Release notes](CHANGELOG.md)

## Installation

```bash
npm install https://github.com/avansel/viewer/releases/download/v0.3.0/avansel-0.3.0.tgz
```

## Quick start

### HTML

```html
<div id="pano" style="width: 100%; height: 400px;"></div>
```

### JavaScript

```javascript
import { Avansel } from "avansel"

new Avansel(document.querySelector("#pano"))
  .sphere("/assets/pano.jpg")
  .start()
```

## Public API

### `new Avansel(container)`

Creates a viewer instance inside the provided DOM element.

- `container`: target HTML element that will receive the renderer canvas

### `sphere(source)`

Loads a single equirectangular panorama texture on an inverted sphere.

- `source`: URL to the panorama image

Returns the current viewer instance.

### `multires(levels, source)`

Loads a multiresolution tiled panorama rendered as cube faces.

- `levels`: array of level definitions
- `source`: tile URL source, typically a function that receives tile coordinates

Returns the current viewer instance.

### `withTween(enabled)`

Enables or disables smooth interpolation for camera movement and zoom.

- `enabled`: boolean

Returns the current viewer instance.

### `start()`

Starts the render loop.

Returns the current viewer instance.

### `stop()`

Pauses rendering. Use `start()` to resume.

### `destroy()`

Disposes pending images, scene resources, input listeners, resize observers and the renderer, and removes the canvas. Call this when unmounting. Repeated calls are safe.

Repeated calls to `sphere` or `multires` stage a replacement. The current panorama stays visible until the next sphere or the full fallback level is loaded. A newer request cancels the previous pending request. Listen for `panoError` on the canvas for failed URLs. Its detail contains `url` and `fatal`. Failure of a detail tile keeps the base layer visible.

### View and orientation

```js
viewer.setView({ lat: 10, lng: 135, fov: 65 }) // instant
viewer.setView({ lng: 350 }, true) // shortest animated turn while running
const { lat, lng, fov } = viewer.getView()
viewer.canvas.addEventListener('panoClick', ({detail}) => {
  const direction = viewer.screenToView(detail.clientX, detail.clientY)
  console.log(direction, viewer.viewToScreen(direction))
})
```

All angles are degrees. Latitude increases upward. Longitude 90 faces the front cube face and 180 faces right. FOV is vertical. Screen coordinates use client pixels in the viewport. The ray includes normalized x, y and z. The reverse mapping returns x, y and visible.

The default sphere orientation remains compatible with older projects. For a cube whose front face is the center of the JPEG, use `viewer.sphere(url, {align:'center'})`. Add `yawOffset` in degrees for other conversion conventions.

### Tours and hotspots

```js
viewer.setScenes([
  { id:'entry', type:'sphere', source:'/entry.jpg',
    hotspots:[{ id:'forward', label:'Reception', lat:0, lng:90, target:'desk' }] },
  { id:'desk', type:'sphere', source:'/desk.jpg', view:{lng:180},
    hotspots:[{ id:'back', label:'Entrance', lat:0, lng:180, target:'entry' }] }
], 'entry')
```

Call `goToScene(id)` to navigate or `getSceneId()` to read the displayed scene.
A tiled scene uses `type:'multires'`, `levels` and a tile source. A sphere accepts `options`.
Use `addHotspot(marker)`, `updateHotspot(id, changes)` or `removeHotspot(id)` on the active scene. Modify your scene definitions to persist edits across visits.
Style the buttons via `.avansel-hotspot`. Listen to `hotspotClick` on the canvas and call `preventDefault()` to intercept navigation. `sceneChanged` reports the previous and new scene IDs after a successful switch. Failed navigation leaves the previous scene interactive.

### Polygon regions

```js
viewer.addPolygon({
  id: 'gallery', label: 'Visit the gallery', target: 'desk',
  vertices: [
    {lat:10, lng:70}, {lat:10, lng:85},
    {lat:-8, lng:85}, {lat:-8, lng:70}
  ]
})
```

Pass an array of `polygons` in each scene or use `addPolygon`, `updatePolygon(id, changes)` and `removePolygon(id)`.
List the corners of a simple region in order, within a hemisphere. Edges follow short great-circle arcs, including across longitude zero.
Style `.avansel-polygon` with CSS fill and stroke. The canvas emits a cancelable `polygonClick` with `detail.id`, `detail.sceneId` and optional `detail.target`. Use a label for keyboard users. Dragging still rotates the panorama.

## Convert a panorama locally

With Node.js, FFmpeg with the v360 filter and ImageMagick 7 installed, run this command in the repository. Use a 2:1 equirectangular JPEG and a new output directory. The npm package includes the script at `node_modules/avansel/examples/convert.mjs`.

```sh
node examples/convert.mjs input.jpg tiles
```

Serve the resulting 30 JPEGs under `/tiles/`. The six faces are front, right, back, left, up and down. Each detailed face contains four tiles in row-major order. No network upload is needed.

```js
viewer.multires([
  {tileSize:512, size:512, fallback:true},
  {tileSize:512, size:1024}
], () => (side, level, x, y) => {
  const face = 'frblud'.indexOf(side)
  return level === 0 ? `/tiles/base-${face}.jpg` : `/tiles/level-${face}-${x + 2*y}.jpg`
}).start()
```

## Multiresolution format

The multires mode expects an array of level definitions:

```javascript
[
  { tileSize: 476, size: 476, fallback: true },
  { tileSize: 512, size: 952 }
]
```

### Level fields

- `tileSize`: tile size in pixels for that level
- `size`: total panorama face size represented by the level
- `fallback`: optional flag that marks a level as the always-available base layer

### Tile source function

The tile source is usually defined as a function returning a resolver:

```javascript
( ) => (side, level, x, y) => `/tiles/${level}/${side}${y}_${x}.jpg`
```

The resolver receives:

- `side`: cube face name: `f`, `b`, `l`, `r`, `u`, `d`
- `level`: zero-based level index
- `x`: tile x coordinate
- `y`: tile y coordinate

Avansel recalculates the visible faces and tiles when camera position or FOV changes.

## Events

The viewer dispatches custom events from the internal canvas element.

### Panorama events

- `panoLoad` fires after the first frame of a new sphere or complete fallback cube.
- `panoDetail` reports that the current set of visible detail tiles is ready. It can fire again after movement.
- `panoError` includes the failed URL and a fatal flag. Use `viewer.retry()` to request the most recent panorama again.

Each event carries `detail.requestId`. Subscribe before loading. An interrupted request is discarded.

### `cameraMove`

Triggered when camera latitude or longitude changes.

`detail` payload:

```javascript
{ lat, lng }
```

### `fovChanged`

Triggered when field of view changes.

`detail` payload:

```javascript
{ fov }
```

### `panoClick`

Triggered on mouse release or tap without dragging.

`detail` payload:

```javascript
PointerEvent
```

### Event usage

```javascript
const viewer = new Avansel(document.querySelector("#pano"))
  .sphere("/assets/pano.jpg")
  .start()

const canvas = document.querySelector("#pano canvas")

canvas.addEventListener("cameraMove", (event) => {
  console.log(event.detail.lat, event.detail.lng)
})

canvas.addEventListener("fovChanged", (event) => {
  console.log(event.detail.fov)
})

canvas.addEventListener("panoClick", (event) => {
  console.log(event.detail)
})
```

## User interaction

Supported interaction in the current implementation:

- mouse drag to rotate
- touch drag to rotate
- mouse wheel to zoom
- pinch to zoom
- optional tweened movement and zoom

## Development

### Scripts

```bash
npm install
npm run build
npm run dev
npm start
npm test
```

### What the scripts do

- `npm run build`: builds the library and demo bundle with Rollup
- `npm run dev`: runs Rollup in watch mode
- `npm start`: starts the local Express demo server on port `3000`
- `npm test`: runs the Vitest suite

### Local demo

After `npm start`, open:

- `http://127.0.0.1:3000`

The demo page shows:

- 2 sphere panorama examples
- 2 multires panorama examples

## Tests

Use Node.js 24 and run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`.
Install test browsers with `npx playwright install chromium webkit`, then run `npm run test:browser`.
The demo generates its calibration images locally. No separate asset directory or tile service is required.
The [hosted 16-level example](https://avansel.github.io/examples/multires-2/) uses [an on-demand JPEG generator](https://tiles.grinev.studio/).

## Examples

- [Demo / Examples](https://avansel.github.io/examples/)

## Avansel Sponsors

We would like to extend our thanks to the following sponsors for funding Avansel development. If you are interested in becoming a sponsor, please visit the Avansel [Patreon page](https://www.patreon.com/grinev).

## Premium Partners

- [Avansel](https://avansel.com)
- [TrueVirtualTours](https://truevirtualtours.com)
- [Grinev Studio](https://grinev.studio)

## Contributing

Thank you for considering contributing to the Avansel Viewer.

- Star the repository
- [Participate in discussions](https://github.com/avansel/viewer/discussions)
- [Report bugs](https://github.com/avansel/viewer/issues)

## Security Vulnerabilities

If you discover a security vulnerability within Avansel Viewer, please send an e-mail to Roman Grinev via roman@grinev.studio. All security vulnerabilities will be promptly addressed.

## License

Avansel Viewer is open source software licensed under the [MIT license](https://opensource.org/licenses/MIT).
