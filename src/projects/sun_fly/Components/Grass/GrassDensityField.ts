import {
    normalizeGrassDensitySamplesPerChunk,
    sampleGrassDensityMap,
    sampleGrassDensityNoise,
    shapeGrassDensity,
    type GrassDensityMapLike,
} from "./GrassDensityMap";

type GrassDensityChunk = {
    chunkX: number;
    chunkZ: number;
    values: Uint16Array;
};

export type GrassDensityFieldSyncInput = {
    centerChunkX: number;
    centerChunkZ: number;
    windowRadius: number;
    preloadMargin?: number;
    tileSize: number;
    config: GrassDensityMapLike;
    worldPeriod: number;
};

const UINT16_MAX = 65535;
const chunkKey = (chunkX: number, chunkZ: number) => `${chunkX}|${chunkZ}`;

// Low-resolution world-space cache for the expensive procedural noise. Grass
// roots still keep their canonical hash identity; they only replace per-root
// three-octave noise with a bilinear lookup from this field.
export class GrassDensityField {
    private readonly _chunks = new Map<string, GrassDensityChunk>();
    private _signature = "";
    private _windowKey = "";
    private _tileSize = 1;
    private _samplesPerChunk = 4;
    private _worldPeriod = 0;

    syncWindow(input: GrassDensityFieldSyncInput) {
        if (!input.config.enabled) {
            this.clear();
            return;
        }

        const tileSize = Math.max(0.25, Number(input.tileSize) || 0.25);
        const samplesPerChunk = normalizeGrassDensitySamplesPerChunk(input.config.samples_per_chunk);
        const worldPeriod = Math.max(0, Number(input.worldPeriod) || 0);
        // Coverage and softness shape cached raw noise at lookup time, so they
        // can change without regenerating the field samples.
        const signature = [
            tileSize.toFixed(6),
            samplesPerChunk,
            Math.max(0.25, Number(input.config.scale_ch) || 0.25).toFixed(6),
            Math.round(Number(input.config.seed) || 0),
            worldPeriod.toFixed(6),
        ].join("|");

        if (signature !== this._signature) {
            this._chunks.clear();
            this._signature = signature;
            this._windowKey = "";
        }

        this._tileSize = tileSize;
        this._samplesPerChunk = samplesPerChunk;
        this._worldPeriod = worldPeriod;

        const centerChunkX = Math.round(input.centerChunkX);
        const centerChunkZ = Math.round(input.centerChunkZ);
        const radius = Math.max(0, Math.floor(input.windowRadius));
        const preloadMargin = Math.max(0, Math.floor(input.preloadMargin ?? 1));
        const cacheRadius = radius + preloadMargin;
        const windowKey = `${centerChunkX}|${centerChunkZ}|${cacheRadius}|${signature}`;
        if (windowKey === this._windowKey) return;

        const minX = centerChunkX - cacheRadius;
        const maxX = centerChunkX + cacheRadius;
        const minZ = centerChunkZ - cacheRadius;
        const maxZ = centerChunkZ + cacheRadius;

        for (let chunkZ = minZ; chunkZ <= maxZ; chunkZ++) {
            for (let chunkX = minX; chunkX <= maxX; chunkX++) {
                const key = chunkKey(chunkX, chunkZ);
                if (!this._chunks.has(key)) {
                    this._chunks.set(key, this._createChunk(chunkX, chunkZ, input.config));
                }
            }
        }

        this._chunks.forEach((chunk, key) => {
            if (chunk.chunkX < minX || chunk.chunkX > maxX || chunk.chunkZ < minZ || chunk.chunkZ > maxZ) {
                this._chunks.delete(key);
            }
        });
        this._windowKey = windowKey;
    }

    sample(
        fieldX: number,
        fieldZ: number,
        chunkWorld: number,
        config: GrassDensityMapLike,
        worldPeriod = 0,
    ) {
        if (!config.enabled) return 1;
        const tileSize = Math.max(0.25, Number(chunkWorld) || 0.25);
        const samplesPerChunk = normalizeGrassDensitySamplesPerChunk(config.samples_per_chunk);
        if (
            this._signature === ""
            || Math.abs(tileSize - this._tileSize) > 0.000001
            || samplesPerChunk !== this._samplesPerChunk
            || Math.abs(Math.max(0, Number(worldPeriod) || 0) - this._worldPeriod) > 0.000001
        ) {
            return sampleGrassDensityMap(fieldX, fieldZ, tileSize, config, worldPeriod);
        }

        const chunkX = Math.floor(fieldX / tileSize + 0.5);
        const chunkZ = Math.floor(fieldZ / tileSize + 0.5);
        const chunk = this._chunks.get(chunkKey(chunkX, chunkZ));
        if (!chunk) {
            // Debug previews may inspect outside the streamed grass window.
            // Keep those reads exact without growing the runtime cache.
            return sampleGrassDensityMap(fieldX, fieldZ, tileSize, config, worldPeriod);
        }

        const localX = Math.max(0, Math.min(1, fieldX / tileSize - (chunkX - 0.5)));
        const localZ = Math.max(0, Math.min(1, fieldZ / tileSize - (chunkZ - 0.5)));
        const gridX = localX * samplesPerChunk;
        const gridZ = localZ * samplesPerChunk;
        const x0 = Math.min(samplesPerChunk - 1, Math.max(0, Math.floor(gridX)));
        const z0 = Math.min(samplesPerChunk - 1, Math.max(0, Math.floor(gridZ)));
        const tx = Math.max(0, Math.min(1, gridX - x0));
        const tz = Math.max(0, Math.min(1, gridZ - z0));
        const stride = samplesPerChunk + 1;
        const a = chunk.values[z0 * stride + x0] / UINT16_MAX;
        const b = chunk.values[z0 * stride + x0 + 1] / UINT16_MAX;
        const c = chunk.values[(z0 + 1) * stride + x0] / UINT16_MAX;
        const d = chunk.values[(z0 + 1) * stride + x0 + 1] / UINT16_MAX;
        const xTop = a + (b - a) * tx;
        const xBottom = c + (d - c) * tx;
        return shapeGrassDensity(xTop + (xBottom - xTop) * tz, config);
    }

    clear() {
        this._chunks.clear();
        this._signature = "";
        this._windowKey = "";
    }

    private _createChunk(chunkX: number, chunkZ: number, config: GrassDensityMapLike): GrassDensityChunk {
        const samples = this._samplesPerChunk;
        const stride = samples + 1;
        const values = new Uint16Array(stride * stride);
        const sampleWorld = this._tileSize / samples;
        // All supported resolutions are even. Shared chunk edges therefore
        // resolve to the same integer lattice index from either neighbour,
        // avoiding float-rounding seams at large world coordinates.
        const firstSampleX = chunkX * samples - samples * 0.5;
        const firstSampleZ = chunkZ * samples - samples * 0.5;

        for (let z = 0; z <= samples; z++) {
            const fieldZ = (firstSampleZ + z) * sampleWorld;
            for (let x = 0; x <= samples; x++) {
                const fieldX = (firstSampleX + x) * sampleWorld;
                const raw = sampleGrassDensityNoise(
                    fieldX,
                    fieldZ,
                    this._tileSize,
                    config,
                    this._worldPeriod,
                );
                values[z * stride + x] = Math.round(Math.max(0, Math.min(1, raw)) * UINT16_MAX);
            }
        }

        return { chunkX, chunkZ, values };
    }
}
