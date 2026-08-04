import type { WorldFieldChunk } from "./WorldFieldChunk";
import type { WorldFieldChunkLru } from "./WorldFieldChunkLru";
import { createWorldFieldChunkCacheKey } from "./WorldFieldGenerationKey";
import {
    compareWorldFieldGenerationPriority,
    type WorldFieldGenerationPriorityContext,
} from "./WorldFieldGenerationQueue";
import type {
    WorldFieldPendingChunkCarry,
} from "./WorldFieldWindowCacheReuse";
import type { WorldFieldWindowCoord } from "./WorldFieldWindowReuse";

export type WorldFieldWindowPlanningDeparture = {
    readonly source: "published" | "pending";
    readonly chunkKey: string;
    readonly chunk: WorldFieldChunk;
    /**
     * Fingerprint владельца departing chunk. Null означает, что integration
     * может освободить запись, но не имеет права помещать её в content LRU.
     */
    readonly generationFingerprint: string | null;
};

export type WorldFieldWindowPlanningInput = WorldFieldGenerationPriorityContext & {
    readonly windowSize: number;
    readonly activeChunks: ReadonlyMap<string, WorldFieldChunk>;
    readonly activeGenerationFingerprint: string | null;
    readonly canRetainPublished: boolean;
    readonly generationFingerprint: string;
    readonly pendingCarry?: WorldFieldPendingChunkCarry | null;
    readonly lru: WorldFieldChunkLru;
    readonly getChunkKey: (chunkX: number, chunkZ: number) => string;
    /** Вызывается внутри bounded step, а не отдельным финальным проходом. */
    readonly onDepartingChunk?: (departure: WorldFieldWindowPlanningDeparture) => void;
};

export type WorldFieldWindowPlanningResult = {
    readonly centerChunkX: number;
    readonly centerChunkZ: number;
    readonly windowSize: number;
    /** Desired coordinates в точном generation-priority порядке. */
    readonly coords: readonly WorldFieldWindowCoord[];
    /** Готовая карта будущего окна; missing cells в неё пока не входят. */
    readonly chunks: Map<string, WorldFieldChunk>;
    /** Только exact published shell reuse, как в прежнем topology contract. */
    readonly retainedKeys: Set<string>;
    readonly desiredKeys: Set<string>;
    /** Только реальные generation misses, уже в priority порядке. */
    readonly missing: readonly WorldFieldWindowCoord[];
    /** Все non-retained desired cells: pending/LRU hits и misses. */
    readonly changedCoords: readonly WorldFieldWindowCoord[];
    readonly leaving: ReadonlyMap<string, WorldFieldChunk>;
    readonly pendingLeaving: ReadonlyMap<string, WorldFieldChunk>;
    readonly retained: number;
    readonly pendingReused: number;
    readonly cacheReused: number;
    readonly leavingCount: number;
    readonly pendingLeavingCount: number;
    /** Identity extrema для последующего bounded merge built chunks. */
    readonly localMinHeight: number;
    readonly localMaxHeight: number;
};

export type WorldFieldWindowPlanningPhase =
    | "coordinates"
    | "published_leaving"
    | "pending_leaving"
    | "done";

export type WorldFieldWindowPlanningStepResult = {
    /** Heap insert/pop или один inspected leaving record считаются одним item. */
    readonly processedItems: number;
    readonly emittedCoords: number;
    readonly done: boolean;
    readonly phase: WorldFieldWindowPlanningPhase;
};

type InternalPhase =
    | "collect_ring"
    | "emit_ring"
    | "published_leaving"
    | "pending_leaving"
    | "done";

function canonicalCoord(value: number) {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
}

function normalizePlanningWindowSize(value: number) {
    const numeric = Number(value);
    let next = Number.isFinite(numeric) ? Math.floor(numeric) : 3;
    next = Math.max(1, Math.min(97, next));
    if (next % 2 === 0) next = Math.min(97, next + 1);
    return next;
}

/** Маленький heap: максимум 8 * radius элементов, а не всё окно 97². */
class WorldFieldCoordMinHeap {
    private readonly _values: WorldFieldWindowCoord[] = [];
    private readonly _compare: (
        a: WorldFieldWindowCoord,
        b: WorldFieldWindowCoord,
    ) => number;

    constructor(compare: (a: WorldFieldWindowCoord, b: WorldFieldWindowCoord) => number) {
        this._compare = compare;
    }

    get size() {
        return this._values.length;
    }

    push(value: WorldFieldWindowCoord) {
        const values = this._values;
        values.push(value);
        let index = values.length - 1;
        while (index > 0) {
            const parent = Math.floor((index - 1) * 0.5);
            if (this._compare(values[parent], values[index]) <= 0) break;
            const swap = values[parent];
            values[parent] = values[index];
            values[index] = swap;
            index = parent;
        }
    }

    pop() {
        const values = this._values;
        if (values.length === 0) return null;
        const first = values[0];
        const tail = values.pop()!;
        if (values.length === 0) return first;
        values[0] = tail;
        let index = 0;
        while (true) {
            const left = index * 2 + 1;
            const right = left + 1;
            let smallest = index;
            if (left < values.length && this._compare(values[left], values[smallest]) < 0) {
                smallest = left;
            }
            if (right < values.length && this._compare(values[right], values[smallest]) < 0) {
                smallest = right;
            }
            if (smallest === index) break;
            const swap = values[index];
            values[index] = values[smallest];
            values[smallest] = swap;
            index = smallest;
        }
        return first;
    }
}

/**
 * Pure-data topology/cache planning job. Он не вызывает sampler/build и не
 * публикует runtime state. Input maps считаются immutable до `done`.
 *
 * Каждая операция кольцевого heap и каждый inspected leftover проходят через
 * `step`; поэтому даже окно 97×97 не создаёт один O(N) enumerate/sort spike.
 */
export class WorldFieldWindowPlanningJob {
    private readonly _input: WorldFieldWindowPlanningInput;
    private readonly _priority: WorldFieldGenerationPriorityContext;
    private readonly _radius: number;
    private readonly _totalCoords: number;
    private readonly _coords: WorldFieldWindowCoord[] = [];
    private readonly _chunks = new Map<string, WorldFieldChunk>();
    private readonly _retainedKeys = new Set<string>();
    private readonly _desiredKeys = new Set<string>();
    private readonly _missing: WorldFieldWindowCoord[] = [];
    private readonly _changedCoords: WorldFieldWindowCoord[] = [];
    private readonly _leaving = new Map<string, WorldFieldChunk>();
    private readonly _pendingLeaving = new Map<string, WorldFieldChunk>();
    private readonly _usedPendingKeys = new Set<string>();
    private readonly _ringHeap: WorldFieldCoordMinHeap;
    private readonly _publishedIterator: Iterator<[string, WorldFieldChunk]>;
    private readonly _pendingIterator: Iterator<[string, WorldFieldChunk]> | null;
    private _phase: InternalPhase = "collect_ring";
    private _ring = 0;
    private _ringCursor = 0;
    private _retained = 0;
    private _pendingReused = 0;
    private _cacheReused = 0;
    private _localMinHeight = Number.POSITIVE_INFINITY;
    private _localMaxHeight = Number.NEGATIVE_INFINITY;
    private _result: WorldFieldWindowPlanningResult | null = null;
    private _cancelled = false;

    constructor(input: WorldFieldWindowPlanningInput) {
        const centerChunkX = canonicalCoord(input.centerChunkX);
        const centerChunkZ = canonicalCoord(input.centerChunkZ);
        // Совпадает с canonical World Data Window limits, но pure planner не
        // импортирует project config и его GUI/runtime dependency graph.
        const windowSize = normalizePlanningWindowSize(input.windowSize);
        this._input = {
            ...input,
            centerChunkX,
            centerChunkZ,
            windowSize,
            velocityX: Number(input.velocityX) || 0,
            velocityZ: Number(input.velocityZ) || 0,
            generationFingerprint: String(input.generationFingerprint || ""),
        };
        this._priority = {
            centerChunkX,
            centerChunkZ,
            velocityX: this._input.velocityX,
            velocityZ: this._input.velocityZ,
        };
        this._radius = Math.floor(windowSize * 0.5);
        this._totalCoords = windowSize * windowSize;
        this._ringHeap = new WorldFieldCoordMinHeap(
            (a, b) => compareWorldFieldGenerationPriority(a, b, this._priority),
        );
        this._publishedIterator = input.activeChunks.entries();
        this._pendingIterator = input.pendingCarry?.chunks.entries() ?? null;
    }

    get done() {
        return this._phase === "done";
    }

    get cancelled() {
        return this._cancelled;
    }

    get phase(): WorldFieldWindowPlanningPhase {
        if (this._phase === "collect_ring" || this._phase === "emit_ring") {
            return "coordinates";
        }
        return this._phase;
    }

    get processedCoords() {
        return this._coords.length;
    }

    get totalCoords() {
        return this._totalCoords;
    }

    get result() {
        return this._result;
    }

    /**
     * Cancellation O(1): LRU reads ниже non-destructive, а input maps и
     * accumulated arrays остаются собственностью отменённого job и могут быть
     * освобождены GC без cleanup-прохода.
     */
    cancel() {
        if (this.done) return false;
        this._cancelled = true;
        this._phase = "done";
        this._result = null;
        return true;
    }

    /**
     * `shouldYield` проверяется перед каждой bounded operation. Это позволяет
     * владельцу остановить planning по deadline без зависимости job от clock API.
     */
    step(
        maxItems: number,
        shouldYield: (() => boolean) | null = null,
    ): WorldFieldWindowPlanningStepResult {
        const numericLimit = Number(maxItems);
        const limit = Number.isFinite(numericLimit)
            ? Math.max(0, Math.floor(numericLimit))
            : Number.MAX_SAFE_INTEGER;
        let processedItems = 0;
        let emittedCoords = 0;

        while (!this.done && processedItems < limit) {
            if (shouldYield?.()) break;
            switch (this._phase) {
                case "collect_ring":
                    this._collectOneRingCoord();
                    processedItems += 1;
                    break;
                case "emit_ring":
                    this._emitOneRingCoord();
                    processedItems += 1;
                    emittedCoords += 1;
                    break;
                case "published_leaving":
                    this._inspectOnePublishedChunk();
                    processedItems += 1;
                    break;
                case "pending_leaving":
                    this._inspectOnePendingChunk();
                    processedItems += 1;
                    break;
            }
        }

        return {
            processedItems,
            emittedCoords,
            done: this.done,
            phase: this.phase,
        };
    }

    private _collectOneRingCoord() {
        const coord = this._nextRingCoord();
        this._ringHeap.push(coord);
        this._ringCursor += 1;
        const ringSize = this._ring === 0 ? 1 : this._ring * 8;
        if (this._ringCursor >= ringSize) this._phase = "emit_ring";
    }

    private _emitOneRingCoord() {
        const coord = this._ringHeap.pop();
        if (!coord) throw new Error("WorldField planning ring heap unexpectedly empty");
        this._classifyDesiredCoord(coord);
        if (this._ringHeap.size > 0) return;
        if (this._ring < this._radius) {
            this._ring += 1;
            this._ringCursor = 0;
            this._phase = "collect_ring";
        } else {
            this._phase = "published_leaving";
        }
    }

    private _nextRingCoord(): WorldFieldWindowCoord {
        const centerX = this._priority.centerChunkX;
        const centerZ = this._priority.centerChunkZ;
        const ring = this._ring;
        if (ring === 0) return { chunkX: centerX, chunkZ: centerZ };

        const cursor = this._ringCursor;
        const topCount = ring * 2 + 1;
        const rightCount = ring * 2;
        const bottomCount = ring * 2;
        if (cursor < topCount) {
            return {
                chunkX: centerX - ring + cursor,
                chunkZ: centerZ - ring,
            };
        }
        if (cursor < topCount + rightCount) {
            const offset = cursor - topCount;
            return {
                chunkX: centerX + ring,
                chunkZ: centerZ - ring + 1 + offset,
            };
        }
        if (cursor < topCount + rightCount + bottomCount) {
            const offset = cursor - topCount - rightCount;
            return {
                chunkX: centerX + ring - 1 - offset,
                chunkZ: centerZ + ring,
            };
        }
        const offset = cursor - topCount - rightCount - bottomCount;
        return {
            chunkX: centerX - ring,
            chunkZ: centerZ + ring - 1 - offset,
        };
    }

    private _classifyDesiredCoord(coord: WorldFieldWindowCoord) {
        const chunkKey = this._input.getChunkKey(coord.chunkX, coord.chunkZ);
        if (this._desiredKeys.has(chunkKey)) return;
        this._coords.push(coord);
        this._desiredKeys.add(chunkKey);

        const active = this._input.canRetainPublished
            ? this._input.activeChunks.get(chunkKey) ?? null
            : null;
        if (active) {
            this._chunks.set(chunkKey, active);
            this._includeChunkExtrema(active);
            this._retainedKeys.add(chunkKey);
            this._retained += 1;
            return;
        }

        this._changedCoords.push(coord);
        const pending = this._input.pendingCarry;
        const carried = pending?.generationFingerprint === this._input.generationFingerprint
            ? pending.chunks.get(chunkKey) ?? null
            : null;
        if (carried) {
            this._chunks.set(chunkKey, carried);
            this._includeChunkExtrema(carried);
            this._usedPendingKeys.add(chunkKey);
            this._pendingReused += 1;
            return;
        }

        // Non-destructive get делает far-request cancellation O(1). Immutable
        // cached chunk может временно одновременно находиться в LRU и будущем
        // window; eviction удаляет только cache reference, не active data.
        const cached = this._input.lru.get(createWorldFieldChunkCacheKey(
            this._input.generationFingerprint,
            coord.chunkX,
            coord.chunkZ,
        ));
        if (cached) {
            this._chunks.set(chunkKey, cached);
            this._includeChunkExtrema(cached);
            this._cacheReused += 1;
            return;
        }
        this._missing.push(coord);
    }

    private _inspectOnePublishedChunk() {
        const next = this._publishedIterator.next();
        if (next.done) {
            this._phase = "pending_leaving";
            return;
        }
        const [chunkKey, chunk] = next.value;
        if (this._retainedKeys.has(chunkKey) && this._chunks.get(chunkKey) === chunk) return;
        this._leaving.set(chunkKey, chunk);
        this._input.onDepartingChunk?.({
            source: "published",
            chunkKey,
            chunk,
            generationFingerprint: this._input.activeGenerationFingerprint,
        });
    }

    private _inspectOnePendingChunk() {
        if (!this._pendingIterator) {
            this._finish();
            return;
        }
        const next = this._pendingIterator.next();
        if (next.done) {
            this._finish();
            return;
        }
        const [chunkKey, chunk] = next.value;
        if (this._usedPendingKeys.has(chunkKey) && this._chunks.get(chunkKey) === chunk) return;
        // Один и тот же immutable chunk иногда присутствует и в published, и в
        // superseded pending shell. Его departure уже решён published-проходом.
        if (this._input.activeChunks.get(chunkKey) === chunk) return;
        this._pendingLeaving.set(chunkKey, chunk);
        this._input.onDepartingChunk?.({
            source: "pending",
            chunkKey,
            chunk,
            generationFingerprint: this._input.pendingCarry?.generationFingerprint ?? null,
        });
    }

    private _finish() {
        this._phase = "done";
        this._result = {
            centerChunkX: this._priority.centerChunkX,
            centerChunkZ: this._priority.centerChunkZ,
            windowSize: this._input.windowSize,
            coords: this._coords,
            chunks: this._chunks,
            retainedKeys: this._retainedKeys,
            desiredKeys: this._desiredKeys,
            missing: this._missing,
            changedCoords: this._changedCoords,
            leaving: this._leaving,
            pendingLeaving: this._pendingLeaving,
            retained: this._retained,
            pendingReused: this._pendingReused,
            cacheReused: this._cacheReused,
            leavingCount: this._leaving.size,
            pendingLeavingCount: this._pendingLeaving.size,
            localMinHeight: this._localMinHeight,
            localMaxHeight: this._localMaxHeight,
        };
    }

    private _includeChunkExtrema(chunk: WorldFieldChunk) {
        this._localMinHeight = Math.min(this._localMinHeight, chunk.minHeight);
        this._localMaxHeight = Math.max(this._localMaxHeight, chunk.maxHeight);
    }
}
