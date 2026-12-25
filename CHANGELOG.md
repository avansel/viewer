# Changelog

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
