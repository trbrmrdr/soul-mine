import {
    BufferGeometry,
    Color,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import { ChunkTraceGeometryBuilder } from "./ChunkTraceGeometry";

export type ChunkVolumeTraceBand = {
    id: string;
    /** Полное нечётное окно зоны в клетках. */
    window: number;
    /** Только токены `CHUNK_TIER_COLORS` (правило «Единообразие owner-групп»). */
    color: string | number;
};

export type ChunkVolumeTraceInput = {
    enabled: boolean;
    cellSize: number;
    bands: readonly ChunkVolumeTraceBand[];
    /** Canonical focus cell — state key активной адресации, не геометрии. */
    focusCellX: number;
    focusCellY: number;
    focusCellZ: number;
    /** Owner topology/config revision; непрерывное движение в неё не входит. */
    configRevision: string | number;
    /**
     * Якорь корня в local-space родителя (Grid Anchor уже применён владельцем):
     * world — центр canonical focus cell, hero — canonical позиция Hero.
     */
    centerX: number;
    centerY: number;
    centerZ: number;
    /** Trace Height Offset, world — additive Y поверх якоря. */
    heightOffset: number;
};

export type ChunkVolumeTraceMetrics = {
    activeStateUpdates: number;
    geometryUploads: number;
    bufferAllocations: number;
};

export type ChunkVolumeTraceViewOptions = {
    name: string;
    opacity?: number;
    renderOrder?: number;
};

/**
 * Общий volume trace объёмных владельцев: вложенные Near/Mid/Far/Preload
 * XYZ-рамки по 12 рёбер одним LineSegments draw. Геометрия локальна к якорю и
 * пересобирается только по state key (cellSize/bands/config revision);
 * непрерывное движение (включая WORLD_SCROLL) и Grid Anchor меняют только
 * transform корня. Общий depth-режим trace: depthTest on, depthWrite off.
 */
export class ChunkVolumeTraceView extends Group {
    protected readonly _geometry = new BufferGeometry();
    protected readonly _material: LineBasicMaterial;
    protected readonly _lines: LineSegments;
    protected readonly _builder = new ChunkTraceGeometryBuilder();
    private readonly _bandColor = new Color();
    private _geometryKey = "";
    private _activeKey = "";
    private readonly _metrics: ChunkVolumeTraceMetrics = {
        activeStateUpdates: 0,
        geometryUploads: 0,
        bufferAllocations: 0,
    };

    constructor(options: ChunkVolumeTraceViewOptions) {
        super();
        this.name = options.name;
        this._material = new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: options.opacity ?? 0.72,
            depthTest: true,
            depthWrite: false,
            toneMapped: false,
        });
        this._lines = new LineSegments(this._geometry, this._material);
        this._lines.name = `${options.name}:Lines`;
        this._lines.frustumCulled = false;
        this._lines.renderOrder = options.renderOrder ?? 1000;
        this._lines.userData.bloom = false;
        this.add(this._lines);
        this.visible = false;
    }

    updateVolume(input: ChunkVolumeTraceInput) {
        if (!input.enabled) {
            this.hide();
            return;
        }
        this.visible = true;

        // Grid Anchor / WORLD_SCROLL / re-snap focus cell — только transform.
        const centerX = Number.isFinite(Number(input.centerX)) ? Number(input.centerX) : 0;
        const centerY = Number.isFinite(Number(input.centerY)) ? Number(input.centerY) : 0;
        const centerZ = Number.isFinite(Number(input.centerZ)) ? Number(input.centerZ) : 0;
        const heightOffset = Number(input.heightOffset) || 0;
        this.position.set(centerX, centerY + heightOffset, centerZ);

        const activeKey = [
            Math.round(Number(input.focusCellX) || 0),
            Math.round(Number(input.focusCellY) || 0),
            Math.round(Number(input.focusCellZ) || 0),
            String(input.configRevision),
        ].join("|");
        if (activeKey !== this._activeKey) {
            this._activeKey = activeKey;
            this._metrics.activeStateUpdates += 1;
        }

        const cellSize = Math.max(0.01, Number(input.cellSize) || 1);
        const geometryKey = this._getGeometryKey(cellSize, input.bands);
        if (geometryKey === this._geometryKey) return;
        this._geometryKey = geometryKey;
        this._writeBands(cellSize, input.bands);
    }

    getMetrics(): Readonly<ChunkVolumeTraceMetrics> {
        return this._metrics;
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }

    /** Учёт GPU upload общего builder-а для подклассов с собственной записью. */
    protected _commitBuilder() {
        const result = this._builder.commit(this._geometry);
        this._metrics.geometryUploads += 1;
        if (result.allocated) this._metrics.bufferAllocations += 1;
        return result;
    }

    private _getGeometryKey(
        cellSize: number,
        bands: readonly ChunkVolumeTraceBand[],
    ) {
        let key = `volume:${cellSize.toFixed(6)}`;
        for (let index = 0; index < bands.length; index++) {
            const band = bands[index];
            key += `|${band.id}:${this._normalizeWindow(band.window)}:${band.color}`;
        }
        return key;
    }

    private _writeBands(cellSize: number, bands: readonly ChunkVolumeTraceBand[]) {
        this._builder.begin(3);
        // Внешние окна первыми: порядок стабилен независимо от порядка bands.
        [...bands]
            .sort((a, b) => this._normalizeWindow(b.window) - this._normalizeWindow(a.window))
            .forEach((band) => {
                this._bandColor.set(band.color as string);
                const half = this._normalizeWindow(band.window) * cellSize * 0.5;
                this._builder.box(-half, -half, -half, half, half, half, this._bandColor);
            });
        this._commitBuilder();
    }

    private _normalizeWindow(window: number) {
        return Math.max(1, Math.round(Number(window) || 1) | 1);
    }
}

export default ChunkVolumeTraceView;
