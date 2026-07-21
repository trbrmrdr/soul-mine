import {
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
    Points,
    PointsMaterial,
    Vector3,
} from "three";

import options from "../options";
import { FieldDebugLayoutState } from "./FieldDebugLayout";
import { FIELD_DEBUG_COLORS } from "./FieldDebugColors";
import { FieldFocusVectorHistoryEntry } from "./FieldFocusHistoryVolume";
import { FieldNodeSample, FieldNodeVolume } from "./FieldNodeVolume";
import type {
    SpaceFieldDebugMode,
    SpaceFieldDebugOwner,
    SpaceFieldDebugVector,
} from "./SpaceFieldContracts";

export type FieldVectorBufferConfig = {
    point_size: number;
    vector_scale: number;
    vector_band: number;
    show_chunk_bounds: boolean;
    show_axes: boolean;
    show_nodes: boolean;
    show_gravity: boolean;
    show_flow: boolean;
    show_hold: boolean;
    show_drag: boolean;
    show_boundary: boolean;
    show_slope: boolean;
    show_total: boolean;
    show_applied_gravity: boolean;
    show_applied_flow: boolean;
    show_applied_hold: boolean;
    show_applied_boundary: boolean;
    show_applied_slope: boolean;
    world_physics_applied_gravity: boolean;
    near_applied_hold: boolean;
    collider_applied_boundary: boolean;
    capture_applied_flow: boolean;
    layer_applied_hold: boolean;
    surface_follow_applied_flow: boolean;
    surface_follow_applied_slope: boolean;
    world_physics_enable: boolean;
    near_enable: boolean;
    collider_enable: boolean;
    capture_enable: boolean;
    layer_enable: boolean;
    surface_follow_enable: boolean;
    applied_enable: boolean;
    consumer_mode?: SpaceFieldDebugMode;
    focus_enable: boolean;
    focus_vectors: boolean;
    focus_hero_vectors: boolean;
    focus_sector_box: boolean;
    focus_dim: number;
    focus_vector_radius: number;
    focus_position_local: Vector3 | null;
    focus_sector_size: number;
    focus_sector_x: number;
    focus_sector_y: number;
    focus_sector_z: number;
    focus_sector_history?: FieldFocusVectorHistoryEntry[];
    hero_vectors: SpaceFieldDebugVector[];
};

export type FieldVectorBufferDiagnostics = Readonly<{
    /** Рост capacity GPU-атрибута; обычное обновление content сюда не входит. */
    buffer_rebuilds: number;
    /** Записи content в уже существующие pooled-атрибуты. */
    buffer_updates: number;
    /** Изменения layout/revision/channel state для статической части trace. */
    topology_updates: number;
    /** Кадры, в которых обновлялись applied/focus buffers. */
    dynamic_updates: number;
}>;

type MutableFieldVectorBufferDiagnostics = {
    buffer_rebuilds: number;
    buffer_updates: number;
    topology_updates: number;
    dynamic_updates: number;
};

type GeometryScratch = {
    positions: number[];
    colors: number[];
};

type PooledFloat32BufferAttribute = Float32BufferAttribute & {
    _fieldDebugUpdateRange?: { start: number; count: number };
};

function createGeometryScratch(): GeometryScratch {
    return { positions: [], colors: [] };
}

const _outsideColor = new Color(FIELD_DEBUG_COLORS.nodeOutside);
const _insideColor = new Color(FIELD_DEBUG_COLORS.nodeInside);
const _surfaceColor = new Color(FIELD_DEBUG_COLORS.nodeSurface);
const _nodeColor = new Color();
const _fieldWeightColor = new Color(FIELD_DEBUG_COLORS.fieldWeight);
const _colorGravity = new Color(FIELD_DEBUG_COLORS.gravity);
const _colorFlow = new Color(FIELD_DEBUG_COLORS.flow);
const _colorHold = new Color(FIELD_DEBUG_COLORS.hold);
const _colorDrag = new Color(FIELD_DEBUG_COLORS.drag);
const _colorBoundary = new Color(FIELD_DEBUG_COLORS.boundary);
const _colorSlope = new Color(FIELD_DEBUG_COLORS.slope);
const _colorTotal = new Color(FIELD_DEBUG_COLORS.total);
const _colorAxisX = new Color(FIELD_DEBUG_COLORS.axisX);
const _colorAxisY = new Color(FIELD_DEBUG_COLORS.axisY);
const _colorAxisZ = new Color(FIELD_DEBUG_COLORS.axisZ);
const _tintedColor = new Color();
const _tmpVectorScaled = new Vector3();
const _tmpVectorTarget = new Vector3();
const _tmpVectorDirection = new Vector3();
const _tmpVectorSide = new Vector3();
const _tmpVectorHeadBase = new Vector3();
const _tmpVectorHeadA = new Vector3();
const _tmpVectorHeadB = new Vector3();

type SectorFieldSummary = {
    sector_x: number;
    sector_y: number;
    sector_z: number;
    count: number;
    gravity_v: Vector3;
    flow_v: Vector3;
    hold_v: Vector3;
    drag_v: Vector3;
    boundary_v: Vector3;
    slope_v: Vector3;
    total_v: Vector3;
};

function clamp01(v: number) {
    return Math.min(1, Math.max(0, v));
}

export class FieldVectorBufferRenderer extends Group {
    private readonly _boundsGeometry = new BufferGeometry();
    private readonly _bounds = new LineSegments(
        this._boundsGeometry,
        new LineBasicMaterial({
            color: FIELD_DEBUG_COLORS.chunkBounds,
            transparent: true,
            opacity: 0.75,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _axesGeometry = new BufferGeometry();
    private readonly _axes = new LineSegments(
        this._axesGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.85,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _vectorGeometry = new BufferGeometry();
    private readonly _vectors = new LineSegments(
        this._vectorGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.92,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _focusGeometry = new BufferGeometry();
    private readonly _focusBounds = new LineSegments(
        this._focusGeometry,
        new LineBasicMaterial({
            color: FIELD_DEBUG_COLORS.focusBounds,
            transparent: true,
            opacity: 0.95,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _heroVectorGeometry = new BufferGeometry();
    private readonly _heroVectors = new LineSegments(
        this._heroVectorGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.98,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _focusVectorGeometry = new BufferGeometry();
    private readonly _focusVectors = new LineSegments(
        this._focusVectorGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 1,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _sectorResultVectorGeometry = new BufferGeometry();
    private readonly _sectorResultVectors = new LineSegments(
        this._sectorResultVectorGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.96,
            depthTest: true,
            depthWrite: false,
        }),
    );
    private readonly _pointGeometry = new BufferGeometry();
    private readonly _points = new Points(
        this._pointGeometry,
        new PointsMaterial({
            size: 0.02,
            vertexColors: true,
            transparent: true,
            opacity: 0.92,
            depthTest: true,
            depthWrite: false,
            sizeAttenuation: true,
        }),
    );
    private readonly _colorCache = new Map<string, Color>();
    private readonly _sectorAnchor = new Vector3();
    private readonly _boundsScratch = createGeometryScratch();
    private readonly _axesScratch = createGeometryScratch();
    private readonly _vectorScratch = createGeometryScratch();
    private readonly _focusScratch = createGeometryScratch();
    private readonly _heroVectorScratch = createGeometryScratch();
    private readonly _focusVectorScratch = createGeometryScratch();
    private readonly _sectorResultVectorScratch = createGeometryScratch();
    private readonly _pointScratch = createGeometryScratch();
    private readonly _sectorSummaries = new Map<string, SectorFieldSummary>();
    private readonly _allowedSectors = new Set<string>();
    private readonly _sectorSummaryPool: SectorFieldSummary[] = [];
    private readonly _diagnostics: MutableFieldVectorBufferDiagnostics = {
        buffer_rebuilds: 0,
        buffer_updates: 0,
        topology_updates: 0,
        dynamic_updates: 0,
    };
    private _staticStateKey = "";

    constructor() {
        super();
        this.name = "FieldVectorBufferRenderer";
        this.add(this._bounds, this._focusBounds, this._axes, this._vectors, this._focusVectors, this._sectorResultVectors, this._heroVectors, this._points);
        this._bounds.visible = false;
        this._focusBounds.visible = false;
        this._axes.visible = false;
        this._vectors.visible = false;
        this._focusVectors.visible = false;
        this._sectorResultVectors.visible = false;
        this._heroVectors.visible = false;
        this._points.visible = false;

        // Pooled capacity может быть больше текущего drawRange, поэтому debug trace
        // не полагается на bounding sphere, содержащую неиспользуемый хвост буфера.
        this.children.forEach((child) => {
            child.frustumCulled = false;
        });
    }

    getDiagnostics(): FieldVectorBufferDiagnostics {
        return this._diagnostics;
    }

    update(
        layout: FieldDebugLayoutState,
        volume: FieldNodeVolume,
        config: FieldVectorBufferConfig,
    ) {
        const nextStaticKey = [
            layout.center_field_x.toFixed(6),
            layout.center_local_y.toFixed(6),
            layout.center_field_z.toFixed(6),
            layout.main_chunk_size.toFixed(6),
            layout.vector_chunk_size.toFixed(6),
            layout.vector_chunk_window,
            layout.vector_chunk_window_y,
            layout.vector_size_x.toFixed(6),
            layout.vector_size_y.toFixed(6),
            layout.vector_size_z.toFixed(6),
            volume.getStateKey(),
            config.point_size.toFixed(6),
            config.vector_scale.toFixed(6),
            config.vector_band.toFixed(6),
            config.show_chunk_bounds ? 1 : 0,
            config.show_axes ? 1 : 0,
            config.show_nodes ? 1 : 0,
            config.show_gravity ? 1 : 0,
            config.show_flow ? 1 : 0,
            config.show_hold ? 1 : 0,
            config.show_drag ? 1 : 0,
            config.show_boundary ? 1 : 0,
            config.show_slope ? 1 : 0,
            config.show_total ? 1 : 0,
            config.focus_enable ? 1 : 0,
            config.focus_vectors ? 1 : 0,
            config.focus_sector_box ? 1 : 0,
            config.focus_position_local ? 1 : 0,
            config.focus_dim.toFixed(6),
            config.focus_vector_radius,
            config.focus_sector_size.toFixed(6),
            config.focus_sector_x,
            config.focus_sector_y,
            config.focus_sector_z,
            config.consumer_mode ?? "none",
        ].join("|");

        const staticStateChanged = nextStaticKey !== this._staticStateKey;
        this._bounds.visible = config.show_chunk_bounds;
        this._focusBounds.visible = config.focus_enable && config.focus_sector_box && config.focus_position_local != null;
        this._axes.visible = config.show_axes;
        this._vectors.visible = config.show_gravity || config.show_flow || config.show_hold || config.show_drag || config.show_boundary || config.show_slope || config.show_total;
        this._focusVectors.visible = config.focus_enable && config.focus_vectors && config.focus_position_local != null;
        this._sectorResultVectors.visible = config.focus_enable && config.focus_hero_vectors && (config.focus_sector_history?.some((entry) => entry.hero_vectors.length > 0) ?? false);
        this._heroVectors.visible = config.applied_enable && config.focus_position_local != null;
        this._points.visible = config.show_nodes;

        if (staticStateChanged) {
            this._staticStateKey = nextStaticKey;
            this._diagnostics.topology_updates++;
            if (this._bounds.visible) this._updateBounds(layout);
            if (this._focusBounds.visible) this._updateFocusBounds(layout, config);
            if (this._axes.visible) this._updateAxes(layout);
            if (this._vectors.visible) this._updateVectors(layout, volume.getNodes(), config);
            if (this._points.visible) this._updatePoints(volume.getNodes(), config.point_size);
        }

        // Focus fade и applied vectors являются динамическим content. Они меняют
        // существующие typed buffers/drawRange, но не topology и не attributes.
        let dynamicStateUpdated = false;
        if (this._focusVectors.visible) {
            this._updateFocusVectors(layout, volume.getNodes(), config);
            dynamicStateUpdated = true;
        }
        if (this._sectorResultVectors.visible) {
            this._updateSectorResultVectors(layout, config);
            dynamicStateUpdated = true;
        }
        if (this._heroVectors.visible) {
            this._updateHeroVectors(config);
            dynamicStateUpdated = true;
        }
        if (dynamicStateUpdated) this._diagnostics.dynamic_updates++;

        return staticStateChanged || dynamicStateUpdated;
    }

    dispose() {
        this._boundsGeometry.dispose();
        this._axesGeometry.dispose();
        this._vectorGeometry.dispose();
        this._focusGeometry.dispose();
        this._heroVectorGeometry.dispose();
        this._focusVectorGeometry.dispose();
        this._sectorResultVectorGeometry.dispose();
        this._pointGeometry.dispose();
        this._disposeMaterial(this._bounds.material);
        this._disposeMaterial(this._focusBounds.material);
        this._disposeMaterial(this._axes.material);
        this._disposeMaterial(this._vectors.material);
        this._disposeMaterial(this._focusVectors.material);
        this._disposeMaterial(this._sectorResultVectors.material);
        this._disposeMaterial(this._heroVectors.material);
        this._disposeMaterial(this._points.material);
        this.removeFromParent();
    }

    private _updateBounds(layout: FieldDebugLayoutState) {
        const positions = this._boundsScratch.positions;
        positions.length = 0;
        const halfX = layout.vector_size_x * 0.5;
        const halfY = layout.vector_size_y * 0.5;
        const halfZ = layout.vector_size_z * 0.5;
        const minX = layout.center_field_x - halfX;
        const maxX = layout.center_field_x + halfX;
        const minY = layout.center_local_y - halfY;
        const maxY = layout.center_local_y + halfY;
        const minZ = layout.center_field_z - halfZ;
        const maxZ = layout.center_field_z + halfZ;

        // В объёме допустимы только внешние рёбра без внутренней решётки.
        this._pushBoxEdges(positions, minX, minY, minZ, maxX, maxY, maxZ);
        this._commitGeometry(this._boundsGeometry, this._boundsScratch, false);
    }

    private _updateFocusBounds(layout: FieldDebugLayoutState, config: FieldVectorBufferConfig) {
        if (!config.focus_position_local) return;
        const positions = this._focusScratch.positions;
        positions.length = 0;
        const step = Math.max(0.0001, Number(config.focus_sector_size) || layout.vector_chunk_size);

        const chunkMinX = config.focus_sector_x * step;
        const chunkMinY = config.focus_sector_y * step;
        const chunkMinZ = config.focus_sector_z * step;
        this._pushBoxEdges(positions, chunkMinX, chunkMinY, chunkMinZ, chunkMinX + step, chunkMinY + step, chunkMinZ + step);
        this._commitGeometry(this._focusGeometry, this._focusScratch, false);
    }

    private _updateAxes(layout: FieldDebugLayoutState) {
        const positions = this._axesScratch.positions;
        const colors = this._axesScratch.colors;
        positions.length = 0;
        colors.length = 0;
        const axisLen = Math.max(layout.vector_size_x, layout.vector_size_y, layout.vector_size_z) * 0.35;
        const x = layout.center_field_x;
        const y = layout.center_local_y;
        const z = layout.center_field_z;

        this._pushColoredLine(positions, colors, x - axisLen, y, z, x + axisLen, y, z, _colorAxisX);
        this._pushColoredLine(positions, colors, x, y - axisLen, z, x, y + axisLen, z, _colorAxisY);
        this._pushColoredLine(positions, colors, x, y, z - axisLen, x, y, z + axisLen, _colorAxisZ);

        this._commitGeometry(this._axesGeometry, this._axesScratch, true);
    }

    private _updateVectors(layout: FieldDebugLayoutState, nodes: FieldNodeSample[], config: FieldVectorBufferConfig) {
        const positions = this._vectorScratch.positions;
        const colors = this._vectorScratch.colors;
        positions.length = 0;
        colors.length = 0;
        const vectorBand = Math.max(0, Number(config.vector_band) || 0);
        const focusRadius = Math.max(0, Math.floor(Number(config.focus_vector_radius) || 0));
        const focusSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || layout.vector_chunk_size);

        nodes.forEach((node) => {
            if (!this._isNodeInVectorBand(node, vectorBand, config)) return;
            let brightness = 1;
            if (config.focus_enable && config.focus_vectors && config.focus_position_local) {
                const nodeChunkX = Math.floor(node.position_local.x / focusSectorSize);
                const nodeChunkY = Math.floor(node.position_local.y / focusSectorSize);
                const nodeChunkZ = Math.floor(node.position_local.z / focusSectorSize);
                const ring = Math.max(
                    Math.abs(nodeChunkX - config.focus_sector_x),
                    Math.abs(nodeChunkY - config.focus_sector_y),
                    Math.abs(nodeChunkZ - config.focus_sector_z),
                );
                brightness = ring <= focusRadius
                    ? Math.max(config.focus_dim, 1 - (ring / Math.max(1, focusRadius + 1)) * (1 - config.focus_dim))
                    : config.focus_dim;
            }
            if (config.show_gravity) {
                this._pushVector(positions, colors, node.position_local, node.gravity_v, config.vector_scale, _colorGravity, brightness);
            }
            if (config.show_flow) {
                this._pushVector(positions, colors, node.position_local, node.flow_v, config.vector_scale, _colorFlow, brightness);
            }
            if (config.show_hold) {
                this._pushVector(positions, colors, node.position_local, node.hold_v, config.vector_scale, _colorHold, brightness);
            }
            if (config.show_drag) {
                this._pushVector(positions, colors, node.position_local, node.drag_v, config.vector_scale, _colorDrag, brightness);
            }
            if (config.show_boundary) {
                this._pushVector(positions, colors, node.position_local, node.boundary_v, config.vector_scale, _colorBoundary, brightness);
            }
            if (config.show_slope) {
                this._pushVector(positions, colors, node.position_local, node.slope_v, config.vector_scale, _colorSlope, brightness);
            }
            if (config.show_total) {
                this._pushVector(positions, colors, node.position_local, node.total_v, config.vector_scale, _colorTotal, brightness);
            }
        });

        this._commitGeometry(this._vectorGeometry, this._vectorScratch, true);
    }

    private _updateHeroVectors(config: FieldVectorBufferConfig) {
        if (!config.focus_position_local) return;
        const positions = this._heroVectorScratch.positions;
        const colors = this._heroVectorScratch.colors;
        positions.length = 0;
        colors.length = 0;
        const heroArrowMaxLength = Math.max(0.08, config.focus_sector_size * 0.28);
        config.hero_vectors.forEach((entry) => {
            if (!this._shouldRenderHeroVector(entry, config)) return;
            this._pushArrowVector(
                positions,
                colors,
                config.focus_position_local as Vector3,
                entry.vector,
                1,
                this._getColor(entry.color),
                1,
                heroArrowMaxLength,
            );
        });
        this._commitGeometry(this._heroVectorGeometry, this._heroVectorScratch, true);
    }

    private _updateFocusVectors(layout: FieldDebugLayoutState, nodes: FieldNodeSample[], config: FieldVectorBufferConfig) {
        const positions = this._focusVectorScratch.positions;
        const colors = this._focusVectorScratch.colors;
        positions.length = 0;
        colors.length = 0;
        const focusSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || layout.vector_chunk_size);
        const focusRadius = Math.max(0, Math.floor(Number(config.focus_vector_radius) || 0));
        const summaries = this._collectSectorSummaries(layout, nodes, config);
        summaries.forEach((summary) => {
            const ring = Math.max(
                Math.abs(summary.sector_x - config.focus_sector_x),
                Math.abs(summary.sector_y - config.focus_sector_y),
                Math.abs(summary.sector_z - config.focus_sector_z),
            );
            const historyStrength = this._getHistoryStrength(summary.sector_x, summary.sector_y, summary.sector_z, config.focus_sector_history);
            const currentStrength = ring <= focusRadius
                ? Math.max(0, 1 - (ring / Math.max(1, focusRadius + 1)))
                : 0;
            const strength = Math.max(historyStrength, currentStrength);
            if (strength <= 0) return;
            const anchor = this._getSectorMiniMapAnchor(summary.sector_x, summary.sector_y, summary.sector_z, focusSectorSize);
            if (config.show_gravity) {
                this._pushMiniMapVector(positions, colors, anchor, summary.gravity_v, config.vector_scale, _colorGravity, strength, focusSectorSize);
            }
            if (config.show_flow) {
                this._pushMiniMapVector(positions, colors, anchor, summary.flow_v, config.vector_scale, _colorFlow, strength, focusSectorSize);
            }
            if (config.show_hold) {
                this._pushMiniMapVector(positions, colors, anchor, summary.hold_v, config.vector_scale, _colorHold, strength, focusSectorSize);
            }
            if (config.show_drag) {
                this._pushMiniMapVector(positions, colors, anchor, summary.drag_v, config.vector_scale, _colorDrag, strength, focusSectorSize);
            }
            if (config.show_boundary) {
                this._pushMiniMapVector(positions, colors, anchor, summary.boundary_v, config.vector_scale, _colorBoundary, strength, focusSectorSize);
            }
            if (config.show_slope) {
                this._pushMiniMapVector(positions, colors, anchor, summary.slope_v, config.vector_scale, _colorSlope, strength, focusSectorSize);
            }
            if (config.show_total) {
                this._pushMiniMapVector(positions, colors, anchor, summary.total_v, config.vector_scale, _colorTotal, strength, focusSectorSize);
            }
        });

        this._commitGeometry(this._focusVectorGeometry, this._focusVectorScratch, true);
    }

    private _updateSectorResultVectors(layout: FieldDebugLayoutState, config: FieldVectorBufferConfig) {
        const positions = this._sectorResultVectorScratch.positions;
        const colors = this._sectorResultVectorScratch.colors;
        positions.length = 0;
        colors.length = 0;
        const focusSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || layout.vector_chunk_size);

        (config.focus_sector_history ?? []).forEach((entry) => {
            if (entry.hero_vectors.length <= 0) return;
            const origin = this._getSectorMiniMapAnchor(entry.sector_x, entry.sector_y, entry.sector_z, focusSectorSize);
            entry.hero_vectors.forEach((heroVector) => {
                if (!this._shouldRenderHeroVector(heroVector, config)) return;
                this._pushMiniMapVector(
                    positions,
                    colors,
                    origin,
                    heroVector.vector,
                    1,
                    this._getColor(heroVector.color),
                    entry.strength,
                    focusSectorSize,
                );
            });
        });

        this._commitGeometry(this._sectorResultVectorGeometry, this._sectorResultVectorScratch, true);
    }

    private _updatePoints(nodes: FieldNodeSample[], pointSize: number) {
        const positions = this._pointScratch.positions;
        const colors = this._pointScratch.colors;
        positions.length = 0;
        colors.length = 0;

        nodes.forEach((node) => {
            const fieldW = clamp01(node.field_w);
            const flowW = clamp01(node.flow_w);
            const holdW = clamp01(node.hold_w);
            _nodeColor.copy(node.inside ? _insideColor : _outsideColor)
                .lerp(_surfaceColor, node.surface_w)
                .lerp(_fieldWeightColor, fieldW * 0.85)
                .lerp(_colorFlow, flowW * 0.5)
                .lerp(_colorHold, holdW * 0.35);
            positions.push(node.position_local.x, node.position_local.y, node.position_local.z);
            colors.push(_nodeColor.r, _nodeColor.g, _nodeColor.b);
        });

        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const material = this._points.material as PointsMaterial;
        material.size = Math.max(0.001, pointSize * circleScale * 1.4);
        this._commitGeometry(this._pointGeometry, this._pointScratch, true);
    }

    private _pushVector(
        positions: number[],
        colors: number[],
        origin: Vector3,
        vector: Vector3,
        scale: number,
        color: Color,
        brightness = 1,
    ) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) return;
        positions.push(
            origin.x,
            origin.y,
            origin.z,
            origin.x + vector.x * scale,
            origin.y + vector.y * scale,
            origin.z + vector.z * scale,
        );
        _tintedColor.copy(color).multiplyScalar(Math.max(0.02, brightness));
        colors.push(_tintedColor.r, _tintedColor.g, _tintedColor.b, _tintedColor.r, _tintedColor.g, _tintedColor.b);
    }

    private _pushMiniMapVector(
        positions: number[],
        colors: number[],
        anchor: Vector3,
        vector: Vector3,
        scale: number,
        color: Color,
        strength: number,
        sectorSize: number,
    ) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) return;
        const maxLength = sectorSize * 0.22;
        const fadeLength = maxLength * Math.max(0.25, 0.45 + strength * 0.55);
        this._pushArrowVector(
            positions,
            colors,
            anchor,
            vector,
            scale,
            color,
            strength,
            fadeLength,
        );
    }

    private _pushArrowVector(
        positions: number[],
        colors: number[],
        origin: Vector3,
        vector: Vector3,
        scale: number,
        color: Color,
        strength: number,
        maxLength: number,
    ) {
        _tmpVectorScaled.copy(vector).multiplyScalar(scale);
        const rawLength = _tmpVectorScaled.length();
        if (rawLength <= 0.0000001) return;

        const length = Math.min(rawLength, Math.max(0.0001, maxLength));
        if (length <= 0.0000001) return;

        const dir = _tmpVectorDirection.copy(_tmpVectorScaled).normalize();
        const target = _tmpVectorTarget.copy(origin).addScaledVector(dir, length);
        const headLength = Math.min(length * 0.28, Math.max(0.01, maxLength * 0.32));
        const side = _tmpVectorSide.set(0, 1, 0).cross(dir);
        if (side.lengthSq() <= 0.000001) {
            side.set(1, 0, 0).cross(dir);
        }
        side.normalize().multiplyScalar(headLength * 0.45);
        const headBase = _tmpVectorHeadBase.copy(target).addScaledVector(dir, -headLength);
        const headA = _tmpVectorHeadA.copy(headBase).add(side);
        const headB = _tmpVectorHeadB.copy(headBase).sub(side);

        const brightness = Math.max(0.1, strength);
        this._pushColoredVectorLine(positions, colors, origin, target, color, brightness);
        this._pushColoredVectorLine(positions, colors, target, headA, color, brightness);
        this._pushColoredVectorLine(positions, colors, target, headB, color, brightness);
    }

    private _collectSectorSummaries(
        layout: FieldDebugLayoutState,
        nodes: FieldNodeSample[],
        config: FieldVectorBufferConfig,
    ) {
        const summaries = this._sectorSummaries;
        const allowedSectors = this._allowedSectors;
        summaries.clear();
        allowedSectors.clear();
        let summaryIndex = 0;
        const vectorBand = Math.max(0, Number(config.vector_band) || 0);
        const focusSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || layout.vector_chunk_size);
        const focusRadius = Math.max(0, Math.floor(Number(config.focus_vector_radius) || 0));

        for (let dz = -focusRadius; dz <= focusRadius; dz++) {
            for (let dy = -focusRadius; dy <= focusRadius; dy++) {
                for (let dx = -focusRadius; dx <= focusRadius; dx++) {
                    const ring = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
                    if (ring > focusRadius) continue;
                    allowedSectors.add(`${config.focus_sector_x + dx}|${config.focus_sector_y + dy}|${config.focus_sector_z + dz}`);
                }
            }
        }
        (config.focus_sector_history ?? []).forEach((entry) => {
            allowedSectors.add(`${entry.sector_x}|${entry.sector_y}|${entry.sector_z}`);
        });

        nodes.forEach((node) => {
            if (!this._isNodeInVectorBand(node, vectorBand, config)) return;
            const sectorX = Math.floor(node.position_local.x / focusSectorSize);
            const sectorY = Math.floor(node.position_local.y / focusSectorSize);
            const sectorZ = Math.floor(node.position_local.z / focusSectorSize);
            const key = `${sectorX}|${sectorY}|${sectorZ}`;
            if (!allowedSectors.has(key)) return;

            let summary = summaries.get(key);
            if (!summary) {
                summary = this._sectorSummaryPool[summaryIndex];
                if (!summary) {
                    summary = {
                        sector_x: 0,
                        sector_y: 0,
                        sector_z: 0,
                        count: 0,
                        gravity_v: new Vector3(),
                        flow_v: new Vector3(),
                        hold_v: new Vector3(),
                        drag_v: new Vector3(),
                        boundary_v: new Vector3(),
                        slope_v: new Vector3(),
                        total_v: new Vector3(),
                    };
                    this._sectorSummaryPool.push(summary);
                }
                summaryIndex++;
                summary.sector_x = sectorX;
                summary.sector_y = sectorY;
                summary.sector_z = sectorZ;
                summary.count = 0;
                summary.gravity_v.set(0, 0, 0);
                summary.flow_v.set(0, 0, 0);
                summary.hold_v.set(0, 0, 0);
                summary.drag_v.set(0, 0, 0);
                summary.boundary_v.set(0, 0, 0);
                summary.slope_v.set(0, 0, 0);
                summary.total_v.set(0, 0, 0);
                summaries.set(key, summary);
            }
            summary.count += 1;
            summary.gravity_v.add(node.gravity_v);
            summary.flow_v.add(node.flow_v);
            summary.hold_v.add(node.hold_v);
            summary.drag_v.add(node.drag_v);
            summary.boundary_v.add(node.boundary_v);
            summary.slope_v.add(node.slope_v);
            summary.total_v.add(node.total_v);
        });

        summaries.forEach((summary) => {
            const invCount = summary.count > 0 ? 1 / summary.count : 0;
            summary.gravity_v.multiplyScalar(invCount);
            summary.flow_v.multiplyScalar(invCount);
            summary.hold_v.multiplyScalar(invCount);
            summary.drag_v.multiplyScalar(invCount);
            summary.boundary_v.multiplyScalar(invCount);
            summary.slope_v.multiplyScalar(invCount);
            summary.total_v.multiplyScalar(invCount);
        });
        return summaries;
    }

    private _isNodeInVectorBand(node: FieldNodeSample, vectorBand: number, config: FieldVectorBufferConfig) {
        if (vectorBand <= 0) return true;
        if (Math.abs(node.phi) <= vectorBand) return true;
        if ((config.show_flow || config.show_hold || config.show_drag) && node.field_w > 0.000001) return true;
        return false;
    }

    private _getHistoryStrength(
        sectorX: number,
        sectorY: number,
        sectorZ: number,
        history: FieldFocusVectorHistoryEntry[] | undefined,
    ) {
        for (const entry of history ?? []) {
            if (entry.sector_x === sectorX && entry.sector_y === sectorY && entry.sector_z === sectorZ) {
                return Math.max(0, Math.min(1, entry.strength));
            }
        }
        return 0;
    }

    private _getSectorMiniMapAnchor(
        sectorX: number,
        sectorY: number,
        sectorZ: number,
        sectorSize: number,
    ) {
        const minX = sectorX * sectorSize;
        const minY = sectorY * sectorSize;
        const minZ = sectorZ * sectorSize;
        const x = minX + sectorSize * 0.5;
        const y = minY + sectorSize * 0.5;
        const z = minZ + sectorSize * 0.5;
        return this._sectorAnchor.set(x, y, z);
    }

    private _pushColoredVectorLine(
        positions: number[],
        colors: number[],
        start: Vector3,
        end: Vector3,
        color: Color,
        brightness: number,
    ) {
        positions.push(start.x, start.y, start.z, end.x, end.y, end.z);
        _tintedColor.copy(color).multiplyScalar(Math.max(0.02, brightness));
        colors.push(_tintedColor.r, _tintedColor.g, _tintedColor.b, _tintedColor.r, _tintedColor.g, _tintedColor.b);
    }

    private _pushBoxEdges(
        positions: number[],
        minX: number,
        minY: number,
        minZ: number,
        maxX: number,
        maxY: number,
        maxZ: number,
    ) {
        this._pushLine(positions, minX, minY, minZ, maxX, minY, minZ);
        this._pushLine(positions, maxX, minY, minZ, maxX, minY, maxZ);
        this._pushLine(positions, maxX, minY, maxZ, minX, minY, maxZ);
        this._pushLine(positions, minX, minY, maxZ, minX, minY, minZ);

        this._pushLine(positions, minX, maxY, minZ, maxX, maxY, minZ);
        this._pushLine(positions, maxX, maxY, minZ, maxX, maxY, maxZ);
        this._pushLine(positions, maxX, maxY, maxZ, minX, maxY, maxZ);
        this._pushLine(positions, minX, maxY, maxZ, minX, maxY, minZ);

        this._pushLine(positions, minX, minY, minZ, minX, maxY, minZ);
        this._pushLine(positions, maxX, minY, minZ, maxX, maxY, minZ);
        this._pushLine(positions, maxX, minY, maxZ, maxX, maxY, maxZ);
        this._pushLine(positions, minX, minY, maxZ, minX, maxY, maxZ);
    }

    private _pushLine(
        positions: number[],
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
    ) {
        positions.push(x0, y0, z0, x1, y1, z1);
    }

    private _pushColoredLine(
        positions: number[],
        colors: number[],
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
        color: Color,
    ) {
        positions.push(x0, y0, z0, x1, y1, z1);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }

    private _shouldRenderHeroVector(
        entry: Pick<SpaceFieldDebugVector, "key" | "owner">,
        config: FieldVectorBufferConfig,
    ) {
        if (!this._isOwnerCompatibleWithMode(entry.owner, config.consumer_mode)) return false;
        const key = entry.key;
        if (entry.owner === "world_physics") {
            return config.world_physics_enable
                && config.world_physics_applied_gravity
                && key === "gravity";
        }
        if (entry.owner === "near") {
            return config.near_enable
                && config.near_applied_hold
                && key === "hold";
        }
        if (entry.owner === "collider") {
            return config.collider_enable
                && config.collider_applied_boundary
                && (key === "boundary" || key === "stick" || key === "contact_n" || key === "contact_t" || key === "penetration");
        }
        if (entry.owner === "capture") {
            return config.capture_enable
                && config.capture_applied_flow
                && (key === "flow" || key === "field_flow");
        }
        if (entry.owner === "layer") {
            return config.layer_enable
                && config.layer_applied_hold
                && (key === "hold" || key === "field_normal");
        }
        if (entry.owner === "follow") {
            if (!config.surface_follow_enable) return false;
            if (key === "flow" || key === "field_flow") return config.surface_follow_applied_flow;
            if (key === "slope") return config.surface_follow_applied_slope;
        }
        return false;
    }

    private _isOwnerCompatibleWithMode(owner: SpaceFieldDebugOwner | undefined, mode: SpaceFieldDebugMode | undefined) {
        if (owner === "near") return mode == null || mode === "NEAR_FIELD";
        if (owner === "capture" || owner === "layer" || owner === "follow") {
            return mode == null || mode === "ARCADE_FLOW";
        }
        return true;
    }

    private _commitGeometry(geometry: BufferGeometry, scratch: GeometryScratch, withColors: boolean) {
        const floatCount = scratch.positions.length;
        if (floatCount <= 0) {
            geometry.setDrawRange(0, 0);
            return;
        }

        const position = this._ensureAttributeCapacity(geometry, "position", floatCount);
        (position.array as Float32Array).set(scratch.positions, 0);
        this._markAttributeUpdated(position, floatCount);

        if (withColors) {
            const color = this._ensureAttributeCapacity(geometry, "color", scratch.colors.length);
            (color.array as Float32Array).set(scratch.colors, 0);
            this._markAttributeUpdated(color, scratch.colors.length);
        }

        geometry.setDrawRange(0, Math.floor(floatCount / 3));
        this._diagnostics.buffer_updates++;
    }

    private _ensureAttributeCapacity(geometry: BufferGeometry, name: "position" | "color", requiredFloats: number) {
        const current = geometry.getAttribute(name) as PooledFloat32BufferAttribute | undefined;
        const currentCapacity = current ? current.array.length : 0;
        if (current && currentCapacity >= requiredFloats) return current;

        const requiredVertices = Math.max(1, Math.ceil(requiredFloats / 3));
        let capacityVertices = Math.max(1, Math.floor(currentCapacity / 3));
        while (capacityVertices < requiredVertices) capacityVertices *= 2;

        const next = new Float32BufferAttribute(
            new Float32Array(capacityVertices * 3),
            3,
        ) as PooledFloat32BufferAttribute;
        next.setUsage(DynamicDrawUsage);
        next._fieldDebugUpdateRange = { start: 0, count: 0 };
        geometry.setAttribute(name, next);
        this._diagnostics.buffer_rebuilds++;
        return next;
    }

    private _markAttributeUpdated(attribute: PooledFloat32BufferAttribute, count: number) {
        const range = attribute._fieldDebugUpdateRange
            ?? (attribute._fieldDebugUpdateRange = { start: 0, count: 0 });
        range.start = 0;
        range.count = count;
        attribute.updateRanges.length = 1;
        attribute.updateRanges[0] = range;
        attribute.needsUpdate = true;
    }

    private _getColor(value: string) {
        let color = this._colorCache.get(value);
        if (!color) {
            color = new Color(value);
            this._colorCache.set(value, color);
        }
        return color;
    }

    private _disposeMaterial(material: unknown) {
        if (Array.isArray(material)) {
            material.forEach((it) => {
                //@ts-ignore
                it?.dispose?.();
            });
            return;
        }
        //@ts-ignore
        material?.dispose?.();
    }
}
