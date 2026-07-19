import { Vector3 } from "three";

import type {
    DebugBoundsDatum,
    DebugCoverageLedger,
    DebugGizmoOwnerSnapshot,
    DebugGizmoSetMeta,
    DebugGizmoSnapshot,
    DebugPhaseDatum,
    DebugPointDatum,
    DebugScalarDatum,
    DebugVectorDatum,
} from "../../../../base/debug/DebugGizmoContracts";
import type { DebugGizmoOwnerProvider } from "../../../../base/debug/DebugGizmoHost";
import type { GrassInteractionState } from "../Hero/Hero";
import type { WorldField } from "../WorldField/WorldField";
import type { GrassConfigRoot } from "./GrassConfig";
import { GRASS_INTERACTION_CONTACT_DEBUG_COLORS } from "./GrassGuiMeta";

export const GRASS_DEBUG_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: "grass",
    accent: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core,
    items: [
        {
            key: "ground_tile_records",
            kind: "count",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "count",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core,
            cost: "dense",
            backendHint: "world_layer_records",
            label: "Ground tiles",
            description: "Retained Near/Mid/Far Grass tiles; читаются через WorldLayerSnapshot.",
            owner: "grass",
        },
        {
            key: "ground_root_density",
            kind: "count",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "count",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.soft,
            cost: "dense",
            backendHint: "debug_map_dock",
            label: "Ground roots",
            description: "Плотное распределение roots/density остаётся map-backend, а не scene gizmo.",
            owner: "grass",
        },
        {
            key: "island_grass_records",
            kind: "count",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "count",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.reach,
            cost: "dense",
            backendHint: "world_layer_records",
            label: "Island Grass",
            description: "Grass-проекция IslandField records с внешним presence authority.",
            owner: "grass",
        },
        {
            key: "contact_point",
            kind: "point",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.contact,
            cost: "sampled",
            label: "Contact",
            description: "Фактическая проекция Hero contact на production WorldField surface.",
            owner: "grass_interaction",
        },
        {
            key: "contact_core_bounds",
            kind: "bounds",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core,
            cost: "sampled",
            label: "Core",
            description: "Полный contact footprint после Actor Profile и Grass limits.",
            owner: "grass_interaction",
        },
        {
            key: "contact_soft_bounds",
            kind: "bounds",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.soft,
            cost: "sampled",
            label: "Soft edge",
            description: "Внешняя граница contact footprint с softness.",
            owner: "grass_interaction",
        },
        {
            key: "contact_reach_bounds",
            kind: "bounds",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.reach,
            cost: "sampled",
            label: "Height reach",
            description: "Объём радиуса и высоты, в котором contact записывает pressure.",
            owner: "grass_interaction",
        },
        {
            key: "contact_forward",
            kind: "vector",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.forward,
            cost: "free",
            label: "Forward",
            description: "Направление Hero, которое записывается в trail.",
            owner: "grass_interaction",
        },
        {
            key: "contact_motion_front",
            kind: "vector",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.front,
            cost: "free",
            label: "Motion front",
            description: "Фактическое направление и длина predictive front = speed × front_fade.",
            owner: "grass_interaction",
        },
        {
            key: "height_response",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 0 },
            unit: "world_units",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.height,
            cost: "free",
            label: "Height response",
            description: "Высота низа Actor внутри grass react height и фактический response.",
            owner: "grass_interaction",
        },
        {
            key: "speed_response",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 1 },
            unit: "world_units_per_s",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.forward,
            cost: "free",
            label: "Speed response",
            description: "Скорость contact относительно speed_range и её smoothstep response.",
            owner: "grass_interaction",
        },
        {
            key: "stamp_pressure",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 2 },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure,
            cost: "free",
            label: "Stamp pressure",
            description: "Фактическая сила contact stamp и пороги pressure pulse.",
            owner: "grass_interaction",
        },
        {
            key: "contact_close_phase",
            kind: "phase",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 3 },
            unit: "normalized",
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure,
            cost: "free",
            label: "Close phase",
            description: "Возраст последнего реального contact относительно production close duration.",
            owner: "grass_interaction",
        },
    ],
};

export const GRASS_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: GRASS_DEBUG_GIZMO_META.ownerId,
    entries: [
        ["tree.camera_tiles.enabled", "ground_tile_records", "dense"],
        ["tree.camera_tiles.density_map", "ground_root_density", "map"],
        ["tree.island_surface.enabled", "island_grass_records", "dense"],
        ["tree.interaction.preview.contact_enabled", "contact_point", "gizmo"],
        ["tree.interaction.radius", "contact_core_bounds", "gizmo"],
        ["tree.interaction.softness", "contact_soft_bounds", "gizmo"],
        ["tree.interaction.react_height", "contact_reach_bounds", "gizmo"],
        ["runtime.contact.forward", "contact_forward", "gizmo"],
        ["tree.interaction.front_fade", "contact_motion_front", "gizmo"],
        ["runtime.contact.height_factor", "height_response", "gizmo"],
        ["tree.interaction.speed_range", "speed_response", "gizmo"],
        ["tree.interaction.pressure", "stamp_pressure", "gizmo"],
        ["tree.interaction.close", "contact_close_phase", "gizmo"],
    ].map(([field, datum, backend]) => ({
        field,
        consumer: "GrassDebugGizmoAdapter.getSnapshot",
        datum,
        backend: backend as "gizmo" | "map" | "dense",
        status: "active" as const,
        note: "Read-only projection; production Grass runtime remains authoritative.",
    })),
};

type InteractionDebugState = {
    speed: number;
    speed_blend: number;
    actor_bottom_h: number;
    resolved_radius: number;
    resolved_softness: number;
    grass_react_h: number;
    height_factor: number;
    stamp_force: number;
    front_len: number;
    front_dir_x: number;
    front_dir_z: number;
    contact_age: number;
    contact_close_k: number;
    contact_close_duration: number;
    contact_history_active: number;
};

type MutableEntry<T> = { key: string; visible: boolean; datum: T };

/** Allocation-stable sparse adapter; dense Grass data остаются в WorldLayer/map providers. */
export class GrassDebugGizmoAdapter {
    readonly provider: DebugGizmoOwnerProvider;

    private _worldField: WorldField | null = null;
    private _interaction: GrassInteractionState | null = null;
    private _debug: InteractionDebugState | null = null;
    private readonly _config: GrassConfigRoot;
    private readonly _onHostAttached: (attached: boolean) => void;
    private _hostAttached = false;
    private readonly _origin = new Vector3();
    private readonly _surfacePoint = new Vector3();
    private readonly _forward = new Vector3();
    private readonly _motion = new Vector3();
    private readonly _pressureTicks = [0, 1];
    private readonly _data: DebugGizmoSnapshot[] = [];
    private readonly _point = this._entry<DebugPointDatum>("contact_point", {
        kind: "point", position: this._surfacePoint, size: 0.08,
    });
    private readonly _core = this._entry<DebugBoundsDatum>("contact_core_bounds", {
        kind: "bounds", center: this._surfacePoint, extents: new Vector3(), shape: "cylinder",
    });
    private readonly _soft = this._entry<DebugBoundsDatum>("contact_soft_bounds", {
        kind: "bounds", center: this._surfacePoint, extents: new Vector3(), shape: "cylinder",
    });
    private readonly _reachCenter = new Vector3();
    private readonly _reach = this._entry<DebugBoundsDatum>("contact_reach_bounds", {
        kind: "bounds", center: this._reachCenter, extents: new Vector3(), shape: "cylinder",
    });
    private readonly _forwardEntry = this._entry<DebugVectorDatum>("contact_forward", {
        kind: "vector", value: this._forward, origin: this._surfacePoint,
    });
    private readonly _motionEntry = this._entry<DebugVectorDatum>("contact_motion_front", {
        kind: "vector", value: this._motion, origin: this._surfacePoint,
    });
    private readonly _height = this._entry<DebugScalarDatum>("height_response", {
        kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 },
    });
    private readonly _speed = this._entry<DebugScalarDatum>("speed_response", {
        kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 },
    });
    private readonly _pressure = this._entry<DebugScalarDatum>("stamp_pressure", {
        kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 }, ticks: this._pressureTicks,
    });
    private readonly _close = this._entry<DebugPhaseDatum>("contact_close_phase", {
        kind: "phase", progress: 0, active: false, elapsed: 0, duration: 0,
    });
    private readonly _snapshot: DebugGizmoOwnerSnapshot = {
        ownerId: GRASS_DEBUG_GIZMO_META.ownerId,
        origin: this._origin,
        surfacePoint: this._surfacePoint,
        surfaceNormal: { x: 0, y: 1, z: 0 },
        data: this._data,
    };

    constructor(config: GrassConfigRoot, onHostAttached: (attached: boolean) => void) {
        this._config = config;
        this._onHostAttached = onHostAttached;
        this._data.push(
            this._point,
            this._core,
            this._soft,
            this._reach,
            this._forwardEntry,
            this._motionEntry,
            this._height,
            this._speed,
            this._pressure,
            this._close,
        );
        this.provider = {
            setMeta: GRASS_DEBUG_GIZMO_META,
            isEnabled: () => this._config.tree.enabled !== false
                && this._config.tree.interaction.enabled === true
                && this._config.tree.interaction.preview.contact_enabled === true,
            getSnapshot: () => this.getSnapshot(),
        };
    }

    sync(worldField: WorldField, interaction: GrassInteractionState | null, debug: InteractionDebugState) {
        this._worldField = worldField;
        this._interaction = interaction;
        this._debug = debug;
    }

    setHostAttached(attached: boolean) {
        const next = attached === true;
        if (next === this._hostAttached) return;
        this._hostAttached = next;
        this._onHostAttached(next);
    }

    getSnapshot() {
        const worldField = this._worldField;
        const interaction = this._interaction;
        const debug = this._debug;
        if (!worldField || !interaction || !debug) return null;
        this._origin.copy(interaction.position);
        this._surfacePoint.copy(interaction.position);
        this._surfacePoint.y = worldField.sampleHeightWorld(interaction.position) + 0.012;
        const radius = Math.max(0.001, debug.resolved_radius);
        const softness = Math.max(0, debug.resolved_softness);
        const outerRadius = radius + softness;
        const reachHeight = Math.max(0.001, debug.grass_react_h);
        (this._core.datum.extents as Vector3).set(radius, 0.012, radius);
        (this._soft.datum.extents as Vector3).set(outerRadius, 0.012, outerRadius);
        this._reachCenter.copy(this._surfacePoint);
        this._reachCenter.y += reachHeight * 0.5;
        (this._reach.datum.extents as Vector3).set(outerRadius, reachHeight * 0.5, outerRadius);
        const forwardLength = Math.hypot(interaction.forward.x, interaction.forward.z);
        this._forward.set(
            forwardLength > 0.00001 ? interaction.forward.x / forwardLength * outerRadius * 1.35 : 0,
            0,
            forwardLength > 0.00001 ? interaction.forward.z / forwardLength * outerRadius * 1.35 : outerRadius,
        );
        this._motion.set(
            debug.front_dir_x * Math.max(0, debug.front_len),
            0,
            debug.front_dir_z * Math.max(0, debug.front_len),
        );
        this._point.visible = debug.stamp_force > 0.00001;
        this._core.visible = true;
        this._soft.visible = softness > 0.00001;
        this._reach.visible = true;
        this._forwardEntry.visible = true;
        this._motionEntry.visible = debug.front_len > 0.00001;
        this._syncScalar(this._height, debug.actor_bottom_h, debug.height_factor, 0, reachHeight);
        const speedRange = this._config.tree.interaction.speed_range;
        this._syncScalar(this._speed, debug.speed, debug.speed_blend, speedRange.min, speedRange.max);
        this._syncScalar(this._pressure, debug.stamp_force, debug.stamp_force, 0, 1);
        this._pressureTicks[0] = this._config.tree.interaction.pulse.pressure_range.min;
        this._pressureTicks[1] = this._config.tree.interaction.pulse.pressure_range.max;
        const closeDuration = Math.max(0, debug.contact_close_duration);
        this._close.visible = debug.contact_history_active > 0;
        const closeDatum = this._close.datum as {
            progress: number;
            active: boolean;
            elapsed: number;
            duration: number;
        };
        closeDatum.progress = debug.contact_close_k;
        closeDatum.active = debug.contact_history_active > 0;
        closeDatum.elapsed = debug.contact_age;
        closeDatum.duration = closeDuration;
        return this._snapshot;
    }

    private _entry<T>(key: string, datum: T): MutableEntry<T> {
        return { key, visible: false, datum };
    }

    private _syncScalar(
        entry: MutableEntry<DebugScalarDatum>,
        current: number,
        response: number,
        min: number,
        max: number,
    ) {
        entry.visible = true;
        const datum = entry.datum as {
            current: number;
            response: number;
            range: { min: number; max: number };
        };
        datum.current = current;
        datum.response = response;
        datum.range.min = min;
        datum.range.max = Math.max(min + 0.000001, max);
    }
}
