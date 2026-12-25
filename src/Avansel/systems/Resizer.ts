import Camera from '../components/Camera'
import Renderer from './Renderer'

export default class Resizer {
  private observer?: ResizeObserver
  constructor(private container: Element, private camera: Camera, private renderer: Renderer) {
    this.setSize()
    window.addEventListener('resize', this.setSize)
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.setSize)
      this.observer.observe(container)
    }
  }

  setSize = () => {
    const { clientWidth: width, clientHeight: height } = this.container
    if (!height || !width) return
    this.camera.setAspect(width / height)
    this.renderer.setSize()
    this.renderer.get().domElement.dispatchEvent(new Event('viewChanged'))
  }

  destroy() {
    this.observer?.disconnect()
    window.removeEventListener('resize', this.setSize)
  }
}
