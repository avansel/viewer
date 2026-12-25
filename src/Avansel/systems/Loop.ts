import { Clock, PerspectiveCamera, Scene as ThreeScene, WebGLRenderer } from 'three';
import Camera from '../components/Camera';
import Scene from '../components/Scene';
import Controls from './Controls';
import Renderer from './Renderer';



export default class Loop {

    private clock = new Clock()
    camera: PerspectiveCamera
    scene: ThreeScene
    renderer: WebGLRenderer
    updatable: Array<Controls>
    
    constructor(camera: Camera, scene: Scene, renderer: Renderer) {
        this.camera = camera.get()
        this.scene = scene.get()
        this.renderer = renderer.get()
        this.updatable = []
    }

    start() {
        this.clock.start()
        this.renderer.setAnimationLoop((t) => {
            this.tick();
            this.renderer.render(this.scene, this.camera);
        });
    }

    stop() {
        this.clock.stop()
        this.renderer.setAnimationLoop(null);
    }

    tick() {
        const delta = this.clock.getDelta();
        for (const object of this.updatable) {
            object.tick(delta)
        }
    }

}
