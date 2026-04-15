import { Vector3 } from "three";

import { clamp01 } from "../../../helper/Easing";
import { computeNearFieldWeight, FieldSample } from "./FieldSample";

export type NearFieldResponseConfig = {
    mass: number;
    contact_t: number;
};

export type NearFieldResponseState = {
    near: boolean;
    in_contact: boolean;
    inside: boolean;
    on_surface: boolean;
    penetrating: boolean;
    grounded: boolean;
    penetration_depth: number;
    boundary_w: number;
    contact_w: number;
    support_w: number;
    penetration_acc: Vector3;
    boundary_acc: Vector3;
    stick_acc: Vector3;
    slope_acc: Vector3;
    contact_normal_acc: Vector3;
    contact_tangent_acc: Vector3;
};

export function createNearFieldResponseState(): NearFieldResponseState {
    return {
        near: false,
        in_contact: false,
        inside: false,
        on_surface: false,
        penetrating: false,
        grounded: false,
        penetration_depth: 0,
        boundary_w: 0,
        contact_w: 0,
        support_w: 0,
        penetration_acc: new Vector3(),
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
const _tangentBefore = new Vector3();
const _tangent = new Vector3();
const _normalPart = new Vector3();
const _accel = new Vector3();
const _gravityNormal = new Vector3();
const _gravityTangent = new Vector3();
const _frictionDir = new Vector3();
const _relativeVelocity = new Vector3();

function computeContactWeight(phi: number, near_h: number, soft_depth: number) {
    const contactBand = Math.max(0.01, Math.min(Math.max(0.0001, near_h) * 0.25, 0.08));
    return clamp01(1 - Math.max(0, phi - Math.max(0, soft_depth)) / contactBand);
}

function computeSupportWeight(contactW: number, gravityDotNormal: number, gravityLen: number) {
    if (contactW <= 0.000001 || gravityLen <= 0.000001) return 0;
    return clamp01(contactW * Math.max(0, -gravityDotNormal) / gravityLen);
}

export function solveNearFieldResponse(
    position: Vector3,
    velocity: Vector3,
    field: FieldSample,
    delta: number,
    config: NearFieldResponseConfig,
    out: NearFieldResponseState,
) {
    const safeDelta = Math.max(0.0001, delta);
    const safeMass = Math.max(0.01, config.mass);
    const nearH = Math.max(0.0001, field.near_h);
    const allowedDepth = Math.max(0, field.soft_depth);
    const blockK = clamp01(field.block_k);
    const stickK = clamp01(field.stick_k);
    const dragK = Math.max(0, field.drag_k);
    const frictionK = clamp01(field.friction_k);
    const boundaryW = clamp01(
        Number.isFinite(field.boundary_w) ? field.boundary_w : computeNearFieldWeight(field.phi, nearH)
    );
    const contactW = computeContactWeight(field.phi, nearH, allowedDepth);
    const groundedBand = Math.max(0.01, Math.min(nearH * 0.15, 0.05));

    _safeNormal.copy(field.normal);
    if (_safeNormal.lengthSq() <= 0.000001) {
        _safeNormal.set(0, 1, 0);
    } else {
        _safeNormal.normalize();
    }

    const gravityLen = field.gravity_v.length();
    const gravityDotNormal = field.gravity_v.dot(_safeNormal);
    const penetrationDepth = Math.max(0, (-allowedDepth) - field.phi);

    out.near = boundaryW > 0.000001;
    out.in_contact = contactW > 0.000001 || penetrationDepth > 0.000001;
    out.inside = field.phi < 0;
    out.on_surface = Math.abs(field.phi) <= allowedDepth + groundedBand;
    out.penetrating = penetrationDepth > 0.000001;
    out.grounded = false;
    out.penetration_depth = penetrationDepth;
    out.boundary_w = boundaryW;
    out.contact_w = contactW;
    out.support_w = 0;
    out.penetration_acc.set(0, 0, 0);
    out.boundary_acc.set(0, 0, 0);
    out.stick_acc.set(0, 0, 0);
    out.slope_acc.set(0, 0, 0);
    out.contact_normal_acc.set(0, 0, 0);
    out.contact_tangent_acc.set(0, 0, 0);

    _prevVelocity.copy(velocity);
    _targetVelocity.copy(_prevVelocity);

    if (penetrationDepth > 0 && blockK > 0) {
        // Глубокое проникновение остаётся только численной стабилизацией.
        // Это не near-field ответ и его нужно хранить отдельно от boundary_acc.
        const correction = penetrationDepth * blockK;
        position.addScaledVector(_safeNormal, correction);
        out.penetration_acc.copy(_safeNormal).multiplyScalar(correction / safeDelta);
    }

    if (boundaryW > 0.000001) {
        // У границы важна относительная скорость тела к среде, а не абсолютная world-speed.
        // Это подготавливает ту же модель к будущим flow/air/space полям.
        _relativeVelocity.copy(_targetVelocity).sub(field.flow_v);
        const vn = _relativeVelocity.dot(_safeNormal);
        if (vn < 0 && blockK > 0) {
            const cancelDelta = -vn * blockK * boundaryW;
            _targetVelocity.addScaledVector(_safeNormal, cancelDelta);
            out.boundary_acc.addScaledVector(_safeNormal, cancelDelta / safeDelta);
        }

        _normalPart.copy(_safeNormal).multiplyScalar(_targetVelocity.dot(_safeNormal));
        _tangent.copy(_targetVelocity).sub(_normalPart);
        _tangentBefore.copy(_tangent);

        _gravityNormal.copy(_safeNormal).multiplyScalar(gravityDotNormal);
        _gravityTangent.copy(field.gravity_v).sub(_gravityNormal);

        const tangentSpeed = _tangent.length();
        const gravityTangentLen = _gravityTangent.length();
        const frictionAcc = Math.max(0, -gravityDotNormal) * frictionK * blockK * boundaryW;

        if (gravityTangentLen > 0.000001) {
            if (tangentSpeed <= 0.000001) {
                const slideAcc = Math.max(0, gravityTangentLen * boundaryW - frictionAcc);
                if (slideAcc > 0) {
                    _gravityTangent.multiplyScalar(slideAcc / gravityTangentLen);
                    _tangent.addScaledVector(_gravityTangent, safeDelta);
                }
            } else {
                _tangent.addScaledVector(_gravityTangent, safeDelta * boundaryW);
            }
        }

        const nextTangentSpeed = _tangent.length();
        if (nextTangentSpeed > 0.000001 && frictionAcc > 0) {
            _frictionDir.copy(_tangent).normalize();
            const frictionDelta = Math.min(nextTangentSpeed, frictionAcc * safeDelta);
            _tangent.addScaledVector(_frictionDir, -frictionDelta);
        }

        out.slope_acc.copy(_tangent).sub(_tangentBefore).multiplyScalar(1 / safeDelta);
        _targetVelocity.copy(_normalPart).add(_tangent);

        if (dragK > 0) {
            const dragBlend = 1 - Math.exp(-(dragK * boundaryW * safeDelta) / safeMass);
            _relativeVelocity.copy(_targetVelocity).sub(field.flow_v);
            _targetVelocity.addScaledVector(_relativeVelocity, -dragBlend);
        }

        if (stickK > 0) {
            const outward = Math.max(0, _targetVelocity.dot(_safeNormal));
            if (outward > 0) {
                const stickDelta = outward * stickK * boundaryW;
                _targetVelocity.addScaledVector(_safeNormal, -stickDelta);
                out.stick_acc.copy(_safeNormal).multiplyScalar(-stickDelta / safeDelta);
            }
        }
    }

    const contactTime = Math.max(0.001, config.contact_t * safeMass);
    const baseBlend = 1 - Math.exp(-safeDelta / contactTime);
    let blend = baseBlend * boundaryW;
    if (contactW > 0) {
        blend = Math.max(blend, baseBlend * contactW);
    }
    if (penetrationDepth > 0) {
        blend = Math.max(blend, baseBlend);
    }
    velocity.lerp(_targetVelocity, clamp01(blend));

    _accel.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
    out.contact_normal_acc.copy(_safeNormal).multiplyScalar(_accel.dot(_safeNormal));
    out.contact_tangent_acc.copy(_accel).sub(out.contact_normal_acc);

    _relativeVelocity.copy(velocity).sub(field.flow_v);
    out.support_w = computeSupportWeight(contactW, gravityDotNormal, gravityLen);
    out.grounded = out.support_w > 0.05
        && out.in_contact
        && field.phi <= allowedDepth + groundedBand
        && _relativeVelocity.dot(_safeNormal) <= 0.0001;
    return out;
}
