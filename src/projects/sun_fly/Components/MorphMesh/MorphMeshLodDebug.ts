import { Group } from "three";

import {
    ChunkLayerTraceView,
    type ChunkLayerTraceBand,
    type ChunkLayerTraceEffectiveInput,
    type ChunkLayerTraceFocusCellInput,
    type ChunkLayerTraceVerticalLevel,
} from "../WorldField/ChunkLayerTraceView";
import type { ChunkTraceHeroProbeInput } from "../WorldField/ChunkTraceHeroProbe";
import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_INERT_BAND_ALPHA,
} from "../WorldField/ChunkTierColors";

export type MorphMeshLodDebugInput = {
    /** Базовый размер куба (ProductionFocus.cellSize / WorldField.chunkSize). */
    cellSize: number;
    nearWindow: number;
    midWindow: number;
    farWindow: number;
    /** Canonical focus cell (ProductionFocus, unwrapped layout). */
    focusCellX: number;
    focusCellZ: number;
    /** Центр canonical focus-cell + база trace в MorphMesh-local (Grass-формула). */
    centerX: number;
    centerZ: number;
    baseY: number;
    /** Owner topology/config revision; непрерывное движение в неё не входит. */
    configRevision: string;
    /** Дочерний Vertical D; root Chunks D остаётся мастером через видимость Group. */
    verticalDebugEnabled: boolean;
    /** Планируемые границы тиров в клетках над поверхностью; null — нет политики. */
    verticalLod?: {
        nearEndCells: number;
        fitEndCells: number;
        farEndCells: number;
    } | null;
    /** Фактический активный vertical tier (production `_verticalLodTier`). */
    activeVerticalLevelId?: string | null;
    /** Подсветка focus-клетки героя (общий debug-контракт). */
    focusCell?: ChunkLayerTraceFocusCellInput;
    /** «Зонирование от героя» (контракт CHUNK_SYSTEM). */
    effective?: ChunkLayerTraceEffectiveInput;
    /** Additive copy of the same surface window at canonical Hero XYZ. */
    heroProbe?: ChunkTraceHeroProbeInput;
};

/**
 * Planned MorphMesh layout по Surface Chunk Debug Contract v2. Геометрия локальна
 * к canonical focus cell, WORLD_SCROLL уходит только в transform trace-root, а
 * при неподвижной cell нет geometry upload. Production visibility/frustum эту
 * сетку не отсекают.
 */
export class MorphMeshLodDebug extends Group {
    private readonly _trace = new ChunkLayerTraceView("MorphMeshLodLayoutTrace");
    private readonly _bands: ChunkLayerTraceBand[] = [
        { id: "near", outerWindow: 1, color: CHUNK_TIER_COLORS.near },
        { id: "mid", outerWindow: 1, color: CHUNK_TIER_COLORS.mid },
        { id: "far", outerWindow: 1, color: CHUNK_TIER_COLORS.far },
        // Preload отсутствует в runtime Morph terrain: inert-полоса контракта
        // единых 4 зон (внешнее реальное окно + 2, пониженная альфа).
        {
            id: "preload",
            outerWindow: 1,
            color: CHUNK_TIER_COLORS.preload,
            alpha: CHUNK_TRACE_INERT_BAND_ALPHA,
        },
    ];
    // Пер-tier 12-рёберные призмы: своя высота (near/fit/far end) и свой XZ
    // footprint (near/mid/far окно). Буферы переиспользуются — ноль аллокаций.
    private readonly _verticalLevels: ChunkLayerTraceVerticalLevel[] = [
        { id: "near_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.near, alpha: 0.85 },
        { id: "fit_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.mid, alpha: 0.6 },
        { id: "far_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.far, alpha: 0.4 },
    ];

    constructor() {
        super();
        this.name = "MorphMeshLodDebug";
        this.add(this._trace);
    }

    sync(input: MorphMeshLodDebugInput) {
        this.visible = true;
        this._bands[0].outerWindow = input.nearWindow;
        this._bands[1].outerWindow = input.midWindow;
        this._bands[2].outerWindow = input.farWindow;
        // Inert preload: синтетическое окно = внешнее реальное + 2 клетки.
        this._bands[3].outerWindow = input.farWindow + 2;
        const vertical = input.verticalLod;
        if (vertical) {
            this._verticalLevels[0].height = vertical.nearEndCells * input.cellSize;
            this._verticalLevels[0].outerWindow = input.nearWindow;
            this._verticalLevels[1].height = vertical.fitEndCells * input.cellSize;
            this._verticalLevels[1].outerWindow = input.midWindow;
            this._verticalLevels[2].height = vertical.farEndCells * input.cellSize;
            this._verticalLevels[2].outerWindow = input.farWindow;
        }
        this._trace.updateSurface({
            enabled: true,
            cellSize: input.cellSize,
            bands: this._bands,
            focusCellX: input.focusCellX,
            focusCellZ: input.focusCellZ,
            configRevision: input.configRevision,
            centerX: input.centerX,
            centerZ: input.centerZ,
            baseY: input.baseY,
            verticalDebugEnabled: input.verticalDebugEnabled && vertical != null,
            verticalLevels: vertical ? this._verticalLevels : [],
            activeVerticalLevelId: input.activeVerticalLevelId ?? null,
            focusCell: input.focusCell,
            effective: input.effective,
            heroProbe: input.heroProbe,
        });
    }

    hide() {
        this.visible = false;
        this._trace.hide();
    }

    dispose() {
        this._trace.dispose();
        this.removeFromParent();
    }
}
