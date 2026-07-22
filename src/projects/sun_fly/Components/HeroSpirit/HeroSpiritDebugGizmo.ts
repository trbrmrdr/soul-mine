import { Vector3 } from "three";

import type {
    DebugBoundsDatum,
    DebugCountDatum,
    DebugCoverageLedger,
    DebugGizmoMeta,
    DebugGizmoOwnerSnapshot,
    DebugGizmoSetMeta,
    DebugGizmoSnapshot,
    DebugIntervalDatum,
    DebugPathDatum,
    DebugPhaseDatum,
    DebugPointDatum,
    DebugScalarDatum,
    DebugVectorDatum,
} from "../../../../base/debug/DebugGizmoContracts";
import { clampDebug01 } from "../../../../base/debug/DebugGizmoContracts";
import type { DebugGizmoOwnerProvider } from "../../../../base/debug/DebugGizmoHost";
import type { HeroSpiritConfig } from "./HeroSpiritConfig";
import { HERO_SPIRIT_DEBUG_COLORS } from "./HeroSpiritDebugColors";

const OWNER_ID = "hero_spirit";

const COMMON_ITEMS: readonly DebugGizmoMeta[] = [
    {
        key: "activation_phase",
        kind: "phase",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 0 },
        unit: "normalized",
        color: HERO_SPIRIT_DEBUG_COLORS.emission,
        cost: "free",
        label: "Activation phase",
        description: "Сырая временная activation-envelope; заполнение после MotionCurve передаётся отдельно без двойного easing.",
        owner: OWNER_ID,
    },
    {
        key: "emission_strength",
        kind: "scalar",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 1 },
        unit: "normalized",
        range: { min: 0, max: 1 },
        color: HERO_SPIRIT_DEBUG_COLORS.emission,
        cost: "free",
        label: "Emission strength",
        description: "Фактическая доля GPU-пула, которой разрешены новые рождения после flight/speed gate и activation curve.",
        owner: OWNER_ID,
    },
    {
        key: "activation_speed_window",
        kind: "interval",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 2 },
        unit: "world_units_per_s",
        color: HERO_SPIRIT_DEBUG_COLORS.activationSpeed,
        cost: "free",
        label: "Activation speed",
        description: "Canonical speed_range с текущей выбранной XYZ-скоростью и её runtime response.",
        owner: OWNER_ID,
    },
    {
        key: "tail_visibility",
        kind: "scalar",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 3 },
        unit: "normalized",
        range: { min: 0, max: 1 },
        color: HERO_SPIRIT_DEBUG_COLORS.tailVisibility,
        cost: "free",
        label: "Tail visibility",
        description: "Общая visibility-envelope Finish at landing, не lifetime отдельной GPU-частицы.",
        owner: OWNER_ID,
    },
    {
        key: "particle_pool_allocation",
        kind: "count",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 4 },
        unit: "count",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceBudget,
        cost: "free",
        label: "Pool allocation",
        description: "Число реально выделенных GPU-слотов против выбранной capacity; это не оценка живых texel.",
        owner: OWNER_ID,
    },
    {
        key: "emitter_velocity",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units_per_s",
        color: HERO_SPIRIT_DEBUG_COLORS.activationSpeed,
        cost: "free",
        label: "Emitter velocity",
        description: "Фактическая world-space скорость emitter между завершёнными кадрами, с teleport guard.",
        owner: OWNER_ID,
        axisDecomposition: "world",
    },
    {
        key: "release_velocity",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units_per_s",
        color: HERO_SPIRIT_DEBUG_COLORS.releaseVelocity,
        cost: "free",
        label: "Release velocity",
        description: "Текущий release-flow input шейдера; Legacy затем применяет influence/inherit и отдельный released drift.",
        owner: OWNER_ID,
    },
    {
        key: "world_shift",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units",
        color: HERO_SPIRIT_DEBUG_COLORS.worldShift,
        cost: "free",
        label: "World shift",
        description: "Точная frame delta WorldField, используемая world-anchored режимами; это смещение, не velocity.",
        owner: OWNER_ID,
    },
    {
        key: "trail_path",
        kind: "path",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units",
        color: HERO_SPIRIT_DEBUG_COLORS.trailPath,
        cost: "cheap",
        label: "Trail guide",
        description: "Четыре production control points текущей возрастной Trail-направляющей.",
        owner: OWNER_ID,
    },
    {
        key: "solver_handoff_phase",
        kind: "phase",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 5 },
        unit: "normalized",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceRelease,
        cost: "free",
        label: "Flow handoff",
        description: "Фаза handoff только для авторитетно выбранной GPU-частицы; без такого источника скрыта, CPU-аппроксимация запрещена.",
        owner: OWNER_ID,
    },
];

const EMITTER_ITEMS: readonly DebugGizmoMeta[] = [
    {
        key: "emitter_point",
        kind: "point",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units",
        color: HERO_SPIRIT_DEBUG_COLORS.emitter,
        cost: "free",
        label: "Emitter",
        description: "Текущая world-space точка Legacy fallback-emitter.",
        owner: OWNER_ID,
        emphasis: 1.2,
    },
    {
        key: "emitter_spawn_bounds",
        kind: "bounds",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units",
        color: HERO_SPIRIT_DEBUG_COLORS.emitterBounds,
        cost: "free",
        label: "Solver radius",
        description: "Canonical simulator.radius в world-space после масштаба владельца; фактическое начальное распределение использует этот же solver scale.",
        owner: OWNER_ID,
        legendShape: "volume",
    },
];

const SURFACE_ITEMS: readonly DebugGizmoMeta[] = [
    {
        key: "surface_anchor",
        kind: "point",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceAnchor,
        cost: "cheap",
        label: "Surface anchor",
        description: "Один детерминированный representative anchor из уже обновлённого production surface atlas.",
        owner: OWNER_ID,
    },
    {
        key: "surface_normal",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "normalized",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceNormal,
        cost: "cheap",
        label: "Surface normal",
        description: "World-space нормаль representative пера или участка поверхности.",
        owner: OWNER_ID,
    },
    {
        key: "surface_tangent",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "normalized",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceTangent,
        cost: "cheap",
        label: "Surface tangent",
        description: "World-space tangent representative anchor, ориентированный по текущему release-flow.",
        owner: OWNER_ID,
    },
    {
        key: "surface_release",
        kind: "vector",
        space: "WORLD",
        anchor: { kind: "world_point" },
        unit: "world_units_per_s",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceRelease,
        cost: "cheap",
        label: "Surface release",
        description: "World-space release-flow input шейдера в точке representative surface anchor.",
        owner: OWNER_ID,
    },
    {
        key: "surface_anchor_budget",
        kind: "count",
        space: "CAMERA_BILLBOARD",
        anchor: { kind: "screen_stack", slot: 6 },
        unit: "count",
        color: HERO_SPIRIT_DEBUG_COLORS.surfaceBudget,
        cost: "free",
        label: "Surface anchors",
        description: "Число валидных cached surface anchors против canonical coverage_samples.",
        owner: OWNER_ID,
    },
];

const addChannel = (
    items: readonly DebugGizmoMeta[],
    channelKey: "activation" | "motion" | "emitter" | "surface",
): DebugGizmoMeta[] => items.map((item) => ({ ...item, channelKey }));

const ACTIVATION_ITEMS = addChannel(COMMON_ITEMS.filter((item) => (
    item.key === "activation_phase"
    || item.key === "emission_strength"
    || item.key === "activation_speed_window"
    || item.key === "tail_visibility"
)), "activation");
const MOTION_ITEMS = addChannel(COMMON_ITEMS.filter((item) => (
    item.key === "emitter_velocity"
    || item.key === "release_velocity"
    || item.key === "world_shift"
    || item.key === "trail_path"
)), "motion");
const POOL_ITEMS = COMMON_ITEMS.filter((item) => item.key === "particle_pool_allocation");
const HANDOFF_ITEMS = addChannel(
    COMMON_ITEMS.filter((item) => item.key === "solver_handoff_phase"),
    "surface",
);
const EMITTER_CHANNEL_ITEMS = addChannel(EMITTER_ITEMS, "emitter");
const SURFACE_CHANNEL_ITEMS = addChannel(SURFACE_ITEMS, "surface");

/** Поднабор для локальной Legacy Emitter D-легенды. */
export const HERO_SPIRIT_EMITTER_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: `${OWNER_ID}_emitter`,
    accent: HERO_SPIRIT_DEBUG_COLORS.accent,
    items: [...EMITTER_CHANNEL_ITEMS, ...POOL_ITEMS],
};

/** Поднабор для локальной Surface Dissolve D-легенды. */
export const HERO_SPIRIT_SURFACE_FLOW_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: `${OWNER_ID}_surface_flow`,
    accent: HERO_SPIRIT_DEBUG_COLORS.accent,
    items: [...SURFACE_CHANNEL_ITEMS, ...POOL_ITEMS, ...HANDOFF_ITEMS],
};

/** Activation владеет только временной огибающей и speed-gate. */
export const HERO_SPIRIT_ACTIVATION_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: `${OWNER_ID}_activation`,
    accent: HERO_SPIRIT_DEBUG_COLORS.accent,
    items: ACTIVATION_ITEMS,
};

/** Motion Sync владеет world-space векторами переноса и production Trail guide. */
export const HERO_SPIRIT_MOTION_SYNC_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: `${OWNER_ID}_motion_sync`,
    accent: HERO_SPIRIT_DEBUG_COLORS.accent,
    items: MOTION_ITEMS,
};

/** Полный набор одного provider-а HeroSpirit для общего DebugGizmoHost. */
export const HERO_SPIRIT_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: OWNER_ID,
    accent: HERO_SPIRIT_DEBUG_COLORS.accent,
    items: [
        ...EMITTER_CHANNEL_ITEMS,
        ...SURFACE_CHANNEL_ITEMS,
        ...ACTIVATION_ITEMS,
        ...MOTION_ITEMS,
        ...POOL_ITEMS,
        ...HANDOFF_ITEMS,
    ],
};

export const HERO_SPIRIT_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: OWNER_ID,
    entries: HERO_SPIRIT_GIZMO_META.items.map((item) => ({
        field: `hero_spirit.debug.${item.key}`,
        consumer: "HeroSpiritDebugGizmoAdapter.getSnapshot",
        datum: item.key,
        backend: "gizmo",
        status: item.key === "solver_handoff_phase" ? "dependent" : "active",
        note: item.key === "solver_handoff_phase"
            ? "Публикуется только при наличии авторитетной выбранной GPU-фазы; без неё datum остаётся hidden."
            : "Read-only projection production state; debug не изменяет симуляцию.",
    })),
};

export type HeroSpiritDebugCaptureRequest = {
    /** Activation D включён. */
    activation: boolean;
    /** Motion Sync D включён. */
    motion: boolean;
    /** Legacy Point D включён и текущий режим действительно Legacy. */
    emitter: boolean;
    /** Surface D включён и текущий режим действительно Surface Dissolve. */
    surface: boolean;
    /** Жёсткий бюджет дополнительных surface samples общего gizmo. */
    surfaceSampleBudget: 1;
};

/**
 * Переиспользуемый output узкого runtime-hook. Все координаты и направления WORLD.
 * Владелец заполняет только уже рассчитанные production-значения; GPU readback и
 * реконструкция индивидуальной particle-state здесь запрещены.
 */
export type HeroSpiritDebugFrame = {
    readonly emitterWorld: Vector3;
    emitterRadiusWorld: number;
    readonly emitterVelocityWorld: Vector3;
    readonly releaseVelocityWorld: Vector3;
    readonly worldShiftWorld: Vector3;
    activationActive: boolean;
    activationProgress: number;
    activationEased: number;
    activationSpeed: number;
    activationSpeedResponse: number;
    emissionStrength: number;
    tailVisibility: number;
    poolAllocatedCount: number;
    poolCapacity: number;
    trailPathValid: boolean;
    readonly trailPathWorld: readonly [Vector3, Vector3, Vector3, Vector3];
    surfaceValid: boolean;
    readonly surfaceAnchorWorld: Vector3;
    readonly surfaceNormalWorld: Vector3;
    readonly surfaceTangentWorld: Vector3;
    readonly surfaceReleaseWorld: Vector3;
    surfaceAnchorCount: number;
    /**
     * Опциональная авторитетная фаза выбранной GPU-частицы. Текущий HeroSpirit
     * её на CPU не хранит; source обязан оставить false вместо аппроксимации.
     */
    solverHandoffValid: boolean;
    solverHandoffActive: boolean;
    solverHandoffProgress: number;
    solverHandoffElapsed: number;
    solverHandoffDuration: number;
};

export type HeroSpiritDebugFrameCapture = (
    target: HeroSpiritDebugFrame,
    request: HeroSpiritDebugCaptureRequest,
) => boolean;

export type HeroSpiritDebugGizmoAdapterOptions = {
    readonly config: HeroSpiritConfig;
    readonly captureFrame: HeroSpiritDebugFrameCapture;
    /** Legacy geometry подавляется только после фактической регистрации provider-а. */
    readonly onHostAttached?: (attached: boolean) => void;
};

type MutableSnapshot<T> = {
    key: string;
    visible: boolean;
    datum: T;
};

function createFrame(): HeroSpiritDebugFrame {
    return {
        emitterWorld: new Vector3(),
        emitterRadiusWorld: 0,
        emitterVelocityWorld: new Vector3(),
        releaseVelocityWorld: new Vector3(),
        worldShiftWorld: new Vector3(),
        activationActive: false,
        activationProgress: 0,
        activationEased: 0,
        activationSpeed: 0,
        activationSpeedResponse: 0,
        emissionStrength: 0,
        tailVisibility: 1,
        poolAllocatedCount: 0,
        poolCapacity: 0,
        trailPathValid: false,
        trailPathWorld: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
        surfaceValid: false,
        surfaceAnchorWorld: new Vector3(),
        surfaceNormalWorld: new Vector3(),
        surfaceTangentWorld: new Vector3(),
        surfaceReleaseWorld: new Vector3(),
        surfaceAnchorCount: 0,
        solverHandoffValid: false,
        solverHandoffActive: false,
        solverHandoffProgress: 0,
        solverHandoffElapsed: 0,
        solverHandoffDuration: 0,
    };
}

function hasVector(value: Vector3) {
    return Number.isFinite(value.x)
        && Number.isFinite(value.y)
        && Number.isFinite(value.z)
        && value.lengthSq() > 0.00000001;
}

/** Allocation-free read-only bridge from HeroSpirit runtime to DebugGizmoHost. */
export class HeroSpiritDebugGizmoAdapter {
    readonly provider: DebugGizmoOwnerProvider;

    private readonly _config: HeroSpiritConfig;
    private readonly _captureFrame: HeroSpiritDebugFrameCapture;
    private readonly _onHostAttached: ((attached: boolean) => void) | null;
    private readonly _request: HeroSpiritDebugCaptureRequest = {
        activation: false,
        motion: false,
        emitter: false,
        surface: false,
        surfaceSampleBudget: 1,
    };
    private readonly _frame = createFrame();
    private readonly _emitterPoint: MutableSnapshot<DebugPointDatum>;
    private readonly _emitterBounds: MutableSnapshot<DebugBoundsDatum>;
    private readonly _activation: MutableSnapshot<DebugPhaseDatum>;
    private readonly _emission: MutableSnapshot<DebugScalarDatum>;
    private readonly _activationSpeed: MutableSnapshot<DebugIntervalDatum>;
    private readonly _tailVisibility: MutableSnapshot<DebugScalarDatum>;
    private readonly _pool: MutableSnapshot<DebugCountDatum>;
    private readonly _emitterVelocity: MutableSnapshot<DebugVectorDatum>;
    private readonly _releaseVelocity: MutableSnapshot<DebugVectorDatum>;
    private readonly _worldShift: MutableSnapshot<DebugVectorDatum>;
    private readonly _trailPath: MutableSnapshot<DebugPathDatum>;
    private readonly _handoff: MutableSnapshot<DebugPhaseDatum>;
    private readonly _surfaceAnchor: MutableSnapshot<DebugPointDatum>;
    private readonly _surfaceNormal: MutableSnapshot<DebugVectorDatum>;
    private readonly _surfaceTangent: MutableSnapshot<DebugVectorDatum>;
    private readonly _surfaceRelease: MutableSnapshot<DebugVectorDatum>;
    private readonly _surfaceBudget: MutableSnapshot<DebugCountDatum>;
    private readonly _data: DebugGizmoSnapshot[];
    private readonly _snapshot: DebugGizmoOwnerSnapshot;
    private _hostAttached = false;

    constructor(options: HeroSpiritDebugGizmoAdapterOptions) {
        this._config = options.config;
        this._captureFrame = options.captureFrame;
        this._onHostAttached = options.onHostAttached ?? null;
        const frame = this._frame;
        this._emitterPoint = {
            key: "emitter_point",
            visible: false,
            datum: { kind: "point", position: frame.emitterWorld },
        };
        this._emitterBounds = {
            key: "emitter_spawn_bounds",
            visible: false,
            datum: {
                kind: "bounds",
                center: frame.emitterWorld,
                extents: new Vector3(),
                shape: "sphere",
            },
        };
        this._activation = {
            key: "activation_phase",
            visible: false,
            datum: { kind: "phase", progress: 0, eased: 0, active: false },
        };
        this._emission = {
            key: "emission_strength",
            visible: false,
            datum: { kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 } },
        };
        this._activationSpeed = {
            key: "activation_speed_window",
            visible: false,
            datum: {
                kind: "interval",
                range: this._config.activation.speed_range,
                current: 0,
                response: 0,
            },
        };
        this._tailVisibility = {
            key: "tail_visibility",
            visible: false,
            datum: { kind: "scalar", current: 1, response: 1, range: { min: 0, max: 1 } },
        };
        this._pool = {
            key: "particle_pool_allocation",
            visible: false,
            datum: { kind: "count", current: 0, capacity: 0 },
        };
        this._emitterVelocity = {
            key: "emitter_velocity",
            visible: false,
            datum: { kind: "vector", value: frame.emitterVelocityWorld, origin: frame.emitterWorld },
        };
        this._releaseVelocity = {
            key: "release_velocity",
            visible: false,
            datum: { kind: "vector", value: frame.releaseVelocityWorld, origin: frame.emitterWorld },
        };
        this._worldShift = {
            key: "world_shift",
            visible: false,
            datum: { kind: "vector", value: frame.worldShiftWorld, origin: frame.emitterWorld },
        };
        this._trailPath = {
            key: "trail_path",
            visible: false,
            datum: { kind: "path", form: "polyline", points: frame.trailPathWorld },
        };
        this._handoff = {
            key: "solver_handoff_phase",
            visible: false,
            datum: { kind: "phase", progress: 0, active: false, elapsed: 0, duration: 0 },
        };
        this._surfaceAnchor = {
            key: "surface_anchor",
            visible: false,
            datum: { kind: "point", position: frame.surfaceAnchorWorld },
        };
        this._surfaceNormal = {
            key: "surface_normal",
            visible: false,
            datum: { kind: "vector", value: frame.surfaceNormalWorld, origin: frame.surfaceAnchorWorld },
        };
        this._surfaceTangent = {
            key: "surface_tangent",
            visible: false,
            datum: { kind: "vector", value: frame.surfaceTangentWorld, origin: frame.surfaceAnchorWorld },
        };
        this._surfaceRelease = {
            key: "surface_release",
            visible: false,
            datum: { kind: "vector", value: frame.surfaceReleaseWorld, origin: frame.surfaceAnchorWorld },
        };
        this._surfaceBudget = {
            key: "surface_anchor_budget",
            visible: false,
            datum: { kind: "count", current: 0, capacity: 0 },
        };
        this._data = [
            this._emitterPoint,
            this._emitterBounds,
            this._surfaceAnchor,
            this._surfaceNormal,
            this._surfaceTangent,
            this._surfaceRelease,
            this._activation,
            this._emission,
            this._activationSpeed,
            this._tailVisibility,
            this._pool,
            this._emitterVelocity,
            this._releaseVelocity,
            this._worldShift,
            this._trailPath,
            this._handoff,
            this._surfaceBudget,
        ];
        this._snapshot = {
            ownerId: OWNER_ID,
            origin: frame.emitterWorld,
            data: this._data,
        };
        this.provider = {
            setMeta: HERO_SPIRIT_GIZMO_META,
            channels: {
                isEnabled: (channelKey) => this._isChannelEnabled(channelKey),
            },
            isEnabled: () => this._isEnabled(),
            getSnapshot: () => this.getSnapshot(),
        };
    }

    setHostAttached(attached: boolean) {
        const next = attached === true;
        if (this._hostAttached === next) return;
        this._hostAttached = next;
        this._onHostAttached?.(next);
    }

    isHostAttached() {
        return this._hostAttached;
    }

    getSnapshot(): DebugGizmoOwnerSnapshot | null {
        const config = this._config;
        const activation = config.enabled && config.activation.debug === true;
        const motion = config.enabled && config.motion_sync.debug === true;
        const emitter = config.enabled
            && config.mode !== "surface_dissolve"
            && config.emitter.debug === true;
        const surface = config.enabled
            && config.mode === "surface_dissolve"
            && config.surface_flow.debug === true;
        if (!activation && !motion && !emitter && !surface) return null;
        this._request.activation = activation;
        this._request.motion = motion;
        this._request.emitter = emitter;
        this._request.surface = surface;
        this._frame.trailPathValid = false;
        this._frame.surfaceValid = false;
        this._frame.solverHandoffValid = false;
        if (!this._captureFrame(this._frame, this._request)) return null;

        const frame = this._frame;
        const pool = emitter || surface;
        const emitterRadius = Number(frame.emitterRadiusWorld);
        this._emitterPoint.visible = emitter;
        this._emitterBounds.visible = emitter && Number.isFinite(emitterRadius) && emitterRadius > 0;
        (this._emitterBounds.datum.extents as Vector3).setScalar(Math.max(0, emitterRadius || 0));

        this._activation.visible = activation;
        (this._activation.datum as {
            progress: number;
            eased: number;
            active: boolean;
        }).progress = clampDebug01(frame.activationProgress);
        (this._activation.datum as { eased: number }).eased = clampDebug01(frame.activationEased);
        (this._activation.datum as { active: boolean }).active = frame.activationActive === true;

        this._emission.visible = activation;
        (this._emission.datum as { current: number; response: number }).current = clampDebug01(frame.emissionStrength);
        (this._emission.datum as { response: number }).response = clampDebug01(frame.emissionStrength);
        this._activationSpeed.visible = activation && config.activation.mode === "flight_speed";
        (this._activationSpeed.datum as { current: number; response: number }).current = Math.max(0, Number(frame.activationSpeed) || 0);
        (this._activationSpeed.datum as { response: number }).response = clampDebug01(frame.activationSpeedResponse);
        this._tailVisibility.visible = activation && config.activation.mode !== "flight";
        (this._tailVisibility.datum as { current: number; response: number }).current = clampDebug01(frame.tailVisibility);
        (this._tailVisibility.datum as { response: number }).response = clampDebug01(frame.tailVisibility);

        this._pool.visible = pool && frame.poolCapacity > 0;
        (this._pool.datum as { current: number; capacity: number }).current = Math.max(0, Math.floor(frame.poolAllocatedCount));
        (this._pool.datum as { capacity: number }).capacity = Math.max(0, Math.floor(frame.poolCapacity));
        this._emitterVelocity.visible = motion && hasVector(frame.emitterVelocityWorld);
        this._releaseVelocity.visible = motion && hasVector(frame.releaseVelocityWorld);
        this._worldShift.visible = motion && hasVector(frame.worldShiftWorld);
        this._trailPath.visible = motion && frame.trailPathValid === true;

        this._surfaceAnchor.visible = surface && frame.surfaceValid === true;
        this._surfaceNormal.visible = this._surfaceAnchor.visible && hasVector(frame.surfaceNormalWorld);
        this._surfaceTangent.visible = this._surfaceAnchor.visible && hasVector(frame.surfaceTangentWorld);
        this._surfaceRelease.visible = this._surfaceAnchor.visible && hasVector(frame.surfaceReleaseWorld);
        this._surfaceBudget.visible = surface && config.surface_flow.coverage_samples > 0;
        (this._surfaceBudget.datum as { current: number; capacity: number }).current = Math.max(0, Math.floor(frame.surfaceAnchorCount));
        (this._surfaceBudget.datum as { capacity: number }).capacity = Math.max(
            0,
            Math.floor(config.surface_flow.coverage_samples),
        );

        this._handoff.visible = surface && frame.solverHandoffValid === true;
        (this._handoff.datum as {
            progress: number;
            active: boolean;
            elapsed: number;
            duration: number;
        }).progress = clampDebug01(frame.solverHandoffProgress);
        (this._handoff.datum as { active: boolean }).active = frame.solverHandoffActive === true;
        (this._handoff.datum as { elapsed: number }).elapsed = Math.max(0, Number(frame.solverHandoffElapsed) || 0);
        (this._handoff.datum as { duration: number }).duration = Math.max(0, Number(frame.solverHandoffDuration) || 0);
        return this._snapshot;
    }

    dispose() {
        this.setHostAttached(false);
    }

    private _isEnabled() {
        if (this._config.enabled !== true) return false;
        if (this._config.activation.debug === true || this._config.motion_sync.debug === true) return true;
        return this._config.mode === "surface_dissolve"
            ? this._config.surface_flow.debug === true
            : this._config.emitter.debug === true;
    }

    private _isChannelEnabled(channelKey: string) {
        if (channelKey === "activation") return this._config.activation.debug === true;
        if (channelKey === "motion") return this._config.motion_sync.debug === true;
        if (channelKey === "emitter") {
            return this._config.mode !== "surface_dissolve" && this._config.emitter.debug === true;
        }
        if (channelKey === "surface") {
            return this._config.mode === "surface_dissolve" && this._config.surface_flow.debug === true;
        }
        return true;
    }
}
