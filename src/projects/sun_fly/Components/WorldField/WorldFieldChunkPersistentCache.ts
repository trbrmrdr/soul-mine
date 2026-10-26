import { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkChannel } from "./WorldFieldChunkChannels";
import {
    packWorldFieldChunkChannelBuffer,
    type WorldFieldChunkWorkerChannelLayout,
} from "./WorldFieldChunkWorkerProtocol";

/**
 * Третий уровень кэша чанков под in-memory LRU (CHUNK_SYSTEM, этап 4.2/3):
 * IndexedDB, opt-in, никогда не источник правды.
 *
 * Owner живёт только пока `generation.persistent_cache.enabled`; выключенный
 * owner не создаётся и соединения не открывает. Все операции асинхронны и
 * идут вне render-frame: lookups — одной readonly-транзакцией на пачку,
 * put — readwrite-пачками из macrotask, eviction — по `touched` до бюджета.
 * Очередь генерации (владелец порядка) только спрашивает `lookup` и читает
 * `drain`; публикацией по-прежнему владеет `WorldField`.
 */

export const WORLD_FIELD_PERSISTENT_CACHE_DB = "sunfly-worldfield-chunks";
const DB_VERSION = 1;
const STORE_CHUNKS = "chunks";
const STORE_META = "meta";
const META_KEY = "stats";
const PUT_BATCH = 128;
const EVICT_BATCH = 256;
/** Повторная запись `touched` не чаще, чем раз в минуту на чанк. */
const TOUCH_INTERVAL_MS = 60_000;

export type WorldFieldChunkPersistentRecord = {
    readonly cacheKey: string;
    readonly fingerprint: string;
    readonly chunkKey: string;
    readonly chunkX: number;
    readonly chunkZ: number;
    readonly centerX: number;
    readonly centerZ: number;
    readonly size: number;
    readonly resolution: number;
    readonly px: number;
    readonly minHeight: number;
    readonly maxHeight: number;
    readonly channels: readonly WorldFieldChunkWorkerChannelLayout[];
    readonly buffer: ArrayBuffer;
    readonly bytes: number;
    touched: number;
};

export type WorldFieldChunkPersistentLookupResult = {
    readonly cacheKey: string;
    readonly fingerprint: string;
    /** `null` — промах. */
    readonly record: WorldFieldChunkPersistentRecord | null;
};

export type WorldFieldChunkPersistentCacheMetrics = {
    hits: number;
    misses: number;
    puts: number;
    evictions: number;
    invalidations: number;
    errors: number;
    /** Байты и записи по meta-записи базы (после open) или по накоплению. */
    bytes: number;
    count: number;
    pendingLookups: number;
    pendingPuts: number;
    readyResults: number;
    lastLookupMs: number;
    lastPutMs: number;
};

type PendingLookup = { readonly cacheKey: string; readonly fingerprint: string };

export class WorldFieldChunkPersistentCache {
    readonly metrics: WorldFieldChunkPersistentCacheMetrics = {
        hits: 0,
        misses: 0,
        puts: 0,
        evictions: 0,
        invalidations: 0,
        errors: 0,
        bytes: 0,
        count: 0,
        pendingLookups: 0,
        pendingPuts: 0,
        readyResults: 0,
        lastLookupMs: 0,
        lastPutMs: 0,
    };

    private _db: IDBDatabase | null = null;
    private _opening = false;
    private _disposed = false;
    private _unavailableReason: string | null = null;
    private _maxBytes: number;
    private _lookupBatch: PendingLookup[] = [];
    private readonly _lookupInFlight = new Set<string>();
    private readonly _results: WorldFieldChunkPersistentLookupResult[] = [];
    private _resultCursor = 0;
    private _putQueue: WorldFieldChunkPersistentRecord[] = [];
    private _putScheduled = false;
    private _putBusy = false;
    private _evictScheduled = false;
    private _evictBusy = false;
    private _statsDirty = false;
    // Скользящее окно hit-rate, как у in-memory LRU.
    private readonly _recent = new Uint8Array(256);
    private _recentIndex = 0;
    private _recentCount = 0;
    private _recentHits = 0;

    constructor(config: { readonly maxBytes: number }) {
        this._maxBytes = Math.max(0, Math.floor(Number(config.maxBytes) || 0));
        this._open();
    }

    get available() {
        return this._db !== null && !this._disposed;
    }

    get opening() {
        return this._opening;
    }

    get unavailableReason() {
        return this._unavailableReason;
    }

    get maxBytes() {
        return this._maxBytes;
    }

    get recentHitRate() {
        return this._recentCount > 0 ? this._recentHits / this._recentCount : 0;
    }

    get recentLookupCount() {
        return this._recentCount;
    }

    get lookupInFlight() {
        return this._lookupInFlight.size;
    }

    get readyResults() {
        return this._results.length - this._resultCursor;
    }

    configure(config: { readonly maxBytes: number }) {
        const next = Math.max(0, Math.floor(Number(config.maxBytes) || 0));
        if (next === this._maxBytes) return;
        this._maxBytes = next;
        this._scheduleEviction();
    }

    isLookupInFlight(cacheKey: string) {
        return this._lookupInFlight.has(cacheKey);
    }

    /** Ставит ключ в пачку; `flushLookups()` отправляет одну readonly-транзакцию. */
    lookup(cacheKey: string, fingerprint: string) {
        if (!this.available || this._lookupInFlight.has(cacheKey)) return false;
        this._lookupInFlight.add(cacheKey);
        this._lookupBatch.push({ cacheKey, fingerprint });
        this.metrics.pendingLookups = this._lookupInFlight.size;
        return true;
    }

    flushLookups() {
        const db = this._db;
        if (!db || this._lookupBatch.length === 0) return 0;
        const batch = this._lookupBatch;
        this._lookupBatch = [];
        const startedAt = performance.now();
        try {
            const tx = db.transaction(STORE_CHUNKS, "readonly");
            const store = tx.objectStore(STORE_CHUNKS);
            for (const item of batch) {
                const request = store.get(item.cacheKey);
                request.onsuccess = () => {
                    const record = (request.result as WorldFieldChunkPersistentRecord | undefined) ?? null;
                    this._resolveLookup(item, record && record.fingerprint === item.fingerprint ? record : null);
                };
                request.onerror = () => {
                    this.metrics.errors += 1;
                    this._resolveLookup(item, null);
                };
            }
            tx.oncomplete = () => {
                this.metrics.lastLookupMs = performance.now() - startedAt;
            };
            tx.onerror = () => this._fail(`lookup transaction failed: ${String(tx.error?.message ?? "")}`);
        } catch (error) {
            this._fail(`lookup failed: ${error instanceof Error ? error.message : String(error)}`);
            for (const item of batch) this._resolveLookup(item, null);
        }
        return batch.length;
    }

    /** Отдаёт до `max` результатов lookup в порядке поступления. */
    drain(max: number, visitor: (result: WorldFieldChunkPersistentLookupResult) => void) {
        const limit = Math.max(0, Math.floor(Number(max) || 0));
        let drained = 0;
        while (drained < limit && this._resultCursor < this._results.length) {
            const result = this._results[this._resultCursor++];
            drained += 1;
            visitor(result);
        }
        if (this._resultCursor >= this._results.length) {
            this._results.length = 0;
            this._resultCursor = 0;
        }
        this.metrics.readyResults = this.readyResults;
        return drained;
    }

    /** Восстанавливает immutable chunk из записи без копирования буфера. */
    static unpackRecord(record: WorldFieldChunkPersistentRecord, revision: number): WorldFieldChunk | null {
        const packed = new Float32Array(record.buffer);
        let heights: Float32Array | null = null;
        const extra: WorldFieldChunkChannel[] = [];
        for (const layout of record.channels) {
            if (layout.offset < 0 || layout.offset + layout.length > packed.length) return null;
            const values = packed.subarray(layout.offset, layout.offset + layout.length);
            if (layout.id === "height") heights = values;
            else extra.push({ id: layout.id, resolution: layout.resolution, values });
        }
        if (!heights) return null;
        return new WorldFieldChunk({
            key: record.chunkKey,
            chunkX: record.chunkX,
            chunkZ: record.chunkZ,
            centerX: record.centerX,
            centerZ: record.centerZ,
            size: record.size,
            resolution: record.resolution,
            px: record.px,
            heights,
            channels: extra,
            minHeight: record.minHeight,
            maxHeight: record.maxHeight,
            revision,
        });
    }

    /** Ставит готовый chunk в очередь записи; запись идёт пачками вне кадра. */
    put(cacheKey: string, fingerprint: string, chunk: WorldFieldChunk) {
        if (!this.available) return false;
        const packed = packWorldFieldChunkChannelBuffer(chunk.channels);
        this._putQueue.push({
            cacheKey,
            fingerprint,
            chunkKey: chunk.key,
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            resolution: chunk.resolution,
            px: chunk.px,
            minHeight: chunk.minHeight,
            maxHeight: chunk.maxHeight,
            channels: packed.layouts,
            buffer: packed.buffer,
            bytes: packed.buffer.byteLength,
            touched: Date.now(),
        });
        this.metrics.pendingPuts = this._putQueue.length;
        this._schedulePut();
        return true;
    }

    /** Удаляет все записи указанного fingerprint (bounded batches, async). */
    invalidateFingerprint(fingerprint: string) {
        const db = this._db;
        if (!db) return;
        try {
            const tx = db.transaction([STORE_CHUNKS, STORE_META], "readwrite");
            const store = tx.objectStore(STORE_CHUNKS);
            const cursorRequest = store.index("fingerprint").openCursor(IDBKeyRange.only(fingerprint));
            let removed = 0;
            cursorRequest.onsuccess = () => {
                const cursor = cursorRequest.result;
                if (!cursor) return;
                const record = cursor.value as WorldFieldChunkPersistentRecord;
                this._accountRemove(record);
                removed += 1;
                cursor.delete();
                cursor.continue();
            };
            tx.oncomplete = () => {
                this.metrics.invalidations += removed;
                this._writeStats();
            };
            tx.onerror = () => this._fail(`invalidate failed: ${String(tx.error?.message ?? "")}`);
        } catch (error) {
            this._fail(`invalidate failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /** Полная очистка базы (кнопка владельца). */
    clear() {
        const db = this._db;
        this._putQueue = [];
        this.metrics.pendingPuts = 0;
        if (!db) return;
        try {
            const tx = db.transaction([STORE_CHUNKS, STORE_META], "readwrite");
            tx.objectStore(STORE_CHUNKS).clear();
            this.metrics.bytes = 0;
            this.metrics.count = 0;
            tx.objectStore(STORE_META).put({ key: META_KEY, bytes: 0, count: 0 });
            tx.onerror = () => this._fail(`clear failed: ${String(tx.error?.message ?? "")}`);
        } catch (error) {
            this._fail(`clear failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    dispose() {
        this._disposed = true;
        const db = this._db;
        this._db = null;
        this._putQueue = [];
        this._lookupBatch = [];
        this._lookupInFlight.clear();
        this._results.length = 0;
        this._resultCursor = 0;
        this.metrics.pendingLookups = 0;
        this.metrics.pendingPuts = 0;
        this.metrics.readyResults = 0;
        db?.close();
    }

    private _open() {
        if (typeof indexedDB === "undefined") {
            this._unavailableReason = "IndexedDB недоступен";
            return;
        }
        this._opening = true;
        let request: IDBOpenDBRequest;
        try {
            request = indexedDB.open(WORLD_FIELD_PERSISTENT_CACHE_DB, DB_VERSION);
        } catch (error) {
            this._opening = false;
            this._unavailableReason = error instanceof Error ? error.message : String(error);
            return;
        }
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
                const store = db.createObjectStore(STORE_CHUNKS, { keyPath: "cacheKey" });
                store.createIndex("fingerprint", "fingerprint", { unique: false });
                store.createIndex("touched", "touched", { unique: false });
            }
            if (!db.objectStoreNames.contains(STORE_META)) {
                db.createObjectStore(STORE_META, { keyPath: "key" });
            }
        };
        request.onsuccess = () => {
            this._opening = false;
            if (this._disposed) {
                request.result.close();
                return;
            }
            this._db = request.result;
            this._db.onversionchange = () => this._fail("database version changed elsewhere");
            this._readStats();
            if (this._putQueue.length > 0) this._schedulePut();
        };
        request.onerror = () => {
            this._opening = false;
            this._unavailableReason = `open failed: ${String(request.error?.message ?? "")}`;
            this.metrics.errors += 1;
        };
        request.onblocked = () => {
            this._unavailableReason = "open blocked";
        };
    }

    private _readStats() {
        const db = this._db;
        if (!db) return;
        try {
            const tx = db.transaction(STORE_META, "readonly");
            const request = tx.objectStore(STORE_META).get(META_KEY);
            request.onsuccess = () => {
                const stats = request.result as { bytes?: number; count?: number } | undefined;
                if (stats) {
                    this.metrics.bytes = Math.max(0, Number(stats.bytes) || 0);
                    this.metrics.count = Math.max(0, Number(stats.count) || 0);
                    this._scheduleEviction();
                } else {
                    this._recount();
                }
            };
        } catch {
            this._recount();
        }
    }

    /** Нет meta-записи (старая/повреждённая база): один асинхронный проход по курсору. */
    private _recount() {
        const db = this._db;
        if (!db) return;
        try {
            const tx = db.transaction(STORE_CHUNKS, "readonly");
            const cursorRequest = tx.objectStore(STORE_CHUNKS).openCursor();
            let bytes = 0;
            let count = 0;
            cursorRequest.onsuccess = () => {
                const cursor = cursorRequest.result;
                if (!cursor) return;
                const record = cursor.value as WorldFieldChunkPersistentRecord;
                bytes += Math.max(0, Number(record.bytes) || 0);
                count += 1;
                cursor.continue();
            };
            tx.oncomplete = () => {
                this.metrics.bytes = bytes;
                this.metrics.count = count;
                this._statsDirty = true;
                this._writeStats();
                this._scheduleEviction();
            };
        } catch (error) {
            this._fail(`recount failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private _resolveLookup(item: PendingLookup, record: WorldFieldChunkPersistentRecord | null) {
        if (!this._lookupInFlight.delete(item.cacheKey)) return;
        this.metrics.pendingLookups = this._lookupInFlight.size;
        const hit = record !== null;
        if (hit) {
            this.metrics.hits += 1;
            const now = Date.now();
            if (now - (Number(record!.touched) || 0) > TOUCH_INTERVAL_MS) {
                record!.touched = now;
                this._putQueue.push(record!);
                this.metrics.pendingPuts = this._putQueue.length;
                this._schedulePut();
            }
        } else {
            this.metrics.misses += 1;
        }
        this._recordRecent(hit);
        this._results.push({ cacheKey: item.cacheKey, fingerprint: item.fingerprint, record });
        this.metrics.readyResults = this.readyResults;
    }

    private _recordRecent(hit: boolean) {
        const size = this._recent.length;
        if (this._recentCount >= size) {
            this._recentHits -= this._recent[this._recentIndex];
        } else {
            this._recentCount += 1;
        }
        this._recent[this._recentIndex] = hit ? 1 : 0;
        if (hit) this._recentHits += 1;
        this._recentIndex = (this._recentIndex + 1) % size;
    }

    private _schedulePut() {
        if (this._putScheduled || this._putBusy || !this._db) return;
        this._putScheduled = true;
        // Macrotask: запись никогда не идёт из render-frame scheduler-step.
        setTimeout(() => {
            this._putScheduled = false;
            this._flushPuts();
        }, 0);
    }

    private _flushPuts() {
        const db = this._db;
        if (!db || this._putBusy || this._putQueue.length === 0) return;
        const batch = this._putQueue.splice(0, PUT_BATCH);
        this.metrics.pendingPuts = this._putQueue.length;
        this._putBusy = true;
        const startedAt = performance.now();
        try {
            const tx = db.transaction([STORE_CHUNKS, STORE_META], "readwrite");
            const store = tx.objectStore(STORE_CHUNKS);
            for (const record of batch) {
                // Повторная запись того же ключа (touch или rebuild после
                // eviction LRU) не должна дважды считать байты.
                const existing = store.get(record.cacheKey);
                existing.onsuccess = () => {
                    const previous = existing.result as WorldFieldChunkPersistentRecord | undefined;
                    if (previous) this._accountRemove(previous);
                    this._accountAdd(record);
                    store.put(record);
                };
            }
            tx.oncomplete = () => {
                this._putBusy = false;
                this.metrics.puts += batch.length;
                this.metrics.lastPutMs = performance.now() - startedAt;
                this._writeStats();
                if (this._putQueue.length > 0) this._schedulePut();
                this._scheduleEviction();
            };
            tx.onerror = () => {
                this._putBusy = false;
                this._fail(`put failed: ${String(tx.error?.message ?? "")}`);
            };
        } catch (error) {
            this._putBusy = false;
            this._fail(`put failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private _scheduleEviction() {
        if (this._evictScheduled || this._evictBusy || !this._db) return;
        if (this._maxBytes <= 0 || this.metrics.bytes <= this._maxBytes) return;
        this._evictScheduled = true;
        setTimeout(() => {
            this._evictScheduled = false;
            this._evict();
        }, 0);
    }

    /** Удаляет least-recently-touched записи, пока база не войдёт в бюджет. */
    private _evict() {
        const db = this._db;
        if (!db || this._evictBusy) return;
        if (this._maxBytes <= 0 || this.metrics.bytes <= this._maxBytes) return;
        this._evictBusy = true;
        const target = this._maxBytes * 0.9;
        let removed = 0;
        try {
            const tx = db.transaction([STORE_CHUNKS, STORE_META], "readwrite");
            const cursorRequest = tx.objectStore(STORE_CHUNKS).index("touched").openCursor();
            cursorRequest.onsuccess = () => {
                const cursor = cursorRequest.result;
                if (!cursor || removed >= EVICT_BATCH || this.metrics.bytes <= target) return;
                const record = cursor.value as WorldFieldChunkPersistentRecord;
                this._accountRemove(record);
                removed += 1;
                cursor.delete();
                cursor.continue();
            };
            tx.oncomplete = () => {
                this._evictBusy = false;
                this.metrics.evictions += removed;
                this._writeStats();
                if (this.metrics.bytes > this._maxBytes) this._scheduleEviction();
            };
            tx.onerror = () => {
                this._evictBusy = false;
                this._fail(`evict failed: ${String(tx.error?.message ?? "")}`);
            };
        } catch (error) {
            this._evictBusy = false;
            this._fail(`evict failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private _accountAdd(record: WorldFieldChunkPersistentRecord) {
        this.metrics.bytes += Math.max(0, Number(record.bytes) || 0);
        this.metrics.count += 1;
        this._statsDirty = true;
    }

    private _accountRemove(record: WorldFieldChunkPersistentRecord) {
        this.metrics.bytes = Math.max(0, this.metrics.bytes - Math.max(0, Number(record.bytes) || 0));
        this.metrics.count = Math.max(0, this.metrics.count - 1);
        this._statsDirty = true;
    }

    private _writeStats() {
        const db = this._db;
        if (!db || !this._statsDirty) return;
        this._statsDirty = false;
        try {
            const tx = db.transaction(STORE_META, "readwrite");
            tx.objectStore(STORE_META).put({
                key: META_KEY,
                bytes: this.metrics.bytes,
                count: this.metrics.count,
            });
        } catch {
            this.metrics.errors += 1;
        }
    }

    private _fail(reason: string) {
        this.metrics.errors += 1;
        this._unavailableReason = reason;
        const db = this._db;
        this._db = null;
        this._putQueue = [];
        this._lookupBatch = [];
        // Незавершённые lookups резолвятся промахом: очередь продолжит обычным путём.
        const pending = Array.from(this._lookupInFlight);
        this._lookupInFlight.clear();
        for (const cacheKey of pending) {
            this._results.push({ cacheKey, fingerprint: "", record: null });
        }
        this.metrics.pendingLookups = 0;
        this.metrics.pendingPuts = 0;
        this.metrics.readyResults = this.readyResults;
        db?.close();
    }
}
