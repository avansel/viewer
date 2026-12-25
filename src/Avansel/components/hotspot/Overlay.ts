import type { Hotspot } from '../../Types'
import type { Avansel } from '../../Avansel'

export function validateHotspot(marker: Hotspot) {
  if (!marker.id || !marker.label || !Number.isFinite(marker.lat) ||
      Math.abs(marker.lat) > 90 || !Number.isFinite(marker.lng))
    throw new TypeError('Each hotspot needs an id, label and valid lat/lng')
}

export default class Overlay {
  private root = document.createElement('div')
  private markers = new Map<string, {data: Hotspot, button: HTMLButtonElement}>()
  private previousPosition?: string

  constructor(private viewer: Avansel) {
    const host = viewer.container as HTMLElement
    if (getComputedStyle(host).position === 'static') {
      this.previousPosition = host.style.position
      host.style.position = 'relative'
    }
    this.root.className = 'avansel-overlay'
    this.root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
    host.append(this.root)
    viewer.canvas.addEventListener('viewChanged', this.draw)
  }

  add(marker: Hotspot) {
    validateHotspot(marker)
    if (this.markers.has(marker.id)) throw new Error('Duplicate hotspot id: ' + marker.id)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'avansel-hotspot'
    button.dataset.id = marker.id
    button.textContent = marker.label
    button.style.cssText = 'position:absolute;transform:translate(-50%,-50%);pointer-events:auto;touch-action:manipulation'
    const item = {data:{...marker}, button}
    button.addEventListener('click', () => {
      const {id, target} = item.data
      const detail = {id, target, sceneId:this.viewer.getSceneId()}
      const navigate = this.viewer.canvas.dispatchEvent(new CustomEvent('hotspotClick', {detail,cancelable:true}))
      if (navigate && target && this.markers.get(id) === item) this.viewer.goToScene(target)
    })
    this.markers.set(marker.id, item)
    this.root.append(button)
    this.draw()
  }

  update(id: string, changes: Partial<Hotspot>) {
    const item = this.markers.get(id)
    if (!item) throw new Error('Unknown hotspot: ' + id)
    const data = {...item.data,...changes,id}
    validateHotspot(data)
    item.data = data
    item.button.textContent = data.label
    this.draw()
  }

  remove(id: string) {
    this.markers.get(id)?.button.remove()
    this.markers.delete(id)
  }

  draw = () => {
    if (!this.markers.size) return
    const rect = this.root.getBoundingClientRect()
    for (const {data,button} of this.markers.values()) {
      const point = this.viewer.viewToScreen(data)
      button.hidden = !point.visible
      if (point.visible) {
        button.style.left = (point.x - rect.left) + 'px'
        button.style.top = (point.y - rect.top) + 'px'
      }
    }
  }

  clear() {
    this.markers.clear()
    this.root.replaceChildren()
  }

  destroy() {
    this.viewer.canvas.removeEventListener('viewChanged', this.draw)
    this.clear()
    this.root.remove()
    const host = this.viewer.container as HTMLElement
    if (this.previousPosition !== undefined && host.style.position === 'relative') host.style.position = this.previousPosition
  }
}
