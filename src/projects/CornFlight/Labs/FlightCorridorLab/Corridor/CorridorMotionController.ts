import * as THREE from "three";
import {
    clampUnitInput,
    CorridorMotionInput,
    CorridorMotionSettings,
    CorridorRuntimeState,
    CorridorSample,
    CorridorSampler,
    damp,
    wrapDistance,
} from "./CorridorTypes";

export type CorridorMotionRebaseOptions = {
    /** Новая пройденная дистанция внутри sampler; для маршрута от текущей позиции обычно 0. */
    distance?: number;
    speed?: number;
    /** Локальный offset относительно centerline нового sampler. */
    u?: number;
    v?: number;
    uVelocity?: number;
    vVelocity?: number;
    macroSteerU?: number;
    macroSteerV?: number;
    macroHoldTime?: number;
};

export type CorridorMotionWorldRebaseOptions = CorridorMotionRebaseOptions & {
    /** Проецировать фактическую world position на right/up нового route frame. */
    preserveWorldPosition?: boolean;
    /** Проецировать world velocity на tangent/right/up нового route frame. */
    preserveWorldVelocity?: boolean;
    /** Ограничить восстановленные u/v текущими радиусами нового corridor. */
    clampLocalOffset?: boolean;
};

/**
 * Минимальная структурная граница world-flow. `WorldFlowMotionState` совместим
 * с ней напрямую, но domain-solver не зависит от конкретного runtime-owner.
 */
export type CorridorMotionWorldBoundary = {
    readonly position: THREE.Vector3;
    readonly velocity: THREE.Vector3;
    readonly speed?: number;
};

export type CorridorMotionWorldAdoptionOptions = CorridorMotionRebaseOptions & {
    /** Ограничить восстановленные u/v текущим сечением нового sampler. */
    clampLocalOffset?: boolean;
};

export class CorridorMotionController {
    readonly state = new CorridorRuntimeState();

    private readonly _previousPosition = new THREE.Vector3();
    private readonly _rebasePosition = new THREE.Vector3();
    private readonly _rebaseVelocity = new THREE.Vector3();
    private readonly _rebaseOffset = new THREE.Vector3();
    private readonly _rebaseSample = new CorridorSample();
    private readonly _settings: CorridorMotionSettings;

    constructor(settings: CorridorMotionSettings) {
        this._settings = { ...settings };
        this.applySettings(settings);
        this.state.speed = this._settings.cruiseSpeed;
    }

    applySettings(settings: CorridorMotionSettings) {
        this._settings.minSpeed = Math.max(0, settings.minSpeed);
        this._settings.maxSpeed = Math.max(this._settings.minSpeed, settings.maxSpeed);
        this._settings.cruiseSpeed = THREE.MathUtils.clamp(settings.cruiseSpeed, this._settings.minSpeed, this._settings.maxSpeed);
        this._settings.acceleration = Math.max(0, settings.acceleration);
        this._settings.braking = Math.max(0, settings.braking);
        this._settings.speedResponse = Math.max(0, settings.speedResponse);
        this._settings.localImpulse = Math.max(0, settings.localImpulse);
        this._settings.localDrag = Math.max(0, settings.localDrag);
        this._settings.localCentering = Math.max(0, settings.localCentering);
        this._settings.localBoundarySpring = Math.max(0, settings.localBoundarySpring);
        this._settings.maxLocalVelocity = Math.max(0, settings.maxLocalVelocity);
        this._settings.inputDeadzone = THREE.MathUtils.clamp(settings.inputDeadzone, 0, 0.95);
        this._settings.macroDelay = Math.max(0, settings.macroDelay);
        this._settings.macroResponse = Math.max(0, settings.macroResponse);
        this._settings.macroReturn = Math.max(0, settings.macroReturn);
        this._settings.maxMacroSteerU = Math.max(0, settings.maxMacroSteerU);
        this._settings.maxMacroSteerV = Math.max(0, settings.maxMacroSteerV);
        return this;
    }

    setDistance(distance: number, sampler: CorridorSampler) {
        this.state.distance = sampler.closed
            ? wrapDistance(distance, sampler.length)
            : THREE.MathUtils.clamp(distance, 0, sampler.length);
        sampler.sample(this.state.distance, this.state.sample);
        this._updateWorldPose(0, sampler);
        return this;
    }

    setSpeed(speed: number, sampler: CorridorSampler) {
        this.state.speed = THREE.MathUtils.clamp(
            finiteOr(speed, this.state.speed),
            this._settings.minSpeed,
            this._settings.maxSpeed,
        );
        this._updateWorldPose(0, sampler);
        return this;
    }

    reset(sampler: CorridorSampler, distance = 0, speed = this._settings.cruiseSpeed) {
        this.state.reset();
        this.state.speed = THREE.MathUtils.clamp(speed, this._settings.minSpeed, this._settings.maxSpeed);
        return this.setDistance(distance, sampler);
    }

    rebase(
        sampler: CorridorSampler,
        speed: number,
        uVelocity = 0,
        vVelocity = 0,
        options: CorridorMotionRebaseOptions = {},
    ) {
        this.state.reset();
        this.state.speed = THREE.MathUtils.clamp(
            finiteOr(options.speed, speed),
            this._settings.minSpeed,
            this._settings.maxSpeed,
        );
        this.state.u = finiteOr(options.u, 0);
        this.state.v = finiteOr(options.v, 0);
        this.state.uVelocity = THREE.MathUtils.clamp(
            finiteOr(options.uVelocity, uVelocity),
            -this._settings.maxLocalVelocity,
            this._settings.maxLocalVelocity,
        );
        this.state.vVelocity = THREE.MathUtils.clamp(
            finiteOr(options.vVelocity, vVelocity),
            -this._settings.maxLocalVelocity,
            this._settings.maxLocalVelocity,
        );
        this.state.macroSteerU = THREE.MathUtils.clamp(
            finiteOr(options.macroSteerU, 0),
            -this._settings.maxMacroSteerU,
            this._settings.maxMacroSteerU,
        );
        this.state.macroSteerV = THREE.MathUtils.clamp(
            finiteOr(options.macroSteerV, 0),
            -this._settings.maxMacroSteerV,
            this._settings.maxMacroSteerV,
        );
        this.state.macroHoldTime = Math.max(0, finiteOr(options.macroHoldTime, 0));
        return this.setDistance(finiteOr(options.distance, 0), sampler);
    }

    /**
     * Переносит непрерывный локальный motion state на новый sampler. Если новая
     * centerline начинается из фактической world-позиции героя, caller передаёт
     * `{ u: 0, v: 0 }`, сохраняя при этом локальные скорости и macro charge.
     */
    rebasePreservingState(
        sampler: CorridorSampler,
        patch: CorridorMotionRebaseOptions = {},
    ) {
        const current = this.state;
        return this.rebase(
            sampler,
            finiteOr(patch.speed, current.speed),
            finiteOr(patch.uVelocity, current.uVelocity),
            finiteOr(patch.vVelocity, current.vVelocity),
            {
                distance: finiteOr(patch.distance, 0),
                speed: finiteOr(patch.speed, current.speed),
                u: finiteOr(patch.u, current.u),
                v: finiteOr(patch.v, current.v),
                uVelocity: finiteOr(patch.uVelocity, current.uVelocity),
                vVelocity: finiteOr(patch.vVelocity, current.vVelocity),
                macroSteerU: finiteOr(patch.macroSteerU, current.macroSteerU),
                macroSteerV: finiteOr(patch.macroSteerV, current.macroSteerV),
                macroHoldTime: finiteOr(patch.macroHoldTime, current.macroHoldTime),
            },
        );
    }

    /**
     * Переносит фактические world position/velocity в frame нового sampler.
     * В отличие от старого rebase локальные скорости не обнуляются при смене
     * маршрута, поэтому герой продолжает движение без бокового рывка.
     */
    rebasePreservingWorldState(
        sampler: CorridorSampler,
        options: CorridorMotionWorldRebaseOptions = {},
    ) {
        const current = this.state;
        const distance = finiteOr(options.distance, 0);
        const preservePosition = options.preserveWorldPosition !== false;
        const preserveVelocity = options.preserveWorldVelocity !== false;
        this._rebasePosition.copy(current.position);
        this._rebaseVelocity.copy(current.velocity);
        sampler.sample(distance, this._rebaseSample);

        this._rebaseOffset.copy(this._rebasePosition).sub(this._rebaseSample.position);
        let u = finiteOr(options.u, preservePosition
            ? this._rebaseOffset.dot(this._rebaseSample.right)
            : current.u);
        let v = finiteOr(options.v, preservePosition
            ? this._rebaseOffset.dot(this._rebaseSample.up)
            : current.v);
        if (options.clampLocalOffset === true) {
            u = THREE.MathUtils.clamp(u, -this._rebaseSample.radiusU, this._rebaseSample.radiusU);
            v = THREE.MathUtils.clamp(v, -this._rebaseSample.radiusV, this._rebaseSample.radiusV);
        }

        const hasWorldVelocity = preserveVelocity && this._rebaseVelocity.lengthSq() > 0.000001;
        const projectedSpeed = this._rebaseVelocity.dot(this._rebaseSample.tangent);
        const speed = finiteOr(options.speed, hasWorldVelocity && projectedSpeed > 0.001
            ? projectedSpeed
            : current.speed);
        const uVelocity = finiteOr(options.uVelocity, hasWorldVelocity
            ? this._rebaseVelocity.dot(this._rebaseSample.right)
            : current.uVelocity);
        const vVelocity = finiteOr(options.vVelocity, hasWorldVelocity
            ? this._rebaseVelocity.dot(this._rebaseSample.up)
            : current.vVelocity);

        return this.rebase(sampler, speed, uVelocity, vVelocity, {
            distance,
            speed,
            u,
            v,
            uVelocity,
            vVelocity,
            macroSteerU: finiteOr(options.macroSteerU, current.macroSteerU),
            macroSteerV: finiteOr(options.macroSteerV, current.macroSteerV),
            macroHoldTime: finiteOr(options.macroHoldTime, current.macroHoldTime),
        });
    }

    /**
     * Принимает внешний world-flow boundary и переносит его в frame sampler.
     * Первый опубликованный кадр сохраняет входные world position/velocity
     * буквально; route обязан начинаться из этой позиции, чтобы следующий
     * solver-step продолжил движение без продольной коррекции.
     */
    adoptWorldFlowState(
        sampler: CorridorSampler,
        boundary: CorridorMotionWorldBoundary,
        options: CorridorMotionWorldAdoptionOptions = {},
    ) {
        const distance = finiteOr(options.distance, 0);
        const macroSteerU = finiteOr(options.macroSteerU, this.state.macroSteerU);
        const macroSteerV = finiteOr(options.macroSteerV, this.state.macroSteerV);
        const macroHoldTime = finiteOr(options.macroHoldTime, this.state.macroHoldTime);
        this._rebasePosition.copy(boundary.position);
        this._rebaseVelocity.copy(boundary.velocity);
        sampler.sample(distance, this._rebaseSample);

        this._rebaseOffset.copy(this._rebasePosition).sub(this._rebaseSample.position);
        let u = finiteOr(options.u, this._rebaseOffset.dot(this._rebaseSample.right));
        let v = finiteOr(options.v, this._rebaseOffset.dot(this._rebaseSample.up));
        if (options.clampLocalOffset === true) {
            u = THREE.MathUtils.clamp(u, -this._rebaseSample.radiusU, this._rebaseSample.radiusU);
            v = THREE.MathUtils.clamp(v, -this._rebaseSample.radiusV, this._rebaseSample.radiusV);
        }

        const projectedSpeed = this._rebaseVelocity.dot(this._rebaseSample.tangent);
        const fallbackSpeed = finiteOr(boundary.speed, this._rebaseVelocity.length());
        const speed = finiteOr(options.speed, projectedSpeed > 0.000001
            ? projectedSpeed
            : fallbackSpeed);
        const uVelocity = finiteOr(
            options.uVelocity,
            this._rebaseVelocity.dot(this._rebaseSample.right),
        );
        const vVelocity = finiteOr(
            options.vVelocity,
            this._rebaseVelocity.dot(this._rebaseSample.up),
        );

        this.rebase(sampler, speed, uVelocity, vVelocity, {
            distance,
            speed,
            u,
            v,
            uVelocity,
            vVelocity,
            macroSteerU,
            macroSteerV,
            macroHoldTime,
        });

        // Boundary-кадр остаётся фактическим state предыдущего domain. Это не
        // даёт clamp/profile нового solver-а вставить скрытый teleport/impulse.
        this.state.position.copy(this._rebasePosition);
        this.state.velocity.copy(this._rebaseVelocity);
        this._previousPosition.copy(this.state.position);
        return this;
    }

    applyCaptureAssist(delta: number, response: number, strength: number, sampler: CorridorSampler) {
        const rate = Math.max(0, response) * THREE.MathUtils.clamp(strength, 0, 1);
        const dt = THREE.MathUtils.clamp(delta, 0, 0.1);
        this.state.u = damp(this.state.u, 0, rate, dt);
        this.state.v = damp(this.state.v, 0, rate, dt);
        this.state.uVelocity = damp(this.state.uVelocity, 0, rate * 1.35, dt);
        this.state.vVelocity = damp(this.state.vVelocity, 0, rate * 1.35, dt);
        this._updateWorldPose(0, sampler);
    }

    /**
     * Мягко притягивает локальное положение к выбранному сектору corridor.
     * Сектор остаётся частью arcade-control, а macro-route и world frame не меняются.
     */
    applySectorTarget(
        delta: number,
        targetU: number,
        targetV: number,
        response: number,
        sampler: CorridorSampler,
    ) {
        const dt = THREE.MathUtils.clamp(delta, 0, 0.1);
        const radiusU = Math.max(0, this.state.sample.radiusU);
        const radiusV = Math.max(0, this.state.sample.radiusV);
        const safeU = THREE.MathUtils.clamp(targetU, -radiusU, radiusU);
        const safeV = THREE.MathUtils.clamp(targetV, -radiusV, radiusV);
        const rate = Math.max(0, response);
        this.state.u = damp(this.state.u, safeU, rate, dt);
        this.state.v = damp(this.state.v, safeV, rate, dt);
        this.state.uVelocity = damp(this.state.uVelocity, 0, rate * 1.35, dt);
        this.state.vVelocity = damp(this.state.vVelocity, 0, rate * 1.35, dt);
        this._updateWorldPose(0, sampler);
        return this.state;
    }

    update(delta: number, input: CorridorMotionInput, sampler: CorridorSampler) {
        const dt = THREE.MathUtils.clamp(delta, 0, 0.1);
        const inputU = clampUnitInput(input.u, this._settings.inputDeadzone);
        const inputV = clampUnitInput(input.v, this._settings.inputDeadzone);
        const throttle = clampUnitInput(input.throttle, this._settings.inputDeadzone);
        const targetSpeed = throttle > 0
            ? THREE.MathUtils.lerp(this._settings.cruiseSpeed, this._settings.maxSpeed, throttle)
            : THREE.MathUtils.lerp(this._settings.cruiseSpeed, this._settings.minSpeed, -throttle);
        const speedRate = targetSpeed >= this.state.speed ? this._settings.acceleration : this._settings.braking;
        this.state.speed = damp(this.state.speed, targetSpeed, speedRate * this._settings.speedResponse, dt);
        this.state.distance += this.state.speed * dt;
        this.state.distance = sampler.closed
            ? wrapDistance(this.state.distance, sampler.length)
            : THREE.MathUtils.clamp(this.state.distance, 0, sampler.length);

        this.state.uVelocity += inputU * this._settings.localImpulse * dt;
        this.state.vVelocity += inputV * this._settings.localImpulse * dt;
        const localDrag = Math.exp(-this._settings.localDrag * dt);
        this.state.uVelocity *= localDrag;
        this.state.vVelocity *= localDrag;
        if (inputU === 0) this.state.uVelocity -= this.state.u * this._settings.localCentering * dt;
        if (inputV === 0) this.state.vVelocity -= this.state.v * this._settings.localCentering * dt;
        this.state.uVelocity = THREE.MathUtils.clamp(this.state.uVelocity, -this._settings.maxLocalVelocity, this._settings.maxLocalVelocity);
        this.state.vVelocity = THREE.MathUtils.clamp(this.state.vVelocity, -this._settings.maxLocalVelocity, this._settings.maxLocalVelocity);
        this.state.u += this.state.uVelocity * dt;
        this.state.v += this.state.vVelocity * dt;

        sampler.sample(this.state.distance, this.state.sample);
        this._applySoftBoundary(dt, this.state.sample.radiusU, "u", "uVelocity");
        this._applySoftBoundary(dt, this.state.sample.radiusV, "v", "vVelocity");
        this._updateMacroSteering(dt, inputU, inputV, input.macroSteering);
        this._updateWorldPose(dt, sampler);
        return this.state;
    }

    private _applySoftBoundary(
        delta: number,
        radius: number,
        valueKey: "u" | "v",
        velocityKey: "uVelocity" | "vVelocity",
    ) {
        const value = this.state[valueKey];
        const absolute = Math.abs(value);
        if (absolute <= radius) return;
        const overflow = absolute - radius;
        this.state[velocityKey] -= Math.sign(value) * overflow * this._settings.localBoundarySpring * delta;
        this.state[valueKey] = Math.sign(value) * Math.min(absolute, radius * 1.1);
    }

    private _updateMacroSteering(delta: number, inputU: number, inputV: number, enabled: boolean) {
        const inputLengthSq = inputU * inputU + inputV * inputV;
        this.state.macroHoldTime = enabled && inputLengthSq > 0.01
            ? this.state.macroHoldTime + delta
            : Math.max(0, this.state.macroHoldTime - delta * 2);
        const active = enabled && this.state.macroHoldTime >= this._settings.macroDelay;
        const targetU = active ? inputU * this._settings.maxMacroSteerU : 0;
        const targetV = active ? inputV * this._settings.maxMacroSteerV : 0;
        const response = active ? this._settings.macroResponse : this._settings.macroReturn;
        this.state.macroSteerU = damp(this.state.macroSteerU, targetU, response, delta);
        this.state.macroSteerV = damp(this.state.macroSteerV, targetV, response, delta);
    }

    private _updateWorldPose(delta: number, sampler: CorridorSampler) {
        this._previousPosition.copy(this.state.position);
        sampler.sample(this.state.distance, this.state.sample);
        this.state.position.copy(this.state.sample.position)
            .addScaledVector(this.state.sample.right, this.state.u)
            .addScaledVector(this.state.sample.up, this.state.v);
        this.state.orientation.copy(this.state.sample.orientation);
        if (delta > 0.000001) {
            this.state.velocity.copy(this.state.position).sub(this._previousPosition).multiplyScalar(1 / delta);
        } else {
            this.state.velocity.copy(this.state.sample.tangent).multiplyScalar(this.state.speed)
                .addScaledVector(this.state.sample.right, this.state.uVelocity)
                .addScaledVector(this.state.sample.up, this.state.vVelocity);
        }
    }
}

function finiteOr(value: number | undefined, fallback: number) {
    return Number.isFinite(value) ? value as number : fallback;
}
