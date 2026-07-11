import * as THREE from 'three';

import { BackSide, BoxGeometry, Camera, DoubleSide, Group, Material, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Texture, Vector3 } from "three";
import options from '../options';
import { Vecor3Copy } from '../../../helper/Easing';
import { hexToVec4Color, objV3Get, setUniformV4Array } from '../../../helper/ThreeHelper';
import { addTexture } from '../../../base/TextureLoader';
import { FolderApi } from 'tweakpane';
import { Hero } from './Hero/Hero';
import { MorphMesh } from './MorphMesh/MorphMesh';
import { addConfigDescriptionList, addConfigResetButton } from '../../../base/tweakpane/TweakpaneTools';
import { addConfigSectionBlade } from '../../../base/tweakpane/TweakpaneSectionTools';
import {
    SKY_BOX_APPEARANCE_INFO,
    SKY_BOX_GUI,
    SKY_BOX_HERO_INFO,
    SKY_BOX_MOTION_INFO,
} from './SkyBoxGuiMeta';


const bigWidth = 10000

export class SkyBox extends Group {

    config = {
        sky: {
            enabled: true,
            glow: 2.4,
            count: 420,
            saturation: 1.6,
            speed: 1.0,
            length: 1.4,
            width: 1.15,
            angle: 0,
            followHero: false,
            followGlowDelta: 0.5,
            followSpeedDelta: 0.75,
        }
    }

    saveConfig() {
        options.Set('sky_box_config', this.config);
    }

    shaderMat = new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        uniforms: {
            uTime: { value: 4.5 },
            uMainColor: { value: new THREE.Vector4() },
            uGlow: { value: 2.4 },
            uLineCount: { value: 420.0 },
            uSaturation: { value: 1.6 },
            uLineSpeed: { value: 1.0 },
            uLineLength: { value: 1.4 },
            uLineWidth: { value: 1.15 },
            uDirectionAngle: { value: 0.0 },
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
        fragmentShader: require("./shaders/SkyBox/fragment.glsl"),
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
        sky.saturation = Number.isFinite(Number(sky.saturation)) ? Number(sky.saturation) : defaults.sky.saturation;
        sky.speed = Number.isFinite(Number(sky.speed)) ? Number(sky.speed) : defaults.sky.speed;
        sky.length = Number.isFinite(Number(sky.length)) ? Number(sky.length) : defaults.sky.length;
        sky.width = Number.isFinite(Number(sky.width)) ? Number(sky.width) : defaults.sky.width;
        sky.angle = Number.isFinite(Number(sky.angle)) ? Number(sky.angle) : 0;
        sky.followHero = sky.followHero === true;
        sky.followGlowDelta = Number.isFinite(Number(sky.followGlowDelta)) ? Number(sky.followGlowDelta) : defaults.sky.followGlowDelta;
        sky.followSpeedDelta = Number.isFinite(Number(sky.followSpeedDelta)) ? Number(sky.followSpeedDelta) : defaults.sky.followSpeedDelta;
        this._directionAngle = MathUtils.degToRad(sky.angle);
        this._animTime = Number(this.shaderMat.uniforms.uTime.value) || 4.5;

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
        const gui = SkyBox.guiFolder = options.gui.addFolder({
            title: SKY_BOX_GUI.folder,
            expanded: false
        });

        const saveAndRefresh = () => {
            this.visible = this.config.sky.enabled !== false;
            this.saveConfig();
            (gui as any).refresh?.();
        };
        addConfigSectionBlade({
            folder: gui,
            title: "Runtime",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_APPEARANCE_INFO.slice(0, 1) },
            reset: {
                target: this.config.sky,
                getDefaults: () => ({ enabled: true }),
                tooltip: "Reset SkyBox runtime",
                onReset: saveAndRefresh,
            },
        });
        gui.addInput(this.config.sky, "enabled", { label: "enabled" }).on('change', () => {
            this.config.sky.enabled = this.config.sky.enabled !== false;
            this.visible = this.config.sky.enabled;
            this.saveConfig();
        });

        const appearanceFolder = gui.addFolder({ title: "Streak appearance", expanded: false });
        addConfigDescriptionList({
            folder: appearanceFolder,
            expanded: false,
            items: SKY_BOX_APPEARANCE_INFO.slice(1),
        });
        addConfigResetButton({
            folder: appearanceFolder,
            target: this.config.sky,
            getDefaults: () => ({
                glow: 2.4,
                count: 420,
                saturation: 1.6,
                length: 1.4,
                width: 1.15,
            }),
            tooltip: "Reset streak appearance",
            onReset: saveAndRefresh,
        });
        appearanceFolder.addInput(this.config.sky, "glow", { min: 0, max: 8, step: 0.01 }).on('change', () => this.saveConfig());
        appearanceFolder.addInput(this.config.sky, "count", { min: 16, max: 1024, step: 1 }).on('change', () => this.saveConfig());
        appearanceFolder.addInput(this.config.sky, "saturation", { min: 0, max: 3, step: 0.01 }).on('change', () => this.saveConfig());
        appearanceFolder.addInput(this.config.sky, "length", { min: 0.1, max: 5, step: 0.01 }).on('change', () => this.saveConfig());
        appearanceFolder.addInput(this.config.sky, "width", { min: 0.1, max: 5, step: 0.01 }).on('change', () => this.saveConfig());

        addConfigSectionBlade({
            folder: gui,
            title: "Motion",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MOTION_INFO },
            reset: {
                target: this.config.sky,
                getDefaults: () => ({ speed: 1, angle: 0 }),
                tooltip: "Reset SkyBox motion",
                onReset: saveAndRefresh,
            },
        });
        gui.addInput(this.config.sky, "speed", { min: 0, max: 5, step: 0.01 }).on('change', () => this.saveConfig());
        gui.addInput(this.config.sky, "angle", { min: -180, max: 180, step: 0.1 }).on('change', () => this.saveConfig());

        addConfigSectionBlade({
            folder: gui,
            title: "Hero response",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_HERO_INFO },
            reset: {
                target: this.config.sky,
                getDefaults: () => ({
                    followHero: false,
                    followGlowDelta: 0.5,
                    followSpeedDelta: 0.75,
                }),
                tooltip: "Reset hero response",
                onReset: saveAndRefresh,
            },
        });
        gui.addInput(this.config.sky, "followHero", { label: "follow hero" }).on('change', () => {
            this.config.sky.followHero = this.config.sky.followHero === true;
            this.saveConfig();
        });
        gui.addInput(this.config.sky, "followGlowDelta", { label: "glow delta", min: 0, max: 1, step: 0.01 }).on('change', () => this.saveConfig());
        gui.addInput(this.config.sky, "followSpeedDelta", { label: "speed delta", min: 0, max: 5, step: 0.01 }).on('change', () => this.saveConfig());
    }

    private _tmpRight = new Vector3();
    private _tmpForward = new Vector3();
    private _directionAngle = 0;
    private _animTime = 4.5;
    private _prevHeroPos = new Vector3();
    private _prevWorldShift = new Vector3();
    private _tmpWorldShift = new Vector3();
    private _tmpBaseWorldVelocity = new Vector3();
    private _tmpWorldVelocity = new Vector3();
    private _tmpHeroVelocity = new Vector3();
    private _tmpTotalVelocity = new Vector3();
    private _tmpDeltaVelocity = new Vector3();
    private _hasMotionState = false;

    private _lerpAngle(current: number, target: number, alpha: number) {
        const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
        return current + delta * alpha;
    }

    private _wrapPeriodDelta(value: number, period: number) {
        if (!Number.isFinite(period) || period <= 0) return value;
        const half = period * 0.5;
        if (value > half) return value - period;
        if (value < -half) return value + period;
        return value;
    }

    private _syncMotionState(hero?: Hero | null, morphMesh?: MorphMesh | null) {
        if (!hero || !morphMesh) {
            this._hasMotionState = false;
            return;
        }
        this._prevHeroPos.copy(hero.posHero);
        this._prevWorldShift.copy(morphMesh.getFieldShiftWorld());
        this._hasMotionState = true;
    }

    private _resolveFollowState(hero?: Hero | null, camera?: Camera | null, morphMesh?: MorphMesh | null, delta = 0) {
        if (!hero || !camera || !morphMesh) {
            this._syncMotionState(hero, morphMesh);
            return null;
        }

        if (!this._hasMotionState) {
            this._syncMotionState(hero, morphMesh);
        }

        if (!this.config.sky.followHero) {
            this._syncMotionState(hero, morphMesh);
            return null;
        }

        this._tmpWorldShift.copy(morphMesh.getFieldShiftWorld());
        const worldPeriod = morphMesh.worldField.getWorldPeriod();
        const invDelta = 1 / Math.max(delta, 0.0001);

        this._tmpWorldVelocity.set(
            this._wrapPeriodDelta(this._tmpWorldShift.x - this._prevWorldShift.x, worldPeriod) * invDelta,
            0,
            this._wrapPeriodDelta(this._tmpWorldShift.z - this._prevWorldShift.z, worldPeriod) * invDelta,
        );

        this._tmpHeroVelocity.copy(hero.posHero).sub(this._prevHeroPos).multiplyScalar(invDelta);
        this._tmpTotalVelocity.copy(this._tmpWorldVelocity).add(this._tmpHeroVelocity).setY(0);
        this._tmpBaseWorldVelocity.set(
            -(morphMesh.worldField.speed?.x ?? 0),
            0,
            +(morphMesh.worldField.speed?.y ?? 0),
        );
        this._tmpDeltaVelocity.copy(this._tmpTotalVelocity).sub(this._tmpBaseWorldVelocity).setY(0);

        this._syncMotionState(hero, morphMesh);

        if (this._tmpDeltaVelocity.lengthSq() <= 0.0000001) {
            return {
                angle: null,
                glowAdd: 0,
                timeMul: 1,
            };
        }

        this._tmpRight.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
        this._tmpForward.crossVectors(camera.up, this._tmpRight).setY(0).normalize();

        const rightAmount = this._tmpDeltaVelocity.dot(this._tmpRight);
        const forwardAmount = this._tmpDeltaVelocity.dot(this._tmpForward);
        const followDelta = MathUtils.clamp(this.config.sky.followGlowDelta, 0, 1);
        const currentHorizontalSpeed = this._tmpDeltaVelocity.length();
        const extraForwardSpeed = forwardAmount;
        const angle = extraForwardSpeed < 0
            ? null
            : Math.atan2(rightAmount, Math.max(0.0001, forwardAmount)) * followDelta;

        const confHeroAny = hero.confHero as any;
        const moveSpeed = Math.max(
            0.0001,
            Number(confHeroAny?.move?.move_speed)
            || Number(confHeroAny?.movement?.speed?.z)
            || 0.3
        );
        const maxForwardSpeed = moveSpeed;
        const maxHorizontalSpeed = moveSpeed;
        const signedForwardPrc = MathUtils.clamp(extraForwardSpeed / maxForwardSpeed, -1, 1);
        const speedPrc = MathUtils.clamp(currentHorizontalSpeed / maxHorizontalSpeed, 0, 1);
        const timeMul = MathUtils.clamp(
            1 - signedForwardPrc * Math.max(0, this.config.sky.followSpeedDelta),
            -8,
            8
        );

        return {
            angle,
            glowAdd: speedPrc * followDelta,
            timeMul,
        };
    }

    update(delta: number, hero?: Hero | null, camera?: Camera | null, morphMesh?: MorphMesh | null) {
        const enabled = this.config.sky.enabled !== false;
        this.visible = enabled;
        if (!enabled) {
            this._syncMotionState(hero, morphMesh);
            return;
        }

        this.shaderMat.uniforms.uMainColor.value = hexToVec4Color(options.base.backColor, 1.);
        this.shaderMat.uniforms.uLineCount.value = this.config.sky.count;
        this.shaderMat.uniforms.uSaturation.value = this.config.sky.saturation;
        this.shaderMat.uniforms.uLineSpeed.value = this.config.sky.speed;
        this.shaderMat.uniforms.uLineLength.value = this.config.sky.length;
        this.shaderMat.uniforms.uLineWidth.value = this.config.sky.width;
        const baseAngle = MathUtils.degToRad(this.config.sky.angle);
        const followState = this._resolveFollowState(hero, camera, morphMesh, delta);
        const targetAngle = followState
            ? (followState.angle != null ? baseAngle + followState.angle : this._directionAngle)
            : baseAngle;
        this._directionAngle = this._lerpAngle(this._directionAngle, targetAngle, Math.min(1, delta * 6));
        this.shaderMat.uniforms.uDirectionAngle.value = this._directionAngle;
        this._animTime += delta * (followState?.timeMul ?? 1);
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
