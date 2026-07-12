import {
    AdditiveBlending,
    BackSide,
    BufferAttribute,
    Camera,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    MathUtils,
    Mesh,
    Quaternion,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";

import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import type { SkyBoxStarVolumeConfig } from "../SkyBoxConfig";
import type { SkyBoxMotionSource } from "./SkyBoxOriginalRenderer";

const MAX_STARS = 4096;
const TAU = Math.PI * 2;

const createRandom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state += 0x6D2B79F5;
        let value = state;
        value = Math.imul(value ^ value >>> 15, value | 1);
        value ^= value + Math.imul(value ^ value >>> 7, value | 61);
        return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
};

const wrapSigned = (value: number, period: number) => {
    const half = period * 0.5;
    return ((value + half) % period + period) % period - half;
};

export class SkyBoxStarVolumeRenderer extends Group {
    readonly runtime = {
        speed_raw: 0,
        speed_scaled: 0,
        speed_t: 0,
        effect_target: 0,
        effect: 0,
        direction_x: 0,
        direction_y: 0,
        direction_z: -1,
        travel_speed: 0,
        trail_length: 0,
        rgb_spread: 0,
        active_stars: 0,
    };

    readonly starMaterial = new ShaderMaterial({
        transparent: true,
        blending: AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            uResolution: { value: new Vector2(1, 1) },
            uTravelOffset: { value: new Vector3() },
            uDirection: { value: new Vector3(0, 0, -1) },
            uTime: { value: 0 },
            uEffect: { value: 0 },
            uVolumeSize: { value: 720 },
            uSizeRange: { value: new Vector2(0.85, 2.1) },
            uBrightnessRange: { value: new Vector2(0.45, 1.15) },
            uTwinkle: { value: 0.45 },
            uTrailLength: { value: 0 },
            uStreakWidth: { value: 1 },
            uGlow: { value: 1.25 },
            uRgbSpread: { value: 0 },
            uSaturation: { value: 1 },
            uColorMode: { value: 0 },
            uDebugMode: { value: 0 },
        },
        vertexShader: require("../shaders/SkyBox/starVolume.vertex.glsl"),
        fragmentShader: require("../shaders/SkyBox/starVolume.fragment.glsl"),
    });

    private readonly _backgroundMaterial = new ShaderMaterial({
        side: BackSide,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
            void main() {
                vec3 viewPosition = mat3(viewMatrix) * position;
                gl_Position = projectionMatrix * vec4(viewPosition, 1.0);
            }
        `,
        fragmentShader: `
            void main() {
                gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            }
        `,
    });
    private readonly _background = new Mesh(
        new SphereGeometry(10, 20, 12),
        this._backgroundMaterial,
    );
    private readonly _geometry = new InstancedBufferGeometry();
    private readonly _stars = new Mesh(this._geometry, this.starMaterial);
    private readonly _drawingBufferSize = new Vector2();
    private readonly _rawVelocity = new Vector3();
    private readonly _targetDirection = new Vector3(0, 0, -1);
    private readonly _direction = new Vector3(0, 0, -1);
    private readonly _travelOffset = new Vector3();
    private readonly _manualRight = new Vector3(1, 0, 0);
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _deltaRotation = new Quaternion();
    private readonly _stepRotation = new Quaternion();
    private _effectResponseT = 0;
    private _elapsed = 0;
    private _geometrySeed = -1;
    private _geometryVolumeSize = -1;
    private _hasDirection = false;

    constructor(private readonly _config: SkyBoxStarVolumeConfig) {
        super();
        this.renderOrder = -1000;

        this._background.renderOrder = -1000;
        this._background.frustumCulled = false;
        this._background.userData.bloom = false;
        this._stars.renderOrder = -900;
        this._stars.frustumCulled = false;
        this._stars.userData.bloom = false;
        this._stars.onBeforeRender = (renderer) => {
            renderer.getDrawingBufferSize(this._drawingBufferSize);
            this.starMaterial.uniforms.uResolution.value.copy(this._drawingBufferSize);
        };

        this._geometry.setAttribute("position", new BufferAttribute(new Float32Array([
            0, -1, 0,
            1, -1, 0,
            1, 1, 0,
            0, -1, 0,
            1, 1, 0,
            0, 1, 0,
        ]), 3));
        this.add(this._background, this._stars);
        this._syncGeometry(true);
    }

    private _syncGeometry(force = false) {
        const seed = Math.floor(this._config.seed);
        const volumeSize = this._config.volumeSize;
        if (!force && seed === this._geometrySeed && volumeSize === this._geometryVolumeSize) {
            this._geometry.instanceCount = this._config.count;
            return;
        }

        this._geometrySeed = seed;
        this._geometryVolumeSize = volumeSize;
        const random = createRandom(seed);
        const halfSize = volumeSize * 0.5;
        const positions = new Float32Array(MAX_STARS * 3);
        const data = new Float32Array(MAX_STARS * 4);
        const styles = new Float32Array(MAX_STARS * 3);

        for (let i = 0; i < MAX_STARS; i++) {
            const positionOffset = i * 3;
            positions[positionOffset] = (random() * 2 - 1) * halfSize;
            positions[positionOffset + 1] = (random() * 2 - 1) * halfSize;
            positions[positionOffset + 2] = (random() * 2 - 1) * halfSize;

            const dataOffset = i * 4;
            data[dataOffset] = random();
            data[dataOffset + 1] = random();
            data[dataOffset + 2] = 1.2 + random() * 4.4;
            data[dataOffset + 3] = random() * TAU;

            styles[positionOffset] = random();
            styles[positionOffset + 1] = random();
            styles[positionOffset + 2] = random();
        }

        this._geometry.setAttribute("aStarPosition", new InstancedBufferAttribute(positions, 3));
        this._geometry.setAttribute("aStarData", new InstancedBufferAttribute(data, 4));
        this._geometry.setAttribute("aStarStyle", new InstancedBufferAttribute(styles, 3));
        this._geometry.instanceCount = this._config.count;
    }

    private _resolveVelocity(camera: Camera, source?: SkyBoxMotionSource | null) {
        if (this._config.followHero) {
            if (source?.getSkyMotionVelocity) {
                source.getSkyMotionVelocity(this._rawVelocity);
            } else {
                this._rawVelocity.set(0, 0, 0);
            }
            return;
        }

        camera.getWorldDirection(this._rawVelocity).normalize();
        this._rawVelocity.applyAxisAngle(this._worldUp, MathUtils.degToRad(this._config.manualYaw));
        this._manualRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        this._rawVelocity.applyAxisAngle(this._manualRight, MathUtils.degToRad(this._config.manualPitch));
        const manualSpeed = MathUtils.lerp(
            this._config.effectSpeedRange.min,
            this._config.effectSpeedRange.max,
            this._config.manualEffect,
        );
        this._rawVelocity.normalize().multiplyScalar(manualSpeed / Math.max(0.0001, this._config.inputScale));
    }

    private _updateDirection(delta: number) {
        if (this._rawVelocity.lengthSq() <= 0.0000001) return;
        this._targetDirection.copy(this._rawVelocity).normalize();
        if (!this._hasDirection) {
            this._direction.copy(this._targetDirection);
            this._hasDirection = true;
            return;
        }

        const linearBlend = 1 - Math.exp(-delta / Math.max(0.01, this._config.directionFollowTime));
        const angle = Math.acos(MathUtils.clamp(this._direction.dot(this._targetDirection), -1, 1));
        const angleT = MathUtils.clamp(angle / Math.PI, 0, 1);
        const curveGain = MathUtils.lerp(0.35, 2, evalCurve(this._config.directionCurve, angleT));
        const directionBlend = MathUtils.clamp(linearBlend * curveGain, 0, 1);
        this._deltaRotation.setFromUnitVectors(this._direction, this._targetDirection);
        this._stepRotation.identity().slerp(this._deltaRotation, MathUtils.clamp(directionBlend, 0, 1));
        this._direction.applyQuaternion(this._stepRotation).normalize();
    }

    update(delta: number, camera: Camera, source?: SkyBoxMotionSource | null) {
        const dt = MathUtils.clamp(Number(delta) || 0, 0, 0.1);
        this._elapsed += dt;
        this._syncGeometry();
        this._resolveVelocity(camera, source);

        const speedRaw = this._rawVelocity.length();
        const speedScaled = speedRaw * this._config.inputScale;
        const speedSpan = Math.max(0.0001, this._config.effectSpeedRange.max - this._config.effectSpeedRange.min);
        const speedT = this._config.followHero
            ? MathUtils.clamp((speedScaled - this._config.effectSpeedRange.min) / speedSpan, 0, 1)
            : this._config.manualEffect;
        const effectTarget = evalCurve(this._config.effectCurve, speedT);
        const responseTime = effectTarget > evalCurve(this._config.effectCurve, this._effectResponseT)
            ? this._config.effectTimeRange.max
            : this._config.effectTimeRange.min;
        const responseStep = dt / Math.max(0.01, responseTime);
        this._effectResponseT = MathUtils.clamp(
            this._effectResponseT + MathUtils.clamp(speedT - this._effectResponseT, -responseStep, responseStep),
            0,
            1,
        );
        const effect = evalCurve(this._config.effectCurve, this._effectResponseT);

        this._updateDirection(dt);
        const travelSpeed = MathUtils.lerp(
            this._config.travelSpeedRange.min,
            this._config.travelSpeedRange.max,
            effect,
        );
        this._travelOffset.addScaledVector(this._direction, travelSpeed * dt);
        this._travelOffset.set(
            wrapSigned(this._travelOffset.x, this._config.volumeSize),
            wrapSigned(this._travelOffset.y, this._config.volumeSize),
            wrapSigned(this._travelOffset.z, this._config.volumeSize),
        );

        const trailLength = MathUtils.lerp(
            this._config.trailLengthRange.min,
            this._config.trailLengthRange.max,
            effect,
        );
        const rgbSpread = MathUtils.lerp(
            this._config.rgbSpreadRange.min,
            this._config.rgbSpreadRange.max,
            effect,
        );
        const colorMode = this._config.colorMode === "spectrum"
            ? 1
            : this._config.colorMode === "classic"
                ? 2
                : 0;
        const uniforms = this.starMaterial.uniforms;
        uniforms.uTravelOffset.value.copy(this._travelOffset);
        uniforms.uDirection.value.copy(this._direction);
        uniforms.uTime.value = this._elapsed;
        uniforms.uEffect.value = effect;
        uniforms.uVolumeSize.value = this._config.volumeSize;
        uniforms.uSizeRange.value.set(this._config.sizeRange.min, this._config.sizeRange.max);
        uniforms.uBrightnessRange.value.set(this._config.brightnessRange.min, this._config.brightnessRange.max);
        uniforms.uTwinkle.value = this._config.twinkle;
        uniforms.uTrailLength.value = trailLength;
        uniforms.uStreakWidth.value = this._config.streakWidth;
        uniforms.uGlow.value = this._config.glow;
        uniforms.uRgbSpread.value = rgbSpread;
        uniforms.uSaturation.value = this._config.saturation;
        uniforms.uColorMode.value = colorMode;
        uniforms.uDebugMode.value = this._config.debugMode;

        this.runtime.speed_raw = speedRaw;
        this.runtime.speed_scaled = speedScaled;
        this.runtime.speed_t = speedT;
        this.runtime.effect_target = effectTarget;
        this.runtime.effect = effect;
        this.runtime.direction_x = this._direction.x;
        this.runtime.direction_y = this._direction.y;
        this.runtime.direction_z = this._direction.z;
        this.runtime.travel_speed = travelSpeed;
        this.runtime.trail_length = trailLength;
        this.runtime.rgb_spread = rgbSpread;
        this.runtime.active_stars = this._config.count;
    }

    dispose() {
        this._stars.removeFromParent();
        this._background.removeFromParent();
        this._geometry.dispose();
        this.starMaterial.dispose();
        this._background.geometry.dispose();
        this._backgroundMaterial.dispose();
        this.removeFromParent();
    }
}
