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
    // Signed boundary distance after the solver's positional correction.
    // Keep it separate from FieldSample.phi: the sample weights still describe
    // the pre-response query and must not be left half-updated.
    resolved_phi: number;
    penetration_depth: number;
    correction_depth: number;
    emergency_correction: boolean;
    boundary_w: number;
    contact_w: number;
    support_w: number;
    field_w: number;
    penetration_acc: Vector3;
    hold_acc: Vector3;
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
        resolved_phi: 0,
        penetration_depth: 0,
        correction_depth: 0,
        emergency_correction: false,
        boundary_w: 0,
        contact_w: 0,
        support_w: 0,
        field_w: 0,
        penetration_acc: new Vector3(),
        hold_acc: new Vector3(),
        boundary_acc: new Vector3(),
        stick_acc: new Vector3(),
        slope_acc: new Vector3(),
        contact_normal_acc: new Vector3(),
        contact_tangent_acc: new Vector3(),
    };
}

export function clearNearFieldResponseState(
    out: NearFieldResponseState,
    resolvedPhi = 0,
) {
    out.near = false;
    out.in_contact = false;
    out.inside = false;
    out.on_surface = false;
    out.penetrating = false;
    out.grounded = false;
    out.resolved_phi = Number.isFinite(resolvedPhi) ? resolvedPhi : 0;
    out.penetration_depth = 0;
    out.correction_depth = 0;
    out.emergency_correction = false;
    out.boundary_w = 0;
    out.contact_w = 0;
    out.support_w = 0;
    out.field_w = 0;
    out.penetration_acc.set(0, 0, 0);
    out.hold_acc.set(0, 0, 0);
    out.boundary_acc.set(0, 0, 0);
    out.stick_acc.set(0, 0, 0);
    out.slope_acc.set(0, 0, 0);
    out.contact_normal_acc.set(0, 0, 0);
    out.contact_tangent_acc.set(0, 0, 0);
    return out;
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
const _holdVelocityDelta = new Vector3();

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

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
    const fieldH = Math.max(0.0001, Number(field.field_h) || nearH);
    const allowedDepth = Math.max(0, field.soft_depth);
    const blockK = clamp01(field.block_k);
    const holdK = clamp01(field.hold_k);
    const stickK = clamp01(field.stick_k);
    const dragK = Math.max(0, field.drag_k);
    const frictionK = clamp01(field.friction_k);
    const boundaryW = clamp01(
        Number.isFinite(field.boundary_w) ? field.boundary_w : computeNearFieldWeight(field.phi, nearH)
    );
    const fieldW = clamp01(Number.isFinite(field.field_w) ? field.field_w : boundaryW);
    const contactW = computeContactWeight(field.phi, nearH, allowedDepth);
    const groundedBand = Math.max(0.01, Math.min(nearH * 0.15, 0.05));
    const groundedRestBand = Math.max(0.002, Math.min(nearH * 0.04, 0.016));
    const targetPhi = Number.isFinite(field.hold_target_phi) ? field.hold_target_phi : 0;
    const fieldDistance = field.phi - targetPhi;
    const boundaryDistance = field.phi;

    _safeNormal.copy(field.normal);
    if (_safeNormal.lengthSq() <= 0.000001) {
        _safeNormal.set(0, 1, 0);
    } else {
        _safeNormal.normalize();
    }

    const gravityLen = field.gravity_v.length();
    const gravityDotNormal = field.gravity_v.dot(_safeNormal);
    const penetrationDepth = Math.max(0, (-allowedDepth) - field.phi);

    out.near = boundaryW > 0.000001 || fieldW > 0.000001;
    out.in_contact = contactW > 0.000001 || penetrationDepth > 0.000001;
    out.inside = field.phi < 0;
    out.on_surface = Math.abs(boundaryDistance) <= allowedDepth + groundedBand;
    out.penetrating = penetrationDepth > 0.000001;
    out.grounded = false;
    out.resolved_phi = field.phi;
    out.penetration_depth = penetrationDepth;
    out.correction_depth = 0;
    out.emergency_correction = false;
    out.boundary_w = boundaryW;
    out.contact_w = contactW;
    out.support_w = 0;
    out.field_w = fieldW;
    out.penetration_acc.set(0, 0, 0);
    out.hold_acc.set(0, 0, 0);
    out.boundary_acc.set(0, 0, 0);
    out.stick_acc.set(0, 0, 0);
    out.slope_acc.set(0, 0, 0);
    out.contact_normal_acc.set(0, 0, 0);
    out.contact_tangent_acc.set(0, 0, 0);

    _prevVelocity.copy(velocity);
    _targetVelocity.copy(_prevVelocity);
    _holdVelocityDelta.set(0, 0, 0);

    if (penetrationDepth > 0 && blockK > 0) {
        // Глубокое проникновение остаётся только численной стабилизацией.
        // Это не near-field ответ и его нужно хранить отдельно от boundary_acc.
        // For phi = y - h(x,z), moving along the unit surface normal changes
        // both Y and XZ. On the local tangent plane d(phi) = correction / n.y,
        // not correction * n.y. Keep the original sample/weights immutable.
        const euclideanDistance = field.distance_mode === "euclidean";
        const safeNormalY = Math.abs(_safeNormal.y) > 0.05
            ? _safeNormal.y
            : (_safeNormal.y < 0 ? -0.05 : 0.05);
        // Height fields store vertical phi; closed solids store distance along
        // their outward normal. Keep both inside the same canonical solver.
        const correction = euclideanDistance
            ? penetrationDepth * blockK
            : penetrationDepth * blockK * safeNormalY;
        position.addScaledVector(_safeNormal, correction);
        out.resolved_phi += euclideanDistance ? correction : correction / safeNormalY;
        out.correction_depth = Math.abs(correction);
        out.emergency_correction = true;
        out.penetration_acc.copy(_safeNormal).multiplyScalar(correction / safeDelta);
    }

    if (boundaryW > 0.000001 || fieldW > 0.000001) {
        // У границы важна относительная скорость тела к среде, а не абсолютная world-speed.
        // Это подготавливает ту же модель к будущим flow/air/space полям.
        _relativeVelocity.copy(_targetVelocity).sub(field.flow_v);
        const vn = _relativeVelocity.dot(_safeNormal);
        if (boundaryW > 0.000001 && vn < 0 && blockK > 0) {
            const cancelDelta = -vn * blockK * boundaryW;
            _targetVelocity.addScaledVector(_safeNormal, cancelDelta);
            out.boundary_acc.addScaledVector(_safeNormal, cancelDelta / safeDelta);
        }

        if (holdK > 0 && fieldW > 0.000001) {
            const holdTime = Math.max(0.035, config.contact_t);
            const maxHoldSpeed = Math.max(0.08, fieldH / holdTime);
            const desiredNormalSpeed = clamp(-fieldDistance / holdTime, -maxHoldSpeed, maxHoldSpeed);
            const currentNormalSpeed = _relativeVelocity.dot(_safeNormal);
            const normalWakeSpeed = Math.max(0.015, Math.min(0.04, fieldH * 0.02));
            const idleBoundaryLift =
                fieldDistance < -0.000001 &&
                boundaryDistance <= allowedDepth + groundedBand &&
                Math.abs(currentNormalSpeed) < normalWakeSpeed;

            if (!idleBoundaryLift) {
                const holdDelta = (desiredNormalSpeed - currentNormalSpeed) * holdK * fieldW;
                if (Math.abs(holdDelta) > 0.000001) {
                    _targetVelocity.addScaledVector(_safeNormal, holdDelta);
                    _holdVelocityDelta.addScaledVector(_safeNormal, holdDelta);
                }
            }
        }

        _normalPart.copy(_safeNormal).multiplyScalar(_targetVelocity.dot(_safeNormal));
        _tangent.copy(_targetVelocity).sub(_normalPart);
        _tangentBefore.copy(_tangent);

        _gravityNormal.copy(_safeNormal).multiplyScalar(gravityDotNormal);
        _gravityTangent.copy(field.gravity_v).sub(_gravityNormal);

        const tangentSpeed = _tangent.length();
        const gravityTangentLen = _gravityTangent.length();
        const frictionAcc = Math.max(0, -gravityDotNormal) * frictionK * blockK * boundaryW;

        if (boundaryW > 0.000001 && gravityTangentLen > 0.000001) {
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
        if (boundaryW > 0.000001 && nextTangentSpeed > 0.000001 && frictionAcc > 0) {
            _frictionDir.copy(_tangent).normalize();
            const frictionDelta = Math.min(nextTangentSpeed, frictionAcc * safeDelta);
            _tangent.addScaledVector(_frictionDir, -frictionDelta);
        }

        out.slope_acc.copy(_tangent).sub(_tangentBefore).multiplyScalar(1 / safeDelta);
        _targetVelocity.copy(_normalPart).add(_tangent);

        if (dragK > 0) {
            const dragBlend = 1 - Math.exp(-(dragK * fieldW * safeDelta) / safeMass);
            _relativeVelocity.copy(_targetVelocity).sub(field.flow_v);
            _targetVelocity.addScaledVector(_relativeVelocity, -dragBlend);
        }

        if (boundaryW > 0.000001 && stickK > 0) {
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
    const fieldTime = Math.max(0.001, config.contact_t);
    const fieldBlend = fieldW > 0.000001 && (holdK > 0.000001 || dragK > 0.000001)
        ? 1 - Math.exp(-safeDelta / fieldTime)
        : 0;
    let blend = Math.max(baseBlend * boundaryW, fieldBlend);
    if (contactW > 0) {
        blend = Math.max(blend, baseBlend * contactW);
    }
    if (penetrationDepth > 0) {
        blend = Math.max(blend, baseBlend);
    }
    velocity.lerp(_targetVelocity, clamp01(blend));
    out.hold_acc.copy(_holdVelocityDelta).multiplyScalar(clamp01(blend) / safeDelta);

    _accel.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
    out.contact_normal_acc.copy(_safeNormal).multiplyScalar(_accel.dot(_safeNormal));
    out.contact_tangent_acc.copy(_accel).sub(out.contact_normal_acc);

    _relativeVelocity.copy(velocity).sub(field.flow_v);
    out.support_w = computeSupportWeight(contactW, gravityDotNormal, gravityLen);
    out.grounded = out.support_w > 0.05
        && out.in_contact
        && Math.abs(out.resolved_phi) <= allowedDepth + groundedRestBand
        && _relativeVelocity.dot(_safeNormal) <= 0.0001;
    return out;
}
