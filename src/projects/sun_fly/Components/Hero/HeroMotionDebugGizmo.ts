import { Euler, Quaternion, Vector3 } from "three";

import { createDebugGizmoChannelSource } from "../../../../base/debug/DebugGizmoAuto";
import type {
    DebugAngleDatum,
    DebugCoverageLedger,
    DebugGizmoOwnerSnapshot,
    DebugGizmoSetMeta,
    DebugGizmoSnapshot,
    DebugPhaseDatum,
    DebugScalarDatum,
    DebugVectorDatum,
} from "../../../../base/debug/DebugGizmoContracts";
import type { DebugGizmoOwnerProvider } from "../../../../base/debug/DebugGizmoHost";
import type { HeroMotion } from "./HeroMotion";
import type {
    HeroMotionConfig,
    HeroMotionDebugVector,
} from "./HeroMotionTypes";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";

type VectorDefinition = {
    readonly key: string;
    readonly label: string;
    readonly description: string;
    readonly color: string;
    readonly channelKey: keyof HeroMotionConfig["debug"];
    readonly unit: "normalized" | "world_units_per_s" | "world_units_per_s2";
    readonly group: "cruise" | "start" | "jump" | "glide" | "dive" | "pose";
};

const VECTOR_DEFINITIONS: readonly VectorDefinition[] = [
    { key: "input_target", label: "Input target", description: "Целевая собственная скорость Hero.", color: HERO_DEBUG_COLORS.motionInputTarget, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "camera_view", label: "Camera view", description: "World-space направление взгляда управляющей камеры.", color: HERO_DEBUG_COLORS.motionCameraView, channelKey: "motion_cruise", unit: "normalized", group: "cruise" },
    { key: "camera_steering", label: "Camera steering", description: "World-space направление camera steering после ограничений Hero.", color: HERO_DEBUG_COLORS.motionCameraSteering, channelKey: "motion_cruise", unit: "normalized", group: "cruise" },
    { key: "input", label: "Input velocity", description: "Собственная скорость, полученная из ввода Hero.", color: HERO_DEBUG_COLORS.motionInput, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "inertia", label: "Inertia velocity", description: "Сохраняемый собственный инерционный вклад Hero.", color: HERO_DEBUG_COLORS.motionInertia, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "applied", label: "Applied velocity", description: "Собственная скорость Hero после motion solver, до внешней среды.", color: HERO_DEBUG_COLORS.motionApplied, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "effective", label: "Effective velocity", description: "Результирующая скорость после композиции движения; это velocity, не сила.", color: HERO_DEBUG_COLORS.motionEffective, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "heading_forward", label: "Heading forward", description: "Горизонтальная ось курса Hero.", color: HERO_DEBUG_COLORS.motionHeadingForward, channelKey: "motion_cruise", unit: "normalized", group: "cruise" },
    { key: "heading_right", label: "Heading right", description: "Правая горизонтальная ось курса Hero.", color: HERO_DEBUG_COLORS.motionHeadingRight, channelKey: "motion_cruise", unit: "normalized", group: "cruise" },
    { key: "start", label: "Start", description: "Скорость фазы старта/взлёта.", color: HERO_DEBUG_COLORS.motionStart, channelKey: "motion_start", unit: "world_units_per_s", group: "start" },
    { key: "jump", label: "Jump", description: "Фактическая вертикальная jump/air-lift скорость Hero.", color: HERO_DEBUG_COLORS.motionJump, channelKey: "motion_jump", unit: "world_units_per_s", group: "jump" },
    { key: "jump_camera", label: "Jump signal", description: "Вертикальный jump-сигнал Hero для внешних потребителей.", color: HERO_DEBUG_COLORS.motionJumpCamera, channelKey: "motion_jump", unit: "world_units_per_s", group: "jump" },
    { key: "glide", label: "Glide", description: "Собственное компенсирующее ускорение Glide.", color: HERO_DEBUG_COLORS.motionGlide, channelKey: "motion_glide", unit: "world_units_per_s2", group: "glide" },
    { key: "dive", label: "Dive", description: "Собственное управляемое ускорение Dive.", color: HERO_DEBUG_COLORS.motionDive, channelKey: "motion_dive", unit: "world_units_per_s2", group: "dive" },
    { key: "env", label: "Environment velocity", description: "Диагностическая внешняя скорость среды; не выдаётся за силу Hero.", color: HERO_DEBUG_COLORS.motionEnvironment, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
    { key: "total", label: "Total velocity", description: "Итоговая XYZ-скорость Hero; это velocity, не applied force.", color: HERO_DEBUG_COLORS.motionTotal, channelKey: "motion_cruise", unit: "world_units_per_s", group: "cruise" },
];

const PHASE_META = [
    ["phase_start", "Start phase", HERO_DEBUG_COLORS.motionStart, "motion_start", 0],
    ["phase_jump", "Jump phase", HERO_DEBUG_COLORS.motionJump, "motion_jump", 1],
    ["phase_air_lift", "Air Lift phase", HERO_DEBUG_COLORS.motionJumpCamera, "motion_jump", 2],
    ["phase_dive", "Dive phase", HERO_DEBUG_COLORS.motionDive, "motion_dive", 3],
    ["phase_glide", "Glide weight", HERO_DEBUG_COLORS.motionGlide, "motion_glide", 4],
    ["phase_boost", "Boost phase", HERO_DEBUG_COLORS.motionBoost, "motion_boost", 5],
    ["phase_state_age", "State age", HERO_DEBUG_COLORS.motionStateAge, "motion_cruise", 6],
] as const;

const AXIS_DEFINITIONS = [
    ["actor_axis_forward", "Actor forward", HERO_DEBUG_COLORS.axisZ, new Vector3(0, 0, 1)],
    ["actor_axis_right", "Actor right", HERO_DEBUG_COLORS.axisX, new Vector3(1, 0, 0)],
    ["actor_axis_up", "Actor up", HERO_DEBUG_COLORS.axisY, new Vector3(0, 1, 0)],
] as const;

export const HERO_MOTION_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: "hero_motion",
    accent: HERO_DEBUG_COLORS.motionTotal,
    items: [
        ...VECTOR_DEFINITIONS.map((item) => ({
            key: item.key,
            kind: "vector" as const,
            space: "WORLD" as const,
            anchor: { kind: "owner_origin" as const },
            unit: item.unit,
            color: item.color,
            cost: "free" as const,
            label: item.label,
            description: item.description,
            owner: "hero_motion",
            channelKey: item.channelKey,
            emphasis: item.key === "total" ? 1.25 : 1,
            axisDecomposition: item.key === "applied" ? "owner_yaw" as const : undefined,
        })),
        ...PHASE_META.map(([key, label, color, channelKey, slot]) => ({
            key,
            kind: "phase" as const,
            space: "CAMERA_BILLBOARD" as const,
            anchor: { kind: "screen_stack" as const, slot },
            unit: "normalized" as const,
            color,
            cost: "free" as const,
            label,
            description: "Фактический runtime-прогресс фазы Hero.",
            owner: "hero_motion",
            channelKey,
        })),
        {
            key: "landing_height",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 7 },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: HERO_DEBUG_COLORS.motionLanding,
            cost: "free",
            label: "Landing height",
            description: "Высота относительно окна Landing и активность assist.",
            owner: "hero_motion",
            channelKey: "motion_landing",
        },
        {
            key: "pose_speed",
            kind: "scalar",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: HERO_DEBUG_COLORS.motionPoseGauge,
            cost: "free",
            label: "Pose speed",
            description: "Порог скорости procedural pose.",
            owner: "hero_motion",
            channelKey: "motion_pose",
        },
        {
            key: "agility",
            kind: "scalar",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: HERO_DEBUG_COLORS.motionAgility,
            cost: "free",
            label: "Agility",
            description: "Runtime response манёвренности и её пороги скорости.",
            owner: "hero_motion",
            channelKey: "motion_cruise",
        },
        {
            key: "turn_rate",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 8 },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: HERO_DEBUG_COLORS.motionTurnRate,
            cost: "cheap",
            label: "Turn rate",
            description: "Сглаженная скорость смены курса applied velocity.",
            owner: "hero_motion",
            channelKey: "motion_cruise",
        },
        {
            key: "accel",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 9 },
            unit: "signed_normalized",
            range: { min: -1, max: 1 },
            color: HERO_DEBUG_COLORS.motionAccel,
            cost: "cheap",
            label: "Acceleration",
            description: "Сглаженное продольное ускорение Hero со знаком.",
            owner: "hero_motion",
            channelKey: "motion_cruise",
        },
        {
            key: "turn_yaw",
            kind: "angle",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "radians",
            color: HERO_DEBUG_COLORS.motionTurnArc,
            cost: "cheap",
            label: "Turn arc",
            description: "Signed yaw-error между курсом и desired-направлением.",
            owner: "hero_motion",
            channelKey: "motion_cruise",
        },
        {
            key: "pose_pitch_arc",
            kind: "angle",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "radians",
            color: HERO_DEBUG_COLORS.motionPitchArc,
            cost: "free",
            label: "Pitch arc",
            description: "Текущий и целевой pitch в вертикальной плоскости курса.",
            owner: "hero_motion",
            channelKey: "motion_pose",
        },
        {
            key: "pose_bank_arc",
            kind: "angle",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "radians",
            color: HERO_DEBUG_COLORS.motionBankArc,
            cost: "free",
            label: "Bank arc",
            description: "Текущий bank внутри лимита z_turn_roll.",
            owner: "hero_motion",
            channelKey: "motion_pose",
        },
        ...AXIS_DEFINITIONS.map(([key, label, color]) => ({
            key,
            kind: "vector" as const,
            space: "OWNER_LOCAL" as const,
            anchor: { kind: "owner_origin" as const },
            unit: "normalized" as const,
            color,
            cost: "free" as const,
            label,
            description: "Ось полного базиса yaw/pitch/bank Hero.",
            owner: "hero_motion",
            channelKey: "motion_pose",
        })),
    ],
};

export const HERO_MOTION_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: HERO_MOTION_GIZMO_META.ownerId,
    entries: HERO_MOTION_GIZMO_META.items.map((item) => ({
        field: `hero_motion.runtime.${item.key}`,
        consumer: "HeroMotionDebugGizmoAdapter.getSnapshot",
        datum: item.key,
        backend: "gizmo",
        status: "active",
        note: "Read-only runtime projection; production solver is authoritative.",
    })),
};

type MutableVectorEntry = {
    key: string;
    visible: boolean;
    datum: DebugVectorDatum & { progress: number };
    definition: VectorDefinition | null;
};

type MutablePhaseEntry = {
    key: string;
    visible: boolean;
    datum: DebugPhaseDatum;
};

type MutableScalarEntry = {
    key: string;
    visible: boolean;
    datum: DebugScalarDatum;
};

type MutableAngleEntry = {
    key: string;
    visible: boolean;
    datum: DebugAngleDatum;
};

export type HeroMotionDebugGizmoAdapterOptions = {
    readonly motion: HeroMotion;
    readonly origin: Vector3;
    readonly config: HeroMotionConfig;
};

/** Read-only, allocation-free per-frame adapter between HeroMotion and DebugGizmoHost. */
export class HeroMotionDebugGizmoAdapter {
    readonly provider: DebugGizmoOwnerProvider;

    private readonly _motion: HeroMotion;
    private readonly _originSource: Vector3;
    private readonly _config: HeroMotionConfig;
    private readonly _origin = new Vector3();
    private readonly _orientation = new Quaternion();
    private readonly _orientationEuler = new Euler(0, 0, 0, "YXZ");
    private readonly _data: DebugGizmoSnapshot[] = [];
    private readonly _vectors: MutableVectorEntry[] = [];
    private readonly _phases: MutablePhaseEntry[] = [];
    private readonly _axes: MutableVectorEntry[] = [];
    private readonly _landing = this._createScalar("landing_height");
    private readonly _poseSpeed = this._createScalar("pose_speed");
    private readonly _agility = this._createScalar("agility");
    private readonly _turnRate = this._createScalar("turn_rate");
    private readonly _accel = this._createScalar("accel");
    private readonly _turn = this._createAngle("turn_yaw", "yaw");
    private readonly _pitch = this._createAngle("pose_pitch_arc", "pitch");
    private readonly _bank = this._createAngle("pose_bank_arc", "bank");
    private readonly _snapshot: DebugGizmoOwnerSnapshot;
    private _hostAttached = false;

    constructor(options: HeroMotionDebugGizmoAdapterOptions) {
        this._motion = options.motion;
        this._originSource = options.origin;
        this._config = options.config;

        const byKey = new Map<string, HeroMotionDebugVector>();
        const sourceVectors = this._motion.getMotionDebugVectorList();
        for (let i = 0; i < sourceVectors.length; i++) byKey.set(sourceVectors[i].key, sourceVectors[i]);
        for (let i = 0; i < VECTOR_DEFINITIONS.length; i++) {
            const definition = VECTOR_DEFINITIONS[i];
            const source = byKey.get(definition.key);
            if (!source) continue;
            const entry = this._createVector(definition.key, source.vector, definition);
            this._vectors.push(entry);
            this._data.push(entry);
        }

        for (let i = 0; i < PHASE_META.length; i++) {
            const entry = this._createPhase(PHASE_META[i][0]);
            this._phases.push(entry);
            this._data.push(entry);
        }
        this._data.push(
            this._landing,
            this._poseSpeed,
            this._agility,
            this._turnRate,
            this._accel,
            this._turn,
            this._pitch,
            this._bank,
        );
        for (let i = 0; i < AXIS_DEFINITIONS.length; i++) {
            const definition = AXIS_DEFINITIONS[i];
            const entry = this._createVector(definition[0], definition[3], null);
            this._axes.push(entry);
            this._data.push(entry);
        }

        this._snapshot = {
            ownerId: HERO_MOTION_GIZMO_META.ownerId,
            origin: this._origin,
            yaw: 0,
            orientation: this._orientation,
            surfaceNormal: this._motion.surfaceNormal,
            data: this._data,
        };
        this.provider = {
            setMeta: HERO_MOTION_GIZMO_META,
            channels: createDebugGizmoChannelSource(this._config.debug as unknown as Record<string, unknown>),
            isEnabled: () => this._config.debug.motion === true,
            getSnapshot: () => this.getSnapshot(),
        };
    }

    setHostAttached(attached: boolean) {
        this._hostAttached = attached;
    }

    isHostAttached() {
        return this._hostAttached;
    }

    getSnapshot() {
        const gauge = this._motion.getMotionDebugGaugeState();
        const progress = this._motion.getMotionDebugVectorProgress();
        const debug = this._config.debug;
        this._origin.copy(this._originSource);
        this._orientationEuler.set(
            this._motion.modelPose.pitch,
            this._motion.modelPose.yaw,
            this._motion.modelPose.bank,
            "YXZ",
        );
        this._orientation.setFromEuler(this._orientationEuler);
        (this._snapshot as { yaw: number }).yaw = this._motion.modelPose.yaw;

        for (let i = 0; i < this._vectors.length; i++) {
            const entry = this._vectors[i];
            const definition = entry.definition!;
            entry.visible = entry.datum.value.x * entry.datum.value.x
                + entry.datum.value.y * entry.datum.value.y
                + entry.datum.value.z * entry.datum.value.z > 0.0000001;
            if (definition.key === "jump") entry.visible = entry.visible && debug.motion_jump_channels.jump !== false;
            if (definition.key === "jump_camera") entry.visible = entry.visible && debug.motion_jump_channels.jump_camera !== false;
            entry.datum.progress = definition.key === "start" ? progress.start
                : definition.key === "jump" ? progress.jump
                    : definition.key === "jump_camera" ? progress.jump_camera
                        : definition.key === "glide" ? progress.glide
                            : definition.key === "dive" ? progress.dive
                                : 1;
        }

        this._syncPhase(0, gauge.start_k, gauge.start_k > 0.001, debug.motion_start !== false);
        this._syncPhase(1, gauge.jump_k, gauge.jump_k > 0.001, debug.motion_jump !== false);
        this._syncPhase(2, gauge.air_lift_k, gauge.air_lift_k > 0.001, debug.motion_jump !== false);
        this._syncPhase(3, gauge.dive_k, gauge.dive_active, debug.motion_dive !== false);
        this._syncPhase(4, gauge.glide_w, gauge.glide_w > 0.001, debug.motion_glide !== false);
        this._syncPhase(5, gauge.boost_fill, gauge.boost_active, debug.motion_boost !== false);
        this._syncPhase(6, gauge.state_age_t, true, debug.motion_cruise !== false);

        this._syncScalar(this._landing, gauge.land_marker, gauge.land_fill, gauge.land_ticks, debug.motion_landing !== false);
        (this._landing.datum as { target: number | null }).target = null;
        this._syncScalar(this._poseSpeed, gauge.pose_speed_marker, gauge.pose_speed_k, gauge.pose_ticks, debug.motion_pose !== false);
        this._syncScalar(this._agility, gauge.agility_marker, gauge.agility_k, gauge.agility_ticks, debug.motion_cruise !== false);
        this._syncScalar(this._turnRate, gauge.turn_rate_k, gauge.turn_rate_k, undefined, debug.motion_cruise !== false);
        this._syncScalar(this._accel, (gauge.accel_marker - 0.5) * 2, gauge.accel_k, undefined, debug.motion_cruise !== false);

        this._syncAngle(this._turn, gauge.turn_error_rad, -Math.PI * 0.5, Math.PI * 0.5, null, gauge.turn_valid && debug.motion_cruise !== false);
        const vertical = this._config.animation.vertical_pose;
        this._syncAngle(
            this._pitch,
            -gauge.pose_pitch,
            -Math.max(0.05, Number(vertical.x_down) || 0),
            Math.max(0.05, -(Number(vertical.x_up) || 0)),
            -gauge.pose_pitch_target,
            debug.motion_pose !== false,
        );
        const bankLimit = Math.max(0.2, Number(this._config.animation.z_turn_roll) || 0);
        this._syncAngle(this._bank, gauge.pose_bank, -bankLimit, bankLimit, null, debug.motion_pose !== false);
        for (let i = 0; i < this._axes.length; i++) this._axes[i].visible = debug.motion_pose !== false;
        return this._snapshot;
    }

    private _createVector(key: string, value: Vector3, definition: VectorDefinition | null): MutableVectorEntry {
        return { key, visible: false, datum: { kind: "vector", value, progress: 1 }, definition };
    }

    private _createPhase(key: string): MutablePhaseEntry {
        return { key, visible: false, datum: { kind: "phase", progress: 0, active: false } };
    }

    private _createScalar(key: string): MutableScalarEntry {
        const range = key === "accel" ? { min: -1, max: 1 } : { min: 0, max: 1 };
        return { key, visible: false, datum: { kind: "scalar", current: 0, response: 0, range, ticks: [] } };
    }

    private _createAngle(key: string, plane: "yaw" | "pitch" | "bank"): MutableAngleEntry {
        return { key, visible: false, datum: { kind: "angle", value: 0, window: { min: -1, max: 1 }, plane, target: null, ticks: [] } };
    }

    private _syncPhase(index: number, value: number, active: boolean, channelVisible: boolean) {
        const entry = this._phases[index];
        entry.visible = this._config.debug.motion_gauges !== false && channelVisible;
        (entry.datum as { progress: number; active: boolean }).progress = Math.max(0, Math.min(1, value));
        (entry.datum as { progress: number; active: boolean }).active = active;
    }

    private _syncScalar(
        entry: MutableScalarEntry,
        current: number,
        response: number,
        ticks: readonly number[] | undefined,
        visible: boolean,
    ) {
        entry.visible = visible;
        (entry.datum as { current: number; response: number; ticks: readonly number[] }).current = current;
        (entry.datum as { current: number; response: number; ticks: readonly number[] }).response = response;
        (entry.datum as { current: number; response: number; ticks: readonly number[] }).ticks = ticks ?? [];
    }

    private _syncAngle(
        entry: MutableAngleEntry,
        value: number,
        min: number,
        max: number,
        target: number | null,
        visible: boolean,
    ) {
        entry.visible = visible;
        (entry.datum as { value: number }).value = value;
        (entry.datum.window as { min: number; max: number }).min = min;
        (entry.datum.window as { min: number; max: number }).max = max;
        (entry.datum as { target: number | null }).target = target;
    }
}
