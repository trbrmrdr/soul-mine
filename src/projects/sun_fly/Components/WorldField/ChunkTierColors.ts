/**
 * Единые цвета residency-тиров для ВСЕХ проекций: band-подписи Window Bands,
 * легенды, planned-trace и карта мира. Локальные HEX-дубли запрещены —
 * подключать только этот токен (правило «Единообразие owner-групп»
 * в CHUNK_SYSTEM.md).
 */
export const CHUNK_TIER_COLORS = {
    near: "#36d66b",
    mid: "#ffd84a",
    far: "#ff5a52",
    preload: "#9a72ff",
} as const;

export type ChunkTierColorKey = keyof typeof CHUNK_TIER_COLORS;

/**
 * Общий токен подсветки focus-клетки (клетки героя) во всех chunk-trace.
 * Совпадает с историческим цветом Wind `origin`, поэтому Wind при переводе
 * на токен визуально не меняется. Локальные HEX запрещены.
 */
export const CHUNK_TRACE_FOCUS_COLOR = "#ffffff";

/**
 * Единая пониженная альфа inert-полосы: зона, отсутствующая в runtime
 * владельца, рисуется в D-trace всегда (единые 4 зоны), но приглушённой.
 */
export const CHUNK_TRACE_INERT_BAND_ALPHA = 0.35;

/**
 * Альфа стадии Out контракта «Зонирование от героя»: за последней границей
 * объект в релизе не рисуется — в дебаге «призрак» Far-цветом с этой альфой.
 */
export const CHUNK_TRACE_OUT_ALPHA = 0.25;

/** Базовая альфа hero-centric topology вне domain владельца. */
export const CHUNK_TRACE_HERO_PROBE_ALPHA = 0.18;

/**
 * Альфа участка Hero Probe, пересекающего deterministic domain
 * владельца. Фактическая альфа микшируется с `band.alpha`, поэтому
 * inert/domain-полосы сохраняют свою пониженную насыщенность.
 */
export const CHUNK_TRACE_HERO_PROBE_INTERSECTION_ALPHA = 0.9;
