import { Vector3 } from "three";

import { objV3Get } from "../../../../helper/ThreeHelper";
import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "../../../../base/tweakpane/MotionCurve";

export type HeroCameraForceFollowChannelConfig = {
    react_k: number;
    follow_t: number;
    curve: Curve4;
    curve_preset: CurvePresetName;
};

export type HeroCameraConfig = {
    enable: boolean;
    radius: number;
    focusOffset: Vector3;
    target: Vector3;
    param: {
        yaw: number;
        pitch: number;
    };
    cam_follow_t: number;
    cam_follow_curve: Curve4;
    cam_follow_curve_preset: CurvePresetName;
    force_follow: {
        enable: boolean;
        debug: boolean;
        vector_scale: number;
        self: HeroCameraForceFollowChannelConfig;
        world: HeroCameraForceFollowChannelConfig;
    };
    collision: {
        enable: boolean;
        collision_prior: boolean;
        collision_prior_t: number;
        surfaceOffset: number;
        minGroundDistance: number;
        obstacleMargin: number;
        raySamples: number;
        approachTime: number;
    };
};

type HeroCameraNormalizeRange = {
    radiusMin: number;
    radiusMax: number;
    pitchMin: number;
    pitchMax: number;
};

function isRecord(value: unknown): value is Record<string, any> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function normalizePreset(value: unknown): CurvePresetName {
    const key = String(value || "custom") as CurvePresetName;
    if (key === "custom") return key;
    if (Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
        return key;
    }
    return "custom";
}

export function createHeroCameraForceChannelDefaults(
    reactK: number,
    followT: number,
    preset: CurvePresetName,
): HeroCameraForceFollowChannelConfig {
    return {
        react_k: Math.max(-1, Math.min(1, reactK)),
        follow_t: Math.max(0, followT),
        curve: cloneCurve(CURVE_PRESETS[preset] ?? CURVE_PRESETS.linear),
        curve_preset: preset,
    };
}

export function createHeroCameraConfigDefaults(): HeroCameraConfig {
    return {
        enable: false,
        radius: 1.2,
        focusOffset: new Vector3(),
        target: new Vector3(),
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        cam_follow_t: 0.12,
        cam_follow_curve: cloneCurve(CURVE_PRESETS.linear),
        cam_follow_curve_preset: "linear",
        force_follow: {
            enable: true,
            debug: false,
            vector_scale: 0.08,
            self: createHeroCameraForceChannelDefaults(1, 0.06, "ease_out"),
            world: createHeroCameraForceChannelDefaults(0.5, 0.18, "ease_in_out"),
        },
        collision: {
            enable: false,
            collision_prior: false,
            collision_prior_t: 0.45,
            surfaceOffset: 0.08,
            minGroundDistance: 0.18,
            obstacleMargin: 0.12,
            raySamples: 20,
            approachTime: 0.12,
        },
    };
}

export function normalizeHeroCameraForceChannelConfig(
    channel: unknown,
    fallback: HeroCameraForceFollowChannelConfig,
): HeroCameraForceFollowChannelConfig {
    if (!isRecord(channel)) {
        return createHeroCameraForceChannelDefaults(fallback.react_k, fallback.follow_t, fallback.curve_preset);
    }

    const react_k = Math.max(-1, Math.min(1, readNumber(channel.react_k ?? channel.gain, fallback.react_k)));
    const follow_t = Math.max(0, readNumber(channel.follow_t, fallback.follow_t));
    const curve = curveFromUnknown(channel.curve, fallback.curve);
    const curve_preset = normalizePreset(channel.curve_preset ?? fallback.curve_preset);

    return {
        react_k,
        follow_t,
        curve,
        curve_preset,
    };
}

export function normalizeHeroCameraConfig(
    source: unknown,
    range: HeroCameraNormalizeRange,
): HeroCameraConfig {
    const defaults = createHeroCameraConfigDefaults();
    const raw = isRecord(source) ? source : {};
    const paramRaw = isRecord(raw.param) ? raw.param : {};
    const forceRaw = isRecord(raw.force_follow) ? raw.force_follow : {};
    const collisionRaw = isRecord(raw.collision) ? raw.collision : {};
    const worldForceRaw = forceRaw.world
        ?? forceRaw.external
        ?? forceRaw.impact
        ?? forceRaw.assist
        ?? forceRaw.brake;

    const focusOffset = objV3Get(raw.focusOffset ?? raw.target ?? defaults.focusOffset);

    return {
        enable: !!raw.enable,
        radius: Math.min(range.radiusMax, Math.max(range.radiusMin, readNumber(raw.radius, defaults.radius))),
        focusOffset,
        target: focusOffset.clone(),
        param: {
            yaw: readNumber(paramRaw.yaw, defaults.param.yaw),
            pitch: Math.min(
                range.pitchMax,
                Math.max(range.pitchMin, readNumber(paramRaw.pitch, defaults.param.pitch)),
            ),
        },
        cam_follow_t: Math.max(0, readNumber(raw.cam_follow_t, defaults.cam_follow_t)),
        cam_follow_curve: curveFromUnknown(raw.cam_follow_curve, defaults.cam_follow_curve),
        cam_follow_curve_preset: normalizePreset(raw.cam_follow_curve_preset ?? defaults.cam_follow_curve_preset),
        force_follow: {
            enable: !!forceRaw.enable,
            debug: !!forceRaw.debug,
            vector_scale: Math.max(0, readNumber(forceRaw.vector_scale, defaults.force_follow.vector_scale)),
            self: normalizeHeroCameraForceChannelConfig(forceRaw.self, defaults.force_follow.self),
            world: normalizeHeroCameraForceChannelConfig(worldForceRaw, defaults.force_follow.world),
        },
        collision: {
            enable: !!collisionRaw.enable,
            collision_prior: !!collisionRaw.collision_prior,
            collision_prior_t: Math.max(
                0.001,
                readNumber(collisionRaw.collision_prior_t ?? collisionRaw.prior_commit_t, defaults.collision.collision_prior_t),
            ),
            surfaceOffset: Math.max(0.001, readNumber(collisionRaw.surfaceOffset, defaults.collision.surfaceOffset)),
            minGroundDistance: Math.max(0.001, readNumber(collisionRaw.minGroundDistance, defaults.collision.minGroundDistance)),
            obstacleMargin: Math.max(0, readNumber(collisionRaw.obstacleMargin, defaults.collision.obstacleMargin)),
            raySamples: Math.max(2, Math.round(readNumber(collisionRaw.raySamples, defaults.collision.raySamples))),
            approachTime: Math.max(0.001, readNumber(collisionRaw.approachTime, defaults.collision.approachTime)),
        },
    };
}
