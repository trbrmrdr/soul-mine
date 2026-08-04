import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ChunkLayerField } from "./ChunkLayerControl";
import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_OUT_ALPHA,
} from "./ChunkTierColors";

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
 * считаются от ГЕРОЯ (canonical residency-адрес), а не от камеры. Независимы
 * от additive Hero Probe: основной trace остаётся на world/content topology.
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
        "Независим от Hero Probe: основной trace остаётся world/content, Probe строит owner topology вокруг Hero и отдельно подсвечивает domain-пересечения.",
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
