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
    /** Вертикальный LOD: границы тиров в клетках над поверхностью; null — выкл. */
    verticalLod?: {
        nearEndCells: number;
        fitEndCells: number;
        farEndCells: number;
    } | null;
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
        // Объёмная сетка vertical LOD: рамка+перекрестие на каждую границу
        // тира (near/fit/far, высоты в клетках → мир), прозрачность падает
        // с высотой (канон «Единообразие owner-групп»).
        const verticalLevels = input.verticalLod
            ? [
                {
                    id: "near_end",
                    height: input.verticalLod.nearEndCells * input.chunkSize,
                    color: CHUNK_TIER_COLORS.near,
                    alpha: 0.85,
                },
                {
                    id: "fit_end",
                    height: input.verticalLod.fitEndCells * input.chunkSize,
                    color: CHUNK_TIER_COLORS.mid,
                    alpha: 0.6,
                },
                {
                    id: "far_end",
                    height: input.verticalLod.farEndCells * input.chunkSize,
                    color: CHUNK_TIER_COLORS.far,
                    alpha: 0.4,
                },
            ]
            : [];
        this._trace.update(
            true,
            input.chunkSize,
            [
                { id: "near", outerWindow: input.nearWindow, color: CHUNK_TIER_COLORS.near },
                { id: "mid", outerWindow: input.midWindow, color: CHUNK_TIER_COLORS.mid },
                { id: "far", outerWindow: input.farWindow, color: CHUNK_TIER_COLORS.far },
            ],
            Math.abs(Number(input.amplitude) || 0) + 0.12 + input.heightOffset,
            0,
            0,
            verticalLevels,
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
