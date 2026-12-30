# Route controls and host integration

The viewer is headless by default. Run the [optional toolbar](http://127.0.0.1:3000/examples/route.html?controls) and the [external navigation sample](http://127.0.0.1:3000/examples/route.html) against the same JSON.

```ts
viewer.setRoute(scenes, plan)
const ui = viewer.mountControls({autoHide: 3})
// ui.hide(), ui.show() or ui.destroy()
```

The toolbar belongs to this route. Replacing the route or calling setScenes removes it. Set autoHide to zero to keep the controls visible. The default delay is three seconds of playing time. Pauses, waits, errors and keyboard focus keep essential actions available. The CSS property `--avansel-accent` on the container sets the accent. Choose a light color against the dark toolbar.

Focus the viewing area before using shortcuts. Space toggles playback or repeats a completed step. Left and right seek five seconds. N and P move between steps. G switches camera guidance, C toggles captions, M toggles sound and F requests fullscreen. Native controls keep their keyboard behavior. Fullscreen is offered when the browser supports the standard Fullscreen API and the frame has permission. Give the iframe a title and include `allow="fullscreen"` and `allowfullscreen`. A denied request leaves the controls usable.

For your own toolbar, skip mountControls. Subscribe to `routeChange` and `routeTime`. Bind your primary action to `viewer.route.next()` and the adjacent Back button to `previous()`. Show the actions indicated by `snapshot.canNext`, `canPrevious` and `waiting`. Render a restart action when state is finished. On error offer retry or jump to another chapter. Call play from a button after blocked playback. Use the [route commands](route.md), `viewer.audio`, `viewer.captions` and `viewer.timeline?.camera` for all other actions. Give icon-only buttons meaningful accessible names. Reserve the height of the custom bar using `--avansel-safe-bottom` on the viewer container.
