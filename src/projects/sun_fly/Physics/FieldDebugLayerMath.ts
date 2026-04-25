export function computeFieldLayerStep(layerCount: number, extent: number) {
    const safeCount = Math.max(1, Math.floor(Number(layerCount) || 1));
    const safeExtent = Math.max(0.0001, Number(extent) || 0.0001);
    if (safeCount <= 1) return 0;
    return (safeExtent * 2) / Math.max(1, safeCount - 1);
}

export function computeFieldLayerOffset(layerIndex: number, layerCount: number, extent: number) {
    const safeCount = Math.max(1, Math.floor(Number(layerCount) || 1));
    const safeExtent = Math.max(0.0001, Number(extent) || 0.0001);
    if (safeCount <= 1) return 0;
    const step = computeFieldLayerStep(safeCount, safeExtent);
    const offset = -safeExtent + step * Math.max(0, Math.min(safeCount - 1, Math.floor(layerIndex)));
    return Math.abs(offset) < 0.0001 ? 0 : offset;
}

export function createFieldLayerOffsets(layerCount: number, extent: number) {
    const safeCount = Math.max(1, Math.floor(Number(layerCount) || 1));
    const offsets = new Float32Array(safeCount);
    for (let layerIndex = 0; layerIndex < safeCount; layerIndex++) {
        offsets[layerIndex] = computeFieldLayerOffset(layerIndex, safeCount, extent);
    }
    return offsets;
}
