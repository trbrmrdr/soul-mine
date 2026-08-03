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
import { addConfigEnableBinding, addConfigEnableToggle, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";




export const RADIUS_DEF = 2.3;
export const RADIUS_S = 10.5;

class LightControl {

    name: string
    readonly id: number
    param = {
        enabled: true,
        helper: true,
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
        this.id = id;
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

        addConfigEnableToggle({
            folder: thisGroup,
            getEnabled: () => this.param.enabled === true,
            setEnabled: (enabled) => {
                this.param.enabled = enabled;
                this.updateLight();
            },
            tooltip: this.name,
        });

        addConfigResetButton({
            folder: thisGroup,
            target: this.param as unknown as Record<string, any>,
            getDefaults: () => this.getRigDefaults(),
            onReset: () => this.updateLight(),
            tooltip: `Reset ${this.name}`,
        });
        thisGroup.addInput(this.param, 'enabled', { label: 'enabled' }).on('change', () => this.updateLight());
        thisGroup.addInput(this.param, 'helper', { label: 'helper shapes' }).on('change', () => this.updateLight());
        thisGroup.addInput(this.param, 'pos', { label: 'position', step: 0.01 }).on('change', () => this.updateLight());
        thisGroup.addInput(this.param, 'target', { label: 'target', step: 0.01 }).on('change', () => this.updateLight());
        thisGroup.addInput(this.param, 'angle').on('change', (ev) => { this.updateLight() });
        thisGroup.addInput(this.param, 'color').on('change', (ev) => { this.updateLight() });
        thisGroup.addInput(this.param, 'intensity').on('change', (ev) => { this.updateLight() });

        this.updateLight();
    }

    getRigDefaults() {
        const defaults = [
            { pos: new THREE.Vector3(6, 10, 6), target: new THREE.Vector3(0, 0, 0), color: '#ffe2c4', intensity: 1.15, angle: 0.58 },
            { pos: new THREE.Vector3(-7, 5, 3), target: new THREE.Vector3(0, 1, 0), color: '#b8ccff', intensity: 0.52, angle: 0.82 },
            { pos: new THREE.Vector3(0, 8, -8), target: new THREE.Vector3(0, 1, 0), color: '#d9e5ff', intensity: 0.72, angle: 0.52 },
        ][Math.max(0, Math.min(2, this.id - 1))];
        return {
            enabled: true,
            helper: true,
            pos: defaults.pos,
            target: defaults.target,
            angle: defaults.angle,
            color: defaults.color,
            intensity: defaults.intensity,
        };
    }

    applyRig(values: Partial<ReturnType<LightControl["getRigDefaults"]>>) {
        if (values.pos) this.param.pos.copy(values.pos);
        if (values.target) this.param.target.copy(values.target);
        if (values.enabled != null) this.param.enabled = values.enabled;
        if (values.helper != null) this.param.helper = values.helper;
        if (values.angle != null) this.param.angle = values.angle;
        if (values.color != null) this.param.color = values.color;
        if (values.intensity != null) this.param.intensity = values.intensity;
        this.updateLight();
    }

    updateLight() {
        this.light.color.set(new Color(this.param.color));
        this.light.intensity = this.param.intensity;
        this.light.visible = this.param.enabled;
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

        const helperVisible = visible && this.param.helper;
        this.eP.visible = helperVisible;
        this.sP.visible = helperVisible;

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
            this.lHelper.visible = helperVisible;
        }
    }
}


class Lights {
    ambLight: AmbientLight | null;
    lights: LightControl[] = [];
    private _enabledSnapshot: boolean[] = [];


    group: Group
    options = BaseOptions;
    constructor(group: Group, options: BaseOptions) {
        this.group = group;
        //@ts-ignore
        this.options = options;

        this.options.ambLight.enabled = this.options.ambLight.enabled !== false;
        this.ambLight = new THREE.AmbientLight(this.options.ambLight.color, this.options.ambLight.intensity);
        this.ambLight.visible = this.options.ambLight.enabled;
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

    isEnabled() {
        return this.lights.some((light) => light.param.enabled);
    }

    isAmbientEnabled() {
        return this.ambLight?.visible === true;
    }

    setAmbientEnabled(enabled: boolean) {
        this.options.ambLight.enabled = enabled;
        if (this.ambLight) this.ambLight.visible = enabled;
        this.options.Set('ambLight', this.options.ambLight);
        (this.ambLightFolder as any)?.refresh?.();
    }

    getEnableState(): "off" | "mixed" | "on" {
        const enabledCount = this.lights.reduce((count, light) => count + (light.param.enabled ? 1 : 0), 0);
        if (enabledCount === 0) return "off";
        return enabledCount === this.lights.length ? "on" : "mixed";
    }

    setEnabled(enabled: boolean) {
        if (!enabled) {
            const active = this.lights.map((light) => light.param.enabled === true);
            if (active.some(Boolean)) this._enabledSnapshot = active;
            this.lights.forEach((light) => light.applyRig({ enabled: false }));
        } else {
            const restore = this._enabledSnapshot.length === this.lights.length
                ? this._enabledSnapshot
                : this.lights.map(() => true);
            this.lights.forEach((light, index) => light.applyRig({ enabled: restore[index] === true }));
        }
        (this.dirLightFolder as any)?.refresh?.();
    }

    dirLightFolder: FolderApi
    ambLightFolder: FolderApi

    initGUI(gui: Pane) {
        //_#####________
        if (this.ambLight != null) {

            const ambLightFolder = this.ambLightFolder = gui.addFolder({ title: "AmbLight", expanded: false });
            const updateLight = (ev) => {
                this.options.ambLight.enabled = this.options.ambLight.enabled !== false;
                this.ambLight.color.set(new Color(this.options.ambLight.color));
                this.ambLight.intensity = this.options.ambLight.intensity;
                this.ambLight.visible = this.options.ambLight.enabled;

                this.options.Set('ambLight', this.options.ambLight);
            }
            addConfigResetButton({
                folder: ambLightFolder,
                target: this.options.ambLight as Record<string, any>,
                getDefaults: () => ({ enabled: true, color: '#ffffff', intensity: 0.4 }),
                onReset: () => updateLight(null),
                tooltip: "Reset ambient light",
            });
            ambLightFolder.addInput(this.options.ambLight, "enabled").on('change', updateLight)
            addConfigEnableBinding({
                folder: ambLightFolder,
                model: this.options.ambLight,
                key: "enabled",
                onChange: () => updateLight(null),
                tooltip: "Ambient light",
            });
            ambLightFolder.addInput(this.options.ambLight, "color").on('change', updateLight)
            ambLightFolder.addInput(this.options.ambLight, "intensity").on('change', updateLight)
            updateLight(null);
        }
        //_________
        if (this.lights.length > 0) {
            this.dirLightFolder = gui.addFolder({ title: "Scene Lights (Spot)", expanded: false });
            addConfigEnableToggle({
                folder: this.dirLightFolder,
                getEnabled: () => this.isEnabled(),
                getState: () => this.getEnableState(),
                getCount: () => ({
                    enabled: this.lights.reduce((count, light) => count + (light.param.enabled ? 1 : 0), 0),
                    total: this.lights.length,
                }),
                setEnabled: (enabled) => this.setEnabled(enabled),
                tooltip: "Scene spot lights",
            });

            const presets = this.dirLightFolder.addFolder({ title: "Light rigs", expanded: true });
            presets.addButton({ title: "Neutral three-point" }).on("click", () => {
                this.lights.forEach(light => light.applyRig(light.getRigDefaults()));
                (this.dirLightFolder as any).refresh?.();
            });
            presets.addButton({ title: "Warm key / cool fill" }).on("click", () => {
                this.lights[0]?.applyRig({ color: '#ffd3a1', intensity: 1.45, angle: 0.52, enabled: true });
                this.lights[1]?.applyRig({ color: '#9fc2ff', intensity: 0.48, angle: 0.9, enabled: true });
                this.lights[2]?.applyRig({ color: '#fff0d5', intensity: 0.65, enabled: true });
                (this.dirLightFolder as any).refresh?.();
            });
            presets.addButton({ title: "Legacy spots off" }).on("click", () => {
                this.lights.forEach(light => light.applyRig({ enabled: false }));
                (this.dirLightFolder as any).refresh?.();
            });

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
