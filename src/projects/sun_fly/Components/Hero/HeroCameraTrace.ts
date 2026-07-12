import { MathUtils, Vector3 } from "three";

import { HeroCameraConfig } from "./HeroCameraConfig";

// Лёгкий браузерный trace камеры: кольцевой буфер focus-сэмплов
// (window.__sunFlyCameraTrace) и 500мс-агрегатор кадровых дельт.
// Включается через ?cameraTrace=1 или любой camera/follow/focus/diag debug.

export type HeroCameraFocusTraceSample = {
    frame: number;
    t: number;
    dt: number;
    raw_y: number;
    anchor_y: number;
    visual_y: number;
    look_y: number;
    raw_dy: number;
    anchor_dy: number;
    visual_dy: number;
    look_dy: number;
    self_y: number;
    world_y: number;
    raw_total_y: number;
    reaction_y: number;
    motion_k: number;
    anchor_gap_y: number;
    anchor_deadzone_y: number;
    auto_deadzone_y: number;
    motion_deadband_y: number;
    motion_target_y: number;
    motion_dir: number;
    stable_gap_y: number;
    stable_sleep: number;
    explicit_k: number;
    vertical_intent: number;
    jump_k: number;
    double_jump_k: number;
    jump_motion_k: number;
    dive_k: number;
    fall_k: number;
    look_offset_y: number;
    rig_offset_y: number;
    rig_mode: number;
    ride_k: number;
    camera_mode: number;
    rest_k: number;
    surface_rest_k: number;
    air_rest_k: number;
    meaningful_vertical_k: number;
    filtered_world_y: number;
    rider_mode: number;
    rider_inside: number;
    rider_gap_xz: number;
    rider_gap_forward: number;
    rider_gap_side: number;
    rider_gap_y: number;
    rider_gap_norm: number;
    rider_soft_k: number;
    rider_hard_k: number;
    rider_hard_correction: number;
    rider_controlled_k: number;
    aim_lag: number;
    resolved_vy: number;
    intent_applied_k: number;
    surface_constrained: number;
};

export type HeroCameraFocusTraceApi = {
    enabled: boolean;
    size: number;
    latest: () => HeroCameraFocusTraceSample | null;
    dump: () => HeroCameraFocusTraceSample[];
    clear: () => void;
};

type HeroCameraTraceGlobal = typeof globalThis & {
    __sunFlyCameraTrace?: HeroCameraFocusTraceApi;
};

export type HeroCameraTraceFocusDebug = {
    raw_y: number;
    anchor_y: number;
    visual_y: number;
    look_y: number;
    focus_d: number;
    y_t: number;
    ground_k: number;
    self_y: number;
    world_y: number;
    raw_dy: number;
    anchor_dy: number;
    visual_dy: number;
    look_dy: number;
    motion_raw_y: number;
    reaction_y: number;
    motion_k: number;
    anchor_gap_y: number;
    anchor_deadzone_y: number;
    auto_deadzone_y: number;
    motion_deadband_y: number;
    motion_target_y: number;
    motion_dir: number;
    stable_gap_y: number;
    stable_sleep: number;
    explicit_k: number;
    vertical_intent: number;
    jump_k: number;
    double_jump_k: number;
    jump_motion_k: number;
    dive_k: number;
    fall_k: number;
    look_y_offset: number;
    rig_mode: number;
    ride_k: number;
    camera_mode: number;
    rest_k: number;
    surface_rest_k: number;
    air_rest_k: number;
    meaningful_vertical_k: number;
    filtered_world_y: number;
    rider_mode: number;
    rider_inside: number;
    rider_gap_xz: number;
    rider_gap_forward: number;
    rider_gap_side: number;
    rider_gap_y: number;
    rider_gap_norm: number;
    rider_soft_k: number;
    rider_hard_k: number;
    rider_hard_correction: number;
    rider_controlled_k: number;
    // CameraTargetFrame / Aim Composer каналы (v6).
    aim_lag: number;
    resolved_vy: number;
    intent_applied_k: number;
    surface_constrained: number;
};

export type HeroCameraTraceCollisionDiag = {
    final_v: number;
    target_step: number;
    final_dist: number;
    look_target_step: number;
    look_step: number;
    look_dist: number;
    constrained: number;
    ground_c: number;
    ray_c: number;
    lift_c: number;
    pull_c: number;
    actor_c: number;
    // Зазор render-камеры над ground-min (0 = сидит на клампе); 9 = collision off.
    ground_clearance: number;
};

export type HeroCameraTraceSpringRigDebug = {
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

export class HeroCameraTrace {
    private readonly _focusTrace: HeroCameraFocusTraceSample[] = [];
    private _frameTraceBucket: Record<string, number> | null = null;
    private readonly _prevTraceCameraPos = new Vector3();
    private readonly _prevTraceLookAt = new Vector3();
    private readonly _tmpViewDir = new Vector3();
    private _hasPrevFrameTrace = false;
    private _prevTraceViewPitch = 0;
    private _focusTraceApi: HeroCameraFocusTraceApi | null = null;
    private _focusTraceFrame = 0;
    private _focusTraceEnabled = false;
    private _focusTraceLastLogAt = 0;

    constructor(
        private readonly _conf: HeroCameraConfig,
        private readonly _focusDebug: HeroCameraTraceFocusDebug,
        private readonly _collisionDiag: HeroCameraTraceCollisionDiag,
        private readonly _springRigDebug: HeroCameraTraceSpringRigDebug,
    ) {}

    updateFocusTrace(
        delta: number,
        rawDy: number,
        anchorDy: number,
        visualDy: number,
        lookDy: number,
        rawTotalY: number,
        reactionY: number,
        jumpRigOffsetY: number,
    ) {
        const enabled = this._isCameraTraceEnabled();
        if (!enabled) {
            this._disableFocusTrace();
            return;
        }

        this._installFocusTraceApi();
        const limit = 600;
        const t = typeof performance !== "undefined" ? performance.now() : Date.now();
        const sample: HeroCameraFocusTraceSample = {
            frame: this._focusTraceFrame,
            t: Number(t.toFixed(2)),
            dt: Number(Math.max(0, delta).toFixed(5)),
            raw_y: this._focusDebug.raw_y,
            anchor_y: this._focusDebug.anchor_y,
            visual_y: this._focusDebug.visual_y,
            look_y: this._focusDebug.look_y,
            raw_dy: Number(rawDy.toFixed(5)),
            anchor_dy: Number(anchorDy.toFixed(5)),
            visual_dy: Number(visualDy.toFixed(5)),
            look_dy: Number(lookDy.toFixed(5)),
            self_y: this._focusDebug.self_y,
            world_y: this._focusDebug.world_y,
            raw_total_y: Number(rawTotalY.toFixed(4)),
            reaction_y: Number(reactionY.toFixed(4)),
            motion_k: this._focusDebug.motion_k,
            anchor_gap_y: this._focusDebug.anchor_gap_y,
            anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
            auto_deadzone_y: this._focusDebug.auto_deadzone_y,
            motion_deadband_y: this._focusDebug.motion_deadband_y,
            motion_target_y: this._focusDebug.motion_target_y,
            motion_dir: this._focusDebug.motion_dir,
            stable_gap_y: this._focusDebug.stable_gap_y,
            stable_sleep: this._focusDebug.stable_sleep,
            explicit_k: this._focusDebug.explicit_k,
            vertical_intent: this._focusDebug.vertical_intent,
            jump_k: this._focusDebug.jump_k,
            double_jump_k: this._focusDebug.double_jump_k,
            jump_motion_k: this._focusDebug.jump_motion_k,
            dive_k: this._focusDebug.dive_k,
            fall_k: this._focusDebug.fall_k,
            look_offset_y: this._focusDebug.look_y_offset,
            rig_offset_y: Number(jumpRigOffsetY.toFixed(4)),
            rig_mode: this._focusDebug.rig_mode,
            ride_k: this._focusDebug.ride_k,
            camera_mode: this._focusDebug.camera_mode,
            rest_k: this._focusDebug.rest_k,
            surface_rest_k: this._focusDebug.surface_rest_k,
            air_rest_k: this._focusDebug.air_rest_k,
            meaningful_vertical_k: this._focusDebug.meaningful_vertical_k,
            filtered_world_y: this._focusDebug.filtered_world_y,
            rider_mode: this._focusDebug.rider_mode,
            rider_inside: this._focusDebug.rider_inside,
            rider_gap_xz: this._focusDebug.rider_gap_xz,
            rider_gap_forward: this._focusDebug.rider_gap_forward,
            rider_gap_side: this._focusDebug.rider_gap_side,
            rider_gap_y: this._focusDebug.rider_gap_y,
            rider_gap_norm: this._focusDebug.rider_gap_norm,
            rider_soft_k: this._focusDebug.rider_soft_k,
            rider_hard_k: this._focusDebug.rider_hard_k,
            rider_hard_correction: this._focusDebug.rider_hard_correction,
            rider_controlled_k: this._focusDebug.rider_controlled_k,
            aim_lag: this._focusDebug.aim_lag,
            resolved_vy: this._focusDebug.resolved_vy,
            intent_applied_k: this._focusDebug.intent_applied_k,
            surface_constrained: this._focusDebug.surface_constrained,
        };

        if (this._focusTrace.length < limit) {
            this._focusTrace.push(sample);
        } else {
            this._focusTrace[this._focusTraceFrame % limit] = sample;
        }
        this._focusTraceFrame += 1;
        this._focusTraceEnabled = true;
        if (this._focusTraceApi) {
            this._focusTraceApi.enabled = true;
            this._focusTraceApi.size = this._focusTrace.length;
        }
    }

    updateFrameTrace(renderCameraPos: Vector3, renderLookAt: Vector3, delta: number, jumpRigOffsetY: number) {
        if (!this._isCameraTraceEnabled()) {
            this._hasPrevFrameTrace = false;
            this._focusTraceLastLogAt = 0;
            this._frameTraceBucket = null;
            return;
        }

        const cameraDy = this._hasPrevFrameTrace ? renderCameraPos.y - this._prevTraceCameraPos.y : 0;
        const renderLookDy = this._hasPrevFrameTrace ? renderLookAt.y - this._prevTraceLookAt.y : 0;
        const viewDir = this._tmpViewDir.copy(renderLookAt).sub(renderCameraPos);
        const viewLen = Math.max(0.000001, viewDir.length());
        const viewPitch = MathUtils.radToDeg(Math.asin(MathUtils.clamp(viewDir.y / viewLen, -1, 1)));
        const viewPitchDy = this._hasPrevFrameTrace ? viewPitch - this._prevTraceViewPitch : 0;
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const sample: Record<string, number> = {
            dt: Math.max(0, delta),
            raw_y: this._focusDebug.raw_y,
            anchor_y: this._focusDebug.anchor_y,
            visual_y: this._focusDebug.visual_y,
            look_y: this._focusDebug.look_y,
            render_look_y: renderLookAt.y,
            camera_y: renderCameraPos.y,
            raw_dy: this._focusDebug.raw_dy,
            anchor_dy: this._focusDebug.anchor_dy,
            visual_dy: this._focusDebug.visual_dy,
            look_dy: this._focusDebug.look_dy,
            render_look_dy: renderLookDy,
            camera_dy: cameraDy,
            view_pitch: viewPitch,
            view_pitch_dy: viewPitchDy,
            radius: renderCameraPos.distanceTo(renderLookAt),
            self_y: this._focusDebug.self_y,
            world_y: this._focusDebug.world_y,
            raw_motion_y: this._focusDebug.motion_raw_y,
            reaction_y: this._focusDebug.reaction_y,
            motion_k: this._focusDebug.motion_k,
            anchor_gap_y: this._focusDebug.anchor_gap_y,
            anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
            auto_deadzone_y: this._focusDebug.auto_deadzone_y,
            motion_deadband_y: this._focusDebug.motion_deadband_y,
            motion_target_y: this._focusDebug.motion_target_y,
            motion_dir: this._focusDebug.motion_dir,
            stable_gap_y: this._focusDebug.stable_gap_y,
            stable_sleep: this._focusDebug.stable_sleep,
            explicit_k: this._focusDebug.explicit_k,
            vertical_intent: this._focusDebug.vertical_intent,
            jump_k: this._focusDebug.jump_k,
            double_jump_k: this._focusDebug.double_jump_k,
            jump_motion_k: this._focusDebug.jump_motion_k,
            dive_k: this._focusDebug.dive_k,
            fall_k: this._focusDebug.fall_k,
            look_offset_y: this._focusDebug.look_y_offset,
            rig_offset_y: jumpRigOffsetY,
            rig_mode: this._focusDebug.rig_mode,
            ride_k: this._focusDebug.ride_k,
            camera_mode: this._focusDebug.camera_mode,
            rest_k: this._focusDebug.rest_k,
            meaningful_vertical_k: this._focusDebug.meaningful_vertical_k,
            filtered_world_y: this._focusDebug.filtered_world_y,
            rider_mode: this._focusDebug.rider_mode,
            rider_inside: this._focusDebug.rider_inside,
            rider_gap_forward: this._focusDebug.rider_gap_forward,
            rider_gap_side: this._focusDebug.rider_gap_side,
            rider_gap_y: this._focusDebug.rider_gap_y,
            rider_gap_norm: this._focusDebug.rider_gap_norm,
            rider_soft_k: this._focusDebug.rider_soft_k,
            rider_hard_k: this._focusDebug.rider_hard_k,
            rider_hard_correction: this._focusDebug.rider_hard_correction,
            rider_controlled_k: this._focusDebug.rider_controlled_k,
            aim_lag: this._focusDebug.aim_lag,
            resolved_vy: this._focusDebug.resolved_vy,
            intent_applied_k: this._focusDebug.intent_applied_k,
            surface_constrained: this._focusDebug.surface_constrained,
            ground_clearance: this._collisionDiag.ground_clearance,
            final_v: this._collisionDiag.final_v,
            target_step: this._collisionDiag.target_step,
            final_dist: this._collisionDiag.final_dist,
            look_target_step: this._collisionDiag.look_target_step,
            look_step: this._collisionDiag.look_step,
            look_dist: this._collisionDiag.look_dist,
            constrained: this._collisionDiag.constrained,
            ground_c: this._collisionDiag.ground_c,
            ray_c: this._collisionDiag.ray_c,
            lift_c: this._collisionDiag.lift_c,
            pull_c: this._collisionDiag.pull_c,
            actor_c: this._collisionDiag.actor_c,
            focus_spring_lag: this._springRigDebug.focus_lag,
            focus_spring_radius_k: this._springRigDebug.focus_radius_k,
            focus_spring_target_step: this._springRigDebug.focus_target_step,
            focus_spring_speed: this._springRigDebug.focus_speed,
            focus_spring_constrained: this._springRigDebug.focus_constrained,
            operator_spring_lag: this._springRigDebug.operator_lag,
            operator_spring_radius_k: this._springRigDebug.operator_radius_k,
            operator_spring_target_step: this._springRigDebug.operator_target_step,
            operator_spring_speed: this._springRigDebug.operator_speed,
            operator_spring_constrained: this._springRigDebug.operator_constrained,
        };

        this._accumulateCameraFrameTrace(now, sample);

        this._prevTraceCameraPos.copy(renderCameraPos);
        this._prevTraceLookAt.copy(renderLookAt);
        this._prevTraceViewPitch = viewPitch;
        this._hasPrevFrameTrace = true;
    }

    private _isCameraTraceEnabled() {
        return this._isCameraTraceUrlEnabled()
            || this._conf.debug.camera === true
            || this._conf.debug.follow === true
            || this._conf.debug.focus === true
            || this._conf.spring_rig.focus.debug === true
            || this._conf.spring_rig.operator.debug === true
            || this._conf.collision.diag_enable === true;
    }

    private _isCameraTraceUrlEnabled() {
        if (typeof window === "undefined") return false;
        const query = window.location?.search ?? "";
        return query.includes("cameraTrace=1") || query.includes("camera_trace=1");
    }

    private _installFocusTraceApi() {
        if (this._focusTraceApi) return;

        this._focusTraceApi = {
            enabled: false,
            size: 0,
            latest: () => this._getFocusTraceDump().at(-1) ?? null,
            dump: () => this._getFocusTraceDump(),
            clear: () => this._clearFocusTrace(),
        };
        (globalThis as HeroCameraTraceGlobal).__sunFlyCameraTrace = this._focusTraceApi;
    }

    private _getFocusTraceDump() {
        const limit = this._focusTrace.length;
        if (limit <= 0 || this._focusTraceFrame <= limit) {
            return this._focusTrace.slice();
        }
        const start = this._focusTraceFrame % limit;
        return this._focusTrace.slice(start).concat(this._focusTrace.slice(0, start));
    }

    private _clearFocusTrace() {
        this._focusTrace.length = 0;
        this._focusTraceFrame = 0;
        if (this._focusTraceApi) {
            this._focusTraceApi.size = 0;
        }
    }

    private _disableFocusTrace() {
        if (!this._focusTraceEnabled) return;
        this._clearFocusTrace();
        this._focusTraceEnabled = false;
        if (this._focusTraceApi) {
            this._focusTraceApi.enabled = false;
        }
    }

    private _accumulateCameraFrameTrace(now: number, sample: Record<string, number>) {
        const rangeKeys = [
            "raw_y",
            "anchor_y",
            "visual_y",
            "look_y",
            "motion_target_y",
            "render_look_y",
            "camera_y",
            "view_pitch",
            "radius",
            "camera_mode",
            "final_v",
            "target_step",
            "final_dist",
            "look_target_step",
            "look_step",
            "look_dist",
            "resolved_vy",
            "ground_clearance",
            "focus_spring_lag",
            "focus_spring_radius_k",
            "operator_spring_lag",
            "operator_spring_radius_k",
        ];
        const absKeys = [
            "raw_dy",
            "anchor_dy",
            "visual_dy",
            "look_dy",
            "render_look_dy",
            "camera_dy",
            "view_pitch_dy",
            "self_y",
            "world_y",
            "raw_motion_y",
            "reaction_y",
            "anchor_gap_y",
            "anchor_deadzone_y",
            "auto_deadzone_y",
            "motion_deadband_y",
            "motion_dir",
            "stable_gap_y",
            "stable_sleep",
            "explicit_k",
            "vertical_intent",
            "jump_k",
            "double_jump_k",
            "jump_motion_k",
            "dive_k",
            "fall_k",
            "rest_k",
            "meaningful_vertical_k",
            "filtered_world_y",
            "rider_gap_forward",
            "rider_gap_side",
            "rider_gap_y",
            "rider_gap_norm",
            "rider_soft_k",
            "rider_hard_k",
            "rider_hard_correction",
            "rider_controlled_k",
            "ride_k",
            "rig_offset_y",
            "aim_lag",
            "intent_applied_k",
            "surface_constrained",
            "focus_spring_target_step",
            "focus_spring_speed",
            "operator_spring_target_step",
            "operator_spring_speed",
        ];
        const flipKeys = [
            "raw_dy",
            "anchor_dy",
            "visual_dy",
            "look_dy",
            "render_look_dy",
            "camera_dy",
            "view_pitch_dy",
        ];
        const flipEpsilon: Record<string, number> = {
            raw_dy: 0.00004,
            anchor_dy: 0.00004,
            visual_dy: 0.00004,
            look_dy: 0.00004,
            render_look_dy: 0.00004,
            camera_dy: 0.00004,
            view_pitch_dy: 0.003,
        };

        if (!this._frameTraceBucket) {
            const bucket: Record<string, number> = {
                started_at: now,
                count: 0,
                constrained_frames: 0,
                ground_frames: 0,
                ray_frames: 0,
                lift_frames: 0,
                pull_frames: 0,
                actor_frames: 0,
            };
            for (const key of rangeKeys) {
                bucket[`${key}_min`] = sample[key];
                bucket[`${key}_max`] = sample[key];
            }
            for (const key of absKeys) {
                bucket[`${key}_abs_max`] = 0;
            }
            for (const key of flipKeys) {
                bucket[`${key}_sign`] = 0;
                bucket[`${key}_flips`] = 0;
            }
            this._frameTraceBucket = bucket;
            this._focusTraceLastLogAt = now;
        }

        const bucket = this._frameTraceBucket;
        bucket.count += 1;
        bucket.constrained_frames += sample.constrained > 0 ? 1 : 0;
        bucket.ground_frames += sample.ground_c > 0 ? 1 : 0;
        bucket.ray_frames += sample.ray_c > 0 ? 1 : 0;
        bucket.lift_frames += sample.lift_c > 0 ? 1 : 0;
        bucket.pull_frames += sample.pull_c > 0 ? 1 : 0;
        bucket.actor_frames += sample.actor_c > 0 ? 1 : 0;
        for (const key of rangeKeys) {
            bucket[`${key}_min`] = Math.min(bucket[`${key}_min`], sample[key]);
            bucket[`${key}_max`] = Math.max(bucket[`${key}_max`], sample[key]);
        }
        for (const key of absKeys) {
            bucket[`${key}_abs_max`] = Math.max(bucket[`${key}_abs_max`], Math.abs(sample[key]));
        }
        for (const key of flipKeys) {
            const absValue = Math.abs(sample[key]);
            const sign = absValue > (flipEpsilon[key] ?? 0.00004) ? Math.sign(sample[key]) : 0;
            if (sign !== 0) {
                const lastSign = bucket[`${key}_sign`];
                if (lastSign !== 0 && lastSign !== sign) {
                    bucket[`${key}_flips`] += 1;
                }
                bucket[`${key}_sign`] = sign;
            }
        }

        const elapsed = now - bucket.started_at;
        if (elapsed >= 500) {
            this._focusTraceLastLogAt = now;
            const tracePayload = {
                period_ms: Number(elapsed.toFixed(1)),
                frames: bucket.count,
                dt: Number(sample.dt.toFixed(5)),
                raw_y: this._focusDebug.raw_y,
                anchor_y: this._focusDebug.anchor_y,
                visual_y: this._focusDebug.visual_y,
                look_y: this._focusDebug.look_y,
                render_look_y: Number(sample.render_look_y.toFixed(4)),
                camera_y: Number(sample.camera_y.toFixed(4)),
                raw_dy: this._focusDebug.raw_dy,
                anchor_dy: this._focusDebug.anchor_dy,
                visual_dy: this._focusDebug.visual_dy,
                look_dy: this._focusDebug.look_dy,
                render_look_dy: Number(sample.render_look_dy.toFixed(5)),
                camera_dy: Number(sample.camera_dy.toFixed(5)),
                focus_d: this._focusDebug.focus_d,
                view_pitch: Number(sample.view_pitch.toFixed(3)),
                radius: Number(sample.radius.toFixed(4)),
                ranges: {
                    raw_y: this._traceRange(bucket, "raw_y", 5),
                    anchor_y: this._traceRange(bucket, "anchor_y", 5),
                    visual_y: this._traceRange(bucket, "visual_y", 5),
                    look_y: this._traceRange(bucket, "look_y", 5),
                    motion_target_y: this._traceRange(bucket, "motion_target_y", 5),
                    render_look_y: this._traceRange(bucket, "render_look_y", 5),
                    camera_y: this._traceRange(bucket, "camera_y", 5),
                    view_pitch: this._traceRange(bucket, "view_pitch", 4),
                    radius: this._traceRange(bucket, "radius", 5),
                    camera_mode: this._traceRange(bucket, "camera_mode", 0),
                    resolved_vy: this._traceRange(bucket, "resolved_vy", 4),
                    ground_clearance: this._traceRange(bucket, "ground_clearance", 4),
                    focus_spring_lag: this._traceRange(bucket, "focus_spring_lag", 5),
                    focus_spring_radius_k: this._traceRange(bucket, "focus_spring_radius_k", 4),
                    operator_spring_lag: this._traceRange(bucket, "operator_spring_lag", 5),
                    operator_spring_radius_k: this._traceRange(bucket, "operator_spring_radius_k", 4),
                },
                peaks: {
                    raw_dy: this._traceRound(bucket.raw_dy_abs_max, 5),
                    anchor_dy: this._traceRound(bucket.anchor_dy_abs_max, 5),
                    visual_dy: this._traceRound(bucket.visual_dy_abs_max, 5),
                    look_dy: this._traceRound(bucket.look_dy_abs_max, 5),
                    render_look_dy: this._traceRound(bucket.render_look_dy_abs_max, 5),
                    camera_dy: this._traceRound(bucket.camera_dy_abs_max, 5),
                    view_pitch_dy: this._traceRound(bucket.view_pitch_dy_abs_max, 4),
                    final_v: this._traceRound(bucket.final_v_max, 4),
                    target_step: this._traceRound(bucket.target_step_max, 5),
                    final_dist: this._traceRound(bucket.final_dist_max, 5),
                    look_step: this._traceRound(bucket.look_step_max, 5),
                    look_target_step: this._traceRound(bucket.look_target_step_max, 5),
                    look_dist: this._traceRound(bucket.look_dist_max, 5),
                    self_y: this._traceRound(bucket.self_y_abs_max, 4),
                    world_y: this._traceRound(bucket.world_y_abs_max, 4),
                    raw_motion_y: this._traceRound(bucket.raw_motion_y_abs_max, 4),
                    reaction_y: this._traceRound(bucket.reaction_y_abs_max, 4),
                    anchor_gap_y: this._traceRound(bucket.anchor_gap_y_abs_max, 5),
                    anchor_deadzone_y: this._traceRound(bucket.anchor_deadzone_y_abs_max, 5),
                    auto_deadzone_y: this._traceRound(bucket.auto_deadzone_y_abs_max, 5),
                    motion_deadband_y: this._traceRound(bucket.motion_deadband_y_abs_max, 5),
                    motion_dir: this._traceRound(bucket.motion_dir_abs_max, 0),
                    stable_gap_y: this._traceRound(bucket.stable_gap_y_abs_max, 5),
                    stable_sleep: this._traceRound(bucket.stable_sleep_abs_max, 0),
                    explicit_k: this._traceRound(bucket.explicit_k_abs_max, 4),
                    vertical_intent: this._traceRound(bucket.vertical_intent_abs_max, 4),
                    jump_k: this._traceRound(bucket.jump_k_abs_max, 4),
                    double_jump_k: this._traceRound(bucket.double_jump_k_abs_max, 4),
                    jump_motion_k: this._traceRound(bucket.jump_motion_k_abs_max, 4),
                    dive_k: this._traceRound(bucket.dive_k_abs_max, 4),
                    fall_k: this._traceRound(bucket.fall_k_abs_max, 4),
                    rest_k: this._traceRound(bucket.rest_k_abs_max, 4),
                    meaningful_vertical_k: this._traceRound(bucket.meaningful_vertical_k_abs_max, 4),
                    filtered_world_y: this._traceRound(bucket.filtered_world_y_abs_max, 4),
                    rider_gap_forward: this._traceRound(bucket.rider_gap_forward_abs_max, 4),
                    rider_gap_side: this._traceRound(bucket.rider_gap_side_abs_max, 4),
                    rider_gap_y: this._traceRound(bucket.rider_gap_y_abs_max, 4),
                    rider_gap_norm: this._traceRound(bucket.rider_gap_norm_abs_max, 4),
                    rider_soft_k: this._traceRound(bucket.rider_soft_k_abs_max, 4),
                    rider_hard_k: this._traceRound(bucket.rider_hard_k_abs_max, 0),
                    rider_hard_correction: this._traceRound(bucket.rider_hard_correction_abs_max, 4),
                    rider_controlled_k: this._traceRound(bucket.rider_controlled_k_abs_max, 4),
                    aim_lag: this._traceRound(bucket.aim_lag_abs_max, 4),
                    intent_applied_k: this._traceRound(bucket.intent_applied_k_abs_max, 4),
                    surface_constrained: this._traceRound(bucket.surface_constrained_abs_max, 0),
                    focus_spring_target_step: this._traceRound(bucket.focus_spring_target_step_abs_max, 5),
                    focus_spring_speed: this._traceRound(bucket.focus_spring_speed_abs_max, 4),
                    operator_spring_target_step: this._traceRound(bucket.operator_spring_target_step_abs_max, 5),
                    operator_spring_speed: this._traceRound(bucket.operator_spring_speed_abs_max, 4),
                },
                flips: {
                    raw_dy: bucket.raw_dy_flips,
                    anchor_dy: bucket.anchor_dy_flips,
                    visual_dy: bucket.visual_dy_flips,
                    look_dy: bucket.look_dy_flips,
                    render_look_dy: bucket.render_look_dy_flips,
                    camera_dy: bucket.camera_dy_flips,
                    view_pitch_dy: bucket.view_pitch_dy_flips,
                },
                self_y: this._focusDebug.self_y,
                world_y: this._focusDebug.world_y,
                raw_motion_y: this._focusDebug.motion_raw_y,
                reaction_y: this._focusDebug.reaction_y,
                motion_k: this._focusDebug.motion_k,
                anchor_gap_y: this._focusDebug.anchor_gap_y,
                anchor_deadzone_y: this._focusDebug.anchor_deadzone_y,
                auto_deadzone_y: this._focusDebug.auto_deadzone_y,
                stable_gap_y: this._focusDebug.stable_gap_y,
                stable_sleep: this._focusDebug.stable_sleep,
                explicit_k: this._focusDebug.explicit_k,
                vertical_intent: this._focusDebug.vertical_intent,
                jump_k: this._focusDebug.jump_k,
                double_jump_k: this._focusDebug.double_jump_k,
                jump_motion_k: this._focusDebug.jump_motion_k,
                dive_k: this._focusDebug.dive_k,
                fall_k: this._focusDebug.fall_k,
                y_t: this._focusDebug.y_t,
                ground_k: this._focusDebug.ground_k,
                camera_mode: this._focusDebug.camera_mode,
                rest_k: this._focusDebug.rest_k,
                surface_rest_k: this._focusDebug.surface_rest_k,
                air_rest_k: this._focusDebug.air_rest_k,
                meaningful_vertical_k: this._focusDebug.meaningful_vertical_k,
                filtered_world_y: this._focusDebug.filtered_world_y,
                look_offset_y: this._focusDebug.look_y_offset,
                rig_offset_y: Number(sample.rig_offset_y.toFixed(4)),
                rig_mode: this._focusDebug.rig_mode,
                ride_k: this._focusDebug.ride_k,
                rider_mode: this._focusDebug.rider_mode,
                rider_inside: this._focusDebug.rider_inside,
                rider_gap_forward: this._focusDebug.rider_gap_forward,
                rider_gap_side: this._focusDebug.rider_gap_side,
                rider_gap_y: this._focusDebug.rider_gap_y,
                rider_gap_norm: this._focusDebug.rider_gap_norm,
                rider_soft_k: this._focusDebug.rider_soft_k,
                rider_hard_k: this._focusDebug.rider_hard_k,
                rider_hard_correction: this._focusDebug.rider_hard_correction,
                rider_controlled_k: this._focusDebug.rider_controlled_k,
                final_v: this._collisionDiag.final_v,
                target_step: this._collisionDiag.target_step,
                final_dist: this._collisionDiag.final_dist,
                look_target_step: this._collisionDiag.look_target_step,
                look_step: this._collisionDiag.look_step,
                look_dist: this._collisionDiag.look_dist,
                constrained: this._collisionDiag.constrained,
                ground_c: this._collisionDiag.ground_c,
                ray_c: this._collisionDiag.ray_c,
                lift_c: this._collisionDiag.lift_c,
                pull_c: this._collisionDiag.pull_c,
                actor_c: this._collisionDiag.actor_c,
                spring_rig: {
                    focus_lag: this._springRigDebug.focus_lag,
                    focus_radius_k: this._springRigDebug.focus_radius_k,
                    focus_constrained: this._springRigDebug.focus_constrained,
                    operator_lag: this._springRigDebug.operator_lag,
                    operator_radius_k: this._springRigDebug.operator_radius_k,
                    operator_constrained: this._springRigDebug.operator_constrained,
                },
                constrained_frames: bucket.constrained_frames,
                ground_frames: bucket.ground_frames,
                ray_frames: bucket.ray_frames,
                lift_frames: bucket.lift_frames,
                pull_frames: bucket.pull_frames,
                actor_frames: bucket.actor_frames,
            };
            const traceJson = JSON.stringify(tracePayload);
            if (typeof document !== "undefined") {
                document.documentElement.dataset.sunFlyCameraTrace = traceJson;
            }
            console.info("[HeroCamera][focus_trace]", traceJson);
            this._frameTraceBucket = null;
        }
    }

    private _traceRange(bucket: Record<string, number>, key: string, digits: number) {
        return this._traceRound(bucket[`${key}_max`] - bucket[`${key}_min`], digits);
    }

    private _traceRound(value: number, digits: number) {
        return Number(value.toFixed(digits));
    }
}
