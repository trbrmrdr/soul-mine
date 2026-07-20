import { Vector2, Vector3 } from "three";

import { normalizeChSize } from "../../config";
import { getChunkWindowWidth, getEffectiveWindowChSize } from "../ChunkHelper";
import {
    GRASS_STATIC_WORLD_CELL_SIZE,
    getStaticGrassWindowWidth,
    type GrassSurfaceWindSyncState,
    type GrassWorldContext,
} from "../Grass/GrassWorldContext";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";
import type { MorphMesh } from "./MorphMesh";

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
        return out.copy(this._source.position);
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

    getFieldShiftWorld(out: Vector3) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(0, 0, 0);
        return worldField.getFieldShiftWorld(1, out);
    }

    worldToFieldPosition(world: Vector3, out: Vector2) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(world.x, world.z);
        return worldField.worldToFieldPosition(world, out);
    }

    getWorldPeriod() {
        return this._source.worldField?.getWorldPeriod() ?? 0;
    }

    getTerrainAmplitude() {
        return this._source.worldField?.amplitude ?? 0;
    }

    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        if (!worldField) return 1;
        return worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
    }

    getGroundHeightMaskKey() {
        return this._source.worldField?.getGroundHeightMaskKey() ?? "static";
    }

    getSurfaceWindSync(out: GrassSurfaceWindSyncState) {
        const environment = this._source.config.environment;
        if (!(environment.enabled && environment.wind.enabled && environment.wind.sync_grass)) {
            return false;
        }
        out.directionDeg = environment.wind.direction;
        out.speed = environment.wind.speed;
        out.bendStrength = environment.wind.strength;
        out.waveScale = environment.wind.wave_scale;
        return true;
    }
}

export function createMorphMeshGrassWorldContext(source: MorphMesh) {
    return new MorphMeshGrassWorldAdapter(source);
}
