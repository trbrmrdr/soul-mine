import { Vector3 } from "three";

import { clamp01 } from "../../../helper/Easing";
import { FieldSample } from "./FieldSample";

export type ContactSolverConfig = {
    mass: number;
    contact_t: number;
};

export type ContactSolverState = {
    grounded: boolean;
    boundary_acc: Vector3;
    stick_acc: Vector3;
    slope_acc: Vector3;
    contact_normal_acc: Vector3;
    contact_tangent_acc: Vector3;
};

export function createContactSolverState(): ContactSolverState {
    return {
        grounded: false,
        boundary_acc: new Vector3(),
        stick_acc: new Vector3(),
        slope_acc: new Vector3(),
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
const _gravityNormal = new Vector3();
const _gravityTangent = new Vector3();
const _frictionDir = new Vector3();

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
    out.slope_acc.set(0, 0, 0);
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
        _targetVelocity.addScaledVector(_safeNormal, -vn * blockK);
    }

    if (contactZone) {
        _normalPart.copy(_safeNormal).multiplyScalar(_targetVelocity.dot(_safeNormal));
        _tangent.copy(_targetVelocity).sub(_normalPart);

        const gravityDotNormal = field.gravity_v.dot(_safeNormal);
        _gravityNormal.copy(_safeNormal).multiplyScalar(gravityDotNormal);
        _gravityTangent.copy(field.gravity_v).sub(_gravityNormal);

        const tangentSpeed = _tangent.length();
        const gravityTangentLen = _gravityTangent.length();
        const frictionAcc = Math.max(0, -gravityDotNormal) * clamp01(field.friction_k) * blockK;

        if (tangentSpeed > 0.000001 && frictionAcc > 0) {
            _frictionDir.copy(_tangent).normalize();
            const frictionDelta = Math.min(tangentSpeed, frictionAcc * safeDelta);
            _tangent.addScaledVector(_frictionDir, -frictionDelta);
        }

        if (gravityTangentLen > 0.000001) {
            if (tangentSpeed <= 0.000001) {
                const slideAcc = Math.max(0, gravityTangentLen - frictionAcc);
                if (slideAcc > 0) {
                    _gravityTangent.multiplyScalar(slideAcc / gravityTangentLen);
                    _tangent.addScaledVector(_gravityTangent, safeDelta);
                }
            } else {
                _tangent.addScaledVector(_gravityTangent, safeDelta);
            }
        }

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

    const contactTime = Math.max(0.001, config.contact_t * safeMass);
    const blend = 1 - Math.exp(-safeDelta / contactTime);
    velocity.lerp(_targetVelocity, blend);

    _accel.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
    out.contact_normal_acc.copy(_safeNormal).multiplyScalar(_accel.dot(_safeNormal));
    out.contact_tangent_acc.copy(_accel).sub(out.contact_normal_acc);

    if (contactZone) {
        _normalPart.copy(_safeNormal).multiplyScalar(velocity.dot(_safeNormal));
        _tangent.copy(velocity).sub(_normalPart);

        const gravityDotNormal = field.gravity_v.dot(_safeNormal);
        _gravityNormal.copy(_safeNormal).multiplyScalar(gravityDotNormal);
        _gravityTangent.copy(field.gravity_v).sub(_gravityNormal);

        const tangentSpeed = _tangent.length();
        const gravityTangentLen = _gravityTangent.length();
        const frictionAcc = Math.max(0, -gravityDotNormal) * clamp01(field.friction_k) * blockK;

        if (gravityTangentLen > 0.000001) {
            if (tangentSpeed <= 0.000001) {
                const slideAcc = Math.max(0, gravityTangentLen - frictionAcc);
                if (slideAcc > 0) {
                    _gravityTangent.multiplyScalar(slideAcc / gravityTangentLen);
                    velocity.addScaledVector(_gravityTangent, safeDelta);
                    out.slope_acc.copy(_gravityTangent);
                }
            } else {
                _prevVelocity.copy(velocity);
                velocity.addScaledVector(_gravityTangent, safeDelta);

                _normalPart.copy(_safeNormal).multiplyScalar(velocity.dot(_safeNormal));
                _tangent.copy(velocity).sub(_normalPart);
                const nextTangentSpeed = _tangent.length();
                if (nextTangentSpeed > 0.000001 && frictionAcc > 0) {
                    _frictionDir.copy(_tangent).normalize();
                    const frictionDelta = Math.min(nextTangentSpeed, frictionAcc * safeDelta);
                    velocity.addScaledVector(_frictionDir, -frictionDelta);
                }

                out.slope_acc.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
            }
        }
    }

    out.grounded = contactZone && velocity.dot(_safeNormal) <= 0.0001;
    return out;
}
