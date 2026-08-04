import { Vector2 } from "three";

import type { WorldField } from "../WorldField/WorldField";
import type { WorldLayerSnapshotProvider } from "../WorldField/WorldLayerSnapshot";

/**
 * Дешёвый read-only срез поверхности для World Map. Он не владеет texture,
 * chunk lifecycle или config и не создаёт геометрию сам.
 */
export type MorphMeshMapProjectionSnapshot = {
    readonly ownerId: "morph_mesh";
    readonly layerId: "surface_map";
    readonly enabled: boolean;
    readonly available: boolean;
    readonly unavailableReason: string;
    readonly topologyRevision: string | number;
    readonly densityRevision: string;
    readonly densityAvailable: boolean;
    readonly metersPerWorldUnit: number;
    /** Canonical WorldField grid reference. It never follows Hero focus. */
    readonly gridOriginWorld: { x: number; y: number; z: number };
    readonly baseCellSize: number;
    /** Live production focus; diagnostics may move independently of the map document. */
    readonly centerWorld: { x: number; y: number; z: number };
    readonly worldSize: { x: number; z: number };
    /** Рекомендация карте; фактический budget остаётся у consumer-а. */
    readonly resolutionHint: number;
};

export type MorphMeshMapProjectionSample = {
    worldX: number;
    worldY: number;
    worldZ: number;
    /** 0..1 Ground Height Mask. При выключенной маске это нейтральная единица. */
    density: number;
};

export interface MorphMeshMapProjectionProvider {
    getMorphMeshMapProjectionSnapshot(): Readonly<MorphMeshMapProjectionSnapshot>;
    sampleMorphMeshMapPoint(
        worldX: number,
        worldZ: number,
        target: MorphMeshMapProjectionSample,
    ): boolean;
}

export type MorphMeshMapProjectionSource = {
    getWorldField(): WorldField;
    surfaceLayer: WorldLayerSnapshotProvider;
    isEnabled(): boolean;
    getMetersPerWorldUnit(): number;
};

/**
 * Адаптер намеренно возвращает числа и один переиспользуемый snapshot. World Map
 * сама решает, когда обновлять свою low-resolution сетку; MorphMesh не получает
 * второго update/render loop.
 */
export class MorphMeshMapProjectionAdapter implements MorphMeshMapProjectionProvider {
    private readonly _field = new Vector2();
    private readonly _snapshot: MorphMeshMapProjectionSnapshot = {
        ownerId: "morph_mesh",
        layerId: "surface_map",
        enabled: false,
        available: false,
        unavailableReason: "MorphMesh surface has not published a frame yet",
        topologyRevision: 0,
        densityRevision: "off",
        densityAvailable: false,
        metersPerWorldUnit: 1,
        gridOriginWorld: { x: 0, y: 0, z: 0 },
        baseCellSize: 1,
        centerWorld: { x: 0, y: 0, z: 0 },
        worldSize: { x: 0, z: 0 },
        resolutionHint: 33,
    };

    constructor(private readonly _source: MorphMeshMapProjectionSource) {}

    getMorphMeshMapProjectionSnapshot() {
        const field = this._source.getWorldField();
        const surface = this._source.surfaceLayer.getWorldLayerSnapshot();
        const target = this._snapshot as any;
        const baseCellSize = Math.max(0.0001, field.chunkConfig.chunkSize);
        const runtimeCellSize = Math.max(0.0001, surface.cellSize?.x ?? baseCellSize);
        const window = surface.windows?.far?.xz
            ?? surface.windows?.mid?.xz
            ?? surface.windows?.near?.xz
            ?? 1;

        target.enabled = this._source.isEnabled();
        // Static authored height/mask не зависят от production Enable, focus или
        // residency. Snapshot поверхности остаётся только runtime evidence.
        target.available = Number.isFinite(field.origin.x)
            && Number.isFinite(field.origin.y)
            && Number.isFinite(field.origin.z)
            && Number.isFinite(baseCellSize)
            && baseCellSize > 0;
        target.unavailableReason = target.available
            ? ""
            : "Canonical WorldField authored grid is unavailable for Morph Overview";
        target.topologyRevision = surface.topologyRevision;
        target.densityRevision = field.getAuthoredGroundHeightMaskKey();
        target.densityAvailable = field.isGroundHeightMaskEnabled();
        target.metersPerWorldUnit = Math.max(0.001, this._source.getMetersPerWorldUnit());
        target.gridOriginWorld.x = field.origin.x;
        target.gridOriginWorld.y = field.origin.y;
        target.gridOriginWorld.z = field.origin.z;
        target.baseCellSize = baseCellSize;
        target.centerWorld.x = surface.focusWorld?.x ?? field.origin.x;
        target.centerWorld.y = surface.focusWorld?.y ?? field.origin.y;
        target.centerWorld.z = surface.focusWorld?.z ?? field.origin.z;
        target.worldSize.x = Math.max(runtimeCellSize, window * runtimeCellSize);
        target.worldSize.z = Math.max(runtimeCellSize, window * runtimeCellSize);
        return this._snapshot;
    }

    sampleMorphMeshMapPoint(
        worldX: number,
        worldZ: number,
        target: MorphMeshMapProjectionSample,
    ) {
        // Consumer получает aggregate snapshot один раз перед серией samples.
        // Не пересобираем surface snapshot для каждой вершины low-res карты.
        if (!this._snapshot.available) return false;

        const field = this._source.getWorldField();
        // Map document coordinates are canonical layout coordinates. They must
        // not inherit the moving runtime phase or WORLD_SCROLL presentation.
        field.worldToAuthoredFieldXZ(worldX, worldZ, this._field);
        target.worldX = worldX;
        target.worldY = field.origin.y
            + field.sampleStaticHeightField(this._field.x, this._field.y);
        target.worldZ = worldZ;
        target.density = field.sampleStaticGroundHeightMaskAtField(
            this._field.x,
            this._field.y,
        );
        return true;
    }
}
