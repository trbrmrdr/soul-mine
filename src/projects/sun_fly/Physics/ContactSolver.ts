import { Vector3 } from "three";

import { clamp01 } from "../../../helper/Easing";
import { FieldSample } from "./FieldSample";

export type ContactSolverConfig = {
    mass: number;
    restitution: number;
    impact_t: number;
};

export type ContactSolverState = {
    grounded: boolean;
    boundary_acc: Vector3;
    stick_acc: Vector3;
    contact_normal_acc: Vector3;
    contact_tangent_acc: Vector3;
};

export function createContactSolverState(): ContactSolverState {
    return {
        grounded: false,
        boundary_acc: new Vector3(),
        stick_acc: new Vector3(),
        contact_normal_acc: new Vector3(),
        contact_tangent_acc: new Vector3(),
    };
}

const _safeNormal = new Vector3();
const _prevVelocity = new Vector3();
const _targetVelocity = new Vector3();
const _tangent = new Vector3();
const _normalPart = new Vector3();
const _accel = new Vector3();

export function solveFieldContact(
    position: Vector3,
    velocity: Vector3,
    field: FieldSample,
    delta: number,
    config: ContactSolverConfig,
    out: ContactSolverState,
) {
    const safeDelta = Math.max(0.0001, delta);
    const safeMass = Math.max(0.01, config.mass);
    const allowedDepth = Math.max(0, field.soft_depth);
    const blockK = clamp01(field.block_k);
    const stickK = clamp01(field.stick_k);

    _safeNormal.copy(field.normal);
    if (_safeNormal.lengthSq() <= 0.000001) {
        _safeNormal.set(0, 1, 0);
    } else {
        _safeNormal.normalize();
    }

    out.grounded = false;
    out.boundary_acc.set(0, 0, 0);
    out.stick_acc.set(0, 0, 0);
    out.contact_normal_acc.set(0, 0, 0);
    out.contact_tangent_acc.set(0, 0, 0);

    _prevVelocity.copy(velocity);

    const violation = Math.max(0, (-allowedDepth) - field.phi);
    if (violation > 0 && blockK > 0) {
        const correction = violation * blockK;
        position.addScaledVector(_safeNormal, correction);
        out.boundary_acc.copy(_safeNormal).multiplyScalar(correction / safeDelta);
    }

    const contactZone = field.phi <= allowedDepth + 0.0001;
    const vn = _prevVelocity.dot(_safeNormal);
    _targetVelocity.copy(_prevVelocity);

    if (contactZone && vn < 0) {
        const restitution = clamp01(config.restitution) * blockK;
        _targetVelocity.addScaledVector(_safeNormal, -(1 + restitution) * vn * blockK);
    }

    if (contactZone) {
        _normalPart.copy(_safeNormal).multiplyScalar(_targetVelocity.dot(_safeNormal));
        _tangent.copy(_targetVelocity).sub(_normalPart);
        _tangent.multiplyScalar(Math.max(0, 1 - clamp01(field.friction_k) * blockK));
        _targetVelocity.copy(_normalPart).add(_tangent);

        if (stickK > 0) {
            const outward = Math.max(0, _targetVelocity.dot(_safeNormal));
            if (outward > 0) {
                const stickDelta = outward * stickK;
                _targetVelocity.addScaledVector(_safeNormal, -stickDelta);
                out.stick_acc.copy(_safeNormal).multiplyScalar(-stickDelta / safeDelta);
            }
        }
    }

    const impactTime = Math.max(0.001, config.impact_t * safeMass);
    const blend = 1 - Math.exp(-safeDelta / impactTime);
    velocity.lerp(_targetVelocity, blend);

    _accel.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
    out.contact_normal_acc.copy(_safeNormal).multiplyScalar(_accel.dot(_safeNormal));
    out.contact_tangent_acc.copy(_accel).sub(out.contact_normal_acc);
    out.grounded = contactZone && velocity.dot(_safeNormal) <= 0.0001;
    return out;
}
