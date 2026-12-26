# Avansel Viewer

A JavaScript viewer for 360° photographs and virtual tours. Start with an equirectangular JPEG, add clickable points and regions, or load large panoramas as tiled cube faces. Built with Three.js and distributed as an ES module with TypeScript declarations.

[Live viewer](https://avansel.github.io/) · [Documentation](https://avansel.github.io/documentation/) · [Examples](https://avansel.github.io/examples/) · [Releases](https://github.com/avansel/viewer/releases)

[API reference](https://avansel.github.io/api/) · [Gyroscope](https://avansel.github.io/examples/gyroscope/) · [Navigation and transitions](https://avansel.github.io/examples/navigation/) · [Auto-rotate](https://avansel.github.io/examples/auto-rotate/) · [Tween animations](https://avansel.github.io/examples/tweens/)

## Quick start

Install the [0.6.0 release](https://github.com/avansel/viewer/releases/tag/v0.6.0) from GitHub.

```sh
npm install https://github.com/avansel/viewer/releases/download/v0.6.0/avansel-0.6.0.tgz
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

See the [quick start for browsers](https://avansel.github.io/documentation/#start-here), [mouse modes](https://avansel.github.io/documentation/#mouse) and [release checklist](CONTRIBUTING.md).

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
