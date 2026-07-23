import type {
    FireflyClusterSample,
    FireflyMeadowBounds,
    FireflyMeadowCellSample,
    FireflyMeadowHabitatSample,
    FireflyMeadowLayoutConfig,
    FireflyMeadowWorldHabitatPort,
} from "./FireflyMeadowTypes";

/** Верхняя граница одного синхронного authored-обхода. */
export const FIREFLY_MEADOW_LAYOUT_HARD_BUDGET = 8192 as const;
export const FIREFLY_MEADOW_MAX_CLUSTER_SLOTS = 32 as const;

type ResolvedFireflyMeadowLayoutConfig = {
    seed: number;
    noiseScaleCells: number;
    coverage: number;
    softness: number;
    clustersPerCell: number;
    clusterInset: number;
    clusterHeightMinCells: number;
    clusterHeightMaxCells: number;
};

type MutableCellRange = {
    firstCellX: number;
    lastCellX: number;
    firstCellZ: number;
    lastCellZ: number;
    columns: number;
    rows: number;
};

export type FireflyMeadowCellVisitor = (
    sample: Readonly<FireflyMeadowCellSample>,
) => boolean;

export type FireflyClusterVisitor = (
    sample: Readonly<FireflyClusterSample>,
) => boolean;

const clamp = (value: number, min: number, max: number) => (
    Math.max(min, Math.min(max, value))
);

const clamp01 = (value: number) => clamp(value, 0, 1);

const finiteOr = (value: number, fallback: number) => (
    Number.isFinite(Number(value)) ? Number(value) : fallback
);

const normalizedBudget = (value: number) => {
    const finite = Math.floor(Number(value));
    return Number.isFinite(finite)
        ? clamp(finite, 0, FIREFLY_MEADOW_LAYOUT_HARD_BUDGET)
        : 0;
};

const smoothstep = (edge0: number, edge1: number, value: number) => {
    const width = edge1 - edge0;
    if (width <= 0.000001) return value >= edge1 ? 1 : 0;
    const t = clamp01((value - edge0) / width);
    return t * t * (3 - 2 * t);
};

const mixHash = (hash: number, value: number) => {
    let mixed = Math.imul(hash ^ (value | 0), 0x45d9f3b);
    mixed = Math.imul(mixed ^ (mixed >>> 16), 0x27d4eb2d);
    return (mixed ^ (mixed >>> 15)) >>> 0;
};

const hash01 = (
    cellX: number,
    cellZ: number,
    seed: number,
    salt: number,
) => {
    let hash = mixHash(0x6a09e667, seed);
    hash = mixHash(hash, cellX);
    hash = mixHash(hash, cellZ);
    hash = mixHash(hash, salt);
    return (hash + 0.5) / 4294967296;
};

const valueNoise = (x: number, z: number, seed: number, salt: number) => {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const tx = x - x0;
    const tz = z - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const a = hash01(x0, z0, seed, salt);
    const b = hash01(x0 + 1, z0, seed, salt);
    const c = hash01(x0, z0 + 1, seed, salt);
    const d = hash01(x0 + 1, z0 + 1, seed, salt);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sz;
};

const authoredMeadowNoise = (
    cellX: number,
    cellZ: number,
    config: Readonly<ResolvedFireflyMeadowLayoutConfig>,
) => {
    const x = (cellX + 0.5) / config.noiseScaleCells;
    const z = (cellZ + 0.5) / config.noiseScaleCells;
    let amplitude = 1;
    let frequency = 1;
    let sum = 0;
    let weight = 0;
    for (let octave = 0; octave < 3; octave++) {
        sum += valueNoise(x * frequency, z * frequency, config.seed, octave * 1013)
            * amplitude;
        weight += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    const raw = weight > 0 ? sum / weight : 0;
    const threshold = 1 - config.coverage;
    return smoothstep(
        threshold - config.softness,
        threshold + config.softness,
        raw,
    );
};

const stableCellId = (cellX: number, cellZ: number) => (
    `fireflies.meadows.cell:${cellX}:${cellZ}`
);

const stableClusterId = (cellX: number, cellZ: number, clusterSlot: number) => (
    `fireflies.meadows.cluster:${cellX}:${cellZ}:${clusterSlot}`
);

/**
 * Детерминированный authored-каталог surface cells и логических кластеров.
 * Класс не имеет update loop и не знает о Camera, Hero, residency или времени.
 */
export class FireflyMeadowLayout {
    private readonly _resolvedConfig: ResolvedFireflyMeadowLayoutConfig = {
        seed: 0,
        noiseScaleCells: 8,
        coverage: 0.5,
        softness: 0.1,
        clustersPerCell: 4,
        clusterInset: 0.16,
        clusterHeightMinCells: 0.04,
        clusterHeightMaxCells: 0.18,
    };
    private readonly _range: MutableCellRange = {
        firstCellX: 0,
        lastCellX: -1,
        firstCellZ: 0,
        lastCellZ: -1,
        columns: 0,
        rows: 0,
    };
    private readonly _habitatSample: FireflyMeadowHabitatSample = {
        habitat: 0,
        surfaceY: 0,
    };
    private readonly _cellSample: FireflyMeadowCellSample = {
        id: "",
        cellX: 0,
        cellZ: 0,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        meadowNoise: 0,
        habitat: 0,
        density: 0,
    };
    private readonly _clusterSample: FireflyClusterSample = {
        id: "",
        cellX: 0,
        cellZ: 0,
        clusterSlot: 0,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        density: 0,
    };

    constructor(
        private readonly _getConfig: () => Readonly<FireflyMeadowLayoutConfig>,
        readonly worldHabitat: FireflyMeadowWorldHabitatPort,
    ) {}

    getAuthoredRevision() {
        const config = this._resolveConfig();
        return [
            "firefly-meadow-layout-v1",
            config.seed,
            config.noiseScaleCells,
            config.coverage,
            config.softness,
            config.clustersPerCell,
            config.clusterInset,
            config.clusterHeightMinCells,
            config.clusterHeightMaxCells,
            this.worldHabitat.authoredRevision,
            this.worldHabitat.originX,
            this.worldHabitat.originY,
            this.worldHabitat.originZ,
        ].join("|");
    }

    sampleMeadowCell(
        cellX: number,
        cellZ: number,
        baseCellSize: number,
        target: FireflyMeadowCellSample,
    ) {
        const config = this._resolveConfig();
        return this._sampleMeadowCellResolved(cellX, cellZ, baseCellSize, config, target);
    }

    sampleCluster(
        cellX: number,
        cellZ: number,
        clusterSlot: number,
        baseCellSize: number,
        target: FireflyClusterSample,
    ) {
        const config = this._resolveConfig();
        if (!this._sampleMeadowCellResolved(
            cellX,
            cellZ,
            baseCellSize,
            config,
            this._cellSample,
        )) return false;
        return this._writeClusterResolved(
            this._cellSample,
            clusterSlot,
            baseCellSize,
            config,
            target,
        );
    }

    /** Возвращает число emitted cells; sampling также жёстко ограничен budget. */
    forEachMeadowCell(
        bounds: Readonly<FireflyMeadowBounds>,
        baseCellSize: number,
        budget: number,
        visitor: FireflyMeadowCellVisitor,
    ) {
        const limit = normalizedBudget(budget);
        const config = this._resolveConfig();
        const range = this._resolveCellRange(bounds, baseCellSize);
        if (limit <= 0 || !range) return 0;

        const stride = this._resolveStride(range, limit);
        let sampled = 0;
        let emitted = 0;
        for (let cellZ = range.firstCellZ; cellZ <= range.lastCellZ; cellZ += stride) {
            for (let cellX = range.firstCellX; cellX <= range.lastCellX; cellX += stride) {
                if (sampled >= limit) return emitted;
                sampled++;
                if (!this._sampleMeadowCellResolved(
                    cellX,
                    cellZ,
                    baseCellSize,
                    config,
                    this._cellSample,
                )) continue;
                if (this._cellSample.density <= 0.000001) continue;
                emitted++;
                if (!visitor(this._cellSample)) return emitted;
            }
        }
        return emitted;
    }

    /**
     * Перечисляет логические cluster slots. Budget ограничивает число проверенных
     * slots, поэтому даже полностью пустой habitat не превращается в полный scan.
     */
    forEachCluster(
        bounds: Readonly<FireflyMeadowBounds>,
        baseCellSize: number,
        budget: number,
        visitor: FireflyClusterVisitor,
    ) {
        const limit = normalizedBudget(budget);
        const config = this._resolveConfig();
        const range = this._resolveCellRange(bounds, baseCellSize);
        if (limit <= 0 || config.clustersPerCell <= 0 || !range) return 0;

        const targetCells = Math.max(1, Math.ceil(limit / config.clustersPerCell));
        const stride = this._resolveStride(range, targetCells);
        let candidates = 0;
        let emitted = 0;
        for (let cellZ = range.firstCellZ; cellZ <= range.lastCellZ; cellZ += stride) {
            for (let cellX = range.firstCellX; cellX <= range.lastCellX; cellX += stride) {
                if (candidates >= limit) return emitted;
                if (!this._sampleMeadowCellResolved(
                    cellX,
                    cellZ,
                    baseCellSize,
                    config,
                    this._cellSample,
                )) {
                    candidates += Math.min(config.clustersPerCell, limit - candidates);
                    continue;
                }
                for (let clusterSlot = 0;
                    clusterSlot < config.clustersPerCell && candidates < limit;
                    clusterSlot++) {
                    candidates++;
                    if (!this._writeClusterResolved(
                        this._cellSample,
                        clusterSlot,
                        baseCellSize,
                        config,
                        this._clusterSample,
                    )) continue;
                    emitted++;
                    if (!visitor(this._clusterSample)) return emitted;
                }
            }
        }
        return emitted;
    }

    private _resolveConfig() {
        const source = this._getConfig();
        const target = this._resolvedConfig;
        target.seed = finiteOr(source.seed, 0) | 0;
        target.noiseScaleCells = Math.max(0.0001, Math.abs(finiteOr(
            source.noiseScaleCells,
            8,
        )));
        target.coverage = clamp01(finiteOr(source.coverage, 0.5));
        target.softness = clamp(finiteOr(source.softness, 0.1), 0, 1);
        target.clustersPerCell = clamp(
            Math.floor(finiteOr(source.clustersPerCell, 4)),
            0,
            FIREFLY_MEADOW_MAX_CLUSTER_SLOTS,
        );
        target.clusterInset = clamp(finiteOr(source.clusterInset, 0.16), 0, 0.49);
        const heightA = finiteOr(source.clusterHeightMinCells, 0.04);
        const heightB = finiteOr(source.clusterHeightMaxCells, 0.18);
        target.clusterHeightMinCells = Math.min(heightA, heightB);
        target.clusterHeightMaxCells = Math.max(heightA, heightB);
        return target;
    }

    private _sampleMeadowCellResolved(
        cellX: number,
        cellZ: number,
        baseCellSize: number,
        config: Readonly<ResolvedFireflyMeadowLayoutConfig>,
        target: FireflyMeadowCellSample,
    ) {
        if (!this.worldHabitat.available
            || !Number.isFinite(cellX)
            || !Number.isFinite(cellZ)
            || Math.floor(cellX) !== cellX
            || Math.floor(cellZ) !== cellZ
            || !Number.isFinite(baseCellSize)
            || baseCellSize <= 0
            || !this._hasFiniteOrigin()) return false;

        const centerX = this.worldHabitat.originX + (cellX + 0.5) * baseCellSize;
        const centerZ = this.worldHabitat.originZ + (cellZ + 0.5) * baseCellSize;
        const habitatTarget = this._habitatSample;
        habitatTarget.habitat = 0;
        habitatTarget.surfaceY = this.worldHabitat.originY;
        if (!this.worldHabitat.sampleAuthoredHabitat(
            cellX,
            cellZ,
            centerX,
            centerZ,
            habitatTarget,
        ) || !Number.isFinite(habitatTarget.habitat)
            || !Number.isFinite(habitatTarget.surfaceY)) return false;

        const meadowNoise = authoredMeadowNoise(cellX, cellZ, config);
        const habitat = clamp01(habitatTarget.habitat);
        target.id = stableCellId(cellX, cellZ);
        target.cellX = cellX;
        target.cellZ = cellZ;
        target.centerX = centerX;
        target.centerY = habitatTarget.surfaceY;
        target.centerZ = centerZ;
        target.meadowNoise = meadowNoise;
        target.habitat = habitat;
        // Это центральная формула F0A: authored meadow signal × neutral habitat.
        target.density = clamp01(meadowNoise * habitat);
        return true;
    }

    private _writeClusterResolved(
        cell: Readonly<FireflyMeadowCellSample>,
        clusterSlot: number,
        baseCellSize: number,
        config: Readonly<ResolvedFireflyMeadowLayoutConfig>,
        target: FireflyClusterSample,
    ) {
        if (!Number.isFinite(clusterSlot)
            || Math.floor(clusterSlot) !== clusterSlot
            || clusterSlot < 0
            || clusterSlot >= config.clustersPerCell
            || cell.density <= 0) return false;

        const rank = hash01(
            cell.cellX,
            cell.cellZ,
            config.seed,
            2001 + clusterSlot * 17,
        );
        if (rank >= cell.density) return false;

        const width = 1 - config.clusterInset * 2;
        const localX = config.clusterInset + width * hash01(
            cell.cellX,
            cell.cellZ,
            config.seed,
            3001 + clusterSlot * 31,
        );
        const localZ = config.clusterInset + width * hash01(
            cell.cellX,
            cell.cellZ,
            config.seed,
            4001 + clusterSlot * 43,
        );
        const height01 = hash01(
            cell.cellX,
            cell.cellZ,
            config.seed,
            5001 + clusterSlot * 59,
        );
        const heightCells = config.clusterHeightMinCells
            + (config.clusterHeightMaxCells - config.clusterHeightMinCells) * height01;

        target.id = stableClusterId(cell.cellX, cell.cellZ, clusterSlot);
        target.cellX = cell.cellX;
        target.cellZ = cell.cellZ;
        target.clusterSlot = clusterSlot;
        target.centerX = this.worldHabitat.originX + (cell.cellX + localX) * baseCellSize;
        target.centerY = cell.centerY + heightCells * baseCellSize;
        target.centerZ = this.worldHabitat.originZ + (cell.cellZ + localZ) * baseCellSize;
        target.density = cell.density;
        return true;
    }

    private _resolveCellRange(
        bounds: Readonly<FireflyMeadowBounds>,
        baseCellSize: number,
    ) {
        if (!this.worldHabitat.available
            || !this._hasFiniteOrigin()
            || !Number.isFinite(baseCellSize)
            || baseCellSize <= 0
            || !Number.isFinite(bounds.minX)
            || !Number.isFinite(bounds.minZ)
            || !Number.isFinite(bounds.maxX)
            || !Number.isFinite(bounds.maxZ)
            || bounds.maxX < bounds.minX
            || bounds.maxZ < bounds.minZ) return null;

        const target = this._range;
        target.firstCellX = Math.ceil(
            (bounds.minX - this.worldHabitat.originX) / baseCellSize - 0.5,
        );
        target.lastCellX = Math.floor(
            (bounds.maxX - this.worldHabitat.originX) / baseCellSize - 0.5,
        );
        target.firstCellZ = Math.ceil(
            (bounds.minZ - this.worldHabitat.originZ) / baseCellSize - 0.5,
        );
        target.lastCellZ = Math.floor(
            (bounds.maxZ - this.worldHabitat.originZ) / baseCellSize - 0.5,
        );
        if (target.lastCellX < target.firstCellX || target.lastCellZ < target.firstCellZ) {
            return null;
        }
        target.columns = target.lastCellX - target.firstCellX + 1;
        target.rows = target.lastCellZ - target.firstCellZ + 1;
        return target;
    }

    private _resolveStride(range: Readonly<MutableCellRange>, targetCount: number) {
        const safeTarget = Math.max(1, normalizedBudget(targetCount));
        const cellCount = Math.min(
            Number.MAX_SAFE_INTEGER,
            range.columns * range.rows,
        );
        return Math.max(1, Math.ceil(Math.sqrt(cellCount / safeTarget)));
    }

    private _hasFiniteOrigin() {
        return Number.isFinite(this.worldHabitat.originX)
            && Number.isFinite(this.worldHabitat.originY)
            && Number.isFinite(this.worldHabitat.originZ);
    }
}
