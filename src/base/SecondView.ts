

import * as THREE from "three";
import { options } from "../projects/mountains/options";
import { ContextExclusionPlugin } from "webpack";


export class SecondView {

    map_rect: THREE.Object3D


    renderer: THREE.WebGLRenderer = new THREE.WebGLRenderer({ antialias: true });
    private readonly _onResize = () => { this.onWindowResize() };
    private readonly _onOrientationChange = () => { this.onWindowResize() };

    domContainer: HTMLElement
    camera: THREE.OrthographicCamera
    scene: THREE.Scene
    constructor(scene: THREE.Scene, camera: THREE.OrthographicCamera, container: HTMLElement/* = document.getElementById("canvas_container") */) {
        this.camera = camera;
        this.scene = scene;
        this.domContainer = container;

        this.renderer.setClearColor(0x000000, 1);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.domContainer.appendChild(this.renderer.domElement);
        this.renderer.domElement.style.position = "absolute"
        this.renderer.domElement.style.left = "0px"
        this.renderer.domElement.style.top = "0px"

        this.onWindowResize();


        window.addEventListener('resize', this._onResize);
        if (screen && screen.orientation) {
            screen.orientation.addEventListener("change", this._onOrientationChange)
        }
    }

    mWidth = -1
    mHeight = -1
    onWindowResize() {

        this.mWidth = this.domContainer.clientWidth * options.base.secondViewScale;
        this.mHeight = this.domContainer.clientHeight * options.base.secondViewScale;

        this.renderer.setSize(this.mWidth, this.mHeight);

        this.renderer.domElement.style.width = this.mWidth + 'px';
        this.renderer.domElement.style.height = this.mHeight + 'px';

        // this.renderer.domElement.style.left = (width_canves_3d_world - this.mWidth) + 'px';
    }


    render() {
        if (options.base.hasOrthographicCamera == true) {
            this.renderer.domElement.style.opacity = "0";
            return;
        }
        if (options.base.secondViewScale <= 0.005) {
            this.renderer.domElement.style.opacity = "0.2";
            return;
        }
        this.renderer.domElement.style.opacity = "1";
        this.renderer.render(this.scene, this.camera);
    }

    dispose() {
        window.removeEventListener('resize', this._onResize);
        if (screen && screen.orientation) {
            screen.orientation.removeEventListener("change", this._onOrientationChange);
        }
        this.renderer.domElement.remove();
        this.renderer.dispose();
    }
}
