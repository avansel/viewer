# Drag inertia experiment

**Paused with an unresolved mouse release bug.** In the latest hands-on test, the panorama kept moving after roughly **1 in 10** mouse drags. On most attempts it stopped as soon as the user released the button. The test throw worked reliably. Keep this experiment off the release branch until manual dragging is reliable.

## Reproduce the report

1. Open the park scene. Select preset 2, then set sensitivity to 1.00× and decay to 1000 ms. Selecting a preset resets both sliders.
2. Drag the panorama horizontally with the primary mouse button and release while moving. Repeat ten times at a comfortable speed, including gestures that slow slightly before release.
3. Compare with the test throw using **T**. Record the reported release speed, pause and final travel for each manual attempt. **R** restores the starting view.

The intended behavior is for the point under the mouse to follow it directly at 1.00×. After release, the panorama should coast in the last direction. Holding still for 300 ms before release or pressing again should stop it. The decay setting is the time for speed to drop to 10% of the release speed.

## Where to resume

The prototype uses a 160 ms sample window and fades release speed after a 110 ms pause. Replacing the earlier 85 ms cutoff helped automated gestures in Chromium and WebKit. The user still reported frequent stops after this change. The root cause remains unknown.

The test throw shares the velocity estimator and decay code but bypasses browser pointer delivery. Compare one failed and one successful physical mouse drag in the same browser. Check the event order, button state, capture loss, last movement time, release velocity and first animation frame in [Controls.ts](../../src/Avansel/systems/Controls.ts) and [DragMotion.ts](../../src/Avansel/systems/DragMotion.ts). Confirm the result with the user before choosing a default or shipping.

## Run locally

The lab uses the existing Avansel website assets from a sibling checkout named `docs`. From the Viewer repository root, use the following commands in a fresh workspace. Skip the clone if that checkout is already available.

```sh
git clone https://github.com/avansel/avansel.github.io.git ../docs
git -C ../docs checkout --detach e0ec3e618134e05ef4ffb5367d77bfd7483f9cba
npm ci
npm run build
node examples/motion-lab/server.cjs
```

Open [the local lab](http://127.0.0.1:4178/). Preset 1 uses the released Viewer 0.3.2 behavior. Presets 2, 3 and 4 use direct dragging with 160, 360 and 680 ms decay respectively. The interface is in Russian.

To make an offline copy, run `node examples/motion-lab/standalone.cjs`. It writes `files/Avansel-Motion.html` with the three panoramas embedded.
