import {
    createWorldMapDocumentConfig,
    type WorldMapDocumentConfig,
} from "./WorldMapDocument";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const WORLD_MAP_CONFIG_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.worldMap;

/**
 * "all" либо ownerId любого зарегистрированного provider-а. Ручной whitelist
 * запрещён: опции фильтра строятся из WorldLayerSnapshotRegistry.
 */
export type WorldMapLayerFilter = string;
export type WorldMapEditorSimulation = "paused" | "live";
export type WorldMapEditorView = "schematic" | "mixed" | "production";
export type WorldMapEditorViewCamera = "development" | "hero";
/** Persisted/user-facing choice. Resolved runtime ownership may still be unavailable. */
export type WorldMapEditorInputOwner = "inspect" | "hero";

/** Stable ownerId/layerId identities used by Map-owned schematic visibility. */
export const WORLD_MAP_REPRESENTATION_LAYER_KEYS = {
    morph: "morph_mesh/surface",
    grass: "grass/ground_tiles",
    objects: "morph_mesh/environment_scatter",
    trees: "world_visual_lab_trees/ground",
    wind: "world_wind/region_grid_particles",
    islands: "island_field/islands",
    cloud: "cloud_field/screen_intervals",
} as const;

export const WORLD_MAP_SCHEMATIC_LAYER_DEFAULTS: Readonly<Record<string, boolean>> = {
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph]: true,
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.grass]: true,
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects]: true,
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees]: true,
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.wind]: true,
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.islands]: true,
    // CloudField remains fullscreen_field and has no bounded Map source yet.
    [WORLD_MAP_REPRESENTATION_LAYER_KEYS.cloud]: false,
};

/** Поза камеры режима: позиция + точка взгляда (мировые координаты). */
export type WorldMapCameraPose = {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
};

export type WorldMapEditorConfig = {
    /** Host-level mode gate. WorldMapRuntime itself never captures input/camera. */
    enabled: boolean;
    simulation: WorldMapEditorSimulation;
    view: WorldMapEditorView;
    view_camera: WorldMapEditorViewCamera;
    input_owner: WorldMapEditorInputOwner;
    /**
     * Сохранённая поза камеры карты; null — дефолт (над выбранной страницей).
     * Пишется хостом при выходе из режима карты, восстанавливается при входе
     * и после перезагрузки.
     */
    map_camera: WorldMapCameraPose | null;
};

export type WorldMapRuntimeOverlayConfig = {
    enabled: boolean;
    near: boolean;
    mid: boolean;
    far: boolean;
    preload: boolean;
};

/** Independent debug trace of the fixed Map document; never controls residency. */
export type WorldMapDocumentTraceConfig = {
    enabled: boolean;
    bounds: boolean;
    page_grid: boolean;
    selected_page: boolean;
    page_ring: boolean;
    page_address: boolean;
    base_cells: boolean;
    /**
     * Мировая клеточная сетка внутри страниц: бледные линии канонических клеток,
     * клетка героя (canonical адрес) и модуляция линий по близости героя.
     * Default-off; документ и residency не меняет.
     */
    world_cells: boolean;
    origin: boolean;
};

export type WorldMapMorphOverviewMode = "height" | "noise_mask" | "combined";

export type WorldMapConfig = {
    /** Локальная видимость projection runtime; editor.enabled принадлежит host-у. */
    enabled: boolean;
    editor: WorldMapEditorConfig;
    document: WorldMapDocumentConfig;
    document_trace: WorldMapDocumentTraceConfig;
    runtime_overlay: WorldMapRuntimeOverlayConfig;
    show_surface: boolean;
    show_zones: boolean;
    show_records: boolean;
    show_hero: boolean;
    show_landmarks: boolean;
    /** Активная dock-карта проецируется overlay-плоскостью на 3D-карту. */
    show_dock_overlay: boolean;
    show_disabled_layers: boolean;
    selected_layer: WorldMapLayerFilter;
    /** Map-owned visibility only; keys are stable ownerId/layerId identities. */
    schematic_layers: Record<string, boolean>;
    /** Flat ownerId/layerId/channelId mask. Source metadata supplies defaults. */
    schematic_channels: Record<string, boolean>;
    surface_mode: WorldMapMorphOverviewMode;
    /** Whole-document low-resolution samples per side. */
    surface_resolution: number;
    /** Selected page/ring detail samples per side. */
    surface_detail_resolution: number;
    surface_opacity: number;
    height_exaggeration: number;
    /** Presentation-only owner stack, expressed in canonical base cells. */
    layer_stack_enabled: boolean;
    /** Common lift of the whole authored group while Layer stack is enabled. */
    layer_lift_cells: number;
    /** Compact spacing between effective authored owner slots. */
    layer_spacing_cells: number;
    wind_vector_scale_cells: number;
    wind_vector_thickness_cells: number;
    record_limit: number;
    refresh_interval_s: number;
    /** Page-ring: полные прокси только вокруг выбранной страницы документа. */
    page_ring_enabled: boolean;
    page_ring: number;
};

export type WorldMapConfigPatch = Omit<Partial<WorldMapConfig>, "editor" | "document" | "document_trace" | "runtime_overlay" | "schematic_layers" | "schematic_channels"> & {
    editor?: Partial<WorldMapEditorConfig>;
    document?: Partial<WorldMapDocumentConfig>;
    document_trace?: Partial<WorldMapDocumentTraceConfig>;
    runtime_overlay?: Partial<WorldMapRuntimeOverlayConfig>;
    schematic_layers?: Record<string, boolean>;
    schematic_channels?: Record<string, boolean>;
};

export function createWorldMapConfig(): WorldMapConfig {
    return {
        // The renderer remains locally ready for the standalone lab. SunFly uses
        // editor.enabled as the mode gate, therefore its existing scene is unchanged.
        enabled: true,
        editor: {
            enabled: false,
            simulation: "paused",
            view: "schematic",
            view_camera: "development",
            input_owner: "inspect",
            map_camera: null,
        },
        document: createWorldMapDocumentConfig(),
        document_trace: {
            enabled: true,
            bounds: true,
            page_grid: true,
            selected_page: true,
            page_ring: true,
            page_address: true,
            base_cells: true,
            world_cells: false,
            origin: true,
        },
        runtime_overlay: {
            enabled: false,
            near: true,
            mid: true,
            far: true,
            preload: false,
        },
        show_surface: true,
        show_zones: false,
        show_records: false,
        show_hero: true,
        show_landmarks: true,
        show_dock_overlay: false,
        show_disabled_layers: false,
        selected_layer: "all",
        schematic_layers: { ...WORLD_MAP_SCHEMATIC_LAYER_DEFAULTS },
        schematic_channels: {},
        surface_mode: "combined",
        surface_resolution: 25,
        surface_detail_resolution: 49,
        surface_opacity: 0.72,
        height_exaggeration: 1,
        layer_stack_enabled: true,
        layer_lift_cells: 0.02,
        layer_spacing_cells: 0.08,
        wind_vector_scale_cells: 0.65,
        wind_vector_thickness_cells: 0.035,
        record_limit: 2048,
        refresh_interval_s: 0.2,
        page_ring_enabled: false,
        page_ring: 1,
    };
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
    value != null && typeof value === "object" && !Array.isArray(value)
);

const finite = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const int = (value: unknown, fallback: number, min: number, max: number) => (
    Math.max(min, Math.min(max, Math.round(finite(value, fallback))))
);

const normalizeCameraPose = (raw: unknown): WorldMapCameraPose | null => {
    if (!isRecord(raw)) return null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const z = Number(raw.z);
    const tx = Number(raw.tx);
    const ty = Number(raw.ty);
    const tz = Number(raw.tz);
    return [x, y, z, tx, ty, tz].every(Number.isFinite)
        ? { x, y, z, tx, ty, tz }
        : null;
};

function mergedSource(
    base: Readonly<WorldMapConfig>,
    patch: WorldMapConfigPatch | null | undefined,
) {
    const source = isRecord(patch) ? patch : {};
    return {
        ...base,
        ...source,
        editor: {
            ...base.editor,
            ...(isRecord(source.editor) ? source.editor : {}),
        },
        document: {
            ...base.document,
            ...(isRecord(source.document) ? source.document : {}),
        },
        document_trace: {
            ...base.document_trace,
            ...(isRecord(source.document_trace) ? source.document_trace : {}),
        },
        runtime_overlay: {
            ...base.runtime_overlay,
            ...(isRecord(source.runtime_overlay) ? source.runtime_overlay : {}),
        },
        schematic_layers: isRecord(source.schematic_layers)
            ? source.schematic_layers
            : base.schematic_layers,
        schematic_channels: isRecord(source.schematic_channels)
            ? source.schematic_channels
            : base.schematic_channels,
    };
}

function normalizeSchematicLayers(value: unknown) {
    // Saves from before the canonical owner keys must inherit every current
    // default. Explicit persisted values below still win; Cloud stays Off
    // until it has a real bounded Map source.
    const result: Record<string, boolean> = {
        ...WORLD_MAP_SCHEMATIC_LAYER_DEFAULTS,
    };
    if (!isRecord(value)) return result;
    Object.keys(value).forEach((key) => {
        const normalizedKey = key.trim();
        if (!normalizedKey) return;
        result[normalizedKey] = value[key] !== false;
    });
    return result;
}

function normalizeSchematicChannels(value: unknown) {
    const result: Record<string, boolean> = {};
    if (!isRecord(value)) return result;
    Object.keys(value).forEach((key) => {
        const normalizedKey = key.trim();
        if (!normalizedKey) return;
        result[normalizedKey] = value[key] !== false;
    });
    return result;
}

export function normalizeWorldMapConfig(
    raw: WorldMapConfigPatch | Partial<WorldMapConfig> | null | undefined,
): WorldMapConfig {
    const defaults = createWorldMapConfig();
    const source = mergedSource(defaults, raw as WorldMapConfigPatch);
    const rawSource: Record<string, unknown> = isRecord(raw)
        ? raw as unknown as Record<string, unknown>
        : {};
    const editor = source.editor;
    const document = source.document;
    const trace = source.document_trace;
    const runtimeOverlay = source.runtime_overlay;
    const hasDocumentTrace = isRecord(rawSource.document_trace);
    const legacyGridEnabled = rawSource.show_grid !== false;
    const legacyOriginEnabled = rawSource.show_origin !== false;
    const pagesX = int(document.pages_x, defaults.document.pages_x, 1, 32);
    const pagesY = int(document.pages_y, defaults.document.pages_y, 1, 32);
    const pagesZ = int(document.pages_z, defaults.document.pages_z, 1, 32);
    const viewCamera: WorldMapEditorViewCamera = editor.view_camera === "hero"
        ? "hero"
        : "development";
    const rawInputOwner = (editor as unknown as Record<string, unknown>).input_owner;
    // Legacy persisted `none` (and any pre-contract value) is migrated by the
    // selected view. Valid explicit Inspect/Hero choices remain independent.
    const inputOwner: WorldMapEditorInputOwner = rawInputOwner === "inspect"
        || rawInputOwner === "hero"
        ? rawInputOwner
        : viewCamera === "hero" ? "hero" : "inspect";
    const selected = source.selected_layer;
    return {
        enabled: source.enabled !== false,
        editor: {
            enabled: editor.enabled === true,
            simulation: editor.simulation === "live" ? "live" : "paused",
            view: editor.view === "mixed" || editor.view === "production"
                ? editor.view
                : "schematic",
            view_camera: viewCamera,
            input_owner: inputOwner,
            map_camera: normalizeCameraPose(editor.map_camera),
        },
        document: {
            min_cell_x: int(document.min_cell_x, defaults.document.min_cell_x, -1048576, 1048576),
            min_cell_y: int(document.min_cell_y, defaults.document.min_cell_y, -1048576, 1048576),
            min_cell_z: int(document.min_cell_z, defaults.document.min_cell_z, -1048576, 1048576),
            page_cells: int(document.page_cells, defaults.document.page_cells, 1, 64),
            page_cells_y: int(document.page_cells_y, defaults.document.page_cells_y, 1, 64),
            pages_x: pagesX,
            pages_y: pagesY,
            pages_z: pagesZ,
            selected_page_x: int(document.selected_page_x, defaults.document.selected_page_x, 0, pagesX - 1),
            selected_page_y: int(document.selected_page_y, defaults.document.selected_page_y, 0, pagesY - 1),
            selected_page_z: int(document.selected_page_z, defaults.document.selected_page_z, 0, pagesZ - 1),
        },
        document_trace: {
            enabled: hasDocumentTrace ? trace.enabled !== false : legacyGridEnabled,
            bounds: hasDocumentTrace ? trace.bounds !== false : legacyGridEnabled,
            page_grid: hasDocumentTrace ? trace.page_grid !== false : legacyGridEnabled,
            selected_page: hasDocumentTrace ? trace.selected_page !== false : legacyGridEnabled,
            page_ring: hasDocumentTrace ? trace.page_ring !== false : legacyGridEnabled,
            page_address: hasDocumentTrace ? trace.page_address !== false : legacyGridEnabled,
            base_cells: hasDocumentTrace ? trace.base_cells !== false : legacyGridEnabled,
            world_cells: trace.world_cells === true,
            origin: hasDocumentTrace ? trace.origin !== false : legacyOriginEnabled,
        },
        runtime_overlay: {
            enabled: runtimeOverlay.enabled === true,
            near: runtimeOverlay.near !== false,
            mid: runtimeOverlay.mid !== false,
            far: runtimeOverlay.far !== false,
            preload: runtimeOverlay.preload === true,
        },
        show_surface: source.show_surface !== false,
        show_zones: source.show_zones === true,
        show_records: source.show_records === true,
        show_hero: source.show_hero !== false,
        show_landmarks: source.show_landmarks !== false,
        show_dock_overlay: source.show_dock_overlay === true,
        show_disabled_layers: source.show_disabled_layers === true,
        selected_layer: typeof selected === "string" && selected.trim() !== ""
            ? selected
            : "all",
        schematic_layers: normalizeSchematicLayers(source.schematic_layers),
        schematic_channels: normalizeSchematicChannels(source.schematic_channels),
        surface_mode: source.surface_mode === "height" || source.surface_mode === "noise_mask"
            ? source.surface_mode
            : "combined",
        surface_resolution: int(source.surface_resolution, defaults.surface_resolution, 3, 65),
        surface_detail_resolution: int(
            source.surface_detail_resolution,
            defaults.surface_detail_resolution,
            3,
            129,
        ),
        surface_opacity: Math.max(0, Math.min(1, finite(source.surface_opacity, defaults.surface_opacity))),
        height_exaggeration: Math.max(0, Math.min(8, finite(source.height_exaggeration, defaults.height_exaggeration))),
        layer_stack_enabled: source.layer_stack_enabled !== false,
        layer_lift_cells: Math.max(-8, Math.min(8, finite(source.layer_lift_cells, defaults.layer_lift_cells))),
        layer_spacing_cells: Math.max(0, Math.min(8, finite(source.layer_spacing_cells, defaults.layer_spacing_cells))),
        wind_vector_scale_cells: Math.max(0.01, Math.min(8, finite(
            source.wind_vector_scale_cells,
            defaults.wind_vector_scale_cells,
        ))),
        wind_vector_thickness_cells: Math.max(0.002, Math.min(0.5, finite(
            source.wind_vector_thickness_cells,
            defaults.wind_vector_thickness_cells,
        ))),
        record_limit: int(source.record_limit, defaults.record_limit, 0, 8192),
        refresh_interval_s: Math.max(0.05, Math.min(2, finite(source.refresh_interval_s, defaults.refresh_interval_s))),
        page_ring_enabled: source.page_ring_enabled === true,
        page_ring: int(source.page_ring, defaults.page_ring, 0, 3),
    };
}

/** Preserves nested object identities used by Tweakpane and linked projections. */
export function applyWorldMapConfigInPlace(
    target: WorldMapConfig,
    patch: WorldMapConfigPatch | Partial<WorldMapConfig> | null | undefined,
) {
    const normalized = normalizeWorldMapConfig(mergedSource(target, patch as WorldMapConfigPatch));
    const editor = target.editor;
    const document = target.document;
    const documentTrace = target.document_trace;
    const runtimeOverlay = target.runtime_overlay;
    const schematicLayers = target.schematic_layers;
    const schematicChannels = target.schematic_channels;
    Object.assign(target, normalized);
    target.editor = editor;
    target.document = document;
    target.document_trace = documentTrace;
    target.runtime_overlay = runtimeOverlay;
    target.schematic_layers = schematicLayers;
    target.schematic_channels = schematicChannels;
    Object.assign(editor, normalized.editor);
    Object.assign(document, normalized.document);
    Object.assign(documentTrace, normalized.document_trace);
    Object.assign(runtimeOverlay, normalized.runtime_overlay);
    Object.keys(schematicLayers).forEach((key) => delete schematicLayers[key]);
    Object.assign(schematicLayers, normalized.schematic_layers);
    Object.keys(schematicChannels).forEach((key) => delete schematicChannels[key]);
    Object.assign(schematicChannels, normalized.schematic_channels);
    return target;
}
