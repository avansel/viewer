# Ordered playback

Run the [two-button tour](http://127.0.0.1:3000/examples/route.html) or the [same stops in continuous mode](http://127.0.0.1:3000/examples/route.html?auto). Both use external buttons. No viewer controls are mounted by default.

```ts
viewer.setRoute(scenes, {
  policy: 'manual',
  steps: [
    {id:'arrival', sceneId:'lake', title:'Arrival'},
    {id:'walk', sceneId:'ridge', advance:'auto'},
    {id:'return', sceneId:'lake', title:'Look back'}
  ]
}, {transition:'crossfade'})
const route=viewer.route!
start.onclick=()=>route.play().catch(console.warn)
back.onclick=()=>route.previous()
next.onclick=()=>route.next()
viewer.canvas.addEventListener('routeChange',({detail})=>{
  next.disabled=!detail.canNext || detail.state==='loading'
})
```

Each scene in the route needs a timeline. Step IDs are unique and may revisit the same scene. The first stop starts paused. A manual stop waits indefinitely. An automatic step advances once during playback. The final view stays open. A looped source has no effect on navigation. Use `setPolicy('auto')` to opt in, with optional `advance` overrides. Changing policy during a wait leaves the current stop open.

`route.snapshot`, `routeChange` and `routeTime` expose the index, count, state, available actions, local time and global time. Indices start at zero. Manual waits add no time to the global duration. Use `seek(seconds)` for the current step and `seekGlobal(seconds)` across the sequence. A seek at a step boundary selects the next step. Seeking while paused preserves pause.

`play()` starts or resumes, advances from a wait and restarts from the finish. `pause()` cancels pending playback. `replay()` repeats only this step. Use `goTo(stepId, play)` to jump or skip a failed stop. Back and Next start playback. A newer jump supersedes any pending load. A load error keeps the previous view and exposes the error state. Use `viewer.retry()` or jump elsewhere. Playback failures also emit `timelineError`.

Store the plain object from `save()` wherever the host prefers. Use `resume(bookmark, false)` for a paused preview or omit false to play. Direct scene navigation by a hotspot pauses at the first matching step. Off-route destinations enter free exploration with no automatic next step. Use a saved bookmark to return. Calling `setScenes` removes the route.
