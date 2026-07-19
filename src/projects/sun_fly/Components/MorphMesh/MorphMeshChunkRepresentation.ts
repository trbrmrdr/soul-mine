export const MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION = 1 as const;
export const MORPH_MESH_MAX_SUPPORTED_LOD_COUNT = 3 as const;
export const MORPH_MESH_MAX_SUPPORTED_LOD_INDEX = 2 as const;

export type MorphMeshChunkTopologyMode = "center_outer" | "near_mid_far";
export type MorphMeshChunkSurfaceDisplayMode = "flat" | "wireframe" | "hidden";

export type MorphMeshChunkRepresentationStage = {
    readonly id: "production" | "simplified" | "schematic";
    readonly title: string;
    readonly evidence: string;
    readonly usesProductionCarrier: boolean;
    readonly pbrPolicy: "optional" | "never";
};

/**
 * Статическая декларация реально существующих представлений MorphMesh. Она не
 * переключает runtime и не выдаёт planned trace за production LOD.
 */
export const MORPH_MESH_CHUNK_REPRESENTATION_STAGES: readonly MorphMeshChunkRepresentationStage[] = [
    {
        id: "production",
        title: "Production carrier mesh",
        evidence: "MorphMesh surface sector meshes",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "simplified",
        title: "Reduced carrier mesh",
        evidence: "The same sectors with Mid/Far segment resolutions",
        usesProductionCarrier: true,
        pbrPolicy: "optional",
    },
    {
        id: "schematic",
        title: "Height / density map gizmo",
        evidence: "MorphMeshMapProjectionAdapter samples WorldField without PBR",
        usesProductionCarrier: false,
        pbrPolicy: "never",
    },
] as const;

export type MorphMeshChunkRepresentationSnapshot = {
    readonly schemaVersion: typeof MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION;
    readonly ownerId: "morph_mesh";
    readonly layerId: "surface";
    readonly spatialType: "surface_shell";
    readonly maximumSupportedLodCount: typeof MORPH_MESH_MAX_SUPPORTED_LOD_COUNT;
    readonly maximumSupportedLodIndex: typeof MORPH_MESH_MAX_SUPPORTED_LOD_INDEX;
    readonly topologyMode: MorphMeshChunkTopologyMode;
    readonly activeLodCount: 2 | 3;
    readonly activeMaximumLodIndex: 1 | 2;
    readonly displayMode: MorphMeshChunkSurfaceDisplayMode;
    readonly enabled: boolean;
    readonly productionAvailable: boolean;
    readonly productionUnavailableReason: string;
    readonly productionMeshCount: number;
    readonly visibleMeshCount: number;
    readonly simplifiedActive: boolean;
    readonly schematicAvailable: boolean;
    readonly schematicUnavailableReason: string;
    readonly nearResolution: number;
    readonly midResolution: number;
    readonly farResolution: number;
    readonly topologyRevision: string | number;
    readonly stages: typeof MORPH_MESH_CHUNK_REPRESENTATION_STAGES;
};

export type MorphMeshChunkRepresentationSource = {
    isEnabled(): boolean;
    isProductionDrawRequested(): boolean;
    isWorldFieldAvailable(): boolean;
    getTopologyMode(): MorphMeshChunkTopologyMode;
    getDisplayMode(): MorphMeshChunkSurfaceDisplayMode;
    getNearResolution(): number;
    getMidResolution(): number;
    getFarResolution(): number;
    getProductionMeshCount(): number;
    getVisibleMeshCount(): number;
    getTopologyRevision(): string | number;
};

export type MorphMeshChunkRepresentationDisplayModel = {
    production_lod: "center_outer_2_of_3" | "near_mid_far_3_of_3";
    mesh_representation: "solid" | "wireframe" | "hidden" | "owner_off";
    map_representation: "height_density_gizmo" | "unavailable";
};

const positiveInt = (value: number, fallback = 1) => {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(1, number) : fallback;
};

/**
 * Маленький read-only adapter для Chunk drawer/карты. Snapshot и display model
 * сохраняют identity; adapter не создаёт mesh, texture, config или update-loop.
 */
export class MorphMeshChunkRepresentationAdapter {
    readonly displayModel: MorphMeshChunkRepresentationDisplayModel = {
        production_lod: "center_outer_2_of_3",
        mesh_representation: "solid",
        map_representation: "height_density_gizmo",
    };

    private readonly _snapshot: MorphMeshChunkRepresentationSnapshot = {
        schemaVersion: MORPH_MESH_CHUNK_REPRESENTATION_SCHEMA_VERSION,
        ownerId: "morph_mesh",
        layerId: "surface",
        spatialType: "surface_shell",
        maximumSupportedLodCount: MORPH_MESH_MAX_SUPPORTED_LOD_COUNT,
        maximumSupportedLodIndex: MORPH_MESH_MAX_SUPPORTED_LOD_INDEX,
        topologyMode: "center_outer",
        activeLodCount: 2,
        activeMaximumLodIndex: 1,
        displayMode: "flat",
        enabled: false,
        productionAvailable: false,
        productionUnavailableReason: "MorphMesh surface is disabled",
        productionMeshCount: 0,
        visibleMeshCount: 0,
        simplifiedActive: false,
        schematicAvailable: false,
        schematicUnavailableReason: "WorldField data is disabled",
        nearResolution: 1,
        midResolution: 1,
        farResolution: 1,
        topologyRevision: 0,
        stages: MORPH_MESH_CHUNK_REPRESENTATION_STAGES,
    };

    constructor(private readonly _source: MorphMeshChunkRepresentationSource) {}

    refresh() {
        const source = this._source;
        const snapshot = this._snapshot as any;
        const topologyMode = source.getTopologyMode();
        const displayMode = source.getDisplayMode();
        const enabled = source.isEnabled();
        const productionDrawRequested = source.isProductionDrawRequested();
        const worldFieldAvailable = source.isWorldFieldAvailable();
        const nearResolution = positiveInt(source.getNearResolution());
        const midResolution = positiveInt(source.getMidResolution());
        const farResolution = positiveInt(source.getFarResolution());
        const meshCount = Math.max(0, Math.floor(Number(source.getProductionMeshCount()) || 0));
        const visibleMeshCount = Math.max(
            0,
            Math.min(meshCount, Math.floor(Number(source.getVisibleMeshCount()) || 0)),
        );

        snapshot.topologyMode = topologyMode;
        snapshot.activeLodCount = topologyMode === "near_mid_far" ? 3 : 2;
        snapshot.activeMaximumLodIndex = topologyMode === "near_mid_far" ? 2 : 1;
        snapshot.displayMode = displayMode;
        snapshot.enabled = enabled;
        snapshot.productionAvailable = enabled && productionDrawRequested && meshCount > 0;
        snapshot.productionUnavailableReason = snapshot.productionAvailable
            ? ""
            : enabled
                ? productionDrawRequested
                    ? "Surface carrier meshes have not been prepared yet"
                    : "Surface display is hidden or opacity is zero"
                : "MorphMesh surface is disabled";
        snapshot.productionMeshCount = meshCount;
        snapshot.visibleMeshCount = visibleMeshCount;
        snapshot.simplifiedActive = topologyMode === "near_mid_far"
            ? nearResolution > midResolution || midResolution > farResolution
            : nearResolution > farResolution;
        snapshot.schematicAvailable = worldFieldAvailable;
        snapshot.schematicUnavailableReason = worldFieldAvailable
            ? ""
            : "WorldField data is disabled";
        snapshot.nearResolution = nearResolution;
        snapshot.midResolution = midResolution;
        snapshot.farResolution = farResolution;
        snapshot.topologyRevision = source.getTopologyRevision();

        this.displayModel.production_lod = topologyMode === "near_mid_far"
            ? "near_mid_far_3_of_3"
            : "center_outer_2_of_3";
        this.displayModel.mesh_representation = !enabled
            ? "owner_off"
            : displayMode === "flat" ? "solid" : displayMode;
        this.displayModel.map_representation = worldFieldAvailable
            ? "height_density_gizmo"
            : "unavailable";
        return this._snapshot;
    }

    getMorphMeshChunkRepresentationSnapshot() {
        return this.refresh();
    }
}
