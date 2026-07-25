/**
 * Общая вертикальная политика surface_shell-владельцев (CHUNK_SYSTEM
 * «Вертикальная видимость surface-систем»): |Y-дистанция| canonical Hero до
 * фактической поверхности в клетках базового куба (амендмент §3.1, этап 1.3;
 * камера — только frustum/visibility) выбирает стабильный tier
 * `near / fit / far / off` с мёртвой зоной Шмитта, а плавный вес детализации
 * гасит качество между fit и far. Полёт по Y меняет только representation
 * quality; XZ identity, retained records и адреса чанков не пересеиваются.
 *
 * Владельцы мигрируют по одному (Trees — первый, затем Grass, Morph, Objects);
 * общий switch запрещён. Каждый owner хранит свой config этой формы и сам
 * решает, что означает tier (бюджеты, разрешение, asset tier, hide).
 */

export type SurfaceVerticalLod = "near" | "fit" | "far" | "off";

/**
 * Id уровня v2-trace (`near_end/fit_end/far_end`) для фактического активного
 * vertical tier владельца; `off` — активной призмы нет. Единый маппинг всех
 * surface-owners для подсветки активной призмы (transform/uniform, без rebuild).
 */
export const surfaceVerticalLodTraceLevelId = (
    tier: SurfaceVerticalLod,
): string | null => (tier === "off" ? null : `${tier}_end`);

/**
 * Единая вертикальная метрика политики: |дистанция по Y| между canonical
 * Hero-якорем и поверхностью, в клетках (амендмент §3.1: не камера).
 * РАССТОЯНИЕ, а не «высота над поверхностью»: прежний кламп `max(0, …)`
 * давал вечный near из-под мира — герой под поверхностью с дистанции D
 * обязан давать тот же tier, что над ней с D. Все четыре surface-владельца
 * обязаны считать дистанцию этим helper-ом.
 */
export const surfaceVerticalDistanceCells = (
    heroY: number,
    surfaceY: number,
    cellSize: number,
): number => (
    Math.abs((Number(heroY) || 0) - (Number(surfaceY) || 0))
        / Math.max(0.0001, Number(cellSize) || 1)
);

export type SurfaceVerticalLodConfig = {
    enabled: boolean;
    /** Конец полной детализации, в клетках базового куба над поверхностью. */
    near_end_cells: number;
    /** Конец среднего качества; дальше вес детализации плавно падает. */
    fit_end_cells: number;
    /** Конец видимости слоя: выше tier становится `off`. */
    far_end_cells: number;
    /** Мёртвая зона Шмитта у каждой границы против мигания на границе. */
    hysteresis_cells: number;
    /**
     * Временнóе сглаживание применения веса (сек): при быстром подъёме
     * детализация догоняет цель экспоненциально, а не скачком в кадр
     * пересечения. 0 = мгновенно. Если owner не применяет temporal smoothing
     * в production path, общий GUI скрывает поле либо показывает его disabled
     * с точной причиной; молча игнорировать редактируемое значение запрещено.
     */
    smoothing_s: number;
};

const SURFACE_VERTICAL_LODS: readonly SurfaceVerticalLod[] = ["near", "fit", "far", "off"];

const smootherstep01 = (value: number) => {
    const t = Math.max(0, Math.min(1, Number(value) || 0));
    return t * t * t * (t * (t * 6 - 15) + 10);
};

const lodBoundaryAfter = (index: number, config: SurfaceVerticalLodConfig) => {
    if (index === 0) return config.near_end_cells;
    if (index === 1) return config.fit_end_cells;
    return config.far_end_cells;
};

/** Стабильный вертикальный tier с мёртвой зоной Шмитта у каждой границы. */
export function resolveSurfaceVerticalLod(
    distanceCells: number,
    previous: SurfaceVerticalLod,
    config: SurfaceVerticalLodConfig,
): SurfaceVerticalLod {
    const distance = Math.max(0, Math.abs(Number(distanceCells) || 0));
    const hysteresis = Math.max(0, Number(config.hysteresis_cells) || 0);
    let index = Math.max(0, SURFACE_VERTICAL_LODS.indexOf(previous));

    while (index < SURFACE_VERTICAL_LODS.length - 1
        && distance > lodBoundaryAfter(index, config) + hysteresis) {
        index += 1;
    }
    while (index > 0 && distance < lodBoundaryAfter(index - 1, config) - hysteresis) {
        index -= 1;
    }
    return SURFACE_VERTICAL_LODS[index];
}

/** Плавный вес детализации 1→0 между fit_end и far_end (без скачка на off). */
export function computeSurfaceRepresentationWeight(
    distanceCells: number,
    config: SurfaceVerticalLodConfig,
) {
    const distance = Math.max(0, Math.abs(Number(distanceCells) || 0));
    const span = Math.max(0.0001, config.far_end_cells - config.fit_end_cells);
    return 1 - smootherstep01((distance - config.fit_end_cells) / span);
}

export function createSurfaceVerticalLodConfig(): SurfaceVerticalLodConfig {
    // Калибровка к масштабу сцены (этап 1.2): при base cell 5 пороги дают
    // 30 / 75 / 200 wu над поверхностью — прежние 2/4/12 (10/20/60 wu)
    // схлопывали detail уже на обычной крейсерской высоте. Сейвы не
    // мигрируются: сохранённые значения владельцев остаются как есть.
    return {
        enabled: false,
        near_end_cells: 6,
        fit_end_cells: 15,
        far_end_cells: 40,
        hysteresis_cells: 0.35,
        smoothing_s: 0.9,
    };
}

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
};

/**
 * Нормализация сохранённого блока: границы упорядочиваются near ≤ fit ≤ far и
 * снапаются к целым клеткам базового куба (Единообразие owner-групп: пороги
 * задаются только в целых клетках, шаг 1). Гистерезис порогом не является и
 * остаётся дробным.
 */
export function normalizeSurfaceVerticalLodConfig(
    source: unknown,
    defaults: SurfaceVerticalLodConfig = createSurfaceVerticalLodConfig(),
): SurfaceVerticalLodConfig {
    const raw = (source && typeof source === "object" ? source : {}) as Record<string, unknown>;
    const nearEnd = Math.round(clampNumber(raw.near_end_cells, defaults.near_end_cells, 0, 512));
    const fitEnd = Math.max(nearEnd, Math.round(clampNumber(raw.fit_end_cells, defaults.fit_end_cells, 0, 512)));
    const farEnd = Math.max(fitEnd, Math.round(clampNumber(raw.far_end_cells, defaults.far_end_cells, 0, 1024)));
    return {
        enabled: raw.enabled === true,
        near_end_cells: nearEnd,
        fit_end_cells: fitEnd,
        far_end_cells: farEnd,
        hysteresis_cells: clampNumber(raw.hysteresis_cells, defaults.hysteresis_cells, 0, 32),
        smoothing_s: clampNumber(raw.smoothing_s, defaults.smoothing_s, 0, 10),
    };
}
