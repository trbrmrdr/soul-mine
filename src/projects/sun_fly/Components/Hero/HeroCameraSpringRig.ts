import { Vector3 } from "three";

import { smoothDampVector3 } from "../../Physics/DampedVector3";
import type { HeroCameraConfig } from "./HeroCameraConfig";

type BoundedSpringDebug = {
    target_step: number;
    lag: number;
    radius_k: number;
    spring_speed: number;
    constrained: number;
};

export type HeroCameraSpringRigDebug = {
    focus_target_step: number;
    focus_lag: number;
    focus_radius_k: number;
    focus_speed: number;
    focus_constrained: number;
    operator_target_step: number;
    operator_lag: number;
    operator_radius_k: number;
    operator_speed: number;
    operator_constrained: number;
};

class BoundedSpring3D {
    readonly value = new Vector3();
    readonly velocity = new Vector3();
    readonly target = new Vector3();

    private readonly _previousTarget = new Vector3();
    private readonly _targetVelocity = new Vector3();
    private readonly _relativeVelocity = new Vector3();
    private readonly _lag = new Vector3();
    private _initialized = false;

    reset(target: Vector3) {
        this.target.copy(target);
        this.value.copy(target);
        this.velocity.set(0, 0, 0);
        this._previousTarget.copy(target);
        this._targetVelocity.set(0, 0, 0);
        this._initialized = true;
    }

    update(
        target: Vector3,
        radius: number,
        smoothTime: number,
        delta: number,
        enabled: boolean,
        debug: BoundedSpringDebug,
    ) {
        const dt = Math.max(0, delta);
        this.target.copy(target);
        if (!this._initialized || !enabled || smoothTime <= 0.000001) {
            this.reset(target);
            this._writeDebug(debug, 0, 0, false);
            return this.value;
        }

        const targetStep = this.target.distanceTo(this._previousTarget);
        if (dt > 0.000001) {
            this._targetVelocity
                .copy(this.target)
                .sub(this._previousTarget)
                .divideScalar(dt);
        } else {
            this._targetVelocity.set(0, 0, 0);
        }
        this._previousTarget.copy(this.target);

        smoothDampVector3(
            this.value,
            this.target,
            this.velocity,
            Math.max(0.0001, smoothTime),
            dt,
            Infinity,
            true,
        );

        const safeRadius = Math.max(0, radius);
        const lagLength = this._lag.copy(this.value).sub(this.target).length();
        let constrained = false;
        if (safeRadius <= 0.000001) {
            this.value.copy(this.target);
            this.velocity.copy(this._targetVelocity);
        } else if (lagLength > safeRadius) {
            constrained = true;
            this._lag.multiplyScalar(1 / Math.max(0.000001, lagLength));
            this.value.copy(this.target).addScaledVector(this._lag, safeRadius);

            // На границе убирается только скорость наружу относительно
            // движущегося target. Касательное скольжение по сфере сохраняется.
            this._relativeVelocity.copy(this.velocity).sub(this._targetVelocity);
            const outwardSpeed = this._relativeVelocity.dot(this._lag);
            if (outwardSpeed > 0) {
                this.velocity.addScaledVector(this._lag, -outwardSpeed);
            }
        }

        this._writeDebug(debug, targetStep, safeRadius, constrained);
        return this.value;
    }

    private _writeDebug(
        debug: BoundedSpringDebug,
        targetStep: number,
        radius: number,
        constrained: boolean,
    ) {
        const lag = this.value.distanceTo(this.target);
        debug.target_step = targetStep;
        debug.lag = lag;
        debug.radius_k = radius > 0.000001
            ? Math.min(1, lag / radius)
            : 0;
        debug.spring_speed = this.velocity.length();
        debug.constrained = constrained ? 1 : 0;
    }
}

export class HeroCameraSpringRig {
    readonly focusTarget = new Vector3();
    readonly focusPoint = new Vector3();
    readonly operatorTarget = new Vector3();
    readonly operatorPoint = new Vector3();

    readonly debug: HeroCameraSpringRigDebug = {
        focus_target_step: 0,
        focus_lag: 0,
        focus_radius_k: 0,
        focus_speed: 0,
        focus_constrained: 0,
        operator_target_step: 0,
        operator_lag: 0,
        operator_radius_k: 0,
        operator_speed: 0,
        operator_constrained: 0,
    };

    private readonly _focusSpring = new BoundedSpring3D();
    private readonly _operatorSpring = new BoundedSpring3D();
    private readonly _focusDebug: BoundedSpringDebug = {
        target_step: 0,
        lag: 0,
        radius_k: 0,
        spring_speed: 0,
        constrained: 0,
    };
    private readonly _operatorDebug: BoundedSpringDebug = {
        target_step: 0,
        lag: 0,
        radius_k: 0,
        spring_speed: 0,
        constrained: 0,
    };

    constructor(private readonly _conf: HeroCameraConfig) {}

    snap(focusTarget: Vector3, operatorTarget: Vector3) {
        this._focusSpring.reset(focusTarget);
        this._operatorSpring.reset(operatorTarget);
        this.focusTarget.copy(focusTarget);
        this.focusPoint.copy(focusTarget);
        this.operatorTarget.copy(operatorTarget);
        this.operatorPoint.copy(operatorTarget);
        this._clearDebug(this._focusDebug);
        this._clearDebug(this._operatorDebug);
        this._syncDebug();
    }

    update(
        focusTarget: Vector3,
        operatorTarget: Vector3,
        delta: number,
        focusEnabled: boolean,
        operatorEnabled: boolean,
        snap: boolean,
    ) {
        this.focusTarget.copy(focusTarget);
        this.operatorTarget.copy(operatorTarget);
        if (snap) {
            this.snap(focusTarget, operatorTarget);
            return;
        }

        const focus = this._conf.spring_rig.focus;
        const operator = this._conf.spring_rig.operator;
        this.focusPoint.copy(this._focusSpring.update(
            focusTarget,
            focus.radius,
            focus.smooth_t,
            delta,
            focusEnabled,
            this._focusDebug,
        ));
        this.operatorPoint.copy(this._operatorSpring.update(
            operatorTarget,
            operator.radius,
            operator.smooth_t,
            delta,
            operatorEnabled,
            this._operatorDebug,
        ));
        this._syncDebug();
    }

    private _clearDebug(debug: BoundedSpringDebug) {
        debug.target_step = 0;
        debug.lag = 0;
        debug.radius_k = 0;
        debug.spring_speed = 0;
        debug.constrained = 0;
    }

    private _syncDebug() {
        this.debug.focus_target_step = this._focusDebug.target_step;
        this.debug.focus_lag = this._focusDebug.lag;
        this.debug.focus_radius_k = this._focusDebug.radius_k;
        this.debug.focus_speed = this._focusDebug.spring_speed;
        this.debug.focus_constrained = this._focusDebug.constrained;
        this.debug.operator_target_step = this._operatorDebug.target_step;
        this.debug.operator_lag = this._operatorDebug.lag;
        this.debug.operator_radius_k = this._operatorDebug.radius_k;
        this.debug.operator_speed = this._operatorDebug.spring_speed;
        this.debug.operator_constrained = this._operatorDebug.constrained;
    }
}
