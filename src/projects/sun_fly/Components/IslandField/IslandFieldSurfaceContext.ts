import type { Vector3 } from "three";

import type { WorldVolumeResidencyTier } from "../WorldWind/WorldVolumeGrid";
import type { IslandFieldRecordShape } from "./IslandFieldGenerator";

/** Read-only запись поверхности острова для внешних visual consumers. */
export interface IslandSurfaceRecordView {
    readonly key: string;
    readonly cellX: number;
    readonly cellY: number;
    readonly cellZ: number;
    readonly tier: WorldVolumeResidencyTier;
    readonly localX: number;
    readonly localY: number;
    readonly localZ: number;
    readonly shape: IslandFieldRecordShape;
    readonly hasMesh: boolean;
    readonly frustumVisible: boolean;
    readonly visible: boolean;
    readonly triangles: number;
    readonly geometryBytes: number;
    readonly renderFade: number;
    readonly renderScale: number;
    readonly lodProgress: number;
    readonly retained: boolean;
}

/**
 * Узкий output-port IslandField. Grass/Trees получают только records, root и
 * revision presence authority, не concrete IslandField owner или его config.
 */
export interface IslandSurfaceContext {
    readonly config: {
        readonly enabled: boolean;
        readonly residency: {
            readonly near_window: number;
            readonly mid_window: number;
            readonly far_window: number;
            readonly preload_window: number;
            readonly max_records: number;
        };
    };
    readonly metrics: {
        readonly residencyRevision: number;
        readonly residentRecords: number;
        readonly focusCellX: number;
        readonly focusCellY: number;
        readonly focusCellZ: number;
    };
    getCellSize(): number;
    getWorldRootPosition(out: Vector3): Vector3;
    forEachRecord(visitor: (record: IslandSurfaceRecordView) => void): void;
}

export type IslandSurfaceInput = IslandSurfaceContext | null | undefined;

/** Neutral/no-op: островных records нет, внешний visual owner остаётся рабочим. */
export const ISLAND_SURFACE_EMPTY_CONTEXT: IslandSurfaceContext = {
    config: {
        enabled: false,
        residency: {
            near_window: 1,
            mid_window: 1,
            far_window: 1,
            preload_window: 1,
            max_records: 0,
        },
    },
    metrics: {
        residencyRevision: 0,
        residentRecords: 0,
        focusCellX: 0,
        focusCellY: 0,
        focusCellZ: 0,
    },
    getCellSize: () => 1,
    getWorldRootPosition: (out) => out.set(0, 0, 0),
    forEachRecord: () => undefined,
};

export function resolveIslandSurfaceContext(input: IslandSurfaceInput): IslandSurfaceContext {
    return input ?? ISLAND_SURFACE_EMPTY_CONTEXT;
}
