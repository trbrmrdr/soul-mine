import {
    createWorldMapDocumentConfig,
    type WorldMapDocumentConfig,
} from "./WorldMapDocument";

export const WORLD_MAP_CONFIG_STORAGE_KEY = "world_map_config_v1";

/**
 * "all" либо ownerId любого зарегистрированного provider-а. Ручной whitelist
 * запрещён: опции фильтра строятся из WorldLayerSnapshotRegistry.
 */
export type WorldMapLayerFilter = string;
export type WorldMapEditorSimulation = "paused" | "live";
export type WorldMapEditorView = "schematic" | "mixed" | "production";
export type WorldMapEditorViewCamera = "development" | "hero";
export type WorldMapEditorInputOwner = "inspect" | "hero" | "none";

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

export type WorldMapConfig = {
    /** Локальная видимость projection runtime; editor.enabled принадлежит host-у. */
    enabled: boolean;
    editor: WorldMapEditorConfig;
    document: WorldMapDocumentConfig;
    runtime_overlay: WorldMapRuntimeOverlayConfig;
    show_grid: boolean;
    show_origin: boolean;
    show_surface: boolean;
    show_zones: boolean;
    show_records: boolean;
    show_hero: boolean;
    /** Плоскости-перекрестия XYZ через выбранную страницу (только editor mode). */
    show_axis_planes: boolean;
    /** Активная dock-карта проецируется overlay-плоскостью на 3D-карту. */
    show_dock_overlay: boolean;
    show_disabled_layers: boolean;
    selected_layer: WorldMapLayerFilter;
    surface_resolution: number;
    surface_opacity: number;
    height_exaggeration: number;
    record_limit: number;
    refresh_interval_s: number;
    /** Page-ring: полные прокси только вокруг выбранной страницы документа. */
    page_ring_enabled: boolean;
    page_ring: number;
};

export type WorldMapConfigPatch = Omit<Partial<WorldMapConfig>, "editor" | "document" | "runtime_overlay"> & {
    editor?: Partial<WorldMapEditorConfig>;
    document?: Partial<WorldMapDocumentConfig>;
    runtime_overlay?: Partial<WorldMapRuntimeOverlayConfig>;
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
        runtime_overlay: {
            enabled: true,
            near: true,
            mid: true,
            far: true,
            preload: false,
        },
        show_grid: true,
        show_origin: true,
        show_surface: true,
        show_zones: true,
        show_records: true,
        show_hero: true,
        show_axis_planes: true,
        show_dock_overlay: false,
        show_disabled_layers: false,
        selected_layer: "all",
        surface_resolution: 33,
        surface_opacity: 0.72,
        height_exaggeration: 1,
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
        runtime_overlay: {
            ...base.runtime_overlay,
            ...(isRecord(source.runtime_overlay) ? source.runtime_overlay : {}),
        },
    };
}

export function normalizeWorldMapConfig(
    raw: WorldMapConfigPatch | Partial<WorldMapConfig> | null | undefined,
): WorldMapConfig {
    const defaults = createWorldMapConfig();
    const source = mergedSource(defaults, raw as WorldMapConfigPatch);
    const editor = source.editor;
    const document = source.document;
    const runtimeOverlay = source.runtime_overlay;
    const pagesX = int(document.pages_x, defaults.document.pages_x, 1, 32);
    const pagesY = int(document.pages_y, defaults.document.pages_y, 1, 32);
    const pagesZ = int(document.pages_z, defaults.document.pages_z, 1, 32);
    const viewCamera: WorldMapEditorViewCamera = editor.view_camera === "hero"
        ? "hero"
        : "development";
    let inputOwner: WorldMapEditorInputOwner = editor.input_owner === "hero"
        || editor.input_owner === "none"
        ? editor.input_owner
        : "inspect";
    if (viewCamera === "hero" && inputOwner === "inspect") inputOwner = "none";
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
        runtime_overlay: {
            enabled: runtimeOverlay.enabled !== false,
            near: runtimeOverlay.near !== false,
            mid: runtimeOverlay.mid !== false,
            far: runtimeOverlay.far !== false,
            preload: runtimeOverlay.preload === true,
        },
        show_grid: source.show_grid !== false,
        show_origin: source.show_origin !== false,
        show_surface: source.show_surface !== false,
        show_zones: source.show_zones !== false,
        show_records: source.show_records !== false,
        show_hero: source.show_hero !== false,
        show_axis_planes: source.show_axis_planes !== false,
        show_dock_overlay: source.show_dock_overlay === true,
        show_disabled_layers: source.show_disabled_layers === true,
        selected_layer: typeof selected === "string" && selected.trim() !== ""
            ? selected
            : "all",
        surface_resolution: int(source.surface_resolution, defaults.surface_resolution, 3, 65),
        surface_opacity: Math.max(0, Math.min(1, finite(source.surface_opacity, defaults.surface_opacity))),
        height_exaggeration: Math.max(0, Math.min(8, finite(source.height_exaggeration, defaults.height_exaggeration))),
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
    const runtimeOverlay = target.runtime_overlay;
    Object.assign(target, normalized);
    target.editor = editor;
    target.document = document;
    target.runtime_overlay = runtimeOverlay;
    Object.assign(editor, normalized.editor);
    Object.assign(document, normalized.document);
    Object.assign(runtimeOverlay, normalized.runtime_overlay);
    return target;
}
