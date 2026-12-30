import type { FlatOptions, Framing, MediaInsert, PlaybackOptions, VideoOptions } from '../../../../index'

export function level(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('Expected a level from 0 to 1')
  return value
}

export function time(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Expected nonnegative seconds')
  return value
}

export function playbackOptions(options: PlaybackOptions) {
  if (options.volume !== undefined) level(options.volume)
  for (const flag of [options.muted, options.loop]) {
    if (flag !== undefined && typeof flag !== 'boolean') throw new TypeError('Invalid playback flag')
  }
}

export function videoOptions(options: VideoOptions) {
  playbackOptions(options)
  if (options.defer !== undefined && typeof options.defer !== 'boolean') throw new TypeError('Invalid defer flag')
  if ((options.poster !== undefined || options.defer) && !(typeof options.poster === 'string' && options.poster.trim()))
    throw new TypeError('A poster URL is required for deferred video')
}

export function copyInsert(input: MediaInsert): MediaInsert {
  if (!input || !['image','video'].includes(input.type) || typeof input.source !== 'string' ||
      !input.source.trim() || typeof input.label !== 'string' || !input.label.trim())
    throw new TypeError('Expected a media insert with a source and label')
  if (input.placement === 'world') {
    if (!Number.isFinite(input.lng) || !Number.isFinite(input.lat) || Math.abs(input.lat) > 90 ||
        ![input.width, input.height ?? input.width].every(n => Number.isFinite(n) && n > 0 && n < 180))
      throw new RangeError('Expected direction and angular size in (0, 180) degrees')
  } else if (input.placement !== 'overlay') throw new TypeError('Expected overlay or world placement')
  const labels = {...input.labels}
  if (Object.values(labels).some(label=>typeof label !== 'string' || !label.trim()))
    throw new TypeError('Expected nonempty control labels')
  if (input.type === 'image') return {...input,labels}
  videoOptions(input.options ?? {})
  return {...input,labels,options:{...input.options}}
}

export function framing({fit = 'contain', x = .5, y = .5, zoom = 1, maxZoom}: FlatOptions) {
  if (fit !== 'contain' && fit !== 'cover') throw new RangeError('Expected contain or cover')
  if (!Number.isFinite(zoom) || zoom < 1) throw new RangeError('Expected zoom of at least 1')
  if (maxZoom !== undefined && (!Number.isFinite(maxZoom) || maxZoom < 1))
    throw new RangeError('Expected maxZoom of at least 1')
  return {fit, x:level(x), y:level(y), zoom}
}

// Clip coordinates, where +Y points up and normalized frame alignment starts at the top left.
export function fitFrame(frame: Required<Framing>, mediaAspect: number, viewportAspect: number) {
  const ratio = mediaAspect / viewportAspect
  const widthFirst = frame.fit === 'contain' ? ratio >= 1 : ratio < 1
  const w = (widthFirst ? 1 : ratio) * frame.zoom
  const h = (widthFirst ? 1 / ratio : 1) * frame.zoom
  return {w, h, x:(1-w)*(2*frame.x-1), y:(1-h)*(1-2*frame.y)}
}
