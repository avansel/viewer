# Timed text

The [local example](http://127.0.0.1:3000/examples/timeline.html) pairs a caption with an anchored label. Put any of these entries in `timeline.cues` with a unique ID. Use plain text and newline characters. Markup is displayed literally.

```json
[
  {"id":"opening","type":"title","start":0,"end":2,"text":"A morning walk","fadeOut":0.3},
  {"id":"where","type":"description","start":0,"end":2,"text":"Day two"},
  {"id":"hill","type":"label","start":2,"end":4,"lng":120,"lat":15,"text":"North ridge"},
  {"id":"sub","type":"caption","language":"en","start":1,"end":4,"text":"Look beyond the ridge.\nThere is the lake.","fadeIn":0.2}
]
```

Fades and cue bounds use seconds. The start is inclusive. The end is exclusive. Flat media accepts all types except directional labels.

Labels follow their direction as the camera moves. Near either side of the viewport, the label shifts inward to stay readable. Long names wrap at 60% of the viewer width. The viewer hides a label when its direction leaves the frame or when it would overlap a hotspot, another label or a reserved area.

Captions start enabled. Set `timeline.captionLanguage` to a language present in that scene or omit it to use the first track. `viewer.captions.setLanguage('en')` keeps the choice across scenes when available. Pass null to reset. `viewer.captions.setEnabled(false)` hides subtitles while leaving titles and labels intact. Select narration separately with `viewer.audio.setLanguage('ru')`. Muting audio keeps the subtitles readable.

Use the container CSS properties `--avansel-safe-top` and `--avansel-safe-bottom` to reserve host toolbar space. Subtitles are a polite live region. Provide concise alternatives for silent viewing. Listen to `captionChange` for preferences and `textChange` for visible cues, including changes during a paused drag.
