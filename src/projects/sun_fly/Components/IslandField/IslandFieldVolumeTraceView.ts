import {
    ChunkVolumeTraceView,
    type ChunkVolumeTraceBand,
} from "../WorldField/ChunkVolumeTraceView";

/** Band окна residency IslandField; форма общего volume trace. */
export type IslandFieldTraceBand = ChunkVolumeTraceBand;

/**
 * Вложенные Near/Mid/Far/Preload XYZ bounds островов — тонкий подкласс общего
 * `ChunkVolumeTraceView`: 12 рёбер на зону одним draw call; opt-in
 * `inner_lattice (off | near | all)` добавляет клеточную разлиновку ГРАНЕЙ
 * выбранных окон (верх/низ XZ-решётки + вертикали боков, без внутренних
 * сечений; общий boxFaceLattice writer с cap делений). Geometry локальна к
 * canonical world/content anchor владельца, rebuild только по state key,
 * движение — transform корня; Hero Probe строит отдельную presentation-only
 * XYZ topology вокруг canonical Hero.
 */
export class IslandFieldVolumeTraceView extends ChunkVolumeTraceView {
    constructor() {
        super({ name: "IslandField:XYZTrace", opacity: 0.72, renderOrder: 1000 });
    }
}

export default IslandFieldVolumeTraceView;
