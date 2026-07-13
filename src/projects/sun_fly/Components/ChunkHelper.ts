import { normalizeChSize, normalizeWorldDataWindowSize } from "../config";

type ChunkConfigLike = {
    ch_size?: unknown;
    chunkSize?: unknown;
};

type WorldFieldLike = {
    chunkConfig: ChunkConfigLike;
};

const getSafeChunkSize = (chunkConfig: ChunkConfigLike) => {
    return Math.max(1, Number(chunkConfig?.chunkSize) || 1);
};

export const getEffectiveWindowChSize = (
    worldField: WorldFieldLike,
    objectChSize: unknown,
    fallback = 1
) => {
    const worldChSize = normalizeWorldDataWindowSize(worldField?.chunkConfig?.ch_size, fallback);
    const localChSize = normalizeChSize(objectChSize, fallback);
    return Math.max(1, Math.min(localChSize, worldChSize));
};

export const getChunkWindowWidth = (
    worldField: WorldFieldLike,
    objectChSize: unknown,
    fallback = 1
) => {
    return getSafeChunkSize(worldField.chunkConfig) * getEffectiveWindowChSize(worldField, objectChSize, fallback);
};

export const getChunkHalfWindowWidth = (
    worldField: WorldFieldLike,
    objectChSize: unknown,
    fallback = 1
) => {
    return getChunkWindowWidth(worldField, objectChSize, fallback) * 0.5;
};
