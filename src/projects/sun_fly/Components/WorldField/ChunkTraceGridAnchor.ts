import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";
import type { ChunkLayerField } from "./ChunkLayerControl";
import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_OUT_ALPHA,
} from "./ChunkTierColors";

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
        "Y trace всегда отсчитывается от поверхности: вертикальные призмы — пороги |Y-дистанции| ГЕРОЯ до поверхности (амендмент §3.1), поднимать сетку за героем нельзя — пороги стали бы ложными.",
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

/**
 * Контракт «Зонирование от героя» (CHUNK_SYSTEM.md): стадии дебаг-раскраски.
 * `out` — за последней границей: в релизе объект там не рисуется, в дебаге
 * «призрак» Far-цветом с `CHUNK_TRACE_OUT_ALPHA`.
 */
export type ChunkTraceEffectiveZone = "near" | "mid" | "far" | "preload" | "out";

const EFFECTIVE_ZONE_RANK: Record<ChunkTraceEffectiveZone, number> = {
    near: 0,
    mid: 1,
    far: 2,
    preload: 3,
    out: 4,
};

export type ChunkTraceEffectiveVerticalZone = "near" | "mid" | "far" | "out";

/**
 * Вертикальная стадия от canonical Hero: Chebyshev-дистанция в клетках
 * `|heroCellY − surfaceCellY|` против порогов vertical-LOD-конфига владельца.
 * За far_end — стадия Out. Источник — Hero (ProductionFocus), НЕ камера;
 * с этапа 1.3 production vertical LOD тоже hero-driven (амендмент §3.1),
 * поэтому дебаг-зоны и фактическое упрощение согласованы.
 */
export const resolveEffectiveVerticalZone = (
    distanceCells: number,
    thresholds: {
        readonly near_end_cells: number;
        readonly fit_end_cells: number;
        readonly far_end_cells: number;
    },
): ChunkTraceEffectiveVerticalZone => {
    const distance = Math.abs(Number(distanceCells) || 0);
    if (distance < Math.max(0, thresholds.near_end_cells)) return "near";
    if (distance < Math.max(0, thresholds.fit_end_cells)) return "mid";
    if (distance < Math.max(0, thresholds.far_end_cells)) return "far";
    return "out";
};

/**
 * Та же вертикальная стадия из мировых координат: дистанция — разность
 * canonical cell-индексов Y (`round((y − originY) / cellSize)`) героя и
 * поверхности. Невалидный вход (нет героя/поверхности) → `near` (без
 * вертикального вклада). Опциональный `latch` (in-out, `heroCellY` = NaN до
 * первого кадра) квантует Y-клетку героя общим Schmitt-латчем
 * `resolveChunkTraceLatchedCell`: зона входит в geometry state key, и без
 * латча герой, зависший на границе Y-клетки у вертикального порога, дёргал бы
 * повторные re-upload сетки.
 */
export const resolveEffectiveVerticalZoneFromWorld = (
    heroWorldY: number,
    surfaceWorldY: number,
    originY: number,
    cellSize: number,
    thresholds: {
        readonly near_end_cells: number;
        readonly fit_end_cells: number;
        readonly far_end_cells: number;
    },
    latch?: { heroCellY: number },
): ChunkTraceEffectiveVerticalZone => {
    const size = Math.max(0.0001, Number(cellSize) || 1);
    const heroY = Number(heroWorldY);
    const surfaceY = Number(surfaceWorldY);
    if (!Number.isFinite(heroY) || !Number.isFinite(surfaceY)) return "near";
    const origin = Number(originY) || 0;
    const heroContinuousCellY = (heroY - origin) / size;
    let heroCellY = Math.round(heroContinuousCellY);
    if (latch) {
        heroCellY = resolveChunkTraceLatchedCell(heroContinuousCellY, latch.heroCellY);
        latch.heroCellY = heroCellY;
    }
    const surfaceCellY = Math.round((surfaceY - origin) / size);
    return resolveEffectiveVerticalZone(Math.abs(heroCellY - surfaceCellY), thresholds);
};

/**
 * Итоговая зона = max(горизонтальная, вертикальная) по рангу стадий
 * near < mid < far < preload < out. Preload остаётся preload (вертикальные
 * пороги не порождают preload); vertical=out переводит любую полосу в Out.
 */
export const combineEffectiveZones = (
    horizontal: ChunkTraceEffectiveZone,
    vertical: ChunkTraceEffectiveVerticalZone,
): ChunkTraceEffectiveZone => (
    EFFECTIVE_ZONE_RANK[vertical] >= EFFECTIVE_ZONE_RANK[horizontal]
        ? vertical
        : horizontal
);

/**
 * Презентация итоговой зоны: цвет — только токены `CHUNK_TIER_COLORS`
 * (Out = Far-цвет), альфа — `CHUNK_TRACE_OUT_ALPHA` для Out, иначе базовая
 * альфа полосы (inert-полосы сохраняют свою пониженную альфу).
 */
export const resolveEffectiveZonePresentation = (
    zone: ChunkTraceEffectiveZone,
    baseAlpha = 1,
): { color: string; alpha: number } => (zone === "out"
    ? { color: CHUNK_TIER_COLORS.far, alpha: CHUNK_TRACE_OUT_ALPHA }
    : { color: CHUNK_TIER_COLORS[zone], alpha: baseAlpha });

/**
 * Единственная реализация поля «Effective» секции Debug Display: дебаг-зоны
 * считаются от ГЕРОЯ (canonical residency-адрес), а не от камеры. Независим
 * от Grid Anchor: якорь — где стоит сетка, Effective — как её красить.
 * У volume-владельцев поле disabled с причиной (окна уже объёмные).
 */
export const createChunkTraceEffectiveField = (args: {
    model: Record<string, any>;
    key: string;
    onChange: (event?: { last?: boolean }) => void;
    disabled?: () => boolean;
    disabledReason?: () => string;
}): ChunkLayerField => ({
    id: "debug_effective_zones",
    label: "Effective (Зоны от героя)",
    model: args.model,
    key: args.key,
    kind: "boolean",
    disabled: args.disabled,
    disabledReason: args.disabledReason,
    onChange: args.onChange,
});

/** Общее описание поля Effective для ⓘ/Field Help (добавляет ChunkLayerControl). */
export const CHUNK_TRACE_EFFECTIVE_INFO: ConfigDescriptionItem = {
    name: "Effective",
    label: "Зоны от героя",
    desc: "Красит полосы трейса итоговой зоной от canonical Hero: Chebyshev-дистанция в клетках по всем осям — горизонталь по окнам полос, вертикаль по порогам vertical-LOD владельца; итог = max. За последней границей — стадия Out: Far-цвет с пониженной альфой (в релизе объект там не рисуется).",
    bullets: [
        "Считается от героя (ProductionFocus), не от камеры — с этапа 1.3 и production vertical LOD hero-driven (амендмент §3.1), поэтому дебаг-зоны и фактическое упрощение согласованы.",
        "Независим от Grid Anchor: якорь — где стоит сетка, Effective — как красить.",
        "Перекраска — по state key (смена клетки героя), не per-frame; Y-клетка героя латчится общим Schmitt-латчем 0.15 против дёргания на границе; residency/IDs/seed режим не читают.",
        "Если всё окно владельца в Out — весь трейс уходит в призрачную альфу.",
    ],
    showInInfo: false,
};

/** Гистерезис презентационного латча focus-клетки trace, в клетках. */
export const CHUNK_TRACE_FOCUS_LATCH_HYSTERESIS = 0.15;

/**
 * Schmitt-латч клеточной оси для презентации trace (паттерн
 * `WorldWindRegionLayout.resolveHystereticCellAxis`): переключение на новую
 * клетку только когда непрерывная координата ушла за границу с запасом
 * `hysteresis`. Латч ТОЛЬКО презентационный — residency его не читает.
 * NaN previous (первый кадр) принимает ближайшую клетку сразу.
 */
export const resolveChunkTraceLatchedCell = (
    continuousCell: number,
    previousCell: number,
    hysteresis = CHUNK_TRACE_FOCUS_LATCH_HYSTERESIS,
): number => {
    const continuous = Number(continuousCell);
    if (!Number.isFinite(continuous)) {
        return Number.isFinite(previousCell) ? previousCell : 0;
    }
    if (!Number.isFinite(previousCell)) return Math.round(continuous);
    if (continuous >= previousCell + 0.5 + hysteresis) {
        return Math.floor(continuous - hysteresis + 0.5);
    }
    if (continuous < previousCell - 0.5 - hysteresis) {
        return Math.floor(continuous + hysteresis + 0.5);
    }
    return previousCell;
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
