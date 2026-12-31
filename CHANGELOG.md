# Changelog

## 0.13.1

- Keep directional labels readable near both edges of a panorama. A label shifts inward as its anchor approaches the edge and disappears when its anchor leaves the view. Long names wrap at 60% of the viewer width.
- Added a portrait browser test that moves a street name to both edges and back to the center. Try it in the [custom controls example](https://avansel.github.io/examples/custom-controls/).

## 0.13.0

- Synchronize source cuts, voice tracks, ambient sound and timed inserts on a seekable scene clock. Keep the last frame interactive while narration continues.
- Direct panoramic or flat views with camera keyframes. Visitors can explore and return to the current point in the guided movement.
- Display titles, directional labels and subtitles. Choose caption and narration languages independently.
- Use ordered stops with manual waits, automatic playback, chapter selection and saved positions. Mount an optional toolbar or provide your own controls. Existing scenes retain their defaults.
- Try the [guided tour](https://avansel.github.io/examples/guided-tour/) and [continuous sequence](https://avansel.github.io/examples/continuous/). The package includes small working examples and their media fixtures.

## 0.12.0

- Zoom towards the pointer or pinch midpoint on flat photos and video. Share inertia with the panorama controls, animate panning and zoom, and load rectangular tile pyramids for large photographs.
- Mix flat photos, standard video and mono 360° video with existing photo panoramas and tiled scenes. Drive each clip through its playback handle and events.
- Open a photo or video in a dialog or place a screen inside a panorama. Choose a hotspot action or a host command.
- Play independent scene and tour audio tracks with fades, language selection, stereo direction, background ducking and master volume. See the [media guide](https://avansel.github.io/documentation/#media).

## 0.11.0

- Add optional spherical and cylindrical image bounds for cropped JPEGs. The visible frame stays within the photograph through zoom, pointer movement, resize and scene changes.
- Load rectangular detail levels from a source grid with an explicit height. The existing full sphere and six-face formats keep their defaults.

## 0.10.1

- Keep visible detail on screen while zooming in or out of a tiled panorama. Pending requests from abandoned levels are cancelled. A failed replacement keeps the previous visible tiles.

## 0.10.0

- Add opt-in [mouse hover](https://avansel.github.io/examples/mouse-hover/) with adjustable angle and smoothing. The subtle movement respects reduced motion, tracks hotspots and leaves saved views unchanged.

## 0.9.0

- Set `minFov` on tiled scenes or as an option to `multires` to keep the same zoom when moving between spheres and tiled panoramas. The default still depends on the largest face and the canvas height.
- Validate tiled limits before a scene transition and keep a snapshot of each limit for retries.

## 0.8.0

- Set an optional `minFov` in degrees for a sphere or a tour scene to keep a saved zoom level across screen sizes. Omit it to keep the automatic limit. Tiled panoramas retain their existing zoom rules.
- Validate the limit and copy sphere options before loading a photograph or replacing a tour. See the [camera example](https://avansel.github.io/documentation/#zoom).

## 0.7.0

- Use the latest valid device orientation directly on the next rendered frame. Calibration uses the first sample even when several arrive before rendering. Call `enableGyroscope({smoothing: 0.085})` to restore the previous filter.
- Synchronize both panoramas in walk-in transitions, including off-center links. Control duration and speed, or set outgoing and incoming zoom separately. The destination settles at its authored field of view.
- Keep existing instant switches, crossfade and fly-in. The walk-in default duration is now 1.2 seconds. See [motion input](https://avansel.github.io/examples/gyroscope/) and [scene transitions](https://avansel.github.io/examples/navigation/).

## 0.6.0

- Opt into relative gyroscope control with permission handling, recentering, smoothing and manual fallback.
- Set scene headings, preserve the viewing direction, follow reciprocal links or specify a custom arrival.
- Choose a crossfade, walk-in or radial fly-in transition per tour or link. Honor reduced motion and interrupt on manual input.
- Existing tours still use the destination view and switch immediately. Sensors are disabled by default.
- Explore the [public API reference](https://avansel.github.io/api/) and [interactive examples](https://avansel.github.io/examples/).

## 0.5.0

- Add optional continuous panorama rotation with adjustable speed, direction, easing, delay and idle resume.
- Let manual input and camera animations take control immediately. Respect reduced motion and suspend motion while hidden.
- Support pause, resume, graceful stop and restart across scene loads. Expose typed controls and rotation status.

## 0.4.0

- Choose classic mouse smoothing from 0.3.2 or the default inertia mode with `setMouseMode('classic' | 'inertia')`.
- Add typed scalar and numeric record tweens with 13 easing presets, custom interpolation and independent target channels.
- Animate camera views with explicit timing and direction. Start from the visible view, stop residual mouse inertia and let manual input interrupt the camera.
- Cover animation, hotspot projection, scene changes and input in Chromium, Firefox and WebKit.

## 0.3.3

- Track the grabbed panorama point during mouse drags and coast in the final direction on release.
- Preserve momentum when the browser drops pointer capture just before confirming mouse release. Cancelled gestures and deliberate holds stay still.
- Stop coasting on a new gesture, wheel zoom, view change, focus loss or stop(). Keep touch and pen input direct and respect withTween(false).

## 0.3.2

- Cancel an active drag if a context menu interrupts it. Keep normal right-click behavior when idle.
- Test a two-button drag, release outside the canvas and the next drag in Chromium and WebKit.

## 0.3.1

- Refresh the getting started guide and link directly to live examples of tours, hotspots and polygons.
- Update partner links and remove obsolete funding metadata. The viewer runtime is unchanged.

## 0.3.0

- Draw interactive spherical polygons with clipping across the longitude seam and viewport edges. Support touch, mouse and keyboard navigation.
- Include TypeScript declarations, a local JPEG-to-cube converter and regression tests for pinch and level 16.
- Clamp the field of view when replacing a deeply zoomed panorama with a lower-resolution one.

## 0.2.0

- Add tours with validated destinations, per-scene views and keyboard-accessible hotspots.
- Support bidirectional sphere and tiled-scene navigation, cancellation, retry and rollback on failed loads.

## 0.1.0

- Add getView(), setView(), screenToView(), viewToScreen(), retry() and request-scoped load, detail and error events.
- Support center-aligned JPEGs and yaw offsets without rotating legacy projects.

## 0.0.18

- Correct case-sensitive imports and validate the build on Linux.
- Use Pointer Events with capture and cancellation for dragging, taps and pinch. Support standard wheel events, panel resizing and tween changes across the yaw seam.
- Select visible tiles by clipping cube faces to the current frustum. Keep full precision through level 16 and release obsolete textures.
- Stage replacements until a sphere or fallback cube is ready, keep the previous view on failure, and add destroy() for unmounting.
- Generate demo fixtures locally, test real browser input and remove the retired conversion link.
