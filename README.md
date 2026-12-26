# Avansel Viewer

A JavaScript viewer for 360° photographs and virtual tours. Start with an equirectangular JPEG, add clickable points and regions, or load large panoramas as tiled cube faces. Built with Three.js and distributed as an ES module with TypeScript declarations.

[Live viewer](https://avansel.github.io/) · [Documentation](https://avansel.github.io/documentation/) · [Examples](https://avansel.github.io/examples/) · [Releases](https://github.com/avansel/viewer/releases)

## Interactive examples

| Demo | Try it |
| --- | --- |
| [Auto-rotate](https://avansel.github.io/examples/auto-rotate/) | Set speed, direction and easing. Drag to interrupt, pause or switch scenes. |
| [Tween animations](https://avansel.github.io/examples/tweens/) | Try camera and overlay motion together. |
| [Virtual tour](https://avansel.github.io/examples/tour/) | Travel between scenes with a button or a highlighted region. |
| [Hotspots](https://avansel.github.io/examples/hotspots/) | Select a point to learn about a feature in the park. |
| [Polygons](https://avansel.github.io/examples/polygons/) | Select a region and drag the view to see how it follows the landscape. |
| [Single panorama](https://avansel.github.io/examples/sphere/) | Look around a 2:1 equirectangular photograph. |
| [Multiresolution image](https://avansel.github.io/examples/multires-1/) | Zoom into a photograph with five resolution levels. |
| [Calibration cube](https://avansel.github.io/examples/multires-2/) | Jump to level 16 and inspect the tile coordinates. |

## Quick start

Install the [0.5.0 release](https://github.com/avansel/viewer/releases/tag/v0.5.0) from GitHub.

```sh
npm install https://github.com/avansel/viewer/releases/download/v0.5.0/avansel-0.5.0.tgz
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

Drag to look around. Mouse input follows the pointer at 1×. Release while moving to coast, or hold still for 300 ms before releasing to stop. Speed drops to 10% in 360 ms. Use `withTween(false)` to disable inertia and wheel smoothing. Explicit camera animations still work in either mode.

Use `viewer.setMouseMode('classic')` for the smoothed drag from 0.3.2. Switch back with `viewer.setMouseMode('inertia')`. [Compare both modes in the same panorama](https://avansel.github.io/examples/sphere/).

For a page without a bundler, use the [standalone browser example](https://avansel.github.io/documentation/#start-here). Use a browser with WebGL. When hosting images on a different origin, enable CORS for your site.

See the [documentation](https://avansel.github.io/documentation/) for [animation options](https://avansel.github.io/documentation/#tweens), camera controls, tours, overlays, JPEG conversion, tiled images, events and cleanup.

## Auto-rotate

Automatic rotation is off by default. Enable it with `viewer.setAutoRotate(true)`. After the panorama loads the viewer waits 3 seconds, then eases into a rightward turn over 2 seconds. At 3°/s a full turn takes 120 seconds at steady speed.

```js
viewer.setAutoRotate({
  enabled: true, direction: 'left', speed: 6,
  accelerationEasing: t => t * t, resumeDelay: 5
})
```

Use `viewer.pauseAutoRotate()` and `viewer.resumeAutoRotate()` for a pause button. Call `viewer.stopAutoRotate()` to brake to a stop and `viewer.startAutoRotate()` to restart. Inspect `viewer.getAutoRotate()` for the state and signed velocity. Provide a visible pause control and respect reduced motion. See the [options and examples](https://avansel.github.io/documentation/#auto-rotate).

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

## Project

[Changelog](CHANGELOG.md) · [Issues](https://github.com/avansel/viewer/issues) · [Discussions](https://github.com/avansel/viewer/discussions) · [MIT license](LICENSE)

Partners include [Avansel](https://www.avansel.com/) and [Grinev Studio](https://grinev.studio/). For private security reports, email [Roman Grinev](mailto:roman@grinev.studio).
