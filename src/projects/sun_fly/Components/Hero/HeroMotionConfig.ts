import { Vector3 } from "three";

import { objV3Get } from "../../../../helper/ThreeHelper";
import { clamp01 } from "../../../../helper/Easing";
import {
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";
import { FieldCurveMode } from "../../Physics/FieldSample";
import type { ArcadeFlowParticipation } from "../../Physics/ArcadeFlowResponse";
import {
    FieldControllerMode,
    HeroAirCapability,
    HeroCamera3DModel,
    HeroFlightControlMode,
    HeroMotionConfig,
    HeroMotionRange,
    HeroPoseHeadingMode,
} from "./HeroMotionTypes";

export function normalizeHeroAirCapability(
    value: unknown,
    legacyCanFly = false,
): HeroAirCapability {
    if (value === "JUMP_ONLY" || value === "GLIDE" || value === "POWERED_FLIGHT") {
        return value;
    }
    return legacyCanFly ? "POWERED_FLIGHT" : "JUMP_ONLY";
}

export function heroCanGlide(conf: Pick<HeroMotionConfig, "air_capability">) {
    return conf.air_capability === "GLIDE" || conf.air_capability === "POWERED_FLIGHT";
}

export function heroCanPoweredFlight(conf: Pick<HeroMotionConfig, "air_capability">) {
    return conf.air_capability === "POWERED_FLIGHT";
}

export function heroUsesSpaceField(conf: Pick<HeroMotionConfig, "field">) {
    return conf.field.enabled !== false;
}

export function heroUsesWorldPhysics(conf: Pick<HeroMotionConfig, "field">) {
    return heroUsesSpaceField(conf) && conf.field.world_physics_enabled !== false;
}

export function getHeroArcadeFlowParticipation(
    conf: Pick<HeroMotionConfig, "air_capability" | "field">,
): ArcadeFlowParticipation {
    if (
        !heroUsesSpaceField(conf)
        || conf.field.controller !== "ARCADE_FLOW"
        || conf.field.arcade.capture.enabled === false
    ) {
        return "BOUNDARY_ONLY";
    }
    return heroCanPoweredFlight(conf) ? "CAPTURED_FLOW" : "BOUNDARY_ONLY";
}

export function heroUsesArcadeFieldSolver(
    conf: Pick<HeroMotionConfig, "field">,
) {
    return heroUsesSpaceField(conf) && (
        conf.field.controller === "ARCADE_FLOW"
        || conf.field.controller === "COLLIDER_ONLY"
    );
}

export function normalizeHeroFlightControlMode(
    value: unknown,
    legacyCameraVerticalEnabled = false,
): HeroFlightControlMode {
    if (value === "DIRECT_STEER") return "FREE_ORBIT";
    if (value === "CAMERA_3D" || value === "FREE_ORBIT" || value === "CAMERA_LEVEL") {
        return value;
    }
    return legacyCameraVerticalEnabled ? "CAMERA_3D" : "CAMERA_LEVEL";
}

export function normalizeHeroCamera3DModel(value: unknown): HeroCamera3DModel {
    return value === "DIRECTIONAL" ? "DIRECTIONAL" : "LEGACY";
}

export function normalizeHeroPoseHeadingMode(value: unknown): HeroPoseHeadingMode {
    return value === "MOTION_SYNC" ? "MOTION_SYNC" : "INTENT";
}

export function createHeroMotionDefaultConfig(): HeroMotionConfig {
    return {
        spawn: {
            position: new Vector3(),
        },
        debug: {
            motion: false,
            motion_capability: true,
            motion_start: true,
            motion_cruise: true,
            motion_jump: true,
            motion_jump_channels: {
                jump: true,
                jump_camera: true,
            },
            motion_dive: true,
            motion_glide: true,
            motion_boost: true,
            motion_landing: true,
            motion_pose: true,
            motion_gauges: true,
            motion_terrain_approach: false,
            motion_terrain_approach_channels: {
                free_path: true,
                planned_path: true,
                surface: true,
                clearance: true,
                radius: true,
                timing: true,
            },
            interaction: false,
        },
        air_capability: "GLIDE",
        surface: {
            align_h: 0.7,
        },
        motion: {
            start: {
                enabled: true,
                duration: 0.22,
                sync_jump_t: true,
                speed_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                speed_curve_preset: "ease_in_out",
            },
            cruise: {
                base_speed: 0.18,
                max_speed: 0.34,
                acc_time: 0.28,
                dec_time: 0.42,
                acc_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                acc_curve_preset: "ease_in_out",
                dec_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                dec_curve_preset: "ease_in_out",
            },
            agility: {
                enabled: true,
                speed_range: { min: 0.18, max: 0.34 },
                response_mul: { min: 0.7, max: 2.2 },
                curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                curve_preset: "ease_in_out",
            },
            glide: {
                enabled: true,
                support_k: 0.55,
                speed_range: { min: 0.18, max: 0.34 },
                vertical_damping_t: 0.22,
                terrain_approach: {
                    enable: true,
                    clearance_h: 0.25,
                    curve_strength: 18,
                },
            },
            control: {
                mode: "CAMERA_LEVEL",
                camera_3d_model: "LEGACY",
                directional: {
                    neutral_pitch: 0,
                    pitch_deadzone: 0.04,
                    flight_pitch_range: { min: -1.4, max: 1.4 },
                    response_t: 0.18,
                    pitch_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                    pitch_curve_preset: "ease_in_out",
                },
                vertical_deadzone: 0.18,
                vertical_power: 0.75,
                view_forward_k: 1,
                fall_guard_enable: true,
                fall_guard_k: 0.65,
                fall_recover_t: 0.35,
                vertical_t: 0.18,
            },
        },
        field: {
            enabled: true,
            controller: "ARCADE_FLOW",
            world_physics_enabled: true,
            gravity: 3.8,
            field_h: 0.4,
            field_curve_mode: "CURVE",
            field_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
            field_curve_preset: "ease_in_out",
            near_h: 0.4,
            hold_k: 0.18,
            hold_target_phi: 0,
            block_k: 1,
            soft_depth: 0,
            stick_k: 0.18,
            drag_k: 0.08,
            friction_k: 0.18,
            arcade: {
                move: {
                    cruise_speed: 0.34,
                    acc_time: 0.28,
                    dec_time: 0.42,
                    inertia_t: 0.72,
                },
                capture: {
                    enabled: true,
                    enter_speed: 0.12,
                    full_speed: 0.32,
                    capture_t: 0.16,
                    release_t: 0.38,
                    support_k: 0.92,
                },
                layer: {
                    capture_layer: true,
                    target_phi: 0,
                    hold_k: 0.42,
                    hold_t: 0.24,
                    acc_max: 3.2,
                    escape_up_k: 0.72,
                    escape_down_k: 0.45,
                },
                surface: {
                    enabled: true,
                    follow_k: 0.7,
                    follow_t: 0.16,
                    follow_acc_max: 4.8,
                    slope_k: 0.26,
                    boundary_k: 1,
                    soft_depth: 0,
                    pass_through_k: 0,
                    flow_drag_k: 0.05,
                    rest_speed: 0.035,
                },
            },
        },
        move: {
            world_motion: "WORLD_SCROLL",
            move_speed: 0.3,
            acc_time: 0.35,
            dec_time: 0.55,
        },
        animation: {
            idle_speed: 0.18,
            auto_landing: {
                enabled: true,
                predict_t: { min: 0, max: 2.4 },
            },
            yz_pose: {
                min_speed: 0.05,
                full_speed: 0.3,
                min_height: 0.12,
                full_height: 0.55,
                takeoff_delay: 0.22,
                in_t: 0.28,
                out_t: 0.12,
                curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                curve_preset: "ease_in_out",
            },
            y_angle_range: { min: 0.08, max: 1.2 },
            y_speed_range: { min: 2.63, max: 5.54 },
            y_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
            y_curve_preset: "ease_in_out",
            z_turn_angle_range: { min: 0.05, max: 1.2 },
            z_turn_roll: 1.2,
            z_turn_t: 0.084,
            z_turn_curve: cloneCurve(CURVE_PRESETS.jump_arc),
            z_turn_curve_preset: "jump_arc",
            horizontal_pose: {
                enabled: true,
                heading_mode: "INTENT",
                z_roll_hold: true,
                z_roll_hold_min: 0.05,
                z_roll_release_t: 0.35,
            },
            reverse_brake: {
                enable: false,
                angle: 2.1,
                release_speed: 0.16,
                hold_k: 0.85,
            },
            vertical_pose: {
                enabled: true,
                x_up: -0.95,
                x_down: 0.76,
                x_speed_range: { min: 0.08, max: 0.905 },
                x_in: 0.031,
                x_out: 0.3,
                x_curve: cloneCurve(CURVE_PRESETS.linear),
                x_curve_preset: "linear",
            },
        },
        jump: {
            enabled: true,
            jump_1_h: 0.9,
            jump_2_h: 0.78,
            jump_up_t: 0.22,
            jump_2_window_t: 0.42,
            air_repeat_t: 0.42,
            requires_shift: false,
            ground_jump_visual_t: 0.6,
            air_lift_enable: false,
            air_lift_speed: 0.95,
            air_lift_t: 0.52,
            air_lift_release_t: 0.34,
            jump_curve: cloneCurve(CURVE_PRESETS.jump_arc),
            jump_curve_preset: "jump_arc",
            jump_1_curve: cloneCurve(CURVE_PRESETS.dive_arc),
            jump_1_curve_preset: "dive_arc",
            jump_2_curve: cloneCurve(CURVE_PRESETS.dive_arc),
            jump_2_curve_preset: "dive_arc",
            air_lift_curve: cloneCurve(CURVE_PRESETS.linear),
            air_lift_curve_preset: "linear",
            air_lift_release_curve: cloneCurve(CURVE_PRESETS.linear),
            air_lift_release_curve_preset: "linear",
        },
        landing: {
            assist_enabled: true,
            height_range: { min: 0.12, max: 0.42 },
            down_acc: 0.55,
            anti_bounce_t: 0.45,
        },
        boost: {
            enabled: true,
            double_tap_t: 0.32,
            active_t: 1.6,
            speed_mul: 1.65,
            requires_cruise_ready: false,
            ready_speed: { min: 0.18, max: 0.28 },
            ready_k: 0.85,
            boost_curve: cloneCurve(CURVE_PRESETS.jump_arc),
            boost_curve_preset: "jump_arc",
        },
        fall: {
            dive_enabled: true,
            dive_acc: 0.92,
            dive_t: 0.22,
            dive_curve: cloneCurve(CURVE_PRESETS.dive_arc),
            dive_curve_preset: "dive_arc",
        },
        body: {
            mass: 1,
            contact_t: 0.08,
            inertia_t: 0.65,
        },
        interaction: {
            dpos: new Vector3(0, -0.02, 0.16),
        },
    };
}

export function applyHeroMotionConfig(conf: HeroMotionConfig, source: any) {
    if (!source || typeof source !== "object") return;

    conf.spawn.position.copy(objV3Get(source?.spawn?.position ?? conf.spawn.position));
    if (source?.air_capability != null) {
        conf.air_capability = normalizeHeroAirCapability(source.air_capability);
    } else if (source?.can_fly != null) {
        conf.air_capability = normalizeHeroAirCapability(undefined, source.can_fly === true);
    }
    if (source?.debug && typeof source.debug === "object") {
        if (source.debug.motion != null) {
            conf.debug.motion = source.debug.motion === true;
        }
        if (source.debug.motion_capability != null) {
            conf.debug.motion_capability = source.debug.motion_capability !== false;
        }
        if (source.debug.motion_start != null) {
            conf.debug.motion_start = source.debug.motion_start !== false;
        }
        if (source.debug.motion_cruise != null) {
            conf.debug.motion_cruise = source.debug.motion_cruise !== false;
        }
        if (source.debug.motion_jump != null) {
            conf.debug.motion_jump = source.debug.motion_jump !== false;
        }
        if (source.debug.motion_jump_channels && typeof source.debug.motion_jump_channels === "object") {
            if (source.debug.motion_jump_channels.jump != null) {
                conf.debug.motion_jump_channels.jump = source.debug.motion_jump_channels.jump !== false;
            }
            if (source.debug.motion_jump_channels.jump_camera != null) {
                conf.debug.motion_jump_channels.jump_camera = source.debug.motion_jump_channels.jump_camera !== false;
            }
        }
        if (source.debug.motion_dive != null) {
            conf.debug.motion_dive = source.debug.motion_dive !== false;
        }
        const motionGlideDebug = source.debug.motion_glide ?? source.debug.motion_air_support;
        if (motionGlideDebug != null) {
            conf.debug.motion_glide = motionGlideDebug !== false;
        }
        if (source.debug.motion_boost != null) {
            conf.debug.motion_boost = source.debug.motion_boost !== false;
        }
        if (source.debug.motion_landing != null) {
            conf.debug.motion_landing = source.debug.motion_landing !== false;
        }
        if (source.debug.motion_pose != null) {
            conf.debug.motion_pose = source.debug.motion_pose !== false;
        }
        if (source.debug.motion_gauges != null) {
            conf.debug.motion_gauges = source.debug.motion_gauges !== false;
        }
        if (source.debug.motion_terrain_approach != null) {
            conf.debug.motion_terrain_approach = source.debug.motion_terrain_approach === true;
        }
        if (
            source.debug.motion_terrain_approach_channels
            && typeof source.debug.motion_terrain_approach_channels === "object"
        ) {
            const channels = source.debug.motion_terrain_approach_channels;
            if (channels.free_path != null) {
                conf.debug.motion_terrain_approach_channels.free_path = channels.free_path !== false;
            }
            if (channels.planned_path != null) {
                conf.debug.motion_terrain_approach_channels.planned_path = channels.planned_path !== false;
            }
            if (channels.surface != null) {
                conf.debug.motion_terrain_approach_channels.surface = channels.surface !== false;
            }
            if (channels.clearance != null) {
                conf.debug.motion_terrain_approach_channels.clearance = channels.clearance !== false;
            }
            if (channels.radius != null) {
                conf.debug.motion_terrain_approach_channels.radius = channels.radius !== false;
            }
            if (channels.timing != null) {
                conf.debug.motion_terrain_approach_channels.timing = channels.timing !== false;
            }
        }
        if (source.debug.interaction != null) {
            conf.debug.interaction = source.debug.interaction === true;
        }
    }
    if (source?.surface && typeof source.surface === "object") {
        if (source.surface.align_h != null) {
            conf.surface.align_h = Number(source.surface.align_h);
        }
    }
    if (source?.align_h != null) {
        conf.surface.align_h = Number(source.align_h);
    }

    if (source?.motion && typeof source.motion === "object") {
        const motion = source.motion;
        if (motion.start && typeof motion.start === "object") {
            const start = motion.start;
            if (start.enabled != null) conf.motion.start.enabled = start.enabled !== false;
            if (start.duration != null) conf.motion.start.duration = Number(start.duration);
            if (start.sync_jump_t != null) conf.motion.start.sync_jump_t = start.sync_jump_t !== false;
            if (start.speed_curve != null) conf.motion.start.speed_curve = curveFromUnknown(start.speed_curve, conf.motion.start.speed_curve);
            if (start.speed_curve_preset != null) {
                conf.motion.start.speed_curve_preset = normalizePreset(start.speed_curve_preset);
                if (conf.motion.start.speed_curve_preset !== "custom") {
                    conf.motion.start.speed_curve = cloneCurve(CURVE_PRESETS[conf.motion.start.speed_curve_preset]);
                }
            }
        }
        if (motion.cruise && typeof motion.cruise === "object") {
            const cruise = motion.cruise;
            if (cruise.base_speed != null) conf.motion.cruise.base_speed = Number(cruise.base_speed);
            if (cruise.max_speed != null) conf.motion.cruise.max_speed = Number(cruise.max_speed);
            if (cruise.acc_time != null) conf.motion.cruise.acc_time = Number(cruise.acc_time);
            if (cruise.dec_time != null) conf.motion.cruise.dec_time = Number(cruise.dec_time);
            if (cruise.acc_curve != null) conf.motion.cruise.acc_curve = curveFromUnknown(cruise.acc_curve, conf.motion.cruise.acc_curve);
            if (cruise.acc_curve_preset != null) {
                conf.motion.cruise.acc_curve_preset = normalizePreset(cruise.acc_curve_preset);
                if (conf.motion.cruise.acc_curve_preset !== "custom") {
                    conf.motion.cruise.acc_curve = cloneCurve(CURVE_PRESETS[conf.motion.cruise.acc_curve_preset]);
                }
            }
            if (cruise.dec_curve != null) conf.motion.cruise.dec_curve = curveFromUnknown(cruise.dec_curve, conf.motion.cruise.dec_curve);
            if (cruise.dec_curve_preset != null) {
                conf.motion.cruise.dec_curve_preset = normalizePreset(cruise.dec_curve_preset);
                if (conf.motion.cruise.dec_curve_preset !== "custom") {
                    conf.motion.cruise.dec_curve = cloneCurve(CURVE_PRESETS[conf.motion.cruise.dec_curve_preset]);
                }
            }
        }
        if (motion.agility && typeof motion.agility === "object") {
            const agility = motion.agility;
            if (agility.enabled != null) conf.motion.agility.enabled = agility.enabled !== false;
            if (agility.speed_range != null) applyRangeSource(conf.motion.agility.speed_range, agility.speed_range);
            if (agility.response_mul != null) applyRangeSource(conf.motion.agility.response_mul, agility.response_mul);
            if (agility.curve != null) conf.motion.agility.curve = curveFromUnknown(agility.curve, conf.motion.agility.curve);
            if (agility.curve_preset != null) {
                conf.motion.agility.curve_preset = normalizePreset(agility.curve_preset);
                if (conf.motion.agility.curve_preset !== "custom") {
                    conf.motion.agility.curve = cloneCurve(CURVE_PRESETS[conf.motion.agility.curve_preset]);
                }
            }
        }
        if (motion.glide && typeof motion.glide === "object") {
            const glide = motion.glide;
            if (glide.enabled != null) conf.motion.glide.enabled = glide.enabled !== false;
            if (glide.support_k != null) conf.motion.glide.support_k = Number(glide.support_k);
            if (glide.speed_range != null) applyRangeSource(conf.motion.glide.speed_range, glide.speed_range);
            if (glide.vertical_damping_t != null) {
                conf.motion.glide.vertical_damping_t = Number(glide.vertical_damping_t);
            }
            if (glide.terrain_approach && typeof glide.terrain_approach === "object") {
                const approach = glide.terrain_approach;
                if (approach.enable != null) {
                    conf.motion.glide.terrain_approach.enable = approach.enable === true;
                }
                if (approach.clearance_h != null) {
                    conf.motion.glide.terrain_approach.clearance_h = Number(approach.clearance_h);
                }
                if (approach.curve_strength != null) {
                    conf.motion.glide.terrain_approach.curve_strength = Number(approach.curve_strength);
                }
            }
        } else if (motion.air_support && typeof motion.air_support === "object") {
            // Legacy migration: speed lift always used idle_speed..cruise.max_speed;
            // old speed_min/speed_full belonged only to the removed altitude memory.
            const support = motion.air_support;
            if (support.support_k != null) conf.motion.glide.support_k = Number(support.support_k);
            if (support.hold_t != null) conf.motion.glide.vertical_damping_t = Number(support.hold_t);
            conf.motion.glide.speed_range.min = Number(source?.animation?.idle_speed ?? conf.animation.idle_speed);
            conf.motion.glide.speed_range.max = Number(
                motion?.cruise?.max_speed
                ?? source?.field?.arcade?.move?.cruise_speed
                ?? conf.motion.cruise.max_speed,
            );
        }
        // Блок motion.camera удалён: legacy jump-signal мигрирует в камеру
        // напрямую из raw-сейва (Hero.ts → adoptLegacyJumpSignalConfig).
        if (motion.control && typeof motion.control === "object") {
            const control = motion.control;
            if (control.mode != null || control.camera_vertical_enable != null) {
                conf.motion.control.mode = normalizeHeroFlightControlMode(
                    control.mode,
                    control.camera_vertical_enable === true,
                );
            }
            if (control.camera_3d_model != null) {
                conf.motion.control.camera_3d_model = normalizeHeroCamera3DModel(control.camera_3d_model);
            }
            if (control.directional && typeof control.directional === "object") {
                const directional = control.directional;
                if (directional.neutral_pitch != null) {
                    conf.motion.control.directional.neutral_pitch = Number(directional.neutral_pitch);
                }
                if (directional.pitch_deadzone != null) {
                    conf.motion.control.directional.pitch_deadzone = Number(directional.pitch_deadzone);
                }
                if (directional.flight_pitch_range != null) {
                    applyRangeSource(
                        conf.motion.control.directional.flight_pitch_range,
                        directional.flight_pitch_range,
                    );
                }
                if (directional.response_t != null) {
                    conf.motion.control.directional.response_t = Number(directional.response_t);
                }
                if (directional.pitch_curve != null) {
                    conf.motion.control.directional.pitch_curve = curveFromUnknown(
                        directional.pitch_curve,
                        conf.motion.control.directional.pitch_curve,
                    );
                    if (directional.pitch_curve_preset == null) {
                        conf.motion.control.directional.pitch_curve_preset = "custom";
                    }
                }
                if (directional.pitch_curve_preset != null) {
                    conf.motion.control.directional.pitch_curve_preset = normalizePreset(
                        directional.pitch_curve_preset,
                    );
                    if (conf.motion.control.directional.pitch_curve_preset !== "custom") {
                        conf.motion.control.directional.pitch_curve = cloneCurve(
                            CURVE_PRESETS[conf.motion.control.directional.pitch_curve_preset],
                        );
                    }
                }
            }
            if (control.vertical_deadzone != null) conf.motion.control.vertical_deadzone = Number(control.vertical_deadzone);
            if (control.vertical_power != null) conf.motion.control.vertical_power = Number(control.vertical_power);
            if (control.view_forward_k != null) conf.motion.control.view_forward_k = Number(control.view_forward_k);
            if (control.fall_guard_enable != null) conf.motion.control.fall_guard_enable = control.fall_guard_enable === true;
            if (control.fall_guard_k != null) conf.motion.control.fall_guard_k = Number(control.fall_guard_k);
            if (control.fall_recover_t != null) conf.motion.control.fall_recover_t = Number(control.fall_recover_t);
            if (control.vertical_t != null) conf.motion.control.vertical_t = Number(control.vertical_t);
        }
    }

    if (source?.field && typeof source.field === "object") {
        if (source.field.enabled != null) {
            conf.field.enabled = source.field.enabled !== false;
        }
        if (source.field.controller != null) {
            conf.field.controller = normalizeFieldControllerMode(source.field.controller);
        }
        if (source.field.world_physics_enabled != null) {
            conf.field.world_physics_enabled = source.field.world_physics_enabled !== false;
        }
        if (source.field.gravity != null) {
            conf.field.gravity = Number(source.field.gravity);
        }
        if (source.field.field_h != null) {
            conf.field.field_h = Number(source.field.field_h);
            conf.field.near_h = Number(source.field.field_h);
        }
        if (source.field.field_curve_mode != null) {
            conf.field.field_curve_mode = normalizeFieldCurveMode(source.field.field_curve_mode);
        }
        if (source.field.field_mode != null) {
            conf.field.field_curve_mode = normalizeFieldCurveMode(source.field.field_mode);
        }
        if (source.field.field_curve != null) {
            applyFieldCurveSource(conf, source.field.field_curve);
        }
        if (source.field.field_curve_preset != null) {
            conf.field.field_curve_preset = normalizePreset(source.field.field_curve_preset);
            if (conf.field.field_curve_preset !== "custom") {
                conf.field.field_curve = cloneCurve(CURVE_PRESETS[conf.field.field_curve_preset]);
            }
        }
        if (source.field.near_h != null) {
            conf.field.near_h = Number(source.field.near_h);
            if (source.field.field_h == null) {
                conf.field.field_h = Number(source.field.near_h);
            }
        }
        if (source.field.boundary_h != null) {
            conf.field.near_h = Number(source.field.boundary_h);
            if (source.field.field_h == null) {
                conf.field.field_h = Number(source.field.boundary_h);
            }
        }
        if (source.field.hold_k != null) {
            conf.field.hold_k = Number(source.field.hold_k);
        }
        if (source.field.hold_target_phi != null) {
            conf.field.hold_target_phi = Number(source.field.hold_target_phi);
        }
        if (source.field.block_k != null) {
            conf.field.block_k = Number(source.field.block_k);
        }
        if (source.field.soft_depth != null) {
            conf.field.soft_depth = Number(source.field.soft_depth);
        }
        if (source.field.stick_k != null) {
            conf.field.stick_k = Number(source.field.stick_k);
        }
        if (source.field.drag_k != null) {
            conf.field.drag_k = Number(source.field.drag_k);
        }
        if (source.field.friction_k != null) {
            conf.field.friction_k = Number(source.field.friction_k);
        }
        if (source.field.arcade && typeof source.field.arcade === "object") {
            applyArcadeFlowConfig(conf, source.field.arcade);
        }
    }

    if (source?.move && typeof source.move === "object") {
        if (source.move.world_motion != null) {
            conf.move.world_motion = source.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        }
        if (source.move.world_mode != null) {
            conf.move.world_motion = source.move.world_mode === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        }
        if (source.move.move_speed != null) {
            conf.move.move_speed = Number(source.move.move_speed);
        }
        if (source.move.acc_time != null) {
            conf.move.acc_time = Number(source.move.acc_time);
        }
        if (source.move.acc_t != null) {
            conf.move.acc_time = Number(source.move.acc_t);
        }
        if (source.move.dec_time != null) {
            conf.move.dec_time = Number(source.move.dec_time);
        }
        if (source.move.dec_t != null) {
            conf.move.dec_time = Number(source.move.dec_t);
        }
    }

    if (source?.animation && typeof source.animation === "object") {
        if (source.animation.idle_speed != null) {
            conf.animation.idle_speed = Number(source.animation.idle_speed);
        }
        // Legacy save migration: landing height now belongs to one canonical
        // Landing interval instead of Animation.
        if (source.animation.land_height != null) {
            conf.landing.height_range.min = Number(source.animation.land_height);
        }
        if (source.animation.auto_landing && typeof source.animation.auto_landing === "object") {
            const autoLanding = source.animation.auto_landing;
            if (autoLanding.enabled != null) {
                conf.animation.auto_landing.enabled = autoLanding.enabled !== false;
            }
            if (autoLanding.predict_t != null) {
                applyRangeSource(conf.animation.auto_landing.predict_t, autoLanding.predict_t);
            }
        }
        if (source.animation.yz_pose && typeof source.animation.yz_pose === "object") {
            const yzPose = source.animation.yz_pose;
            if (yzPose.min_speed != null) conf.animation.yz_pose.min_speed = Number(yzPose.min_speed);
            if (yzPose.full_speed != null) conf.animation.yz_pose.full_speed = Number(yzPose.full_speed);
            if (yzPose.min_height != null) conf.animation.yz_pose.min_height = Number(yzPose.min_height);
            if (yzPose.full_height != null) conf.animation.yz_pose.full_height = Number(yzPose.full_height);
            if (yzPose.takeoff_delay != null) conf.animation.yz_pose.takeoff_delay = Number(yzPose.takeoff_delay);
            if (yzPose.in_t != null) conf.animation.yz_pose.in_t = Number(yzPose.in_t);
            if (yzPose.out_t != null) conf.animation.yz_pose.out_t = Number(yzPose.out_t);
            if (yzPose.curve != null) {
                conf.animation.yz_pose.curve = curveFromUnknown(yzPose.curve, conf.animation.yz_pose.curve);
            }
            if (yzPose.curve_preset != null) {
                conf.animation.yz_pose.curve_preset = normalizePreset(yzPose.curve_preset);
                if (conf.animation.yz_pose.curve_preset !== "custom") {
                    conf.animation.yz_pose.curve = cloneCurve(CURVE_PRESETS[conf.animation.yz_pose.curve_preset]);
                }
            }
        }
        if (source.animation.y_angle_range != null) {
            applyRangeSource(conf.animation.y_angle_range, source.animation.y_angle_range);
        }
        if (source.animation.y_speed_range != null) {
            applyRangeSource(conf.animation.y_speed_range, source.animation.y_speed_range);
        }
        if (source.animation.y_curve != null) {
            conf.animation.y_curve = curveFromUnknown(source.animation.y_curve, conf.animation.y_curve);
        }
        if (source.animation.y_curve_preset != null) {
            conf.animation.y_curve_preset = normalizePreset(source.animation.y_curve_preset);
            if (conf.animation.y_curve_preset !== "custom") {
                conf.animation.y_curve = cloneCurve(CURVE_PRESETS[conf.animation.y_curve_preset]);
            }
        }
        if (source.animation.z_turn_angle_range != null) {
            applyRangeSource(conf.animation.z_turn_angle_range, source.animation.z_turn_angle_range);
        }
        if (source.animation.z_turn_roll != null) {
            conf.animation.z_turn_roll = Number(source.animation.z_turn_roll);
        }
        if (source.animation.z_turn_t != null) {
            conf.animation.z_turn_t = Number(source.animation.z_turn_t);
        }
        if (source.animation.z_turn_curve != null) {
            conf.animation.z_turn_curve = curveFromUnknown(source.animation.z_turn_curve, conf.animation.z_turn_curve);
        }
        if (source.animation.z_turn_curve_preset != null) {
            conf.animation.z_turn_curve_preset = normalizePreset(source.animation.z_turn_curve_preset);
            if (conf.animation.z_turn_curve_preset !== "custom") {
                conf.animation.z_turn_curve = cloneCurve(CURVE_PRESETS[conf.animation.z_turn_curve_preset]);
            }
        }
        if (source.animation.horizontal_pose && typeof source.animation.horizontal_pose === "object") {
            const horizontalPose = source.animation.horizontal_pose;
            if (horizontalPose.enabled != null) {
                conf.animation.horizontal_pose.enabled = horizontalPose.enabled !== false;
            }
            if (horizontalPose.heading_mode != null) {
                conf.animation.horizontal_pose.heading_mode = normalizeHeroPoseHeadingMode(
                    horizontalPose.heading_mode,
                );
            }
            if (horizontalPose.z_roll_hold != null) {
                conf.animation.horizontal_pose.z_roll_hold = horizontalPose.z_roll_hold !== false;
            }
            if (horizontalPose.z_roll_hold_min != null) {
                conf.animation.horizontal_pose.z_roll_hold_min = Number(horizontalPose.z_roll_hold_min);
            }
            if (horizontalPose.z_roll_release_t != null) {
                conf.animation.horizontal_pose.z_roll_release_t = Number(horizontalPose.z_roll_release_t);
            }
        }
        if (source.animation.reverse_brake && typeof source.animation.reverse_brake === "object") {
            const reverseBrake = source.animation.reverse_brake;
            if (reverseBrake.enable != null) {
                conf.animation.reverse_brake.enable = reverseBrake.enable === true;
            }
            if (reverseBrake.angle != null) {
                conf.animation.reverse_brake.angle = Number(reverseBrake.angle);
            }
            if (reverseBrake.release_speed != null) {
                conf.animation.reverse_brake.release_speed = Number(reverseBrake.release_speed);
            }
            if (reverseBrake.hold_k != null) {
                conf.animation.reverse_brake.hold_k = Number(reverseBrake.hold_k);
            }
        }
        if (source.animation.vertical_pose && typeof source.animation.vertical_pose === "object") {
            const verticalPose = source.animation.vertical_pose;
            if (verticalPose.enabled != null) {
                conf.animation.vertical_pose.enabled = verticalPose.enabled !== false;
            }
            if (verticalPose.x_up != null) {
                conf.animation.vertical_pose.x_up = Number(verticalPose.x_up);
            }
            if (verticalPose.x_down != null) {
                conf.animation.vertical_pose.x_down = Number(verticalPose.x_down);
            }
            if (verticalPose.x_speed_range != null) {
                applyRangeSource(conf.animation.vertical_pose.x_speed_range, verticalPose.x_speed_range);
            }
            if (verticalPose.x_in != null) {
                conf.animation.vertical_pose.x_in = Number(verticalPose.x_in);
            }
            if (verticalPose.x_out != null) {
                conf.animation.vertical_pose.x_out = Number(verticalPose.x_out);
            }
            // Legacy save migration. Landing Assist remains the preferred old
            // owner when both max-height keys are present.
            if (verticalPose.x_ground_h != null) {
                conf.landing.height_range.max = Number(verticalPose.x_ground_h);
            }
            if (verticalPose.x_curve != null) {
                conf.animation.vertical_pose.x_curve = curveFromUnknown(
                    verticalPose.x_curve,
                    conf.animation.vertical_pose.x_curve,
                );
            }
            if (verticalPose.x_curve_preset != null) {
                conf.animation.vertical_pose.x_curve_preset = normalizePreset(verticalPose.x_curve_preset);
                if (conf.animation.vertical_pose.x_curve_preset !== "custom") {
                    conf.animation.vertical_pose.x_curve = cloneCurve(CURVE_PRESETS[conf.animation.vertical_pose.x_curve_preset]);
                }
            }
        }
    }

    if (source?.jump && typeof source.jump === "object") {
        if (source.jump.enabled != null) {
            conf.jump.enabled = source.jump.enabled !== false;
        }
        if (source.jump.jump_1_h != null) {
            conf.jump.jump_1_h = Number(source.jump.jump_1_h);
        }
        if (source.jump.jump_2_h != null) {
            conf.jump.jump_2_h = Number(source.jump.jump_2_h);
        }
        if (source.jump.jump_up_t != null) {
            conf.jump.jump_up_t = Number(source.jump.jump_up_t);
        }
        if (source.jump.jump_t != null) {
            conf.jump.jump_up_t = Number(source.jump.jump_t);
        }
        const legacyJumpCooldown = source.jump.jump_2_cd ?? source.jump.jump_cd;
        if (source.jump.jump_2_window_t != null) {
            conf.jump.jump_2_window_t = Number(source.jump.jump_2_window_t);
        } else if (legacyJumpCooldown != null) {
            conf.jump.jump_2_window_t = Number(legacyJumpCooldown);
        }
        if (source.jump.air_repeat_t != null) {
            conf.jump.air_repeat_t = Number(source.jump.air_repeat_t);
        } else if (legacyJumpCooldown != null) {
            conf.jump.air_repeat_t = Number(legacyJumpCooldown);
        }
        if (source.jump.requires_shift != null) {
            conf.jump.requires_shift = source.jump.requires_shift === true;
        }
        if (source.jump.ground_jump_visual_t != null) {
            conf.jump.ground_jump_visual_t = Number(source.jump.ground_jump_visual_t);
        }
        if (source.jump.air_lift_enable != null) {
            conf.jump.air_lift_enable = source.jump.air_lift_enable === true;
        }
        if (source.jump.air_lift_speed != null) {
            conf.jump.air_lift_speed = Number(source.jump.air_lift_speed);
        }
        if (source.jump.air_lift_t != null) {
            conf.jump.air_lift_t = Number(source.jump.air_lift_t);
        }
        if (source.jump.air_lift_release_t != null) {
            conf.jump.air_lift_release_t = Number(source.jump.air_lift_release_t);
        }
        if (source.jump.jump_curve != null) {
            conf.jump.jump_curve = curveFromUnknown(source.jump.jump_curve, conf.jump.jump_curve);
            if (source.jump.jump_1_curve == null) {
                conf.jump.jump_1_curve = curveFromUnknown(source.jump.jump_curve, conf.jump.jump_1_curve);
            }
            if (source.jump.jump_2_curve == null) {
                conf.jump.jump_2_curve = curveFromUnknown(source.jump.jump_curve, conf.jump.jump_2_curve);
            }
        }
        if (source.jump.jump_curve_preset != null) {
            conf.jump.jump_curve_preset = normalizePreset(source.jump.jump_curve_preset);
            if (conf.jump.jump_curve_preset !== "custom") {
                conf.jump.jump_curve = cloneCurve(CURVE_PRESETS[conf.jump.jump_curve_preset]);
                if (source.jump.jump_1_curve_preset == null) {
                    conf.jump.jump_1_curve = cloneCurve(CURVE_PRESETS[conf.jump.jump_curve_preset]);
                    conf.jump.jump_1_curve_preset = conf.jump.jump_curve_preset;
                }
                if (source.jump.jump_2_curve_preset == null) {
                    conf.jump.jump_2_curve = cloneCurve(CURVE_PRESETS[conf.jump.jump_curve_preset]);
                    conf.jump.jump_2_curve_preset = conf.jump.jump_curve_preset;
                }
            }
        }
        if (source.jump.jump_1_curve != null) {
            conf.jump.jump_1_curve = curveFromUnknown(source.jump.jump_1_curve, conf.jump.jump_1_curve);
        }
        if (source.jump.jump_1_curve_preset != null) {
            conf.jump.jump_1_curve_preset = normalizePreset(source.jump.jump_1_curve_preset);
            if (conf.jump.jump_1_curve_preset !== "custom") {
                conf.jump.jump_1_curve = cloneCurve(CURVE_PRESETS[conf.jump.jump_1_curve_preset]);
            }
        }
        if (source.jump.jump_2_curve != null) {
            conf.jump.jump_2_curve = curveFromUnknown(source.jump.jump_2_curve, conf.jump.jump_2_curve);
        }
        if (source.jump.jump_2_curve_preset != null) {
            conf.jump.jump_2_curve_preset = normalizePreset(source.jump.jump_2_curve_preset);
            if (conf.jump.jump_2_curve_preset !== "custom") {
                conf.jump.jump_2_curve = cloneCurve(CURVE_PRESETS[conf.jump.jump_2_curve_preset]);
            }
        }
        if (source.jump.air_lift_curve != null) {
            conf.jump.air_lift_curve = curveFromUnknown(source.jump.air_lift_curve, conf.jump.air_lift_curve);
        }
        if (source.jump.air_lift_curve_preset != null) {
            conf.jump.air_lift_curve_preset = normalizePreset(source.jump.air_lift_curve_preset);
            if (conf.jump.air_lift_curve_preset !== "custom") {
                conf.jump.air_lift_curve = cloneCurve(CURVE_PRESETS[conf.jump.air_lift_curve_preset]);
            }
        }
        if (source.jump.air_lift_release_curve != null) {
            conf.jump.air_lift_release_curve = curveFromUnknown(
                source.jump.air_lift_release_curve,
                conf.jump.air_lift_release_curve,
            );
        }
        if (source.jump.air_lift_release_curve_preset != null) {
            conf.jump.air_lift_release_curve_preset = normalizePreset(source.jump.air_lift_release_curve_preset);
            if (conf.jump.air_lift_release_curve_preset !== "custom") {
                conf.jump.air_lift_release_curve = cloneCurve(CURVE_PRESETS[conf.jump.air_lift_release_curve_preset]);
            }
        }
    }

    if (source?.landing && typeof source.landing === "object") {
        if (source.landing.assist_enabled != null) {
            conf.landing.assist_enabled = source.landing.assist_enabled !== false;
        }
        if (source.landing.assist_h != null) {
            conf.landing.height_range.max = Number(source.landing.assist_h);
        }
        if (source.landing.height_range != null) {
            applyRangeSource(conf.landing.height_range, source.landing.height_range);
        }
        if (source.landing.down_acc != null) conf.landing.down_acc = Number(source.landing.down_acc);
        if (source.landing.anti_bounce_t != null) conf.landing.anti_bounce_t = Number(source.landing.anti_bounce_t);
    }

    if (source?.boost && typeof source.boost === "object") {
        if (source.boost.enabled != null) conf.boost.enabled = source.boost.enabled !== false;
        if (source.boost.double_tap_t != null) conf.boost.double_tap_t = Number(source.boost.double_tap_t);
        if (source.boost.active_t != null) conf.boost.active_t = Number(source.boost.active_t);
        if (source.boost.speed_mul != null) conf.boost.speed_mul = Number(source.boost.speed_mul);
        if (source.boost.requires_cruise_ready != null) {
            conf.boost.requires_cruise_ready = source.boost.requires_cruise_ready === true;
        }
        if (source.boost.ready_speed != null) {
            applyRangeSource(conf.boost.ready_speed, source.boost.ready_speed);
        }
        if (source.boost.ready_k != null) conf.boost.ready_k = Number(source.boost.ready_k);
        if (source.boost.boost_curve != null) {
            conf.boost.boost_curve = curveFromUnknown(source.boost.boost_curve, conf.boost.boost_curve);
        }
        if (source.boost.boost_curve_preset != null) {
            conf.boost.boost_curve_preset = normalizePreset(source.boost.boost_curve_preset);
            if (conf.boost.boost_curve_preset !== "custom") {
                conf.boost.boost_curve = cloneCurve(CURVE_PRESETS[conf.boost.boost_curve_preset]);
            }
        }
    }

    if (source?.fall && typeof source.fall === "object") {
        if (source.fall.gravity != null) {
            conf.field.gravity = Number(source.fall.gravity);
        }
        if (source?.motion?.glide == null && source?.motion?.air_support == null) {
            const legacyGlideK = source.fall.hover_k ?? source.fall.air_drag;
            if (legacyGlideK != null) {
                conf.motion.glide.support_k = Number(legacyGlideK);
                conf.motion.glide.speed_range.min = Number(
                    source?.animation?.idle_speed ?? conf.animation.idle_speed,
                );
                conf.motion.glide.speed_range.max = Number(
                    source?.motion?.cruise?.max_speed
                    ?? source?.field?.arcade?.move?.cruise_speed
                    ?? conf.motion.cruise.max_speed,
                );
            }
        }
        if (source.fall.dive_enabled != null) {
            conf.fall.dive_enabled = source.fall.dive_enabled !== false;
        }
        if (source.fall.dive_acc != null) {
            conf.fall.dive_acc = Number(source.fall.dive_acc);
        }
        if (source.fall.dive_t != null) {
            conf.fall.dive_t = Number(source.fall.dive_t);
        }
        if (source.fall.dive_curve != null) {
            conf.fall.dive_curve = curveFromUnknown(source.fall.dive_curve, conf.fall.dive_curve);
        }
        if (source.fall.fall_curve != null) {
            conf.fall.dive_curve = curveFromUnknown(source.fall.fall_curve, conf.fall.dive_curve);
        }
        if (source.fall.dive_curve_preset != null) {
            conf.fall.dive_curve_preset = String(source.fall.dive_curve_preset) as CurvePresetName;
        }
        if (source.fall.fall_curve_preset != null) {
            conf.fall.dive_curve_preset = String(source.fall.fall_curve_preset) as CurvePresetName;
        }
    }

    if (source?.body && typeof source.body === "object") {
        if (source.body.mass != null) {
            conf.body.mass = Number(source.body.mass);
        }
        if (source.body.contact_t != null) {
            conf.body.contact_t = Number(source.body.contact_t);
        }
        if (source.body.inertia_t != null) {
            conf.body.inertia_t = Number(source.body.inertia_t);
        }
    }

    if (source?.physics && typeof source.physics === "object") {
        if (source.physics.mass != null) {
            conf.body.mass = Number(source.physics.mass);
        }
        if (source.physics.impact_t != null) {
            conf.body.contact_t = Number(source.physics.impact_t);
        }
        if (source.physics.contact_t != null) {
            conf.body.contact_t = Number(source.physics.contact_t);
        }
        if (source.physics.inertia_t != null) {
            conf.body.inertia_t = Number(source.physics.inertia_t);
        }
        if (source.physics.friction != null) {
            conf.field.friction_k = Number(source.physics.friction);
        }
    }

    if (source?.interaction && typeof source.interaction === "object") {
        conf.interaction.dpos.copy(objV3Get(source.interaction.dpos ?? conf.interaction.dpos));
    }
}

export function normalizeHeroMotionConfigInPlace(conf: HeroMotionConfig) {
    conf.spawn.position.copy(objV3Get(conf.spawn.position));
    conf.debug = conf.debug ?? {
        motion: false,
        motion_capability: true,
        motion_start: true,
        motion_cruise: true,
        motion_jump: true,
        motion_jump_channels: {
            jump: true,
            jump_camera: true,
        },
        motion_dive: true,
        motion_glide: true,
        motion_boost: true,
        motion_landing: true,
        motion_pose: true,
        motion_gauges: true,
        motion_terrain_approach: false,
        motion_terrain_approach_channels: {
            free_path: true,
            planned_path: true,
            surface: true,
            clearance: true,
            radius: true,
            timing: true,
        },
        interaction: false,
    };
    conf.debug.motion = conf.debug.motion === true;
    conf.debug.motion_capability = conf.debug.motion_capability !== false;
    conf.debug.motion_start = conf.debug.motion_start !== false;
    conf.debug.motion_cruise = conf.debug.motion_cruise !== false;
    conf.debug.motion_jump = conf.debug.motion_jump !== false;
    conf.debug.motion_jump_channels = conf.debug.motion_jump_channels ?? {
        jump: true,
        jump_camera: true,
    };
    conf.debug.motion_jump_channels.jump = conf.debug.motion_jump_channels.jump !== false;
    conf.debug.motion_jump_channels.jump_camera = conf.debug.motion_jump_channels.jump_camera !== false;
    conf.debug.motion_dive = conf.debug.motion_dive !== false;
    conf.debug.motion_glide = conf.debug.motion_glide !== false;
    conf.debug.motion_boost = conf.debug.motion_boost !== false;
    conf.debug.motion_landing = conf.debug.motion_landing !== false;
    conf.debug.motion_pose = conf.debug.motion_pose !== false;
    conf.debug.motion_gauges = conf.debug.motion_gauges !== false;
    conf.debug.motion_terrain_approach = conf.debug.motion_terrain_approach === true;
    conf.debug.motion_terrain_approach_channels = conf.debug.motion_terrain_approach_channels ?? {
        free_path: true,
        planned_path: true,
        surface: true,
        clearance: true,
        radius: true,
        timing: true,
    };
    conf.debug.motion_terrain_approach_channels.free_path = conf.debug.motion_terrain_approach_channels.free_path !== false;
    conf.debug.motion_terrain_approach_channels.planned_path = conf.debug.motion_terrain_approach_channels.planned_path !== false;
    conf.debug.motion_terrain_approach_channels.surface = conf.debug.motion_terrain_approach_channels.surface !== false;
    conf.debug.motion_terrain_approach_channels.clearance = conf.debug.motion_terrain_approach_channels.clearance !== false;
    conf.debug.motion_terrain_approach_channels.radius = conf.debug.motion_terrain_approach_channels.radius !== false;
    conf.debug.motion_terrain_approach_channels.timing = conf.debug.motion_terrain_approach_channels.timing !== false;
    conf.debug.interaction = conf.debug.interaction === true;
    conf.air_capability = normalizeHeroAirCapability(conf.air_capability);
    conf.surface.align_h = Math.max(0.001, readNumber(conf.surface?.align_h, 0.7));
    conf.motion = conf.motion ?? createHeroMotionDefaultConfig().motion;
    conf.motion.start = conf.motion.start ?? createHeroMotionDefaultConfig().motion.start;
    conf.motion.start.enabled = conf.motion.start.enabled !== false;
    conf.motion.start.duration = Math.max(0.01, readNumber(conf.motion.start.duration, 0.22));
    conf.motion.start.sync_jump_t = conf.motion.start.sync_jump_t !== false;
    normalizeCurveConfig(conf.motion.start as unknown as Record<string, any>, "speed_curve", "speed_curve_preset", CURVE_PRESETS.ease_in_out);
    conf.motion.cruise = conf.motion.cruise ?? createHeroMotionDefaultConfig().motion.cruise;
    conf.motion.cruise.base_speed = Math.max(0, readNumber(conf.motion.cruise.base_speed, readNumber(conf.animation?.idle_speed, 0.18)));
    conf.motion.cruise.max_speed = Math.max(conf.motion.cruise.base_speed, readNumber(conf.motion.cruise.max_speed, 0.34));
    conf.motion.cruise.acc_time = Math.max(0.001, readNumber(conf.motion.cruise.acc_time, 0.28));
    conf.motion.cruise.dec_time = Math.max(0.001, readNumber(conf.motion.cruise.dec_time, 0.42));
    normalizeCurveConfig(conf.motion.cruise as unknown as Record<string, any>, "acc_curve", "acc_curve_preset", CURVE_PRESETS.ease_in_out);
    normalizeCurveConfig(conf.motion.cruise as unknown as Record<string, any>, "dec_curve", "dec_curve_preset", CURVE_PRESETS.ease_in_out);
    conf.motion.agility = conf.motion.agility ?? createHeroMotionDefaultConfig().motion.agility;
    conf.motion.agility.enabled = conf.motion.agility.enabled !== false;
    // Миграция непромасштабированного окна: сейв, засеянный кодовым дефолтом {0.18, 0.34}
    // при заметно больших cruise-скоростях, получает окно base..max cruise —
    // иначе agility почти всегда в максимуме и глушит отклик.
    const agilityRange = conf.motion.agility.speed_range;
    const agilityRangeStaleDefault = agilityRange
        && Math.abs(Number(agilityRange.min) - 0.18) < 0.0001
        && Math.abs(Number(agilityRange.max) - 0.34) < 0.0001
        && conf.motion.cruise.max_speed > 0.68;
    conf.motion.agility.speed_range = normalizeRange(
        agilityRangeStaleDefault ? null : agilityRange,
        conf.motion.cruise.base_speed,
        conf.motion.cruise.max_speed,
        0,
        Math.max(10, conf.motion.cruise.max_speed * 4),
    );
    conf.motion.agility.response_mul = normalizeRange(conf.motion.agility.response_mul, 0.7, 2.2, 0.05, 10);
    normalizeCurveConfig(conf.motion.agility as unknown as Record<string, any>, "curve", "curve_preset", CURVE_PRESETS.ease_in_out);
    conf.motion.glide = conf.motion.glide ?? createHeroMotionDefaultConfig().motion.glide;
    conf.motion.glide.enabled = conf.motion.glide.enabled !== false;
    conf.motion.glide.support_k = clamp01(readNumber(conf.motion.glide.support_k, 0.55));
    conf.motion.glide.speed_range = conf.motion.glide.speed_range ?? {
        min: conf.animation?.idle_speed ?? 0.18,
        max: conf.motion.cruise.max_speed,
    };
    const normalizedGlideSpeedRange = normalizeRange(
        conf.motion.glide.speed_range,
        conf.animation?.idle_speed ?? 0.18,
        conf.motion.cruise.max_speed,
        0,
        Math.max(10, conf.motion.cruise.max_speed * 4),
    );
    conf.motion.glide.speed_range.min = normalizedGlideSpeedRange.min;
    conf.motion.glide.speed_range.max = normalizedGlideSpeedRange.max;
    conf.motion.glide.vertical_damping_t = Math.max(
        0.01,
        readNumber(conf.motion.glide.vertical_damping_t, 0.22),
    );
    const terrainApproachDefaults = createHeroMotionDefaultConfig().motion.glide.terrain_approach;
    conf.motion.glide.terrain_approach = conf.motion.glide.terrain_approach ?? terrainApproachDefaults;
    conf.motion.glide.terrain_approach.enable = conf.motion.glide.terrain_approach.enable !== false;
    conf.motion.glide.terrain_approach.clearance_h = Math.max(
        0,
        readNumber(conf.motion.glide.terrain_approach.clearance_h, terrainApproachDefaults.clearance_h),
    );
    conf.motion.glide.terrain_approach.curve_strength = Math.max(
        0.001,
        readNumber(conf.motion.glide.terrain_approach.curve_strength, terrainApproachDefaults.curve_strength),
    );
    const controlDefaults = createHeroMotionDefaultConfig().motion.control;
    conf.motion.control = conf.motion.control ?? controlDefaults;
    conf.motion.control.mode = normalizeHeroFlightControlMode(conf.motion.control.mode);
    conf.motion.control.camera_3d_model = normalizeHeroCamera3DModel(conf.motion.control.camera_3d_model);
    conf.motion.control.directional = conf.motion.control.directional ?? controlDefaults.directional;
    const directional = conf.motion.control.directional;
    const pitchLimit = Math.PI * 0.5 - 0.001;
    directional.neutral_pitch = Math.max(
        -pitchLimit,
        Math.min(pitchLimit, readNumber(directional.neutral_pitch, controlDefaults.directional.neutral_pitch)),
    );
    directional.pitch_deadzone = Math.max(
        0,
        Math.min(pitchLimit, readNumber(directional.pitch_deadzone, controlDefaults.directional.pitch_deadzone)),
    );
    directional.flight_pitch_range = directional.flight_pitch_range
        ?? { ...controlDefaults.directional.flight_pitch_range };
    const flightPitchRange = normalizeRange(
        directional.flight_pitch_range,
        controlDefaults.directional.flight_pitch_range.min,
        controlDefaults.directional.flight_pitch_range.max,
        -pitchLimit,
        pitchLimit,
    );
    directional.flight_pitch_range.min = Math.min(0, flightPitchRange.min);
    directional.flight_pitch_range.max = Math.max(0, flightPitchRange.max);
    directional.response_t = Math.max(
        0.001,
        readNumber(directional.response_t, controlDefaults.directional.response_t),
    );
    normalizeCurveConfig(
        directional as unknown as Record<string, any>,
        "pitch_curve",
        "pitch_curve_preset",
        CURVE_PRESETS.ease_in_out,
    );
    conf.motion.control.vertical_deadzone = clamp01(readNumber(conf.motion.control.vertical_deadzone, 0.18));
    conf.motion.control.vertical_power = Math.max(0, readNumber(conf.motion.control.vertical_power, 0.75));
    conf.motion.control.view_forward_k = Math.max(0, readNumber(conf.motion.control.view_forward_k, 1));
    conf.motion.control.fall_guard_enable = conf.motion.control.fall_guard_enable !== false;
    conf.motion.control.fall_guard_k = clamp01(readNumber(conf.motion.control.fall_guard_k, 0.65));
    conf.motion.control.fall_recover_t = Math.max(0.001, readNumber(conf.motion.control.fall_recover_t, 0.35));
    conf.motion.control.vertical_t = Math.max(0.001, readNumber(conf.motion.control.vertical_t, 0.18));
    conf.field.enabled = conf.field?.enabled !== false;
    conf.field.controller = normalizeFieldControllerMode(conf.field?.controller);
    conf.field.world_physics_enabled = conf.field?.world_physics_enabled !== false;
    conf.field.gravity = Math.max(0, readNumber(conf.field?.gravity, 3.8));
    conf.field.field_h = Math.max(0.001, readNumber(conf.field?.field_h ?? conf.field?.near_h, 0.4));
    conf.field.field_curve_mode = normalizeFieldCurveMode(conf.field?.field_curve_mode);
    if (typeof (conf.field as any)?.field_curve === "string") {
        applyFieldCurveSource(conf, (conf.field as any).field_curve);
    } else {
        conf.field.field_curve = curveFromUnknown(conf.field?.field_curve, CURVE_PRESETS.ease_in_out);
    }
    conf.field.field_curve_preset = normalizePreset(conf.field?.field_curve_preset);
    if (conf.field.field_curve_preset !== "custom") {
        conf.field.field_curve = cloneCurve(CURVE_PRESETS[conf.field.field_curve_preset]);
    }
    conf.field.near_h = conf.field.field_h;
    conf.field.hold_k = clamp01(readNumber(conf.field?.hold_k, 0.18));
    conf.field.hold_target_phi = readNumber(conf.field?.hold_target_phi, 0);
    conf.field.block_k = clamp01(readNumber(conf.field?.block_k, 1));
    conf.field.soft_depth = Math.max(0, readNumber(conf.field?.soft_depth, 0));
    conf.field.stick_k = clamp01(readNumber(conf.field?.stick_k, 0.18));
    conf.field.drag_k = Math.max(0, readNumber(conf.field?.drag_k, 0.08));
    conf.field.friction_k = clamp01(readNumber(conf.field?.friction_k, 0.18));
    normalizeArcadeFlowConfigInPlace(conf);
    conf.field.arcade.move.cruise_speed = conf.motion.cruise.max_speed;
    conf.field.arcade.move.acc_time = conf.motion.cruise.acc_time;
    conf.field.arcade.move.dec_time = conf.motion.cruise.dec_time;

    conf.move.world_motion = conf.move.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
    conf.move.move_speed = Math.max(0, readNumber(conf.move.move_speed, 0.3));
    conf.move.acc_time = Math.max(0.001, readNumber(conf.move.acc_time, 0.35));
    conf.move.dec_time = Math.max(0.001, readNumber(conf.move.dec_time, 0.55));
    conf.animation.idle_speed = Math.max(0, readNumber(conf.animation?.idle_speed, 0.18));
    conf.landing = conf.landing ?? createHeroMotionDefaultConfig().landing;
    const landingHeightRange = conf.landing.height_range ?? { min: 0.12, max: 0.42 };
    const normalizedLandingHeightRange = normalizeRange(landingHeightRange, 0.12, 0.42, 0, 5);
    landingHeightRange.min = normalizedLandingHeightRange.min;
    landingHeightRange.max = normalizedLandingHeightRange.max;
    conf.landing.height_range = landingHeightRange;
    conf.motion.cruise.base_speed = Math.max(conf.animation.idle_speed, conf.motion.cruise.base_speed);
    conf.motion.cruise.max_speed = Math.max(conf.motion.cruise.base_speed, conf.motion.cruise.max_speed);
    conf.animation.auto_landing = conf.animation.auto_landing ?? {
        enabled: true,
        predict_t: { min: 0, max: 2.4 },
    };
    conf.animation.auto_landing.enabled = conf.animation.auto_landing.enabled !== false;
    conf.animation.auto_landing.predict_t = normalizeRange(
        conf.animation.auto_landing.predict_t,
        0,
        2.4,
        0,
        10,
    );
    conf.animation.yz_pose = conf.animation.yz_pose ?? createHeroMotionDefaultConfig().animation.yz_pose;
    conf.animation.yz_pose.min_speed = Math.max(0, readNumber(conf.animation.yz_pose.min_speed, 0.05));
    conf.animation.yz_pose.full_speed = Math.max(conf.animation.yz_pose.min_speed + 0.001, readNumber(conf.animation.yz_pose.full_speed, 0.3));
    conf.animation.yz_pose.min_height = Math.max(0, readNumber(conf.animation.yz_pose.min_height, 0.12));
    conf.animation.yz_pose.full_height = Math.max(conf.animation.yz_pose.min_height + 0.001, readNumber(conf.animation.yz_pose.full_height, 0.55));
    conf.animation.yz_pose.takeoff_delay = Math.max(0, readNumber(conf.animation.yz_pose.takeoff_delay, 0.22));
    conf.animation.yz_pose.in_t = Math.max(0.001, readNumber(conf.animation.yz_pose.in_t, 0.28));
    conf.animation.yz_pose.out_t = Math.max(0.001, readNumber(conf.animation.yz_pose.out_t, 0.12));
    normalizeCurveConfig(conf.animation.yz_pose as unknown as Record<string, any>, "curve", "curve_preset", CURVE_PRESETS.ease_in_out);
    conf.animation.y_angle_range = normalizeRange(conf.animation?.y_angle_range, 0.08, 1.2, 0, Math.PI);
    conf.animation.y_speed_range = normalizeRange(conf.animation?.y_speed_range, 2.63, 5.54, 0.01, 30);
    normalizeCurveConfig(conf.animation as unknown as Record<string, any>, "y_curve", "y_curve_preset", CURVE_PRESETS.ease_in_out);
    conf.animation.z_turn_angle_range = normalizeRange(conf.animation?.z_turn_angle_range, 0.05, 1.2, 0, Math.PI);
    conf.animation.z_turn_roll = Math.max(-1.2, Math.min(1.2, readNumber(conf.animation?.z_turn_roll, 1.2)));
    conf.animation.z_turn_t = Math.max(0.001, readNumber(conf.animation?.z_turn_t, 0.084));
    normalizeCurveConfig(conf.animation as unknown as Record<string, any>, "z_turn_curve", "z_turn_curve_preset", CURVE_PRESETS.jump_arc);
    conf.animation.horizontal_pose = conf.animation.horizontal_pose ?? {
        enabled: true,
        heading_mode: "INTENT",
        z_roll_hold: true,
        z_roll_hold_min: 0.05,
        z_roll_release_t: 0.35,
    };
    conf.animation.horizontal_pose.enabled = conf.animation.horizontal_pose.enabled !== false;
    conf.animation.horizontal_pose.heading_mode = normalizeHeroPoseHeadingMode(
        conf.animation.horizontal_pose.heading_mode,
    );
    conf.animation.horizontal_pose.z_roll_hold = conf.animation.horizontal_pose.z_roll_hold !== false;
    conf.animation.horizontal_pose.z_roll_hold_min = Math.max(0, Math.min(1.2, readNumber(conf.animation.horizontal_pose.z_roll_hold_min, 0.05)));
    conf.animation.horizontal_pose.z_roll_release_t = Math.max(0.001, readNumber(conf.animation.horizontal_pose.z_roll_release_t, 0.35));
    conf.animation.reverse_brake = conf.animation.reverse_brake ?? createHeroMotionDefaultConfig().animation.reverse_brake;
    conf.animation.reverse_brake.enable = conf.animation.reverse_brake.enable === true;
    conf.animation.reverse_brake.angle = Math.max(0, Math.min(Math.PI, readNumber(conf.animation.reverse_brake.angle, 2.1)));
    conf.animation.reverse_brake.release_speed = Math.max(0, readNumber(conf.animation.reverse_brake.release_speed, 0.16));
    conf.animation.reverse_brake.hold_k = clamp01(readNumber(conf.animation.reverse_brake.hold_k, 0.85));
    conf.animation.vertical_pose = conf.animation.vertical_pose ?? {
        enabled: true,
        x_up: -0.95,
        x_down: 0.76,
        x_speed_range: { min: 0.08, max: 0.905 },
        x_in: 0.031,
        x_out: 0.3,
        x_curve: cloneCurve(CURVE_PRESETS.linear),
        x_curve_preset: "linear",
    };
    conf.animation.vertical_pose.enabled = conf.animation.vertical_pose.enabled !== false;
    conf.animation.vertical_pose.x_up = Math.max(-1.2, Math.min(1.2, readNumber(conf.animation.vertical_pose.x_up, -0.95)));
    conf.animation.vertical_pose.x_down = Math.max(-1.2, Math.min(1.2, readNumber(conf.animation.vertical_pose.x_down, 0.76)));
    conf.animation.vertical_pose.x_speed_range = normalizeRange(conf.animation.vertical_pose.x_speed_range, 0.08, 0.905, 0, 8);
    conf.animation.vertical_pose.x_in = Math.max(0.001, readNumber(conf.animation.vertical_pose.x_in, 0.031));
    conf.animation.vertical_pose.x_out = Math.max(0.001, readNumber(conf.animation.vertical_pose.x_out, 0.3));
    normalizeCurveConfig(conf.animation.vertical_pose as unknown as Record<string, any>, "x_curve", "x_curve_preset", CURVE_PRESETS.linear);

    conf.jump.enabled = conf.jump.enabled !== false;
    conf.jump.jump_1_h = Math.max(0, readNumber(conf.jump.jump_1_h, 0.9));
    conf.jump.jump_2_h = Math.max(0, readNumber(conf.jump.jump_2_h, 0.78));
    conf.jump.jump_up_t = Math.max(0.01, readNumber(conf.jump.jump_up_t, 0.22));
    if (conf.motion.start.sync_jump_t) {
        conf.motion.start.duration = conf.jump.jump_up_t;
    }
    conf.jump.jump_2_window_t = Math.max(0.01, readNumber(conf.jump.jump_2_window_t, 0.42));
    conf.jump.air_repeat_t = Math.max(0.01, readNumber(conf.jump.air_repeat_t, 0.42));
    conf.jump.requires_shift = conf.jump.requires_shift === true;
    conf.jump.ground_jump_visual_t = Math.max(0, readNumber(conf.jump.ground_jump_visual_t, 0.6));
    conf.jump.air_lift_enable = conf.jump.air_lift_enable === true;
    conf.jump.air_lift_speed = Math.max(0, readNumber(conf.jump.air_lift_speed, 0.95));
    conf.jump.air_lift_t = Math.max(0.01, readNumber(conf.jump.air_lift_t, 0.52));
    conf.jump.air_lift_release_t = Math.max(0.01, readNumber(conf.jump.air_lift_release_t, 0.34));
    normalizeCurveConfig(conf.jump as unknown as Record<string, any>, "jump_curve", "jump_curve_preset", CURVE_PRESETS.jump_arc);
    normalizeCurveConfig(conf.jump as unknown as Record<string, any>, "jump_1_curve", "jump_1_curve_preset", CURVE_PRESETS.dive_arc);
    normalizeCurveConfig(conf.jump as unknown as Record<string, any>, "jump_2_curve", "jump_2_curve_preset", CURVE_PRESETS.dive_arc);
    normalizeCurveConfig(conf.jump as unknown as Record<string, any>, "air_lift_curve", "air_lift_curve_preset", CURVE_PRESETS.linear);
    normalizeCurveConfig(
        conf.jump as unknown as Record<string, any>,
        "air_lift_release_curve",
        "air_lift_release_curve_preset",
        CURVE_PRESETS.linear,
    );

    conf.landing.assist_enabled = conf.landing.assist_enabled !== false;
    conf.landing.down_acc = Math.max(0, readNumber(conf.landing.down_acc, 0.55));
    conf.landing.anti_bounce_t = Math.max(0, readNumber(conf.landing.anti_bounce_t, 0.45));

    conf.boost = conf.boost ?? createHeroMotionDefaultConfig().boost;
    conf.boost.enabled = conf.boost.enabled !== false;
    conf.boost.double_tap_t = Math.max(0.01, readNumber(conf.boost.double_tap_t, 0.32));
    conf.boost.active_t = Math.max(0.01, readNumber(conf.boost.active_t, 1.6));
    conf.boost.speed_mul = Math.max(1, readNumber(conf.boost.speed_mul, 1.65));
    conf.boost.requires_cruise_ready = conf.boost.requires_cruise_ready === true;
    conf.boost.ready_speed = normalizeRange(
        conf.boost.ready_speed,
        conf.motion.cruise.base_speed,
        conf.motion.cruise.max_speed * 0.82,
        0,
        Math.max(10, conf.motion.cruise.max_speed * 4),
    );
    conf.boost.ready_k = clamp01(readNumber(conf.boost.ready_k, 0.85));
    normalizeCurveConfig(conf.boost as unknown as Record<string, any>, "boost_curve", "boost_curve_preset", CURVE_PRESETS.jump_arc);

    conf.fall.dive_enabled = conf.fall.dive_enabled !== false;
    conf.fall.dive_acc = Math.max(0, readNumber(conf.fall.dive_acc, 0.92));
    conf.fall.dive_t = Math.max(0.01, readNumber(conf.fall.dive_t, 0.22));
    conf.fall.dive_curve = curveFromUnknown(conf.fall.dive_curve, CURVE_PRESETS.dive_arc);
    conf.fall.dive_curve_preset = normalizePreset(conf.fall.dive_curve_preset);

    conf.body.mass = Math.max(0.01, readNumber(conf.body?.mass, 1));
    conf.body.contact_t = Math.max(0.001, readNumber(conf.body?.contact_t, 0.08));
    conf.body.inertia_t = Math.max(0.001, readNumber(conf.body?.inertia_t, 0.65));

    conf.interaction.dpos.copy(objV3Get(conf.interaction.dpos));
}

export function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function applyRangeSource(target: HeroMotionRange, source: unknown) {
    if (!source || typeof source !== "object") return;
    const src = source as Partial<HeroMotionRange>;
    if (src.min != null) target.min = Number(src.min);
    if (src.max != null) target.max = Number(src.max);
}

export function normalizeRange(
    value: unknown,
    fallbackMin: number,
    fallbackMax: number,
    minLimit = -Infinity,
    maxLimit = Infinity,
): HeroMotionRange {
    const src = value && typeof value === "object" ? value as Partial<HeroMotionRange> : {};
    const rawMin = readNumber(src.min, fallbackMin);
    const rawMax = readNumber(src.max, fallbackMax);
    const a = Math.max(minLimit, Math.min(maxLimit, rawMin));
    const b = Math.max(minLimit, Math.min(maxLimit, rawMax));
    return a <= b ? { min: a, max: b } : { min: b, max: a };
}

export function heroMotionRangeT(value: number, range: HeroMotionRange) {
    const min = readNumber(range?.min, 0);
    const max = readNumber(range?.max, min + 1);
    const span = Math.max(0.000001, max - min);
    return clamp01((value - min) / span);
}

function normalizeCurveConfig(
    model: Record<string, any>,
    curveKey: string,
    presetKey: string,
    fallback: [number, number, number, number],
) {
    model[curveKey] = curveFromUnknown(model[curveKey], fallback);
    model[presetKey] = normalizePreset(model[presetKey]);
    if (model[presetKey] !== "custom") {
        const preset = model[presetKey] as keyof typeof CURVE_PRESETS;
        const presetCurve = CURVE_PRESETS[preset];
        if (presetCurve) {
            model[curveKey] = cloneCurve(presetCurve);
        }
    }
}

function normalizeFieldControllerMode(value: unknown): FieldControllerMode {
    if (value === "COLLIDER_ONLY") return "COLLIDER_ONLY";
    if (value === "ARCADE_FLOW") return "ARCADE_FLOW";
    if (value === "NEAR_FIELD") return "NEAR_FIELD";
    return "ARCADE_FLOW";
}

function applyArcadeFlowConfig(conf: HeroMotionConfig, source: any) {
    if (!source || typeof source !== "object") return;
    const target = conf.field.arcade;
    if (source.move && typeof source.move === "object") {
        if (source.move.cruise_speed != null) {
            target.move.cruise_speed = Number(source.move.cruise_speed);
            conf.motion.cruise.max_speed = Number(source.move.cruise_speed);
        }
        if (source.move.acc_time != null) {
            target.move.acc_time = Number(source.move.acc_time);
            conf.motion.cruise.acc_time = Number(source.move.acc_time);
        }
        if (source.move.acc_t != null) {
            target.move.acc_time = Number(source.move.acc_t);
            conf.motion.cruise.acc_time = Number(source.move.acc_t);
        }
        if (source.move.dec_time != null) {
            target.move.dec_time = Number(source.move.dec_time);
            conf.motion.cruise.dec_time = Number(source.move.dec_time);
        }
        if (source.move.dec_t != null) {
            target.move.dec_time = Number(source.move.dec_t);
            conf.motion.cruise.dec_time = Number(source.move.dec_t);
        }
        if (source.move.inertia_t != null) target.move.inertia_t = Number(source.move.inertia_t);
    }
    if (source.capture && typeof source.capture === "object") {
        if (source.capture.enabled != null) target.capture.enabled = source.capture.enabled !== false;
        if (source.capture.enter_speed != null) target.capture.enter_speed = Number(source.capture.enter_speed);
        if (source.capture.full_speed != null) target.capture.full_speed = Number(source.capture.full_speed);
        if (source.capture.capture_t != null) target.capture.capture_t = Number(source.capture.capture_t);
        if (source.capture.release_t != null) target.capture.release_t = Number(source.capture.release_t);
        if (source.capture.support_k != null) target.capture.support_k = Number(source.capture.support_k);
    }
    if (source.layer && typeof source.layer === "object") {
        if (source.layer.capture_layer != null) target.layer.capture_layer = source.layer.capture_layer === true;
        if (source.layer.target_phi != null) target.layer.target_phi = Number(source.layer.target_phi);
        if (source.layer.hold_k != null) target.layer.hold_k = Number(source.layer.hold_k);
        if (source.layer.hold_t != null) target.layer.hold_t = Number(source.layer.hold_t);
        if (source.layer.acc_max != null) target.layer.acc_max = Number(source.layer.acc_max);
        if (source.layer.escape_up_k != null) target.layer.escape_up_k = Number(source.layer.escape_up_k);
        if (source.layer.escape_down_k != null) target.layer.escape_down_k = Number(source.layer.escape_down_k);
    }
    if (source.surface && typeof source.surface === "object") {
        if (source.surface.enabled != null) target.surface.enabled = source.surface.enabled !== false;
        if (source.surface.follow_k != null) target.surface.follow_k = Number(source.surface.follow_k);
        if (source.surface.follow_t != null) target.surface.follow_t = Number(source.surface.follow_t);
        if (source.surface.follow_acc_max != null) target.surface.follow_acc_max = Number(source.surface.follow_acc_max);
        if (source.surface.slope_k != null) target.surface.slope_k = Number(source.surface.slope_k);
        if (source.surface.boundary_k != null) target.surface.boundary_k = Number(source.surface.boundary_k);
        if (source.surface.soft_depth != null) target.surface.soft_depth = Number(source.surface.soft_depth);
        if (source.surface.pass_through_k != null) target.surface.pass_through_k = Number(source.surface.pass_through_k);
        if (source.surface.flow_drag_k != null) target.surface.flow_drag_k = Number(source.surface.flow_drag_k);
        if (source.surface.rest_speed != null) target.surface.rest_speed = Number(source.surface.rest_speed);
    }
}

function normalizeArcadeFlowConfigInPlace(conf: HeroMotionConfig) {
    const arcade = conf.field.arcade ?? (conf.field.arcade = {
        move: {
            cruise_speed: 0.34,
            acc_time: 0.28,
            dec_time: 0.42,
            inertia_t: 0.72,
        },
        capture: {
            enabled: true,
            enter_speed: 0.12,
            full_speed: 0.32,
            capture_t: 0.16,
            release_t: 0.38,
            support_k: 0.92,
        },
        layer: {
            capture_layer: true,
            target_phi: 0,
            hold_k: 0.42,
            hold_t: 0.24,
            acc_max: 3.2,
            escape_up_k: 0.72,
            escape_down_k: 0.45,
        },
        surface: {
            enabled: true,
            follow_k: 0.7,
            follow_t: 0.16,
            follow_acc_max: 4.8,
            slope_k: 0.26,
            boundary_k: 1,
            soft_depth: 0,
            pass_through_k: 0,
            flow_drag_k: 0.05,
            rest_speed: 0.035,
        },
    });
    arcade.move ??= {} as any;
    arcade.move.cruise_speed = Math.max(0, readNumber(arcade.move.cruise_speed, 0.34));
    arcade.move.acc_time = Math.max(0.001, readNumber(arcade.move.acc_time, 0.28));
    arcade.move.dec_time = Math.max(0.001, readNumber(arcade.move.dec_time, 0.42));
    arcade.move.inertia_t = Math.max(0.001, readNumber(arcade.move.inertia_t, 0.72));

    arcade.capture ??= {} as any;
    arcade.capture.enabled = arcade.capture.enabled !== false;
    arcade.capture.enter_speed = Math.max(0, readNumber(arcade.capture.enter_speed, 0.12));
    arcade.capture.full_speed = Math.max(arcade.capture.enter_speed, readNumber(arcade.capture.full_speed, 0.32));
    arcade.capture.capture_t = Math.max(0.001, readNumber(arcade.capture.capture_t, 0.16));
    arcade.capture.release_t = Math.max(0.001, readNumber(arcade.capture.release_t, 0.38));
    arcade.capture.support_k = Math.max(0, readNumber(arcade.capture.support_k, 0.92));

    arcade.layer ??= {} as any;
    arcade.layer.capture_layer = arcade.layer.capture_layer !== false;
    arcade.layer.target_phi = readNumber(arcade.layer.target_phi, 0);
    arcade.layer.hold_k = Math.max(0, readNumber(arcade.layer.hold_k, 0.42));
    arcade.layer.hold_t = Math.max(0.01, readNumber(arcade.layer.hold_t, 0.24));
    arcade.layer.acc_max = Math.max(0, readNumber(arcade.layer.acc_max, 3.2));
    arcade.layer.escape_up_k = clamp01(readNumber(arcade.layer.escape_up_k, 0.72));
    arcade.layer.escape_down_k = clamp01(readNumber(arcade.layer.escape_down_k, 0.45));

    arcade.surface ??= {} as any;
    arcade.surface.enabled = arcade.surface.enabled !== false;
    arcade.surface.follow_k = clamp01(readNumber(arcade.surface.follow_k, 0.7));
    arcade.surface.follow_t = Math.max(0.01, readNumber(arcade.surface.follow_t, 0.16));
    arcade.surface.follow_acc_max = Math.max(0, readNumber(arcade.surface.follow_acc_max, 4.8));
    arcade.surface.slope_k = Math.max(0, readNumber(arcade.surface.slope_k, 0.26));
    arcade.surface.boundary_k = clamp01(readNumber(arcade.surface.boundary_k, 1));
    arcade.surface.soft_depth = Math.max(0, readNumber(arcade.surface.soft_depth, 0));
    arcade.surface.pass_through_k = clamp01(readNumber(arcade.surface.pass_through_k, 0));
    arcade.surface.flow_drag_k = Math.max(0, readNumber(arcade.surface.flow_drag_k, 0.05));
    arcade.surface.rest_speed = Math.max(0, readNumber(arcade.surface.rest_speed, 0.035));
}

function normalizePreset(value: unknown): CurvePresetName {
    const key = String(value || "custom") as CurvePresetName;
    if (key === "custom") return key;
    if (Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
        return key;
    }
    return "custom";
}

function normalizeFieldCurveMode(value: unknown): FieldCurveMode {
    return value === "CONSTANT" ? "CONSTANT" : "CURVE";
}

function applyFieldCurveSource(conf: HeroMotionConfig, value: unknown) {
    const legacyKey = typeof value === "string" ? value.toUpperCase() : "";

    if (legacyKey === "CONSTANT") {
        conf.field.field_curve_mode = "CONSTANT";
        conf.field.field_curve = cloneCurve(CURVE_PRESETS.linear);
        conf.field.field_curve_preset = "linear";
        return;
    }

    if (legacyKey === "LINEAR") {
        conf.field.field_curve_mode = "CURVE";
        conf.field.field_curve = cloneCurve(CURVE_PRESETS.linear);
        conf.field.field_curve_preset = "linear";
        return;
    }

    if (legacyKey === "SMOOTH") {
        conf.field.field_curve_mode = "CURVE";
        conf.field.field_curve = cloneCurve(CURVE_PRESETS.ease_in_out);
        conf.field.field_curve_preset = "ease_in_out";
        return;
    }

    conf.field.field_curve_mode = normalizeFieldCurveMode(conf.field.field_curve_mode);
    conf.field.field_curve = curveFromUnknown(value, conf.field.field_curve ?? CURVE_PRESETS.ease_in_out);
    conf.field.field_curve_preset = "custom";
}
