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

export type FieldSurfaceLayerConfig = {
    show_surface_layers: boolean;
    render_chunk_resolution: number;
    render_chunk_window: number;
    render_chunk_padding: number;
    surface_wireframe: boolean;
    surface_layer_count: number;
    field_extent: number;
    surface_opacity: number;
};

type LayerMeshEntry = {
    mesh: Mesh;
    material: MeshBasicMaterial;
    layer_offset: number;
    base_positions: Float32Array;
};

type ChunkSlotEntry = {
    group: Group;
    layers: LayerMeshEntry[];
    assigned_chunk_key: string | null;
};

const _upColor = new Color("#5be7ff");
const _centerColor = new Color("#fff3b0");
const _downColor = new Color("#ff9f6e");
export class FieldSurfaceLayerRenderer extends Group {
    readonly worldField: WorldField;

    private readonly _chunkSlots: ChunkSlotEntry[] = [];
    private _poolKey = "";
    private _renderCenterChunkX = 0;
    private _renderCenterChunkZ = 0;
    private _hasRenderCenter = false;

    constructor(worldField: WorldField) {
        super();
        this.name = "FieldSurfaceLayerRenderer";
        this.worldField = worldField;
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

        this._assignChunksToSlots(visibleChunks);
        this._updateVisibleChunkGeometry();
        return true;
    }

    dispose() {
        this._clearChunkSlots();
        this.removeFromParent();
        this._poolKey = "";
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
                layer_offset: layerOffset,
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
            if (!chunk) return;
            slot.group.position.set(chunk.centerX, 0, chunk.centerZ);
        });
    }

    private _updateVisibleChunkGeometry() {
        this._chunkSlots.forEach((slot) => {
            if (!slot.group.visible || !slot.assigned_chunk_key) return;
            const chunk = this.worldField.activeChunks.get(slot.assigned_chunk_key) ?? null;
            if (!chunk) {
                slot.group.visible = false;
                return;
            }
            this._updateChunkSlotGeometry(slot, chunk);
        });
    }

    private _updateChunkSlotGeometry(slot: ChunkSlotEntry, chunk: WorldFieldChunk) {
        slot.layers.forEach((entry) => {
            const geometry = entry.mesh.geometry as CustomPlaneGeometry;
            const positionAttr = geometry.getAttribute("position") as BufferAttribute;
            const positions = positionAttr.array as Float32Array;
            const basePositions = entry.base_positions;

            for (let i = 0; i < positions.length; i += 3) {
                const baseLocalX = basePositions[i];
                const baseLocalZ = basePositions[i + 2];
                const fieldX = chunk.centerX + baseLocalX;
                const fieldZ = chunk.centerZ + baseLocalZ;
                const localHeight = chunk.sampleHeightWorld(fieldX, fieldZ);
                positions[i] = baseLocalX;
                positions[i + 1] = localHeight + entry.layer_offset;
                positions[i + 2] = baseLocalZ;
            }

            positionAttr.needsUpdate = true;
            geometry.computeVertexNormals();
        });
    }

    private _getLayerOffset(layerIndex: number, layerCount: number, extent: number) {
        if (layerCount <= 1) return 0;
        const t = layerIndex / Math.max(1, layerCount - 1);
        const signed = -1 + t * 2;
        const clustered = Math.sign(signed) * Math.pow(Math.abs(signed), 1.8);
        const offset = clustered * extent;
        return Math.abs(offset) < 0.0001 ? 0 : offset;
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
        return Math.max(0.05, normalized * Math.max(0.01, baseOpacity));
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
