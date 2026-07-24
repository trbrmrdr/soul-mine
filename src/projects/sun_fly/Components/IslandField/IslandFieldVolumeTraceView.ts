import {
    ChunkVolumeTraceView,
    type ChunkVolumeTraceBand,
} from "../WorldField/ChunkVolumeTraceView";

/** Band окна residency IslandField; форма общего volume trace. */
export type IslandFieldTraceBand = ChunkVolumeTraceBand;

/**
 * Вложенные Near/Mid/Far/Preload XYZ bounds островов — тонкий подкласс общего
 * `ChunkVolumeTraceView`: ровно 12 рёбер на зону одним draw call, без
 * внутренней per-cell паутины. Geometry локальна к якорю (Grid Anchor владельца),
 * rebuild только по state key, движение — transform корня.
 */
export class IslandFieldVolumeTraceView extends ChunkVolumeTraceView {
    constructor() {
        super({ name: "IslandField:XYZTrace", opacity: 0.72, renderOrder: 1000 });
    }
}

export default IslandFieldVolumeTraceView;
