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
import type { GrassWorldFieldPort } from "./GrassWorldContext";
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
            key: "contact_trail_map",
            kind: "scalar",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure,
            cost: "dense",
            backendHint: "debug_map_dock",
            label: "Contact trail map",
            description: "Production contact/trail atlas остаётся плотным DebugMapDock backend.",
            owner: "grass_interaction",
        },
        {
            key: "island_influence_map",
            kind: "scalar",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.reach,
            cost: "dense",
            backendHint: "debug_map_dock",
            label: "Island influence map",
            description: "Production propagation field остаётся плотным DebugMapDock backend.",
            owner: "grass_interaction",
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

/**
 * Независимый вход для auditDebugCoverageLedger. Список намеренно не строится
 * из ledger.entries: удалённая или случайно объединённая строка должна давать
 * missing_field, а не исчезать одновременно из обеих сторон проверки.
 */
export const GRASS_DEBUG_COVERAGE_EXPECTED_FIELDS = [
    "tree.enabled",
    "tree.ch_size",
    "tree.ch_size_c",
    "tree.prt_grass",
    "tree.prt_grass_out",
    "tree.border_blend",
    "tree.w",
    "tree.h",
    "tree.fill",
    "tree.color_b",
    "tree.color_t",
    "tree.outline.enabled",
    "tree.outline.width",
    "tree.outline.color",
    "tree.outline.glowColor",
    "tree.camera_tiles.enabled",
    "tree.camera_tiles.experimental_enabled",
    "tree.camera_tiles.organic_roots_enabled",
    "tree.camera_tiles.mid_ch_size",
    "tree.camera_tiles.near_per_chunk",
    "tree.camera_tiles.mid_per_chunk",
    "tree.camera_tiles.far_per_chunk",
    "tree.camera_tiles.transition_blend_ch",
    "tree.camera_tiles.edge_fade_ch",
    "tree.camera_tiles.stream_fade.mode",
    "tree.camera_tiles.stream_fade.time",
    "tree.camera_tiles.stream_fade.depth_ch",
    "tree.camera_tiles.stream_fade.curve_preset",
    "tree.camera_tiles.stream_fade.curve",
    "tree.camera_tiles.lod_transition.curve_preset",
    "tree.camera_tiles.lod_transition.curve",
    "tree.camera_tiles.density_map.enabled",
    "tree.camera_tiles.density_map.scale_ch",
    "tree.camera_tiles.density_map.coverage",
    "tree.camera_tiles.density_map.softness",
    "tree.camera_tiles.density_map.seed",
    "tree.camera_tiles.density_map.samples_per_chunk",
    "tree.camera_tiles.ground_mask.mode",
    "tree.camera_tiles.vertical_lod.enabled",
    "tree.camera_tiles.vertical_lod.near_end_cells",
    "tree.camera_tiles.vertical_lod.fit_end_cells",
    "tree.camera_tiles.vertical_lod.far_end_cells",
    "tree.camera_tiles.vertical_lod.hysteresis_cells",
    "tree.camera_tiles.vertical_lod.smoothing_s",
    "tree.camera_tiles.debug.enabled",
    "tree.camera_tiles.debug.height_offset",
    "tree.island_surface.enabled",
    "tree.island_surface.use_density_map",
    "tree.island_surface.interaction_enabled",
    "tree.island_surface.density_scale",
    "tree.island_surface.edge_inset",
    "tree.island_surface.max_instances",
    "tree.animation.enabled",
    "tree.animation.color",
    "tree.animation.mix",
    "tree.animation.duration",
    "tree.animation.pause",
    "tree.animation.softness",
    "tree.animation.scatter",
    "tree.wind_glow.enabled",
    "tree.wind_glow.down_color",
    "tree.wind_glow.up_color",
    "tree.wind_glow.mix",
    "tree.wind_glow.threshold",
    "tree.wind_glow.softness",
    "tree.wind_glow.echo",
    "tree.wind_glow.tip_start",
    "tree.wind.enabled",
    "tree.wind.local_direction_deg",
    "tree.wind.local_speed",
    "tree.wind.phase_scale",
    "tree.wind.bend_gain",
    "tree.wind.variation",
    "tree.wind.wave_scale",
    "tree.wind.smoothing_time",
    "tree.interaction.enabled",
    "tree.interaction.atlas_update_mode",
    "tree.interaction.ch_size",
    "tree.interaction.resolution",
    "tree.interaction.radius",
    "tree.interaction.softness",
    "tree.interaction.front_fade",
    "tree.interaction.scatter",
    "tree.interaction.actor_radius_scale",
    "tree.interaction.actor_height_scale",
    "tree.interaction.actor_pressure_gain",
    "tree.interaction.actor_softness_scale",
    "tree.interaction.center_back",
    "tree.interaction.spread",
    "tree.interaction.thinness",
    "tree.interaction.react_height",
    "tree.interaction.pressure",
    "tree.interaction.tilt",
    "tree.interaction.open",
    "tree.interaction.turn",
    "tree.interaction.close",
    "tree.interaction.speed_range",
    "tree.interaction.pulse.enabled",
    "tree.interaction.pulse.mode",
    "tree.interaction.pulse.color",
    "tree.interaction.pulse.mix",
    "tree.interaction.pulse.travel_time",
    "tree.interaction.pulse.travel_link_open",
    "tree.interaction.pulse.fade_time",
    "tree.interaction.pulse.fade_link_close",
    "tree.interaction.pulse.softness",
    "tree.interaction.pulse.pressure_range",
    "tree.interaction.pulse.debug_map_enabled",
    "tree.interaction.pulse.debug_channels.trail",
    "tree.interaction.pulse.debug_channels.pressure",
    "tree.interaction.pulse.debug_channels.fresh",
    "tree.interaction.pulse.debug_channels.output",
    "tree.interaction.pulse.island.enabled",
    "tree.interaction.pulse.island.color",
    "tree.interaction.pulse.island.radius",
    "tree.interaction.pulse.island.speed",
    "tree.interaction.pulse.island.life",
    "tree.interaction.pulse.island.fade_in_time",
    "tree.interaction.pulse.island.end_falloff_width",
    "tree.interaction.pulse.island.release_time",
    "tree.interaction.pulse.island.connect",
    "tree.interaction.pulse.island.mix",
    "tree.interaction.pulse.island.cells_per_chunk",
    "tree.interaction.pulse.island.debug_map_enabled",
    "tree.interaction.pulse.island.debug_channels.passable",
    "tree.interaction.pulse.island.debug_channels.reachable",
    "tree.interaction.pulse.island.debug_channels.seed",
    "tree.interaction.pulse.island.debug_channels.frontier",
    "tree.interaction.pulse.island.debug_channels.active",
    "tree.interaction.application.mix_override_enabled",
    "tree.interaction.application.mix_override",
    "tree.interaction.application.trail_only",
    "tree.interaction.preview.enabled",
    "tree.interaction.preview.contact_enabled",
    "tree.interaction.preview.contact_fill",
    "tree.interaction.preview.height",
    "tree.interaction.preview.opacity",
    "tree.interaction.preview.mode",
    "runtime.contact.forward",
    "runtime.contact.height_factor",
] as const;

type GrassDebugCoverageEntry = DebugCoverageLedger["entries"][number];

const coverGrassFields = (
    fields: readonly string[],
    entry: Omit<GrassDebugCoverageEntry, "field">,
): GrassDebugCoverageEntry[] => fields.map((field) => ({ field, ...entry }));

const READ_ONLY_GRASS_PROJECTION_NOTE =
    "Read-only projection; production Grass runtime remains authoritative.";

export const GRASS_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: GRASS_DEBUG_GIZMO_META.ownerId,
    entries: [
        ...([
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
        ] as const).map(([field, datum, backend]) => ({
            field,
            consumer: "GrassDebugGizmoAdapter.getSnapshot",
            datum,
            backend: backend as "gizmo" | "map" | "dense",
            status: "active" as const,
            note: "Read-only projection; production Grass runtime remains authoritative.",
        })),
        { field: "tree.enabled", consumer: "Grass.setEnabled", datum: null, backend: "info", status: "active" },
        ...coverGrassFields(
            ["tree.ch_size", "tree.ch_size_c", "tree.camera_tiles.mid_ch_size"],
            { consumer: "Grass._getZoneBudget", datum: "ground_tile_records", backend: "dense", status: "active" },
        ),
        ...coverGrassFields(
            ["tree.prt_grass", "tree.prt_grass_out"],
            {
                consumer: null,
                datum: null,
                backend: "none",
                status: "legacy",
                note: "Migration-only particle totals; canonical per-chunk budgets are authoritative.",
            },
        ),
        { field: "tree.border_blend", consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ...coverGrassFields(
            ["tree.w", "tree.h"],
            { consumer: "Grass.changeSizeWeed", datum: null, backend: "info", status: "active" },
        ),
        ...coverGrassFields(
            [
                "tree.fill",
                "tree.color_b",
                "tree.color_t",
                "tree.outline.enabled",
                "tree.outline.width",
                "tree.outline.color",
                "tree.outline.glowColor",
            ],
            { consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ),
        {
            field: "tree.camera_tiles.enabled",
            consumer: null,
            datum: null,
            backend: "none",
            status: "legacy",
            note: "Приёмка 2026-07-21: frustum-инвариант — culling всегда включён, normalize форсирует true; ключ остаётся совместимостью сейвов.",
        },
        { field: "tree.camera_tiles.experimental_enabled", consumer: "Grass._getZoneBudget", datum: "ground_tile_records", backend: "dense", status: "active" },
        {
            field: "tree.camera_tiles.organic_roots_enabled",
            consumer: null,
            datum: null,
            backend: "none",
            status: "legacy",
            note: "Приёмка 2026-07-21: canonical WorldField identity всегда включена, normalize форсирует true; R2-ветка — внутренний эталон тестов.",
        },
        ...coverGrassFields(
            [
                "tree.camera_tiles.near_per_chunk",
                "tree.camera_tiles.mid_per_chunk",
                "tree.camera_tiles.far_per_chunk",
            ],
            { consumer: "Grass._getZoneBudget", datum: "ground_root_density", backend: "map", status: "active" },
        ),
        ...coverGrassFields(
            [
                "tree.camera_tiles.transition_blend_ch",
                "tree.camera_tiles.edge_fade_ch",
                "tree.camera_tiles.lod_transition.curve_preset",
                "tree.camera_tiles.lod_transition.curve",
            ],
            {
                consumer: "GrassCameraTileRenderer.update",
                datum: "ground_tile_records",
                backend: "dense",
                status: "dependent",
                note: "Record LOD progress is the production output; curve details remain in section Info.",
            },
        ),
        ...coverGrassFields(
            [
                "tree.camera_tiles.stream_fade.mode",
                "tree.camera_tiles.stream_fade.time",
                "tree.camera_tiles.stream_fade.depth_ch",
                "tree.camera_tiles.stream_fade.curve_preset",
                "tree.camera_tiles.stream_fade.curve",
            ],
            { consumer: "GrassCameraTileRenderer._updateEntryTransitions", datum: "ground_tile_records", backend: "dense", status: "dependent" },
        ),
        ...coverGrassFields(
            [
                "tree.camera_tiles.density_map.enabled",
                "tree.camera_tiles.density_map.scale_ch",
                "tree.camera_tiles.density_map.coverage",
                "tree.camera_tiles.density_map.softness",
                "tree.camera_tiles.density_map.seed",
                "tree.camera_tiles.density_map.samples_per_chunk",
            ],
            { consumer: "DebugMapDock Grass Density provider", datum: "ground_root_density", backend: "map", status: "active" },
        ),
        { field: "tree.camera_tiles.ground_mask.mode", consumer: "GrassCameraTileRenderer._createCanonicalRootBucket", datum: "ground_root_density", backend: "map", status: "active" },
        ...coverGrassFields(
            [
                "tree.camera_tiles.vertical_lod.enabled",
                "tree.camera_tiles.vertical_lod.near_end_cells",
                "tree.camera_tiles.vertical_lod.fit_end_cells",
                "tree.camera_tiles.vertical_lod.far_end_cells",
                "tree.camera_tiles.vertical_lod.hysteresis_cells",
                "tree.camera_tiles.vertical_lod.smoothing_s",
            ],
            {
                consumer: "Grass._syncVerticalLod (SurfaceVerticalLodPolicy)",
                datum: null,
                backend: "monitor",
                status: "active",
                note: "Вертикальный tier/altitude/detail показываются monitor-строками chunk-панели.",
            },
        ),
        ...coverGrassFields(
            ["tree.camera_tiles.debug.enabled", "tree.camera_tiles.debug.height_offset"],
            { consumer: "Grass._updateCameraTiles", datum: "ground_tile_records", backend: "dense", status: "active" },
        ),
        { field: "tree.island_surface.enabled", consumer: "IslandGrassRenderer.update", datum: "island_grass_records", backend: "dense", status: "active" },
        ...coverGrassFields(
            [
                "tree.island_surface.use_density_map",
                "tree.island_surface.density_scale",
                "tree.island_surface.edge_inset",
                "tree.island_surface.max_instances",
            ],
            { consumer: "IslandGrassRenderer.update", datum: "island_grass_records", backend: "dense", status: "dependent" },
        ),
        { field: "tree.island_surface.interaction_enabled", consumer: "IslandGrassRenderer.update", datum: null, backend: "monitor", status: "active" },
        ...coverGrassFields(
            [
                "tree.animation.enabled",
                "tree.animation.color",
                "tree.animation.mix",
                "tree.animation.duration",
                "tree.animation.pause",
                "tree.animation.softness",
                "tree.animation.scatter",
                "tree.wind_glow.enabled",
                "tree.wind_glow.down_color",
                "tree.wind_glow.up_color",
                "tree.wind_glow.mix",
                "tree.wind_glow.threshold",
                "tree.wind_glow.softness",
                "tree.wind_glow.echo",
                "tree.wind_glow.tip_start",
            ],
            { consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ),
        ...coverGrassFields(
            [
                "tree.wind.enabled",
                "tree.wind.local_direction_deg",
                "tree.wind.local_speed",
                "tree.wind.phase_scale",
                "tree.wind.bend_gain",
                "tree.wind.variation",
                "tree.wind.wave_scale",
                "tree.wind.smoothing_time",
            ],
            { consumer: "Grass._updateWindUniforms", datum: null, backend: "monitor", status: "active" },
        ),
        { field: "tree.interaction.enabled", consumer: "GrassInteractionField.update", datum: null, backend: "info", status: "active" },
        ...coverGrassFields(
            ["tree.interaction.ch_size", "tree.interaction.resolution"],
            { consumer: "GrassInteractionField.update", datum: null, backend: "monitor", status: "active" },
        ),
        {
            field: "tree.interaction.atlas_update_mode",
            consumer: null,
            datum: null,
            backend: "none",
            status: "legacy",
            note: "Приёмка A/B пройдена: normalize всегда возвращает dirty_chunks; ключ остаётся только совместимостью сейвов, Full Atlas — внутренний эталон тестов.",
        },
        { field: "tree.interaction.actor_radius_scale", consumer: "GrassDebugGizmoAdapter.getSnapshot", datum: "contact_core_bounds", backend: "gizmo", status: "dependent", note: READ_ONLY_GRASS_PROJECTION_NOTE },
        { field: "tree.interaction.actor_height_scale", consumer: "GrassDebugGizmoAdapter.getSnapshot", datum: "contact_reach_bounds", backend: "gizmo", status: "dependent", note: READ_ONLY_GRASS_PROJECTION_NOTE },
        { field: "tree.interaction.actor_pressure_gain", consumer: "GrassDebugGizmoAdapter.getSnapshot", datum: "stamp_pressure", backend: "gizmo", status: "dependent", note: READ_ONLY_GRASS_PROJECTION_NOTE },
        { field: "tree.interaction.actor_softness_scale", consumer: "GrassDebugGizmoAdapter.getSnapshot", datum: "contact_soft_bounds", backend: "gizmo", status: "dependent", note: READ_ONLY_GRASS_PROJECTION_NOTE },
        ...coverGrassFields(
            [
                "tree.interaction.scatter",
                "tree.interaction.center_back",
                "tree.interaction.spread",
                "tree.interaction.thinness",
            ],
            { consumer: "GrassInteractionField.update", datum: "contact_trail_map", backend: "map", status: "dependent" },
        ),
        { field: "tree.interaction.tilt", consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ...coverGrassFields(
            ["tree.interaction.open", "tree.interaction.turn"],
            { consumer: "GrassInteractionField.update", datum: null, backend: "monitor", status: "active" },
        ),
        ...coverGrassFields(
            [
                "tree.interaction.pulse.enabled",
                "tree.interaction.pulse.travel_time",
                "tree.interaction.pulse.fade_time",
                "tree.interaction.pulse.softness",
                "tree.interaction.pulse.pressure_range",
            ],
            { consumer: "GrassInteractionField.update", datum: "contact_trail_map", backend: "map", status: "dependent" },
        ),
        ...coverGrassFields(
            ["tree.interaction.pulse.mode", "tree.interaction.pulse.color", "tree.interaction.pulse.mix"],
            { consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ),
        ...coverGrassFields(
            [
                "tree.interaction.pulse.travel_link_open",
                "tree.interaction.pulse.fade_link_close",
            ],
            {
                consumer: "Tweakpane linked numbers (travel↔open, fade↔close)",
                datum: null,
                backend: "info",
                status: "active",
                note: "Синхрон «прижимание ↔ заливка»: link-state сохраняется в config, объясняется в Pressure Pulse ⓘ.",
            },
        ),
        // Канал легенды Contact Footprint: градиентный Stamp gradient owner-view.
        { field: "tree.interaction.preview.contact_fill", consumer: "GrassInteractionContactDebugView", datum: null, backend: "legend", status: "active" },
        { field: "tree.interaction.preview.enabled", consumer: "GrassInteractionField._syncPreview", datum: null, backend: "legend", status: "active" },
        ...coverGrassFields(
            [
                "tree.interaction.preview.height",
                "tree.interaction.preview.opacity",
                "tree.interaction.preview.mode",
            ],
            { consumer: "GrassInteractionField._syncPreview", datum: null, backend: "legend", status: "active" },
        ),
        { field: "tree.interaction.pulse.debug_map_enabled", consumer: "DebugMapDock Grass Contact provider", datum: "contact_trail_map", backend: "map", status: "dependent", note: "Owner-side flag; no mirrored DebugMap config." },
        ...coverGrassFields(
            [
                "tree.interaction.pulse.debug_channels.trail",
                "tree.interaction.pulse.debug_channels.pressure",
                "tree.interaction.pulse.debug_channels.fresh",
                "tree.interaction.pulse.debug_channels.output",
            ],
            { consumer: "DebugMapDock Grass Contact provider", datum: "contact_trail_map", backend: "map", status: "dependent" },
        ),
        ...coverGrassFields(
            [
                "tree.interaction.pulse.island.enabled",
                "tree.interaction.pulse.island.radius",
                "tree.interaction.pulse.island.speed",
                "tree.interaction.pulse.island.life",
                "tree.interaction.pulse.island.fade_in_time",
                "tree.interaction.pulse.island.end_falloff_width",
                "tree.interaction.pulse.island.release_time",
                "tree.interaction.pulse.island.connect",
                "tree.interaction.pulse.island.cells_per_chunk",
            ],
            { consumer: "GrassPulsePropagationField.update", datum: "island_influence_map", backend: "map", status: "dependent" },
        ),
        ...coverGrassFields(
            ["tree.interaction.pulse.island.color", "tree.interaction.pulse.island.mix"],
            { consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ),
        { field: "tree.interaction.pulse.island.debug_map_enabled", consumer: "DebugMapDock Grass Island provider", datum: "island_influence_map", backend: "map", status: "dependent", note: "Dense influence remains in DebugMapDock." },
        ...coverGrassFields(
            [
                "tree.interaction.pulse.island.debug_channels.passable",
                "tree.interaction.pulse.island.debug_channels.reachable",
                "tree.interaction.pulse.island.debug_channels.seed",
                "tree.interaction.pulse.island.debug_channels.frontier",
                "tree.interaction.pulse.island.debug_channels.active",
            ],
            { consumer: "DebugMapDock Grass Island provider", datum: "island_influence_map", backend: "map", status: "dependent" },
        ),
        ...coverGrassFields(
            [
                "tree.interaction.application.mix_override_enabled",
                "tree.interaction.application.mix_override",
                "tree.interaction.application.trail_only",
            ],
            { consumer: "Grass material uniforms", datum: null, backend: "info", status: "active" },
        ),
    ],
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

    private _worldField: GrassWorldFieldPort | null = null;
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

    sync(worldField: GrassWorldFieldPort | null, interaction: GrassInteractionState | null, debug: InteractionDebugState) {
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
