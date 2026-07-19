import { clamp01 } from "../../../../helper/Easing";
import { computeFieldHeightWeight } from "../../Physics/FieldSample";
import { HeroMotionConfig } from "./HeroMotionTypes";
import {
    getHeroArcadeFlowParticipation,
    heroUsesSpaceField,
    heroUsesWorldPhysics,
    normalizeRange,
    readNumber,
} from "./HeroMotionConfig";

export type HeroLandingEstimate = {
    time: number;
    blocked: boolean;
    source: string;
    reason: string;
};

type HeroLandingPredictorRuntime = {
    target_phi: number;
    capture_w: number;
    speed: number;
    follow_acc: number;
};

type HeroLandingPredictorArgs = {
    conf: HeroMotionConfig;
    fieldRuntime: HeroLandingPredictorRuntime;
    heightAboveSurface: number;
    landHeight: number;
    verticalSpeed: number;
    verticalTakeoffSignal: boolean;
    hasHorizontalInput: boolean;
    horizontalSpeed: number;
};

export function getHeroAutoLandingPredictRange(conf: HeroMotionConfig) {
    return normalizeRange(conf.animation?.auto_landing?.predict_t, 0, 2.4, 0, 10);
}

export function estimateHeroTimeToIdleSpeed(
    conf: HeroMotionConfig,
    speed: number,
    idleSpeed: number,
    hasHorizontalInput: boolean,
) {
    if (speed <= idleSpeed) return 0;
    if (hasHorizontalInput) return Infinity;

    const responseTime = conf.motion?.cruise?.dec_time ?? (
        conf.field.controller === "ARCADE_FLOW"
            ? conf.field.arcade.move.dec_time
            : conf.move.dec_time
    );
    const targetSpeed = Math.max(0.001, idleSpeed);
    return Math.max(0, Math.max(0.001, responseTime) * Math.log(Math.max(targetSpeed, speed) / targetSpeed));
}

export function estimateHeroTimeToLanding({
    conf,
    fieldRuntime,
    heightAboveSurface,
    landHeight,
    verticalSpeed,
    verticalTakeoffSignal,
    hasHorizontalInput,
    horizontalSpeed,
}: HeroLandingPredictorArgs): HeroLandingEstimate {
    if (!heroUsesSpaceField(conf)) {
        return { time: Infinity, blocked: true, source: "space", reason: "field_disabled" };
    }
    const distance = Math.max(0, heightAboveSurface - landHeight);
    if (distance <= 0) {
        return { time: 0, blocked: false, source: "contact", reason: "within_land_h" };
    }
    if (verticalTakeoffSignal) {
        return { time: Infinity, blocked: true, source: "takeoff", reason: "takeoff" };
    }

    if (
        conf.field.controller === "ARCADE_FLOW"
        && getHeroArcadeFlowParticipation(conf) === "CAPTURED_FLOW"
    ) {
        return estimateArcadeFlowTimeToLanding(
            conf,
            fieldRuntime,
            heightAboveSurface,
            landHeight,
            verticalSpeed,
            hasHorizontalInput,
            horizontalSpeed,
        );
    }

    return estimateGravityTimeToLanding(conf, distance, verticalSpeed);
}

function estimateGravityTimeToLanding(
    conf: HeroMotionConfig,
    distance: number,
    verticalSpeed: number,
): HeroLandingEstimate {
    const speed = Number.isFinite(verticalSpeed) ? verticalSpeed : 0;
    if (!heroUsesWorldPhysics(conf) || conf.field.gravity <= 0.000001) {
        if (speed >= -0.000001) {
            return {
                time: Infinity,
                blocked: true,
                source: "space",
                reason: "no_downward_motion",
            };
        }
        return {
            time: Math.max(0, distance / -speed),
            blocked: false,
            source: "space",
            reason: "direct_descent",
        };
    }

    const gravity = Math.max(0.001, conf.field.gravity);
    return {
        time: Math.max(0, (speed + Math.sqrt(speed * speed + 2 * gravity * distance)) / gravity),
        blocked: false,
        source: "gravity",
        reason: "falling",
    };
}

function estimateArcadeFlowTimeToLanding(
    conf: HeroMotionConfig,
    fieldRuntime: HeroLandingPredictorRuntime,
    heightAboveSurface: number,
    landHeight: number,
    verticalSpeed: number,
    hasHorizontalInput: boolean,
    horizontalSpeed: number,
): HeroLandingEstimate {
    const window = getHeroAutoLandingPredictRange(conf);
    const horizon = Math.max(0, window.max);
    if (horizon <= 0) {
        return { time: Infinity, blocked: false, source: "arcade_flow", reason: "window_zero" };
    }

    const arcade = conf.field.arcade;
    const gravity = !heroUsesWorldPhysics(conf)
        ? 0
        : Math.max(0, conf.field.gravity);
    const fieldH = Math.max(0.001, conf.field.field_h);
    const restSpeed = Math.max(0.001, arcade.surface.rest_speed);
    const targetPhi = Number.isFinite(fieldRuntime.target_phi)
        ? fieldRuntime.target_phi
        : arcade.layer.target_phi;

    let height = Math.max(0, heightAboveSurface);
    let velocityY = Number.isFinite(verticalSpeed) ? verticalSpeed : 0;
    let captureW = clamp01(fieldRuntime.capture_w);
    let speed = Math.max(0, Number.isFinite(horizontalSpeed) ? horizontalSpeed : fieldRuntime.speed);
    const heldSpeed = speed;
    const dt = Math.min(1 / 30, Math.max(1 / 120, horizon / 90));
    let time = 0;
    let supportObserved = false;
    let descendingObserved = velocityY < -restSpeed;

    while (time < horizon) {
        if (height <= landHeight) {
            return { time, blocked: false, source: "arcade_flow", reason: "predicted" };
        }

        const fieldW = computeFieldHeightWeight(
            height,
            fieldH,
            conf.field.field_curve,
            conf.field.field_curve_mode,
        );
        if (!hasHorizontalInput) {
            speed += (0 - speed) * expBlend(dt, arcade.move.dec_time);
        } else {
            speed = heldSpeed;
        }
        const speedW = smoothstep(
            Math.max(0, arcade.capture.enter_speed),
            Math.max(arcade.capture.enter_speed, arcade.capture.full_speed),
            speed,
        );
        const captureTarget = arcade.capture.enabled !== false ? fieldW * speedW : 0;
        const captureTime = captureTarget >= captureW
            ? arcade.capture.capture_t
            : arcade.capture.release_t;
        captureW += (captureTarget - captureW) * expBlend(dt, captureTime);
        captureW = clamp01(captureW);

        const flowW = captureW;
        const normalW = clamp01(flowW * Math.min(1, Math.max(0, arcade.layer.hold_k)));
        let nextVelocityY = velocityY - gravity * dt;

        if (flowW > 0.000001) {
            if (arcade.surface.enabled !== false) {
                const followDelta = estimateArcadeFollowDelta(conf, fieldRuntime, nextVelocityY, flowW, dt);
                nextVelocityY += followDelta;
            }

            if (arcade.capture.support_k > 0 && nextVelocityY < 0) {
                const upwardAcc = gravity * Math.max(0, arcade.capture.support_k) * flowW;
                nextVelocityY += Math.min(upwardAcc * dt, -nextVelocityY);
            }

            if (normalW > 0.000001 && arcade.layer.capture_layer) {
                const holdTime = Math.max(0.01, arcade.layer.hold_t);
                const holdK = Math.max(0.001, arcade.layer.hold_k);
                const accMax = Math.max(0.001, arcade.layer.acc_max);
                const rideDistance = height - targetPhi;
                const desiredNormalSpeed = clamp((-rideDistance * holdK) / holdTime, -accMax, accMax);
                let layerDelta = (desiredNormalSpeed - nextVelocityY) * expBlend(dt, holdTime, normalW);
                layerDelta = clamp(layerDelta, -accMax * dt, accMax * dt);
                if (layerDelta < 0 && nextVelocityY > 0) {
                    layerDelta *= 1 - clamp01(arcade.layer.escape_up_k);
                } else if (layerDelta > 0 && nextVelocityY < 0) {
                    layerDelta *= 1 - clamp01(arcade.layer.escape_down_k);
                }
                nextVelocityY += layerDelta;
            }
        }

        const boundaryK = clamp01(arcade.surface.boundary_k) * (1 - clamp01(arcade.surface.pass_through_k));
        const dynamicSoftDepth = Math.max(0, arcade.surface.soft_depth)
            + clamp01(arcade.surface.pass_through_k) * fieldH;
        if (boundaryK > 0 && height <= dynamicSoftDepth && nextVelocityY < 0) {
            nextVelocityY += -nextVelocityY * boundaryK;
        }

        if (nextVelocityY < -restSpeed) {
            descendingObserved = true;
        }
        if (flowW > 0.12 && Math.abs(nextVelocityY) <= restSpeed && height > landHeight + 0.02) {
            supportObserved = true;
        }

        height += nextVelocityY * dt;
        velocityY = nextVelocityY;
        time += dt;
    }

    if (supportObserved && !descendingObserved) {
        return { time: Infinity, blocked: true, source: "arcade_flow", reason: "flow_support" };
    }
    return { time: Infinity, blocked: false, source: "arcade_flow", reason: "horizon" };
}

function estimateArcadeFollowDelta(
    conf: HeroMotionConfig,
    fieldRuntime: HeroLandingPredictorRuntime,
    velocityY: number,
    flowW: number,
    delta: number,
) {
    const arcade = conf.field.arcade;
    if (arcade.surface.follow_k <= 0 || flowW <= 0) return 0;

    const followAcc = readNumber(fieldRuntime.follow_acc, 0);
    if (Math.abs(followAcc) <= 0.000001) return 0;

    const maxFollowDelta = Math.max(0, arcade.surface.follow_acc_max) * delta;
    let followDelta = clamp(followAcc * delta * flowW, -maxFollowDelta, maxFollowDelta);
    if (followDelta < 0 && velocityY > 0) {
        followDelta *= 1 - clamp01(arcade.layer.escape_up_k);
    } else if (followDelta > 0 && velocityY < 0) {
        followDelta *= 1 - clamp01(arcade.layer.escape_down_k);
    }
    return followDelta;
}

function smooth01(value: number) {
    const t = clamp01(value);
    return t * t * (3 - 2 * t);
}

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    return smooth01((value - edge0) / (edge1 - edge0));
}

function expBlend(delta: number, responseTime: number, weight = 1) {
    return clamp01((1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, responseTime))) * clamp01(weight));
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}
