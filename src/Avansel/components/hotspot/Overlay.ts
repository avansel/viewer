import { copyLink } from '../navigation'
import { copyInsert } from '../media/options'
import { copyPolygon, projectPolygon, contains } from './polygon'
import type { Hotspot, Polygon } from '../../Types'
import type { Avansel } from '../../Avansel'

export function copyHotspot(marker: Hotspot): Hotspot {
  if (!marker.id || !marker.label || !Number.isFinite(marker.lat) ||
      Math.abs(marker.lat) > 90 || !Number.isFinite(marker.lng))
    throw new TypeError('Each hotspot needs an id, label and valid lat/lng')
  if (marker.insert && marker.target) throw new TypeError('Choose one hotspot action')
  const copy = {...marker,...copyLink(marker)}
  if (marker.insert !== undefined) copy.insert = copyInsert(marker.insert)
  return copy
}

const svgNS = 'http://www.w3.org/2000/svg'
type Area = {data: Polygon, shape: SVGPolygonElement, points: ReturnType<typeof projectPolygon>}

export default class Overlay {
  private svg = document.createElementNS(svgNS, 'svg')
  private areas = new Map<string, Area>()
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
    this.svg.setAttribute('viewBox', '0 0 1 1')
    this.svg.setAttribute('preserveAspectRatio', 'none')
    this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
    this.root.append(this.svg)
    host.append(this.root)
    viewer.canvas.addEventListener('panoClick', this.hitTest)
    viewer.canvas.addEventListener('viewChanged', this.draw)
  }

  private blocked = false
  block(value: boolean) {
    this.blocked = value
    this.root.style.visibility = value ? 'hidden' : ''
  }

  add(marker: Hotspot) {
    const data = copyHotspot(marker)
    if (this.markers.has(marker.id)) throw new Error('Duplicate hotspot id: ' + marker.id)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'avansel-hotspot'
    button.dataset.id = marker.id
    button.textContent = marker.label
    button.style.cssText = 'position:absolute;transform:translate(-50%,-50%);pointer-events:auto;touch-action:manipulation'
    const item = {data, button}
    button.addEventListener('click', () => {
      if (this.blocked || this.markers.get(item.data.id) !== item) return
      const {id, target} = item.data
      const detail = {id, target, sceneId:this.viewer.getSceneId()}
      const navigate = this.viewer.canvas.dispatchEvent(new CustomEvent('hotspotClick', {detail,cancelable:true}))
      if (!navigate || this.markers.get(id) !== item) return
      if (target) this.viewer.goToScene(target, item.data)
      else if (item.data.insert) this.viewer.openMedia(item.data.insert)
    })
    this.markers.set(marker.id, item)
    this.root.append(button)
    this.draw()
  }

  update(id: string, changes: Partial<Hotspot>) {
    const item = this.markers.get(id)
    if (!item) throw new Error('Unknown hotspot: ' + id)
    const data = {...item.data,...changes,id}
    item.data = copyHotspot(data)
    if (item.button.textContent !== data.label) item.button.textContent = data.label
    this.draw()
  }

  remove(id: string) {
    const item = this.markers.get(id)
    if (!item) return
    this.markers.delete(id)
    item.button.remove()
    this.viewer.cancelAnimations(item.button)
  }

  addPolygon(area: Polygon) {
    const data = copyPolygon(area)
    if (this.areas.has(data.id)) throw new Error('Duplicate polygon id: ' + data.id)
    const shape = document.createElementNS(svgNS, 'polygon')
    shape.setAttribute('class','avansel-polygon')
    shape.setAttribute('data-id',data.id)
    shape.setAttribute('fill','#22d3ee')
    shape.setAttribute('fill-opacity','.24')
    shape.setAttribute('fill-rule','evenodd')
    shape.setAttribute('stroke','#67e8f9')
    shape.setAttribute('stroke-width','2')
    shape.setAttribute('vector-effect','non-scaling-stroke')
    shape.setAttribute('role','button')
    shape.setAttribute('tabindex','0')
    const item: Area = {data, shape, points:[]}
    shape.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (!e.repeat) this.activate(item)
      }
    })
    shape.addEventListener('click', () => this.activate(item))
    this.areas.set(data.id, item)
    this.svg.append(shape)
    this.drawArea(item)
  }

  updatePolygon(id: string, changes: Partial<Polygon>) {
    const item = this.areas.get(id)
    if (!item) throw new Error('Unknown polygon: ' + id)
    item.data = copyPolygon({...item.data, ...changes, id})
    this.drawArea(item)
  }

  removePolygon(id: string) {
    const item = this.areas.get(id)
    if (!item) return
    this.areas.delete(id)
    item.shape.remove()
    this.viewer.cancelAnimations(item.shape)
  }

  private activate(item: Area) {
    if (this.blocked || this.areas.get(item.data.id) !== item) return
    const {id, target} = item.data
    const detail = {id, target, sceneId:this.viewer.getSceneId()}
    const navigate = this.viewer.canvas.dispatchEvent(new CustomEvent('polygonClick', {detail,cancelable:true}))
    if (navigate && target && this.areas.get(id) === item) this.viewer.goToScene(target, item.data)
  }

  // Let the canvas own pointer gestures so dragging across an area still rotates.
  private hitTest = (event: CustomEvent<PointerEvent>) => {
    if (!this.areas.size) return
    const {left,top,width,height} = this.root.getBoundingClientRect()
    const x = (event.detail.clientX - left) / width, y = (event.detail.clientY - top) / height
    for (const item of [...this.areas.values()].reverse()) {
      if (contains(item.points,x,y)) return this.activate(item)
    }
  }

  private drawArea(item: Area) {
    item.points = projectPolygon(this.viewer.camera.get(), item.data.vertices)
    item.shape.setAttribute('aria-label',item.data.label)
    item.shape.style.display = item.points.length < 3 ? 'none' : ''
    item.shape.setAttribute('points', item.points.map(p => p.x + ',' + p.y).join(' '))
  }

  draw = () => {
    for (const item of this.areas.values()) this.drawArea(item)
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
    this.areas.clear()
    this.svg.replaceChildren()
    this.root.replaceChildren(this.svg)
  }

  destroy() {
    this.viewer.canvas.removeEventListener('panoClick', this.hitTest)
    this.viewer.canvas.removeEventListener('viewChanged', this.draw)
    this.clear()
    this.root.remove()
    const host = this.viewer.container as HTMLElement
    if (this.previousPosition !== undefined && host.style.position === 'relative') host.style.position = this.previousPosition
  }
}
