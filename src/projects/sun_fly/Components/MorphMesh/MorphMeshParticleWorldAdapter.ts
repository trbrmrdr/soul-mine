import { Vector2, Vector3 } from "three";
import type { ShaderMaterial } from "three";

import { getChunkWindowWidth } from "../ChunkHelper";
import {
    getStaticParticleWindowWidth,
    type ParticleWorldContext,
} from "../ParticleWorldContext";
import type { MorphMesh } from "./MorphMesh";

/**
 * Production-мост MorphMesh/WorldField → Particle по образцу
 * MorphMeshHeroWorldAdapter: Particle получает только узкий port, адаптер не
 * владеет lifecycle и не создаёт второй мир.
 */
export class MorphMeshParticleWorldAdapter implements ParticleWorldContext {
    readonly kind = "particle_world_context" as const;
    private readonly _flowShift = new Vector3();

    constructor(private readonly _source: MorphMesh) {}

    get available() {
        return this._source.worldField != null;
    }

    get unavailableReason() {
        return this._source.worldField ? null : "WorldField is unavailable";
    }

    getWindowWidth(chSize: number) {
        const worldField = this._source.worldField;
        if (!worldField) return getStaticParticleWindowWidth(chSize);
        return getChunkWindowWidth(worldField, chSize, 1);
    }

    bindMaterialUniforms(material: ShaderMaterial) {
        this._source.worldField?.bindMaterialUniforms(material);
    }

    setSurfaceTextureDemand(consumerId: string, enabled: boolean) {
        this._source.worldField?.setSurfaceTextureDemand(consumerId, enabled);
    }

    getFlowOffset(out: Vector2) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(0, 0);
        const shift = worldField.getFieldShiftWorld(1, this._flowShift);
        return out.set(shift.x, shift.z);
    }

    getAnchorPosition(out: Vector3) {
        return out.copy(this._source.position);
    }
}

export function createMorphMeshParticleWorldContext(source: MorphMesh) {
    return new MorphMeshParticleWorldAdapter(source);
}
