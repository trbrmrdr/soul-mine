import { AmbientLight, Camera, Clock, Color, Euler, Group, Light, OrthographicCamera, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, SpotLight, Vector2, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";

import * as THREE from 'three';
import { options } from "../options";
import { BladeApi, FolderApi } from "tweakpane";


import { Keyboard } from "./Keyboard";
import { Lights } from "../../../base/Lights";
import { SecondView } from "../../../base/SecondView";
import { objV3Get } from "../../../helper/ThreeHelper";
import { FpsGraphBladeApi } from "../../../../libs-extend/plugin-essentials-main/src";

import { Safety } from "../../../helper/Safety";



export class BaseApp {

    // stats = Stats();
    composer: EffectComposer | null

    renderer: THREE.WebGLRenderer
    scene: Scene

    mainGroup = new Group();

    perspectCamera: PerspectiveCamera
    orthographicCamera: OrthographicCamera | null = null
    targetCamera: OrthographicCamera | PerspectiveCamera

    keyboard: Keyboard
    sphere: THREE.Mesh | null;
    plane: THREE.Mesh | null;

    canvas: HTMLElement;

    lights: Lights
    secondView: SecondView | null
    constructor() {
        // document.body.appendChild(this.stats.dom)

        this.canvas = document.getElementById("canvas");

        //Initialise three.js
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(options.base.backColor);
        this.scene.add(this.mainGroup);
        // this.scene.add(new THREE.AxesHelper(5))

        this.renderer = new THREE.WebGLRenderer({
            precision: "highp",
            antialias: true, canvas: this.canvas
        });
        this.renderer.setPixelRatio(window.devicePixelRatio);
        // this.render.setSize(window.innerWidth, window.innerHeight);
        // this.render.setClearColor("#000000",1);

        // this.renderer.physicallyCorrectLights = true
        // this.renderer.outputEncoding = THREE.sRGBEncoding
        // this.renderer.toneMapping = THREE.CineonToneMapping
        // this.renderer.toneMappingExposure = 1.75
        // this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

        //Camera
        this.perspectCamera = new THREE.PerspectiveCamera(this.FOV, this.width / this.height, 0.1, 20000);
        this.scene.add(this.perspectCamera);

        const scaleOC = 2;
        // this.orthographicCamera = new THREE.OrthographicCamera(this.width / -scaleOC, this.width / scaleOC, this.height / scaleOC, this.height / - scaleOC, 0.1, 1000);
        // this.orthographicCamera.position.set(0, 0, 500)
        // this.scene.add(this.orthographicCamera);


        // const helper = new THREE.CameraHelper(this.orthographicCamera);
        // this.scene.add(helper);

        //_____
        this.keyboard = new Keyboard(this.mainGroup, this.canvas);
        //_____
        this.initCamera();
        // this.scene.position.z=1000;
        if (this.orthographicCamera) {
            this.secondView = new SecondView(this.scene, this.orthographicCamera, this.canvas.parentElement);
            this.baseGroup.addInput(options.base, 'secondViewScale', { min: 0, max: 1 }).on('change', (ev) => {
                this.secondView?.onWindowResize();
            });
        }
        //______
        // this.lights = new Lights(this.mainGroup,option);
    }

    hasEditor = false;
    initEditor() {
        // this.hasEditor = true;
        // initEditor(this.scene, this.camera, () => {
        //     this._draw(true);
        // });
    }

    get camera(): OrthographicCamera | PerspectiveCamera { return this.targetCamera; }

    mousePoint = new Vector2();
    prevDown: boolean = false;

    editorPanel: HTMLElement
    mouseMove(event, down: boolean | null = null) {
        if (!this.editorPanel) this.editorPanel = document.querySelector("#viewport")

        // console.log("____", event.toElement, this.editorPanel, this.canvas, "__2")

        if (
            event.toElement === this.canvas ||
            event.toElement === this.canvas.parentElement ||
            event.toElement === this.editorPanel
        ) {
            // console.log("###########")
        } else {
            return;
        }


        if (event.button !== 0) return

        const pos = new Vector2(
            (event.clientX / this.width) * 2 - 1,
            -(event.clientY / this.height) * 2 + 1)

        if (down == false) {
            const distance = this.mousePoint.distanceTo(pos);

            if (/* this.prevDown == true && */ distance <= 0.4 * this.camera.scale.x) {
                this.selectPress();
            }
        }
        this.prevDown = down;
        this.mousePoint.set(pos.x, pos.y);

        // console.log(event.clientX,event.clientY,
        // 	this.width,this.height)
        // this.camera.modelViewMatrix
        // this.mousePoint.set(
        // 	this.mousePoint.x * width_target
        // 	,
        // 	-event.clientY)
    }

    get width(): number { return this.canvas.parentElement.clientWidth; }
    get height(): number { return this.canvas.parentElement.clientHeight };
    get FOV(): number {
        // return 60
        // const distance = 9400;
        const distance = 400;
        return 2 * Math.atan(this.height / (2 * distance)) * 90 / Math.PI;
    }

    enableRender = true;
    onWindowResize() {
        // if (window.innerHeight <= 600) {
        // } else {
        // 	this.enableRender = true;
        // }

        if (this.targetCamera.type === 'PerspectiveCamera') {
            const camera = this.perspectCamera;
            camera.fov = this.FOV;
            camera.aspect = this.width / this.height;

            camera.updateProjectionMatrix();
        }
        if (this.orthographicCamera)
        // else
        {
            const camera = this.orthographicCamera;
            camera.left = this.width / -2;
            camera.right = this.width / 2;
            camera.top = this.height / 2;
            camera.bottom = this.height / -2;


            camera.updateProjectionMatrix();
        }
        // //@ts-ignore
        // this.camera.updateProjectionMatrix();

        this.renderer.setSize(this.width * options.base.scaleResolution, this.height * options.base.scaleResolution);
        // this.composer.reset();
        this.composer?.setSize(this.width * options.base.scaleResolution, this.height * options.base.scaleResolution);

    }

    startDraw() {
        this.initGUI();

        /* 		options.gui.expanded = false;
                this.mainGroup.add(this.groupLines);
                const lastLine = MountainsGUI.initLines(this.groupLines);
    	
                this.select(lastLine ?
                    lastLine.points[lastLine.points.length - 1].debugCircle :
                    null);
                this.select(null); */

        //вызвать надо обязательно - для интерфейса) либо select
        // MountainsGUI.initGuiTabLines();
        // this.mainGroup.scale.set(0.1,0.1,0.1);


        window.addEventListener('resize', () => { this.onWindowResize(); }, false);

        window.addEventListener('mousemove', (event) => { this.mouseMove(event); })
        window.addEventListener('touchmove', (event) => { this.mouseMove(event); })

        window.addEventListener('mousedown', (event) => { this.mouseMove(event, true); })
        window.addEventListener('touchstart', (event) => { this.mouseMove(event, true); })

        window.addEventListener('mouseup', (event) => { this.mouseMove(event, false); })
        window.addEventListener('touchend', (event) => { this.mouseMove(event, false); })
        window.addEventListener('touchcancel', (event) => { this.mouseMove(event, false); })
        this.onWindowResize();


        this.updateDPos();
        if (!this.hasEditor) {
            this.draw();
        }
    }


    baseGroup: FolderApi = options.gui.addFolder({ title: 'Base', expanded: false });

    initGUI() {
        if (this.hasEditor) return;

        if (this.keyboard) {
            this.keyboard.initGUI()
        }
        this.baseGroup.addButton({ title: 'resetCamera' }).on('click', (ev) => {
            this.keyboard.resetCamera()
            this.targetCamera.setRotationFromEuler(new Euler(0, 0, 0));

            if (this.targetCamera.type === "OrthographicCamera") {
                this.targetCamera.position.copy(new Vector3(0, 0, 0));
            } else {
                this.targetCamera.position.copy(new Vector3(0, 0, 100));
                this.targetCamera.lookAt(new Vector3(0, 0, 100))
            }
            this.targetCamera.zoom=1;
            // this.targetCamera.set    

        })


        /*   this.baseGroup.addInput(options.base, 'hasOrthographicCamera', { label: "camear ortho" }).on('change', (ev) => {
              this.initCamera();
              this.onWindowResize();
              this.saveCamera();
          }) */



        this.baseGroup.addInput(options.base, 'backColor').on('change', (ev) => {
            this.scene.background = new THREE.Color(ev.value);
            options.saveBase();
        });



        /* options.gui.addInput(options.base, "objectColor").on('change', (ev) => {
            options.saveBase();
            //@ts-ignore
            this.sphere.material.color = new Color(ev.value)
        }); */


        // const foladerDPos = this.baseGroup.addFolder({ title: "dPos ", expanded: false });
        // foladerDPos.addInput(options.base, "dPos").on('change', (ev) => {
        //     options.saveBase();
        //     this.updateDPos();
        // })

        // foladerDPos.addInput(options.base, "dRot").on('change', (ev) => {
        //     options.saveBase()
        //     this.updateDPos();
        // });
        // this.updateDPos();


        // this.lights?.initGUI(this.options.gui);
    }



    saveCamera() {

        const camera = this.targetCamera;
        // this.camera.near = -150;
        // this.camera.far = 1000;

        // return;
        // if (this.hasEditor) return;

        if (!options.hasDebug) return;

        // console.log((camera as OrthographicCamera).zoom)

        // @ts-ignore
        options.base.zoom = camera.zoom;
        if (camera.type === 'OrthographicCamera') {
            // console.log(camera.position);

            // options.base.cameraOrto.position = this.orthographicCamera.position.clone();
            // options.base.cameraOrto.rotation = new Vector3(
            //     this.orthographicCamera.rotation.x,
            //     this.orthographicCamera.rotation.y,
            //     this.orthographicCamera.rotation.z
            // );
            options.base.cameraOrto.zoom = this.orthographicCamera.zoom;
        } else {
            // @ts-ignore
            // options.base.zoom = camera.zoom;
            options.base.cameraPersp.position = this.perspectCamera.position.clone();

            if (this.keyboard.orbitControl) {
                options.base.cameraPersp.target = this.keyboard.orbitControl.target.clone();
            } else {
                options.base.cameraPersp.target = new Vector3(0, 0, -1).applyQuaternion(this.perspectCamera.quaternion);
            }
            // console.log('save', options.base.cameraPersp.position, options.base.cameraPersp.target);
        }

        options.saveBase(true);
    }

    initCamera(hasOrthographicCamera: boolean = options.base.hasOrthographicCamera) {
        console.log("0--init")
        // if (this.hasEditor) {
        //     options.camera = this.perspectCamera;
        //     return;
        // }

        this.targetCamera = hasOrthographicCamera ? this.orthographicCamera : this.perspectCamera;
        options.camera = this.targetCamera;


        if (this.orthographicCamera) {
            this.orthographicCamera.setRotationFromEuler(new Euler(0, 0, 0));
            this.orthographicCamera.zoom = options.base.cameraOrto.zoom;
        }

        // options.base.cameraPersp.position = new Vector3(0.3359190733686943, 0.6956197021160793, 3.5048164875049785);
        // options.base.cameraPersp.target = new Vector3(0.10758154863510169, 0.11830176754585243, 3.5048164875049785);

        this.keyboard?.setCamera(this.camera);

        // console.log(options.base.cameraPersp)
        // this.perspectCamera.position.copy(objV3Get(options.base.cameraPersp.position))
        // //----таргет для камеру уравления! - для обычной так и незаработало
        this.perspectCamera.lookAt(objV3Get(options.base.cameraPersp.target));

        // console.log('--init', this.perspectCamera.position,
        //     new Vector3(0, 0, -1).applyQuaternion(this.perspectCamera.quaternion));



        // console.log(options.base.cameraPersp.target, new Vector3(0, 0, -1).applyQuaternion(this.perspectCamera.quaternion));

        // console.log(`options.base.cameraPersp.position = new Vector3(${options.base.cameraPersp.position.x},${options.base.cameraPersp.position.y},${options.base.cameraPersp.target.z});`);;
        // console.log(`options.base.cameraPersp.target = new Vector3(${options.base.cameraPersp.target.x},${options.base.cameraPersp.target.y},${options.base.cameraPersp.target.z});`);
        // console.log('--init', this.perspectCamera.position,
        //     new Vector3(0, 0, -1).applyQuaternion(this.perspectCamera.quaternion));
    }

    updateDPos() {
        // this.groupLines.position.copy(options.dPos);

        // if (this.light) {

        //     this.light.position.copy(options.dPos);
        //     this.light.rotation.set(options.dRot.x, options.dRot.y, options.dRot.z);
        //     //@ts-ignore
        //     if (this.light.helper) this.light.helper.update();
        // }


        // this.sphere?.position.copy(options.dPos);
        // this.plane?.rotation.setFromVector3(options.dRot);
    }

    selectPress(): boolean { return false; }




    timer = new Clock(true);
    delta = 0;
    draw(elapsed = 0.0, skipAnimation = false) {
        this.secondView?.render();
        this.keyboard.update(this.delta);

        this.saveCamera();

        if (this.composer) {
            this.composer.render()
        } else {
            this.renderer.render(this.scene, this.camera);
        }

        this.lights.update()
        if (skipAnimation) return;
        requestAnimationFrame(() => this._draw());

    }

    _draw(skipAnimation = false) {
        if (this.keyboard.reload) return;
        if (Safety.check() && this.enableRender) {
            this.delta = this.timer.getDelta();
            this.fpsGraph.begin();
            this.draw(this.timer.elapsedTime, skipAnimation)
            this.fpsGraph.end();
        }
    }

    //#####################
    fpsGraph: FpsGraphBladeApi
    initGUIEnd() {
        //@ts-ignore
        this.fpsGraph = options.gui.addBlade({
            view: 'fpsgraph',
            label: 'fpsgraph',
            lineCount: 2,
        });

        options.cubicbezier = options.gui.addBlade({
            view: 'cubicbezier',
            value: [0.50, 0.5, 0.5, 0.5],
            // cubic-bezier()

            expanded: false,
            label: 'cubicbezier',
            // picker: 'inline',
        });


        // options.gui.addMonitor(MountParams, 'wave', {
        //     view: 'graph',
        //     min: 0,
        //     max: +2.,
        // });
        // options.gui.addMonitor(MountParams, 'wave2', {
        //     view: 'graph',
        //     min: 0,
        //     max: +2.,
        // });
        options.gui.addButton({ title: "console.log" }).on("click", () => {
            console.log(options.getSaves());
            navigator.clipboard.writeText(options.getSaves())
        })
    }

}



export function enterFullscreen(canvas) {
    if (canvas.requestFullscreen) {
        canvas.requestFullscreen();
    } else if (canvas.mozRequestFullScreen) { // Firefox
        canvas.mozRequestFullScreen();
    } else if (canvas.webkitRequestFullscreen) { // Chrome, Safari, and Opera
        canvas.webkitRequestFullscreen();
    } else if (canvas.msRequestFullscreen) { // IE/Edge
        canvas.msRequestFullscreen();
    }
}