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
    surface_wireframe: boolean;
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
    normals: Float32Array;
    layer_offsets: Float32Array;
};

type LayerMeshEntry = {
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
    layers: LayerMeshEntry[];
    assigned_chunk_key: string | null;
    assigned_surface_key: string | null;
};

type CachedChunkSurface = {
    cache_key: string;
    snapshot: Omit<FieldSurfaceChunkSnapshot, "layer_offsets">;
};

type FocusOverlayEntry = {
    mesh: Mesh;
    material: MeshBasicMaterial;
    base_positions: Float32Array;
};

const _upColor = new Color(FIELD_DEBUG_COLORS.surfaceUp);
const _centerColor = new Color(FIELD_DEBUG_COLORS.surfaceCenter);
const _downColor = new Color(FIELD_DEBUG_COLORS.surfaceDown);
export class FieldSurfaceLayerRenderer extends Group {
    readonly worldField: WorldField;

    private readonly _chunkSlots: ChunkSlotEntry[] = [];
    private readonly _surfaceCache = new Map<string, CachedChunkSurface>();
    private readonly _focusOverlayGroup = new Group();
    private readonly _focusOverlayEntries: FocusOverlayEntry[] = [];
    private _visibleChunkSnapshots: FieldSurfaceChunkSnapshot[] = [];
    private _poolKey = "";
    private _focusOverlayKey = "";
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

    getVisibleChunkSnapshots() {
        return this._visibleChunkSnapshots.slice();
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
        this._applyFocusStyles({
            ...config,
            show_surface_layers: true,
            render_chunk_resolution: 2,
            render_chunk_window: 1,
            render_chunk_padding: 0,
            surface_wireframe: false,
            surface_opacity: 1,
        });
        this._updateFocusOverlays(config);
    }

    updateFromWorld(config: FieldSurfaceLayerConfig) {
        this.visible = config.show_surface_layers;
        if (!config.show_surface_layers) return false;

        const visibleChunks = this._getVisibleChunks(config);
        const poolKey = [
            Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1).toFixed(6),
            Math.max(2, Math.floor(Number(config.render_chunk_resolution) || 2)),
            Math.max(1, Math.floor(Number(config.render_chunk_window) || 1)),
            config.surface_wireframe ? 1 : 0,
            Math.max(1, Math.floor(Number(config.surface_layer_count) || 1)),
            Math.max(0.001, Number(config.field_extent) || 0.001).toFixed(6),
            Math.max(0.01, Number(config.surface_opacity) || 0.01).toFixed(6),
            visibleChunks.length,
        ].join("|");

        if (poolKey !== this._poolKey) {
            this._rebuildChunkPool(visibleChunks.length, config);
            this._poolKey = poolKey;
        }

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
        this._visibleChunkSnapshots = [];
        this._poolKey = "";
        this._focusOverlayKey = "";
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

        return Array.from(this.worldField.activeChunks.values())
            .filter((chunk) => {
                return (
                    Math.abs(chunk.chunkX - this._renderCenterChunkX) <= meshRadius &&
                    Math.abs(chunk.chunkZ - this._renderCenterChunkZ) <= meshRadius
                );
            })
            .sort((a, b) => {
                const dz = a.chunkZ - b.chunkZ;
                if (dz !== 0) return dz;
                return a.chunkX - b.chunkX;
            });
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
            slot.layers.forEach((layer) => {
                layer.mesh.geometry?.dispose();
                layer.material.dispose();
            });
        }
        this._visibleChunkSnapshots = [];
    }

    private _clearFocusOverlays() {
        while (this._focusOverlayEntries.length) {
            const entry = this._focusOverlayEntries.pop();
            if (!entry) continue;
            this._focusOverlayGroup.remove(entry.mesh);
            entry.mesh.geometry?.dispose();
            entry.material.dispose();
        }
        this._focusOverlayKey = "";
    }

    private _rebuildChunkPool(slotCount: number, config: FieldSurfaceLayerConfig) {
        this._clearChunkSlots();
        this.visible = config.show_surface_layers;

        for (let slotIndex = 0; slotIndex < slotCount; slotIndex++) {
            const slotGroup = new Group();
            slotGroup.name = `FieldSurfaceChunkSlot_${slotIndex}`;
            slotGroup.visible = false;
            const layers = this._createLayerEntries(config);
            layers.forEach((layer) => {
                slotGroup.add(layer.mesh);
            });
            this._chunkSlots.push({
                group: slotGroup,
                layers,
                assigned_chunk_key: null,
                assigned_surface_key: null,
            });
            this.add(slotGroup);
        }
    }

    private _createLayerEntries(config: FieldSurfaceLayerConfig) {
        const layers: LayerMeshEntry[] = [];
        const layerCount = Math.max(1, Math.floor(config.surface_layer_count));
        const extent = Math.max(0.001, Number(config.field_extent) || 0.001);
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const surfaceResolution = Math.max(2, Math.floor(Number(config.render_chunk_resolution) || 2));

        for (let layerIndex = 0; layerIndex < layerCount; layerIndex++) {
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
                depthTest: false,
                side: DoubleSide,
                wireframe: config.surface_wireframe,
            });
            const mesh = new Mesh(geometry, material);
            mesh.position.set(0, 0, 0);
            mesh.renderOrder = 200 + layerIndex;
            layers.push({
                mesh,
                material,
                layer_index: layerIndex,
                layer_offset: layerOffset,
                base_color: layerColor.clone(),
                base_opacity: this._getLayerOpacity(layerOffset, extent, config.surface_opacity),
                base_positions: new Float32Array((geometry.getAttribute("position") as BufferAttribute).array as Float32Array),
            });
        }

        return layers;
    }

    private _assignChunksToSlots(chunks: WorldFieldChunk[]) {
        this._chunkSlots.forEach((slot, slotIndex) => {
            const chunk = chunks[slotIndex] ?? null;
            slot.assigned_chunk_key = chunk?.key ?? null;
            slot.group.visible = chunk != null;
            if (!chunk) {
                slot.assigned_surface_key = null;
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
        const visibleSnapshots: FieldSurfaceChunkSnapshot[] = [];

        this._chunkSlots.forEach((slot) => {
            if (!slot.group.visible || !slot.assigned_chunk_key) return;
            const chunk = this.worldField.activeChunks.get(slot.assigned_chunk_key) ?? null;
            if (!chunk) {
                slot.group.visible = false;
                return;
            }
            const cached = this._getCachedChunkSurface(chunk, config.render_chunk_resolution, slot.layers[0]?.base_positions ?? null);
            visibleSnapshots.push({
                ...cached.snapshot,
                layer_offsets: layerOffsets.slice(),
            });
            if (slot.assigned_surface_key === cached.cache_key) return;
            this._updateChunkSlotGeometry(slot, cached.snapshot);
            slot.assigned_surface_key = cached.cache_key;
        });

        this._visibleChunkSnapshots = visibleSnapshots;
        this._applyFocusStyles(config);
    }

    private _updateChunkSlotGeometry(slot: ChunkSlotEntry, snapshot: Omit<FieldSurfaceChunkSnapshot, "layer_offsets">) {
        slot.layers.forEach((entry) => {
            const geometry = entry.mesh.geometry as CustomPlaneGeometry;
            const positionAttr = geometry.getAttribute("position") as BufferAttribute;
            const positions = positionAttr.array as Float32Array;

            for (let i = 0; i < positions.length; i += 3) {
                const vertexIndex = i / 3;
                positions[i] = snapshot.base_positions[i];
                positions[i + 1] = snapshot.heights[vertexIndex] + entry.layer_offset;
                positions[i + 2] = snapshot.base_positions[i + 2];
            }

            positionAttr.needsUpdate = true;
            geometry.computeVertexNormals();
        });
    }

    private _getCachedChunkSurface(
        chunk: WorldFieldChunk,
        renderChunkResolution: number,
        basePositions: Float32Array | null,
    ) {
        const resolution = Math.max(2, Math.floor(Number(renderChunkResolution) || 2));
        const vertexCount = Math.max(0, Math.floor((basePositions?.length ?? 0) / 3));
        const cacheKey = `${chunk.key}|${chunk.revision}|${resolution}|${vertexCount}`;
        const cached = this._surfaceCache.get(cacheKey);
        if (cached) return cached;

        const safeBasePositions = basePositions ?? new Float32Array(0);
        const heights = new Float32Array(vertexCount);
        const normals = new Float32Array(vertexCount * 3);

        for (let i = 0; i < safeBasePositions.length; i += 3) {
            const vertexIndex = i / 3;
            const localX = safeBasePositions[i];
            const localZ = safeBasePositions[i + 2];
            const fieldX = chunk.centerX + localX;
            const fieldZ = chunk.centerZ + localZ;
            const sampledNormal = this.worldField.sampleNormalField(fieldX, fieldZ, chunk.px);
            heights[vertexIndex] = this.worldField.sampleHeightField(fieldX, fieldZ);
            normals[i] = sampledNormal.x;
            normals[i + 1] = sampledNormal.y;
            normals[i + 2] = sampledNormal.z;
        }

        const next: CachedChunkSurface = {
            cache_key: cacheKey,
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
                normals,
            },
        };
        this._surfaceCache.set(cacheKey, next);
        return next;
    }

    private _pruneSurfaceCache(renderChunkResolution: number) {
        const resolution = Math.max(2, Math.floor(Number(renderChunkResolution) || 2));
        const activeKeys = new Set<string>();
        this.worldField.activeChunks.forEach((chunk) => {
            activeKeys.add(`${chunk.key}|${chunk.revision}|${resolution}`);
        });

        this._surfaceCache.forEach((_, cacheKey) => {
            const trimmed = cacheKey.split("|").slice(0, 3).join("|");
            if (!activeKeys.has(trimmed)) {
                this._surfaceCache.delete(cacheKey);
            }
        });
    }

    private _getLayerOffsets(layerCount: number, extent: number) {
        return createFieldLayerOffsets(layerCount, extent);
    }

    private _getLayerOffset(layerIndex: number, layerCount: number, extent: number) {
        return computeFieldLayerOffset(layerIndex, layerCount, extent);
    }

    private _getLayerColor(offset: number, extent: number) {
        const normalized = Math.max(-1, Math.min(1, offset / Math.max(0.0001, extent)));
        if (normalized > 0) {
            return _centerColor.clone().lerp(_upColor, normalized);
        }
        return _centerColor.clone().lerp(_downColor, Math.abs(normalized));
    }

    private _getLayerOpacity(offset: number, extent: number, baseOpacity: number) {
        const normalized = Math.max(0, 1 - Math.abs(offset) / Math.max(0.0001, extent));
        const visibility = 0.35 + normalized * 0.65;
        return Math.max(0.08, visibility * Math.max(0.01, baseOpacity));
    }

    private _applyFocusStyles(config: FieldSurfaceLayerConfig) {
        const focusEnabled = config.focus_enable;
        const focusDim = Math.max(0.05, Math.min(1, Number(config.focus_dim) || 0.2));
        const focusLayers = new Set<number>([config.focus_layer_a, config.focus_layer_b]);

        this._chunkSlots.forEach((slot) => {
            slot.layers.forEach((entry) => {
                let emphasis = 1;

                if (focusEnabled) {
                    if (config.focus_layer) {
                        const layerDist = Array.from(focusLayers.values()).reduce((best, layerIndex) => {
                            return Math.min(best, Math.abs(entry.layer_index - layerIndex));
                        }, Number.POSITIVE_INFINITY);
                        emphasis = layerDist <= 0
                            ? 1
                            : Math.max(focusDim, 1 - layerDist * 0.28);
                    } else {
                        emphasis = focusDim;
                    }
                }

                entry.material.opacity = Math.max(0.02, entry.base_opacity * emphasis);
                entry.material.color.copy(entry.base_color).multiplyScalar(Math.max(0.65, 0.92 + emphasis * 0.16));
            });
        });
    }

    private _updateFocusOverlays(config: Pick<
        FieldSurfaceLayerConfig,
        "focus_enable" | "focus_layer" | "focus_dim" | "focus_surface_opacity" | "focus_surface_radius" | "focus_sector_size" | "focus_sector_x" | "focus_sector_z" | "focus_sector_min_x" | "focus_sector_min_z" | "focus_layer_a" | "focus_layer_b" | "focus_sector_resolution" | "field_extent" | "surface_layer_count" | "focus_sector_history"
    >) {
        if (
            !config.focus_enable ||
            !config.focus_layer ||
            this._visibleChunkSnapshots.length <= 0 ||
            config.focus_sector_size <= 0
        ) {
            this._focusOverlayGroup.visible = false;
            this._focusOverlayEntries.forEach((entry) => {
                entry.mesh.visible = false;
            });
            return;
        }

        const safeSectorSize = Math.max(0.0001, Number(config.focus_sector_size) || 0.0001);
        const safeResolution = Math.max(2, Math.floor(Number(config.focus_sector_resolution) || 2));
        const layerOffsets = this._getLayerOffsets(
            Math.max(1, Math.floor(config.surface_layer_count)),
            Math.max(0.001, Number(config.field_extent) || 0.001),
        );
        const focusRadius = Math.max(0, Math.floor(Number(config.focus_surface_radius) || 0));
        const focusDim = Math.max(0.05, Math.min(1, Number(config.focus_dim) || 0.2));
        const sectorSpecsMap = new Map<string, {
            centerX: number;
            centerZ: number;
            strength: number;
            layerOffset: number;
            layerColor: Color;
        }>();
        const addSectorSpec = (sectorX: number, sectorZ: number, layerIndex: number, strength: number) => {
            const centerX = (sectorX + 0.5) * safeSectorSize;
            const centerZ = (sectorZ + 0.5) * safeSectorSize;
            if (!this._isSectorVisible(centerX, centerZ)) return;
            const layerOffset = layerOffsets[layerIndex] ?? 0;
            const key = `${sectorX}|${sectorZ}|${layerIndex}`;
            const prev = sectorSpecsMap.get(key);
            if (prev && prev.strength >= strength) return;
            sectorSpecsMap.set(key, {
                centerX,
                centerZ,
                strength,
                layerOffset,
                layerColor: this._getLayerColor(layerOffset, Math.max(0.001, Number(config.field_extent) || 0.001)),
            });
        };

        const activeLayers = Array.from(new Set([config.focus_layer_a, config.focus_layer_b])).filter((layerIndex) => layerIndex >= 0);
        for (let dz = -focusRadius; dz <= focusRadius; dz++) {
            for (let dx = -focusRadius; dx <= focusRadius; dx++) {
                const ring = Math.max(Math.abs(dx), Math.abs(dz));
                if (ring > focusRadius) continue;
                const strength = focusRadius <= 0
                    ? 1
                    : Math.max(focusDim, 1 - (ring / Math.max(1, focusRadius + 1)));
                activeLayers.forEach((layerIndex) => {
                    addSectorSpec(config.focus_sector_x + dx, config.focus_sector_z + dz, layerIndex, strength);
                });
            }
        }

        (config.focus_sector_history ?? []).forEach((historyEntry) => {
            addSectorSpec(historyEntry.sector_x, historyEntry.sector_z, historyEntry.layer_index, Math.max(focusDim, historyEntry.strength));
        });
        const sectorSpecs = Array.from(sectorSpecsMap.values());

        const overlayKey = [
            safeSectorSize.toFixed(6),
            safeResolution,
            sectorSpecs.map((it) => `${it.centerX.toFixed(3)}:${it.centerZ.toFixed(3)}:${it.layerOffset.toFixed(3)}:${it.strength.toFixed(3)}`).join("|"),
        ].join("|");
        if (overlayKey !== this._focusOverlayKey) {
            this._rebuildFocusOverlayPool(sectorSpecs.length, safeSectorSize, safeResolution);
            this._focusOverlayKey = overlayKey;
        }

        const focusSurfaceOpacity = Math.max(0.02, Math.min(1, Number(config.focus_surface_opacity) || 0.52));
        this._focusOverlayGroup.visible = sectorSpecs.length > 0;
        this._focusOverlayEntries.forEach((entry, index) => {
            const spec = sectorSpecs[index];
            if (!spec) {
                entry.mesh.visible = false;
                return;
            }
            entry.mesh.visible = true;
            entry.mesh.position.set(spec.centerX, 0, spec.centerZ);
            this._updateFocusOverlayGeometry(entry, spec.layerOffset);
            const emphasis = Math.max(focusDim, spec.strength);
            entry.material.opacity = Math.max(0.04, focusSurfaceOpacity * emphasis);
            entry.material.color.copy(spec.layerColor).multiplyScalar(Math.max(0.75, 0.95 + emphasis * 0.18));
        });
    }

    private _rebuildFocusOverlayPool(count: number, sectorSize: number, resolution: number) {
        this._clearFocusOverlays();
        for (let index = 0; index < count; index++) {
            const geometry = new CustomPlaneGeometry({
                chunkSize: sectorSize,
                resolution,
            });
            const material = new MeshBasicMaterial({
                color: _centerColor,
                transparent: true,
                opacity: 0.52,
                depthWrite: false,
                depthTest: false,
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
            });
            this._focusOverlayGroup.add(mesh);
        }
    }

    private _updateFocusOverlayGeometry(entry: FocusOverlayEntry, layerOffset: number) {
        const geometry = entry.mesh.geometry as CustomPlaneGeometry;
        const positionAttr = geometry.getAttribute("position") as BufferAttribute;
        const positions = positionAttr.array as Float32Array;

        for (let i = 0; i < positions.length; i += 3) {
            const localX = entry.base_positions[i];
            const localZ = entry.base_positions[i + 2];
            const fieldX = entry.mesh.position.x + localX;
            const fieldZ = entry.mesh.position.z + localZ;
            positions[i] = localX;
            positions[i + 1] = this.worldField.sampleHeightField(fieldX, fieldZ) + layerOffset;
            positions[i + 2] = localZ;
        }

        positionAttr.needsUpdate = true;
        geometry.computeVertexNormals();
    }

    private _isSectorVisible(centerX: number, centerZ: number) {
        return this._visibleChunkSnapshots.some((snapshot) => {
            const half = snapshot.chunk_size * 0.5;
            return (
                centerX >= snapshot.center_x - half &&
                centerX <= snapshot.center_x + half &&
                centerZ >= snapshot.center_z - half &&
                centerZ <= snapshot.center_z + half
            );
        });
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
