import type {
    GrassSurfaceWindSyncSource,
    GrassSurfaceWindSyncState,
} from "../Grass/GrassWindContext";
import type { MorphMesh } from "./MorphMesh";

/** Production-мост legacy Morph Surface Wind к отдельному wind-port Grass. */
export class MorphMeshGrassWindAdapter implements GrassSurfaceWindSyncSource {
    constructor(private readonly _source: MorphMesh) {}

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

export function createMorphMeshGrassSurfaceWindSource(source: MorphMesh) {
    return new MorphMeshGrassWindAdapter(source);
}
