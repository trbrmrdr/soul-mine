import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import type {
    ChunkLayerTraceBand,
    ChunkLayerTraceVerticalLevel,
    SurfaceChunkTraceInput,
} from "../WorldField/ChunkLayerTraceView";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import type { SurfaceVerticalLodConfig } from "../WorldField/SurfaceVerticalLodPolicy";
import type {
    ChunkTraceEffectiveVerticalZone,
    ChunkTraceGridAnchorMode,
} from "../WorldField/ChunkTraceGridAnchor";

/**
 * Каноническая residency и Surface Chunk Debug Contract v2 для НАЗЕМНЫХ деревьев.
 *
 * Модуль намеренно не импортирует ни рендерер, ни Three, ни Tweakpane: чистые
 * функции residency/trace тестируются headless, а `TreeChunkLodRenderer` только
 * вызывает их. Островные деревья сюда не входят — их residency принадлежит
 * `IslandField` (см. `IslandTreeRenderer`).
 */

export type TreeLodBand = "near" | "mid" | "far" | "preload";

/** Окно активных чанков `WorldField` в sampling field-space (fallback residency). */
export type TreeResidencyWindow = {
    chunkSize: number;
    centerChunkX: number;
    centerChunkZ: number;
    centerFieldX: number;
    centerFieldZ: number;
};

export type TreeResidencyFocus = {
    /**
     * Дискретная sampling-field клетка фокуса: по ней классифицируются
     * Near/Mid/Far/Preload и центрируется v2 trace. Совпадает с индексом чанка
     * `Math.round(fieldAxis / chunkSize)`, который использует `forEachChunk`.
     */
    focusCellX: number;
    focusCellZ: number;
    /** Непрерывный центр окна (sampling field) для edge fade и Center Exclusion. */
    centerFieldX: number;
    centerFieldZ: number;
    /** `true`, когда адрес выбрал canonical `ProductionFocus` (без камеры). */
    fromProductionFocus: boolean;
};

/**
 * Residency-адрес наземных деревьев.
 *
 * При наличии canonical `ProductionFocus` scene-позиция Hero проецируется в ту же
 * sampling field, где живут чанки: `worldToFieldXZ` аффинна, поэтому
 * `heroField = windowCenterField + (heroWorld - origin)` точно, без импорта
 * concrete `WorldField`. Камера в вычисление не входит вообще — движение и поворот
 * камеры не могут изменить focus cell, IDs или residency center.
 *
 * Без snapshot остаётся fallback на центр окна `WorldField` (тоже Hero-driven и
 * camera-independent), поэтому слой работает и до подключения integration hook.
 */
export function resolveTreeResidencyFocus(
    productionFocus: ProductionFocusSnapshot | null | undefined,
    window: TreeResidencyWindow,
    originX: number,
    originZ: number,
): TreeResidencyFocus {
    const chunkSize = Math.max(0.0001, Number(window.chunkSize) || 1);
    if (productionFocus?.valid) {
        const hero = productionFocus.heroWorldPosition;
        const heroFieldX = window.centerFieldX + (hero.x - originX);
        const heroFieldZ = window.centerFieldZ + (hero.z - originZ);
        return {
            focusCellX: Math.round(heroFieldX / chunkSize),
            focusCellZ: Math.round(heroFieldZ / chunkSize),
            centerFieldX: heroFieldX,
            centerFieldZ: heroFieldZ,
            fromProductionFocus: true,
        };
    }
    return {
        focusCellX: Math.round(Number(window.centerChunkX) || 0),
        focusCellZ: Math.round(Number(window.centerChunkZ) || 0),
        centerFieldX: Number(window.centerFieldX) || 0,
        centerFieldZ: Number(window.centerFieldZ) || 0,
        fromProductionFocus: false,
    };
}

/**
 * Чебышёв-классификация полосы по расстоянию в клетках от focus cell. Внутренняя
 * граница каждой зоны равна внешней предыдущей, поэтому зоны не пересекаются.
 */
export function classifyTreeLodBand(
    distanceCells: number,
    nearChunks: number,
    midChunks: number,
    farChunks: number,
): TreeLodBand {
    const distance = Math.max(0, Math.floor(Number(distanceCells) || 0));
    if (distance <= nearChunks) return "near";
    if (distance <= midChunks) return "mid";
    if (distance <= farChunks) return "far";
    return "preload";
}

const chunkRadiusToOddWindow = (radius: number) => Math.max(1, Math.round(Number(radius) || 0)) * 2 + 1;

export type TreeSurfaceTraceConfig = {
    nearChunks: number;
    midChunks: number;
    farChunks: number;
    preloadChunks: number;
    verticalLod: SurfaceVerticalLodConfig;
    /** Owner-owned vertical `D`: рисовать XY/ZY сечения и tier-призмы. */
    verticalDebugEnabled: boolean;
    /** Сохранённое смещение Y trace-сетки. */
    heightOffset: number;
    /** Презентационный якорь trace: world | hero (Grid Anchor, XZ); default world. */
    gridAnchor?: ChunkTraceGridAnchorMode;
    /** Подсветка focus-клетки героя (общий debug-контракт); default off. */
    showFocusCell?: boolean;
    /** Вертикальное смещение canonical Hero над плоскостью сетки (local Y). */
    heroOffsetY?: number;
    /** Фактический активный vertical tier (id уровня v2-trace); null — нет. */
    activeVerticalLevelId?: string | null;
    /** «Зонирование от героя» (контракт CHUNK_SYSTEM): вертикальная стадия. */
    effective?: {
        enabled: boolean;
        verticalZone: ChunkTraceEffectiveVerticalZone;
    };
};

/**
 * Строит вход Surface Chunk Debug Contract v2 из canonical residency и config.
 *
 * Сетка адресуется относительно focus cell в sampling field-space рендерера, а
 * непрерывный WORLD_SCROLL применяется transform-ом родительской группы (записи
 * деревьев живут в том же локальном поле). Geometry не зависит от позиции: она
 * пересобирается только при изменении `configRevision` (cellSize/окна/пороги/
 * offset), а смена focus cell лишь сдвигает `centerX/centerZ`.
 */
export function buildTreeSurfaceTraceInput(
    focus: Pick<TreeResidencyFocus, "focusCellX" | "focusCellZ">
        & Partial<Pick<TreeResidencyFocus, "centerFieldX" | "centerFieldZ">>,
    cellSize: number,
    baseY: number,
    config: TreeSurfaceTraceConfig,
): SurfaceChunkTraceInput {
    const safeCell = Math.max(0.0001, Number(cellSize) || 1);
    const near = chunkRadiusToOddWindow(config.nearChunks);
    const mid = Math.max(near, chunkRadiusToOddWindow(config.midChunks));
    const far = Math.max(mid, chunkRadiusToOddWindow(config.farChunks));
    const preload = Math.max(
        far,
        chunkRadiusToOddWindow(Math.max(0, config.farChunks) + Math.max(0, config.preloadChunks)),
    );

    // Цвета тиров — только общие токены ChunkTierColors; локальные HEX запрещены.
    const bands: ChunkLayerTraceBand[] = [
        { id: "near", outerWindow: near, color: CHUNK_TIER_COLORS.near },
        { id: "mid", outerWindow: mid, color: CHUNK_TIER_COLORS.mid },
        { id: "far", outerWindow: far, color: CHUNK_TIER_COLORS.far },
        { id: "preload", outerWindow: preload, color: CHUNK_TIER_COLORS.preload },
    ];

    // Каждый вертикальный tier — отдельный XZ footprint (Near/Mid/Far окно) и
    // собственный высотный порог; из них view рисует 12 рёбер + XY/ZY сечение.
    const vertical = config.verticalLod;
    const verticalLevels: ChunkLayerTraceVerticalLevel[] = [
        { id: "near_end", height: Math.max(0, vertical.near_end_cells) * safeCell, outerWindow: near, color: CHUNK_TIER_COLORS.near, alpha: 0.85 },
        { id: "fit_end", height: Math.max(0, vertical.fit_end_cells) * safeCell, outerWindow: mid, color: CHUNK_TIER_COLORS.mid, alpha: 0.6 },
        { id: "far_end", height: Math.max(0, vertical.far_end_cells) * safeCell, outerWindow: far, color: CHUNK_TIER_COLORS.far, alpha: 0.4 },
    ];

    // Только config/topology-данные: непрерывное движение (scroll, полёт) в ключ
    // не входит, поэтому geometry не пересобирается покадрово.
    const configRevision = [
        safeCell.toFixed(4),
        near,
        mid,
        far,
        preload,
        Math.round(vertical.near_end_cells),
        Math.round(vertical.fit_end_cells),
        Math.round(vertical.far_end_cells),
        Number(config.heightOffset || 0).toFixed(3),
    ].join("|");

    // Grid Anchor hero: непрерывный residency-центр (Hero, спроецированный в
    // sampling field, без квантования) вместо центра focus-клетки. Меняется
    // только transform trace-root; residency/records/seed режим не читают.
    // Без переданного continuous-центра hero честно ведёт себя как world.
    const heroAnchored = config.gridAnchor === "hero"
        && Number.isFinite(Number(focus.centerFieldX))
        && Number.isFinite(Number(focus.centerFieldZ));
    const centerX = heroAnchored ? Number(focus.centerFieldX) : focus.focusCellX * safeCell;
    const centerZ = heroAnchored ? Number(focus.centerFieldZ) : focus.focusCellZ * safeCell;

    return {
        enabled: true,
        cellSize: safeCell,
        bands,
        focusCellX: focus.focusCellX,
        focusCellZ: focus.focusCellZ,
        configRevision,
        // Центр канонической focus-клетки (или Hero-якорь) в локальном
        // (sampling field) кадре группы.
        centerX,
        centerZ,
        baseY,
        verticalDebugEnabled: config.verticalDebugEnabled === true,
        verticalLevels,
        // Фактическое production-состояние вертикали владельца.
        activeVerticalLevelId: config.activeVerticalLevelId ?? null,
        // Подсветка клетки героя: центр всегда world-anchor (снап к клетке),
        // поэтому в hero-режиме бокс идёт ступенькой при неподвижной сетке.
        focusCell: {
            enabled: config.showFocusCell === true,
            centerX: focus.focusCellX * safeCell,
            centerZ: focus.focusCellZ * safeCell,
            heroOffsetY: Number(config.heroOffsetY) || 0,
        },
        effective: config.effective,
        gridAnchorMode: config.gridAnchor ?? "world",
    };
}
