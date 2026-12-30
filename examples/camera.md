# Directing the viewer

Run the [timeline sample](http://127.0.0.1:3000/examples/timeline.html). Play **Short video**, drag away, then press **Return to guide**. The voice keeps its own place.

Set `timeline.camera` on a scene. All times are scene seconds. Start at zero and leave a positive interval between the end of a hold and the next frame. The last pose stays in place until the visitor takes over.

```ts
import type { CameraTrack } from 'avansel'

const camera: CameraTrack = {
  mode: 'guided', returnDuration: 1,
  keyframes: [
    {time: 0, lng: 350, lat: 4, fov: 72, hold: 1},
    {time: 4, lng: 12, lat: -18, fov: 48, easing: 'easeInOutSine'}
  ]
}
```

- Angles use local degrees. Increasing longitude turns right. Latitude is positive up from the horizon. FOV is vertical and respects scene limits. The default takes the shortest arc through zero. Use `longitude:'direct'` on the destination and unwrapped values such as 370 to control the direction or add turns.
- Flat photos and videos use frames like `{time:0,x:0.2,y:0.5,zoom:1.4}`. Alignment runs from left/top (0) to right/bottom (1). Zoom starts at 1 relative to the fitted image.
- A named easing applies on arrival, defaulting to easeInOutSine. Hold is measured in seconds after arrival.
- Guided mode hands control to the visitor on press or wheel. Scripted mode ignores those gestures. Free mode leaves the camera alone. Hosts can call `viewer.timeline?.camera?.freeLook()` and `returnToGuide(seconds)`. The return blends into the moving path at the current time. Pause freezes a return. A seek while returning samples the exact pose. Returning while paused previews that pose immediately.
- While following, hover, gyro input and automatic rotation yield to the path. Transitions suspend playback. Reduced motion starts in free mode and a requested recenter shows a single frame. The end releases the view. Replay resets the configured mode.
- Listen on the canvas for `guideChange` and `guideInterrupted` or read `mode` and `returning`. A scene without a path has no guide camera.
