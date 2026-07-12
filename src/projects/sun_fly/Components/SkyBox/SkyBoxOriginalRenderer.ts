import * as THREE from "three";
import {
    BackSide,
    Camera,
    Group,
    MathUtils,
    Mesh,
    ShaderMaterial,
    Vector3,
} from "three";

import options from "../../options";
import { addTexture } from "../../../../base/TextureLoader";
import { hexToVec4Color } from "../../../../helper/ThreeHelper";
import type { SkyBoxLegacyConfig } from "../SkyBoxConfig";

const SKY_RADIUS = 10000;

export type SkyBoxMotionLimits = {
    cruiseSpeed: number;
    boostSpeed: number;
};

export type SkyBoxMotionSource = {
    posHero?: Vector3;
    confHero?: Record<string, any>;
    getSkyMotionVelocity?: (out?: Vector3) => Vector3;
    getSkyMotionLimits?: (out?: SkyBoxMotionLimits) => SkyBoxMotionLimits;
};

export type SkyBoxWorldSource = {
    getFieldShiftWorld: (mult?: number) => Vector3;
    worldField?: {
        getWorldPeriod?: () => number;
        speed?: { x?: number; y?: number };
    };
};

export class SkyBoxOriginalRenderer extends Group {
    readonly shaderMat = new ShaderMaterial({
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
        fragmentShader: require("../shaders/SkyBox/fragment.glsl"),
    });

    readonly skyboxMesh = new Mesh(
        new THREE.SphereGeometry(SKY_RADIUS, 64, 48),
        this.shaderMat,
    );
    private readonly _tmpRight = new Vector3();
    private readonly _tmpForward = new Vector3();
    private readonly _prevHeroPos = new Vector3();
    private readonly _prevWorldShift = new Vector3();
    private readonly _tmpWorldShift = new Vector3();
    private readonly _tmpBaseWorldVelocity = new Vector3();
    private readonly _tmpWorldVelocity = new Vector3();
    private readonly _tmpHeroVelocity = new Vector3();
    private readonly _tmpTotalVelocity = new Vector3();
    private readonly _tmpDeltaVelocity = new Vector3();
    private _directionAngle = 0;
    private _animTime = 4.5;
    private _hasMotionState = false;

    constructor(private readonly _config: SkyBoxLegacyConfig) {
        super();
        this._directionAngle = MathUtils.degToRad(_config.angle);
        this.renderOrder = -1000;
        this.skyboxMesh.userData.bloom = false;
        this.skyboxMesh.frustumCulled = false;
        this.skyboxMesh.renderOrder = -1000;
        this.add(this.skyboxMesh);
    }

    private _lerpAngle(current: number, target: number, alpha: number) {
        const angleDelta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
        return current + angleDelta * alpha;
    }

    private _wrapPeriodDelta(value: number, period: number) {
        if (!Number.isFinite(period) || period <= 0) return value;
        const half = period * 0.5;
        if (value > half) return value - period;
        if (value < -half) return value + period;
        return value;
    }

    private _syncMotionState(hero?: SkyBoxMotionSource | null, world?: SkyBoxWorldSource | null) {
        if (!hero || !world) {
            this._hasMotionState = false;
            return;
        }
        if (hero.posHero) {
            this._prevHeroPos.copy(hero.posHero);
        } else {
            this._prevHeroPos.set(0, 0, 0);
        }
        this._prevWorldShift.copy(world.getFieldShiftWorld());
        this._hasMotionState = true;
    }

    private _resolveFollowState(
        hero?: SkyBoxMotionSource | null,
        camera?: Camera | null,
        world?: SkyBoxWorldSource | null,
        delta = 0,
    ) {
        if (!hero || !camera || !world) {
            this._syncMotionState(hero, world);
            return null;
        }

        if (!this._hasMotionState) {
            this._syncMotionState(hero, world);
        }

        if (!this._config.followHero) {
            this._syncMotionState(hero, world);
            return null;
        }

        this._tmpWorldShift.copy(world.getFieldShiftWorld());
        const worldPeriod = world.worldField?.getWorldPeriod?.() ?? 0;
        const invDelta = 1 / Math.max(delta, 0.0001);

        this._tmpWorldVelocity.set(
            this._wrapPeriodDelta(this._tmpWorldShift.x - this._prevWorldShift.x, worldPeriod) * invDelta,
            0,
            this._wrapPeriodDelta(this._tmpWorldShift.z - this._prevWorldShift.z, worldPeriod) * invDelta,
        );

        if (hero.posHero) {
            this._tmpHeroVelocity.copy(hero.posHero).sub(this._prevHeroPos).multiplyScalar(invDelta);
        } else {
            this._tmpHeroVelocity.set(0, 0, 0);
        }
        this._tmpTotalVelocity.copy(this._tmpWorldVelocity).add(this._tmpHeroVelocity).setY(0);
        this._tmpBaseWorldVelocity.set(
            -(world.worldField?.speed?.x ?? 0),
            0,
            +(world.worldField?.speed?.y ?? 0),
        );
        this._tmpDeltaVelocity.copy(this._tmpTotalVelocity).sub(this._tmpBaseWorldVelocity).setY(0);

        this._syncMotionState(hero, world);

        if (this._tmpDeltaVelocity.lengthSq() <= 0.0000001) {
            return {
                angle: null as number | null,
                glowAdd: 0,
                timeMul: 1,
            };
        }

        this._tmpRight.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
        this._tmpForward.crossVectors(camera.up, this._tmpRight).setY(0).normalize();

        const rightAmount = this._tmpDeltaVelocity.dot(this._tmpRight);
        const forwardAmount = this._tmpDeltaVelocity.dot(this._tmpForward);
        const followDelta = MathUtils.clamp(this._config.followGlowDelta, 0, 1);
        const currentHorizontalSpeed = this._tmpDeltaVelocity.length();
        const angle = forwardAmount < 0
            ? null
            : Math.atan2(rightAmount, Math.max(0.0001, forwardAmount)) * followDelta;

        const moveSpeed = Math.max(
            0.0001,
            Number(hero.confHero?.move?.move_speed)
            || Number(hero.confHero?.movement?.speed?.z)
            || 0.3,
        );
        const signedForwardPrc = MathUtils.clamp(forwardAmount / moveSpeed, -1, 1);
        const speedPrc = MathUtils.clamp(currentHorizontalSpeed / moveSpeed, 0, 1);
        const timeMul = MathUtils.clamp(
            1 - signedForwardPrc * Math.max(0, this._config.followSpeedDelta),
            -8,
            8,
        );

        return {
            angle,
            glowAdd: speedPrc * followDelta,
            timeMul,
        };
    }

    update(
        delta: number,
        hero?: SkyBoxMotionSource | null,
        camera?: Camera | null,
        world?: SkyBoxWorldSource | null,
    ) {
        this.shaderMat.uniforms.uMainColor.value = hexToVec4Color(options.base.backColor, 1);
        this.shaderMat.uniforms.uLineCount.value = this._config.count;
        this.shaderMat.uniforms.uSaturation.value = this._config.saturation;
        this.shaderMat.uniforms.uLineSpeed.value = this._config.speed;
        this.shaderMat.uniforms.uLineLength.value = this._config.length;
        this.shaderMat.uniforms.uLineWidth.value = this._config.width;

        const baseAngle = MathUtils.degToRad(this._config.angle);
        const followState = this._resolveFollowState(hero, camera, world, delta);
        const targetAngle = followState
            ? (followState.angle != null ? baseAngle + followState.angle : this._directionAngle)
            : baseAngle;
        this._directionAngle = this._lerpAngle(this._directionAngle, targetAngle, Math.min(1, delta * 6));
        this.shaderMat.uniforms.uDirectionAngle.value = this._directionAngle;
        this._animTime += delta * (followState?.timeMul ?? 1);
        this.shaderMat.uniforms.uTime.value = this._animTime;
        this.shaderMat.uniforms.uGlow.value = this._config.glow + (followState?.glowAdd ?? 0);
    }

    syncMotionState(hero?: SkyBoxMotionSource | null, world?: SkyBoxWorldSource | null) {
        this._syncMotionState(hero, world);
    }

    dispose() {
        this.skyboxMesh.removeFromParent();
        this.skyboxMesh.geometry.dispose();
        this.shaderMat.dispose();
        this.removeFromParent();
    }
}
