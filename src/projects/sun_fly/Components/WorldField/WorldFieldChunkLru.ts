import { WorldFieldChunk } from "./WorldFieldChunk";

export type WorldFieldChunkLruConfig = {
    /** Максимум cached chunks. Ноль полностью отключает cache. */
    readonly capacity: number;
    /** Максимум байт Float32 height-data. Ноль снимает byte-ограничение. */
    readonly byteCapacity: number;
};

export type WorldFieldChunkLruMetrics = {
    entries: number;
    bytes: number;
    hits: number;
    misses: number;
    stores: number;
    evictions: number;
    invalidations: number;
    rejected: number;
};

type WorldFieldChunkLruEntry = {
    readonly cacheKey: string;
    readonly generationFingerprint: string;
    readonly chunk: WorldFieldChunk;
    readonly bytes: number;
};

/** Внутрипроцессный LRU только для готовых immutable WorldFieldChunk. */
export class WorldFieldChunkLru {
    readonly metrics: WorldFieldChunkLruMetrics = {
        entries: 0,
        bytes: 0,
        hits: 0,
        misses: 0,
        stores: 0,
        evictions: 0,
        invalidations: 0,
        rejected: 0,
    };

    private readonly _entries = new Map<string, WorldFieldChunkLruEntry>();
    private readonly _fingerprintKeys = new Map<string, Set<string>>();
    private _capacity = 0;
    private _byteCapacity = 0;

    constructor(config: Partial<WorldFieldChunkLruConfig> = {}) {
        this.configure(config);
    }

    get capacity() {
        return this._capacity;
    }

    get byteCapacity() {
        return this._byteCapacity;
    }

    configure(config: Partial<WorldFieldChunkLruConfig>) {
        if (config.capacity != null) {
            this._capacity = Math.max(0, Math.floor(Number(config.capacity) || 0));
        }
        if (config.byteCapacity != null) {
            this._byteCapacity = Math.max(0, Math.floor(Number(config.byteCapacity) || 0));
        }
        this._evictToLimits();
        return this;
    }

    has(cacheKey: string) {
        return this._entries.has(cacheKey);
    }

    peek(cacheKey: string) {
        return this._entries.get(cacheKey)?.chunk ?? null;
    }

    get(cacheKey: string) {
        const entry = this._entries.get(cacheKey);
        if (!entry) {
            this.metrics.misses += 1;
            return null;
        }
        this.metrics.hits += 1;
        this._entries.delete(cacheKey);
        this._entries.set(cacheKey, entry);
        return entry.chunk;
    }

    /** Возвращает cached chunk и одновременно передаёт владение вызывающему. */
    take(cacheKey: string) {
        const chunk = this.get(cacheKey);
        if (!chunk) return null;
        this._remove(cacheKey, false);
        return chunk;
    }

    set(
        cacheKey: string,
        generationFingerprint: string,
        chunk: WorldFieldChunk,
    ) {
        const bytes = Math.max(0, chunk.byteLength);
        if (this._capacity <= 0 || (this._byteCapacity > 0 && bytes > this._byteCapacity)) {
            this.metrics.rejected += 1;
            return false;
        }

        if (this._entries.has(cacheKey)) this._remove(cacheKey, false);
        const entry: WorldFieldChunkLruEntry = {
            cacheKey,
            generationFingerprint,
            chunk,
            bytes,
        };
        this._entries.set(cacheKey, entry);
        let keys = this._fingerprintKeys.get(generationFingerprint);
        if (!keys) {
            keys = new Set<string>();
            this._fingerprintKeys.set(generationFingerprint, keys);
        }
        keys.add(cacheKey);
        this.metrics.bytes += bytes;
        this.metrics.stores += 1;
        this._evictToLimits();
        this._syncSizeMetrics();
        return this._entries.has(cacheKey);
    }

    delete(cacheKey: string) {
        return this._remove(cacheKey, false) != null;
    }

    invalidateFingerprint(generationFingerprint: string) {
        const keys = this._fingerprintKeys.get(generationFingerprint);
        if (!keys || keys.size === 0) return 0;
        const targets = Array.from(keys);
        let removed = 0;
        targets.forEach(cacheKey => {
            if (this._remove(cacheKey, false)) removed += 1;
        });
        this.metrics.invalidations += removed;
        return removed;
    }

    clear(resetCounters = false) {
        this._entries.clear();
        this._fingerprintKeys.clear();
        this.metrics.entries = 0;
        this.metrics.bytes = 0;
        if (resetCounters) {
            this.metrics.hits = 0;
            this.metrics.misses = 0;
            this.metrics.stores = 0;
            this.metrics.evictions = 0;
            this.metrics.invalidations = 0;
            this.metrics.rejected = 0;
        }
    }

    private _evictToLimits() {
        while (
            this._entries.size > this._capacity
            || (this._byteCapacity > 0 && this.metrics.bytes > this._byteCapacity)
        ) {
            const oldest = this._entries.keys().next();
            if (oldest.done) break;
            this._remove(oldest.value, true);
        }
        this._syncSizeMetrics();
    }

    private _remove(cacheKey: string, eviction: boolean) {
        const entry = this._entries.get(cacheKey);
        if (!entry) return null;
        this._entries.delete(cacheKey);
        this.metrics.bytes = Math.max(0, this.metrics.bytes - entry.bytes);
        const keys = this._fingerprintKeys.get(entry.generationFingerprint);
        keys?.delete(cacheKey);
        if (keys?.size === 0) this._fingerprintKeys.delete(entry.generationFingerprint);
        if (eviction) this.metrics.evictions += 1;
        this._syncSizeMetrics();
        return entry;
    }

    private _syncSizeMetrics() {
        this.metrics.entries = this._entries.size;
    }
}
