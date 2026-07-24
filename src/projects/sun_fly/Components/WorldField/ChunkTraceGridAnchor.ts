import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";
import type { ChunkLayerField } from "./ChunkLayerControl";

/**
 * Общий презентационный режим привязки debug chunk-trace (одна реализация для
 * всех owners, правило Grid Anchor в CHUNK_SYSTEM.md):
 *
 * - `world` — корень trace приклеен к canonical focus cell в layout-пространстве:
 *   линии совпадают с границами клеток контента, едут с миром при WORLD_SCROLL и
 *   re-snap-аются на одну клетку при смене focus cell;
 * - `hero` — корень trace держится на канонической scene-позиции Hero из
 *   `ProductionFocus` (`origin + heroLayout + layoutScrollOffset`, без
 *   квантования в клетку): линии неподвижны вокруг героя, контент течёт сквозь
 *   них; смысл линий — структура residency-окна.
 *
 * Режим НЕ читают residency, retained records, seeds, lifecycle и frustum:
 * это presentation-слой trace, меняющий только transform корня. Geometry
 * rebuild policy от режима не зависит.
 */
export type ChunkTraceGridAnchorMode = "world" | "hero";

export const CHUNK_TRACE_GRID_ANCHOR_DEFAULT: ChunkTraceGridAnchorMode = "world";

export const normalizeChunkTraceGridAnchor = (
    value: unknown,
): ChunkTraceGridAnchorMode => (value === "hero" ? "hero" : CHUNK_TRACE_GRID_ANCHOR_DEFAULT);

/**
 * Единственная реализация поля «Grid Anchor» секции Debug Display: владелец
 * передаёт только свой config-объект, ключ и save-callback. Два коротких
 * варианта автоматически получают общий segmented-control.
 */
export const createChunkTraceGridAnchorField = (args: {
    model: Record<string, any>;
    key: string;
    onChange: (event?: { last?: boolean }) => void;
    /** Owner-availability (например, Wind Legacy Slab): disabled с причиной. */
    disabled?: () => boolean;
    disabledReason?: () => string;
}): ChunkLayerField => ({
    id: "debug_grid_anchor",
    label: "Grid Anchor (Якорь сетки)",
    model: args.model,
    key: args.key,
    kind: "select",
    options: { world: "world", hero: "hero" },
    disabled: args.disabled,
    disabledReason: args.disabledReason,
    onChange: args.onChange,
});

/**
 * Общее описание поля для ⓘ/Field Help; `ChunkLayerControl` добавляет его
 * автоматически, когда владелец объявил gridAnchor. Второй текст в owner
 * GuiMeta не дублируется.
 */
export const CHUNK_TRACE_GRID_ANCHOR_INFO: ConfigDescriptionItem = {
    name: "Grid Anchor",
    label: "Якорь сетки",
    desc: "Презентационная привязка debug-trace: world приклеивает линии к каноническим клеткам контента (при WORLD_SCROLL едут с миром, re-snap на клетку), hero держит корень trace на канонической scene-позиции Hero без квантования — линии неподвижны вокруг героя, контент течёт сквозь них.",
    bullets: [
        "world — линии показывают границы канонических клеток контента.",
        "hero — линии показывают структуру residency-окна вокруг героя (как решётка MorphMesh).",
        "Оси hero: volume-владелец (IslandField) следует за героем по XYZ; surface-владельцы (Morph terrain, Grass, Trees, Surface Objects) и Wind Region Grid — только по XZ.",
        "Y trace всегда отсчитывается от поверхности: вертикальные призмы — пороги высоты КАМЕРЫ над поверхностью, поднимать сетку за героем нельзя — пороги стали бы ложными.",
        "Режим меняет только transform корня trace: residency, records, seeds, lifecycle и frustum его не читают; geometry rebuild policy не меняется.",
        "Без валидного Hero/Production Focus режим hero временно ведёт себя как world.",
    ],
    showInInfo: false,
};

/**
 * Единственная реализация поля «Focus Cell» (подсветка клетки героя) секции
 * Debug Display. Прецедент — Wind `show_focus_cell`; Wind сохраняет своё поле,
 * остальные владельцы используют эту фабрику. Default on (внутри D).
 */
export const createChunkTraceFocusCellField = (args: {
    model: Record<string, any>;
    key: string;
    onChange: (event?: { last?: boolean }) => void;
}): ChunkLayerField => ({
    id: "debug_show_focus_cell",
    label: "Focus Cell (Клетка героя)",
    model: args.model,
    key: args.key,
    kind: "boolean",
    onChange: args.onChange,
});

/** Общее описание поля Focus Cell для ⓘ/Field Help (добавляет ChunkLayerControl). */
export const CHUNK_TRACE_FOCUS_CELL_INFO: ConfigDescriptionItem = {
    name: "Focus Cell",
    label: "Клетка героя",
    desc: "Одноклеточный 12-рёберный бокс на canonical focus-клетке героя (цвет — общий токен CHUNK_TRACE_FOCUS_COLOR). Работает внутри D: в world стоит в центре сетки, в hero идёт ступенькой по клеткам при неподвижных линиях.",
    bullets: [
        "Позиция меняется transform-ом; геометрия бокса не пересобирается.",
        "Помечает канонический residency-адрес (ProductionFocus), а не камеру.",
    ],
    showInInfo: false,
};

export type ChunkTraceGridAnchorFocusLike = {
    /** Canonical focus cell по осям, в клетках. */
    readonly focusCellX: number;
    readonly focusCellY: number;
    readonly focusCellZ: number;
    /** Размер базового куба, world units. */
    readonly cellSize: number;
    /** Canonical layout-позиция Hero (без квантования); та же система координат,
     * что `focusCell * cellSize`. */
    readonly heroLayoutX: number;
    readonly heroLayoutY: number;
    readonly heroLayoutZ: number;
    /** `false`, когда Hero/Production Focus недоступен — hero падает в world. */
    readonly heroValid: boolean;
};

export type ChunkTraceGridAnchorAxes = {
    x: boolean;
    y: boolean;
    z: boolean;
};

/** Полный hero-follow всех осей (volume_3d владельцы, например IslandField). */
export const CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ: Readonly<ChunkTraceGridAnchorAxes> = {
    x: true,
    y: true,
    z: true,
};

/** Только XZ: surface-owners и WorldWind (fixed region Y сохраняется). */
export const CHUNK_TRACE_GRID_ANCHOR_AXES_XZ: Readonly<ChunkTraceGridAnchorAxes> = {
    x: true,
    y: false,
    z: true,
};

/**
 * Разрешает якорь trace-корня в layout-координатах владельца. `world` (или
 * недоступный Hero) — центр canonical focus cell; `hero` — canonical позиция
 * Hero без квантования по осям из `axes`, остальные оси остаются world.
 */
export const resolveChunkTraceGridAnchor = (
    mode: ChunkTraceGridAnchorMode,
    focus: ChunkTraceGridAnchorFocusLike,
    axes: Readonly<ChunkTraceGridAnchorAxes>,
    out: { x: number; y: number; z: number },
) => {
    const cellSize = Number(focus.cellSize) || 0;
    out.x = (Number(focus.focusCellX) || 0) * cellSize;
    out.y = (Number(focus.focusCellY) || 0) * cellSize;
    out.z = (Number(focus.focusCellZ) || 0) * cellSize;
    if (mode !== "hero" || focus.heroValid !== true) return out;
    if (axes.x) out.x = Number(focus.heroLayoutX) || 0;
    if (axes.y) out.y = Number(focus.heroLayoutY) || 0;
    if (axes.z) out.z = Number(focus.heroLayoutZ) || 0;
    return out;
};
