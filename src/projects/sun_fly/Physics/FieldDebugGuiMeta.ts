import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { FIELD_DEBUG_COLORS } from "./FieldDebugColors";

export const FIELD_DEBUG_GUI = {
    accent: "#ffad66",
} as const;

/**
 * Верхняя легенда перечисляет только самостоятельные отображения Space Field.
 * Детальные active/applied каналы остаются в легендах своих owner-групп.
 */
export const FIELD_DEBUG_DISPLAY_LEGEND: DebugLegendItem[] = [
    { id: "core", label: "Core", description: "Planned layout, surface и active sample nodes.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "volume" },
    { id: "world_physics", label: "World Physics", description: "Гравитация мира: active sample и applied consumer response.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
    { id: "near", label: "Near", description: "Legacy near-field hold/drag без смешивания с Layer hold.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
    { id: "collider", label: "Collider", description: "Граница и фактически применённый contact response.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
    { id: "capture", label: "Capture", description: "Захват carrier-flow и applied capture response.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "layer", label: "Layer hold", description: "Удержание runtime-слоя, отдельное от legacy Near.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "follow", label: "Surface follow", description: "Follow, slope и drag вдоль поверхности.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
];

export const FIELD_DEBUG_CORE_LEGEND: DebugLegendItem[] = [
    { id: "core_chunk_bounds", label: "Chunk bounds", description: "Границы planned diagnostic window.", color: FIELD_DEBUG_COLORS.chunkBounds, shape: "line" },
    { id: "core_planned_surface", label: "Planned surface", description: "Диагностические слои из существующих chunk-данных.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "area" },
    { id: "core_active_samples", label: "Active samples", description: "Ограниченная budget-ом сетка существующего field sampler-а.", color: FIELD_DEBUG_COLORS.nodeOutside, shape: "point" },
];

export const FIELD_DEBUG_WORLD_PHYSICS_LEGEND: DebugLegendItem[] = [
    { id: "world_physics_active_gravity", label: "Active gravity", description: "Sampled-вектор гравитации в диагностическом объёме.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
    { id: "world_physics_applied_gravity", label: "Applied gravity", description: "Фактически прочитанный consumer-ом вектор гравитации.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
];

export const FIELD_DEBUG_NEAR_LEGEND: DebugLegendItem[] = [
    { id: "near_active_hold", label: "Active near hold", description: "Sampled legacy hold внутри поля.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "near_applied_hold", label: "Applied near hold", description: "Фактическая legacy hold-реакция consumer-а.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "near_active_drag", label: "Active near drag", description: "Sampled legacy drag внутри поля.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
];

export const FIELD_DEBUG_COLLIDER_LEGEND: DebugLegendItem[] = [
    { id: "collider_active_boundary", label: "Active boundary", description: "Sampled граница поверхности.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
    { id: "collider_applied_boundary", label: "Applied contact", description: "Фактические penetration/boundary/contact-векторы consumer-а.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
];

export const FIELD_DEBUG_CAPTURE_LEGEND: DebugLegendItem[] = [
    { id: "capture_active_flow", label: "Active flow", description: "Sampled carrier-flow поля.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "capture_applied_flow", label: "Applied capture", description: "Фактически принятый consumer-ом carrier/capture flow.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
];

export const FIELD_DEBUG_LAYER_LEGEND: DebugLegendItem[] = [
    { id: "layer_applied_hold", label: "Applied hold", description: "Фактическая normal/hold-реакция consumer-а.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
];

export const FIELD_DEBUG_FOLLOW_LEGEND: DebugLegendItem[] = [
    { id: "surface_follow_active_flow", label: "Active follow", description: "Sampled flow поверхности.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "surface_follow_active_slope", label: "Active slope", description: "Sampled касательная рельефа.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
    { id: "surface_follow_applied_flow", label: "Applied follow", description: "Фактический follow-вектор consumer-а.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "surface_follow_applied_slope", label: "Applied slope", description: "Фактическая slope-реакция consumer-а.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
];

export const FIELD_DEBUG_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "diagnostic projection",
        desc: "Локальная и центральная Field · Legacy Diagnostic редактируют один -field_debug_config. Debug читает planned/active/applied/focus facts, не участвует в solver-е и не является production/map owner.",
    },
    { name: "Surface Window, cells", desc: "Полная ширина planned surface window в целых базовых клетках.", showInInfo: false },
    { name: "Surface Padding, cells", desc: "Число дополнительных целых клеток diagnostic preload внутри доступного WorldField window.", showInInfo: false },
    { name: "Vector Window, cells", desc: "Полная ширина независимого sampling/vector window в целых базовых клетках.", showInInfo: false },
    { name: "Surface Resolution, samples/cell", desc: "Число сегментов debug-surface на одну базовую клетку.", showInInfo: false },
    { name: "Sample Resolution, samples/cell", desc: "Плотность dense field sampling на одну базовую клетку до применения node budget.", showInInfo: false },
    { name: "Surface Radius, cells", desc: "Радиус focus-overlay поверхности в целых внутренних клетках.", showInInfo: false },
    { name: "Vector Radius, cells", desc: "Радиус focus-векторов в целых внутренних клетках.", showInInfo: false },
];

export const FIELD_DEBUG_FOCUS_INFO: ConfigDescriptionItem[] = [
    {
        name: "focus history",
        desc: "Ограниченная история недавно активных cells и applied consumer-векторов. Она работает только при активном display Space Field.",
    },
    {
        name: "history limits",
        desc: "History Limit ограничивает число сохранённых cells, Vectors / cell — число копируемых consumer-векторов на запись.",
    },
];

/** Lazy monitors центральной Chunks / Field проекции. */
export const FIELD_DEBUG_DIAGNOSTIC_MONITORS: MonitorListItem[] = [
    { key: "sampling_requested", label: "Sampling requested, samples/cell", format: (value) => Number(value || 0).toFixed(2) },
    { key: "sampling_effective", label: "Sampling effective, samples/cell", format: (value) => Number(value || 0).toFixed(2) },
    { key: "nodes_requested", label: "Nodes requested" },
    { key: "nodes_sampled", label: "Nodes sampled" },
    { key: "node_budget", label: "Node budget" },
    { key: "node_overflow", label: "Node overflow" },
    { key: "node_budget_hits", label: "Budget hits" },
    { key: "volume_rebuilds", label: "Volume rebuilds" },
    { key: "samples_total", label: "Samples total" },
    { key: "history_entries", label: "History entries" },
    { key: "history_vectors", label: "History vectors" },
    { key: "history_entry_overflow", label: "History entry overflow" },
    { key: "history_vector_overflow", label: "History vector overflow" },
    { key: "history_dropped_entries", label: "History dropped entries" },
    { key: "history_dropped_vectors", label: "History dropped vectors" },
    { key: "history_visited_entries", label: "History visited entries / frame" },
    { key: "history_visited_vectors", label: "History visited vectors / frame" },
    { key: "history_updates", label: "History updates" },
    { key: "surface_pool_rebuilds", label: "Surface pool rebuilds" },
    { key: "surface_pool_grows", label: "Surface pool grows" },
    { key: "surface_geometry_updates", label: "Surface geometry updates" },
    { key: "focus_pool_rebuilds", label: "Focus pool rebuilds" },
    { key: "focus_pool_grows", label: "Focus pool grows" },
    { key: "focus_geometry_updates", label: "Focus geometry updates" },
    { key: "vector_buffer_rebuilds", label: "Vector buffer rebuilds" },
    { key: "vector_buffer_updates", label: "Vector buffer updates" },
    { key: "vector_topology_updates", label: "Vector topology updates" },
    { key: "vector_dynamic_updates", label: "Vector dynamic updates" },
    { key: "d_off_frames", label: "D-off observed frames" },
    { key: "d_off_samples_delta", label: "D-off samples Δ" },
    { key: "d_off_volume_rebuilds_delta", label: "D-off volume rebuilds Δ" },
    { key: "d_off_history_updates_delta", label: "D-off history updates Δ" },
    { key: "d_off_history_entries_delta", label: "D-off visited entries Δ" },
    { key: "d_off_history_vectors_delta", label: "D-off visited vectors Δ" },
    { key: "d_off_surface_geometry_delta", label: "D-off surface geometry Δ" },
    { key: "d_off_vector_updates_delta", label: "D-off vector updates Δ" },
    { key: "d_off_pool_rebuild_delta", label: "D-off pool/rebuild Δ" },
];
