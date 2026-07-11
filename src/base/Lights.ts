import { AmbientLight, Camera, Clock, Color, Euler, Group, Light, OrthographicCamera, PerspectiveCamera, Scene, SpotLight, Vector2 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";

import * as THREE from 'three';
import { BladeApi, FolderApi, Pane } from "tweakpane";

import { execPath } from "process";
import SS from "../helper/SS_localStorage";

import { objV3Set } from "../helper/ThreeHelper";
import S from "../helper/S_Cookies";
import { Keyboard } from "./Keyboard";
import BaseOptions from "./BaseOptions";
import { AppParam } from "./BaseApp";




export const RADIUS_DEF = 2.3;
export const RADIUS_S = 10.5;

class LightControl {

    name: string
    param = {
        pos: new THREE.Vector3(),
        target: new THREE.Vector3(),
        angle: 0.347,
        color: '#ffffff',
        intensity: 0.4
    }

    read() {
        if (this.name === undefined) throw new Error("name == undefined");
        this.param = this.options.Read(this.name, this.param, true);
    }

    write() {
        if (this.name === undefined) throw new Error("name == undefined");
        this.param = this.options.Set(this.name, this.param);
    }

    light: SpotLight
    lHelper: THREE.SpotLightHelper

    eP: THREE.Mesh
    sP: THREE.Mesh
    options = BaseOptions
    constructor(options = BaseOptions, id: number, group: Group, light: SpotLight | null) {
        this.options = options;
        if (!light) return;
        this.name = `Light_${id}`;
        this.read();
        this.light = light;
        group.add(light);
        // BaseApp does not enable renderer.shadowMap, so keep the light setup
        // consistent and avoid creating unused spotLightMatrix shadow arrays.
        light.castShadow = false
        // this.directionalLight.position.set(2, 2, 2)
        // this.directionalLight.rotation.set()
        // light.shadow.mapSize.width = 2048
        // light.shadow.mapSize.height = 2048

        // return;
        //@ts-ignore
        light.angle = 0.3471975512;
        // const helper = new THREE.DirectionalLightHelper(light, 500)
        this.lHelper = new THREE.SpotLightHelper(light)
        group.add(this.lHelper);

        this.sP = new THREE.Mesh(
            new THREE.SphereGeometry(RADIUS_DEF, 10),
            new THREE.MeshBasicMaterial({ color: new Color("#33ff00") })
        );
        //@ts-ignore
        this.sP.avail = true;

        this.eP = new THREE.Mesh(
            new THREE.SphereGeometry(RADIUS_DEF, 10),
            new THREE.MeshBasicMaterial({ color: new Color("#4800ff") })
        );
        //@ts-ignore
        this.eP.avail = true;

        group.add(this.sP);
        group.add(this.eP);

        //@ts-ignore
        light.control = this;
    }

    initGui(folder: FolderApi) {
        const thisGroup = folder.addFolder({ title: this.name })

        // thisGroup.addInput(this.param, 'pos').on('change', () => { this.updateLight });
        thisGroup.addInput(this.param, 'angle').on('change', (ev) => { this.updateLight() });
        thisGroup.addInput(this.param, 'color').on('change', (ev) => { this.updateLight() });
        thisGroup.addInput(this.param, 'intensity').on('change', (ev) => { this.updateLight() });

        this.updateLight();
    }

    updateLight() {
        this.light.color.set(new Color(this.param.color));
        this.light.intensity = this.param.intensity;
        this.light.position.copy(this.param.pos);
        this.light.target.position.copy(this.param.target);
        this.light.angle = this.param.angle;

        //@ts-ignore
        this.lHelper?.update();

        this.light.target.updateMatrixWorld();
        this.sP.position.copy(this.light.position);
        this.eP.position.copy(this.light.target.position);

        this.write();
    }

    onveUpdate = true;
    update(visible: boolean) {
        const scale = 1 / this.options.camera.zoom;
        this.eP.scale.set(scale, scale, scale)
        this.sP.scale.set(scale, scale, scale)

        this.eP.visible = visible;
        this.sP.visible = visible;

        const dPos = this.sP.position.clone().sub(this.param.pos);
        const changePos = dPos.length() >= 0.1;
        if (
            this.onveUpdate ||
            changePos ||
            this.eP.position.distanceTo(this.param.target) >= 0.1
        ) {
            if (changePos && Keyboard.hasShift) {
                this.eP.position.add(dPos);
            }
            this.onveUpdate = false;
            objV3Set(this.param.pos, this.sP.position)
            objV3Set(this.param.target, this.eP.position)

            this.updateLight();
        }


        if (this.lHelper) {
            this.lHelper.visible = visible;
        }
    }
}


class Lights {
    ambLight: AmbientLight | null;
    lights: LightControl[] = [];


    group: Group
    options = BaseOptions;
    constructor(group: Group, options: BaseOptions) {
        this.group = group;
        //@ts-ignore
        this.options = options;


        this.ambLight = new THREE.AmbientLight(this.options.ambLight.color, this.options.ambLight.intensity);
        this.group.add(this.ambLight);

        // this.directionalLight = new THREE.DirectionalLight(0xffffff, 1)

        this.lights = [
            new LightControl(this.options, 1, group, new THREE.SpotLight(0xffffff, 1, 0, 0, 0, 0)),
            new LightControl(this.options, 2, group, new THREE.SpotLight(0xffffff, 1, 0, 0, 0, 0)),
            new LightControl(this.options, 3, group, new THREE.SpotLight(0xffffff, 1, 0, 0, 0, 0)),
            // new LightControl(group, new THREE.SpotLight(0xffffff, 1)),
            // new LightControl(group, new THREE.SpotLight(0xffffff, 1))
        ];



    }

    dirLightFolder: FolderApi

    initGUI(gui: Pane) {
        //_#####________
        if (this.ambLight != null) {

            const ambLightFolder = gui.addFolder({ title: "AmbLight", expanded: false });
            const updateLight = (ev) => {
                this.ambLight.color.set(new Color(this.options.ambLight.color));
                this.ambLight.intensity = this.options.ambLight.intensity;

                this.options.Set('ambLight', this.options.ambLight);
            }
            ambLightFolder.addInput(this.options.ambLight, "color").on('change', updateLight)
            ambLightFolder.addInput(this.options.ambLight, "intensity").on('change', updateLight)
            updateLight(null);
        }
        //_________
        if (this.lights.length > 0) {
            this.dirLightFolder = gui.addFolder({ title: "DirLight", expanded: false });

            this.lights.forEach((light, i) => {
                light.initGui(this.dirLightFolder);
            })

            /*  if (this.light.type == SpotLight.name) {
                 // distance?: number,
                 // angle?: number,
                 //@ts-ignore
                 folder.addInput(this.light, 'angle').on('change', (ev) => {
                     //@ts-ignore
                     this.light.angle = ev.value
                     this.updateDPos();
                 })
             } */
        }
    }

    update() {


        const visible = !this.options.gui.hidden && this.options.gui.expanded && this.dirLightFolder.expanded;
        this.lights.forEach((light, i) => {
            light.update(visible)
        });

    }
}


export { Lights };
