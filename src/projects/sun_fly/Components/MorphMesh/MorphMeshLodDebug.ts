import { Group } from "three";

import { ChunkLayerTraceView } from "../WorldField/ChunkLayerTraceView";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";

export type MorphMeshLodDebugInput = {
    chunkSize: number;
    amplitude: number;
    nearWindow: number;
    midWindow: number;
    farWindow: number;
    heightOffset: number;
};

/** Planned MorphMesh layout. Production visibility/frustum never clips this grid. */
export class MorphMeshLodDebug extends Group {
    private readonly _trace = new ChunkLayerTraceView("MorphMeshLodLayoutTrace");

    constructor() {
        super();
        this.name = "MorphMeshLodDebug";
        this.add(this._trace);
    }

    sync(input: MorphMeshLodDebugInput) {
        this.visible = true;
        this._trace.update(
            true,
            input.chunkSize,
            [
                { id: "near", outerWindow: input.nearWindow, color: CHUNK_TIER_COLORS.near },
                { id: "mid", outerWindow: input.midWindow, color: CHUNK_TIER_COLORS.mid },
                { id: "far", outerWindow: input.farWindow, color: CHUNK_TIER_COLORS.far },
            ],
            Math.abs(Number(input.amplitude) || 0) + 0.12 + input.heightOffset,
        );
    }

    hide() {
        this.visible = false;
        this._trace.hide();
    }

    dispose() {
        this._trace.dispose();
        this.removeFromParent();
    }
}
