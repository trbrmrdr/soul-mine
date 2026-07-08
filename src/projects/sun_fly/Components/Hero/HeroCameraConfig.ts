import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "../../../../base/tweakpane/MotionCurve";
import { Vector3 } from "three";

export type HeroCameraFocusConfig = {
    enable: boolean;
    xz_t: number;
    self_y_t: number;
    rise_y_t: number;
    fall_y_t: number;
    world_y_t: number;
    ground_y_t: number;
    y_deadzone: number;
    ground_h: number;
    vertical_deadzone: number;
    vertical_full_v: number;
    vertical_signal_t: number;
    vertical_t: number;
    vertical_hold_t: number;
    vertical_release_t: number;
    vertical_curve: Curve4;
    vertical_curve_preset: CurvePresetName;
    rise_focus_y: number;
    fall_focus_y: number;
    rise_radius_in: number;
    fall_radius_in: number;
    jump_enable: boolean;
    jump_height_full: number;
    jump_signal_t: number;
    jump_release_t: number;
    jump_focus_y_max: number;
    jump_camera_y_max: number;
    jump_radius_out_max: number;
    auto_pitch_floor: boolean;
    pitch_clearance: number;
};

export type HeroCameraDebugDrawMode = "PANEL_ONLY" | "WORLD_WHEN_CAMERA_OFF" | "WORLD_ALWAYS";

export type HeroCameraConfig = {
    enable: boolean;
    debug_orbit: boolean;
    debug: {
        camera: boolean;
        follow: boolean;
        collision: boolean;
        focus: boolean;
    };
    radius: number;
    radius_min: number;
    radius_max: number;
    focus_offset: Vector3;
    focus: HeroCameraFocusConfig;
    param: {
        yaw: number;
        pitch: number;
    };
    cam_follow_t: number;
    cam_follow_curve: Curve4;
    cam_follow_curve_preset: CurvePresetName;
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

export function createHeroCameraConfigDefaults(): HeroCameraConfig {
    return {
        enable: false,
        debug_orbit: false,
        debug: {
            camera: false,
            follow: false,
            collision: false,
            focus: false,
        },
        radius: 1.2,
        radius_min: 0.35,
        radius_max: 3,
        focus_offset: new Vector3(0, 0, 0),
        focus: {
            enable: true,
            xz_t: 0.04,
            self_y_t: 0.10,
            rise_y_t: 0.18,
            fall_y_t: 0.22,
            world_y_t: 0.32,
            ground_y_t: 0.24,
            y_deadzone: 0.015,
            ground_h: 0.42,
            vertical_deadzone: 0.08,
            vertical_full_v: 1,
            vertical_signal_t: 0.08,
            vertical_t: 0.16,
            vertical_hold_t: 0.08,
            vertical_release_t: 0.36,
            vertical_curve: cloneCurve(CURVE_PRESETS.ease_out ?? CURVE_PRESETS.linear),
            vertical_curve_preset: "ease_out",
            rise_focus_y: 0.08,
            fall_focus_y: -0.10,
            rise_radius_in: 0.04,
            fall_radius_in: 0.08,
            jump_enable: false,
            jump_height_full: 0.9,
            jump_signal_t: 0.18,
            jump_release_t: 0.45,
            jump_focus_y_max: 0.12,
            jump_camera_y_max: 0.12,
            jump_radius_out_max: 0.10,
            auto_pitch_floor: true,
            pitch_clearance: 0.055,
        },
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        cam_follow_t: 0.12,
        cam_follow_curve: cloneCurve(CURVE_PRESETS.linear),
        cam_follow_curve_preset: "linear",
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

export function normalizeHeroCameraConfig(
    source: unknown,
    range: HeroCameraNormalizeRange,
): HeroCameraConfig {
    const defaults = createHeroCameraConfigDefaults();
    const raw = isRecord(source) ? source : {};
    const paramRaw = isRecord(raw.param) ? raw.param : {};
    const focusRaw = isRecord(raw.focus) ? raw.focus : {};
    const collisionRaw = isRecord(raw.collision) ? raw.collision : {};
    const debugRaw = isRecord(raw.debug) ? raw.debug : {};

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
            focus: readBoolean(debugRaw.focus, defaults.debug.focus),
        },
        radius: Math.min(radius_max, Math.max(radius_min, readNumber(raw.radius, defaults.radius))),
        radius_min,
        radius_max,
        focus_offset: readVector3(raw.focus_offset ?? raw.focusOffset, defaults.focus_offset),
        focus: {
            enable: readBoolean(focusRaw.enable, defaults.focus.enable),
            xz_t: Math.max(0, readNumber(focusRaw.xz_t, defaults.focus.xz_t)),
            self_y_t: Math.max(0, readNumber(focusRaw.self_y_t, defaults.focus.self_y_t)),
            rise_y_t: Math.max(0, readNumber(focusRaw.rise_y_t, defaults.focus.rise_y_t)),
            fall_y_t: Math.max(0, readNumber(focusRaw.fall_y_t, defaults.focus.fall_y_t)),
            world_y_t: Math.max(0, readNumber(focusRaw.world_y_t, defaults.focus.world_y_t)),
            ground_y_t: Math.max(0, readNumber(focusRaw.ground_y_t, defaults.focus.ground_y_t)),
            y_deadzone: Math.max(0, readNumber(focusRaw.y_deadzone, defaults.focus.y_deadzone)),
            ground_h: Math.max(0.001, readNumber(focusRaw.ground_h, defaults.focus.ground_h)),
            vertical_deadzone: Math.max(0, readNumber(focusRaw.vertical_deadzone, defaults.focus.vertical_deadzone)),
            vertical_full_v: Math.max(0.001, readNumber(focusRaw.vertical_full_v, defaults.focus.vertical_full_v)),
            vertical_signal_t: Math.max(0, readNumber(focusRaw.vertical_signal_t, defaults.focus.vertical_signal_t)),
            vertical_t: Math.max(0, readNumber(focusRaw.vertical_t, defaults.focus.vertical_t)),
            vertical_hold_t: Math.max(0, readNumber(focusRaw.vertical_hold_t, defaults.focus.vertical_hold_t)),
            vertical_release_t: Math.max(0, readNumber(focusRaw.vertical_release_t, defaults.focus.vertical_release_t)),
            vertical_curve: curveFromUnknown(focusRaw.vertical_curve, defaults.focus.vertical_curve),
            vertical_curve_preset: normalizePreset(focusRaw.vertical_curve_preset ?? defaults.focus.vertical_curve_preset),
            rise_focus_y: readNumber(focusRaw.rise_focus_y, defaults.focus.rise_focus_y),
            fall_focus_y: readNumber(focusRaw.fall_focus_y, defaults.focus.fall_focus_y),
            rise_radius_in: Math.max(0, readNumber(focusRaw.rise_radius_in, defaults.focus.rise_radius_in)),
            fall_radius_in: Math.max(0, readNumber(focusRaw.fall_radius_in, defaults.focus.fall_radius_in)),
            jump_enable: readBoolean(focusRaw.jump_enable, defaults.focus.jump_enable),
            jump_height_full: Math.max(0.001, readNumber(focusRaw.jump_height_full, defaults.focus.jump_height_full)),
            jump_signal_t: Math.max(0, readNumber(focusRaw.jump_signal_t, defaults.focus.jump_signal_t)),
            jump_release_t: Math.max(0, readNumber(focusRaw.jump_release_t, defaults.focus.jump_release_t)),
            jump_focus_y_max: Math.max(0, readNumber(focusRaw.jump_focus_y_max, defaults.focus.jump_focus_y_max)),
            jump_camera_y_max: Math.max(0, readNumber(focusRaw.jump_camera_y_max, defaults.focus.jump_camera_y_max)),
            jump_radius_out_max: Math.max(0, readNumber(focusRaw.jump_radius_out_max, defaults.focus.jump_radius_out_max)),
            auto_pitch_floor: readBoolean(focusRaw.auto_pitch_floor, defaults.focus.auto_pitch_floor),
            pitch_clearance: Math.max(0, readNumber(focusRaw.pitch_clearance, defaults.focus.pitch_clearance)),
        },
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

export function applyHeroCameraConfig(
    target: HeroCameraConfig,
    source: unknown,
    range: HeroCameraNormalizeRange,
) {
    const normalized = normalizeHeroCameraConfig(source, range);

    target.enable = normalized.enable;
    target.debug.camera = normalized.debug.camera;
    target.debug.follow = normalized.debug.follow;
    target.debug.collision = normalized.debug.collision;
    target.debug.focus = normalized.debug.focus;
    target.radius = normalized.radius;
    target.radius_min = normalized.radius_min;
    target.radius_max = normalized.radius_max;
    target.focus_offset.copy(normalized.focus_offset);
    target.focus.enable = normalized.focus.enable;
    target.focus.xz_t = normalized.focus.xz_t;
    target.focus.self_y_t = normalized.focus.self_y_t;
    target.focus.rise_y_t = normalized.focus.rise_y_t;
    target.focus.fall_y_t = normalized.focus.fall_y_t;
    target.focus.world_y_t = normalized.focus.world_y_t;
    target.focus.ground_y_t = normalized.focus.ground_y_t;
    target.focus.y_deadzone = normalized.focus.y_deadzone;
    target.focus.ground_h = normalized.focus.ground_h;
    target.focus.vertical_deadzone = normalized.focus.vertical_deadzone;
    target.focus.vertical_full_v = normalized.focus.vertical_full_v;
    target.focus.vertical_signal_t = normalized.focus.vertical_signal_t;
    target.focus.vertical_t = normalized.focus.vertical_t;
    target.focus.vertical_hold_t = normalized.focus.vertical_hold_t;
    target.focus.vertical_release_t = normalized.focus.vertical_release_t;
    copyHeroCameraCurve(target.focus.vertical_curve, normalized.focus.vertical_curve);
    target.focus.vertical_curve_preset = normalized.focus.vertical_curve_preset;
    target.focus.rise_focus_y = normalized.focus.rise_focus_y;
    target.focus.fall_focus_y = normalized.focus.fall_focus_y;
    target.focus.rise_radius_in = normalized.focus.rise_radius_in;
    target.focus.fall_radius_in = normalized.focus.fall_radius_in;
    target.focus.jump_enable = normalized.focus.jump_enable;
    target.focus.jump_height_full = normalized.focus.jump_height_full;
    target.focus.jump_signal_t = normalized.focus.jump_signal_t;
    target.focus.jump_release_t = normalized.focus.jump_release_t;
    target.focus.jump_focus_y_max = normalized.focus.jump_focus_y_max;
    target.focus.jump_camera_y_max = normalized.focus.jump_camera_y_max;
    target.focus.jump_radius_out_max = normalized.focus.jump_radius_out_max;
    target.focus.auto_pitch_floor = normalized.focus.auto_pitch_floor;
    target.focus.pitch_clearance = normalized.focus.pitch_clearance;
    target.param.yaw = normalized.param.yaw;
    target.param.pitch = normalized.param.pitch;
    target.cam_follow_t = normalized.cam_follow_t;
    copyHeroCameraCurve(target.cam_follow_curve, normalized.cam_follow_curve);
    target.cam_follow_curve_preset = normalized.cam_follow_curve_preset;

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
