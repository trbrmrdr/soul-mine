import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "../../../../base/tweakpane/MotionCurve";
import { Vector3 } from "three";

export type HeroCameraForceFollowChannelConfig = {
    react_k: number;
    follow_t: number;
    curve: Curve4;
    curve_preset: CurvePresetName;
};

export type HeroCameraDebugDrawMode = "PANEL_ONLY" | "WORLD_WHEN_CAMERA_OFF" | "WORLD_ALWAYS";

export type HeroCameraConfig = {
    enable: boolean;
    debug_orbit: boolean;
    debug: {
        camera: boolean;
        follow: boolean;
        collision: boolean;
        force: boolean;
        force_self: boolean;
        force_world: boolean;
    };
    radius: number;
    radius_min: number;
    radius_max: number;
    focus_offset: Vector3;
    param: {
        yaw: number;
        pitch: number;
    };
    cam_follow_t: number;
    cam_follow_curve: Curve4;
    cam_follow_curve_preset: CurvePresetName;
    force_follow: {
        enable: boolean;
        self: HeroCameraForceFollowChannelConfig;
        world: HeroCameraForceFollowChannelConfig;
    };
    collision: {
        enable: boolean;
        surface_enable: boolean;
        ray_enable: boolean;
        collision_response_t: number;
        collision_response_curve: Curve4;
        collision_response_curve_preset: CurvePresetName;
        collision_adopt_t: number;
        debug_draw_mode: HeroCameraDebugDrawMode;
        margin: number;
        raySamples: number;
        diag_enable: boolean;
        diag_log: boolean;
        diag_threshold: number;
    };
};

export type HeroCameraNormalizeRange = {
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

function readBoolean(value: unknown, fallback: boolean) {
    return typeof value === "boolean" ? value : fallback;
}

function readVector3(value: unknown, fallback: Vector3) {
    if (value instanceof Vector3) {
        return value.clone();
    }
    if (!isRecord(value)) {
        return fallback.clone();
    }
    return new Vector3(
        readNumber(value.x, fallback.x),
        readNumber(value.y, fallback.y),
        readNumber(value.z, fallback.z),
    );
}

function normalizePreset(value: unknown): CurvePresetName {
    const key = String(value || "custom") as CurvePresetName;
    if (key === "custom") return key;
    if (Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
        return key;
    }
    return "custom";
}

function normalizeDebugDrawMode(value: unknown): HeroCameraDebugDrawMode {
    if (value === "PANEL_ONLY" || value === "WORLD_ALWAYS") {
        return value;
    }
    return "WORLD_WHEN_CAMERA_OFF";
}

export function createHeroCameraForceChannelDefaults(
    reactK: number,
    followT: number,
    preset: CurvePresetName,
): HeroCameraForceFollowChannelConfig {
    return {
        react_k: Math.max(-3, Math.min(3, reactK)),
        follow_t: Math.max(0, followT),
        curve: cloneCurve(CURVE_PRESETS[preset] ?? CURVE_PRESETS.linear),
        curve_preset: preset,
    };
}

export function createHeroCameraConfigDefaults(): HeroCameraConfig {
    return {
        enable: false,
        debug_orbit: false,
        debug: {
            camera: false,
            follow: false,
            collision: false,
            force: false,
            force_self: false,
            force_world: false,
        },
        radius: 1.2,
        radius_min: 0.35,
        radius_max: 3,
        focus_offset: new Vector3(0, 0, 0),
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        cam_follow_t: 0.12,
        cam_follow_curve: cloneCurve(CURVE_PRESETS.linear),
        cam_follow_curve_preset: "linear",
        force_follow: {
            enable: true,
            self: createHeroCameraForceChannelDefaults(1, 0.06, "ease_out"),
            world: createHeroCameraForceChannelDefaults(0.5, 0.18, "ease_in_out"),
        },
        collision: {
            enable: false,
            surface_enable: true,
            ray_enable: true,
            collision_response_t: 0.18,
            collision_response_curve: cloneCurve(CURVE_PRESETS.linear),
            collision_response_curve_preset: "linear",
            collision_adopt_t: 1,
            debug_draw_mode: "WORLD_WHEN_CAMERA_OFF",
            margin: 0.18,
            raySamples: 20,
            diag_enable: false,
            diag_log: false,
            diag_threshold: 0.08,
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

    const react_k = Math.max(-3, Math.min(3, readNumber(channel.react_k ?? channel.gain, fallback.react_k)));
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
    const debugRaw = isRecord(raw.debug) ? raw.debug : {};
    const worldForceRaw = forceRaw.world
        ?? forceRaw.external
        ?? forceRaw.impact
        ?? forceRaw.assist
        ?? forceRaw.brake;

    const legacyCollisionMargin = Math.max(
        readNumber(collisionRaw.minGroundDistance, defaults.collision.margin),
        readNumber(collisionRaw.surfaceOffset, defaults.collision.margin) + readNumber(collisionRaw.obstacleMargin, 0),
    );

    const rawRadiusMin = readNumber(raw.radius_min ?? raw.radiusMin, defaults.radius_min);
    const radius_min = Math.min(range.radiusMax, Math.max(range.radiusMin, rawRadiusMin));
    const rawRadiusMax = readNumber(raw.radius_max ?? raw.radiusMax, defaults.radius_max);
    const radius_max = Math.min(range.radiusMax, Math.max(radius_min, rawRadiusMax));

    return {
        enable: !!raw.enable,
        debug_orbit: readBoolean(raw.debug_orbit ?? raw.debugOrbit, defaults.debug_orbit),
        debug: {
            camera: readBoolean(debugRaw.camera, defaults.debug.camera),
            follow: readBoolean(debugRaw.follow, defaults.debug.follow),
            collision: readBoolean(debugRaw.collision, defaults.debug.collision),
            force: readBoolean(debugRaw.force, defaults.debug.force),
            force_self: readBoolean(debugRaw.force_self, defaults.debug.force_self),
            force_world: readBoolean(debugRaw.force_world, defaults.debug.force_world),
        },
        radius: Math.min(radius_max, Math.max(radius_min, readNumber(raw.radius, defaults.radius))),
        radius_min,
        radius_max,
        focus_offset: readVector3(raw.focus_offset ?? raw.focusOffset, defaults.focus_offset),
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
            self: normalizeHeroCameraForceChannelConfig(forceRaw.self, defaults.force_follow.self),
            world: normalizeHeroCameraForceChannelConfig(worldForceRaw, defaults.force_follow.world),
        },
        collision: {
            enable: !!collisionRaw.enable,
            surface_enable: readBoolean(collisionRaw.surface_enable, defaults.collision.surface_enable),
            ray_enable: readBoolean(collisionRaw.ray_enable, defaults.collision.ray_enable),
            collision_response_t: Math.max(0, readNumber(collisionRaw.collision_response_t, defaults.collision.collision_response_t)),
            collision_response_curve: curveFromUnknown(collisionRaw.collision_response_curve, defaults.collision.collision_response_curve),
            collision_response_curve_preset: normalizePreset(collisionRaw.collision_response_curve_preset ?? defaults.collision.collision_response_curve_preset),
            collision_adopt_t: Math.max(0, readNumber(collisionRaw.collision_adopt_t, defaults.collision.collision_adopt_t)),
            debug_draw_mode: normalizeDebugDrawMode(collisionRaw.debug_draw_mode),
            margin: Math.max(0.001, readNumber(collisionRaw.margin, legacyCollisionMargin)),
            raySamples: Math.max(2, Math.round(readNumber(collisionRaw.raySamples, defaults.collision.raySamples))),
            diag_enable: readBoolean(collisionRaw.diag_enable, defaults.collision.diag_enable),
            diag_log: readBoolean(collisionRaw.diag_log, defaults.collision.diag_log),
            diag_threshold: Math.max(0.001, readNumber(collisionRaw.diag_threshold, defaults.collision.diag_threshold)),
        },
    };
}

export function copyHeroCameraCurve(target: Curve4, source: Curve4) {
    target[0] = source[0];
    target[1] = source[1];
    target[2] = source[2];
    target[3] = source[3];
}

export function applyHeroCameraForceChannelConfig(
    target: HeroCameraForceFollowChannelConfig,
    source: HeroCameraForceFollowChannelConfig,
) {
    target.react_k = source.react_k;
    target.follow_t = source.follow_t;
    copyHeroCameraCurve(target.curve, source.curve);
    target.curve_preset = source.curve_preset;
}

export function applyHeroCameraConfig(
    target: HeroCameraConfig,
    source: unknown,
    range: HeroCameraNormalizeRange,
) {
    const normalized = normalizeHeroCameraConfig(source, range);

    target.enable = normalized.enable;
    target.debug_orbit = normalized.debug_orbit;
    target.debug.camera = normalized.debug.camera;
    target.debug.follow = normalized.debug.follow;
    target.debug.collision = normalized.debug.collision;
    target.debug.force = normalized.debug.force;
    target.debug.force_self = normalized.debug.force_self;
    target.debug.force_world = normalized.debug.force_world;
    target.radius = normalized.radius;
    target.radius_min = normalized.radius_min;
    target.radius_max = normalized.radius_max;
    target.focus_offset.copy(normalized.focus_offset);
    target.param.yaw = normalized.param.yaw;
    target.param.pitch = normalized.param.pitch;
    target.cam_follow_t = normalized.cam_follow_t;
    copyHeroCameraCurve(target.cam_follow_curve, normalized.cam_follow_curve);
    target.cam_follow_curve_preset = normalized.cam_follow_curve_preset;

    target.force_follow.enable = normalized.force_follow.enable;
    applyHeroCameraForceChannelConfig(target.force_follow.self, normalized.force_follow.self);
    applyHeroCameraForceChannelConfig(target.force_follow.world, normalized.force_follow.world);

    target.collision.enable = normalized.collision.enable;
    target.collision.surface_enable = normalized.collision.surface_enable;
    target.collision.ray_enable = normalized.collision.ray_enable;
    target.collision.collision_response_t = normalized.collision.collision_response_t;
    copyHeroCameraCurve(target.collision.collision_response_curve, normalized.collision.collision_response_curve);
    target.collision.collision_response_curve_preset = normalized.collision.collision_response_curve_preset;
    target.collision.collision_adopt_t = normalized.collision.collision_adopt_t;
    target.collision.debug_draw_mode = normalized.collision.debug_draw_mode;
    target.collision.margin = normalized.collision.margin;
    target.collision.raySamples = normalized.collision.raySamples;
    target.collision.diag_enable = normalized.collision.diag_enable;
    target.collision.diag_log = normalized.collision.diag_log;
    target.collision.diag_threshold = normalized.collision.diag_threshold;

    return target;
}
