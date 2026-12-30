import { LinearFilter, Texture } from 'three'
import type { VideoOptions } from '../../../../index'
import { Transport, type Notify } from './Transport'

// WebKit may report HAVE_ENOUGH_DATA at t=0 with no drawable WebM frame.
// Probe one pixel once. Never overwrite an explicit seek or start playback.
function needsFirstFrame(video: HTMLVideoElement) {
  if (!video.paused || video.currentTime || video.seeking || !video.seekable.length ||
      !Number.isFinite(video.duration) || video.duration < .02) return false
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  ctx.drawImage(video,0,0,1,1,0,0,1,1)
  return !ctx.getImageData(0,0,1,1).data[3]
}

// Three r143's VideoTexture keeps requesting frames after disposal.
// Own the callback here, including on paused seeks and during rapid scene changes.
class FrameTexture extends Texture {
  readonly isVideoTexture = true
  private callback?: number
  constructor(private video: HTMLVideoElement) {
    super(video)
    this.generateMipmaps = false
    this.minFilter = LinearFilter
    this.frame()
  }
  private frame = () => {
    this.needsUpdate = true
    this.callback = this.video.requestVideoFrameCallback?.(this.frame)
  }
  update() {
    if (this.callback === undefined && this.video.readyState >= 2) this.needsUpdate = true
  }
  dispose() {
    if (this.callback !== undefined) this.video.cancelVideoFrameCallback(this.callback)
    super.dispose()
  }
}

export class Visual {
  readonly playback: Transport | null = null
  private image?: HTMLImageElement
  private texture?: Texture
  private listeners = new AbortController()
  width = 0
  height = 0

  constructor(type: 'image' | 'video' | 'video360', source: string, options: VideoOptions,
    private show: (texture: Texture) => void, notify: Notify) {
    if (type !== 'image') {
      const video = document.createElement('video')
      video.playsInline = true
      this.playback = new Transport(video, source, options, notify)
      const {signal} = this.listeners
      const present = () => {
        this.cancelImage()
        this.replace(new FrameTexture(video), video.videoWidth, video.videoHeight)
      }
      video.addEventListener('loadeddata', () => {
        if (!video.videoWidth || !video.videoHeight) {
          notify('error', new Error('Expected a video stream'))
          return
        }
        if (!needsFirstFrame(video)) return present()
        video.addEventListener('seeked', present, {signal,once:true})
        video.currentTime = .01
      }, {signal,once:true})
      video.addEventListener('seeked', () => {
        if (this.texture) this.texture.needsUpdate = true
      }, {signal})
      if (!options.defer) this.playback.load()
    }
    if (type === 'image' || options.poster) {
      const image = this.image = new Image()
      image.crossOrigin = 'anonymous'
      image.onload = () => {
        const map = new Texture(image)
        map.needsUpdate = true
        this.replace(map, image.naturalWidth, image.naturalHeight)
      }
      image.onerror = () => {
        if (type === 'image' || options.defer) notify('error', new Error('Image could not load: ' + image.src))
      }
      image.src = type === 'image' ? source : options.poster
    }
  }

  private replace(map: Texture, width: number, height: number) {
    this.texture?.dispose()
    this.texture = map
    this.width = width
    this.height = height
    this.show(map)
  }

  private cancelImage() {
    if (!this.image) return
    this.image.onload = this.image.onerror = null
    if (!this.image.complete) this.image.removeAttribute('src')
    this.image = undefined
  }

  dispose() {
    this.listeners.abort()
    this.cancelImage()
    this.texture?.dispose()
    this.playback?.dispose()
  }
}
