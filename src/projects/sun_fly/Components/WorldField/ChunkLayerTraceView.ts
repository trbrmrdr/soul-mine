import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import { CHUNK_TRACE_FOCUS_COLOR } from "./ChunkTierColors";

/** 12 рёбер unit-бокса `x/z ∈ [-0.5, 0.5]`, `y ∈ [0, 1]` (стоит на плоскости). */
const UNIT_PRISM_EDGE_POSITIONS = new Float32Array([
    -0.5, 0, -0.5, 0.5, 0, -0.5,
    0.5, 0, -0.5, 0.5, 0, 0.5,
    0.5, 0, 0.5, -0.5, 0, 0.5,
    -0.5, 0, 0.5, -0.5, 0, -0.5,
    -0.5, 1, -0.5, 0.5, 1, -0.5,
    0.5, 1, -0.5, 0.5, 1, 0.5,
    0.5, 1, 0.5, -0.5, 1, 0.5,
    -0.5, 1, 0.5, -0.5, 1, -0.5,
    -0.5, 0, -0.5, -0.5, 1, -0.5,
    0.5, 0, -0.5, 0.5, 1, -0.5,
    0.5, 0, 0.5, 0.5, 1, 0.5,
    -0.5, 0, 0.5, -0.5, 1, 0.5,
]);

const createUnitPrismEdgeGeometry = () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
        "position",
        new Float32BufferAttribute(UNIT_PRISM_EDGE_POSITIONS.slice(), 3),
    );
    return geometry;
};

export type ChunkLayerTraceBand = {
    id: string;
    outerWindow: number;
    color: string | number;
    /**
     * Пониженная альфа inert-полосы (зона отсутствует в runtime владельца и
     * зарезервирована debug-контрактом 4 зон); default 1 — обычная зона.
     */
    alpha?: number;
};

export type ChunkLayerTraceCell = {
    key: string;
    centerX: number;
    centerZ: number;
    size: number;
    color: string | number;
    cornerHeights?: readonly [number, number, number, number];
};

export type ChunkLayerTraceCellOptions = {
    yOffset?: number;
    stateKey?: string;
    sampleHeight?: (x: number, z: number) => number;
};

export type ChunkLayerTraceVerticalLevel = {
    id: string;
    /** Height above the trace base plane, in world units. */
    height: number;
    color: string | number;
    alpha?: number;
    /** Surface policy footprint. Legacy callers may omit it. */
    outerWindow?: number;
};

export type ChunkLayerTraceFocusCellInput = {
    /** Owner-канал подсветки focus-клетки (внутри D). */
    enabled: boolean;
    /**
     * Центр focus-клетки героя в local-space родителя view — тот же world-anchor,
     * что centerX/centerZ в режиме world. В hero они расходятся, и бокс идёт
     * ступенькой по клеткам при неподвижной сетке.
     */
    centerX: number;
    centerZ: number;
};

/**
 * Surface-shell trace input. Geometry is local to the canonical focus cell;
 * callers derive centerX/centerZ from WorldField.origin + layout offset.
 */
export type SurfaceChunkTraceInput = {
    enabled: boolean;
    cellSize: number;
    bands: readonly ChunkLayerTraceBand[];
    focusCellX: number;
    focusCellZ: number;
    /** Owner topology/config revision; continuous motion must not enter it. */
    configRevision: string | number;
    /** Canonical focus-cell center in this view parent's local space. */
    centerX: number;
    centerZ: number;
    /** Surface/debug offset in this view parent's local space. */
    baseY: number;
    /** Child Vertical D. Root Chunks D remains the parent gate via enabled. */
    verticalDebugEnabled: boolean;
    verticalLevels?: readonly ChunkLayerTraceVerticalLevel[];
    /**
     * Фактический активный vertical tier владельца (id уровня из
     * verticalLevels; production-состояние, не пересчёт в debug). Активная
     * призма выделяется отдельным overlay: transform + uniform, без rebuild.
     */
    activeVerticalLevelId?: string | null;
    /** Подсветка focus-клетки героя (Часть C debug-контракта). */
    focusCell?: ChunkLayerTraceFocusCellInput;
};

export type ChunkLayerTraceMetrics = {
    activeBandUpdates: number;
    surfaceGeometryUploads: number;
    policyGeometryUploads: number;
    bufferAllocations: number;
};

type GeometryBuffers = {
    position: BufferAttribute;
    color: BufferAttribute;
};

const nextPowerOfTwo = (value: number) => {
    let result = 1;
    while (result < value) result *= 2;
    return result;
};

const normalizeWindow = (value: number) => {
    const rounded = Math.max(1, Math.round(Number(value) || 1));
    return (rounded & 1) === 0 ? rounded + 1 : rounded;
};

const setAttributeDirty = (attribute: BufferAttribute) => {
    attribute.needsUpdate = true;
};

/**
 * One pooled renderer for canonical surface-shell debug:
 * - XZ cells are local geometry and move under WORLD_SCROLL by Group transform;
 * - active state changes only on focus-cell/config revision;
 * - Vertical policy uses XY/ZY cross-sections and 12-edge tier prisms.
 *
 * The legacy update/updateCells entry points remain for owners that have not
 * migrated yet. They share the same pooled buffers and no longer draw diagonal
 * vertical webs.
 */
export class ChunkLayerTraceView extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthTest: true,
        depthWrite: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);
    private readonly _verticalGeometry = new BufferGeometry();
    private readonly _verticalMaterial = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: true,
        depthWrite: false,
    });
    private readonly _verticalLines = new LineSegments(
        this._verticalGeometry,
        this._verticalMaterial,
    );
    // Подсветка focus-клетки: unit-бокс, per-frame меняется ТОЛЬКО transform
    // (position — ступенька по клеткам в hero; scale = cellSize).
    private readonly _focusMaterial = new LineBasicMaterial({
        color: CHUNK_TRACE_FOCUS_COLOR,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _focusLines = new LineSegments(
        createUnitPrismEdgeGeometry(),
        this._focusMaterial,
    );
    // Overlay активной vertical-призмы: unit-геометрия один раз, смена tier —
    // только scale/цвет/видимость (transform + uniform, без geometry rebuild).
    private readonly _activePrismMaterial = new LineBasicMaterial({
        transparent: true,
        opacity: 1,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _activePrism = new LineSegments(
        createUnitPrismEdgeGeometry(),
        this._activePrismMaterial,
    );
    private readonly _scratchColor = new Color();
    private _stateKey = "";
    private _verticalStateKey = "";
    private _surfaceActiveKey = "";
    private readonly _metrics: ChunkLayerTraceMetrics = {
        activeBandUpdates: 0,
        surfaceGeometryUploads: 0,
        policyGeometryUploads: 0,
        bufferAllocations: 0,
    };

    constructor(name: string) {
        super();
        this.name = name;
        this._lines.name = `${name}:SurfaceXZ`;
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 1000;
        this.add(this._lines);
        this._verticalLines.name = `${name}:SurfacePolicy`;
        this._verticalLines.frustumCulled = false;
        this._verticalLines.renderOrder = 1000;
        this._verticalLines.visible = false;
        this.add(this._verticalLines);
        this._focusLines.name = `${name}:FocusCell`;
        this._focusLines.frustumCulled = false;
        this._focusLines.renderOrder = 1001;
        this._focusLines.visible = false;
        this.add(this._focusLines);
        this._activePrism.name = `${name}:ActivePolicy`;
        this._activePrism.frustumCulled = false;
        this._activePrism.renderOrder = 1001;
        this._activePrism.visible = false;
        this.add(this._activePrism);
        this.visible = false;
    }

    updateSurface(input: SurfaceChunkTraceInput) {
        if (!input.enabled) {
            this.hide();
            return;
        }

        this.visible = true;
        const centerX = Number.isFinite(Number(input.centerX)) ? Number(input.centerX) : 0;
        const centerZ = Number.isFinite(Number(input.centerZ)) ? Number(input.centerZ) : 0;
        const baseY = Number.isFinite(Number(input.baseY)) ? Number(input.baseY) : 0;
        // WORLD_SCROLL and other continuous presentation motion change only
        // this transform. Buffer attributes remain untouched.
        this.position.set(centerX, baseY, centerZ);

        const focusCellX = Math.round(Number(input.focusCellX) || 0);
        const focusCellZ = Math.round(Number(input.focusCellZ) || 0);
        const activeKey = `${focusCellX}:${focusCellZ}|${String(input.configRevision)}`;
        if (activeKey !== this._surfaceActiveKey) {
            this._surfaceActiveKey = activeKey;
            this._metrics.activeBandUpdates += 1;
        }

        const cellSize = Math.max(0.01, Number(input.cellSize) || 1);
        const surfaceKey = this._getSurfaceGeometryKey(cellSize, input.bands);
        if (surfaceKey !== this._stateKey) {
            this._stateKey = surfaceKey;
            this._writeSurfaceGrid(cellSize, input.bands);
        }

        this._syncFocusCell(input, cellSize, centerX, centerZ);

        const verticalLevels = input.verticalLevels ?? [];
        if (!input.verticalDebugEnabled || verticalLevels.length === 0) {
            this._verticalLines.visible = false;
            this._activePrism.visible = false;
            return;
        }

        this._verticalLines.visible = true;
        const policyKey = this._getSurfacePolicyKey(cellSize, verticalLevels);
        if (policyKey !== this._verticalStateKey) {
            this._verticalStateKey = policyKey;
            this._writeSurfacePolicy(cellSize, verticalLevels);
        }
        this._syncActivePrism(cellSize, verticalLevels, input.activeVerticalLevelId ?? null);
    }

    /**
     * Подсветка focus-клетки героя: transform-only. Бокс — unit-призма,
     * scale = cellSize; позиция = (центр клетки героя − якорь): в world это
     * локальный ноль, в hero — ступенька по клеткам под неподвижной сеткой.
     */
    private _syncFocusCell(
        input: SurfaceChunkTraceInput,
        cellSize: number,
        anchorX: number,
        anchorZ: number,
    ) {
        const focus = input.focusCell;
        if (!focus || focus.enabled !== true) {
            this._focusLines.visible = false;
            return;
        }
        this._focusLines.visible = true;
        this._focusLines.scale.set(cellSize, cellSize, cellSize);
        this._focusLines.position.set(
            (Number(focus.centerX) || 0) - anchorX,
            0,
            (Number(focus.centerZ) || 0) - anchorZ,
        );
    }

    /**
     * Выделение фактического активного vertical tier (production-состояние
     * владельца): unit-призма масштабируется под footprint/height уровня —
     * только transform + material.color, geometry rebuild не выполняется.
     */
    private _syncActivePrism(
        cellSize: number,
        levels: readonly ChunkLayerTraceVerticalLevel[],
        activeId: string | null,
    ) {
        const level = activeId
            ? levels.find((candidate) => candidate.id === activeId) ?? null
            : null;
        if (!level) {
            this._activePrism.visible = false;
            return;
        }
        const half = normalizeWindow(level.outerWindow ?? 1) * cellSize * 0.5;
        const height = Math.max(0.01, Number(level.height) || 0.01);
        this._activePrism.visible = true;
        this._activePrism.scale.set(half * 2, height, half * 2);
        this._activePrismMaterial.color.set(level.color as string);
    }

    /**
     * Legacy planned-window entry point. New surface_shell owners should use
     * updateSurface so canonical motion remains transform-only.
     */
    update(
        enabled: boolean,
        chunkSize: number,
        bands: readonly ChunkLayerTraceBand[],
        y = 0.1,
        centerX = 0,
        centerZ = 0,
        verticalLevels: readonly ChunkLayerTraceVerticalLevel[] = [],
    ) {
        if (!enabled) {
            this.hide();
            return;
        }
        this.position.set(0, 0, 0);
        const normalizedBands = bands.map((band) => ({
            ...band,
            outerWindow: normalizeWindow(band.outerWindow),
        }));
        const safeSize = Math.max(0.01, Number(chunkSize) || 1);
        const farWindow = normalizedBands[normalizedBands.length - 1]?.outerWindow ?? 1;
        const radius = Math.floor(farWindow * 0.5);
        const cells: ChunkLayerTraceCell[] = [];
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.max(Math.abs(x), Math.abs(z));
                const band = normalizedBands.find((candidate) => (
                    distance <= Math.floor(candidate.outerWindow * 0.5)
                )) ?? normalizedBands[normalizedBands.length - 1];
                if (!band) continue;
                cells.push({
                    key: `${x}:${z}`,
                    centerX: centerX + x * safeSize,
                    centerZ: centerZ + z * safeSize,
                    size: safeSize,
                    color: band.color,
                });
            }
        }
        this.updateCells(true, cells, {
            yOffset: y,
            stateKey: [
                "legacy-window",
                safeSize,
                centerX,
                centerZ,
                ...normalizedBands.map((band) => (
                    `${band.id}:${band.outerWindow}:${band.color}`
                )),
            ].join("|"),
        });
        this._updateLegacyVerticalLevels(
            verticalLevels,
            radius * safeSize + safeSize * 0.5,
            y,
            centerX,
            centerZ,
        );
    }

    updateVerticalLevels(
        levels: readonly ChunkLayerTraceVerticalLevel[],
        halfExtent: number,
        baseY: number,
        centerX: number,
        centerZ: number,
    ) {
        this.position.set(0, 0, 0);
        this._updateLegacyVerticalLevels(levels, halfExtent, baseY, centerX, centerZ);
    }

    private _updateLegacyVerticalLevels(
        levels: readonly ChunkLayerTraceVerticalLevel[],
        halfExtent: number,
        baseY: number,
        centerX: number,
        centerZ: number,
    ) {
        if (levels.length === 0) {
            this._verticalLines.visible = false;
            return;
        }
        this._verticalLines.visible = true;
        const stateKey = [
            "legacy-policy",
            halfExtent.toFixed(4),
            baseY.toFixed(4),
            centerX.toFixed(4),
            centerZ.toFixed(4),
            ...levels.map((level) => (
                `${level.id}:${level.height.toFixed(4)}:${level.color}:${level.alpha ?? 1}`
            )),
        ].join("|");
        if (stateKey === this._verticalStateKey) return;
        this._verticalStateKey = stateKey;
        this._writePolicyGeometry(
            levels,
            () => Math.max(0.01, Number(halfExtent) || 0.01),
            centerX,
            centerZ,
            baseY,
        );
    }

    /** Draws a complete planned layout in one pooled LineSegments draw call. */
    updateCells(
        enabled: boolean,
        cells: readonly ChunkLayerTraceCell[],
        options: ChunkLayerTraceCellOptions = {},
    ) {
        if (!enabled) {
            this.hide();
            return;
        }
        this.visible = true;
        this.position.set(0, 0, 0);
        const yOffset = Number.isFinite(Number(options.yOffset)) ? Number(options.yOffset) : 0;
        const cellState = options.stateKey ?? cells.map((cell) => [
            cell.key,
            cell.centerX,
            cell.centerZ,
            cell.size,
            cell.color,
            ...(cell.cornerHeights ?? []),
        ].join(":")).join("|");
        const stateKey = `cells:${cellState}|y:${yOffset}`;
        if (stateKey === this._stateKey) return;
        this._stateKey = stateKey;

        const vertexCount = cells.length * 8;
        const buffers = this._ensureGeometryBuffers(this._geometry, vertexCount, 3);
        const positions = buffers.position.array as Float32Array;
        const colors = buffers.color.array as Float32Array;
        let vertex = 0;
        cells.forEach((cell) => {
            const size = Math.max(0.01, Number(cell.size) || 1);
            const half = size * 0.5;
            const x0 = cell.centerX - half;
            const x1 = cell.centerX + half;
            const z0 = cell.centerZ - half;
            const z1 = cell.centerZ + half;
            const sampled = options.sampleHeight
                ? [
                    options.sampleHeight(x0, z0),
                    options.sampleHeight(x1, z0),
                    options.sampleHeight(x1, z1),
                    options.sampleHeight(x0, z1),
                ] as const
                : [0, 0, 0, 0] as const;
            const [y00, y10, y11, y01] = cell.cornerHeights ?? sampled;
            this._scratchColor.set(cell.color as string);
            vertex = this._writeSegment(
                positions,
                colors,
                3,
                vertex,
                x0,
                y00 + yOffset,
                z0,
                x1,
                y10 + yOffset,
                z0,
                this._scratchColor,
                1,
            );
            vertex = this._writeSegment(positions, colors, 3, vertex, x1, y10 + yOffset, z0, x1, y11 + yOffset, z1, this._scratchColor, 1);
            vertex = this._writeSegment(positions, colors, 3, vertex, x1, y11 + yOffset, z1, x0, y01 + yOffset, z1, this._scratchColor, 1);
            vertex = this._writeSegment(positions, colors, 3, vertex, x0, y01 + yOffset, z1, x0, y00 + yOffset, z0, this._scratchColor, 1);
        });
        this._finishGeometryWrite(this._geometry, buffers, vertex);
        this._metrics.surfaceGeometryUploads += 1;
    }

    getMetrics(): Readonly<ChunkLayerTraceMetrics> {
        return this._metrics;
    }

    hide() {
        if (!this.visible) return;
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this._verticalGeometry.dispose();
        this._verticalMaterial.dispose();
        this._focusLines.geometry.dispose();
        this._focusMaterial.dispose();
        this._activePrism.geometry.dispose();
        this._activePrismMaterial.dispose();
        this.removeFromParent();
    }

    private _getSurfaceGeometryKey(
        cellSize: number,
        bands: readonly ChunkLayerTraceBand[],
    ) {
        let key = `surface:${cellSize.toFixed(6)}`;
        for (let index = 0; index < bands.length; index++) {
            const band = bands[index];
            key += `|${band.id}:${normalizeWindow(band.outerWindow)}:${band.color}:${band.alpha ?? 1}`;
        }
        return key;
    }

    private _getSurfacePolicyKey(
        cellSize: number,
        levels: readonly ChunkLayerTraceVerticalLevel[],
    ) {
        let key = `surface-policy:${cellSize.toFixed(6)}`;
        for (let index = 0; index < levels.length; index++) {
            const level = levels[index];
            key += `|${level.id}:${level.height.toFixed(6)}:${normalizeWindow(level.outerWindow ?? 1)}:${level.color}:${level.alpha ?? 1}`;
        }
        return key;
    }

    private _writeSurfaceGrid(
        cellSize: number,
        bands: readonly ChunkLayerTraceBand[],
    ) {
        const farWindow = normalizeWindow(bands[bands.length - 1]?.outerWindow ?? 1);
        const radius = Math.floor(farWindow * 0.5);
        const vertexCount = farWindow * farWindow * 8;
        // RGBA: inert-полосы (зоны, отсутствующие в runtime владельца)
        // рисуются той же сеткой с единой пониженной альфой.
        const buffers = this._ensureGeometryBuffers(this._geometry, vertexCount, 4);
        const positions = buffers.position.array as Float32Array;
        const colors = buffers.color.array as Float32Array;
        let vertex = 0;

        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.max(Math.abs(x), Math.abs(z));
                let band = bands[bands.length - 1];
                for (let index = 0; index < bands.length; index++) {
                    if (distance <= Math.floor(normalizeWindow(bands[index].outerWindow) * 0.5)) {
                        band = bands[index];
                        break;
                    }
                }
                if (!band) continue;
                this._scratchColor.set(band.color as string);
                const alpha = Math.max(0, Math.min(1, Number(band.alpha ?? 1)));
                const centerX = x * cellSize;
                const centerZ = z * cellSize;
                const half = cellSize * 0.5;
                const x0 = centerX - half;
                const x1 = centerX + half;
                const z0 = centerZ - half;
                const z1 = centerZ + half;
                vertex = this._writeSegment(positions, colors, 4, vertex, x0, 0, z0, x1, 0, z0, this._scratchColor, alpha);
                vertex = this._writeSegment(positions, colors, 4, vertex, x1, 0, z0, x1, 0, z1, this._scratchColor, alpha);
                vertex = this._writeSegment(positions, colors, 4, vertex, x1, 0, z1, x0, 0, z1, this._scratchColor, alpha);
                vertex = this._writeSegment(positions, colors, 4, vertex, x0, 0, z1, x0, 0, z0, this._scratchColor, alpha);
            }
        }

        this._finishGeometryWrite(this._geometry, buffers, vertex);
        this._metrics.surfaceGeometryUploads += 1;
    }

    private _writeSurfacePolicy(
        cellSize: number,
        levels: readonly ChunkLayerTraceVerticalLevel[],
    ) {
        this._writePolicyGeometry(
            levels,
            (level) => normalizeWindow(level.outerWindow ?? 1) * cellSize * 0.5,
            0,
            0,
            0,
        );
    }

    private _writePolicyGeometry(
        levels: readonly ChunkLayerTraceVerticalLevel[],
        resolveHalfExtent: (level: ChunkLayerTraceVerticalLevel) => number,
        centerX: number,
        centerZ: number,
        baseY: number,
    ) {
        // 12 prism edges + one XY and one ZY threshold line per tier.
        const vertexCount = levels.length * 28;
        const buffers = this._ensureGeometryBuffers(
            this._verticalGeometry,
            vertexCount,
            4,
        );
        const positions = buffers.position.array as Float32Array;
        const colors = buffers.color.array as Float32Array;
        let vertex = 0;

        levels.forEach((level) => {
            const half = Math.max(0.01, Number(resolveHalfExtent(level)) || 0.01);
            const y0 = baseY;
            const y1 = baseY + Math.max(0, Number(level.height) || 0);
            const x0 = centerX - half;
            const x1 = centerX + half;
            const z0 = centerZ - half;
            const z1 = centerZ + half;
            const alpha = Math.max(0, Math.min(1, Number(level.alpha ?? 1)));
            this._scratchColor.set(level.color as string);

            // Bottom rectangle.
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y0, z0, x1, y0, z0, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y0, z0, x1, y0, z1, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y0, z1, x0, y0, z1, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y0, z1, x0, y0, z0, this._scratchColor, alpha);
            // Top rectangle.
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y1, z0, x1, y1, z0, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y1, z0, x1, y1, z1, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y1, z1, x0, y1, z1, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y1, z1, x0, y1, z0, this._scratchColor, alpha);
            // Four vertical prism edges.
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y0, z0, x0, y1, z0, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y0, z0, x1, y1, z0, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x1, y0, z1, x1, y1, z1, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y0, z1, x0, y1, z1, this._scratchColor, alpha);
            // True XY/ZY policy cross-sections. There are no diagonals or fake
            // interior XYZ cells.
            vertex = this._writeSegment(positions, colors, 4, vertex, x0, y1, centerZ, x1, y1, centerZ, this._scratchColor, alpha);
            vertex = this._writeSegment(positions, colors, 4, vertex, centerX, y1, z0, centerX, y1, z1, this._scratchColor, alpha);
        });

        this._finishGeometryWrite(this._verticalGeometry, buffers, vertex);
        this._metrics.policyGeometryUploads += 1;
    }

    private _ensureGeometryBuffers(
        geometry: BufferGeometry,
        requiredVertices: number,
        colorItemSize: 3 | 4,
    ): GeometryBuffers {
        const previousPosition = geometry.getAttribute("position");
        const previousColor = geometry.getAttribute("color");
        if (previousPosition instanceof BufferAttribute
            && previousColor instanceof BufferAttribute
            && previousPosition.count >= requiredVertices
            && previousColor.count >= requiredVertices
            && previousColor.itemSize === colorItemSize) {
            return { position: previousPosition, color: previousColor };
        }

        const capacity = nextPowerOfTwo(Math.max(2, requiredVertices));
        if (previousPosition || previousColor) geometry.dispose();
        const position = new Float32BufferAttribute(
            new Float32Array(capacity * 3),
            3,
        );
        const color = new Float32BufferAttribute(
            new Float32Array(capacity * colorItemSize),
            colorItemSize,
        );
        geometry.setAttribute("position", position);
        geometry.setAttribute("color", color);
        this._metrics.bufferAllocations += 1;
        return { position, color };
    }

    private _finishGeometryWrite(
        geometry: BufferGeometry,
        buffers: GeometryBuffers,
        vertexCount: number,
    ) {
        geometry.setDrawRange(0, vertexCount);
        setAttributeDirty(buffers.position);
        setAttributeDirty(buffers.color);
        geometry.computeBoundingSphere();
    }

    private _writeSegment(
        positions: Float32Array,
        colors: Float32Array,
        colorItemSize: 3 | 4,
        vertex: number,
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number,
        color: Color,
        alpha: number,
    ) {
        let positionOffset = vertex * 3;
        positions[positionOffset++] = ax;
        positions[positionOffset++] = ay;
        positions[positionOffset++] = az;
        positions[positionOffset++] = bx;
        positions[positionOffset++] = by;
        positions[positionOffset] = bz;

        let colorOffset = vertex * colorItemSize;
        for (let endpoint = 0; endpoint < 2; endpoint++) {
            colors[colorOffset++] = color.r;
            colors[colorOffset++] = color.g;
            colors[colorOffset++] = color.b;
            if (colorItemSize === 4) colors[colorOffset++] = alpha;
        }
        return vertex + 2;
    }
}
