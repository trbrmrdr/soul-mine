import type { WorldLayerPresencePhase } from "./WorldLayerSnapshot";

export const CHUNK_PRESENCE_EPSILON = 0.000001;

/**
 * Внешняя фаза retained record. Она не содержит density rank, LOD crossfade
 * или eased render value: эти три оси остаются независимыми.
 */
export type ChunkPresenceState = {
    linearPresence: number;
    target: 0 | 1;
};

function clamp01(value: number) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
}

export function createChunkPresence(initial: 0 | 1 = 0): ChunkPresenceState {
    const value = initial === 1 ? 1 : 0;
    return { linearPresence: value, target: value };
}

/** Re-entry/retire меняет только цель и никогда не сбрасывает текущую фазу. */
export function retargetChunkPresence(state: ChunkPresenceState, target: 0 | 1) {
    state.linearPresence = clamp01(state.linearPresence);
    state.target = target === 1 ? 1 : 0;
}

/**
 * Absolute driver для Time/Depth/Hybrid появления. Работает только при входе и
 * может поднять фазу, но не откатить её назад или вмешаться в retirement.
 */
export function raiseChunkPresence(state: ChunkPresenceState, absolutePresence: number) {
    if (state.target !== 1) return false;
    const next = Math.max(clamp01(state.linearPresence), clamp01(absolutePresence));
    if (next === state.linearPresence) return false;
    state.linearPresence = next;
    return true;
}

/** Двигает linearPresence к target на нормализованный шаг без curve/easing. */
export function advanceChunkPresence(state: ChunkPresenceState, delta01: number) {
    const current = clamp01(state.linearPresence);
    const step = Number.isFinite(delta01) ? Math.max(0, delta01) : 0;
    const next = state.target === 1
        ? Math.min(1, current + step)
        : Math.max(0, current - step);
    state.linearPresence = next;
    return next !== current;
}

export function getChunkPresencePhase(state: ChunkPresenceState): WorldLayerPresencePhase {
    const value = clamp01(state.linearPresence);
    if (state.target === 1) {
        return value >= 1 - CHUNK_PRESENCE_EPSILON ? "resident" : "entering";
    }
    return value <= CHUNK_PRESENCE_EPSILON ? "hidden" : "retiring";
}

/** Normal release допустим только после выхода к нулю и снятия retention owner-ом. */
export function canReleaseChunkPresence(state: ChunkPresenceState, retained: boolean) {
    return Number.isFinite(state.linearPresence)
        && !retained
        && state.target === 0
        && clamp01(state.linearPresence) <= CHUNK_PRESENCE_EPSILON;
}
