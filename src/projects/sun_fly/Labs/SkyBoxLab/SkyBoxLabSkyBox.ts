import * as THREE from 'three';

import { BackSide, Camera, Group, Material, MathUtils, Mesh, ShaderMaterial, Vector3 } from "three";
import options from "../../options";
import { hexToVec4Color } from "../../../../helper/ThreeHelper";
import { addTexture } from "../../../../base/TextureLoader";
import { FolderApi } from 'tweakpane';
import { addConfigDescriptionList, addConfigResetButton, addCustomBezierControl, addLabeledSectionBlade } from "../../../../base/tweakpane/TweakpaneTools";
import { cloneCurve, curveFromUnknown, CURVE_PRESETS, evalCurve, type CurvePresetName } from "../../../../base/tweakpane/MotionCurve";
import {
    SKY_BOX_LOOK_INFO,
    SKY_BOX_MOTION_INFO,
    SKY_BOX_MOTION_MONITORS,
    SKY_BOX_RESPONSE_INFO,
    SKY_BOX_RESPONSE_MONITORS,
} from "./SkyBoxLabSkyBoxGuiMeta";


const bigWidth = 10000

type NumberInterval = {
    min: number;
    max: number;
};

export type SkyBoxMotionSource = {
    posHero?: Vector3;
    getSkyMotionVelocity: (out?: Vector3) => Vector3;
};

export type SkyBoxWorldSource = {
    getFieldShiftWorld: (mult?: number) => Vector3;
};

export function createSkyBoxLabSkyBoxDefaults() {
    return {
        sky: {
            enabled: true,
            glow: 2.4,
            count: 740,
            countRange: { min: 420, max: 1100 },
            saturation: 1.6,
            speed: 1.0,
            flowSpeed: 1.35,
            length: 1.4,
            width: 1.15,
            angle: 90,
            followHero: true,
            directionStrength: 1.0,
            followGlowDelta: 0.5,
            followSpeedDelta: 0.75,
            motionScale: 1.0,
            motionThreshold: 0.02,
            motionRange: 0.55,
            motionSpeedFrom: 0.08,
            motionSpeedTo: 2.2,
            motionSpeedRange: { min: 0.08, max: 2.2 },
            motionRiseTime: 1.05,
            motionFallTime: 0.72,
            motionTimeRange: { min: 0.72, max: 1.05 },
            motionCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
            motionCurvePreset: "ease_in_out" as CurvePresetName,
            directionFollowTime: 0.85,
            directionCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
            directionCurvePreset: "ease_in_out" as CurvePresetName,
            rgbSpread: 1.0,
            rgbSpreadRange: { min: 0.0, max: 1.0 },
            idleFlow: 0.0,
            debugMode: 0,
        },
    };
}

export class SkyBoxLabSkyBox extends Group {

    config = createSkyBoxLabSkyBoxDefaults();

    private _readFinite(value: unknown, fallback: number) {
        const next = Number(value);
        return Number.isFinite(next) ? next : fallback;
    }

    private _normalizeInterval(value: any, fallbackMin: number, fallbackMax: number, minLimit: number, maxLimit: number): NumberInterval {
        const min = MathUtils.clamp(this._readFinite(value?.min, fallbackMin), minLimit, maxLimit);
        const max = MathUtils.clamp(this._readFinite(value?.max, fallbackMax), minLimit, maxLimit);
        return {
            min: Math.min(min, max),
            max: Math.max(min, max),
        };
    }

    private _getCurvePreset(value: unknown, fallback: CurvePresetName): CurvePresetName {
        const key = String(value || "");
        if (key === "custom" || Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
            return key as CurvePresetName;
        }
        return fallback;
    }

    private _normalizeMotionConfigInPlace() {
        const sky = this.config.sky;
        const legacyFrom = Math.max(0, this._readFinite(sky.motionSpeedFrom, sky.motionThreshold));
        const legacyTo = Math.max(
            legacyFrom + 0.0001,
            this._readFinite(sky.motionSpeedTo, legacyFrom + Math.max(0.0001, sky.motionRange))
        );
        sky.motionSpeedRange = this._normalizeInterval(sky.motionSpeedRange, legacyFrom, legacyTo, 0, 10);
        sky.motionTimeRange = this._normalizeInterval(
            sky.motionTimeRange,
            this._readFinite(sky.motionFallTime, 0.72),
            this._readFinite(sky.motionRiseTime, 1.05),
            0.01,
            6
        );
        sky.motionCurve = curveFromUnknown(sky.motionCurve, CURVE_PRESETS.ease_in_out);
        sky.motionCurvePreset = this._getCurvePreset(sky.motionCurvePreset, "ease_in_out");
        if (sky.motionCurvePreset !== "custom") {
            const presetCurve = CURVE_PRESETS[sky.motionCurvePreset];
            if (presetCurve) {
                sky.motionCurve = cloneCurve(presetCurve);
            }
        }
        sky.motionSpeedFrom = sky.motionSpeedRange.min;
        sky.motionSpeedTo = sky.motionSpeedRange.max;
        sky.motionThreshold = sky.motionSpeedRange.min;
        sky.motionRange = Math.max(0.0001, sky.motionSpeedRange.max - sky.motionSpeedRange.min);
        sky.motionFallTime = sky.motionTimeRange.min;
        sky.motionRiseTime = sky.motionTimeRange.max;
        sky.countRange = this._normalizeInterval(sky.countRange, 420, this._readFinite(sky.count, 740), 16, 2048);
        sky.count = sky.countRange.max;
        sky.rgbSpreadRange = this._normalizeInterval(sky.rgbSpreadRange, 0, this._readFinite(sky.rgbSpread, 1.0), 0, 3);
        sky.rgbSpread = sky.rgbSpreadRange.max;
        sky.directionCurve = curveFromUnknown(sky.directionCurve, CURVE_PRESETS.ease_in_out);
        sky.directionCurvePreset = this._getCurvePreset(sky.directionCurvePreset, "ease_in_out");
        if (sky.directionCurvePreset !== "custom") {
            const presetCurve = CURVE_PRESETS[sky.directionCurvePreset];
            if (presetCurve) {
                sky.directionCurve = cloneCurve(presetCurve);
            }
        }
    }

    saveConfig() {
        this._normalizeMotionConfigInPlace();
        options.Set('sky_box_config', this.config);
    }

    shaderMat = new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        uniforms: {
            uTime: { value: 0.0 },
            uMainColor: { value: new THREE.Vector4() },
            uGlow: { value: 2.4 },
            uLineCount: { value: 420.0 },
            uStarDensity: { value: 1.0 },
            uSaturation: { value: 1.6 },
            uLineSpeed: { value: 1.0 },
            uLineLength: { value: 1.4 },
            uLineWidth: { value: 1.15 },
            uDirectionAngle: { value: 0.0 },
            uMotionAmount: { value: 0.0 },
            uRgbSpread: { value: 1.0 },
            uDebugMode: { value: 0.0 },
            iChannel0: {
                value: addTexture('noise', './assets/color-noise.png'),
            },
        },

        vertexShader: `
    
        varying vec2 vUv;
        varying vec3 vPosition;
        void main() {
            vUv = uv;
            vPosition = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position , 1.0 );
        }
        `,
        fragmentShader: require("./shaders/SkyBoxLab.fragment.glsl"),
    });

    materials: Material[] = []
    skyboxMesh: Mesh = new Mesh(
        new THREE.SphereGeometry(bigWidth, 64, 48),
        this.shaderMat
    );


    constructor() {
        super()
        const defaults = JSON.parse(JSON.stringify(this.config));
        this.config = options.Read('sky_box_config', this.config);
        const sky = this.config.sky;
        sky.enabled = sky.enabled !== false;
        sky.glow = Number.isFinite(Number(sky.glow)) ? Number(sky.glow) : defaults.sky.glow;
        sky.count = Number.isFinite(Number(sky.count)) ? Number(sky.count) : defaults.sky.count;
        sky.countRange = sky.countRange ?? defaults.sky.countRange;
        sky.saturation = Number.isFinite(Number(sky.saturation)) ? Number(sky.saturation) : defaults.sky.saturation;
        sky.speed = MathUtils.clamp(Number.isFinite(Number(sky.speed)) ? Number(sky.speed) : defaults.sky.speed, 0, 1);
        sky.flowSpeed = MathUtils.clamp(Number.isFinite(Number(sky.flowSpeed)) ? Number(sky.flowSpeed) : defaults.sky.flowSpeed, 0, 8);
        sky.length = Number.isFinite(Number(sky.length)) ? Number(sky.length) : defaults.sky.length;
        sky.width = Number.isFinite(Number(sky.width)) ? Number(sky.width) : defaults.sky.width;
        sky.angle = Number.isFinite(Number(sky.angle)) ? Number(sky.angle) : defaults.sky.angle;
        sky.followHero = sky.followHero === true;
        sky.directionStrength = Number.isFinite(Number(sky.directionStrength)) ? Number(sky.directionStrength) : defaults.sky.directionStrength;
        sky.followGlowDelta = Number.isFinite(Number(sky.followGlowDelta)) ? Number(sky.followGlowDelta) : defaults.sky.followGlowDelta;
        sky.followSpeedDelta = MathUtils.clamp(Number.isFinite(Number(sky.followSpeedDelta)) ? Number(sky.followSpeedDelta) : defaults.sky.followSpeedDelta, 0, 1);
        sky.motionScale = Number.isFinite(Number(sky.motionScale)) ? Number(sky.motionScale) : defaults.sky.motionScale;
        sky.motionThreshold = Number.isFinite(Number(sky.motionThreshold)) ? Number(sky.motionThreshold) : defaults.sky.motionThreshold;
        sky.motionRange = Number.isFinite(Number(sky.motionRange)) ? Number(sky.motionRange) : defaults.sky.motionRange;
        sky.motionSpeedFrom = Number.isFinite(Number(sky.motionSpeedFrom)) ? Number(sky.motionSpeedFrom) : defaults.sky.motionSpeedFrom;
        sky.motionSpeedTo = Number.isFinite(Number(sky.motionSpeedTo)) ? Number(sky.motionSpeedTo) : defaults.sky.motionSpeedTo;
        sky.motionRiseTime = Number.isFinite(Number(sky.motionRiseTime)) ? Number(sky.motionRiseTime) : defaults.sky.motionRiseTime;
        sky.motionFallTime = Number.isFinite(Number(sky.motionFallTime)) ? Number(sky.motionFallTime) : defaults.sky.motionFallTime;
        sky.motionSpeedRange = sky.motionSpeedRange ?? defaults.sky.motionSpeedRange;
        sky.motionTimeRange = sky.motionTimeRange ?? defaults.sky.motionTimeRange;
        sky.motionCurve = curveFromUnknown(sky.motionCurve, defaults.sky.motionCurve);
        sky.motionCurvePreset = this._getCurvePreset(sky.motionCurvePreset, defaults.sky.motionCurvePreset);
        sky.directionCurve = curveFromUnknown(sky.directionCurve, defaults.sky.directionCurve);
        sky.directionCurvePreset = this._getCurvePreset(sky.directionCurvePreset, defaults.sky.directionCurvePreset);
        this._normalizeMotionConfigInPlace();
        sky.directionFollowTime = Number.isFinite(Number(sky.directionFollowTime)) ? Number(sky.directionFollowTime) : defaults.sky.directionFollowTime;
        sky.rgbSpread = Number.isFinite(Number(sky.rgbSpread)) ? Number(sky.rgbSpread) : defaults.sky.rgbSpread;
        sky.rgbSpreadRange = sky.rgbSpreadRange ?? defaults.sky.rgbSpreadRange;
        sky.idleFlow = Number.isFinite(Number(sky.idleFlow)) ? Number(sky.idleFlow) : defaults.sky.idleFlow;
        sky.debugMode = MathUtils.clamp(Math.floor(Number.isFinite(Number(sky.debugMode)) ? Number(sky.debugMode) : defaults.sky.debugMode), 0, 3);
        this._directionAngle = MathUtils.degToRad(sky.angle);
        this._animTime = Number.isFinite(Number(this.shaderMat.uniforms.uTime.value))
            ? Number(this.shaderMat.uniforms.uTime.value)
            : 0;

        this.renderOrder = -1000;
        this.skyboxMesh.userData.bloom = false;
        this.skyboxMesh.frustumCulled = false;
        this.skyboxMesh.renderOrder = -1000;

        this.add(this.skyboxMesh);
        this.materials.push(this.shaderMat);
        this.visible = this.config.sky.enabled;
    }

    static guiFolder: FolderApi | null = null
    initGUI() {
        const gui = SkyBoxLabSkyBox.guiFolder = options.gui.addFolder({
            title: "SkyBox",
            expanded: false
        });

        const sky = this.config.sky;
        const save = () => this.saveConfig();
        const addReset = (folder: FolderApi, keys: readonly (keyof typeof sky)[], tooltip: string) => {
            addConfigResetButton({
                folder,
                target: sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createSkyBoxLabSkyBoxDefaults().sky;
                    return keys.reduce<Record<string, any>>((result, key) => {
                        result[key] = defaults[key];
                        return result;
                    }, {});
                },
                tooltip,
                onReset: save,
            });
        };
        addConfigResetButton({
            folder: gui,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createSkyBoxLabSkyBoxDefaults() as unknown as Record<string, any>,
            tooltip: "Reset SkyBox",
            onReset: save,
        });

        const lookFolder = gui.addFolder({
            title: "Stars / Color",
            expanded: true,
        });
        lookFolder.addInput(sky, "enabled").on('change', () => {
            this.config.sky.enabled = this.config.sky.enabled !== false;
            this.visible = this.config.sky.enabled;
            this.saveConfig();
        });
        lookFolder.addInput(sky, "glow", { min: 0, max: 8, step: 0.01 }).on('change', save);
        lookFolder.addInput(sky, "countRange", { label: "count_range", min: 16, max: 2048, step: 1 }).on('change', save);
        lookFolder.addInput(sky, "saturation", { min: 0, max: 3, step: 0.01 }).on('change', save);
        addLabeledSectionBlade({ folder: lookFolder, title: "Streak shape", accent: "#6ee7ff" });
        lookFolder.addInput(sky, "length", { min: 0.1, max: 5, step: 0.01 }).on('change', save);
        lookFolder.addInput(sky, "width", { min: 0.1, max: 5, step: 0.01 }).on('change', save);
        lookFolder.addInput(sky, "rgbSpreadRange", { label: "rgb_spread", min: 0, max: 3, step: 0.001 }).on('change', save);
        lookFolder.addInput(sky, "debugMode", {
            label: "debug",
            options: {
                final: 0,
                direction: 1,
                stars: 2,
                streaks: 3,
            },
        }).on('change', () => {
            sky.debugMode = MathUtils.clamp(Math.floor(Number(sky.debugMode) || 0), 0, 3);
            this.saveConfig();
        });
        addConfigDescriptionList({
            folder: lookFolder,
            expanded: false,
            items: SKY_BOX_LOOK_INFO,
        });
        addReset(lookFolder, ["enabled", "glow", "count", "countRange", "saturation", "length", "width", "rgbSpread", "rgbSpreadRange", "debugMode"], "Reset Stars / Color");

        const motionFolder = gui.addFolder({
            title: "Motion",
            expanded: true,
        });
        motionFolder.addInput(sky, "followHero", { label: "follow hero" }).on('change', () => {
            sky.followHero = sky.followHero === true;
            this.saveConfig();
        });
        motionFolder.addInput(sky, "speed", { label: "manual effect", min: 0, max: 1, step: 0.001 }).on('change', () => {
            this.config.sky.speed = MathUtils.clamp(Number(this.config.sky.speed) || 0, 0, 1);
            this.saveConfig();
        });
        motionFolder.addInput(sky, "flowSpeed", { label: "trail gain", min: 0, max: 8, step: 0.01 }).on('change', save);
        motionFolder.addInput(sky, "motionScale", { label: "input scale", min: 0, max: 2, step: 0.001 }).on('change', save);
        motionFolder.addInput(sky, "motionSpeedRange", { label: "effect_speed", min: 0, max: 10, step: 0.001 }).on('change', save);
        addCustomBezierControl({
            folder: motionFolder,
            model: sky,
            curveKey: "motionCurve",
            presetKey: "motionCurvePreset",
            labelPreset: "effect curve",
            labelCurve: "effect ramp",
            onChange: save,
        });
        addLabeledSectionBlade({ folder: motionFolder, title: "Follow response", accent: "#6ee7ff" });
        motionFolder.addInput(sky, "followGlowDelta", { label: "glow delta", min: 0, max: 1, step: 0.01 }).on('change', save);
        motionFolder.addInput(sky, "followSpeedDelta", { label: "time delta", min: 0, max: 1, step: 0.001 }).on('change', () => {
            sky.followSpeedDelta = MathUtils.clamp(Number(sky.followSpeedDelta) || 0, 0, 1);
            this.saveConfig();
        });
        addConfigDescriptionList({
            folder: motionFolder,
            expanded: false,
            items: SKY_BOX_MOTION_INFO,
            model: this._motionRuntime,
            monitors: SKY_BOX_MOTION_MONITORS,
        });
        addReset(motionFolder, ["followHero", "speed", "flowSpeed", "motionScale", "motionThreshold", "motionRange", "motionSpeedFrom", "motionSpeedTo", "motionSpeedRange", "motionCurve", "motionCurvePreset", "followGlowDelta", "followSpeedDelta"], "Reset Motion");

        const responseFolder = gui.addFolder({
            title: "Direction / Time",
            expanded: false,
        });
        responseFolder.addInput(sky, "motionTimeRange", { label: "effect_t", min: 0.01, max: 6, step: 0.01 }).on('change', save);
        responseFolder.addInput(sky, "directionFollowTime", { label: "direction_t", min: 0.01, max: 6, step: 0.01 }).on('change', save);
        addCustomBezierControl({
            folder: responseFolder,
            model: sky,
            curveKey: "directionCurve",
            presetKey: "directionCurvePreset",
            labelPreset: "direction curve",
            labelCurve: "direction ramp",
            onChange: save,
        });
        addLabeledSectionBlade({ folder: responseFolder, title: "Direction", accent: "#6ee7ff" });
        responseFolder.addInput(sky, "angle", { min: -180, max: 180, step: 0.1 }).on('change', save);
        responseFolder.addInput(sky, "directionStrength", { label: "direction", min: 0, max: 2, step: 0.001 }).on('change', save);
        responseFolder.addInput(sky, "idleFlow", { label: "idle speed", min: 0, max: 1, step: 0.001 }).on('change', save);
        addConfigDescriptionList({
            folder: responseFolder,
            expanded: false,
            items: SKY_BOX_RESPONSE_INFO,
            model: this._motionRuntime,
            monitors: SKY_BOX_RESPONSE_MONITORS,
        });
        addReset(responseFolder, ["motionRiseTime", "motionFallTime", "motionTimeRange", "directionFollowTime", "directionCurve", "directionCurvePreset", "angle", "directionStrength", "idleFlow"], "Reset Direction / Time");
    }

    private _tmpRight = new Vector3();
    private _tmpForward = new Vector3();
    private _directionAngle = 0;
    private _animTime = 0;
    private _motionAmount = 0;
    private _motionRuntime = {
        speed_raw: 0,
        speed_scaled: 0,
        speed_t: 0,
        motion_target: 0,
        motion: 0,
        manual: 0,
        star_count: 0,
        rgb_spread: 0,
        direction_angle_deg: 0,
        time_mul: 0,
        flow_rate: 0,
        shader_length: 0,
        shader_width: 0,
    };
    private _prevHeroPos = new Vector3();
    private _prevWorldShift = new Vector3();
    private _tmpDeltaVelocity = new Vector3();
    private _tmpMotionVelocity = new Vector3();
    private _hasMotionState = false;

    private _lerpAngle(current: number, target: number, alpha: number) {
        const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
        return current + delta * alpha;
    }

    private _syncMotionState(hero?: SkyBoxMotionSource | null, morphMesh?: SkyBoxWorldSource | null) {
        if (!hero || !morphMesh) {
            this._hasMotionState = false;
            return;
        }
        if (hero.posHero) {
            this._prevHeroPos.copy(hero.posHero);
        } else {
            this._prevHeroPos.set(0, 0, 0);
        }
        this._prevWorldShift.copy(morphMesh.getFieldShiftWorld());
        this._hasMotionState = true;
    }

    private _resolveFollowState(hero?: SkyBoxMotionSource | null, camera?: Camera | null, morphMesh?: SkyBoxWorldSource | null, delta = 0) {
        if (!hero || !camera || !morphMesh) {
            this._syncMotionState(hero, morphMesh);
            this._motionRuntime.speed_raw = 0;
            this._motionRuntime.speed_scaled = 0;
            this._motionRuntime.speed_t = 0;
            this._motionRuntime.motion_target = 0;
            this._motionRuntime.motion = this._motionAmount;
            this._motionRuntime.direction_angle_deg = 0;
            this._motionRuntime.time_mul = 0;
            return null;
        }

        if (!this._hasMotionState) {
            this._syncMotionState(hero, morphMesh);
        }

        if (!this.config.sky.followHero) {
            this._syncMotionState(hero, morphMesh);
            this._motionRuntime.speed_raw = 0;
            this._motionRuntime.speed_scaled = 0;
            this._motionRuntime.speed_t = 0;
            this._motionRuntime.motion_target = 0;
            this._motionRuntime.motion = 0;
            this._motionRuntime.direction_angle_deg = 0;
            this._motionRuntime.time_mul = 0;
            this._motionAmount += (0 - this._motionAmount) * Math.min(1, delta * 4);
            return null;
        }

        hero.getSkyMotionVelocity(this._tmpMotionVelocity);
        this._tmpDeltaVelocity.copy(this._tmpMotionVelocity).setY(0);
        this._syncMotionState(hero, morphMesh);

        const currentHorizontalSpeed = this._tmpDeltaVelocity.length();
        const motionScale = Math.max(0, Number(this.config.sky.motionScale) || 0);
        const speedRange = this._normalizeInterval(this.config.sky.motionSpeedRange, 0.08, 2.2, 0, 10);
        this.config.sky.motionSpeedRange = speedRange;
        const speedScaled = currentHorizontalSpeed * motionScale;
        const speedSpan = Math.max(0.0001, speedRange.max - speedRange.min);
        const speedT = MathUtils.clamp((speedScaled - speedRange.min) / speedSpan, 0, 1);
        const targetMotionAmount = evalCurve(this.config.sky.motionCurve, speedT);
        const timeRange = this._normalizeInterval(this.config.sky.motionTimeRange, 0.72, 1.05, 0.01, 6);
        this.config.sky.motionTimeRange = timeRange;
        const motionFollowTime = Math.max(
            0.01,
            targetMotionAmount > this._motionAmount
                ? timeRange.max
                : timeRange.min
        );
        const motionBlend = 1 - Math.exp(-Math.max(delta, 0) / motionFollowTime);
        this._motionAmount += (targetMotionAmount - this._motionAmount) * motionBlend;
        this._motionRuntime.speed_raw = currentHorizontalSpeed;
        this._motionRuntime.speed_scaled = speedScaled;
        this._motionRuntime.speed_t = speedT;
        this._motionRuntime.motion_target = targetMotionAmount;
        this._motionRuntime.motion = this._motionAmount;

        this._tmpRight.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
        this._tmpForward.crossVectors(camera.up, this._tmpRight).setY(0).normalize();

        const rightAmount = this._tmpDeltaVelocity.dot(this._tmpRight);
        const forwardAmount = this._tmpDeltaVelocity.dot(this._tmpForward);
        const followDelta = MathUtils.clamp(this.config.sky.followGlowDelta, 0, 1);
        const directionStrength = MathUtils.clamp(Number(this.config.sky.directionStrength) || 0, 0, 2);
        const angle = currentHorizontalSpeed <= 0.000001
            ? null
            : Math.atan2(rightAmount, forwardAmount) * directionStrength;
        const idleFlow = MathUtils.clamp(Number(this.config.sky.idleFlow) || 0, 0, 1);
        const timeMul = MathUtils.clamp(
            idleFlow + this._motionAmount * Math.max(0, this.config.sky.followSpeedDelta),
            0,
            8
        );
        this._motionRuntime.direction_angle_deg = angle == null ? 0 : MathUtils.radToDeg(angle);
        this._motionRuntime.time_mul = timeMul;

        return {
            angle,
            glowAdd: this._motionAmount * followDelta,
            timeMul,
            motionAmount: this._motionAmount,
        };
    }

    update(delta: number, hero?: SkyBoxMotionSource | null, camera?: Camera | null, morphMesh?: SkyBoxWorldSource | null) {
        const enabled = this.config.sky.enabled !== false;
        this.visible = enabled;
        if (!enabled) {
            this._syncMotionState(hero, morphMesh);
            return;
        }

        this.shaderMat.uniforms.uMainColor.value = hexToVec4Color(options.base.backColor, 1.);
        this.shaderMat.uniforms.uSaturation.value = this.config.sky.saturation;
        this.shaderMat.uniforms.uLineSpeed.value = Math.max(0, Number(this.config.sky.flowSpeed) || 0);
        this.shaderMat.uniforms.uLineLength.value = this.config.sky.length;
        this.shaderMat.uniforms.uLineWidth.value = this.config.sky.width;
        this.shaderMat.uniforms.uDebugMode.value = MathUtils.clamp(Math.floor(Number(this.config.sky.debugMode) || 0), 0, 3);
        const baseAngle = MathUtils.degToRad(this.config.sky.angle);
        const followState = this._resolveFollowState(hero, camera, morphMesh, delta);
        const manualMotionAmount = MathUtils.clamp(Number(this.config.sky.speed) || 0, 0, 1);
        if (!this.config.sky.followHero) {
            this._motionRuntime.speed_t = manualMotionAmount;
            this._motionRuntime.motion_target = manualMotionAmount;
            this._motionRuntime.motion = manualMotionAmount;
        }
        const motionAmount = this.config.sky.followHero
            ? (followState?.motionAmount ?? 0)
            : manualMotionAmount;
        const idleFlow = MathUtils.clamp(Number(this.config.sky.idleFlow) || 0, 0, 1);
        const manualTimeMul = MathUtils.clamp(
            idleFlow + Math.max(0, manualMotionAmount) * Math.max(0, this.config.sky.followSpeedDelta),
            0,
            8
        );
        const flowTimeMul = this.config.sky.followHero
            ? (followState?.timeMul ?? idleFlow)
            : manualTimeMul;
        const flowRate = flowTimeMul * Math.max(0, Number(this.config.sky.flowSpeed) || 0);
        this._motionRuntime.manual = manualMotionAmount;
        this._motionRuntime.motion = motionAmount;
        this._motionRuntime.time_mul = flowTimeMul;
        this._motionRuntime.flow_rate = flowRate;
        this._motionRuntime.shader_length = this.config.sky.length;
        this._motionRuntime.shader_width = this.config.sky.width;
        const countRange = this._normalizeInterval(this.config.sky.countRange, 420, this.config.sky.count, 16, 2048);
        this.config.sky.countRange = countRange;
        const maxStarCount = Math.max(16, countRange.max);
        const minDensity = MathUtils.clamp(countRange.min / maxStarCount, 0.01, 1);
        const starDensity = minDensity;
        this._motionRuntime.star_count = maxStarCount * starDensity;
        const rgbSpreadRange = this._normalizeInterval(this.config.sky.rgbSpreadRange, 0, this.config.sky.rgbSpread, 0, 3);
        this.config.sky.rgbSpreadRange = rgbSpreadRange;
        const rgbSpread = MathUtils.lerp(rgbSpreadRange.min, rgbSpreadRange.max, MathUtils.clamp(motionAmount, 0, 1));
        this._motionRuntime.rgb_spread = rgbSpread;
        this.shaderMat.uniforms.uRgbSpread.value = rgbSpread;
        this.shaderMat.uniforms.uLineCount.value = maxStarCount;
        this.shaderMat.uniforms.uStarDensity.value = starDensity;
        this.shaderMat.uniforms.uMotionAmount.value = motionAmount;
        const targetAngle = followState
            ? (followState.angle != null ? baseAngle + followState.angle : this._directionAngle)
            : baseAngle;
        const directionFollowTime = Math.max(0.01, Number(this.config.sky.directionFollowTime) || 0.85);
        const directionLinearBlend = 1 - Math.exp(-Math.max(delta, 0) / directionFollowTime);
        const directionBlend = evalCurve(this.config.sky.directionCurve, MathUtils.clamp(directionLinearBlend, 0, 1));
        this._directionAngle = this._lerpAngle(this._directionAngle, targetAngle, directionBlend);
        this.shaderMat.uniforms.uDirectionAngle.value = this._directionAngle;
        this._animTime += Math.max(0, delta) * flowTimeMul;
        this.shaderMat.uniforms.uTime.value = this._animTime;
        this.shaderMat.uniforms.uGlow.value = this.config.sky.glow + (followState?.glowAdd ?? 0);

        // this.skyboxMesh.rotation.x += 0.05 * delta;
        // this.skyboxMesh.rotation.y += 0.05 * delta;

    }

    dispose() {
        this.skyboxMesh.removeFromParent();
        this.skyboxMesh.geometry?.dispose?.();
        this.shaderMat.dispose();
        this.removeFromParent();
    }

}
