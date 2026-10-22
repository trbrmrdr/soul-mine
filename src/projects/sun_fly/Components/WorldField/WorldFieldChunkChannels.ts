import { prepareHeightSampler, type StaticHeightSampler } from "../MorphMesh/heightFieldKernel";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import {
    groundHeightMaskConfigKey,
    normalizeGroundHeightMaskConfig,
    sampleGroundHeightMask,
    type GroundHeightMaskConfig,
} from "./GroundHeightMask";
import {
    normalizeGrassDensitySamplesPerChunk,
    sampleGrassDensityNoise,
    type GrassDensityMapLike,
} from "../Grass/GrassDensityMap";
import { sampleTreeDensityRaw } from "../WorldVisualLab/TreeDensityField";

/**
 * Матрица слоёв одного WorldFieldChunk (этап 1 плана 4.2).
 *
 * Все каналы — чистые детерминированные функции от canonical cell и одного
 * content recipe. Файл не импортирует three.js values, DOM, config-owners и
 * runtime WorldField: это ядро, которое этап 4.2 переносит в Worker без
 * изменений. Владельцы (Grass/Trees/Scatter) здесь не известны — только их
 * pure sampler-функции.
 */

/** Период perlin3d в domain-единицах; world period = NOISE_PERIOD / frequency. */
export const WORLD_FIELD_NOISE_PERIOD = 289;

export const WORLD_FIELD_CHUNK_CHANNEL_IDS = [
    "height",
    "ground_mask",
    "grass_density",
    "tree_density",
] as const;

export type WorldFieldChunkChannelId = typeof WORLD_FIELD_CHUNK_CHANNEL_IDS[number];

/** Один слой данных чанка: своя решётка `(resolution + 1)²` над той же cell. */
export type WorldFieldChunkChannel = {
    readonly id: WorldFieldChunkChannelId;
    /** Интервалов вдоль ребра cell; stride решётки = resolution + 1. */
    readonly resolution: number;
    readonly values: Float32Array;
};

/** Raw-шум Grass Density Map без coverage/softness (они применяются на чтении). */
export type WorldFieldGrassDensityChannelRecipe = {
    readonly enabled: boolean;
    readonly seed: number;
    readonly scale_ch: number;
    readonly samples_per_chunk: number;
};

/** Raw-шум Tree Density без coverage/softness. */
export type WorldFieldTreeDensityChannelRecipe = {
    readonly enabled: boolean;
    readonly seed: number;
    readonly scale_ch: number;
};

/**
 * Рецепт всех каналов, кроме height (его параметры — amplitude/frequency/terrain
 * — уже живут в generation spec). `null` означает «канал выключен»: он не
 * считается, не хранится и не стоит ничего.
 */
export type WorldFieldChunkChannelRecipe = {
    readonly groundMask: GroundHeightMaskConfig | null;
    readonly grassDensity: WorldFieldGrassDensityChannelRecipe | null;
    readonly treeDensity: WorldFieldTreeDensityChannelRecipe | null;
};

export type WorldFieldChunkChannelRecipeInput = {
    readonly groundMask?: Partial<GroundHeightMaskConfig> | null;
    readonly grassDensity?: Partial<WorldFieldGrassDensityChannelRecipe> | null;
    readonly treeDensity?: Partial<WorldFieldTreeDensityChannelRecipe> | null;
};

export const WORLD_FIELD_EMPTY_CHANNEL_RECIPE: WorldFieldChunkChannelRecipe = Object.freeze({
    groundMask: null,
    grassDensity: null,
    treeDensity: null,
});

const finiteOr = (value: unknown, fallback: number) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

const numberKey = (value: number) => {
    const finite = Number.isFinite(value) ? value : 0;
    return Object.is(finite, -0) ? "0" : String(finite);
};

/** Та же нормализация frequency → period, что `WorldField.getWorldPeriod()`. */
export function resolveWorldFieldNoisePeriod(frequency: number) {
    const safe = Math.max(0.00001, Number.isFinite(frequency) ? frequency : 1);
    return WORLD_FIELD_NOISE_PERIOD / safe;
}

/** Detached нормализованный рецепт; выключенные каналы схлопываются в `null`. */
export function normalizeWorldFieldChunkChannelRecipe(
    raw: WorldFieldChunkChannelRecipeInput | null | undefined,
): WorldFieldChunkChannelRecipe {
    const mask = raw?.groundMask ? normalizeGroundHeightMaskConfig(raw.groundMask) : null;
    const grass = raw?.grassDensity;
    const tree = raw?.treeDensity;
    return {
        groundMask: mask?.enabled ? mask : null,
        grassDensity: grass?.enabled === true
            ? {
                enabled: true,
                seed: Math.round(finiteOr(grass.seed, 0)),
                scale_ch: Math.max(0.25, finiteOr(grass.scale_ch, 0.25)),
                samples_per_chunk: normalizeGrassDensitySamplesPerChunk(grass.samples_per_chunk),
            }
            : null,
        treeDensity: tree?.enabled === true
            ? {
                enabled: true,
                seed: Math.round(finiteOr(tree.seed, 0)),
                scale_ch: Math.max(0.0001, finiteOr(tree.scale_ch, 1)),
            }
            : null,
    };
}

/**
 * Стабильная часть content fingerprint для всех не-height каналов. Входит в
 * один общий fingerprint чанка: любой параметр любого канала даёт новую
 * generation revision, а LRU/DB-ключ остаётся единственным.
 */
export function worldFieldChunkChannelRecipeKey(recipe: WorldFieldChunkChannelRecipe) {
    const mask = recipe.groundMask ? groundHeightMaskConfigKey(recipe.groundMask) : "off";
    const grass = recipe.grassDensity
        ? `${recipe.grassDensity.seed}:${numberKey(recipe.grassDensity.scale_ch)}:${recipe.grassDensity.samples_per_chunk}`
        : "off";
    const tree = recipe.treeDensity
        ? `${recipe.treeDensity.seed}:${numberKey(recipe.treeDensity.scale_ch)}`
        : "off";
    return `mask=${mask}|grass=${grass}|tree=${tree}`;
}

export type WorldFieldChunkChannelLayout = {
    readonly id: WorldFieldChunkChannelId;
    readonly resolution: number;
    readonly stride: number;
    readonly sampleCount: number;
    readonly byteLength: number;
};

function channelLayout(id: WorldFieldChunkChannelId, resolution: number): WorldFieldChunkChannelLayout {
    const safeResolution = Math.max(1, Math.floor(resolution));
    const stride = safeResolution + 1;
    const sampleCount = stride * stride;
    return {
        id,
        resolution: safeResolution,
        stride,
        sampleCount,
        byteLength: sampleCount * Float32Array.BYTES_PER_ELEMENT,
    };
}

/** Решётки всех каналов для данного height resolution и рецепта (без аллокаций данных). */
export function resolveWorldFieldChunkChannelLayouts(
    heightResolution: number,
    recipe: WorldFieldChunkChannelRecipe,
): readonly WorldFieldChunkChannelLayout[] {
    const resolution = Math.max(2, Math.floor(heightResolution) || 2);
    const layouts: WorldFieldChunkChannelLayout[] = [channelLayout("height", resolution)];
    if (recipe.groundMask) layouts.push(channelLayout("ground_mask", resolution));
    if (recipe.grassDensity) {
        layouts.push(channelLayout("grass_density", recipe.grassDensity.samples_per_chunk));
    }
    if (recipe.treeDensity) layouts.push(channelLayout("tree_density", resolution));
    return layouts;
}

export function worldFieldChunkChannelBytes(layouts: readonly WorldFieldChunkChannelLayout[]) {
    let total = 0;
    for (const layout of layouts) total += layout.byteLength;
    return total;
}

/**
 * Адаптер к owner-типу Grass Density Map: raw-шум читает только `scale_ch`/`seed`,
 * а coverage/softness (shaping на чтении) в рецепт канала намеренно не входят.
 */
function toGrassNoiseConfig(recipe: WorldFieldGrassDensityChannelRecipe): GrassDensityMapLike {
    return {
        enabled: true,
        scale_ch: recipe.scale_ch,
        seed: recipe.seed,
        coverage: 0,
        softness: 0,
        samples_per_chunk: recipe.samples_per_chunk,
    };
}

/* ------------------------------------------------------------------------ */
/* Точечные аналитические функции: fallback вне окна и численная проверка.   */
/* ------------------------------------------------------------------------ */

export function sampleWorldFieldGroundMaskAnalytic(
    localHeight: number,
    recipe: WorldFieldChunkChannelRecipe,
) {
    return recipe.groundMask ? sampleGroundHeightMask(localHeight, recipe.groundMask) : 1;
}

export function sampleWorldFieldGrassDensityRawAnalytic(
    fieldX: number,
    fieldZ: number,
    chunkSize: number,
    frequency: number,
    recipe: WorldFieldChunkChannelRecipe,
) {
    const grass = recipe.grassDensity;
    if (!grass) return null;
    return sampleGrassDensityNoise(
        fieldX,
        fieldZ,
        chunkSize,
        toGrassNoiseConfig(grass),
        resolveWorldFieldNoisePeriod(frequency),
    );
}

export function sampleWorldFieldTreeDensityRawAnalytic(
    fieldX: number,
    fieldZ: number,
    chunkSize: number,
    recipe: WorldFieldChunkChannelRecipe,
) {
    const tree = recipe.treeDensity;
    if (!tree) return null;
    return sampleTreeDensityRaw(fieldX, fieldZ, chunkSize, {
        density_seed: tree.seed,
        density_scale_ch: tree.scale_ch,
    });
}

/* ------------------------------------------------------------------------ */
/* Прерываемое ядро одного чанка.                                            */
/* ------------------------------------------------------------------------ */

export type WorldFieldChunkChannelSamplerInput = {
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly amplitude: number;
    readonly frequency: number;
    readonly terrain: MorphMeshTerrainHeightConfig | null;
    readonly recipe: WorldFieldChunkChannelRecipe;
};

/**
 * Row-major генерация всех каналов одной cell порциями `step(maxSamples)`.
 * Фаза 1 проходит height-решётку и на том же индексе пишет ground mask и tree
 * density; фаза 2 проходит собственную решётку grass density. Порядок обхода
 * фиксирован, результат не зависит от размера порций.
 */
export class WorldFieldChunkChannelSampler {
    readonly layouts: readonly WorldFieldChunkChannelLayout[];
    readonly heights: Float32Array;
    readonly groundMask: Float32Array | null;
    readonly grassDensity: Float32Array | null;
    readonly treeDensity: Float32Array | null;
    readonly totalSamples: number;
    readonly byteLength: number;

    private readonly _centerX: number;
    private readonly _centerZ: number;
    private readonly _half: number;
    private readonly _size: number;
    private readonly _heightResolution: number;
    private readonly _heightStride: number;
    private readonly _heightSampleCount: number;
    private readonly _heightPx: number;
    private readonly _grassResolution: number;
    private readonly _grassStride: number;
    private readonly _grassSampleCount: number;
    private readonly _grassPx: number;
    private readonly _grassPeriod: number;
    private readonly _recipe: WorldFieldChunkChannelRecipe;
    private readonly _heightSampler: StaticHeightSampler;
    private readonly _treeRecipe: { density_seed: number; density_scale_ch: number } | null;
    private readonly _grassNoiseConfig: GrassDensityMapLike | null;
    private _cursor = 0;
    private _minHeight = Number.POSITIVE_INFINITY;
    private _maxHeight = Number.NEGATIVE_INFINITY;

    constructor(input: WorldFieldChunkChannelSamplerInput) {
        const chunkX = Number.isFinite(input.chunkX) ? Math.trunc(input.chunkX) : 0;
        const chunkZ = Number.isFinite(input.chunkZ) ? Math.trunc(input.chunkZ) : 0;
        this._size = Math.max(1, Number(input.size) || 1);
        this._heightResolution = Math.max(2, Math.floor(Number(input.resolution) || 2));
        this._recipe = input.recipe;
        this.layouts = resolveWorldFieldChunkChannelLayouts(this._heightResolution, input.recipe);
        this.byteLength = worldFieldChunkChannelBytes(this.layouts);
        this._centerX = chunkX * this._size;
        this._centerZ = chunkZ * this._size;
        this._half = this._size * 0.5;
        this._heightStride = this._heightResolution + 1;
        this._heightSampleCount = this._heightStride * this._heightStride;
        this._heightPx = this._size / this._heightResolution;
        this.heights = new Float32Array(this._heightSampleCount);
        this.groundMask = input.recipe.groundMask
            ? new Float32Array(this._heightSampleCount)
            : null;
        this.treeDensity = input.recipe.treeDensity
            ? new Float32Array(this._heightSampleCount)
            : null;
        const grass = input.recipe.grassDensity;
        this._grassResolution = grass ? grass.samples_per_chunk : 0;
        this._grassStride = this._grassResolution + 1;
        this._grassSampleCount = grass ? this._grassStride * this._grassStride : 0;
        this._grassPx = grass ? this._size / this._grassResolution : 0;
        this._grassPeriod = resolveWorldFieldNoisePeriod(input.frequency);
        this.grassDensity = grass ? new Float32Array(this._grassSampleCount) : null;
        this._grassNoiseConfig = grass ? toGrassNoiseConfig(grass) : null;
        this.totalSamples = this._heightSampleCount + this._grassSampleCount;

        const amplitude = Number.isFinite(input.amplitude) ? input.amplitude : 0;
        const frequency = Number.isFinite(input.frequency) ? input.frequency : 1;
        const terrain = input.terrain?.enabled ? { ...input.terrain } : null;
        this._heightSampler = prepareHeightSampler(amplitude, frequency, terrain);
        this._treeRecipe = input.recipe.treeDensity
            ? {
                density_seed: input.recipe.treeDensity.seed,
                density_scale_ch: input.recipe.treeDensity.scale_ch,
            }
            : null;
    }

    get cursor() {
        return this._cursor;
    }

    get done() {
        return this._cursor >= this.totalSamples;
    }

    get remainingSamples() {
        return Math.max(0, this.totalSamples - this._cursor);
    }

    /** Минимум уже округлён тем же Float32Array; `0`, если ни одного sample. */
    get minHeight() {
        return Number.isFinite(this._minHeight) ? this._minHeight : 0;
    }

    get maxHeight() {
        return Number.isFinite(this._maxHeight) ? this._maxHeight : 0;
    }

    /** Возвращает число обработанных samples (суммарно по фазам). */
    step(maxSamples: number) {
        const limit = Math.max(0, Math.floor(Number(maxSamples) || 0));
        if (limit === 0 || this.done) return 0;
        const start = this._cursor;
        let cursor = start;
        const end = Math.min(this.totalSamples, start + limit);

        // Фаза 1: height-решётка + производные каналы на том же индексе.
        const heightEnd = Math.min(end, this._heightSampleCount);
        if (cursor < heightEnd) {
            const stride = this._heightStride;
            const px = this._heightPx;
            const originX = this._centerX - this._half;
            const originZ = this._centerZ - this._half;
            const heights = this.heights;
            const mask = this.groundMask;
            const tree = this.treeDensity;
            const maskConfig = this._recipe.groundMask;
            const treeRecipe = this._treeRecipe;
            for (; cursor < heightEnd; cursor++) {
                const iz = Math.floor(cursor / stride);
                const ix = cursor - iz * stride;
                const fieldX = originX + ix * px;
                const fieldZ = originZ + iz * px;
                heights[cursor] = this._heightSampler.sample(fieldX, fieldZ);
                const stored = heights[cursor];
                if (stored < this._minHeight) this._minHeight = stored;
                if (stored > this._maxHeight) this._maxHeight = stored;
                if (mask && maskConfig) mask[cursor] = sampleGroundHeightMask(stored, maskConfig);
                if (tree && treeRecipe) {
                    tree[cursor] = sampleTreeDensityRaw(fieldX, fieldZ, this._size, treeRecipe);
                }
            }
        }

        // Фаза 2: собственная решётка grass density (та же cell, своя плотность).
        const grass = this.grassDensity;
        const grassRecipe = this._grassNoiseConfig;
        if (grass && grassRecipe && cursor < end) {
            const stride = this._grassStride;
            const px = this._grassPx;
            const originX = this._centerX - this._half;
            const originZ = this._centerZ - this._half;
            for (; cursor < end; cursor++) {
                const index = cursor - this._heightSampleCount;
                const iz = Math.floor(index / stride);
                const ix = index - iz * stride;
                const raw = sampleGrassDensityNoise(
                    originX + ix * px,
                    originZ + iz * px,
                    this._size,
                    grassRecipe,
                    this._grassPeriod,
                );
                grass[index] = Math.max(0, Math.min(1, raw));
            }
        }

        this._cursor = cursor;
        return cursor - start;
    }

    /** Готовые каналы в стабильном порядке layouts; только после `done`. */
    channels(): WorldFieldChunkChannel[] {
        const out: WorldFieldChunkChannel[] = [];
        for (const layout of this.layouts) {
            const values = layout.id === "height"
                ? this.heights
                : layout.id === "ground_mask"
                    ? this.groundMask
                    : layout.id === "grass_density"
                        ? this.grassDensity
                        : this.treeDensity;
            if (!values) continue;
            out.push({ id: layout.id, resolution: layout.resolution, values });
        }
        return out;
    }
}
