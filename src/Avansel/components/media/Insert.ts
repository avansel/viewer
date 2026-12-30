import { Mesh, MeshBasicMaterial, PlaneGeometry, type Texture } from 'three'
import type { Avansel } from '../../Avansel'
import type { CameraPosition, InsertEventDetail, MediaInsert } from '../../../../index'
import { latLngToPos } from '../utils'
import { report } from './Transport'
import { Visual } from './Visual'

function action(label: string, run: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.style.cssText = 'min-height:44px;padding:0 16px;cursor:pointer;touch-action:manipulation'
  button.addEventListener('click',run)
  return button
}

export class Insert {
  private readonly visual: Visual
  private readonly sceneId: string | null
  private readonly focus = document.activeElement
  private readonly root: HTMLElement
  private readonly play: HTMLButtonElement
  private readonly listeners = new AbortController()
  private mesh?: Mesh<PlaneGeometry,MeshBasicMaterial>
  private view?: CameraPosition
  private locked = false
  private resume = false
  private shown = false
  private closed = false

  constructor(private viewer: Avansel, private spec: MediaInsert, private timedError?: (error:unknown)=>void) {
    this.sceneId = viewer.getSceneId()
    const modal = !timedError && spec.placement === 'overlay'
    this.root = document.createElement(modal ? 'dialog' : 'div')
    this.root.className = 'avansel-insert avansel-insert-' + spec.placement
    this.root.setAttribute('aria-label',spec.label)
    this.root.style.cssText = modal
      ? 'padding:12px;border:0;max-width:92vw;background:#17191c;color:white;border-radius:12px'
      : 'position:absolute;right:12px;bottom:12px;z-index:1'
    const close = action(spec.labels?.close ?? 'Close', () => viewer.closeMedia())
    this.play = action(spec.labels?.play ?? 'Play', () => {
      if (this.playback.paused) this.playback.play().catch(()=>{}) // Reported through mediaBlocked/mediaError.
      else this.playback.pause()
    })
    if (timedError) {
      // A scheduled insert follows the scene clock and never captures input.
      this.root.classList.add('avansel-insert-timed')
      this.root.style.cssText = 'position:absolute;right:4%;top:12%;pointer-events:none;z-index:1'
    } else {
      if (spec.type === 'video') this.root.append(this.play)
      this.root.append(close)
    }
    this.visual = new Visual(spec.type, spec.source, spec.type === 'video' ? spec.options ?? {} : {},
      this.present, this.notify)
  }

  get playback() { return this.visual.playback }

  open() {
    const {viewer,root} = this
    viewer.container.append(root)
    if (root instanceof HTMLDialogElement) {
      this.view = viewer.getView()
      this.locked = viewer.controls.locked
      viewer.controls.stopDrag()
      viewer.controls.locked = true
      viewer.controls.gyro.recenter()
      this.resume = !!viewer.media && !viewer.media.paused && !viewer.media.ended
      if (this.resume) viewer.media.pause()
      root.addEventListener('cancel', e => { e.preventDefault(); viewer.closeMedia() })
      root.showModal()
    } else if (!this.timedError) {
      root.setAttribute('role','group')
      root.querySelector('button').focus({preventScroll:true})
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && viewer.container.contains(document.activeElement)) viewer.closeMedia()
      }, {signal:this.listeners.signal})
    }
    this.changed('opening')
  }

  private changed(state: InsertEventDetail['state']) {
    const {placement,source} = this.spec
    const detail: InsertEventDetail = {sceneId:this.sceneId,placement,source,state}
    this.viewer.canvas.dispatchEvent(new CustomEvent('insertChanged',{detail}))
  }

  private notify = (event: string, error?: unknown) => {
    if (this.closed) return
    if (this.playback && ['play','pause','ended'].includes(event)) {
      const {labels} = this.spec
      this.play.textContent = this.playback.paused ? labels?.play ?? 'Play' : labels?.pause ?? 'Pause'
    }
    report(this.viewer.canvas, {role:'insert',source:this.spec.source,sceneId:this.sceneId},this.playback,event,error)
    if (!this.closed && event === 'error') {
      if (this.timedError) this.timedError(error)
      else this.viewer.closeMedia()
    }
  }

  private present = (texture: Texture) => {
    if (this.closed) return
    const spec = this.spec
    if (spec.placement === 'world') {
      if (!this.mesh) {
        this.mesh = new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial())
        this.viewer.scene.add(this.mesh)
      }
      const w = 2 * Math.tan(spec.width * Math.PI/360)
      const h = spec.height ? 2 * Math.tan(spec.height * Math.PI/360) : w * this.visual.height / this.visual.width
      // Keep even the corners inside the panorama sphere.
      const radius = 50 / Math.hypot(1,w/2,h/2)
      const {x,y,z} = latLngToPos(spec.lat,spec.lng)
      this.mesh.position.set(x,y,z).setLength(radius)
      this.mesh.lookAt(0,0,0)
      this.mesh.scale.set(w*radius,h*radius,1)
      this.mesh.material.map = texture
      this.viewer.render()
    } else {
      const element = texture.image as HTMLImageElement | HTMLVideoElement
      this.root.querySelector('img,video')?.remove()
      element.style.cssText = this.timedError
        ? 'display:block;max-width:34vw;max-height:32vh;object-fit:contain;border-radius:8px'
        : 'display:block;max-width:88vw;max-height:72vh;object-fit:contain;margin:0 auto 10px'
      if (element instanceof HTMLImageElement) element.alt = spec.label
      else element.setAttribute('aria-label',spec.label)
      this.root.prepend(element)
    }
    if (!this.shown) {
      this.shown = true
      this.changed('ready')
    }
    this.notify('ready')
  }

  dispose(restore: boolean) {
    this.closed = true
    this.listeners.abort()
    this.visual.dispose()
    if (this.mesh) {
      this.mesh.removeFromParent()
      this.mesh.material.dispose()
      this.mesh.geometry.dispose()
    }
    if (this.root instanceof HTMLDialogElement) {
      this.viewer.controls.locked = this.locked
      this.root.close()
    }
    this.root.remove()
    if (restore) {
      if (this.focus instanceof HTMLElement && this.focus.isConnected) this.focus.focus({preventScroll:true})
      if (this.view) this.viewer.setView(this.view)
      else this.viewer.render()
      if (this.resume) this.viewer.media?.play().catch(()=>{})
    }
    this.changed('closed')
  }
}
