import {
    ClampToEdgeWrapping,
    DataTexture,
    LinearFilter,
    RGBAFormat,
    UnsignedByteType,
    Vector2,
} from "three";

import { heightValueStatic } from "../MorphMesh/heightField";
import { WorldField } from "../WorldField/WorldField";
import { CloudFieldConfig } from "./CloudFieldConfig";

export type CloudFieldSample = {
    raw: number;
    density: number;
    edge: number;
    variation: number;
};

export type CloudFieldMapState = {
    texture: DataTexture;
    data: Uint8Array;
    width: number;
    size: number;
    view_size: number;
    center_field: Vector2;
    px: number;
    samples_per_chunk: number;
    state_key: string;
    build_count: number;
    build_ms: number;
};

export type CloudFieldMapUpdateOptions = {
    includeTerrain?: boolean;
    maxResolution?: number;
};

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function noise01(fieldX: number, fieldZ: number, frequency: number, seed: number) {
    const seedX = seed * 37.113;
    const seedZ = seed * -53.719;
    return clamp01(0.5 + 0.5 * heightValueStatic(fieldX + seedX, fieldZ + seedZ, 1, frequency));
}

export function sampleCloudField2D(fieldX: number, fieldZ: number, config: CloudFieldConfig): CloudFieldSample {
    let frequency = Math.max(0.0001, config.frequency);
    let amplitude = 1;
    let total = 0;
    let sum = 0;

    for (let i = 0; i < config.octaves; i++) {
        sum += noise01(fieldX, fieldZ, frequency, config.seed + i * 19.17) * amplitude;
        total += amplitude;
        amplitude *= config.gain;
        frequency *= config.lacunarity;
    }

    const raw = total > 0 ? clamp01(sum / total) : 0;
    const threshold = 1 - clamp01(config.coverage);
    const halfSoft = Math.max(0.0001, config.softness) * 0.5;
    // open_sky вырезает крупные просветы: CPU-аналог gap-mask из screen shader,
    // чтобы map preview показывал дыры между облаками (паттерн схематичный, не бит-в-бит GPU).
    const gapNoise = noise01(fieldX, fieldZ, Math.max(0.0001, config.frequency), config.seed + 77.7);
    const hole = (1 - smoothstep(0.3, 0.7, gapNoise)) * clamp01(config.screen_open_sky);
    const density = smoothstep(threshold - halfSoft, threshold + halfSoft, raw - hole * 0.4);
    const edge = density * (1 - density) * 4;
    const variation = noise01(fieldX + 97.31, fieldZ - 41.77, Math.max(0.0001, config.frequency * 2.71), config.seed + 101.5);

    return {
        raw,
        density,
        edge,
        variation,
    };
}

export class CloudFieldMap {
    private _texture: DataTexture | null = null;
    private _data: Uint8Array | null = null;
    private readonly _centerField = new Vector2();
    private _stateKey = "";
    private _buildCount = 0;
    private _lastBuildMs = 0;

    update(worldField: WorldField, config: CloudFieldConfig, options: CloudFieldMapUpdateOptions = {}) {
        const maxResolution = Number.isFinite(options.maxResolution) ? Math.max(16, Math.floor(options.maxResolution!)) : Infinity;
        const targetWidth = Math.max(16, Math.min(maxResolution, Math.floor(config.map_resolution)));
        const includeTerrain = options.includeTerrain !== false;
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        const viewWindow = Math.max(1, Math.floor(config.chunk_window));
        const sourceWindow = viewWindow + 2;
        const samplesPerChunk = Math.max(2, Math.round(Math.max(1, targetWidth - 1) / sourceWindow));
        const width = sourceWindow * samplesPerChunk + 1;
        const size = chunkSize * sourceWindow;
        const viewSize = chunkSize * viewWindow;
        const centerFieldX = worldField.chunkDebug.centerChunkX * chunkSize;
        const centerFieldZ = worldField.chunkDebug.centerChunkZ * chunkSize;
        const nextKey = [
            width,
            sourceWindow,
            samplesPerChunk,
            size.toFixed(6),
            viewSize.toFixed(6),
            centerFieldX.toFixed(6),
            centerFieldZ.toFixed(6),
            config.frequency.toFixed(6),
            config.octaves,
            config.lacunarity.toFixed(6),
            config.gain.toFixed(6),
            config.coverage.toFixed(6),
            config.softness.toFixed(6),
            config.screen_open_sky.toFixed(6),
            config.seed.toFixed(6),
            worldField.amplitude.toFixed(6),
            worldField.frequency.toFixed(6),
            includeTerrain ? "terrain" : "flat",
        ].join("|");

        if (this._texture && this._data && this._stateKey === nextKey) {
            return this.getState(width, size, viewSize, samplesPerChunk, centerFieldX, centerFieldZ);
        }

        const dataLength = width * width * 4;
        if (!this._data || this._data.length !== dataLength) {
            this._data = new Uint8Array(dataLength);
        }

        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const safeAmplitude = Math.max(0.0001, Math.abs(worldField.amplitude));
        const half = size * 0.5;
        const px = chunkSize / samplesPerChunk;

        for (let iz = 0; iz < width; iz++) {
            const fieldZ = centerFieldZ - half + iz * px;
            for (let ix = 0; ix < width; ix++) {
                const fieldX = centerFieldX - half + ix * px;
                const sample = sampleCloudField2D(fieldX, fieldZ, config);
                const terrain = includeTerrain
                    ? clamp01(0.5 + worldField.sampleHeightField(fieldX, fieldZ) / (safeAmplitude * 2))
                    : 0.5;
                const stride = (iz * width + ix) * 4;
                this._data[stride] = Math.round(terrain * 255);
                this._data[stride + 1] = Math.round(sample.density * 255);
                this._data[stride + 2] = Math.round(sample.edge * 255);
                this._data[stride + 3] = 255;
            }
        }

        if (!this._texture || this._texture.image.width !== width) {
            this._texture?.dispose();
            this._texture = new DataTexture(this._data, width, width, RGBAFormat, UnsignedByteType);
            this._texture.wrapS = ClampToEdgeWrapping;
            this._texture.wrapT = ClampToEdgeWrapping;
            this._texture.minFilter = LinearFilter;
            this._texture.magFilter = LinearFilter;
            this._texture.flipY = false;
            this._texture.generateMipmaps = false;
        } else {
            this._texture.image.data = this._data;
        }

        this._texture.needsUpdate = true;
        this._stateKey = nextKey;
        this._buildCount++;
        this._lastBuildMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
        return this.getState(width, size, viewSize, samplesPerChunk, centerFieldX, centerFieldZ);
    }

    getState(
        width: number,
        size: number,
        viewSize: number,
        samplesPerChunk: number,
        centerFieldX: number,
        centerFieldZ: number,
    ): CloudFieldMapState {
        if (!this._texture || !this._data) {
            throw new Error("CloudFieldMap state requested before update");
        }
        this._centerField.set(centerFieldX, centerFieldZ);
        return {
            texture: this._texture,
            data: this._data,
            width,
            size,
            view_size: viewSize,
            center_field: this._centerField,
            px: size / Math.max(1, width - 1),
            samples_per_chunk: samplesPerChunk,
            state_key: this._stateKey,
            build_count: this._buildCount,
            build_ms: this._lastBuildMs,
        };
    }

    dispose() {
        this._texture?.dispose();
        this._texture = null;
        this._data = null;
        this._stateKey = "";
        this._buildCount = 0;
        this._lastBuildMs = 0;
    }
}
