import {
    BoxGeometry,
    BufferGeometry,
    Color,
    ConeGeometry,
    DynamicDrawUsage,
    Group,
    IcosahedronGeometry,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    Quaternion,
    SphereGeometry,
    Vector3,
} from "three";

import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStageId,
} from "../WorldField/ChunkRepresentation";
import type {
    MorphMeshMapProjectionProvider,
    MorphMeshMapProjectionSample,
} from "../MorphMesh/MorphMeshMapProjection";
import type { WorldMapConfig } from "./WorldMapConfig";
import type { WorldMapBounds, WorldMapDocumentLayout } from "./WorldMapDocument";

export type WorldMapSchematicPrimitiveKind =
    | "point"
    | "rock"
    | "shrub"
    | "cover"
    | "tree"
    | "grass"
    | "island"
    | "region"
    | "landmark";

export type WorldMapSchematicPrimitive = {
    kind: WorldMapSchematicPrimitiveKind;
    centerX: number;
    centerY: number;
    centerZ: number;
    sizeX: number;
    sizeY: number;
    sizeZ: number;
    /** Surface primitives are lifted onto the shared Morph projection. */
    surface?: boolean;
    presence?: number;
    color?: string | number;
};

export type WorldMapSchematicPrimitiveVisitor = (
    primitive: Readonly<WorldMapSchematicPrimitive>,
) => boolean;

export type WorldMapSchematicSourceContext = {
    readonly bounds: Readonly<WorldMapBounds>;
    readonly layout: Readonly<WorldMapDocumentLayout>;
    readonly baseCellSize: number;
};

export type WorldMapSchematicLayerSource =
    | {
        readonly type: "morph_overview";
    }
    | {
        readonly type: "document_density";
        readonly shape: "grass" | "tree";
        readonly threshold?: number;
        readonly sampleDensity: (worldX: number, worldZ: number, baseCellSize: number) => number;
    }
    | {
        readonly type: "primitives";
        readonly forEachPrimitive: (
            context: Readonly<WorldMapSchematicSourceContext>,
            visitor: WorldMapSchematicPrimitiveVisitor,
        ) => void;
    }
    | {
        readonly type: "unavailable";
        readonly reason: string;
    };

/**
 * Composition descriptor: the provider remains the availability authority;
 * source only explains how Map consumes the owner's existing schematic data.
 */
export type WorldMapSchematicLayerDescriptor = {
    /** Stable `ownerId/layerId`; never an array index or display label. */
    readonly key: string;
    readonly label: string;
    readonly color: string | number;
    readonly representation: ChunkRepresentationProvider;
    readonly source: WorldMapSchematicLayerSource;
};

export type WorldMapRepresentationStageStatus = {
    readonly available: boolean;
    readonly active: boolean;
    readonly reason: string;
    readonly evidence: string;
};

export type WorldMapRepresentationLayerGuiEntry = {
    readonly key: string;
    readonly label: string;
    readonly color: string | number;
    readonly getSnapshot: () => Readonly<ChunkRepresentationSnapshot>;
    readonly getSchematicMapAvailability: () => { available: boolean; reason: string };
};

type ShapePool = {
    readonly mesh: InstancedMesh;
    count: number;
};

type DescriptorPools = Map<WorldMapSchematicPrimitiveKind, ShapePool>;

const DEFAULT_CAPACITY = 4096;

const finite = (value: number, fallback: number) => (
    Number.isFinite(value) ? value : fallback
);

export function resolveWorldMapRepresentationStage(
    snapshot: Readonly<ChunkRepresentationSnapshot>,
    stageId: ChunkRepresentationStageId,
): WorldMapRepresentationStageStatus {
    const stage = snapshot.stages.find((candidate) => candidate.id === stageId);
    const extended = snapshot as Readonly<ChunkRepresentationSnapshot> & {
        simplifiedAvailable?: boolean;
        simplifiedUnavailableReason?: string;
        simplifiedActive?: boolean;
    };
    if (!stage) {
        return {
            available: false,
            active: false,
            reason: `Owner does not publish a ${stageId} stage`,
            evidence: "",
        };
    }
    if (stageId === "production") {
        return {
            available: snapshot.productionAvailable,
            active: snapshot.effectiveAvailable && !snapshot.effectiveMode.includes("schematic"),
            reason: snapshot.productionAvailable ? "" : snapshot.productionUnavailableReason,
            evidence: stage.evidence,
        };
    }
    if (stageId === "schematic") {
        return {
            available: snapshot.schematicAvailable,
            active: snapshot.effectiveAvailable && snapshot.effectiveMode.includes("schematic"),
            reason: snapshot.schematicAvailable ? "" : snapshot.schematicUnavailableReason,
            evidence: stage.evidence,
        };
    }
    // Match the shared ChunkLayerControl contract: carrier owners may publish a
    // real Simplified stage over their production topology without duplicating
    // the optional simplifiedAvailable field.
    const publishesExplicitAvailability = typeof extended.simplifiedAvailable === "boolean";
    const available = publishesExplicitAvailability
        ? extended.simplifiedAvailable === true
        : snapshot.productionAvailable;
    return {
        available,
        active: available && extended.simplifiedActive === true,
        reason: available
            ? ""
            : publishesExplicitAvailability
                ? extended.simplifiedUnavailableReason || "Owner did not publish Simplified runtime evidence"
                : snapshot.productionUnavailableReason,
        evidence: stage.evidence,
    };
}

export function resolveWorldMapSchematicMapAvailability(
    descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
    snapshot = descriptor.representation.getChunkRepresentationSnapshot(),
) {
    if (descriptor.source.type === "unavailable") {
        return { available: false, reason: descriptor.source.reason.trim() || "Map schematic source is unavailable" };
    }
    const stage = resolveWorldMapRepresentationStage(snapshot, "schematic");
    return stage.available
        ? { available: true, reason: "" }
        : { available: false, reason: stage.reason || "Owner schematic stage is unavailable" };
}

/** Map-owned renderer; it never mutates representation providers or owner runtime. */
export class WorldMapSchematicLayers extends Group {
    private _descriptors: readonly WorldMapSchematicLayerDescriptor[] = [];
    private readonly _pools = new Map<string, DescriptorPools>();
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _rotation = new Quaternion();
    private readonly _instanceColor = new Color();
    private readonly _surfaceSample: MorphMeshMapProjectionSample = {
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        density: 1,
    };
    private readonly _geometries: Record<WorldMapSchematicPrimitiveKind, BufferGeometry> = {
        point: new IcosahedronGeometry(0.5, 0),
        rock: new IcosahedronGeometry(0.5, 1),
        shrub: new ConeGeometry(0.5, 1, 6),
        cover: new BoxGeometry(1, 1, 1),
        tree: new ConeGeometry(0.5, 1, 8),
        grass: new BoxGeometry(1, 1, 1),
        island: new SphereGeometry(0.5, 12, 8),
        region: new BoxGeometry(1, 1, 1),
        landmark: new IcosahedronGeometry(0.5, 1),
    };

    constructor(descriptors?: readonly WorldMapSchematicLayerDescriptor[] | null) {
        super();
        this.name = "WorldMapSchematicLayers";
        this.setDescriptors(descriptors ?? []);
    }

    setDescriptors(descriptors: readonly WorldMapSchematicLayerDescriptor[]) {
        this._descriptors = descriptors.slice();
        this._disposePools();
    }

    get descriptors() {
        return this._descriptors;
    }

    getGuiEntries(): readonly WorldMapRepresentationLayerGuiEntry[] {
        return this._descriptors.map((descriptor) => ({
            key: descriptor.key,
            label: descriptor.label,
            color: descriptor.color,
            getSnapshot: () => descriptor.representation.getChunkRepresentationSnapshot(),
            getSchematicMapAvailability: () => resolveWorldMapSchematicMapAvailability(descriptor),
        }));
    }

    refresh({
        layout,
        config,
        morphSurface,
    }: {
        layout: Readonly<WorldMapDocumentLayout> | null;
        config: Readonly<WorldMapConfig>;
        morphSurface: MorphMeshMapProjectionProvider | null;
    }) {
        this._resetPoolCounts();
        const active = layout != null
            && config.enabled
            && config.editor.enabled
            && config.editor.view !== "production";
        if (!active || !layout) {
            this._finalizePools(false);
            return { descriptors: this._descriptors.length, available: 0, shown: 0 };
        }

        let available = 0;
        let shown = 0;
        const context: WorldMapSchematicSourceContext = {
            bounds: layout.bounds,
            layout,
            baseCellSize: layout.reference.baseCellSize,
        };
        for (const descriptor of this._descriptors) {
            const snapshot = descriptor.representation.getChunkRepresentationSnapshot();
            const mapAvailability = resolveWorldMapSchematicMapAvailability(descriptor, snapshot);
            if (mapAvailability.available) available++;
            if (!mapAvailability.available || config.schematic_layers[descriptor.key] === false) continue;
            if (descriptor.source.type === "morph_overview") continue;
            if (descriptor.source.type === "document_density") {
                shown += this._renderDensity(descriptor, descriptor.source, context, config, morphSurface);
            } else if (descriptor.source.type === "primitives") {
                let descriptorCount = 0;
                descriptor.source.forEachPrimitive(context, (primitive) => {
                    if (descriptorCount >= DEFAULT_CAPACITY) return false;
                    if (this._writePrimitive(descriptor, primitive, layout, config, morphSurface)) {
                        descriptorCount++;
                    }
                    return descriptorCount < DEFAULT_CAPACITY;
                });
                shown += descriptorCount;
            }
        }
        this._finalizePools(true);
        return { descriptors: this._descriptors.length, available, shown };
    }

    dispose() {
        this._disposePools();
        Object.values(this._geometries).forEach((geometry) => geometry.dispose());
        this.clear();
    }

    private _renderDensity(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        source: Extract<WorldMapSchematicLayerSource, { type: "document_density" }>,
        context: Readonly<WorldMapSchematicSourceContext>,
        config: Readonly<WorldMapConfig>,
        morphSurface: MorphMeshMapProjectionProvider | null,
    ) {
        const { layout, bounds, baseCellSize } = context;
        const cellsX = Math.max(1, layout.totalCellsX);
        const cellsZ = Math.max(1, layout.totalCellsZ);
        const stride = Math.max(1, Math.ceil(Math.sqrt((cellsX * cellsZ) / DEFAULT_CAPACITY)));
        const threshold = Math.max(0, Math.min(1, source.threshold ?? (source.shape === "tree" ? 0.08 : 0.06)));
        let count = 0;
        for (let cellZ = 0; cellZ < cellsZ && count < DEFAULT_CAPACITY; cellZ += stride) {
            const worldZ = bounds.minZ + (cellZ + 0.5) * baseCellSize;
            for (let cellX = 0; cellX < cellsX && count < DEFAULT_CAPACITY; cellX += stride) {
                const worldX = bounds.minX + (cellX + 0.5) * baseCellSize;
                const density = Math.max(0, Math.min(1, finite(
                    source.sampleDensity(worldX, worldZ, baseCellSize),
                    0,
                )));
                if (density <= threshold) continue;
                const footprint = baseCellSize * stride;
                const primitive: WorldMapSchematicPrimitive = source.shape === "tree"
                    ? {
                        kind: "tree",
                        centerX: worldX,
                        centerY: 0,
                        centerZ: worldZ,
                        sizeX: footprint * (0.25 + density * 0.35),
                        sizeY: baseCellSize * (0.35 + density * 1.15),
                        sizeZ: footprint * (0.25 + density * 0.35),
                        surface: true,
                        presence: density,
                    }
                    : {
                        kind: "grass",
                        centerX: worldX,
                        centerY: 0,
                        centerZ: worldZ,
                        sizeX: footprint * 0.92,
                        sizeY: Math.max(0.02, baseCellSize * 0.04),
                        sizeZ: footprint * 0.92,
                        surface: true,
                        presence: density,
                    };
                if (this._writePrimitive(descriptor, primitive, layout, config, morphSurface)) count++;
            }
        }
        return count;
    }

    private _writePrimitive(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        primitive: Readonly<WorldMapSchematicPrimitive>,
        layout: Readonly<WorldMapDocumentLayout>,
        config: Readonly<WorldMapConfig>,
        morphSurface: MorphMeshMapProjectionProvider | null,
    ) {
        if (![primitive.centerX, primitive.centerY, primitive.centerZ].every(Number.isFinite)) return false;
        const pool = this._getPool(descriptor, primitive.kind);
        if (pool.count >= DEFAULT_CAPACITY) return false;
        const pivotY = layout.reference.originWorld.y;
        let centerY = primitive.centerY;
        if (
            primitive.surface === true
            && morphSurface?.sampleMorphMeshMapPoint(
                primitive.centerX,
                primitive.centerZ,
                this._surfaceSample,
            )
        ) {
            centerY = this._surfaceSample.worldY + Math.max(0.004, layout.reference.baseCellSize * 0.002);
        }
        const presence = Math.max(0.04, Math.min(1, finite(primitive.presence ?? 1, 1)));
        // Residency/region primitives are exact XYZ AABBs. Presence may encode
        // display emphasis, but must never shrink their real window bounds.
        const sizePresence = primitive.kind === "region" ? 1 : presence;
        const sizeX = Math.max(0.02, Math.abs(finite(primitive.sizeX, 1)) * sizePresence);
        const sizeY = Math.max(0.02, Math.abs(finite(primitive.sizeY, 1)) * sizePresence);
        const sizeZ = Math.max(0.02, Math.abs(finite(primitive.sizeZ, 1)) * sizePresence);
        this._position.set(
            primitive.centerX,
            pivotY + (centerY - pivotY) * config.height_exaggeration
                + (primitive.kind === "tree" || primitive.kind === "shrub" ? sizeY * 0.5 : 0),
            primitive.centerZ,
        );
        this._scale.set(sizeX, sizeY, sizeZ);
        this._matrix.compose(this._position, this._rotation, this._scale);
        pool.mesh.setMatrixAt(pool.count, this._matrix);
        this._instanceColor.set(primitive.color ?? descriptor.color);
        pool.mesh.setColorAt(pool.count, this._instanceColor);
        pool.count++;
        return true;
    }

    private _getPool(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        kind: WorldMapSchematicPrimitiveKind,
    ) {
        let descriptorPools = this._pools.get(descriptor.key);
        if (!descriptorPools) {
            descriptorPools = new Map();
            this._pools.set(descriptor.key, descriptorPools);
        }
        let pool = descriptorPools.get(kind);
        if (pool) return pool;
        const material = new MeshBasicMaterial({
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: kind === "region" ? 0.48 : 0.56,
            wireframe: kind === "region",
            depthWrite: false,
        });
        const mesh = new InstancedMesh(this._geometries[kind], material, DEFAULT_CAPACITY);
        mesh.name = `WorldMapSchematic:${descriptor.key}:${kind}`;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.visible = false;
        pool = { mesh, count: 0 };
        descriptorPools.set(kind, pool);
        this.add(mesh);
        return pool;
    }

    private _resetPoolCounts() {
        this._pools.forEach((pools) => pools.forEach((pool) => { pool.count = 0; }));
    }

    private _finalizePools(active: boolean) {
        this._pools.forEach((pools) => pools.forEach((pool) => {
            pool.mesh.count = active ? pool.count : 0;
            pool.mesh.visible = active && pool.count > 0;
            pool.mesh.instanceMatrix.needsUpdate = true;
            if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
        }));
    }

    private _disposePools() {
        this._pools.forEach((pools) => pools.forEach((pool) => {
            pool.mesh.removeFromParent();
            pool.mesh.dispose();
            (pool.mesh.material as MeshBasicMaterial).dispose();
        }));
        this._pools.clear();
    }
}
