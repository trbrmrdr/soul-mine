import * as THREE from "three";

import { BackSide, Camera, Group, MathUtils, Mesh, ShaderMaterial, SphereGeometry } from "three";
import { FolderApi } from "tweakpane";

import options from "../options";
import { addTexture } from "../../../base/TextureLoader";
import { hexToVec4Color } from "../../../helper/ThreeHelper";

const CLOUD_SKY_RADIUS = 10000;

export class CloudSkyBox extends Group {
    config = {
        cloudSky: {
            enabled: false,
            followCamera: true,
            skyAlpha: 1.0,
            opacity: 0.78,
            sunAlpha: 1.0,
            brightness: 1.0,
            coverage: 0.52,
            softness: 0.16,
            scale: 1.15,
            speed: 0.045,
            sunElevation: 22,
            sunAzimuth: -30,
            sunGlow: 1.0,
            cloudColorA: "#f4eadf",
            cloudColorB: "#95a6c5",
        }
    };

    static guiFolder: FolderApi | null = null;

    shaderMat = new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
        uniforms: {
            uMainColor: { value: new THREE.Vector4() },
            uTime: { value: 0.0 },
            uSkyAlpha: { value: 1.0 },
            uOpacity: { value: 0.78 },
            uSunAlpha: { value: 1.0 },
            uBrightness: { value: 1.0 },
            uCoverage: { value: 0.52 },
            uSoftness: { value: 0.16 },
            uScale: { value: 1.15 },
            uSpeed: { value: 0.045 },
            uSunElevation: { value: MathUtils.degToRad(22) },
            uSunAzimuth: { value: MathUtils.degToRad(-30) },
            uSunGlow: { value: 1.0 },
            uCloudColorA: { value: new THREE.Vector4() },
            uCloudColorB: { value: new THREE.Vector4() },
            iChannel0: {
                value: addTexture("noise", "./assets/color-noise.png"),
            },
        },
        vertexShader: `
        varying vec2 vUv;
        varying vec3 vPosition;

        void main() {
            vUv = uv;
            vPosition = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
        `,
        fragmentShader: require("./shaders/CloudSkyBox/fragment.glsl"),
    });

    cloudMesh: Mesh = new Mesh(
        new SphereGeometry(CLOUD_SKY_RADIUS, 64, 48),
        this.shaderMat,
    );

    private _animTime = 0;

    constructor() {
        super();

        const defaults = JSON.parse(JSON.stringify(this.config));
        this.config = options.Read("cloud_sky_box_config", this.config);

        const cloudSky = this.config.cloudSky;
        cloudSky.enabled = cloudSky.enabled === true;
        cloudSky.followCamera = cloudSky.followCamera !== false;
        cloudSky.skyAlpha = this._readNumber(cloudSky.skyAlpha, defaults.cloudSky.skyAlpha);
        cloudSky.opacity = this._readNumber(cloudSky.opacity, defaults.cloudSky.opacity);
        cloudSky.sunAlpha = this._readNumber(cloudSky.sunAlpha, defaults.cloudSky.sunAlpha);
        cloudSky.brightness = this._readNumber(cloudSky.brightness, defaults.cloudSky.brightness);
        cloudSky.coverage = this._readNumber(cloudSky.coverage, defaults.cloudSky.coverage);
        cloudSky.softness = this._readNumber(cloudSky.softness, defaults.cloudSky.softness);
        cloudSky.scale = this._readNumber(cloudSky.scale, defaults.cloudSky.scale);
        cloudSky.speed = this._readNumber(cloudSky.speed, defaults.cloudSky.speed);
        cloudSky.sunElevation = this._readNumber(cloudSky.sunElevation, defaults.cloudSky.sunElevation);
        cloudSky.sunAzimuth = this._readNumber(cloudSky.sunAzimuth, defaults.cloudSky.sunAzimuth);
        cloudSky.sunGlow = this._readNumber(cloudSky.sunGlow, defaults.cloudSky.sunGlow);
        cloudSky.cloudColorA = String(cloudSky.cloudColorA ?? defaults.cloudSky.cloudColorA);
        cloudSky.cloudColorB = String(cloudSky.cloudColorB ?? defaults.cloudSky.cloudColorB);

        this.renderOrder = -995;
        this.cloudMesh.userData.bloom = false;
        this.cloudMesh.frustumCulled = false;
        this.cloudMesh.renderOrder = -995;

        this.add(this.cloudMesh);
        this.visible = cloudSky.enabled;
    }

    saveConfig() {
        options.Set("cloud_sky_box_config", this.config);
    }

    initGUI() {
        // Legacy дальний фон: активный игровой слой неба — Cloud field (volume mesh).
        const gui = CloudSkyBox.guiFolder = options.gui.addFolder({
            title: "Cloud sky (legacy)",
            expanded: false,
        });

        gui.addInput(this.config.cloudSky, "enabled").on("change", () => {
            this.config.cloudSky.enabled = this.config.cloudSky.enabled === true;
            this.visible = this.config.cloudSky.enabled;
            this.saveConfig();
        });
        gui.addInput(this.config.cloudSky, "followCamera", { label: "follow camera" }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "skyAlpha", { label: "sky alpha", min: 0, max: 1, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "sunAlpha", { label: "sun alpha", min: 0, max: 1, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "brightness", { min: 0, max: 3, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "coverage", { min: 0, max: 1, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "softness", { min: 0.01, max: 0.5, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "scale", { min: 0.1, max: 4, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "speed", { min: -0.4, max: 0.4, step: 0.001 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "sunElevation", { label: "sun elevation", min: -15, max: 85, step: 0.1 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "sunAzimuth", { label: "sun azimuth", min: -180, max: 180, step: 0.1 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "sunGlow", { min: 0, max: 4, step: 0.01 }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "cloudColorA", { label: "light color" }).on("change", () => this.saveConfig());
        gui.addInput(this.config.cloudSky, "cloudColorB", { label: "shadow color" }).on("change", () => this.saveConfig());
    }

    update(delta: number, camera?: Camera | null) {
        const enabled = this.config.cloudSky.enabled === true;
        this.visible = enabled;
        if (!enabled) {
            return;
        }

        if (camera && this.config.cloudSky.followCamera) {
            // Облачный купол — чисто дальний фон, поэтому привязываем центр к камере,
            // чтобы убрать ложный параллакс и не ломать основной world-contract поверхности.
            this.position.copy(camera.position);
        }

        this._animTime += Math.max(0, delta);

        this.shaderMat.uniforms.uMainColor.value = hexToVec4Color(options.base.backColor, 1.0);
        this.shaderMat.uniforms.uTime.value = this._animTime;
        this.shaderMat.uniforms.uSkyAlpha.value = MathUtils.clamp(this.config.cloudSky.skyAlpha, 0, 1);
        this.shaderMat.uniforms.uOpacity.value = MathUtils.clamp(this.config.cloudSky.opacity, 0, 1);
        this.shaderMat.uniforms.uSunAlpha.value = MathUtils.clamp(this.config.cloudSky.sunAlpha, 0, 1);
        this.shaderMat.uniforms.uBrightness.value = Math.max(0, this.config.cloudSky.brightness);
        this.shaderMat.uniforms.uCoverage.value = MathUtils.clamp(this.config.cloudSky.coverage, 0, 1);
        this.shaderMat.uniforms.uSoftness.value = Math.max(0.001, this.config.cloudSky.softness);
        this.shaderMat.uniforms.uScale.value = Math.max(0.01, this.config.cloudSky.scale);
        this.shaderMat.uniforms.uSpeed.value =  this.config.cloudSky.speed;
        this.shaderMat.uniforms.uSunElevation.value = MathUtils.degToRad(this.config.cloudSky.sunElevation);
        this.shaderMat.uniforms.uSunAzimuth.value = MathUtils.degToRad(this.config.cloudSky.sunAzimuth);
        this.shaderMat.uniforms.uSunGlow.value = Math.max(0, this.config.cloudSky.sunGlow);
        this.shaderMat.uniforms.uCloudColorA.value = hexToVec4Color(this.config.cloudSky.cloudColorA, 1.0);
        this.shaderMat.uniforms.uCloudColorB.value = hexToVec4Color(this.config.cloudSky.cloudColorB, 1.0);
    }

    dispose() {
        this.cloudMesh.removeFromParent();
        this.cloudMesh.geometry?.dispose?.();
        this.shaderMat.dispose();
        this.removeFromParent();
    }

    private _readNumber(value: unknown, fallback: number) {
        const next = Number(value);
        return Number.isFinite(next) ? next : fallback;
    }
}
