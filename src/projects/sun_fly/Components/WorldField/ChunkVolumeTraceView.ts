import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import { ChunkTraceGeometryBuilder } from "./ChunkTraceGeometry";
import { CHUNK_TRACE_FOCUS_COLOR } from "./ChunkTierColors";
import { resolveChunkTraceLatchedCell } from "./ChunkTraceDebugFields";
import {
    ChunkTraceHeroProbeProjection,
    type ChunkTraceHeroProbeInput,
    type ChunkTraceHeroProbeTopology,
} from "./ChunkTraceHeroProbe";

export type ChunkVolumeTraceBand = {
    id: string;
    /** Полное нечётное окно зоны в клетках. */
    window: number;
    /** Только токены `CHUNK_TIER_COLORS` (правило «Единообразие owner-групп»). */
    color: string | number;
    /**
     * Пониженная альфа inert-зоны (отсутствует в runtime владельца, показана
     * debug-контрактом единых 4 зон); default 1.
     */
    alpha?: number;
    /**
     * Клеточная разлиновка окна: `faces` (≡ legacy `true`, Island
     * inner_lattice — только грани окна) или `volume` (полная XYZ-решётка
     * owner-window). Default off.
     */
    lattice?: boolean | "faces" | "volume";
};

/** 12 рёбер unit-куба `[-0.5, 0.5]³` для transform-only подсветки клетки. */
const UNIT_CELL_EDGE_POSITIONS = new Float32Array([
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5,
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5,
    -0.5, 0.5, -0.5, 0.5, 0.5, -0.5,
    -0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,
    0.5, -0.5, -0.5, 0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
    0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5,
    0.5, -0.5, -0.5, 0.5, -0.5, 0.5,
    -0.5, 0.5, -0.5, -0.5, 0.5, 0.5,
    0.5, 0.5, -0.5, 0.5, 0.5, 0.5,
]);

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
    /** Canonical world/content anchor in the local space of the parent. */
    centerX: number;
    centerY: number;
    centerZ: number;
    /** Trace Height Offset, world — additive Y поверх якоря. */
    heightOffset: number;
    /**
     * Подсветка focus-клетки героя (Часть C): unit-бокс, per-frame меняется
     * только transform — позиция = (центр focus-клетки − якорь).
     */
    focusCellHighlightEnabled?: boolean;
    /** Hero-centric XYZ topology with deterministic domain intersections. */
    heroProbe?: ChunkTraceHeroProbeInput;
};

export type ChunkVolumeTraceMetrics = {
    activeStateUpdates: number;
    geometryUploads: number;
    heroProbeGeometryUploads: number;
    heroProbeBufferAllocations: number;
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
 * непрерывное движение (включая WORLD_SCROLL) меняет только transform корня.
 * Hero Probe имеет собственный pooled presentation-buffer и transform. Общий depth-режим trace:
 * depthTest on, depthWrite off.
 */
export class ChunkVolumeTraceView extends Group {
    protected readonly _geometry = new BufferGeometry();
    protected readonly _material: LineBasicMaterial;
    protected readonly _lines: LineSegments;
    protected readonly _heroProbe: ChunkTraceHeroProbeProjection;
    protected readonly _builder = new ChunkTraceGeometryBuilder();
    private readonly _bandColor = new Color();
    private readonly _focusMaterial = new LineBasicMaterial({
        color: CHUNK_TRACE_FOCUS_COLOR,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _focusLines: LineSegments;
    private _geometryKey = "";
    private _activeKey = "";
    private readonly _heroProbeTopology: ChunkTraceHeroProbeTopology = {
        kind: "volume",
        cellSize: 1,
        bands: [],
        revision: "",
    };
    // Schmitt-латч focus-бокса (презентация): один шаг на клетку с запасом.
    private _focusLatchCellX = Number.NaN;
    private _focusLatchCellY = Number.NaN;
    private _focusLatchCellZ = Number.NaN;
    private readonly _metrics: ChunkVolumeTraceMetrics = {
        activeStateUpdates: 0,
        geometryUploads: 0,
        heroProbeGeometryUploads: 0,
        heroProbeBufferAllocations: 0,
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
        this._heroProbe = new ChunkTraceHeroProbeProjection(
            this._lines,
            `${options.name}:HeroProbe`,
        );
        this.add(this._heroProbe);
        const focusGeometry = new BufferGeometry();
        focusGeometry.setAttribute(
            "position",
            new Float32BufferAttribute(UNIT_CELL_EDGE_POSITIONS.slice(), 3),
        );
        this._focusLines = new LineSegments(focusGeometry, this._focusMaterial);
        this._focusLines.name = `${options.name}:FocusCell`;
        this._focusLines.frustumCulled = false;
        this._focusLines.renderOrder = (options.renderOrder ?? 1000) + 1;
        this._focusLines.userData.bloom = false;
        this._focusLines.visible = false;
        this.add(this._focusLines);
        this.visible = false;
    }

    updateVolume(input: ChunkVolumeTraceInput) {
        if (!input.enabled) {
            this.hide();
            return;
        }
        this.visible = true;
        this._lines.visible = true;

        // WORLD_SCROLL / re-snap focus cell — только transform.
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
        // Подсветка focus-клетки — transform-only и через Schmitt-латч:
        // непрерывная клеточная координата героя = якорь/cellSize (в world она
        // целая и латч вырожден). Бокс шагает ровно на клетку с запасом.
        if (input.focusCellHighlightEnabled === true) {
            this._focusLatchCellX = resolveChunkTraceLatchedCell(centerX / cellSize, this._focusLatchCellX);
            this._focusLatchCellY = resolveChunkTraceLatchedCell(centerY / cellSize, this._focusLatchCellY);
            this._focusLatchCellZ = resolveChunkTraceLatchedCell(centerZ / cellSize, this._focusLatchCellZ);
            this._focusLines.visible = true;
            this._focusLines.scale.set(cellSize, cellSize, cellSize);
            this._focusLines.position.set(
                this._focusLatchCellX * cellSize - centerX,
                this._focusLatchCellY * cellSize - centerY,
                this._focusLatchCellZ * cellSize - centerZ,
            );
        } else {
            this._focusLines.visible = false;
        }

        const geometryKey = this._getGeometryKey(cellSize, input.bands);
        if (geometryKey !== this._geometryKey) {
            this._geometryKey = geometryKey;
            this._writeBands(cellSize, input.bands);
        }
        this._syncHeroProbeTopology(cellSize, input.bands, input.configRevision);
        this.updateHeroProbe(input.heroProbe, centerX, centerY, centerZ);
    }

    /**
     * Standalone hero-centric volume projection for owners whose primary trace
     * has another topology (Wind fixed Ground/Mid/Sky regions). The supplied
     * `heroProbe.domain` is the deterministic authored content source.
     */
    updateHeroProbeVolume(input: ChunkVolumeTraceInput) {
        if (!input.enabled || !input.heroProbe
            || input.heroProbe.enabled !== true || input.heroProbe.valid !== true) {
            this.hide();
            return;
        }
        this.visible = true;
        this.position.set(0, 0, 0);
        this._lines.visible = false;
        this._focusLines.visible = false;
        const cellSize = Math.max(0.01, Number(input.cellSize) || 1);
        this._syncHeroProbeTopology(cellSize, input.bands, input.configRevision);
        this._heroProbe.update(input.heroProbe, 0, 0, 0, this._heroProbeTopology);
    }

    /**
     * Presentation-only extension seam for custom volume owners. Standard
     * owners use `ChunkVolumeTraceInput.heroProbe`; Wind can call this with a
     * separate N/M/F/P residency-window trace while keeping fixed region Y.
     */
    updateHeroProbe(
        input: ChunkTraceHeroProbeInput | null | undefined,
        primaryCenterX = this.position.x,
        primaryCenterY = this.position.y,
        primaryCenterZ = this.position.z,
    ) {
        this._heroProbe.update(
            input,
            primaryCenterX,
            primaryCenterY,
            primaryCenterZ,
            this._heroProbeTopology,
        );
    }

    getMetrics(): Readonly<ChunkVolumeTraceMetrics> {
        const probe = this._heroProbe.getMetrics();
        this._metrics.heroProbeGeometryUploads = probe.geometryUploads;
        this._metrics.heroProbeBufferAllocations = probe.bufferAllocations;
        return this._metrics;
    }

    hide() {
        this.visible = false;
        this._heroProbe.hide();
        this._focusLatchCellX = Number.NaN;
        this._focusLatchCellY = Number.NaN;
        this._focusLatchCellZ = Number.NaN;
    }

    dispose() {
        this._heroProbe.dispose();
        this._geometry.dispose();
        this._material.dispose();
        this._focusLines.geometry.dispose();
        this._focusMaterial.dispose();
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
            key += `|${band.id}:${this._normalizeWindow(band.window)}:${band.color}`
                + `:${band.alpha ?? 1}:${band.lattice === "volume" ? 2 : (band.lattice === true || band.lattice === "faces") ? 1 : 0}`;
        }
        return key;
    }

    private _syncHeroProbeTopology(
        cellSize: number,
        bands: readonly ChunkVolumeTraceBand[],
        revision: string | number,
    ) {
        this._heroProbeTopology.cellSize = cellSize;
        this._heroProbeTopology.bands = bands;
        this._heroProbeTopology.revision = revision;
    }

    private _writeBands(cellSize: number, bands: readonly ChunkVolumeTraceBand[]) {
        // RGBA: inert-зоны рисуются той же рамкой с пониженной альфой.
        this._builder.begin(4);
        // Внешние окна первыми: порядок стабилен независимо от порядка bands.
        [...bands]
            .sort((a, b) => this._normalizeWindow(b.window) - this._normalizeWindow(a.window))
            .forEach((band) => {
                this._bandColor.set(band.color as string);
                const alpha = Math.max(0, Math.min(1, Number(band.alpha ?? 1)));
                const window = this._normalizeWindow(band.window);
                const half = window * cellSize * 0.5;
                this._builder.box(-half, -half, -half, half, half, half, this._bandColor, alpha);
                const radius = Math.floor(window * 0.5);
                const bounds = {
                    minX: -radius, maxX: radius,
                    minY: -radius, maxY: radius,
                    minZ: -radius, maxZ: radius,
                };
                if (band.lattice === "volume") {
                    // Полная внутренняя XYZ-разлиновка owner-window:
                    // Y-уровни — её XZ-срезы; общий cap делений на ось.
                    this._builder.latticeXYZ(bounds, 0, 0, 0, cellSize, this._bandColor, alpha);
                } else if (band.lattice === true || band.lattice === "faces") {
                    // Разлиновка только на гранях окна (Island inner_lattice):
                    // верх/низ — XZ-решётки, бока — вертикальные линии; без
                    // внутренних сечений, общий cap делений на ось.
                    this._builder.boxFaceLattice(bounds, 0, 0, 0, cellSize, this._bandColor, alpha);
                }
            });
        this._commitBuilder();
    }

    private _normalizeWindow(window: number) {
        return Math.max(1, Math.round(Number(window) || 1) | 1);
    }
}

export default ChunkVolumeTraceView;
