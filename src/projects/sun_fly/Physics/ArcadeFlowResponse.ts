import { Vector3 } from "three";

import { computeFieldHeightWeight, computeNearFieldWeight, FieldSample } from "./FieldSample";
import type { NearFieldResponseState } from "./NearFieldResponse";

export type ArcadeFlowParticipation = "BOUNDARY_ONLY" | "CAPTURED_FLOW";

export type ArcadeFlowResponseConfig = {
    move: {
        cruise_speed: number;
        acc_time: number;
        dec_time: number;
        inertia_t: number;
    };
    capture: {
        enabled: boolean;
        enter_speed: number;
        full_speed: number;
        capture_t: number;
        release_t: number;
        support_k: number;
    };
    layer: {
        capture_layer: boolean;
        target_phi: number;
        hold_k: number;
        hold_t: number;
        acc_max: number;
        escape_up_k: number;
        escape_down_k: number;
    };
    surface: {
        enabled: boolean;
        follow_k: number;
        follow_t: number;
        follow_acc_max: number;
        slope_k: number;
        boundary_k: number;
        soft_depth: number;
        pass_through_k: number;
        flow_drag_k: number;
        rest_speed: number;
    };
};

export type ArcadeSurfaceSupportInput = {
    previousGrounded: boolean;
    supportLocked: boolean;
    field: FieldSample;
    surface: ArcadeFlowResponseConfig["surface"];
    verticalVelocity: number;
    surfaceVerticalSpeed: number;
    delta: number;
};

export type ArcadeRideCorrectionInput = {
    ridePhi: number;
    correctionDepth: number;
    boundaryK: number;
    passThroughK: number;
    softDepth: number;
    fieldH: number;
};

export type ArcadeFlowResponseDebugState = {
    active: boolean;
    layer_active: boolean;
    target_phi: number;
    speed: number;
    speed_w: number;
    capture_w: number;
    field_w: number;
    flow_w: number;
    normal_w: number;
    field_d: number;
    support_acc: number;
    layer_acc: number;
    follow_acc: number;
    // Желаемая вертикальная скорость подхвата (layer hold к ride_phi),
    // взвешенная normalW — факт «поле поднимает героя» для camera-контракта.
    layer_v: number;
    slope_acc: Vector3;
    flow_acc: Vector3;
    normal_acc: Vector3;
    flow_v: Vector3;
};

export function createArcadeFlowResponseDebugState(): ArcadeFlowResponseDebugState {
    return {
        active: false,
        layer_active: false,
        target_phi: 0,
        speed: 0,
        speed_w: 0,
        capture_w: 0,
        field_w: 0,
        flow_w: 0,
        normal_w: 0,
        field_d: 0,
        support_acc: 0,
        layer_acc: 0,
        follow_acc: 0,
        layer_v: 0,
        slope_acc: new Vector3(),
        flow_acc: new Vector3(),
        normal_acc: new Vector3(),
        flow_v: new Vector3(),
    };
}

const _normal = new Vector3();
const _gravityNormal = new Vector3();
const _gravityTangent = new Vector3();
const _prevVelocity = new Vector3();
const _nextVelocity = new Vector3();
const _accel = new Vector3();
const _flowDelta = new Vector3();
const _normalDelta = new Vector3();
const _slopeDelta = new Vector3();

function clamp01(v: number) {
    return Math.min(1, Math.max(0, v));
}

function finiteNonNegative(value: number, fallback = 0) {
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function expBlend(delta: number, responseTime: number, weight = 1) {
    return clamp01((1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, responseTime))) * clamp01(weight));
}

export function computeArcadeSurfaceVerticalSpeed(normal: Vector3, motionVelocity: Vector3) {
    const normalLength = Math.max(0.000001, normal.length());
    const normalX = normal.x / normalLength;
    const normalYRaw = normal.y / normalLength;
    const normalZ = normal.z / normalLength;
    const normalY = Math.abs(normalYRaw) > 0.05
        ? normalYRaw
        : (normalYRaw < 0 ? -0.05 : 0.05);
    return -(
        motionVelocity.x * normalX
        + motionVelocity.z * normalZ
    ) / normalY;
}

/**
 * Classifies the current one-sided surface support before body integration.
 * The field may stop penetration or carry a supported body, but it may not
 * pull that body down once its free trajectory separates from the boundary.
 */
export function resolveArcadeSurfaceSupport(input: ArcadeSurfaceSupportInput) {
    if (input.supportLocked) return false;

    const passThroughK = clamp01(finiteNonNegative(input.surface.pass_through_k));
    const boundaryK = clamp01(finiteNonNegative(input.surface.boundary_k)) * (1 - passThroughK);
    if (boundaryK <= 0.000001) return false;

    const fieldH = Math.max(0.0001, finiteNonNegative(input.field.field_h, 0.0001));
    const nearH = Math.max(0.0001, finiteNonNegative(input.field.near_h, fieldH));
    const dynamicSoftDepth = finiteNonNegative(input.surface.soft_depth) + passThroughK * fieldH;
    const groundedRestBand = Math.max(0.002, Math.min(nearH * 0.04, 0.016));
    const phi = Number.isFinite(input.field.phi) ? input.field.phi : Number.POSITIVE_INFINITY;
    const verticalVelocity = Number.isFinite(input.verticalVelocity) ? input.verticalVelocity : 0;
    const surfaceVerticalSpeed = Number.isFinite(input.surfaceVerticalSpeed)
        ? input.surfaceVerticalSpeed
        : 0;
    const delta = finiteNonNegative(input.delta);
    const restSpeed = Math.max(0.0001, finiteNonNegative(input.surface.rest_speed));

    if (input.previousGrounded) {
        // Horizontal/world-scroll motion is already applied when the field is
        // sampled. Predict the body's unconstrained Y at the end of this step;
        // constant uphill/downhill carry lands back on phi=0, while a convex
        // crest leaves positive separation and must preserve body momentum.
        const gravityY = Number.isFinite(input.field.gravity_v.y) ? input.field.gravity_v.y : 0;
        const freeVerticalVelocity = verticalVelocity + gravityY * delta;
        const freePhi = phi + freeVerticalVelocity * delta;
        if (freePhi > dynamicSoftDepth + groundedRestBand) return false;

        // Complementarity for a one-sided boundary: the world may push a body
        // up, but following it down would require a tensile contact force.
        return freeVerticalVelocity - surfaceVerticalSpeed <= restSpeed;
    }

    if (phi > dynamicSoftDepth + groundedRestBand) return false;
    if (phi < -dynamicSoftDepth - groundedRestBand) return false;
    return Math.abs(verticalVelocity - surfaceVerticalSpeed) <= restSpeed;
}

/** Prevents a corrected body from being pulled back to a captured layer inside the boundary. */
export function resolveArcadeRidePhiAfterCorrection(input: ArcadeRideCorrectionInput) {
    const ridePhi = Number.isFinite(input.ridePhi) ? input.ridePhi : 0;
    const passThroughK = clamp01(finiteNonNegative(input.passThroughK));
    const effectiveBoundaryK = clamp01(finiteNonNegative(input.boundaryK)) * (1 - passThroughK);
    if (finiteNonNegative(input.correctionDepth) <= 0 || effectiveBoundaryK <= 0.000001) {
        return ridePhi;
    }

    const dynamicSoftDepth = finiteNonNegative(input.softDepth)
        + passThroughK * Math.max(0.0001, finiteNonNegative(input.fieldH, 0.0001));
    const correctedRidePhi = Math.max(ridePhi, -dynamicSoftDepth);
    return correctedRidePhi === 0 ? 0 : correctedRidePhi;
}

function computeContactWeight(phi: number, near_h: number, soft_depth: number) {
    const contactBand = Math.max(0.01, Math.min(Math.max(0.0001, near_h) * 0.25, 0.08));
    return clamp01(1 - Math.max(0, phi - Math.max(0, soft_depth)) / contactBand);
}

function clearResponseState(out: NearFieldResponseState) {
    out.near = false;
    out.in_contact = false;
    out.inside = false;
    out.on_surface = false;
    out.penetrating = false;
    out.grounded = false;
    out.resolved_phi = 0;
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
}

export function clearArcadeFlowDebugState(debug: ArcadeFlowResponseDebugState) {
    debug.active = false;
    debug.layer_active = false;
    debug.target_phi = 0;
    debug.speed = 0;
    debug.speed_w = 0;
    debug.capture_w = 0;
    debug.field_w = 0;
    debug.flow_w = 0;
    debug.normal_w = 0;
    debug.field_d = 0;
    debug.support_acc = 0;
    debug.layer_acc = 0;
    debug.follow_acc = 0;
    debug.layer_v = 0;
    debug.slope_acc.set(0, 0, 0);
    debug.flow_acc.set(0, 0, 0);
    debug.normal_acc.set(0, 0, 0);
    debug.flow_v.set(0, 0, 0);
}

export function solveArcadeFlowResponse(
    position: Vector3,
    velocity: Vector3,
    field: FieldSample,
    delta: number,
    config: ArcadeFlowResponseConfig,
    out: NearFieldResponseState,
    debug: ArcadeFlowResponseDebugState,
    motionVelocity: Vector3,
    participation: ArcadeFlowParticipation,
) {
    const safeDelta = Math.max(0.0001, delta);
    const nearH = Math.max(0.0001, field.near_h);
    const fieldH = Math.max(0.0001, Number(field.field_h) || nearH);
    const boundaryW = clamp01(
        Number.isFinite(field.boundary_w) ? field.boundary_w : computeNearFieldWeight(field.phi, nearH),
    );
    const contactW = computeContactWeight(field.phi, nearH, config.surface.soft_depth);
    const horizontalSpeed = Math.sqrt(motionVelocity.x * motionVelocity.x + motionVelocity.z * motionVelocity.z);
    const speedW = smoothstep(
        Math.max(0, config.capture.enter_speed),
        Math.max(config.capture.enter_speed, config.capture.full_speed),
        horizontalSpeed,
    );

    const ridePhi = Number.isFinite(field.hold_target_phi)
        ? field.hold_target_phi
        : config.layer.target_phi;
    const fieldW = computeFieldHeightWeight(
        field.phi,
        fieldH,
        field.field_curve,
        field.field_curve_mode,
    );
    if (participation === "CAPTURED_FLOW" && config.capture.enabled !== false) {
        const captureTarget = fieldW * speedW;
        const captureTime = captureTarget >= debug.capture_w
            ? config.capture.capture_t
            : config.capture.release_t;
        const captureBlend = expBlend(safeDelta, captureTime);
        debug.capture_w += (captureTarget - debug.capture_w) * captureBlend;
        debug.capture_w = clamp01(debug.capture_w);
        if (
            contactW > 0.5
            && horizontalSpeed <= Math.max(config.surface.rest_speed, config.capture.enter_speed * 0.25)
        ) {
            debug.capture_w = 0;
        }
    } else {
        // Режим границы не наследует release-tail захвата потока от прошлого режима.
        debug.capture_w = 0;
    }

    const flowW = debug.capture_w;
    const layerHoldK = Math.max(0, config.layer.hold_k);
    // capture_layer реально гейтит layer hold: раньше флаг выключал только
    // debug-подпись layer_active, а normalW считался от hold_k и невидимый
    // hold продолжал тянуть героя к target_phi при выключенной галке.
    const normalW = config.layer.capture_layer
        ? clamp01(flowW * Math.min(1, layerHoldK))
        : 0;
    const rideDistance = field.phi - ridePhi;
    const boundaryK = clamp01(config.surface.boundary_k) * (1 - clamp01(config.surface.pass_through_k));
    const boundaryActive = boundaryK > 0.000001;
    const dynamicSoftDepth = Math.max(0, config.surface.soft_depth)
        + clamp01(config.surface.pass_through_k) * fieldH;
    const penetrationDepth = Math.max(0, -dynamicSoftDepth - field.phi);

    clearResponseState(out);
    debug.active = flowW > 0.000001;
    debug.layer_active = config.layer.capture_layer && debug.active;
    debug.target_phi = ridePhi;
    debug.speed = horizontalSpeed;
    debug.speed_w = speedW;
    debug.field_w = fieldW;
    debug.flow_w = flowW;
    debug.normal_w = normalW;
    debug.field_d = rideDistance;
    debug.support_acc = 0;
    debug.layer_acc = 0;
    debug.follow_acc = 0;
    debug.layer_v = 0;
    debug.slope_acc.set(0, 0, 0);
    debug.flow_acc.set(0, 0, 0);
    debug.normal_acc.set(0, 0, 0);
    debug.flow_v.set(motionVelocity.x, 0, motionVelocity.z);

    out.near = boundaryW > 0.000001 || fieldW > 0.000001;
    out.in_contact = boundaryActive && (contactW > 0.000001 || penetrationDepth > 0.000001);
    out.inside = field.phi < 0;
    out.on_surface = boundaryActive
        && Math.abs(field.phi) <= dynamicSoftDepth + Math.max(0.01, Math.min(nearH * 0.15, 0.05));
    out.penetrating = boundaryActive && penetrationDepth > 0.000001;
    out.resolved_phi = field.phi;
    out.penetration_depth = boundaryActive ? penetrationDepth : 0;
    out.correction_depth = 0;
    out.emergency_correction = false;
    out.boundary_w = boundaryActive ? boundaryW : 0;
    out.contact_w = boundaryActive ? contactW : 0;
    out.support_w = flowW;
    out.field_w = fieldW;

    _prevVelocity.copy(velocity);
    _nextVelocity.copy(velocity);
    _flowDelta.set(0, 0, 0);
    _normalDelta.set(0, 0, 0);
    _slopeDelta.set(0, 0, 0);

    _normal.copy(field.normal);
    if (_normal.lengthSq() <= 0.000001) {
        _normal.set(0, 1, 0);
    } else {
        _normal.normalize();
    }

    const euclideanBoundary = field.distance_mode === "euclidean";
    const supportsBody = !euclideanBoundary
        || (field.boundary_kind === "solid_top" && _normal.y > 0.35);
    const surfaceVerticalSpeed = supportsBody
        ? computeArcadeSurfaceVerticalSpeed(_normal, motionVelocity)
        : 0;
    debug.flow_v.y = surfaceVerticalSpeed;

    // All vertical response below is expressed relative to the moving
    // height-field. World-space vy can legitimately be non-zero while the
    // hero is resting on an uphill/downhill surface.
    const getRelativeSurfaceVy = () => _nextVelocity.y - surfaceVerticalSpeed;

    if (config.surface.enabled !== false && flowW > 0.000001 && config.surface.follow_k > 0) {
        let followDelta = (surfaceVerticalSpeed - _nextVelocity.y)
            * expBlend(safeDelta, config.surface.follow_t, config.surface.follow_k * flowW);
        const relativeSurfaceVy = getRelativeSurfaceVy();
        if (followDelta < 0 && relativeSurfaceVy > 0) {
            followDelta *= 1 - clamp01(config.layer.escape_up_k);
        } else if (followDelta > 0 && relativeSurfaceVy < 0) {
            followDelta *= 1 - clamp01(config.layer.escape_down_k);
        }
        const maxFollowDelta = Math.max(0, config.surface.follow_acc_max) * safeDelta;
        followDelta = clamp(followDelta, -maxFollowDelta, maxFollowDelta);
        _nextVelocity.y += followDelta;
        _flowDelta.set(0, followDelta, 0);
        debug.follow_acc = followDelta / safeDelta;
    }

    const gravityLen = field.gravity_v.length();
    if (flowW > 0.000001 && gravityLen > 0.000001 && config.capture.support_k > 0) {
        const upwardAcc = Math.max(0, -field.gravity_v.y) * Math.max(0, config.capture.support_k) * flowW;
        if (upwardAcc > 0) {
            const supportDelta = Math.min(upwardAcc * safeDelta, Math.max(0, -getRelativeSurfaceVy()));
            _nextVelocity.y += supportDelta;
            _normalDelta.y += supportDelta;
            debug.support_acc = supportDelta / safeDelta;
        }
    }

    if (normalW > 0.000001) {
        const holdTime = Math.max(0.01, config.layer.hold_t);
        const desiredRelativeSpeed = clamp(
            (-rideDistance * Math.max(0.001, layerHoldK)) / holdTime,
            -Math.max(0.001, config.layer.acc_max),
            Math.max(0.001, config.layer.acc_max),
        );
        debug.layer_v = desiredRelativeSpeed * normalW;
        const relativeSurfaceVy = getRelativeSurfaceVy();
        let layerDelta = (desiredRelativeSpeed - relativeSurfaceVy) * expBlend(safeDelta, holdTime, normalW);
        const maxLayerDelta = Math.max(0, config.layer.acc_max) * safeDelta;
        layerDelta = clamp(layerDelta, -maxLayerDelta, maxLayerDelta);
        if (layerDelta < 0 && relativeSurfaceVy > 0) {
            layerDelta *= 1 - clamp01(config.layer.escape_up_k);
        } else if (layerDelta > 0 && relativeSurfaceVy < 0) {
            layerDelta *= 1 - clamp01(config.layer.escape_down_k);
        }
        _nextVelocity.y += layerDelta;
        _normalDelta.y += layerDelta;
        debug.layer_acc = layerDelta / safeDelta;
    }

    _gravityNormal.copy(_normal).multiplyScalar(field.gravity_v.dot(_normal));
    _gravityTangent.copy(field.gravity_v).sub(_gravityNormal);
    if (
        config.surface.enabled !== false
        && config.surface.slope_k > 0
        && flowW > 0.000001
        && _gravityTangent.lengthSq() > 0.0000001
    ) {
        _slopeDelta.copy(_gravityTangent).multiplyScalar(
            Math.max(0, config.surface.slope_k) * flowW * safeDelta,
        );
        _nextVelocity.add(_slopeDelta);
    }

    if (config.surface.enabled !== false && flowW > 0.000001 && config.surface.flow_drag_k > 0) {
        const dragBlend = clamp01(Math.max(0, config.surface.flow_drag_k) * flowW * safeDelta);
        _nextVelocity.x += (field.flow_v.x - _nextVelocity.x) * dragBlend;
        _nextVelocity.z += (field.flow_v.z - _nextVelocity.z) * dragBlend;
    }

    const boundaryRelativeSpeed = euclideanBoundary
        // `motionVelocity` is the logical body path relative to the procedural
        // field. Subtracting it from `_nextVelocity` cancels the same signal and
        // lets side/bottom contacts enter the solid before correction.
        ? motionVelocity.dot(_normal)
        : getRelativeSurfaceVy();
    if (boundaryW > 0.000001 && boundaryK > 0 && field.phi <= dynamicSoftDepth && boundaryRelativeSpeed < 0) {
        const cancelDelta = -boundaryRelativeSpeed * boundaryK * boundaryW;
        if (euclideanBoundary) {
            _nextVelocity.addScaledVector(_normal, cancelDelta);
            out.boundary_acc.copy(_normal).multiplyScalar(cancelDelta / safeDelta);
        } else {
            _nextVelocity.y += cancelDelta;
            out.boundary_acc.set(0, cancelDelta / safeDelta, 0);
        }
    }

    if (penetrationDepth > 0 && boundaryK > 0) {
        const numericalSlop = Math.max(0.001, Math.min(0.004, nearH * 0.01));
        const emergencyDepth = Math.max(0.08, Math.min(0.35, nearH * 0.25));
        const emergency = penetrationDepth > emergencyDepth;
        let correction = 0;
        if (emergency) {
            // Deep tunnelling/hitch recovery is the only path allowed to
            // project the full depth in one solve.
            correction = penetrationDepth * boundaryK;
        } else {
            // Ordinary contact converges smoothly and leaves a tiny numerical
            // skin, avoiding a visible position teleport for every negative
            // floating-point phi when soft_depth is zero.
            const recoverableDepth = Math.max(0, penetrationDepth - numericalSlop) * boundaryK;
            const recoveryBlend = expBlend(safeDelta, 0.08);
            const maxRecoverySpeed = Math.max(0.5, Math.min(4, nearH * 4));
            correction = Math.min(
                recoverableDepth * recoveryBlend,
                maxRecoverySpeed * safeDelta,
            );
        }
        if (euclideanBoundary) {
            position.addScaledVector(_normal, correction);
        } else {
            position.y += correction;
        }
        out.resolved_phi += correction;
        out.correction_depth = correction;
        out.emergency_correction = emergency;
        if (euclideanBoundary) {
            out.penetration_acc.copy(_normal).multiplyScalar(correction / safeDelta);
        } else {
            out.penetration_acc.set(0, correction / safeDelta, 0);
        }
    }

    velocity.copy(_nextVelocity);

    debug.flow_acc.copy(_flowDelta).multiplyScalar(1 / safeDelta);
    debug.normal_acc.copy(_normalDelta).multiplyScalar(1 / safeDelta);
    debug.slope_acc.copy(_slopeDelta).multiplyScalar(1 / safeDelta);
    out.hold_acc.copy(debug.normal_acc);
    out.slope_acc.copy(debug.slope_acc);

    _accel.copy(velocity).sub(_prevVelocity).multiplyScalar(1 / safeDelta);
    if (euclideanBoundary) {
        out.contact_normal_acc.copy(_normal).multiplyScalar(_accel.dot(_normal));
    } else {
        out.contact_normal_acc.set(0, _accel.y, 0);
    }
    out.contact_tangent_acc.copy(_accel).sub(out.contact_normal_acc);

    const groundedRestBand = Math.max(0.002, Math.min(nearH * 0.04, 0.016));
    const contactRestSpeed = euclideanBoundary
        ? Math.abs(velocity.dot(_normal))
        : Math.abs(velocity.y - surfaceVerticalSpeed);
    out.grounded = supportsBody
        && boundaryK > 0
        && out.in_contact
        && Math.abs(out.resolved_phi) <= dynamicSoftDepth + groundedRestBand
        && contactRestSpeed <= Math.max(0.0001, config.surface.rest_speed);
    return out;
}
