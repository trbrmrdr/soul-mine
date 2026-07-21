import { Vector3 } from "three";

import type { SpaceFieldDebugOwner, SpaceFieldDebugVector } from "./SpaceFieldContracts";

type FocusHistoryVector = {
    key: string;
    color: string;
    radius: number;
    vector: Vector3;
    owner?: SpaceFieldDebugOwner;
};

type FocusHistoryEntry = {
    sector_x: number;
    sector_y: number;
    sector_z: number;
    layer_a: number;
    layer_b: number;
    touched_at: number;
    hero_vectors: FocusHistoryVector[];
};

export type FieldFocusVectorHistoryEntry = {
    sector_x: number;
    sector_y: number;
    sector_z: number;
    strength: number;
    hero_vectors: FocusHistoryVector[];
};

export type FieldFocusSurfaceHistoryEntry = {
    sector_x: number;
    sector_z: number;
    layer_index: number;
    strength: number;
};

export type FieldFocusHistoryDiagnostics = {
    entries: number;
    vectors: number;
    max_entries: number;
    max_vectors_per_entry: number;
    visited_entries: number;
    visited_entries_total: number;
    visited_vectors: number;
    visited_vectors_total: number;
    entry_overflow: number;
    vector_overflow: number;
    dropped_entries: number;
    dropped_vectors: number;
    expired_entries: number;
    updates: number;
};

export class FieldFocusHistoryVolume {
    private readonly _diagnostics: FieldFocusHistoryDiagnostics = {
        entries: 0,
        vectors: 0,
        max_entries: 0,
        max_vectors_per_entry: 0,
        visited_entries: 0,
        visited_entries_total: 0,
        visited_vectors: 0,
        visited_vectors_total: 0,
        entry_overflow: 0,
        vector_overflow: 0,
        dropped_entries: 0,
        dropped_vectors: 0,
        expired_entries: 0,
        updates: 0,
    };
    readonly diagnostics: Readonly<FieldFocusHistoryDiagnostics> = this._diagnostics;

    private readonly _entries = new Map<string, FocusHistoryEntry>();
    private readonly _vectorResult: FieldFocusVectorHistoryEntry[] = [];
    private readonly _vectorResultPool: FieldFocusVectorHistoryEntry[] = [];
    private readonly _surfaceResult: FieldFocusSurfaceHistoryEntry[] = [];
    private readonly _surfaceResultPool: FieldFocusSurfaceHistoryEntry[] = [];
    private readonly _surfaceResultIndex = new Map<string, number>();
    private _storedVectorCount = 0;

    clear() {
        this._entries.clear();
        this._storedVectorCount = 0;
        this._diagnostics.entries = 0;
        this._diagnostics.vectors = 0;
        this._diagnostics.visited_entries = 0;
        this._diagnostics.visited_vectors = 0;
        this._diagnostics.entry_overflow = 0;
        this._diagnostics.vector_overflow = 0;
    }

    update(args: {
        enabled: boolean;
        time: number;
        fade_t: number;
        sector_x: number;
        sector_y: number;
        sector_z: number;
        layer_a: number;
        layer_b: number;
        hero_vectors: SpaceFieldDebugVector[];
        max_entries: number;
        max_vectors: number;
    }) {
        this._diagnostics.updates++;
        this._diagnostics.visited_entries = 0;
        this._diagnostics.visited_vectors = 0;
        this._diagnostics.entry_overflow = 0;
        this._diagnostics.vector_overflow = 0;
        this._diagnostics.max_entries = Math.max(1, Math.floor(Number(args.max_entries) || 1));
        this._diagnostics.max_vectors_per_entry = Math.max(1, Math.floor(Number(args.max_vectors) || 1));
        if (!args.enabled) {
            this.clear();
            return;
        }

        const fadeT = Math.max(0, Number(args.fade_t) || 0);
        const safeTime = Number.isFinite(args.time) ? args.time : 0;
        const key = this._getKey(args.sector_x, args.sector_y, args.sector_z);
        const maxEntries = this._diagnostics.max_entries;
        const maxVectors = this._diagnostics.max_vectors_per_entry;
        let current = this._entries.get(key);
        if (!current) {
            current = {
                sector_x: args.sector_x,
                sector_y: args.sector_y,
                sector_z: args.sector_z,
                layer_a: args.layer_a,
                layer_b: args.layer_b,
                touched_at: safeTime,
                hero_vectors: [],
            };
            this._entries.set(key, current);
        }
        current.sector_x = args.sector_x;
        current.sector_y = args.sector_y;
        current.sector_z = args.sector_z;
        current.layer_a = args.layer_a;
        current.layer_b = args.layer_b;
        current.touched_at = safeTime;
        const previousVectorCount = current.hero_vectors.length;
        const droppedVectors = this._copyVectors(current.hero_vectors, args.hero_vectors, maxVectors);
        this._storedVectorCount += current.hero_vectors.length - previousVectorCount;
        this._diagnostics.vector_overflow = droppedVectors;
        this._diagnostics.dropped_vectors += droppedVectors;

        if (fadeT <= 0) {
            const current = this._entries.get(key);
            this._entries.clear();
            if (current) this._entries.set(key, current);
            this._storedVectorCount = current?.hero_vectors.length ?? 0;
            this._syncCurrentCounts();
            return;
        }

        this._entries.forEach((entry, entryKey) => {
            this._visitEntry();
            if (entry.hero_vectors.length > maxVectors) {
                const overflow = entry.hero_vectors.length - maxVectors;
                entry.hero_vectors.length = maxVectors;
                this._storedVectorCount -= overflow;
                this._diagnostics.vector_overflow += overflow;
                this._diagnostics.dropped_vectors += overflow;
            }
            if (safeTime - entry.touched_at > fadeT) {
                this._entries.delete(entryKey);
                this._storedVectorCount -= entry.hero_vectors.length;
                this._diagnostics.expired_entries++;
            }
        });
        const droppedEntries = this._trimToEntryLimit(maxEntries);
        this._diagnostics.entry_overflow = droppedEntries;
        this._diagnostics.dropped_entries += droppedEntries;
        this._syncCurrentCounts();
    }

    getVectorEntries(time: number, fade_t: number) {
        const safeTime = Number.isFinite(time) ? time : 0;
        const fadeT = Math.max(0.0001, Number(fade_t) || 0.0001);
        this._vectorResult.length = 0;
        let resultIndex = 0;

        this._entries.forEach((entry) => {
            this._visitEntry();
            const strength = Math.max(0, 1 - (safeTime - entry.touched_at) / fadeT);
            if (strength <= 0) return;
            let result = this._vectorResultPool[resultIndex];
            if (!result) {
                result = {
                    sector_x: 0,
                    sector_y: 0,
                    sector_z: 0,
                    strength: 0,
                    hero_vectors: [],
                };
                this._vectorResultPool.push(result);
            }
            result.sector_x = entry.sector_x;
            result.sector_y = entry.sector_y;
            result.sector_z = entry.sector_z;
            result.strength = strength;
            result.hero_vectors = entry.hero_vectors;
            this._vectorResult.push(result);
            resultIndex++;
        });

        return this._vectorResult;
    }

    getSurfaceEntries(time: number, fade_t: number) {
        const safeTime = Number.isFinite(time) ? time : 0;
        const fadeT = Math.max(0.0001, Number(fade_t) || 0.0001);
        this._surfaceResult.length = 0;
        this._surfaceResultIndex.clear();

        this._entries.forEach((entry) => {
            this._visitEntry();
            const strength = Math.max(0, 1 - (safeTime - entry.touched_at) / fadeT);
            if (strength <= 0) return;
            this._upsertSurfaceEntry(entry.sector_x, entry.sector_z, entry.layer_a, strength);
            this._upsertSurfaceEntry(entry.sector_x, entry.sector_z, entry.layer_b, strength);
        });

        return this._surfaceResult;
    }

    private _upsertSurfaceEntry(
        sectorX: number,
        sectorZ: number,
        layerIndex: number,
        strength: number,
    ) {
        const key = `${sectorX}|${sectorZ}|${layerIndex}`;
        const previousIndex = this._surfaceResultIndex.get(key);
        if (previousIndex != null) {
            const previous = this._surfaceResult[previousIndex];
            if (strength > previous.strength) previous.strength = strength;
            return;
        }
        const resultIndex = this._surfaceResult.length;
        let result = this._surfaceResultPool[resultIndex];
        if (!result) {
            result = { sector_x: 0, sector_z: 0, layer_index: 0, strength: 0 };
            this._surfaceResultPool.push(result);
        }
        result.sector_x = sectorX;
        result.sector_z = sectorZ;
        result.layer_index = layerIndex;
        result.strength = strength;
        this._surfaceResult.push(result);
        this._surfaceResultIndex.set(key, resultIndex);
    }

    private _copyVectors(target: FocusHistoryVector[], source: SpaceFieldDebugVector[], maxVectors: number) {
        let count = 0;
        let dropped = 0;
        for (const entry of source) {
            this._visitVector();
            if (entry.vector.lengthSq() <= 0.0000001) continue;
            if (count >= maxVectors) {
                dropped++;
                continue;
            }
            let copy = target[count];
            if (!copy) {
                copy = {
                    key: "",
                    color: "#ffffff",
                    radius: 0,
                    vector: new Vector3(),
                };
                target.push(copy);
            }
            copy.key = entry.key;
            copy.color = entry.color;
            copy.radius = entry.radius;
            copy.owner = entry.owner;
            copy.vector.copy(entry.vector);
            count++;
        }
        target.length = count;
        return dropped;
    }

    private _trimToEntryLimit(maxEntries: number) {
        let dropped = 0;
        while (this._entries.size > maxEntries) {
            let oldestKey: string | null = null;
            let oldestTime = Number.POSITIVE_INFINITY;
            this._entries.forEach((entry, key) => {
                this._visitEntry();
                if (entry.touched_at >= oldestTime) return;
                oldestTime = entry.touched_at;
                oldestKey = key;
            });
            if (oldestKey == null) return dropped;
            const oldest = this._entries.get(oldestKey);
            if (oldest) this._storedVectorCount -= oldest.hero_vectors.length;
            this._entries.delete(oldestKey);
            dropped++;
        }
        return dropped;
    }

    private _syncCurrentCounts() {
        this._diagnostics.entries = this._entries.size;
        this._diagnostics.vectors = Math.max(0, this._storedVectorCount);
    }

    private _visitEntry() {
        this._diagnostics.visited_entries++;
        this._diagnostics.visited_entries_total++;
    }

    private _visitVector() {
        this._diagnostics.visited_vectors++;
        this._diagnostics.visited_vectors_total++;
    }

    private _getKey(x: number, y: number, z: number) {
        return `${x}|${y}|${z}`;
    }
}
