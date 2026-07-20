import type { Vector3 } from "three";

import { getChunkWindowWidth } from "../ChunkHelper";
import {
    normalizeWorldDataWindowSize,
    WORLD_DATA_WINDOW_LIMITS,
} from "../../config";
import {
    TREES_STATIC_WORLD_CONTEXT,
    type TreesChunkWindowState,
    type TreesWorldChunkView,
    type TreesWorldContext,
} from "../WorldVisualLab/TreesWorldContext";
import type { MorphMesh } from "./MorphMesh";

/** Production-мост MorphMesh/WorldField к узкому world-port деревьев. */
export class MorphMeshTreesWorldAdapter implements TreesWorldContext {
    readonly kind = "trees_world_context" as const;

    constructor(private readonly _source: MorphMesh) {}

    get available() {
        return this._source.worldField != null;
    }

    get unavailableReason() {
        return this._source.worldField ? null : "WorldField недоступен";
    }

    getWindowWidth(chSize: number) {
        const worldField = this._source.worldField;
        return worldField
            ? getChunkWindowWidth(worldField, chSize, 1)
            : TREES_STATIC_WORLD_CONTEXT.getWindowWidth(chSize);
    }

    getChunkWindowState(out: TreesChunkWindowState) {
        const worldField = this._source.worldField;
        if (!worldField) return TREES_STATIC_WORLD_CONTEXT.getChunkWindowState(out);
        out.chunkSize = Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1);
        out.windowSize = Math.max(1, Math.floor(Number(worldField.chunkDebug.windowSize) || 1));
        out.centerChunkX = Number(worldField.chunkDebug.centerChunkX) || 0;
        out.centerChunkZ = Number(worldField.chunkDebug.centerChunkZ) || 0;
        out.centerFieldX = Number(worldField.chunkDebug.centerFieldX) || 0;
        out.centerFieldZ = Number(worldField.chunkDebug.centerFieldZ) || 0;
        return out;
    }

    forEachChunk(visitor: (chunk: TreesWorldChunkView) => void) {
        const worldField = this._source.worldField;
        if (!worldField) {
            TREES_STATIC_WORLD_CONTEXT.forEachChunk(visitor);
            return;
        }
        worldField.activeChunks.forEach(visitor);
    }

    ensureMinimumChunkRadius(radius: number) {
        const worldField = this._source.worldField;
        const parsedRadius = Number(radius);
        if (!worldField || !Number.isFinite(parsedRadius)) return false;
        const safeRadius = Math.max(0, Math.floor(parsedRadius));
        const requestedWindow = Math.min(
            WORLD_DATA_WINDOW_LIMITS.max,
            safeRadius * 2 + 1,
        );
        const currentWindow = normalizeWorldDataWindowSize(worldField.chunkConfig.ch_size);
        const requiredWindow = normalizeWorldDataWindowSize(requestedWindow, currentWindow);
        if (currentWindow >= requiredWindow) return false;
        worldField.chunkConfig.ch_size = requiredWindow;
        worldField.saveWorldChunkConfig();
        worldField.rebuildChunkWindow();
        return true;
    }

    getOriginPosition(out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? out.copy(worldField.origin)
            : TREES_STATIC_WORLD_CONTEXT.getOriginPosition(out);
    }

    getAnchorPosition(out: Vector3) {
        return out.copy(this._source.position);
    }

    getFlowOffset(out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.getFieldShiftWorld(1, out)
            : TREES_STATIC_WORLD_CONTEXT.getFlowOffset(out);
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.fieldToWorldPosition(fieldX, fieldZ, y, out)
            : TREES_STATIC_WORLD_CONTEXT.fieldToWorldPosition(fieldX, fieldZ, y, out);
    }

    sampleHeightWorld(position: Vector3) {
        return this._source.worldField?.sampleHeightWorld(position) ?? 0;
    }

    sampleHeightField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleHeightField(fieldX, fieldZ) ?? 0;
    }

    sampleNormalField(
        fieldX: number,
        fieldZ: number,
        eps: number,
        out: Vector3,
    ) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.sampleNormalField(fieldX, fieldZ, eps, out)
            : TREES_STATIC_WORLD_CONTEXT.sampleNormalField(fieldX, fieldZ, eps, out);
    }

    isGroundHeightMaskAvailable() {
        return this._source.worldField?.isGroundHeightMaskEnabled() === true;
    }

    getGroundHeightMaskRevision() {
        return this._source.worldField?.getGroundHeightMaskKey() ?? "off";
    }

    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleGroundHeightMaskAtField(fieldX, fieldZ) ?? 1;
    }

    getBiome() {
        return this._source.config.environment.biome === "desert"
            ? "desert" as const
            : "temperate" as const;
    }

    getMetersPerWorldUnit() {
        return Math.max(
            0.001,
            Number(this._source.config.environment.scale.meters_per_unit) || 1,
        );
    }
}

export function createMorphMeshTreesWorldContext(source: MorphMesh) {
    return new MorphMeshTreesWorldAdapter(source);
}
