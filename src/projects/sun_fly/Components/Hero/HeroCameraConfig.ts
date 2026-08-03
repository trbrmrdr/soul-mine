import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
    evalCurve,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";
import { Vector3 } from "three";

import { clamp01 } from "../../../../helper/Easing";

// Общий helper follow-сглаживания с художественной кривой: используется
// focus reaction (FocusRail) и Vertical Rig. Время задаётся в секундах как
// "инерция подтягивания" к целевой точке; кривая применяется к linear-фазе.
export function heroCameraCurveFollowT(delta: number, followTime: number, curve: Curve4) {
    const rawFollowTime = Number(followTime);
    const safeFollowTime = Math.max(0, Number.isFinite(rawFollowTime) ? rawFollowTime : 0);
    if (safeFollowTime <= 0.000001) {
        return 1;
    }

    const linearT = clamp01(1 - Math.exp(-delta / safeFollowTime));
    return evalCurve(curve, linearT);
}

export type HeroCameraFocusConfig = {
    enable: boolean;
    xz_t: number;
    anchor_enable: boolean;
    anchor_t: number;
    stability_enable: boolean;
    stability_px: number;
    stability_hysteresis_k: number;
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
    auto_pitch_floor: boolean;
    pitch_clearance: number;
};

export type HeroCameraOrbitInputMode = "ALWAYS" | "TOUCH_ONLY" | "DESKTOP_ONLY";
// PULL_IN повторяет spring-arm collision из игровых камер: препятствие может
// только укоротить плечо вдоль текущего луча focus->camera. Yaw/pitch/focus
// при этом не меняются. RIDER_HYBRID сначала ищет безопасный lift, затем pull.
export type HeroCameraCollisionStrategy = "RIDER_HYBRID" | "PULL_IN";

export type HeroCameraActorExclusionConfig = {
    enable: boolean;
    // Authored transform единого camera-only объёма в выбранном source frame.
    center_offset: Vector3;
    rotation_offset: Vector3;
    radius: Vector3;
    // Bone Volume меняет только source frame той же формы. При false или пока
    // кости не разрешились форма остаётся на root-frame модели.
    bone_volume: {
        enable: boolean;
        start_bone: string;
        end_bone: string;
    };
    debug: boolean;
};

export type HeroCameraZoomInputConfig = {
    sensitivity: number;
    pinch_k: number;
};

// Rider Frame / Comfort Volume — операторский центр подвеса. Вокруг anchor
// есть ориентированная по yaw птицы зона: пока raw socket внутри неё, камера не
// повторяет микрокачку (anchor заморожен). При выходе за границу anchor
// мягко едет за птицей (edge-follow: догоняет до КРАЯ зоны, при остановке
// замирает сразу, без финального доезда). Явный input/jump/dive следует
// быстрее (controlled_follow_t), внешнее поле/поверхность — вязче
// (external_follow_t). Возврат после прыжка — тем же damped follow, без
// отдельной return-анимации. При enable=false работает legacy focus-путь
// (anchor_t / stability / deadband).
export type HeroCameraRiderAnchorConfig = {
    enable: boolean;
    forward: number;
    back: number;
    side: number;
    up: number;
    down: number;
    // Внешняя граница композиции относительно Dead Zone. Между 1 и
    // hard_scale камера набирает скорость по soft_curve; за границей тот же
    // follow ускоряется. Это не collider и не ограничение движения героя.
    hard_scale: number;
    soft_curve: Curve4;
    soft_curve_preset: CurvePresetName;
    controlled_follow_t: number;
    external_follow_t: number;
    // Лимит скорости anchor только в Soft Zone, world-units/сек; 0 = без лимита.
    max_step: number;
    // Body Follower: явный позиционный лаг камеры за anchor (Cinemachine Body
    // damping). 0 = жёсткая привязка (прежнее поведение followTime=0).
    damping_t: number;
    // Максимальное отставание камеры от цели (Unreal max lag distance);
    // 0 = без лимита.
    max_lag: number;
    debug: boolean;
};

// Aim Composer: независимое сглаживание точки взгляда. Цель — raw socket
// (сама птица), а не сглаженный body-anchor: камера едет мягко, взгляд держит
// героя. anticipation подмешивает интент ТОЛЬКО при intentAppliedK>0 — при
// заблокированном поверхностью Ctrl вклад нулевой.
export type HeroCameraAimConfig = {
    damping_t: number;
    damping_y_t: number;
    anticipation_k: number;
    anticipation_max: number;
};

export type HeroCameraBoundedSpringConfig = {
    // Максимальное допустимое отставание точки от движущегося target.
    radius: number;
    // Время критически затухающего возврата к target.
    smooth_t: number;
    debug: boolean;
};

export type HeroCameraSpringRigConfig = {
    enable: boolean;
    focus: HeroCameraBoundedSpringConfig;
    operator: HeroCameraBoundedSpringConfig;
};

// Camera Lab не создаёт отдельную физику. Он только пропускает или обходит
// существующие стадии pipeline; bypass всегда синхронизирует state со входом.
export type HeroCameraLabConfig = {
    enable: boolean;
    input_smoothing: boolean;
    focus_spring: boolean;
    operator_spring: boolean;
    controlled_motion: boolean;
    external_motion: boolean;
    collision: boolean;
};

export type HeroCameraOrbitInputConfig = {
    enable: boolean;
    mode: HeroCameraOrbitInputMode;
    yaw_t: number;
    pitch_t: number;
    yaw_max_speed: number;
    pitch_max_speed: number;
};

// Motion Rig: каналы строго от фактов контракта. Lift = jump/doubleJump/
// airlift; Dive = только явное действие (diveK/verticalIntent<0); Ride =
// внешнее поле (externalMotionK + externalVerticalSpeed). Амплитуда каналов считается
// через собственный lag_t (секунды компенсации отставания фокуса), а НЕ через
// focus.rise_y_t/fall_y_t. Legacy Fall (от fallK = любой спуск) выключен по
// умолчанию и живёт в Legacy Advanced.
export type HeroCameraJumpConfig = {
    enable: boolean;
    // Глобальный множитель всех каналов rig (0 = риг выключен по амплитуде).
    strength: number;
    // Lift: подъём от jump/double jump/air lift.
    lift_k: number;
    lift_y_max: number;
    lift_in_t: number;
    lift_lag_t: number;
    // Dive: только явное пике (Ctrl/dive/down action).
    dive_k: number;
    dive_y_max: number;
    dive_in_t: number;
    dive_lag_t: number;
    // Legacy Fall: срабатывал от любого спуска (пост-jump «клевок») — офф.
    fall_enable: boolean;
    fall_follow_k: number;
    fall_y_max: number;
    fall_in_t: number;
    fall_return_t: number;
    // Ride: внешний подъём/спуск от поля. ride_k — секунды компенсации
    // отставания (offset = externalVerticalSpeed × ride_k × externalMotionK), НЕ доля
    // гэпа: rig не должен усиливать ошибку самого focus. ride_k=0 выключает.
    ride_enable: boolean;
    ride_k: number;
    ride_y_max: number;
    ride_t: number;
    return_t: number;
    return_curve: Curve4;
    return_curve_preset: CurvePresetName;
    return_hold_t: number;
    signal_enable: boolean;
    signal_t: number;
};

export const HERO_CAMERA_DEBUG_CHANNEL_IDS = [
    "camera_final",
    "camera_view_arm",
    "camera_frustum_near",
    "camera_frustum_far",
    "camera_axis_forward",
    "camera_axis_right",
    "camera_axis_up",
    "spring_desired",
    "spring_radius_min",
    "spring_radius_max",
    "focus_spring_target",
    "focus_spring_point",
    "focus_spring_volume",
    "focus_spring_link",
    "operator_spring_target",
    "operator_spring_point",
    "operator_spring_volume",
    "operator_spring_link",
    "actor_exclusion",
    "rider_socket",
    "rider_rest",
    "rider_controlled",
    "rider_external",
    "rider_hard",
    "rider_gap",
    "rider_forward",
    "rider_right",
    "rider_up",
    "focus_raw",
    "focus_visual",
    "focus_look",
    "focus_self",
    "focus_world",
    "focus_total",
    "collision_desired",
    "collision_resolved",
    "collision_lift",
    "collision_pull",
    "collision_ray",
    "collision_safe",
    "collision_constrained",
    "collision_ground",
    "collision_ray_safe",
    "collision_ray_block",
    "collision_required",
] as const;

export type HeroCameraDebugChannelId = typeof HERO_CAMERA_DEBUG_CHANNEL_IDS[number];
export type HeroCameraDebugChannels = Record<HeroCameraDebugChannelId, boolean>;

function createHeroCameraDebugChannels(): HeroCameraDebugChannels {
    return Object.fromEntries(
        HERO_CAMERA_DEBUG_CHANNEL_IDS.map((id) => [id, true]),
    ) as HeroCameraDebugChannels;
}

export type HeroCameraConfig = {
    schema_version: number;
    enable: boolean;
    debug: {
        camera: boolean;
        socket: boolean;
        follow: boolean;
        collision: boolean;
        focus: boolean;
        // Независимое мини-превью игровой камеры. Оно не выбирает активную
        // scene-camera и не включает world-debug геометрию.
        preview: boolean;
        channels: HeroCameraDebugChannels;
    };
    radius: number;
    radius_min: number;
    radius_max: number;
    // Пустая строка сохраняет legacy object-origin socket. Непустой id
    // разрешается HeroModel; отсутствующая/ещё не загруженная кость безопасно
    // возвращает тот же object-origin без изменения сохранённого выбора.
    socket_bone: string;
    focus_offset: Vector3;
    focus: HeroCameraFocusConfig;
    rider_anchor: HeroCameraRiderAnchorConfig;
    aim: HeroCameraAimConfig;
    spring_rig: HeroCameraSpringRigConfig;
    camera_lab: HeroCameraLabConfig;
    param: {
        yaw: number;
        pitch: number;
    };
    cam_follow_t: number;
    zoom_t: number;
    zoom_input: HeroCameraZoomInputConfig;
    orbit_input: HeroCameraOrbitInputConfig;
    vertical_rig: HeroCameraJumpConfig;
    collision: {
        enable: boolean;
        strategy: HeroCameraCollisionStrategy;
        surface_enable: boolean;
        ray_enable: boolean;
        // Втягивание камеры — мгновенный safety clamp; отдельно настраивается
        // только мягкий возврат к пользовательскому zoom-радиусу.
        pull_out_t: number;
        margin: number;
        raySamples: number;
        actor_exclusion: HeroCameraActorExclusionConfig;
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
    actorBounds?: HeroCameraActorVolumeSeed;
};

export type HeroCameraActorVolumeSeed = {
    center: Vector3;
    radiusXZ: number;
    radiusY: number;
};

function isRecord(value: unknown): value is Record<string, any> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function readString(value: unknown, fallback = "") {
    return typeof value === "string" ? value.trim() : fallback;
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

function normalizeCollisionStrategy(value: unknown): HeroCameraCollisionStrategy {
    if (value === "PULL_IN") {
        return value;
    }
    return "RIDER_HYBRID";
}

function normalizeOrbitInputMode(value: unknown): HeroCameraOrbitInputMode {
    if (value === "TOUCH_ONLY" || value === "DESKTOP_ONLY") {
        return value;
    }
    return "ALWAYS";
}

export function createHeroCameraConfigDefaults(
    actorBounds: HeroCameraActorVolumeSeed = {
        center: new Vector3(0, 0.18, 0),
        radiusXZ: 0.16,
        radiusY: 0.175,
    },
): HeroCameraConfig {
    const actorRadiusXZ = Math.max(0.001, Number(actorBounds.radiusXZ) || 0.16);
    const actorRadiusY = Math.max(0.001, Number(actorBounds.radiusY) || 0.175);
    return {
        schema_version: 9,
        // SunFly является игровым runtime: на новом устройстве камера героя
        // должна работать ещё до загрузки character asset или local save.
        enable: true,
        debug: {
            camera: false,
            socket: false,
            follow: false,
            collision: false,
            focus: false,
            preview: false,
            channels: createHeroCameraDebugChannels(),
        },
        radius: 1.2,
        radius_min: 0.35,
        radius_max: 3,
        socket_bone: "",
        focus_offset: new Vector3(0, 0, 0),
        focus: {
            enable: true,
            xz_t: 0.04,
            anchor_enable: true,
            anchor_t: 0.10,
            stability_enable: true,
            stability_px: 130,
            stability_hysteresis_k: 1.35,
            rise_y_t: 0.18,
            fall_y_t: 0.22,
            world_y_t: 0.70,
            ground_y_t: 0.65,
            y_deadzone: 0,
            ground_h: 0.42,
            vertical_deadzone: 0.08,
            vertical_full_v: 1,
            vertical_signal_t: 0.08,
            vertical_t: 0.16,
            vertical_hold_t: 0.08,
            vertical_release_t: 0.36,
            vertical_curve: cloneCurve(CURVE_PRESETS.ease_out ?? CURVE_PRESETS.linear),
            vertical_curve_preset: "ease_out",
            // Aim-offsets выключены по умолчанию: cinematic-вертикаль делает
            // Vertical Rig (двигает весь подвес), а не наклон lookAt.
            rise_focus_y: 0,
            fall_focus_y: 0,
            auto_pitch_floor: true,
            pitch_clearance: 0.055,
        },
        rider_anchor: {
            enable: true,
            forward: 0.10,
            back: 0.06,
            side: 0.06,
            up: 0.08,
            down: 0.05,
            hard_scale: 2,
            soft_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
            soft_curve_preset: "ease_in_out",
            controlled_follow_t: 0.10,
            external_follow_t: 0.24,
            max_step: 4.0,
            damping_t: 0.07,
            max_lag: 0.35,
            debug: false,
        },
        aim: {
            damping_t: 0.06,
            damping_y_t: 0.10,
            anticipation_k: 0,
            anticipation_max: 0.08,
        },
        spring_rig: {
            enable: true,
            focus: {
                radius: 0.035,
                smooth_t: 0.055,
                debug: false,
            },
            operator: {
                radius: 0.08,
                smooth_t: 0.10,
                debug: false,
            },
        },
        camera_lab: {
            enable: true,
            input_smoothing: true,
            focus_spring: true,
            operator_spring: true,
            controlled_motion: false,
            external_motion: false,
            collision: true,
        },
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        cam_follow_t: 0.12,
        zoom_t: 0.18,
        zoom_input: {
            sensitivity: 0.06,
            pinch_k: 4,
        },
        orbit_input: {
            enable: false,
            mode: "ALWAYS",
            yaw_t: 0.08,
            pitch_t: 0.10,
            yaw_max_speed: 8,
            pitch_max_speed: 6,
        },
        vertical_rig: {
            enable: false,
            strength: 1,
            lift_k: 0.5,
            lift_y_max: 0.14,
            lift_in_t: 0.14,
            lift_lag_t: 0.18,
            dive_k: 0.85,
            dive_y_max: 0.18,
            dive_in_t: 0.18,
            dive_lag_t: 0.22,
            fall_enable: false,
            fall_follow_k: 0.85,
            fall_y_max: 0.18,
            fall_in_t: 0.18,
            fall_return_t: 0.22,
            ride_enable: false,
            ride_k: 0.12,
            ride_y_max: 0.2,
            ride_t: 0.24,
            return_t: 0.16,
            // Возврат — чистый exp-damp (linear-кривая = 1-exp(-dt/t));
            // художественные кривые возврата — Legacy, из сейвов читаются.
            return_curve: cloneCurve(CURVE_PRESETS.linear),
            return_curve_preset: "linear",
            return_hold_t: 0,
            signal_enable: false,
            signal_t: 0.18,
        },
        collision: {
            enable: true,
            strategy: "RIDER_HYBRID",
            surface_enable: true,
            ray_enable: true,
            pull_out_t: 0.18,
            margin: 0.18,
            raySamples: 20,
            actor_exclusion: {
                enable: true,
                center_offset: actorBounds.center.clone(),
                rotation_offset: new Vector3(),
                radius: new Vector3(
                    actorRadiusXZ + 0.018,
                    actorRadiusY + 0.018,
                    actorRadiusXZ + 0.018,
                ),
                bone_volume: {
                    enable: false,
                    start_bone: "",
                    end_bone: "",
                },
                debug: false,
            },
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
    const defaults = createHeroCameraConfigDefaults(range.actorBounds);
    const raw = isRecord(source) ? source : {};
    const sourceSchemaVersion = Math.max(0, Math.round(readNumber(raw.schema_version, 0)));
    const paramRaw = isRecord(raw.param) ? raw.param : {};
    const focusRaw = isRecord(raw.focus) ? raw.focus : {};
    const riderRaw = isRecord(raw.rider_anchor) ? raw.rider_anchor : {};
    const aimRaw = isRecord(raw.aim) ? raw.aim : {};
    const springRigRaw = isRecord(raw.spring_rig) ? raw.spring_rig : {};
    const focusSpringRaw = isRecord(springRigRaw.focus) ? springRigRaw.focus : {};
    const operatorSpringRaw = isRecord(springRigRaw.operator) ? springRigRaw.operator : {};
    const cameraLabRaw = isRecord(raw.camera_lab) ? raw.camera_lab : {};
    const zoomInputRaw = isRecord(raw.zoom_input) ? raw.zoom_input : {};
    const orbitInputRaw = isRecord(raw.orbit_input) ? raw.orbit_input : {};
    // Vertical Rig раньше жил под ключом jump — старые сохранения мигрируют.
    const jumpRaw = isRecord(raw.vertical_rig)
        ? raw.vertical_rig
        : (isRecord(raw.jump) ? raw.jump : {});
    const collisionRaw = isRecord(raw.collision) ? raw.collision : {};
    const actorExclusionRaw = isRecord(collisionRaw.actor_exclusion)
        ? collisionRaw.actor_exclusion
        : {};
    const actorBoneVolumeRaw = isRecord(actorExclusionRaw.bone_volume)
        ? actorExclusionRaw.bone_volume
        : {};
    const debugRaw = isRecord(raw.debug) ? raw.debug : {};
    const debugChannelsRaw = isRecord(debugRaw.channels) ? debugRaw.channels : {};
    const debugChannels = createHeroCameraDebugChannels();
    HERO_CAMERA_DEBUG_CHANNEL_IDS.forEach((id) => {
        debugChannels[id] = readBoolean(debugChannelsRaw[id], debugChannels[id]);
    });

    const legacyCollisionMargin = Math.max(
        readNumber(collisionRaw.minGroundDistance, defaults.collision.margin),
        readNumber(collisionRaw.surfaceOffset, defaults.collision.margin) + readNumber(collisionRaw.obstacleMargin, 0),
    );

    const rawRadiusMin = readNumber(raw.radius_min ?? raw.radiusMin, defaults.radius_min);
    const radius_min = Math.min(range.radiusMax, Math.max(range.radiusMin, rawRadiusMin));
    const rawRadiusMax = readNumber(raw.radius_max ?? raw.radiusMax, defaults.radius_max);
    const radius_max = Math.min(range.radiusMax, Math.max(radius_min, rawRadiusMax));

    const hasCanonicalActorVolume = sourceSchemaVersion >= 9
        || isRecord(actorExclusionRaw.radius)
        || actorExclusionRaw.radius instanceof Vector3;
    const actorCenterOffset = hasCanonicalActorVolume
        ? readVector3(
            actorExclusionRaw.center_offset,
            defaults.collision.actor_exclusion.center_offset,
        )
        : readVector3(
            actorExclusionRaw.center_offset,
            new Vector3(),
        ).add(defaults.collision.actor_exclusion.center_offset);
    const legacyActorRadiusXZ = Math.max(
        0.001,
        Math.max(0.001, Number(range.actorBounds?.radiusXZ) || 0.16)
            * Math.max(0.05, readNumber(actorExclusionRaw.radius_xz_k, 1))
            + Math.max(0, readNumber(actorExclusionRaw.padding_xz, 0.018)),
    );
    const legacyActorRadiusY = Math.max(
        0.001,
        Math.max(0.001, Number(range.actorBounds?.radiusY) || 0.175)
            * Math.max(0.05, readNumber(actorExclusionRaw.radius_y_k, 1))
            + Math.max(0, readNumber(actorExclusionRaw.padding_y, 0.018)),
    );

    return {
        schema_version: defaults.schema_version,
        enable: readBoolean(raw.enable, defaults.enable),
        debug: {
            camera: readBoolean(debugRaw.camera, defaults.debug.camera),
            socket: readBoolean(debugRaw.socket, defaults.debug.socket),
            follow: readBoolean(debugRaw.follow, defaults.debug.follow),
            collision: readBoolean(debugRaw.collision, defaults.debug.collision),
            focus: readBoolean(debugRaw.focus, defaults.debug.focus),
            preview: readBoolean(debugRaw.preview, defaults.debug.preview),
            channels: debugChannels,
        },
        radius: Math.min(radius_max, Math.max(radius_min, readNumber(raw.radius, defaults.radius))),
        radius_min,
        radius_max,
        socket_bone: readString(raw.socket_bone ?? raw.socketBone, defaults.socket_bone),
        focus_offset: readVector3(raw.focus_offset ?? raw.focusOffset, defaults.focus_offset),
        focus: {
            enable: readBoolean(focusRaw.enable, defaults.focus.enable),
            xz_t: Math.max(0, readNumber(focusRaw.xz_t, defaults.focus.xz_t)),
            anchor_enable: readBoolean(focusRaw.anchor_enable, defaults.focus.anchor_enable),
            anchor_t: Math.max(0, readNumber(focusRaw.anchor_t, defaults.focus.anchor_t)),
            stability_enable: readBoolean(focusRaw.stability_enable, defaults.focus.stability_enable),
            stability_px: Math.max(0, readNumber(focusRaw.stability_px, defaults.focus.stability_px)),
            stability_hysteresis_k: Math.max(1, readNumber(focusRaw.stability_hysteresis_k, defaults.focus.stability_hysteresis_k)),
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
            auto_pitch_floor: readBoolean(focusRaw.auto_pitch_floor, defaults.focus.auto_pitch_floor),
            pitch_clearance: Math.max(0, readNumber(focusRaw.pitch_clearance, defaults.focus.pitch_clearance)),
        },
        rider_anchor: {
            enable: sourceSchemaVersion >= 3
                ? readBoolean(riderRaw.enable, defaults.rider_anchor.enable)
                : true,
            // Старый world-XZ цилиндр мигрирует в ориентированный объём.
            forward: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.forward, defaults.rider_anchor.forward))
                : defaults.rider_anchor.forward,
            back: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.back, defaults.rider_anchor.back))
                : defaults.rider_anchor.back,
            side: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.side, defaults.rider_anchor.side))
                : defaults.rider_anchor.side,
            up: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.up, defaults.rider_anchor.up))
                : defaults.rider_anchor.up,
            down: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.down, defaults.rider_anchor.down))
                : defaults.rider_anchor.down,
            hard_scale: sourceSchemaVersion >= 4
                ? Math.max(1.01, readNumber(riderRaw.hard_scale, defaults.rider_anchor.hard_scale))
                : defaults.rider_anchor.hard_scale,
            soft_curve: curveFromUnknown(riderRaw.soft_curve, defaults.rider_anchor.soft_curve),
            soft_curve_preset: normalizePreset(
                riderRaw.soft_curve_preset ?? defaults.rider_anchor.soft_curve_preset,
            ),
            // Без посева из живых legacy-полей (rise/world_y_t зеркалились бы
            // вечно из-за storage-merge); дефолты равны старым значениям.
            controlled_follow_t: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.controlled_follow_t, defaults.rider_anchor.controlled_follow_t))
                : defaults.rider_anchor.controlled_follow_t,
            external_follow_t: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.external_follow_t, defaults.rider_anchor.external_follow_t))
                : defaults.rider_anchor.external_follow_t,
            max_step: sourceSchemaVersion >= 3
                ? Math.max(0, readNumber(riderRaw.max_step, defaults.rider_anchor.max_step))
                : defaults.rider_anchor.max_step,
            // v6 Body Follower: в старых сейвах полей нет — берутся дефолты
            // (лаг включается сразу, это и есть цель миграции).
            damping_t: Math.max(0, readNumber(riderRaw.damping_t, defaults.rider_anchor.damping_t)),
            max_lag: Math.max(0, readNumber(riderRaw.max_lag, defaults.rider_anchor.max_lag)),
            debug: readBoolean(riderRaw.debug, defaults.rider_anchor.debug),
        },
        aim: {
            damping_t: Math.max(0, readNumber(aimRaw.damping_t, defaults.aim.damping_t)),
            damping_y_t: Math.max(0, readNumber(aimRaw.damping_y_t, defaults.aim.damping_y_t)),
            anticipation_k: Math.max(0, readNumber(aimRaw.anticipation_k, defaults.aim.anticipation_k)),
            anticipation_max: Math.max(0, readNumber(aimRaw.anticipation_max, defaults.aim.anticipation_max)),
        },
        spring_rig: {
            enable: readBoolean(springRigRaw.enable, defaults.spring_rig.enable),
            focus: {
                radius: Math.max(0, readNumber(focusSpringRaw.radius, defaults.spring_rig.focus.radius)),
                smooth_t: Math.max(0, readNumber(focusSpringRaw.smooth_t, defaults.spring_rig.focus.smooth_t)),
                debug: readBoolean(focusSpringRaw.debug, defaults.spring_rig.focus.debug),
            },
            operator: {
                radius: Math.max(0, readNumber(operatorSpringRaw.radius, defaults.spring_rig.operator.radius)),
                smooth_t: Math.max(0, readNumber(operatorSpringRaw.smooth_t, defaults.spring_rig.operator.smooth_t)),
                debug: readBoolean(operatorSpringRaw.debug, defaults.spring_rig.operator.debug),
            },
        },
        camera_lab: {
            enable: readBoolean(cameraLabRaw.enable, defaults.camera_lab.enable),
            input_smoothing: readBoolean(cameraLabRaw.input_smoothing, defaults.camera_lab.input_smoothing),
            focus_spring: readBoolean(cameraLabRaw.focus_spring, defaults.camera_lab.focus_spring),
            operator_spring: readBoolean(cameraLabRaw.operator_spring, defaults.camera_lab.operator_spring),
            controlled_motion: readBoolean(cameraLabRaw.controlled_motion, defaults.camera_lab.controlled_motion),
            external_motion: readBoolean(cameraLabRaw.external_motion, defaults.camera_lab.external_motion),
            collision: readBoolean(cameraLabRaw.collision, defaults.camera_lab.collision),
        },
        param: {
            yaw: readNumber(paramRaw.yaw, defaults.param.yaw),
            pitch: Math.min(
                range.pitchMax,
                Math.max(range.pitchMin, readNumber(paramRaw.pitch, defaults.param.pitch)),
            ),
        },
        cam_follow_t: Math.max(0, readNumber(raw.cam_follow_t, defaults.cam_follow_t)),
        zoom_t: Math.max(0, readNumber(raw.zoom_t ?? raw.cam_zoom_t, defaults.zoom_t)),
        zoom_input: {
            sensitivity: Math.max(0, readNumber(
                zoomInputRaw.sensitivity ?? raw.zoom_sensitivity,
                defaults.zoom_input.sensitivity,
            )),
            pinch_k: Math.max(0, readNumber(zoomInputRaw.pinch_k, defaults.zoom_input.pinch_k)),
        },
        orbit_input: {
            enable: readBoolean(orbitInputRaw.enable, defaults.orbit_input.enable),
            mode: normalizeOrbitInputMode(orbitInputRaw.mode),
            yaw_t: Math.max(0, readNumber(orbitInputRaw.yaw_t, defaults.orbit_input.yaw_t)),
            pitch_t: Math.max(0, readNumber(orbitInputRaw.pitch_t, defaults.orbit_input.pitch_t)),
            yaw_max_speed: Math.max(0, readNumber(orbitInputRaw.yaw_max_speed, defaults.orbit_input.yaw_max_speed)),
            pitch_max_speed: Math.max(0, readNumber(orbitInputRaw.pitch_max_speed, defaults.orbit_input.pitch_max_speed)),
        },
        vertical_rig: {
            // Schema v5 начинает с единственного position follower. Старый
            // Motion Rig остаётся доступным, но v4-сейв не включает его
            // автоматически поверх Rider Composition.
            enable: sourceSchemaVersion >= 5
                ? readBoolean(jumpRaw.enable, defaults.vertical_rig.enable)
                : false,
            strength: Math.max(0, readNumber(jumpRaw.strength, defaults.vertical_rig.strength)),
            // Миграция старых сейвов: jump-канал (follow_k/y_max/in_t) → Lift.
            // Старый ключ читается ПЕРВЫМ: storage-merge подмешивает дефолты
            // новых ключей до normalize, а старые ключи живут только в старых
            // сейвах (новый код их не пишет — после первого save исчезают).
            lift_k: Math.max(0, readNumber(jumpRaw.follow_k ?? jumpRaw.y_k ?? jumpRaw.lift_k, defaults.vertical_rig.lift_k)),
            lift_y_max: Math.max(0, readNumber(jumpRaw.y_max ?? jumpRaw.lift_y_max, defaults.vertical_rig.lift_y_max)),
            lift_in_t: Math.max(0, readNumber(jumpRaw.in_t ?? jumpRaw.lift_in_t, defaults.vertical_rig.lift_in_t)),
            // lag_t/dive_* НЕ сеются из живых legacy-полей (rise_y_t/fall_*):
            // те всегда присутствуют и зеркалились бы вечно; дефолты равны
            // старым значениям, разцепление слоёв честное.
            lift_lag_t: Math.max(0, readNumber(jumpRaw.lift_lag_t, defaults.vertical_rig.lift_lag_t)),
            dive_k: Math.max(0, readNumber(jumpRaw.dive_k, defaults.vertical_rig.dive_k)),
            dive_y_max: Math.max(0, readNumber(jumpRaw.dive_y_max, defaults.vertical_rig.dive_y_max)),
            dive_in_t: Math.max(0, readNumber(jumpRaw.dive_in_t, defaults.vertical_rig.dive_in_t)),
            dive_lag_t: Math.max(0, readNumber(jumpRaw.dive_lag_t, defaults.vertical_rig.dive_lag_t)),
            // В schema v1 fall_enable реагировал на любой спуск и конфликтовал
            // с Dive/Rider. Старый save мигрирует в OFF; после v2 флаг снова
            // честно сохраняется как явный Legacy-переключатель.
            fall_enable: sourceSchemaVersion >= 3
                ? readBoolean(jumpRaw.fall_enable, defaults.vertical_rig.fall_enable)
                : false,
            fall_follow_k: Math.max(0, readNumber(jumpRaw.fall_follow_k, defaults.vertical_rig.fall_follow_k)),
            fall_y_max: Math.max(0, readNumber(jumpRaw.fall_y_max, defaults.vertical_rig.fall_y_max)),
            fall_in_t: Math.max(0, readNumber(jumpRaw.fall_in_t, defaults.vertical_rig.fall_in_t)),
            fall_return_t: Math.max(0, readNumber(jumpRaw.fall_return_t, defaults.vertical_rig.fall_return_t)),
            // ride_k сменил семантику (секунды лага вместо доли гэпа) —
            // старый ride_follow_k не мигрируется, берётся новый дефолт.
            // Schema v4 делает Rider Composition единственным владельцем
            // внешнего follow. Старый Ride сохранён за явным Legacy-флагом.
            ride_enable: sourceSchemaVersion >= 4
                ? readBoolean(jumpRaw.ride_enable, defaults.vertical_rig.ride_enable)
                : false,
            ride_k: Math.max(0, readNumber(jumpRaw.ride_k, defaults.vertical_rig.ride_k)),
            ride_y_max: Math.max(0, readNumber(jumpRaw.ride_y_max, defaults.vertical_rig.ride_y_max)),
            ride_t: Math.max(0, readNumber(jumpRaw.ride_t ?? jumpRaw.ride_in_t, defaults.vertical_rig.ride_t)),
            return_t: Math.max(0, readNumber(jumpRaw.return_t ?? jumpRaw.out_t, defaults.vertical_rig.return_t)),
            return_curve: curveFromUnknown(jumpRaw.return_curve ?? focusRaw.vertical_curve, defaults.vertical_rig.return_curve),
            return_curve_preset: normalizePreset(
                jumpRaw.return_curve_preset
                    ?? focusRaw.vertical_curve_preset
                    ?? defaults.vertical_rig.return_curve_preset,
            ),
            return_hold_t: Math.max(0, readNumber(jumpRaw.return_hold_t, defaults.vertical_rig.return_hold_t)),
            signal_enable: readBoolean(
                jumpRaw.signal_enable ?? jumpRaw.legacy_jump_signal_enable,
                defaults.vertical_rig.signal_enable,
            ),
            signal_t: Math.max(0.001, readNumber(
                jumpRaw.signal_t ?? jumpRaw.jump_t,
                defaults.vertical_rig.signal_t,
            )),
        },
        collision: {
            enable: readBoolean(collisionRaw.enable, defaults.collision.enable),
            strategy: sourceSchemaVersion >= 4
                ? normalizeCollisionStrategy(collisionRaw.strategy)
                : "RIDER_HYBRID",
            surface_enable: readBoolean(collisionRaw.surface_enable, defaults.collision.surface_enable),
            ray_enable: readBoolean(collisionRaw.ray_enable, defaults.collision.ray_enable),
            pull_out_t: Math.max(0, readNumber(
                collisionRaw.pull_out_t,
                defaults.collision.pull_out_t,
            )),
            // v6: нижний кламп 0.03 — margin меньше допуска проб (hitSlack)
            // разрешал камере опускаться до/под поверхность (live-сейв 0.001).
            margin: Math.max(0.03, readNumber(collisionRaw.margin, legacyCollisionMargin)),
            raySamples: Math.max(2, Math.round(readNumber(collisionRaw.raySamples, defaults.collision.raySamples))),
            actor_exclusion: {
                enable: readBoolean(actorExclusionRaw.enable, defaults.collision.actor_exclusion.enable),
                center_offset: actorCenterOffset,
                rotation_offset: readVector3(
                    actorExclusionRaw.rotation_offset,
                    defaults.collision.actor_exclusion.rotation_offset,
                ),
                radius: hasCanonicalActorVolume
                    ? readVector3(
                        actorExclusionRaw.radius,
                        defaults.collision.actor_exclusion.radius,
                    ).max(new Vector3(0.001, 0.001, 0.001))
                    : new Vector3(
                        legacyActorRadiusXZ,
                        legacyActorRadiusY,
                        legacyActorRadiusXZ,
                    ),
                bone_volume: {
                    enable: readBoolean(
                        actorBoneVolumeRaw.enable,
                        defaults.collision.actor_exclusion.bone_volume.enable,
                    ),
                    start_bone: readString(
                        actorBoneVolumeRaw.start_bone,
                        defaults.collision.actor_exclusion.bone_volume.start_bone,
                    ),
                    end_bone: readString(
                        actorBoneVolumeRaw.end_bone,
                        defaults.collision.actor_exclusion.bone_volume.end_bone,
                    ),
                },
                debug: readBoolean(actorExclusionRaw.debug, defaults.collision.actor_exclusion.debug),
            },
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

    target.schema_version = normalized.schema_version;
    target.enable = normalized.enable;
    target.debug.camera = normalized.debug.camera;
    target.debug.socket = normalized.debug.socket;
    target.debug.follow = normalized.debug.follow;
    target.debug.collision = normalized.debug.collision;
    target.debug.focus = normalized.debug.focus;
    target.debug.preview = normalized.debug.preview;
    target.debug.channels = target.debug.channels ?? createHeroCameraDebugChannels();
    HERO_CAMERA_DEBUG_CHANNEL_IDS.forEach((id) => {
        target.debug.channels[id] = normalized.debug.channels[id];
    });
    target.radius = normalized.radius;
    target.radius_min = normalized.radius_min;
    target.radius_max = normalized.radius_max;
    target.socket_bone = normalized.socket_bone;
    target.focus_offset.copy(normalized.focus_offset);
    target.focus.enable = normalized.focus.enable;
    target.focus.xz_t = normalized.focus.xz_t;
    target.focus.anchor_enable = normalized.focus.anchor_enable;
    target.focus.anchor_t = normalized.focus.anchor_t;
    target.focus.stability_enable = normalized.focus.stability_enable;
    target.focus.stability_px = normalized.focus.stability_px;
    target.focus.stability_hysteresis_k = normalized.focus.stability_hysteresis_k;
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
    target.focus.auto_pitch_floor = normalized.focus.auto_pitch_floor;
    target.focus.pitch_clearance = normalized.focus.pitch_clearance;
    target.rider_anchor.enable = normalized.rider_anchor.enable;
    target.rider_anchor.forward = normalized.rider_anchor.forward;
    target.rider_anchor.back = normalized.rider_anchor.back;
    target.rider_anchor.side = normalized.rider_anchor.side;
    target.rider_anchor.up = normalized.rider_anchor.up;
    target.rider_anchor.down = normalized.rider_anchor.down;
    target.rider_anchor.hard_scale = normalized.rider_anchor.hard_scale;
    copyHeroCameraCurve(target.rider_anchor.soft_curve, normalized.rider_anchor.soft_curve);
    target.rider_anchor.soft_curve_preset = normalized.rider_anchor.soft_curve_preset;
    target.rider_anchor.controlled_follow_t = normalized.rider_anchor.controlled_follow_t;
    target.rider_anchor.external_follow_t = normalized.rider_anchor.external_follow_t;
    target.rider_anchor.max_step = normalized.rider_anchor.max_step;
    target.rider_anchor.damping_t = normalized.rider_anchor.damping_t;
    target.rider_anchor.max_lag = normalized.rider_anchor.max_lag;
    target.rider_anchor.debug = normalized.rider_anchor.debug;
    target.aim.damping_t = normalized.aim.damping_t;
    target.aim.damping_y_t = normalized.aim.damping_y_t;
    target.aim.anticipation_k = normalized.aim.anticipation_k;
    target.aim.anticipation_max = normalized.aim.anticipation_max;
    target.spring_rig.enable = normalized.spring_rig.enable;
    target.spring_rig.focus.radius = normalized.spring_rig.focus.radius;
    target.spring_rig.focus.smooth_t = normalized.spring_rig.focus.smooth_t;
    target.spring_rig.focus.debug = normalized.spring_rig.focus.debug;
    target.spring_rig.operator.radius = normalized.spring_rig.operator.radius;
    target.spring_rig.operator.smooth_t = normalized.spring_rig.operator.smooth_t;
    target.spring_rig.operator.debug = normalized.spring_rig.operator.debug;
    target.camera_lab.enable = normalized.camera_lab.enable;
    target.camera_lab.input_smoothing = normalized.camera_lab.input_smoothing;
    target.camera_lab.focus_spring = normalized.camera_lab.focus_spring;
    target.camera_lab.operator_spring = normalized.camera_lab.operator_spring;
    target.camera_lab.controlled_motion = normalized.camera_lab.controlled_motion;
    target.camera_lab.external_motion = normalized.camera_lab.external_motion;
    target.camera_lab.collision = normalized.camera_lab.collision;
    target.param.yaw = normalized.param.yaw;
    target.param.pitch = normalized.param.pitch;
    target.cam_follow_t = normalized.cam_follow_t;
    target.zoom_t = normalized.zoom_t;
    target.zoom_input.sensitivity = normalized.zoom_input.sensitivity;
    target.zoom_input.pinch_k = normalized.zoom_input.pinch_k;
    target.orbit_input.enable = normalized.orbit_input.enable;
    target.orbit_input.mode = normalized.orbit_input.mode;
    target.orbit_input.yaw_t = normalized.orbit_input.yaw_t;
    target.orbit_input.pitch_t = normalized.orbit_input.pitch_t;
    target.orbit_input.yaw_max_speed = normalized.orbit_input.yaw_max_speed;
    target.orbit_input.pitch_max_speed = normalized.orbit_input.pitch_max_speed;
    target.vertical_rig.enable = normalized.vertical_rig.enable;
    target.vertical_rig.strength = normalized.vertical_rig.strength;
    target.vertical_rig.lift_k = normalized.vertical_rig.lift_k;
    target.vertical_rig.lift_y_max = normalized.vertical_rig.lift_y_max;
    target.vertical_rig.lift_in_t = normalized.vertical_rig.lift_in_t;
    target.vertical_rig.lift_lag_t = normalized.vertical_rig.lift_lag_t;
    target.vertical_rig.dive_k = normalized.vertical_rig.dive_k;
    target.vertical_rig.dive_y_max = normalized.vertical_rig.dive_y_max;
    target.vertical_rig.dive_in_t = normalized.vertical_rig.dive_in_t;
    target.vertical_rig.dive_lag_t = normalized.vertical_rig.dive_lag_t;
    target.vertical_rig.fall_enable = normalized.vertical_rig.fall_enable;
    target.vertical_rig.fall_follow_k = normalized.vertical_rig.fall_follow_k;
    target.vertical_rig.fall_y_max = normalized.vertical_rig.fall_y_max;
    target.vertical_rig.fall_in_t = normalized.vertical_rig.fall_in_t;
    target.vertical_rig.fall_return_t = normalized.vertical_rig.fall_return_t;
    target.vertical_rig.ride_enable = normalized.vertical_rig.ride_enable;
    target.vertical_rig.ride_k = normalized.vertical_rig.ride_k;
    target.vertical_rig.ride_y_max = normalized.vertical_rig.ride_y_max;
    target.vertical_rig.ride_t = normalized.vertical_rig.ride_t;
    target.vertical_rig.return_t = normalized.vertical_rig.return_t;
    copyHeroCameraCurve(target.vertical_rig.return_curve, normalized.vertical_rig.return_curve);
    target.vertical_rig.return_curve_preset = normalized.vertical_rig.return_curve_preset;
    target.vertical_rig.return_hold_t = normalized.vertical_rig.return_hold_t;
    target.vertical_rig.signal_enable = normalized.vertical_rig.signal_enable;
    target.vertical_rig.signal_t = normalized.vertical_rig.signal_t;

    target.collision.enable = normalized.collision.enable;
    target.collision.strategy = normalized.collision.strategy;
    target.collision.surface_enable = normalized.collision.surface_enable;
    target.collision.ray_enable = normalized.collision.ray_enable;
    target.collision.pull_out_t = normalized.collision.pull_out_t;
    target.collision.margin = normalized.collision.margin;
    target.collision.raySamples = normalized.collision.raySamples;
    target.collision.actor_exclusion.enable = normalized.collision.actor_exclusion.enable;
    target.collision.actor_exclusion.center_offset.copy(normalized.collision.actor_exclusion.center_offset);
    target.collision.actor_exclusion.rotation_offset.copy(normalized.collision.actor_exclusion.rotation_offset);
    target.collision.actor_exclusion.radius.copy(normalized.collision.actor_exclusion.radius);
    target.collision.actor_exclusion.bone_volume.enable = normalized.collision.actor_exclusion.bone_volume.enable;
    target.collision.actor_exclusion.bone_volume.start_bone = normalized.collision.actor_exclusion.bone_volume.start_bone;
    target.collision.actor_exclusion.bone_volume.end_bone = normalized.collision.actor_exclusion.bone_volume.end_bone;
    target.collision.actor_exclusion.debug = normalized.collision.actor_exclusion.debug;
    target.collision.diag_enable = normalized.collision.diag_enable;
    target.collision.diag_log = normalized.collision.diag_log;
    target.collision.diag_threshold = normalized.collision.diag_threshold;

    return target;
}
