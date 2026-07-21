import {
    BufferAttribute,
    Color,
    DoubleSide,
    Group,
    Mesh,
    MeshBasicMaterial,
} from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { WorldFieldChunk } from "../Components/WorldField/WorldFieldChunk";
import { CustomPlaneGeometry } from "../Components/MorphMesh/CustomPlaneGeometry";
import { FieldFocusSurfaceHistoryEntry } from "./FieldFocusHistoryVolume";
import { computeFieldLayerOffset, createFieldLayerOffsets } from "./FieldDebugLayerMath";
import { FIELD_DEBUG_COLORS } from "./FieldDebugColors";

export type FieldSurfaceLayerConfig = {
    show_surface_layers: boolean;
    render_chunk_resolution: number;
    render_chunk_window: number;
    render_chunk_padding: number;
    surface_layer_count: number;
    field_extent: number;
    surface_opacity: number;
    focus_enable: boolean;
    focus_layer: boolean;
    focus_dim: number;
    focus_surface_opacity: number;
    focus_surface_radius: number;
    focus_chunk_x: number;
    focus_chunk_z: number;
    focus_sector_size: number;
    focus_sector_x: number;
    focus_sector_z: number;
    focus_sector_min_x: number;
    focus_sector_min_z: number;
    focus_hero_local_y: number;
    focus_boundary_local_y: number;
    focus_layer_a: number;
    focus_layer_b: number;
    focus_sector_resolution: number;
    focus_sector_history?: FieldFocusSurfaceHistoryEntry[];
};

export type FieldSurfaceChunkSnapshot = {
    chunk_key: string;
    chunk_revision: number;
    chunk_x: number;
    chunk_z: number;
    center_x: number;
    center_z: number;
    chunk_size: number;
    resolution: number;
    base_positions: Float32Array;
    heights: Float32Array;
    layer_offsets: Float32Array;
};

type DenseMeshEntry = {
    mesh: Mesh;
    material: MeshBasicMaterial;
    layer_index: number;
    layer_offset: number;
    base_color: Color;
    base_opacity: number;
    base_positions: Float32Array;
};

type ChunkSlotEntry = {
    group: Group;
    dense: DenseMeshEntry;
    assigned_chunk_key: string | null;
    assigned_surface_snapshot: FieldSurfaceChunkSnapshot | null;
};

type CachedChunkSurface = {
    snapshot: FieldSurfaceChunkSnapshot;
};

type FocusOverlayEntry = {
    mesh: Mesh;
    material: MeshBasicMaterial;
    base_positions: Float32Array;
    geometry_valid: boolean;
    geometry_chunk_key: string | null;
    geometry_chunk_revision: number;
    geometry_center_x: number;
    geometry_center_z: number;
};

type FocusSectorSpec = {
    sector_x: number;
    sector_z: number;
    layer_index: number;
    center_x: number;
    center_z: number;
    strength: number;
    layer_offset: number;
    layer_color: Color;
    source_chunk_key: string | null;
    source_chunk_revision: number;
};

export type FieldSurfaceLayerDiagnostics = {
    pool_rebuilds: number;
    pool_grows: number;
    geometry_updates: number;
    focus_pool_rebuilds: number;
    focus_pool_grows: number;
    focus_geometry_updates: number;
    bounds_updates: number;
    focus_spec_pool_grows: number;
    dense_mesh_capacity: number;
    focus_mesh_capacity: number;
    focus_spec_capacity: number;
};

const _upColor = new Color(FIELD_DEBUG_COLORS.surfaceUp);
const _centerColor = new Color(FIELD_DEBUG_COLORS.surfaceCenter);
const _downColor = new Color(FIELD_DEBUG_COLORS.surfaceDown);
export class FieldSurfaceLayerRenderer extends Group {
    readonly worldField: WorldField;
    readonly diagnostics: FieldSurfaceLayerDiagnostics = {
        pool_rebuilds: 0,
        pool_grows: 0,
        geometry_updates: 0,
        focus_pool_rebuilds: 0,
        focus_pool_grows: 0,
        focus_geometry_updates: 0,
        bounds_updates: 0,
        focus_spec_pool_grows: 0,
        dense_mesh_capacity: 0,
        focus_mesh_capacity: 0,
        focus_spec_capacity: 0,
    };

    private readonly _chunkSlots: ChunkSlotEntry[] = [];
    private readonly _visibleChunks: WorldFieldChunk[] = [];
    private readonly _visibleChunkKeys = new Set<string>();
    private readonly _surfaceCache = new Map<string, CachedChunkSurface>();
    private readonly _focusOverlayGroup = new Group();
    private readonly _focusOverlayEntries: FocusOverlayEntry[] = [];
    private readonly _focusSectorSpecs: FocusSectorSpec[] = [];
    private readonly _visibleChunkSnapshots: FieldSurfaceChunkSnapshot[] = [];
    private _focusSectorSpecCount = 0;
    private _focusOverlayWasVisible = false;
    private _poolChunkSize = Number.NaN;
    private _poolResolution = 0;
    private _poolWindow = 0;
    private _focusOverlaySectorSize = Number.NaN;
    private _focusOverlayResolution = 0;
    private _layerOffsetsCount = 0;
    private _layerOffsetsExtent = Number.NaN;
    private _layerOffsets = new Float32Array(0);
    private _renderCenterChunkX = 0;
    private _renderCenterChunkZ = 0;
    private _hasRenderCenter = false;

    constructor(worldField: WorldField) {
        super();
        this.name = "FieldSurfaceLayerRenderer";
        this.worldField = worldField;
        this._focusOverlayGroup.name = "FieldSurfaceFocusOverlay";
        this.add(this._focusOverlayGroup);
    }

    /**
     * Массив стабилен между вызовами и обновляется владельцем in-place.
     * Потребитель читает его как frame-local snapshot и не мутирует.
     */
    getVisibleChunkSnapshots(): FieldSurfaceChunkSnapshot[] {
        return this._visibleChunkSnapshots;
    }

    getRenderCenterChunkX() {
        return this._renderCenterChunkX;
    }

    getRenderCenterChunkZ() {
        return this._renderCenterChunkZ;
    }

    applyFocus(config: Pick<
        FieldSurfaceLayerConfig,
        "focus_enable" | "focus_layer" | "focus_dim" | "focus_surface_opacity" | "focus_surface_radius" | "focus_chunk_x" | "focus_chunk_z" | "focus_sector_size" | "focus_sector_x" | "focus_sector_z" | "focus_sector_min_x" | "focus_sector_min_z" | "focus_hero_local_y" | "focus_boundary_local_y" | "surface_layer_count" | "field_extent" | "focus_layer_a" | "focus_layer_b" | "focus_sector_resolution" | "focus_sector_history"
    >) {
        this._updateFocusOverlays(config);
        this._applyFocusStyles(config, 1);
    }

    updateFromWorld(config: FieldSurfaceLayerConfig) {
        this.visible = config.show_surface_layers;
        if (!config.show_surface_layers) return false;

        const visibleChunks = this._getVisibleChunks(config);
        const poolChunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const poolResolution = Math.max(2, Math.floor(Number(config.render_chunk_resolution) || 2));
        const poolWindow = normalizeOddWindow(config.render_chunk_window);
        const poolChanged = Math.abs(poolChunkSize - this._poolChunkSize) > 0.000001
            || poolResolution !== this._poolResolution
            || poolWindow !== this._poolWindow;

        if (poolChanged) {
            this._clearChunkSlots();
            this._poolChunkSize = poolChunkSize;
            this._poolResolution = poolResolution;
            this._poolWindow = poolWindow;
            this.diagnostics.pool_rebuilds++;
        }
        this._ensureChunkPool(visibleChunks.length, config);

        this._pruneSurfaceCache(config.render_chunk_resolution);
        this._assignChunksToSlots(visibleChunks);
        this._updateVisibleChunkGeometry(config);
        return true;
    }

    dispose() {
        this._clearChunkSlots();
        this._clearFocusOverlays();
        this.removeFromParent();
        this._surfaceCache.clear();
        this._visibleChunkSnapshots.length = 0;
        this._focusSectorSpecs.length = 0;
        this._focusSectorSpecCount = 0;
        this._poolChunkSize = Number.NaN;
        this._poolResolution = 0;
        this._poolWindow = 0;
        this._focusOverlaySectorSize = Number.NaN;
        this._focusOverlayResolution = 0;
        this._layerOffsetsCount = 0;
        this._layerOffsetsExtent = Number.NaN;
        this._layerOffsets = new Float32Array(0);
        this.diagnostics.dense_mesh_capacity = 0;
        this.diagnostics.focus_mesh_capacity = 0;
        this.diagnostics.focus_spec_capacity = 0;
        this._hasRenderCenter = false;
    }

    private _getVisibleChunks(config: FieldSurfaceLayerConfig) {
        const worldRadius = Math.max(0, Math.floor((Math.max(1, Number(this.worldField.chunkDebug.windowSize) || 1) - 1) * 0.5));
        const meshWindow = normalizeOddWindow(config.render_chunk_window);
        const meshRadius = Math.max(0, Math.floor((meshWindow - 1) * 0.5));
        const effectivePadding = Math.min(worldRadius, meshRadius, Math.max(0, Math.floor(Number(config.render_chunk_padding) || 0)));
        const targetCenterChunkX = this.worldField.chunkDebug.centerChunkX;
        const targetCenterChunkZ = this.worldField.chunkDebug.centerChunkZ;

        if (!this._hasRenderCenter) {
            this._renderCenterChunkX = targetCenterChunkX;
            this._renderCenterChunkZ = targetCenterChunkZ;
            this._hasRenderCenter = true;
        } else if (this._shouldSnapRenderCenter(targetCenterChunkX, targetCenterChunkZ, meshRadius, effectivePadding)) {
            this._renderCenterChunkX = targetCenterChunkX;
            this._renderCenterChunkZ = targetCenterChunkZ;
        } else {
            this._renderCenterChunkX = stepToward(this._renderCenterChunkX, targetCenterChunkX, Math.max(1, effectivePadding || 1));
            this._renderCenterChunkZ = stepToward(this._renderCenterChunkZ, targetCenterChunkZ, Math.max(1, effectivePadding || 1));
        }

        this._visibleChunks.length = 0;
        this._visibleChunkKeys.clear();
        // Diagnostic window обычно на порядки меньше production-window.
        // Прямые lookup-и оставляют стоимость O(render window), а не O(all chunks).
        for (let dz = -meshRadius; dz <= meshRadius; dz++) {
            for (let dx = -meshRadius; dx <= meshRadius; dx++) {
                const chunkX = this._renderCenterChunkX + dx;
                const chunkZ = this._renderCenterChunkZ + dz;
                const chunk = this.worldField.activeChunks.get(this.worldField.generator.getChunkKey(chunkX, chunkZ));
                if (chunk) {
                    this._visibleChunks.push(chunk);
                    this._visibleChunkKeys.add(chunk.key);
                }
            }
        }
        return this._visibleChunks;
    }

    private _shouldSnapRenderCenter(targetCenterChunkX: number, targetCenterChunkZ: number, meshRadius: number, effectivePadding: number) {
        const dx = Math.abs(targetCenterChunkX - this._renderCenterChunkX);
        const dz = Math.abs(targetCenterChunkZ - this._renderCenterChunkZ);
        const hardSnapDistance = Math.max(2, meshRadius + effectivePadding + 1);
        if (dx > hardSnapDistance || dz > hardSnapDistance) return true;

        const centerKey = this.worldField.generator.getChunkKey(this._renderCenterChunkX, this._renderCenterChunkZ);
        return (dx > 0 || dz > 0) && !this.worldField.activeChunks.has(centerKey);
    }

    private _clearChunkSlots() {
        while (this._chunkSlots.length) {
            const slot = this._chunkSlots.pop();
            if (!slot) continue;
            this.remove(slot.group);
            slot.dense.mesh.geometry?.dispose();
            slot.dense.material.dispose();
        }
        this._visibleChunkSnapshots.length = 0;
        this.diagnostics.dense_mesh_capacity = 0;
    }

    private _clearFocusOverlays() {
        while (this._focusOverlayEntries.length) {
            const entry = this._focusOverlayEntries.pop();
            if (!entry) continue;
            this._focusOverlayGroup.remove(entry.mesh);
            entry.mesh.geometry?.dispose();
            entry.material.dispose();
        }
        this._focusOverlayGroup.visible = false;
        this._focusOverlayWasVisible = false;
        this._focusOverlaySectorSize = Number.NaN;
        this._focusOverlayResolution = 0;
        this.diagnostics.focus_mesh_capacity = 0;
    }

    private _ensureChunkPool(slotCount: number, config: FieldSurfaceLayerConfig) {
        this.visible = config.show_surface_layers;

        for (let slotIndex = this._chunkSlots.length; slotIndex < slotCount; slotIndex++) {
            const slotGroup = new Group();
            slotGroup.name = `FieldSurfaceChunkSlot_${slotIndex}`;
            slotGroup.visible = false;
            const dense = this._createDenseEntry(config);
            slotGroup.add(dense.mesh);
            this._chunkSlots.push({
                group: slotGroup,
                dense,
                assigned_chunk_key: null,
                assigned_surface_snapshot: null,
            });
            this.add(slotGroup);
            this.diagnostics.pool_grows++;
            this.diagnostics.dense_mesh_capacity = this._chunkSlots.length;
        }
    }

    private _createDenseEntry(config: FieldSurfaceLayerConfig): DenseMeshEntry {
        const layerCount = Math.max(1, Math.floor(config.surface_layer_count));
        const extent = Math.max(0.001, Number(config.field_extent) || 0.001);
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const surfaceResolution = Math.max(2, Math.floor(Number(config.render_chunk_resolution) || 2));
        const layerIndex = Math.floor((layerCount - 1) * 0.5);
        const layerOffset = this._getLayerOffset(layerIndex, layerCount, extent);
        const layerColor = this._getLayerColor(layerOffset, extent);
        const geometry = new CustomPlaneGeometry({
            chunkSize,
            resolution: surfaceResolution,
        });
        const material = new MeshBasicMaterial({
            color: layerColor,
            transparent: true,
            opacity: this._getLayerOpacity(layerOffset, extent, config.surface_opacity),
            depthWrite: false,
            depthTest: true,
            side: DoubleSide,
            // Плотная решётка принадлежит ровно одному выбранному слою.
            wireframe: true,
        });
        const mesh = new Mesh(geometry, material);
        mesh.position.set(0, layerOffset, 0);
        mesh.renderOrder = 200;
        return {
            mesh,
            material,
            layer_index: layerIndex,
            layer_offset: layerOffset,
            base_color: layerColor.clone(),
            base_opacity: this._getLayerOpacity(layerOffset, extent, config.surface_opacity),
            base_positions: new Float32Array((geometry.getAttribute("position") as BufferAttribute).array as Float32Array),
        };
    }

    private _assignChunksToSlots(chunks: WorldFieldChunk[]) {
        this._chunkSlots.forEach((slot, slotIndex) => {
            const chunk = chunks[slotIndex] ?? null;
            slot.assigned_chunk_key = chunk?.key ?? null;
            slot.group.visible = chunk != null;
            if (!chunk) {
                slot.assigned_surface_snapshot = null;
                return;
            }
            slot.group.position.set(chunk.centerX, 0, chunk.centerZ);
        });
    }

    private _updateVisibleChunkGeometry(config: FieldSurfaceLayerConfig) {
        const layerOffsets = this._getLayerOffsets(
            Math.max(1, Math.floor(config.surface_layer_count)),
            Math.max(0.001, Number(config.field_extent) || 0.001),
        );
        this._visibleChunkSnapshots.length = 0;

        this._chunkSlots.forEach((slot) => {
            if (!slot.group.visible || !slot.assigned_chunk_key) return;
            const chunk = this.worldField.activeChunks.get(slot.assigned_chunk_key) ?? null;
            if (!chunk) {
                slot.group.visible = false;
                return;
            }
            const cached = this._getCachedChunkSurface(chunk, config.render_chunk_resolution, slot.dense.base_positions);
            cached.snapshot.layer_offsets = layerOffsets;
            this._visibleChunkSnapshots.push(cached.snapshot);
            if (slot.assigned_surface_snapshot === cached.snapshot) return;
            this._updateChunkSlotGeometry(slot, cached.snapshot);
            slot.assigned_surface_snapshot = cached.snapshot;
        });

        this._applyFocusStyles(config, config.surface_opacity);
    }

    private _updateChunkSlotGeometry(slot: ChunkSlotEntry, snapshot: Omit<FieldSurfaceChunkSnapshot, "layer_offsets">) {
        const entry = slot.dense;
        const geometry = entry.mesh.geometry as CustomPlaneGeometry;
        const positionAttr = geometry.getAttribute("position") as BufferAttribute;
        const positions = positionAttr.array as Float32Array;

        for (let i = 0; i < positions.length; i += 3) {
            const vertexIndex = i / 3;
            positions[i] = snapshot.base_positions[i];
            positions[i + 1] = snapshot.heights[vertexIndex];
            positions[i + 2] = snapshot.base_positions[i + 2];
        }

        positionAttr.needsUpdate = true;
        this._refreshGeometryBounds(geometry);
        this.diagnostics.geometry_updates++;
    }

    private _getCachedChunkSurface(
        chunk: WorldFieldChunk,
        renderChunkResolution: number,
        basePositions: Float32Array | null,
    ) {
        const resolution = Math.max(2, Math.floor(Number(renderChunkResolution) || 2));
        const vertexCount = Math.max(0, Math.floor((basePositions?.length ?? 0) / 3));
        const cached = this._surfaceCache.get(chunk.key);
        if (
            cached
            && cached.snapshot.chunk_revision === chunk.revision
            && cached.snapshot.chunk_size === chunk.size
            && cached.snapshot.resolution === resolution
            && cached.snapshot.heights.length === vertexCount
        ) {
            return cached;
        }

        const safeBasePositions = basePositions ?? new Float32Array(0);
        const heights = new Float32Array(vertexCount);

        for (let i = 0; i < safeBasePositions.length; i += 3) {
            const vertexIndex = i / 3;
            const localX = safeBasePositions[i];
            const localZ = safeBasePositions[i + 2];
            const fieldX = chunk.centerX + localX;
            const fieldZ = chunk.centerZ + localZ;
            heights[vertexIndex] = this.worldField.sampleHeightField(fieldX, fieldZ);
        }

        const next: CachedChunkSurface = {
            snapshot: {
                chunk_key: chunk.key,
                chunk_revision: chunk.revision,
                chunk_x: chunk.chunkX,
                chunk_z: chunk.chunkZ,
                center_x: chunk.centerX,
                center_z: chunk.centerZ,
                chunk_size: chunk.size,
                resolution,
                base_positions: new Float32Array(safeBasePositions),
                heights,
                layer_offsets: this._layerOffsets,
            },
        };
        this._surfaceCache.set(chunk.key, next);
        return next;
    }

    private _pruneSurfaceCache(renderChunkResolution: number) {
        const resolution = Math.max(2, Math.floor(Number(renderChunkResolution) || 2));
        this._surfaceCache.forEach((cached, chunkKey) => {
            const active = this.worldField.activeChunks.get(cached.snapshot.chunk_key);
            if (
                !this._visibleChunkKeys.has(chunkKey) ||
                !active ||
                active.revision !== cached.snapshot.chunk_revision ||
                cached.snapshot.resolution !== resolution
            ) {
                this._surfaceCache.delete(chunkKey);
            }
        });
    }

    private _getLayerOffsets(layerCount: number, extent: number) {
        if (
            layerCount !== this._layerOffsetsCount
            || Math.abs(extent - this._layerOffsetsExtent) > 0.000001
        ) {
            this._layerOffsets = createFieldLayerOffsets(layerCount, extent);
            this._layerOffsetsCount = layerCount;
            this._layerOffsetsExtent = extent;
        }
        return this._layerOffsets;
    }

    private _getLayerOffset(layerIndex: number, layerCount: number, extent: number) {
        return computeFieldLayerOffset(layerIndex, layerCount, extent);
    }

    private _getLayerColor(offset: number, extent: number, target = new Color()) {
        const normalized = Math.max(-1, Math.min(1, offset / Math.max(0.0001, extent)));
        if (normalized > 0) {
            return target.copy(_centerColor).lerp(_upColor, normalized);
        }
        return target.copy(_centerColor).lerp(_downColor, Math.abs(normalized));
    }

    private _getLayerOpacity(offset: number, extent: number, baseOpacity: number) {
        const normalized = Math.max(0, 1 - Math.abs(offset) / Math.max(0.0001, extent));
        const visibility = 0.35 + normalized * 0.65;
        return Math.max(0.08, visibility * Math.max(0.01, baseOpacity));
    }

    private _applyFocusStyles(
        config: Pick<FieldSurfaceLayerConfig, "focus_enable" | "focus_layer" | "surface_layer_count" | "field_extent">,
        surfaceOpacity: number,
    ) {
        const focusOverlayActive = config.focus_enable
            && config.focus_layer
            && this._focusOverlayWasVisible;
        const layerCount = Math.max(1, Math.floor(config.surface_layer_count));
        const centerLayer = Math.floor((layerCount - 1) * 0.5);
        const extent = Math.max(0.001, Number(config.field_extent) || 0.001);
        const selectedLayer = centerLayer;
        const selectedOffset = this._getLayerOffset(selectedLayer, layerCount, extent);

        this._chunkSlots.forEach((slot) => {
            const entry = slot.dense;
            // Focus-region уже является выбранной плотной сеткой. Базовую
            // chunk-grid в этот момент скрываем, чтобы не удваивать линии.
            entry.mesh.visible = slot.group.visible && !focusOverlayActive;
            if (focusOverlayActive) return;

            entry.layer_index = selectedLayer;
            entry.layer_offset = selectedOffset;
            entry.mesh.position.y = selectedOffset;
            this._getLayerColor(selectedOffset, extent, entry.base_color);
            entry.base_opacity = this._getLayerOpacity(selectedOffset, extent, surfaceOpacity);
            entry.material.opacity = Math.max(0.02, entry.base_opacity);
            entry.material.color.copy(entry.base_color).multiplyScalar(1.08);
        });
    }

    private _updateFocusOverlays(config: Pick<
        FieldSurfaceLayerConfig,
        "focus_enable" | "focus_layer" | "focus_dim" | "focus_surface_opacity" | "focus_surface_radius" | "focus_sector_size" | "focus_sector_x" | "focus_sector_z" | "focus_sector_min_x" | "focus_sector_min_z" | "focus_layer_a" | "focus_layer_b" | "focus_sector_resolution" | "field_extent" | "surface_layer_count" | "focus_sector_history"
    >) {
        this._focusSectorSpecCount = 0;
        if (
            !config.focus_enable ||
            !config.focus_layer ||
            this._visibleChunkSnapshots.length <= 0 ||
            config.focus_sector_size <= 0
        ) {
            this._hideFocusOverlays();
            return;
        }

        const safeSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || 0.0001);
        const safeResolution = Math.max(2, Math.floor(Number(config.focus_sector_resolution) || 2));
        const layerCount = Math.max(1, Math.floor(config.surface_layer_count));
        const extent = Math.max(0.001, Number(config.field_extent) || 0.001);
        const layerOffsets = this._getLayerOffsets(
            layerCount,
            extent,
        );
        const focusRadius = Math.max(0, Math.floor(Number(config.focus_surface_radius) || 0));
        const focusDim = Math.max(0.05, Math.min(1, Number(config.focus_dim) || 0.2));
        // Второй ближайший слой остаётся численным focus-фактом. Dense backend
        // намеренно рисует только A, иначе поверх trace появится вторая решётка.
        const selectedLayer = Math.max(0, Math.min(layerCount - 1, Math.floor(config.focus_layer_a)));
        const selectedOffset = layerOffsets[selectedLayer] ?? 0;
        for (let dz = -focusRadius; dz <= focusRadius; dz++) {
            for (let dx = -focusRadius; dx <= focusRadius; dx++) {
                const ring = Math.max(Math.abs(dx), Math.abs(dz));
                if (ring > focusRadius) continue;
                const strength = focusRadius <= 0
                    ? 1
                    : Math.max(focusDim, 1 - (ring / Math.max(1, focusRadius + 1)));
                this._addFocusSectorSpec(
                    config.focus_sector_x + dx,
                    config.focus_sector_z + dz,
                    selectedLayer,
                    strength,
                    safeSectorSize,
                    selectedOffset,
                    extent,
                );
            }
        }

        const history = config.focus_sector_history;
        if (history) {
            for (let index = 0; index < history.length; index++) {
                const historyEntry = history[index];
                if (historyEntry.layer_index !== selectedLayer) continue;
                this._addFocusSectorSpec(
                    historyEntry.sector_x,
                    historyEntry.sector_z,
                    selectedLayer,
                    Math.max(focusDim, historyEntry.strength),
                    safeSectorSize,
                    selectedOffset,
                    extent,
                );
            }
        }

        const topologyChanged = Math.abs(safeSectorSize - this._focusOverlaySectorSize) > 0.000001
            || safeResolution !== this._focusOverlayResolution;
        if (topologyChanged) {
            this._clearFocusOverlays();
            this._focusOverlaySectorSize = safeSectorSize;
            this._focusOverlayResolution = safeResolution;
            this.diagnostics.focus_pool_rebuilds++;
        }
        this._ensureFocusOverlayPool(this._focusSectorSpecCount, safeSectorSize, safeResolution);

        const focusSurfaceOpacity = Math.max(0.02, Math.min(1, Number(config.focus_surface_opacity) || 0.52));
        const hasFocusSpecs = this._focusSectorSpecCount > 0;
        this._focusOverlayGroup.visible = hasFocusSpecs;
        this._focusOverlayWasVisible = hasFocusSpecs;
        for (let index = 0; index < this._focusOverlayEntries.length; index++) {
            const entry = this._focusOverlayEntries[index];
            if (index >= this._focusSectorSpecCount) {
                entry.mesh.visible = false;
                continue;
            }

            const spec = this._focusSectorSpecs[index];
            if (!spec.source_chunk_key) {
                entry.mesh.visible = false;
                continue;
            }

            entry.mesh.visible = true;
            entry.mesh.position.set(spec.center_x, spec.layer_offset, spec.center_z);
            const geometryChanged = !entry.geometry_valid
                || entry.geometry_chunk_key !== spec.source_chunk_key
                || entry.geometry_chunk_revision !== spec.source_chunk_revision
                || Math.abs(entry.geometry_center_x - spec.center_x) > 0.000001
                || Math.abs(entry.geometry_center_z - spec.center_z) > 0.000001;
            if (geometryChanged) {
                this._updateFocusOverlayGeometry(entry);
                entry.geometry_valid = true;
                entry.geometry_chunk_key = spec.source_chunk_key;
                entry.geometry_chunk_revision = spec.source_chunk_revision;
                entry.geometry_center_x = spec.center_x;
                entry.geometry_center_z = spec.center_z;
                this.diagnostics.focus_geometry_updates++;
            }
            const emphasis = Math.max(focusDim, spec.strength);
            entry.material.opacity = Math.max(0.04, focusSurfaceOpacity * emphasis);
            entry.material.color.copy(spec.layer_color).multiplyScalar(Math.max(0.75, 0.95 + emphasis * 0.18));
        }
    }

    private _addFocusSectorSpec(
        sectorX: number,
        sectorZ: number,
        layerIndex: number,
        strength: number,
        sectorSize: number,
        layerOffset: number,
        extent: number,
    ) {
        const centerX = (sectorX + 0.5) * sectorSize;
        const centerZ = (sectorZ + 0.5) * sectorSize;
        const source = this._findVisibleChunkSnapshot(centerX, centerZ);
        if (!source) return;

        for (let index = 0; index < this._focusSectorSpecCount; index++) {
            const existing = this._focusSectorSpecs[index];
            if (
                existing.sector_x === sectorX
                && existing.sector_z === sectorZ
                && existing.layer_index === layerIndex
            ) {
                existing.strength = Math.max(existing.strength, strength);
                return;
            }
        }

        let spec = this._focusSectorSpecs[this._focusSectorSpecCount];
        if (!spec) {
            spec = {
                sector_x: 0,
                sector_z: 0,
                layer_index: 0,
                center_x: 0,
                center_z: 0,
                strength: 0,
                layer_offset: 0,
                layer_color: new Color(),
                source_chunk_key: null,
                source_chunk_revision: -1,
            };
            this._focusSectorSpecs.push(spec);
            this.diagnostics.focus_spec_pool_grows++;
            this.diagnostics.focus_spec_capacity = this._focusSectorSpecs.length;
        }

        spec.sector_x = sectorX;
        spec.sector_z = sectorZ;
        spec.layer_index = layerIndex;
        spec.center_x = centerX;
        spec.center_z = centerZ;
        spec.strength = strength;
        spec.layer_offset = layerOffset;
        spec.source_chunk_key = source.chunk_key;
        spec.source_chunk_revision = source.chunk_revision;
        this._getLayerColor(layerOffset, extent, spec.layer_color);
        this._focusSectorSpecCount++;
    }

    private _ensureFocusOverlayPool(count: number, sectorSize: number, resolution: number) {
        for (let index = this._focusOverlayEntries.length; index < count; index++) {
            const geometry = new CustomPlaneGeometry({
                chunkSize: sectorSize,
                resolution,
            });
            const material = new MeshBasicMaterial({
                color: _centerColor,
                transparent: true,
                opacity: 0.52,
                depthWrite: false,
                depthTest: true,
                side: DoubleSide,
                wireframe: true,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2,
            });
            const mesh = new Mesh(geometry, material);
            mesh.renderOrder = 500 + index;
            const basePositions = new Float32Array((geometry.getAttribute("position") as BufferAttribute).array as Float32Array);
            this._focusOverlayEntries.push({
                mesh,
                material,
                base_positions: basePositions,
                geometry_valid: false,
                geometry_chunk_key: null,
                geometry_chunk_revision: -1,
                geometry_center_x: Number.NaN,
                geometry_center_z: Number.NaN,
            });
            this._focusOverlayGroup.add(mesh);
            this.diagnostics.focus_pool_grows++;
            this.diagnostics.focus_mesh_capacity = this._focusOverlayEntries.length;
        }
    }

    private _findVisibleChunkSnapshot(centerX: number, centerZ: number) {
        for (let index = 0; index < this._visibleChunkSnapshots.length; index++) {
            const snapshot = this._visibleChunkSnapshots[index];
            const half = snapshot.chunk_size * 0.5;
            if (
                centerX < snapshot.center_x - half ||
                centerX > snapshot.center_x + half ||
                centerZ < snapshot.center_z - half ||
                centerZ > snapshot.center_z + half
            ) {
                continue;
            }
            return snapshot;
        }
        return null;
    }

    private _updateFocusOverlayGeometry(entry: FocusOverlayEntry) {
        const geometry = entry.mesh.geometry as CustomPlaneGeometry;
        const positionAttr = geometry.getAttribute("position") as BufferAttribute;
        const positions = positionAttr.array as Float32Array;

        for (let i = 0; i < positions.length; i += 3) {
            const localX = entry.base_positions[i];
            const localZ = entry.base_positions[i + 2];
            const fieldX = entry.mesh.position.x + localX;
            const fieldZ = entry.mesh.position.z + localZ;
            positions[i] = localX;
            positions[i + 1] = this.worldField.sampleHeightField(fieldX, fieldZ);
            positions[i + 2] = localZ;
        }

        positionAttr.needsUpdate = true;
        this._refreshGeometryBounds(geometry);
    }

    private _hideFocusOverlays() {
        this._focusOverlayGroup.visible = false;
        if (!this._focusOverlayWasVisible) return;
        for (let index = 0; index < this._focusOverlayEntries.length; index++) {
            this._focusOverlayEntries[index].mesh.visible = false;
        }
        this._focusOverlayWasVisible = false;
    }

    private _refreshGeometryBounds(geometry: CustomPlaneGeometry) {
        // Positions меняются только по state key, поэтому bounds также
        // пересчитываются только здесь, а не в каждом кадре render-loop.
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        this.diagnostics.bounds_updates++;
    }
}

function normalizeOddWindow(value: number) {
    let next = Math.max(1, Math.floor(Number(value) || 1));
    if (next % 2 === 0) next += 1;
    return next;
}

function stepToward(current: number, target: number, maxStep: number) {
    if (current === target) return current;
    if (target > current) return Math.min(target, current + Math.max(1, maxStep));
    return Math.max(target, current - Math.max(1, maxStep));
}
