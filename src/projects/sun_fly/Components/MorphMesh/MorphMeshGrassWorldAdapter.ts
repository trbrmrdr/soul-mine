import { Vector2, Vector3 } from "three";

import { normalizeChSize } from "../../config";
import { getChunkWindowWidth, getEffectiveWindowChSize } from "../ChunkHelper";
import {
    GRASS_STATIC_WORLD_CELL_SIZE,
    getStaticGrassWindowWidth,
    type GrassWorldContext,
} from "../Grass/GrassWorldContext";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";
import type { MorphMesh } from "./MorphMesh";
import { resolveMorphSurfaceAnchor } from "./MorphMeshSurfaceAnchor";

/**
 * Production-мост MorphMesh/WorldField → Grass по образцу
 * MorphMeshParticleWorldAdapter: Grass получает только узкий port, адаптер не
 * владеет lifecycle и не создаёт второй мир.
 */
export class MorphMeshGrassWorldAdapter implements GrassWorldContext {
    readonly kind = "grass_world_context" as const;

    constructor(private readonly _source: MorphMesh) {}

    get available() {
        return this._source.worldField != null;
    }

    get unavailableReason() {
        return this._source.worldField ? null : "WorldField is unavailable";
    }

    get worldField() {
        return this._source.worldField ?? null;
    }

    getAnchorPosition(out: Vector3) {
        const focus = this._source.worldField?.getProductionFocusLocalRenderPosition(out);
        // Ground Grass follows the production window in XZ only. Hero altitude
        // is not a root transform: blade Y comes from the Morph surface.
        return resolveMorphSurfaceAnchor(out, focus, this._source.position);
    }

    getWindowWidth(chSize: number) {
        const worldField = this._source.worldField;
        if (!worldField) return getStaticGrassWindowWidth(chSize);
        return getChunkWindowWidth(worldField, chSize, 1);
    }

    getWindowChSize(chSize: number, minimum = 1) {
        const worldField = this._source.worldField;
        if (!worldField) return normalizeChSize(chSize, minimum);
        return getEffectiveWindowChSize(worldField, chSize, minimum);
    }

    getChunkWorldSize() {
        const chunkSize = Number(this._source.worldField?.chunkConfig.chunkSize);
        return Number.isFinite(chunkSize) && chunkSize > 0 ? chunkSize : GRASS_STATIC_WORLD_CELL_SIZE;
    }

    bindMaterialUniforms(material: WorldFieldUniformTarget) {
        this._source.worldField?.bindMaterialUniforms(material);
    }

    setSurfaceTextureDemand(consumerId: string, enabled: boolean) {
        this._source.worldField?.setSurfaceTextureDemand(consumerId, enabled);
    }

    getFieldShiftWorld(out: Vector3) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(0, 0, 0);
        return worldField.getDataFieldShiftWorld(1, out);
    }

    worldToFieldPosition(world: Vector3, out: Vector2) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(world.x, world.z);
        return worldField.worldToDataFieldPosition(world, out);
    }

    getWorldPeriod() {
        return this._source.worldField?.getWorldPeriod() ?? 0;
    }

    getAuthoredWorldPeriod() {
        return this._source.worldField?.getAuthoredWorldPeriod() ?? 0;
    }

    getTerrainAmplitude() {
        return this._source.worldField?.getHeightParams().amplitude ?? 0;
    }

    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        if (!worldField) return 1;
        return worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
    }

    sampleAuthoredGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        if (!worldField) return 1;
        return worldField.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ);
    }

    getGroundHeightMaskKey() {
        return this._source.worldField?.getGroundHeightMaskKey() ?? "static";
    }

    getAuthoredGroundHeightMaskKey() {
        return this._source.worldField?.getAuthoredGroundHeightMaskKey() ?? "static";
    }

}

export function createMorphMeshGrassWorldContext(source: MorphMesh) {
    return new MorphMeshGrassWorldAdapter(source);
}
