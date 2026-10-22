import type { Vector3 } from "three";

import type { ProductionFocusWorldField } from "../WorldField/ProductionFocus";

const STATIC_WORLD_CELL_SIZE = 5;

export type TreesWorldChunkView = Readonly<{
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    revision: number;
}>;

export type TreesChunkWindowState = {
    chunkSize: number;
    windowSize: number;
    centerChunkX: number;
    centerChunkZ: number;
    centerFieldX: number;
    centerFieldZ: number;
};

/**
 * Camera-independent authored-проекция мира Trees.
 *
 * Координаты sample-методов находятся в canonical field-space относительно
 * authored origin. Port не публикует runtime focus, активное окно или flow.
 */
export interface TreesAuthoredWorldPort {
    readonly available: boolean;
    readonly unavailableReason: string | null;
    readonly originX: number;
    readonly originY: number;
    readonly originZ: number;
    readonly canonicalChunkSize: number;
    readonly cameraIndependentRevision: string | number;
    readonly sampleStaticHeightField: (fieldX: number, fieldZ: number) => number;
    readonly sampleStaticGroundHeightMaskAtField: (fieldX: number, fieldZ: number) => number;
}

/** Узкий world-port деревьев без зависимости от concrete MorphMesh/WorldField. */
export interface TreesWorldContext {
    readonly kind: "trees_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    readonly authored: TreesAuthoredWorldPort;
    getWindowWidth(chSize: number): number;
    getChunkWindowState(out: TreesChunkWindowState): TreesChunkWindowState;
    forEachChunk(visitor: (chunk: TreesWorldChunkView) => void): void;
    ensureMinimumChunkRadius(radius: number): boolean;
    getOriginPosition(out: Vector3): Vector3;
    getAnchorPosition(out: Vector3): Vector3;
    getFlowOffset(out: Vector3): Vector3;
    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    sampleHeightWorld(position: Vector3): number;
    sampleHeightField(fieldX: number, fieldZ: number): number;
    sampleNormalField(fieldX: number, fieldZ: number, eps: number, out: Vector3): Vector3;
    isGroundHeightMaskAvailable(): boolean;
    getGroundHeightMaskRevision(): string;
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    /**
     * Опциональный канал `tree_density` WorldFieldChunk: raw-шум плотности
     * деревьев, посчитанный в build job мира. `null` — канал не опубликован,
     * Trees считают тот же шум сами. Neutral/static world метод не объявляет.
     */
    sampleTreeDensityRawAtField?(fieldX: number, fieldZ: number): number | null;
    getBiome(): "temperate" | "desert" | null;
    getMetersPerWorldUnit(): number;
    /**
     * Опциональный canonical-порт для построения `ProductionFocus` (Hero residency
     * наземных деревьев). Neutral/lab world возвращает `null`, и деревья используют
     * fallback на центр окна `WorldField`. Concrete adapter отдаёт узкий
     * WorldVolumeGrid-порт своего `WorldField`; concrete `WorldField` в Trees не
     * импортируется. Камера в него не входит.
     */
    getProductionFocusWorldField?(): ProductionFocusWorldField | null;
}

export type TreesWorldInput = TreesWorldContext | null | undefined;

const STATIC_WORLD_CHUNK: TreesWorldChunkView = {
    key: "trees-static:0:0",
    chunkX: 0,
    chunkZ: 0,
    centerX: 0,
    centerZ: 0,
    size: STATIC_WORLD_CELL_SIZE,
    revision: 0,
};

/** Нейтральная authored-плоскость работает и без concrete WorldField. */
export const TREES_STATIC_AUTHORED_WORLD_PORT: TreesAuthoredWorldPort = {
    available: true,
    unavailableReason: null,
    originX: 0,
    originY: 0,
    originZ: 0,
    canonicalChunkSize: STATIC_WORLD_CELL_SIZE,
    cameraIndependentRevision: "trees-authored-static-v1",
    sampleStaticHeightField: () => 0,
    sampleStaticGroundHeightMaskAtField: () => 1,
};

/**
 * Рабочая neutral-заглушка: одна стабильная cell-view и плоскость y=0.
 * Собственный TreeDensityField остаётся источником распределения деревьев.
 */
export const TREES_STATIC_WORLD_CONTEXT: TreesWorldContext = {
    kind: "trees_world_context",
    available: false,
    unavailableReason: "Источник мира Trees не подключён; используется плоскость y=0",
    authored: TREES_STATIC_AUTHORED_WORLD_PORT,
    getWindowWidth: (chSize) => Math.max(1, Number(chSize) || 1) * STATIC_WORLD_CELL_SIZE,
    getChunkWindowState: (out) => {
        out.chunkSize = STATIC_WORLD_CELL_SIZE;
        out.windowSize = 1;
        out.centerChunkX = 0;
        out.centerChunkZ = 0;
        out.centerFieldX = 0;
        out.centerFieldZ = 0;
        return out;
    },
    forEachChunk: (visitor) => visitor(STATIC_WORLD_CHUNK),
    ensureMinimumChunkRadius: () => false,
    getOriginPosition: (out) => out.set(0, 0, 0),
    getAnchorPosition: (out) => out.set(0, 0, 0),
    getFlowOffset: (out) => out.set(0, 0, 0),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    sampleHeightWorld: () => 0,
    sampleHeightField: () => 0,
    sampleNormalField: (_fieldX, _fieldZ, _eps, out) => out.set(0, 1, 0),
    isGroundHeightMaskAvailable: () => false,
    getGroundHeightMaskRevision: () => "off",
    sampleGroundHeightMaskAtField: () => 1,
    getBiome: () => null,
    getMetersPerWorldUnit: () => 1,
    getProductionFocusWorldField: () => null,
};

export function resolveTreesWorldContext(input: TreesWorldInput): TreesWorldContext {
    if (!input) return TREES_STATIC_WORLD_CONTEXT;
    return input.kind === "trees_world_context" ? input : TREES_STATIC_WORLD_CONTEXT;
}
