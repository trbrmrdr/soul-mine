import { Group, Vector3 } from "three";

import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_LATTICE_ALPHA,
} from "./ChunkTierColors";
import {
    CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
    resolveChunkTraceGridAnchor,
    type ChunkTraceGridAnchorFocusLike,
} from "./ChunkTraceGridAnchor";
import {
    ChunkVolumeTraceView,
    type ChunkVolumeTraceBand,
    type ChunkVolumeTraceMetrics,
} from "./ChunkVolumeTraceView";
import type { HeroLatticeConfig } from "./HeroLatticeConfig";
import type { ProductionFocusSnapshot } from "./ProductionFocus";

/** Порт WorldField, достаточный решётке: canonical layout-root и размер куба. */
export type HeroLatticeWorldFieldPort = {
    readonly chunkConfig: { readonly chunkSize: number };
    layoutFieldToWorldPosition(
        fieldX: number,
        fieldZ: number,
        y?: number,
        out?: Vector3,
    ): Vector3;
    readonly origin: Readonly<Vector3>;
};

/**
 * Общий Hero Lattice («Единая презентация чанков»): ОДИН инстанс на
 * приложение, бледная (CHUNK_TRACE_LATTICE_ALPHA) клеточная решётка вокруг
 * canonical Hero по XZ и Y — подложка, поверх которой владельцы рисуют свои
 * насыщенные highlight-слои. Состав: 4 вложенных XYZ-куба N/M/F/Preload
 * (цвета CHUNK_TIER_COLORS), near — полная XYZ-разлиновка (Y-уровни = её
 * XZ-срезы), mid — грани, far/preload — рамки; латченный белый focus-бокс —
 * внутри общего `ChunkVolumeTraceView`.
 *
 * Решётка — не владелец: residency/records/seed отсутствуют; canonical focus
 * приходит презентационным каналом `ChunkTraceFrameFocus`. Без снапшота
 * решётка стоит на layout-нуле (cell 0) в режиме world. Debug Off — нулевая
 * стоимость (одно сравнение); geometry rebuild только по state key
 * (окна/anchor-режим), непрерывное движение и смена клетки — transform-only.
 */
export class HeroLatticeTrace extends Group {
    readonly config: HeroLatticeConfig;
    private readonly _view = new ChunkVolumeTraceView({
        name: "HeroLatticeTraceView",
        renderOrder: 30,
    });
    private readonly _rootWorld = new Vector3();
    private readonly _anchor = { x: 0, y: 0, z: 0 };
    private readonly _focusLike: {
        focusCellX: number;
        focusCellY: number;
        focusCellZ: number;
        cellSize: number;
        heroLayoutX: number;
        heroLayoutY: number;
        heroLayoutZ: number;
        heroValid: boolean;
    } = {
        focusCellX: 0,
        focusCellY: 0,
        focusCellZ: 0,
        cellSize: 1,
        heroLayoutX: 0,
        heroLayoutY: 0,
        heroLayoutZ: 0,
        heroValid: false,
    };
    private _bands: ChunkVolumeTraceBand[] = [];
    private _bandsKey = "";

    constructor(config: HeroLatticeConfig) {
        super();
        this.name = "HeroLatticeTrace";
        this.config = config;
        this.visible = false;
        this.add(this._view);
    }

    getMetrics(): ChunkVolumeTraceMetrics {
        return this._view.getMetrics();
    }

    /** Кол-во вершин текущей решётки (drawRange) — для вершинного бюджета. */
    getVertexCount() {
        const geometry = (this._view as unknown as { _geometry?: { drawRange?: { count: number } } })._geometry;
        const count = geometry?.drawRange?.count ?? 0;
        return Number.isFinite(count) ? Math.max(0, count) : 0;
    }

    update(
        worldField: HeroLatticeWorldFieldPort | null,
        focus: ProductionFocusSnapshot | null,
    ) {
        if (this.config.enabled !== true || !worldField) {
            this.hide();
            return;
        }
        // Canonical layout-root: world = origin + layout + layoutScrollOffset.
        // НЕ sampling-field shift legacy-вью — решётка живёт в layout-space.
        worldField.layoutFieldToWorldPosition(0, 0, worldField.origin.y, this._rootWorld);
        this.position.copy(this._rootWorld);
        this.visible = true;

        const cellSize = Math.max(0.0001, Number(worldField.chunkConfig.chunkSize) || 1);
        const heroValid = focus?.valid === true;
        const like = this._focusLike;
        like.cellSize = cellSize;
        like.heroValid = heroValid;
        if (heroValid && focus) {
            like.focusCellX = focus.focusCell.x;
            like.focusCellY = focus.focusCell.y;
            like.focusCellZ = focus.focusCell.z;
            like.heroLayoutX = focus.canonicalLayoutPosition.x;
            like.heroLayoutY = focus.canonicalLayoutPosition.y;
            like.heroLayoutZ = focus.canonicalLayoutPosition.z;
        } else {
            // Без снапшота (лаборатории/конфигурации без publish): cell 0,
            // режим hero ведёт себя как world — общий контракт Grid Anchor.
            like.focusCellX = 0;
            like.focusCellY = 0;
            like.focusCellZ = 0;
            like.heroLayoutX = 0;
            like.heroLayoutY = 0;
            like.heroLayoutZ = 0;
        }
        resolveChunkTraceGridAnchor(
            this.config.debug.grid_anchor,
            like as ChunkTraceGridAnchorFocusLike,
            CHUNK_TRACE_GRID_ANCHOR_AXES_XYZ,
            this._anchor,
        );

        this._view.updateVolume({
            enabled: true,
            cellSize,
            bands: this._resolveBands(),
            focusCellX: like.focusCellX,
            focusCellY: like.focusCellY,
            focusCellZ: like.focusCellZ,
            configRevision: this._bandsKey,
            centerX: this._anchor.x,
            centerY: this._anchor.y,
            centerZ: this._anchor.z,
            heightOffset: this.config.debug.height_offset,
            focusCellHighlightEnabled: this.config.debug.show_focus_cell === true,
            gridAnchorMode: this.config.debug.grid_anchor,
        });
    }

    hide() {
        if (!this.visible) return;
        this.visible = false;
        this._view.hide();
    }

    dispose() {
        this.hide();
        this._view.dispose();
        this.removeFromParent();
    }

    /**
     * Полосы пересоздаются только при смене окон (иначе — стабильный массив,
     * state key вниз не дёргается). Насыщенность подложки — единый токен
     * CHUNK_TRACE_LATTICE_ALPHA; highlight-слои владельцев рисуются поверх
     * своей полной альфой.
     */
    private _resolveBands(): readonly ChunkVolumeTraceBand[] {
        const windows = this.config.windows;
        const key = `${windows.near}|${windows.mid}|${windows.far}|${windows.preload}`;
        if (key === this._bandsKey) return this._bands;
        this._bandsKey = key;
        this._bands = [
            {
                id: "near",
                window: windows.near,
                color: CHUNK_TIER_COLORS.near,
                alpha: CHUNK_TRACE_LATTICE_ALPHA,
                lattice: "volume",
            },
            {
                id: "mid",
                window: windows.mid,
                color: CHUNK_TIER_COLORS.mid,
                alpha: CHUNK_TRACE_LATTICE_ALPHA,
                lattice: "faces",
            },
            {
                id: "far",
                window: windows.far,
                color: CHUNK_TIER_COLORS.far,
                alpha: CHUNK_TRACE_LATTICE_ALPHA,
            },
            {
                id: "preload",
                window: windows.preload,
                color: CHUNK_TIER_COLORS.preload,
                alpha: CHUNK_TRACE_LATTICE_ALPHA,
            },
        ];
        return this._bands;
    }
}
