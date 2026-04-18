import { Vector3 } from "three";

import { HeroMotionDebugVector } from "../Components/Hero/HeroMotionTypes";

type FocusHistoryVector = {
    key: string;
    color: string;
    radius: number;
    vector: Vector3;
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

export class FieldFocusHistoryVolume {
    private readonly _entries = new Map<string, FocusHistoryEntry>();

    clear() {
        this._entries.clear();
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
        hero_vectors: HeroMotionDebugVector[];
    }) {
        if (!args.enabled) {
            this.clear();
            return;
        }

        const fadeT = Math.max(0, Number(args.fade_t) || 0);
        const safeTime = Number.isFinite(args.time) ? args.time : 0;
        const key = this._getKey(args.sector_x, args.sector_y, args.sector_z);

        this._entries.set(key, {
            sector_x: args.sector_x,
            sector_y: args.sector_y,
            sector_z: args.sector_z,
            layer_a: args.layer_a,
            layer_b: args.layer_b,
            touched_at: safeTime,
            hero_vectors: args.hero_vectors
                .filter((entry) => entry.vector.lengthSq() > 0.0000001)
                .map((entry) => ({
                    key: entry.key,
                    color: entry.color,
                    radius: entry.radius,
                    vector: entry.vector.clone(),
                })),
        });

        if (fadeT <= 0) {
            const current = this._entries.get(key);
            this._entries.clear();
            if (current) this._entries.set(key, current);
            return;
        }

        this._entries.forEach((entry, entryKey) => {
            if (safeTime - entry.touched_at > fadeT) {
                this._entries.delete(entryKey);
            }
        });
    }

    getVectorEntries(time: number, fade_t: number) {
        const safeTime = Number.isFinite(time) ? time : 0;
        const fadeT = Math.max(0.0001, Number(fade_t) || 0.0001);
        const result: FieldFocusVectorHistoryEntry[] = [];

        this._entries.forEach((entry) => {
            const strength = Math.max(0, 1 - (safeTime - entry.touched_at) / fadeT);
            if (strength <= 0) return;
            result.push({
                sector_x: entry.sector_x,
                sector_y: entry.sector_y,
                sector_z: entry.sector_z,
                strength,
                hero_vectors: entry.hero_vectors,
            });
        });

        return result;
    }

    getSurfaceEntries(time: number, fade_t: number) {
        const safeTime = Number.isFinite(time) ? time : 0;
        const fadeT = Math.max(0.0001, Number(fade_t) || 0.0001);
        const result = new Map<string, FieldFocusSurfaceHistoryEntry>();

        this._entries.forEach((entry) => {
            const strength = Math.max(0, 1 - (safeTime - entry.touched_at) / fadeT);
            if (strength <= 0) return;
            this._upsertSurfaceEntry(result, entry.sector_x, entry.sector_z, entry.layer_a, strength);
            this._upsertSurfaceEntry(result, entry.sector_x, entry.sector_z, entry.layer_b, strength);
        });

        return Array.from(result.values());
    }

    private _upsertSurfaceEntry(
        map: Map<string, FieldFocusSurfaceHistoryEntry>,
        sectorX: number,
        sectorZ: number,
        layerIndex: number,
        strength: number,
    ) {
        const key = `${sectorX}|${sectorZ}|${layerIndex}`;
        const prev = map.get(key);
        if (!prev || strength > prev.strength) {
            map.set(key, {
                sector_x: sectorX,
                sector_z: sectorZ,
                layer_index: layerIndex,
                strength,
            });
        }
    }

    private _getKey(x: number, y: number, z: number) {
        return `${x}|${y}|${z}`;
    }
}
