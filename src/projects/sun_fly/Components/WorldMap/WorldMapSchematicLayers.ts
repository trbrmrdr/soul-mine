import {
    BoxGeometry,
    BufferGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DoubleSide,
    DynamicDrawUsage,
    FrontSide,
    Group,
    IcosahedronGeometry,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    OctahedronGeometry,
    PlaneGeometry,
    Quaternion,
    Vector3,
} from "three";

import type {
    ChunkRepresentationProvider,
    ChunkRepresentationSnapshot,
    ChunkRepresentationStageId,
} from "../WorldField/ChunkRepresentation";
import {
    getWorldAuthoredSchematicChannelKey,
    type WorldAuthoredSchematicChannel,
    type WorldAuthoredSchematicDatum,
    type WorldAuthoredSchematicDatumKind,
    type WorldAuthoredSchematicSource,
    type WorldAuthoredSchematicSnapshot,
} from "../WorldField/WorldAuthoredSchematicSource";
import type {
    MorphMeshMapProjectionProvider,
    MorphMeshMapProjectionSample,
} from "../MorphMesh/MorphMeshMapProjection";
import type { WorldMapConfig } from "./WorldMapConfig";
import type { WorldMapBounds, WorldMapDocumentLayout } from "./WorldMapDocument";
import { localizeWorldMapReason } from "./WorldMapRepresentationText";

export const WORLD_MAP_OWNER_GROUP_ORDER: readonly string[] = [
    "morph",
    "grass",
    "objects",
    "trees",
    "wind",
    "islands",
    "cloud",
] as const;

/** Descriptor-defined GUI grouping; known ids only provide presentation defaults. */
export type WorldMapOwnerGroupId = string;

/** Composition descriptor: owner source remains neutral and never imports Map. */
export type WorldMapSchematicLayerDescriptor = {
    /** Stable `ownerId/layerId`; never an array index or display label. */
    readonly key: string;
    readonly groupId: WorldMapOwnerGroupId;
    readonly label: string;
    readonly representation: ChunkRepresentationProvider;
    readonly source: WorldAuthoredSchematicSource;
};

export type WorldMapPresentationSlotDescriptor = Pick<
    WorldMapSchematicLayerDescriptor,
    "key" | "groupId"
>;

export type WorldMapRepresentationStageStatus = {
    readonly available: boolean;
    readonly active: boolean;
    readonly reason: string;
    readonly evidence: string;
};

export type WorldMapRepresentationLayerGuiEntry = {
    readonly key: string;
    readonly groupId: WorldMapOwnerGroupId;
    readonly label: string;
    readonly color: string | number;
    readonly channels: readonly WorldAuthoredSchematicChannel[];
    /** Descriptor-level source truth at GUI creation; live state is authoritative. */
    readonly sourceAvailable: boolean;
    readonly sourceUnavailableReason: string;
    readonly getState: () => Readonly<WorldMapRepresentationLayerGuiState> | null;
    readonly refreshState: (showDisabledLayers: boolean) => Readonly<WorldMapRepresentationLayerGuiState>;
};

export type WorldMapSchematicMapAvailability = {
    readonly available: boolean;
    readonly sourceAvailable: boolean;
    readonly reason: string;
    readonly muted: boolean;
};

export type WorldMapRepresentationLayerGuiState = {
    readonly snapshot: Readonly<ChunkRepresentationSnapshot>;
    readonly sourceSnapshot: Readonly<WorldAuthoredSchematicSnapshot>;
    readonly mapAvailability: Readonly<WorldMapSchematicMapAvailability>;
};

type MutableMapAvailability = {
    -readonly [Key in keyof WorldMapSchematicMapAvailability]: WorldMapSchematicMapAvailability[Key];
};

type MutableGuiState = {
    -readonly [Key in keyof WorldMapRepresentationLayerGuiState]: WorldMapRepresentationLayerGuiState[Key];
};

type ShapePool = {
    readonly mesh: InstancedMesh;
    readonly material: MeshBasicMaterial;
    count: number;
};

type DescriptorPools = Map<string, ShapePool>;

const DEFAULT_DATUM_CAPACITY = 4096;
const DEFAULT_VECTOR_CAPACITY = 64;
const EDGE_CAPACITY = 4096;
const WIND_EDGE_INSTANCE_CAPACITY = 36;
const ISLAND_OVERVIEW_CAPACITY = 512;
const ISLAND_DETAIL_CAPACITY = 128;
const ISLAND_DATUM_CAPACITY = ISLAND_OVERVIEW_CAPACITY + ISLAND_DETAIL_CAPACITY;
const UNIT_Y = new Vector3(0, 1, 0);

const finite = (value: number, fallback: number) => (
    Number.isFinite(value) ? value : fallback
);

/** Map presentation identity is descriptor-owned and independent of runtime ownerId. */
export function getWorldMapPresentationSlotId(
    descriptor: Readonly<WorldMapPresentationSlotDescriptor>,
) {
    return descriptor.groupId || descriptor.key;
}

export function resolveWorldMapPresentationSlotOffsets(
    descriptors: readonly Readonly<WorldMapPresentationSlotDescriptor>[],
    spacingCells: number,
) {
    const activeSlots = new Map<string, number>();
    for (const descriptor of descriptors) {
        const slotId = getWorldMapPresentationSlotId(descriptor);
        const knownOrder = WORLD_MAP_OWNER_GROUP_ORDER.indexOf(descriptor.groupId);
        const order = knownOrder >= 0 ? knownOrder : WORLD_MAP_OWNER_GROUP_ORDER.length;
        const previousOrder = activeSlots.get(slotId);
        if (previousOrder == null || order < previousOrder) {
            activeSlots.set(slotId, order);
        }
    }
    const orderedSlots = Array.from(activeSlots, ([slotId, order]) => ({ slotId, order }));
    orderedSlots.sort((a, b) => a.order - b.order || a.slotId.localeCompare(b.slotId));
    const offsets = new Map<string, number>();
    orderedSlots.forEach((entry, index) => {
        // Slots are one-based: even a single effective descriptor visibly responds
        // to spacing, while removing descriptors compacts ordinals to 1…N.
        offsets.set(entry.slotId, (index + 1) * spacingCells);
    });
    return offsets;
}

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
        const stageTitle: Record<ChunkRepresentationStageId, string> = {
            production: "Рабочее (Production)",
            simplified: "Упрощённое (Simplified)",
            schematic: "Схематичное (Schematic)",
        };
        return {
            available: false,
            active: false,
            reason: `Владелец не публикует стадию «${stageTitle[stageId]}».`,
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
                ? extended.simplifiedUnavailableReason || "Владелец не опубликовал runtime-свидетельство стадии Simplified."
                : snapshot.productionUnavailableReason,
        evidence: stage.evidence,
    };
}

export function resolveWorldMapSchematicMapAvailability(
    descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
    representationSnapshot = descriptor.representation.getChunkRepresentationSnapshot(),
    showDisabledLayers = false,
    sourceSnapshot = descriptor.source.getWorldAuthoredSchematicSnapshot(),
): WorldMapSchematicMapAvailability {
    if (!sourceSnapshot.available) {
        return {
            available: false,
            sourceAvailable: false,
            reason: localizeWorldMapReason(
                sourceSnapshot.unavailableReason,
                "Источник схематичного слоя карты недоступен.",
            ),
            muted: false,
        };
    }
    if (!representationSnapshot.enabled && !showDisabledLayers) {
        return {
            available: false,
            sourceAvailable: true,
            reason: "Рабочий владелец выключен. Для приглушённой детерминированной проекции включите Show disabled layers.",
            muted: false,
        };
    }
    return {
        available: true,
        sourceAvailable: true,
        reason: "",
        muted: !representationSnapshot.enabled,
    };
}

/** Map-owned renderer; it never mutates source, representation or owner runtime. */
export class WorldMapSchematicLayers extends Group {
    private _descriptors: readonly WorldMapSchematicLayerDescriptor[] = [];
    private readonly _liveStates = new Map<string, MutableGuiState>();
    private readonly _pools = new Map<string, DescriptorPools>();
    /** One presentation slot per effective descriptor group/key, never source.ownerId. */
    private readonly _presentationOffsetsCells = new Map<string, number>();
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _rotation = new Quaternion();
    private readonly _instanceColor = new Color();
    private readonly _colorHsl = { h: 0, s: 0, l: 0 };
    private readonly _start = new Vector3();
    private readonly _end = new Vector3();
    private readonly _direction = new Vector3();
    private readonly _midpoint = new Vector3();
    private readonly _surfaceSample: MorphMeshMapProjectionSample = {
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        density: 1,
    };
    private readonly _geometries: Record<string, BufferGeometry> = {
        point: new IcosahedronGeometry(0.5, 0),
        rock: new IcosahedronGeometry(0.5, 1),
        shrub: new ConeGeometry(0.5, 1, 6),
        cover: new BoxGeometry(1, 1, 1),
        tree: new ConeGeometry(0.5, 1, 8),
        grass: new BoxGeometry(1, 1, 1),
        scalar: new BoxGeometry(1, 1, 1),
        grassDensity: new PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5),
        islandOverview: new OctahedronGeometry(0.5, 0),
        islandDetail: new IcosahedronGeometry(0.5, 1),
        volume: new IcosahedronGeometry(0.5, 1),
        landmark: new IcosahedronGeometry(0.5, 1),
        edge: new CylinderGeometry(0.5, 0.5, 1, 6, 1, false),
        vectorShaft: new CylinderGeometry(0.5, 0.5, 1, 6, 1, false),
        vectorHead: new ConeGeometry(1, 1, 8),
    };
    private _renderStateKey = "";
    private _lastAvailable = 0;
    private _lastShown = 0;
    private _lastEdgeInstances = 0;
    private _lastVectorInstances = 0;

    constructor(descriptors?: readonly WorldMapSchematicLayerDescriptor[] | null) {
        super();
        this.name = "WorldMapSchematicLayers";
        this.setDescriptors(descriptors ?? []);
    }

    setDescriptors(descriptors: readonly WorldMapSchematicLayerDescriptor[]) {
        this._descriptors = descriptors.slice();
        this._liveStates.clear();
        this._presentationOffsetsCells.clear();
        this._renderStateKey = "";
        this._disposePools();
    }

    get descriptors() {
        return this._descriptors;
    }

    get edgeInstanceCount() {
        return this._lastEdgeInstances;
    }

    get vectorInstanceCount() {
        return this._lastVectorInstances;
    }

    getDisplayOffsetCells(descriptor: Readonly<WorldMapPresentationSlotDescriptor>) {
        return this._presentationOffsetsCells.get(
            getWorldMapPresentationSlotId(descriptor),
        ) ?? 0;
    }

    getGuiEntries(): readonly WorldMapRepresentationLayerGuiEntry[] {
        return this._descriptors.map((descriptor) => {
            const sourceSnapshot = descriptor.source.getWorldAuthoredSchematicSnapshot();
            return {
                key: descriptor.key,
                groupId: descriptor.groupId,
                label: descriptor.label,
                color: descriptor.source.channels[0]?.color ?? "#9fb7c9",
                channels: descriptor.source.channels,
                sourceAvailable: sourceSnapshot.available,
                sourceUnavailableReason: sourceSnapshot.available
                    ? ""
                    : localizeWorldMapReason(
                        sourceSnapshot.unavailableReason,
                        "Источник схематичного слоя карты недоступен.",
                    ),
                getState: () => this._getLiveState(descriptor),
                refreshState: (showDisabledLayers) => this._refreshLiveState(
                    descriptor,
                    showDisabledLayers,
                ),
            };
        });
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
        const active = layout != null
            && config.enabled
            && config.editor.enabled
            && config.editor.view !== "production";
        let available = 0;
        let stateKey = active && layout ? this._layoutStateKey(layout, config) : "inactive";
        for (const descriptor of this._descriptors) {
            const state = this._refreshLiveState(descriptor, config.show_disabled_layers);
            if (state.mapAvailability.available) available++;
            stateKey += `|${descriptor.key}:${String(state.sourceSnapshot.authoredRevision)}`;
            stateKey += `:${state.sourceSnapshot.available ? 1 : 0}:${state.snapshot.enabled ? 1 : 0}`;
            stateKey += `:${this._isDescriptorEnabled(descriptor, config) ? 1 : 0}`;
            for (const channel of descriptor.source.channels) {
                stateKey += `:${channel.id}=${this._isChannelEnabled(descriptor, channel, config) ? 1 : 0}`;
            }
        }
        this._lastAvailable = available;
        if (!active || !layout) {
            if (this._renderStateKey !== stateKey) {
                this._renderStateKey = stateKey;
                this._hidePools();
                this._lastShown = 0;
                this._lastEdgeInstances = 0;
                this._lastVectorInstances = 0;
            }
            return {
                descriptors: this._descriptors.length,
                available,
                shown: 0,
                edgeInstances: 0,
                vectorInstances: 0,
            };
        }
        if (stateKey === this._renderStateKey) {
            return {
                descriptors: this._descriptors.length,
                available: this._lastAvailable,
                shown: this._lastShown,
                edgeInstances: this._lastEdgeInstances,
                vectorInstances: this._lastVectorInstances,
            };
        }
        this._renderStateKey = stateKey;
        this._resolvePresentationOffsets(config);
        this.position.y = config.layer_stack_enabled
            ? layout.reference.baseCellSize * config.layer_lift_cells
            : 0;
        this._resetPoolCounts();
        let shown = 0;
        let edgeInstances = 0;
        let vectorInstances = 0;
        const detailBounds = this._resolveDetailBounds(layout, config);
        for (const descriptor of this._descriptors) {
            const liveState = this._liveStates.get(descriptor.key);
            if (!liveState?.mapAvailability.available) continue;
            if (!this._isDescriptorEnabled(descriptor, config)) continue;
            // Morph Overview consumes the same neutral source through its dedicated
            // two-resolution surface renderer; generic glyphs would duplicate it.
            if (descriptor.groupId === "morph") continue;
            const enabledChannels = descriptor.source.channels.filter((channel) => (
                this._isChannelEnabled(descriptor, channel, config)
            ));
            if (enabledChannels.length === 0) continue;
            const channelIds = new Set(enabledChannels.map((channel) => channel.id));
            const channelById = new Map(enabledChannels.map((channel) => [channel.id, channel] as const));
            const counts: Record<WorldAuthoredSchematicDatumKind, number> = {
                scalar: 0,
                point: 0,
                volume: 0,
                edge: 0,
                vector: 0,
            };
            let total = 0;
            const islandLayer = descriptor.groupId === "islands";
            const budget = {
                maxTotal: islandLayer ? ISLAND_DATUM_CAPACITY : DEFAULT_DATUM_CAPACITY,
                maxScalars: DEFAULT_DATUM_CAPACITY,
                maxPoints: DEFAULT_DATUM_CAPACITY,
                maxVolumes: islandLayer ? ISLAND_DATUM_CAPACITY : DEFAULT_DATUM_CAPACITY,
                maxEdges: EDGE_CAPACITY,
                maxVectors: DEFAULT_VECTOR_CAPACITY,
            };
            descriptor.source.forEachWorldAuthoredSchematicDatum({
                bounds: layout.bounds,
                selectedPageBounds: layout.selectedPage.bounds,
                detailBounds,
                baseCellSize: layout.reference.baseCellSize,
                pageRing: config.page_ring_enabled ? config.page_ring : 0,
                budget,
                isChannelEnabled: (channelId) => channelIds.has(channelId),
            }, (datum) => {
                if (!channelIds.has(datum.channelId)) return total < budget.maxTotal;
                if (total >= budget.maxTotal) return false;
                const kindLimit = datum.kind === "scalar" ? budget.maxScalars
                    : datum.kind === "point" ? budget.maxPoints
                        : datum.kind === "volume" ? budget.maxVolumes
                            : datum.kind === "edge" ? budget.maxEdges
                                : budget.maxVectors;
                if (counts[datum.kind] >= kindLimit) return total < budget.maxTotal;
                const channel = channelById.get(datum.channelId);
                if (!channel) return total < budget.maxTotal;
                const result = this._writeDatum(
                    descriptor,
                    channel,
                    datum,
                    layout,
                    detailBounds,
                    config,
                    morphSurface,
                    liveState.mapAvailability.muted,
                );
                if (result.written) {
                    counts[datum.kind]++;
                    total++;
                    shown++;
                    edgeInstances += result.edgeInstances;
                    vectorInstances += result.vectorInstances;
                }
                return total < budget.maxTotal;
            });
        }
        this._finalizePools();
        this._lastShown = shown;
        this._lastEdgeInstances = edgeInstances;
        this._lastVectorInstances = vectorInstances;
        return {
            descriptors: this._descriptors.length,
            available,
            shown,
            edgeInstances,
            vectorInstances,
        };
    }

    dispose() {
        this._disposePools();
        Object.values(this._geometries).forEach((geometry) => geometry.dispose());
        this.clear();
    }

    private _layoutStateKey(
        layout: Readonly<WorldMapDocumentLayout>,
        config: Readonly<WorldMapConfig>,
    ) {
        const bounds = layout.bounds;
        const selected = layout.selectedPage.bounds;
        return [
            bounds.minX, bounds.minY, bounds.minZ,
            bounds.maxX, bounds.maxY, bounds.maxZ,
            selected.minX, selected.minY, selected.minZ,
            selected.maxX, selected.maxY, selected.maxZ,
            layout.reference.baseCellSize,
            config.page_ring_enabled ? config.page_ring : 0,
            config.show_disabled_layers ? 1 : 0,
            config.height_exaggeration,
            config.layer_stack_enabled ? 1 : 0,
            config.layer_lift_cells,
            config.layer_spacing_cells,
            config.wind_vector_scale_cells,
            config.wind_vector_thickness_cells,
        ].join(",");
    }

    private _resolveDetailBounds(
        layout: Readonly<WorldMapDocumentLayout>,
        config: Readonly<WorldMapConfig>,
    ): WorldMapBounds {
        const document = layout.bounds;
        const page = layout.selectedPage.bounds;
        const ring = config.page_ring_enabled ? Math.max(0, Math.round(config.page_ring)) : 0;
        const minX = Math.max(document.minX, page.minX - page.sizeX * ring);
        const maxX = Math.min(document.maxX, page.maxX + page.sizeX * ring);
        const minZ = Math.max(document.minZ, page.minZ - page.sizeZ * ring);
        const maxZ = Math.min(document.maxZ, page.maxZ + page.sizeZ * ring);
        return {
            minX,
            maxX,
            minY: page.minY,
            maxY: page.maxY,
            minZ,
            maxZ,
            centerX: (minX + maxX) * 0.5,
            centerY: page.centerY,
            centerZ: (minZ + maxZ) * 0.5,
            sizeX: Math.max(0.0001, maxX - minX),
            sizeY: page.sizeY,
            sizeZ: Math.max(0.0001, maxZ - minZ),
        };
    }

    private _resolvePresentationOffsets(config: Readonly<WorldMapConfig>) {
        this._presentationOffsetsCells.clear();
        if (!config.layer_stack_enabled) return;
        const activeDescriptors: WorldMapPresentationSlotDescriptor[] = [];
        for (const descriptor of this._descriptors) {
            const state = this._liveStates.get(descriptor.key);
            if (!state?.mapAvailability.available || !this._isDescriptorEnabled(descriptor, config)) continue;
            const hasEffectiveChannel = descriptor.source.channels.some((channel) => (
                (descriptor.groupId !== "morph" || channel.id === config.surface_mode)
                && this._isChannelEnabled(descriptor, channel, config)
            ));
            if (!hasEffectiveChannel) continue;
            activeDescriptors.push(descriptor);
        }
        resolveWorldMapPresentationSlotOffsets(
            activeDescriptors,
            config.layer_spacing_cells,
        ).forEach((offset, slotId) => {
            this._presentationOffsetsCells.set(slotId, offset);
        });
    }

    private _isDescriptorEnabled(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        config: Readonly<WorldMapConfig>,
    ) {
        return descriptor.groupId === "morph"
            ? config.show_surface
            : config.schematic_layers[descriptor.key] !== false;
    }

    private _isChannelEnabled(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        channel: Readonly<WorldAuthoredSchematicChannel>,
        config: Readonly<WorldMapConfig>,
    ) {
        const key = getWorldAuthoredSchematicChannelKey(
            descriptor.source.ownerId,
            descriptor.source.layerId,
            channel.id,
        );
        return Object.prototype.hasOwnProperty.call(config.schematic_channels, key)
            ? config.schematic_channels[key] !== false
            : channel.defaultEnabled;
    }

    private _writeDatum(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        channel: Readonly<WorldAuthoredSchematicChannel>,
        datum: Readonly<WorldAuthoredSchematicDatum>,
        layout: Readonly<WorldMapDocumentLayout>,
        detailBounds: Readonly<WorldMapBounds>,
        config: Readonly<WorldMapConfig>,
        morphSurface: MorphMeshMapProjectionProvider | null,
        muted: boolean,
    ) {
        const baseCellSize = layout.reference.baseCellSize;
        const ownerOffsetWorld = this.getDisplayOffsetCells(descriptor) * baseCellSize;
        if (datum.kind === "edge") {
            const windEdge = descriptor.groupId === "wind";
            const written = this._writeSegment(
                descriptor,
                "edge",
                datum.startX,
                datum.startY + ownerOffsetWorld,
                datum.startZ,
                datum.endX,
                datum.endY + ownerOffsetWorld,
                datum.endZ,
                Math.max(
                    0.002,
                    datum.thickness ?? baseCellSize * (windEdge ? 0.034 : 0.016),
                ),
                channel.color,
                muted,
                windEdge ? WIND_EDGE_INSTANCE_CAPACITY : EDGE_CAPACITY,
            );
            return { written, edgeInstances: written ? 1 : 0, vectorInstances: 0 };
        }
        if (datum.kind === "vector") {
            const rawLength = this._direction.set(
                datum.vectorX,
                datum.vectorY,
                datum.vectorZ,
            ).length();
            if (!(rawLength > 1e-6)) return { written: false, edgeInstances: 0, vectorInstances: 0 };
            const strength = Math.max(0.08, Math.min(4, finite(datum.strength ?? rawLength, rawLength)));
            const displayLength = baseCellSize * config.wind_vector_scale_cells * strength;
            this._direction.multiplyScalar(1 / rawLength);
            this._start.set(datum.startX, datum.startY + ownerOffsetWorld, datum.startZ);
            this._end.copy(this._start).addScaledVector(this._direction, displayLength);
            const thickness = Math.max(
                baseCellSize * 0.002,
                datum.thickness ?? baseCellSize * config.wind_vector_thickness_cells,
            );
            const shaftEnd = this._midpoint.copy(this._start).lerp(this._end, 0.78);
            const shaftWritten = this._writeSegment(
                descriptor,
                "vectorShaft",
                this._start.x,
                this._start.y,
                this._start.z,
                shaftEnd.x,
                shaftEnd.y,
                shaftEnd.z,
                thickness,
                channel.color,
                muted,
                DEFAULT_VECTOR_CAPACITY,
            );
            const headWritten = this._writeSegment(
                descriptor,
                "vectorHead",
                shaftEnd.x,
                shaftEnd.y,
                shaftEnd.z,
                this._end.x,
                this._end.y,
                this._end.z,
                thickness * 2.3,
                channel.color,
                muted,
                DEFAULT_VECTOR_CAPACITY,
            );
            return {
                written: shaftWritten || headWritten,
                edgeInstances: 0,
                vectorInstances: Number(shaftWritten) + Number(headWritten),
            };
        }
        if (datum.kind === "volume" && datum.shape !== "ellipsoid") {
            const edges = this._writeBoxEdges(
                descriptor,
                datum,
                channel.color,
                muted,
                baseCellSize,
                ownerOffsetWorld,
            );
            return { written: edges > 0, edgeInstances: edges, vectorInstances: 0 };
        }

        const value = datum.kind === "scalar"
            ? Math.max(0.04, Math.min(1, finite(datum.value, 1)))
            : datum.kind === "point"
                ? Math.max(0.04, Math.min(1, finite(datum.value ?? 1, 1)))
                : Math.max(0.04, Math.min(1, finite(datum.value ?? 1, 1)));
        const surface = datum.kind === "scalar" || (datum.kind === "point" && datum.surface === true);
        let centerY = datum.centerY;
        if (surface && morphSurface?.sampleMorphMeshMapPoint(
            datum.centerX,
            datum.centerZ,
            this._surfaceSample,
        )) {
            centerY = this._surfaceSample.worldY;
        }
        const pivotY = layout.reference.originWorld.y;
        centerY = pivotY + (centerY - pivotY) * config.height_exaggeration
            + ownerOffsetWorld;
        const isGrassDensity = descriptor.groupId === "grass" && datum.kind === "scalar";
        const isIslandVolume = descriptor.groupId === "islands" && datum.kind === "volume";
        const isIslandDetail = isIslandVolume && this._volumeOverlapsBounds(datum, detailBounds);
        const poolId = datum.kind === "scalar"
            ? (isGrassDensity ? "grassDensity" : "scalar")
            : datum.kind === "volume"
                ? (isIslandVolume
                    ? (isIslandDetail ? "islandDetail" : "islandOverview")
                    : "volume")
                : datum.glyph ?? "point";
        const poolCapacity = poolId === "islandOverview"
            ? ISLAND_OVERVIEW_CAPACITY
            : poolId === "islandDetail" ? ISLAND_DETAIL_CAPACITY : DEFAULT_DATUM_CAPACITY;
        const pool = this._getPool(descriptor, poolId, muted, poolCapacity);
        if (pool.count >= poolCapacity) {
            return { written: false, edgeInstances: 0, vectorInstances: 0 };
        }
        const sizeX = Math.max(0.02, Math.abs(finite(datum.sizeX, 1)));
        const sizeZ = Math.max(0.02, Math.abs(finite(datum.sizeZ, 1)));
        const sizeY = datum.kind === "scalar"
            ? Math.max(0.02, baseCellSize * 0.012)
            : Math.max(0.02, Math.abs(finite(datum.sizeY, 1)));
        this._position.set(
            datum.centerX,
            centerY + (isGrassDensity
                ? baseCellSize * 0.012
                : datum.kind === "point" && (poolId === "tree" || poolId === "shrub")
                    ? sizeY * 0.5
                    : 0),
            datum.centerZ,
        );
        if (poolId === "islandOverview") {
            const footprint = Math.max(sizeX, sizeZ);
            const markerSize = Math.max(
                baseCellSize * 0.08,
                Math.min(baseCellSize * 0.34, footprint * 0.16),
            );
            this._scale.set(markerSize, markerSize * 1.2, markerSize);
        } else {
            this._scale.set(
                isGrassDensity ? sizeX : sizeX * value,
                isGrassDensity ? 1 : sizeY * (datum.kind === "volume" ? value : 1),
                isGrassDensity ? sizeZ : sizeZ * value,
            );
        }
        this._rotation.identity();
        this._matrix.compose(this._position, this._rotation, this._scale);
        pool.mesh.setMatrixAt(pool.count, this._matrix);
        this._writePoolColor(
            pool,
            channel.color,
            muted,
            pool.count,
            isGrassDensity ? value : null,
            descriptor.groupId === "islands",
        );
        pool.count++;
        return { written: true, edgeInstances: 0, vectorInstances: 0 };
    }

    private _writeBoxEdges(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        volume: Extract<WorldAuthoredSchematicDatum, { kind: "volume" }>,
        color: string | number,
        muted: boolean,
        baseCellSize: number,
        ownerOffsetWorld: number,
    ) {
        const hx = Math.abs(volume.sizeX) * 0.5;
        const hy = Math.abs(volume.sizeY) * 0.5;
        const hz = Math.abs(volume.sizeZ) * 0.5;
        if (!(hx > 0 && hy > 0 && hz > 0)) return 0;
        const x0 = volume.centerX - hx;
        const x1 = volume.centerX + hx;
        const y0 = volume.centerY - hy + ownerOffsetWorld;
        const y1 = volume.centerY + hy + ownerOffsetWorld;
        const z0 = volume.centerZ - hz;
        const z1 = volume.centerZ + hz;
        const thickness = descriptor.groupId === "wind"
            ? baseCellSize * 0.034
            : baseCellSize * 0.018;
        const capacity = descriptor.groupId === "wind"
            ? WIND_EDGE_INSTANCE_CAPACITY
            : EDGE_CAPACITY;
        const edges = [
            [x0, y0, z0, x1, y0, z0], [x1, y0, z0, x1, y0, z1],
            [x1, y0, z1, x0, y0, z1], [x0, y0, z1, x0, y0, z0],
            [x0, y1, z0, x1, y1, z0], [x1, y1, z0, x1, y1, z1],
            [x1, y1, z1, x0, y1, z1], [x0, y1, z1, x0, y1, z0],
            [x0, y0, z0, x0, y1, z0], [x1, y0, z0, x1, y1, z0],
            [x1, y0, z1, x1, y1, z1], [x0, y0, z1, x0, y1, z1],
        ] as const;
        let written = 0;
        for (const edge of edges) {
            if (this._writeSegment(
                descriptor,
                "edge",
                edge[0], edge[1], edge[2], edge[3], edge[4], edge[5],
                thickness,
                color,
                muted,
                capacity,
            )) written++;
        }
        return written;
    }

    private _writeSegment(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        poolId: "edge" | "vectorShaft" | "vectorHead",
        startX: number,
        startY: number,
        startZ: number,
        endX: number,
        endY: number,
        endZ: number,
        thickness: number,
        color: string | number,
        muted: boolean,
        capacity = EDGE_CAPACITY,
    ) {
        this._start.set(startX, startY, startZ);
        this._end.set(endX, endY, endZ);
        this._direction.subVectors(this._end, this._start);
        const length = this._direction.length();
        if (!(length > 1e-6)) return false;
        const pool = this._getPool(descriptor, poolId, muted, capacity);
        if (pool.count >= capacity) return false;
        this._direction.multiplyScalar(1 / length);
        this._rotation.setFromUnitVectors(UNIT_Y, this._direction);
        this._midpoint.addVectors(this._start, this._end).multiplyScalar(0.5);
        this._scale.set(thickness, length, thickness);
        this._matrix.compose(this._midpoint, this._rotation, this._scale);
        pool.mesh.setMatrixAt(pool.count, this._matrix);
        this._writePoolColor(
            pool,
            color,
            muted,
            pool.count,
            null,
            descriptor.groupId === "wind" || descriptor.groupId === "islands",
        );
        pool.count++;
        return true;
    }

    private _getPool(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        poolId: string,
        muted: boolean,
        capacity: number,
    ) {
        let descriptorPools = this._pools.get(descriptor.key);
        if (!descriptorPools) {
            descriptorPools = new Map();
            this._pools.set(descriptor.key, descriptorPools);
        }
        let pool = descriptorPools.get(poolId);
        if (pool) {
            this._configurePoolMaterial(pool.material, descriptor, poolId, muted);
            return pool;
        }
        const geometry = this._geometries[poolId] ?? this._geometries.point;
        const material = new MeshBasicMaterial({
            color: 0xffffff,
            depthTest: true,
        });
        this._configurePoolMaterial(material, descriptor, poolId, muted);
        const mesh = new InstancedMesh(geometry, material, capacity);
        mesh.name = `WorldMapSchematic:${descriptor.key}:${poolId}`;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.visible = false;
        mesh.renderOrder = 100 + Math.max(0, WORLD_MAP_OWNER_GROUP_ORDER.indexOf(descriptor.groupId));
        pool = { mesh, material, count: 0 };
        descriptorPools.set(poolId, pool);
        this.add(mesh);
        return pool;
    }

    private _writePoolColor(
        pool: Readonly<ShapePool>,
        color: string | number,
        muted: boolean,
        index: number,
        density: number | null = null,
        preserveMutedHue = false,
    ) {
        this._instanceColor.set(color);
        if (density != null) {
            const density01 = Math.max(0, Math.min(1, density));
            this._instanceColor.getHSL(this._colorHsl);
            const lowSaturation = Math.max(0.58, this._colorHsl.s * 0.8);
            this._instanceColor.setHSL(
                this._colorHsl.h,
                lowSaturation + (Math.min(1, Math.max(0.82, this._colorHsl.s)) - lowSaturation) * density01,
                0.16 + 0.42 * density01,
            );
        }
        if (muted) {
            this._instanceColor.getHSL(this._colorHsl);
            this._instanceColor.setHSL(
                this._colorHsl.h,
                this._colorHsl.s * (preserveMutedHue ? 0.68 : 0.3),
                Math.min(1, 0.04 + this._colorHsl.l * 0.82),
            );
        }
        pool.mesh.setColorAt(index, this._instanceColor);
    }

    private _configurePoolMaterial(
        material: MeshBasicMaterial,
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        poolId: string,
        muted: boolean,
    ) {
        const grassDensity = descriptor.groupId === "grass" && poolId === "grassDensity";
        const islandProxy = descriptor.groupId === "islands"
            && (poolId === "islandOverview" || poolId === "islandDetail");
        const islandDetail = descriptor.groupId === "islands" && poolId === "islandDetail";
        const authoredLine = poolId === "edge" || poolId === "vectorShaft" || poolId === "vectorHead";
        const windLine = descriptor.groupId === "wind" && authoredLine;
        const baseOpacity = grassDensity
            ? 0.62
            : islandProxy
                ? islandDetail ? 0.28 : 0.82
                : authoredLine
                    ? windLine ? 0.96 : 0.86
                    : 1;
        const transparent = islandProxy || authoredLine || muted || baseOpacity < 1;
        const depthWrite = islandProxy || authoredLine ? false : !transparent;
        const depthTest = !windLine;
        const side = islandProxy ? DoubleSide : FrontSide;
        const toneMapped = !(islandProxy || windLine);
        const opacity = muted ? baseOpacity * 0.34 : baseOpacity;
        const needsUpdate = material.transparent !== transparent
            || material.depthWrite !== depthWrite
            || material.depthTest !== depthTest
            || material.side !== side
            || material.toneMapped !== toneMapped
            || material.wireframe !== false;
        material.transparent = transparent;
        material.depthWrite = depthWrite;
        material.depthTest = depthTest;
        material.side = side;
        material.toneMapped = toneMapped;
        material.opacity = opacity;
        material.wireframe = false;
        if (needsUpdate) material.needsUpdate = true;
    }

    private _volumeOverlapsBounds(
        volume: Extract<WorldAuthoredSchematicDatum, { kind: "volume" }>,
        bounds: Readonly<WorldMapBounds>,
    ) {
        const halfX = Math.abs(volume.sizeX) * 0.5;
        const halfY = Math.abs(volume.sizeY) * 0.5;
        const halfZ = Math.abs(volume.sizeZ) * 0.5;
        return volume.centerX + halfX >= bounds.minX
            && volume.centerX - halfX <= bounds.maxX
            && volume.centerY + halfY >= bounds.minY
            && volume.centerY - halfY <= bounds.maxY
            && volume.centerZ + halfZ >= bounds.minZ
            && volume.centerZ - halfZ <= bounds.maxZ;
    }

    private _getLiveState(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
    ): Readonly<WorldMapRepresentationLayerGuiState> | null {
        return this._liveStates.get(descriptor.key) ?? null;
    }

    private _refreshLiveState(
        descriptor: Readonly<WorldMapSchematicLayerDescriptor>,
        showDisabledLayers: boolean,
    ): Readonly<WorldMapRepresentationLayerGuiState> {
        const representationSnapshot = descriptor.representation.getChunkRepresentationSnapshot();
        const sourceSnapshot = descriptor.source.getWorldAuthoredSchematicSnapshot();
        let state = this._liveStates.get(descriptor.key);
        if (!state) {
            state = {
                snapshot: representationSnapshot,
                sourceSnapshot,
                mapAvailability: {
                    available: false,
                    sourceAvailable: false,
                    reason: "",
                    muted: false,
                },
            };
            this._liveStates.set(descriptor.key, state);
        }
        state.snapshot = representationSnapshot;
        state.sourceSnapshot = sourceSnapshot;
        const availability = resolveWorldMapSchematicMapAvailability(
            descriptor,
            representationSnapshot,
            showDisabledLayers,
            sourceSnapshot,
        );
        Object.assign(state.mapAvailability as MutableMapAvailability, availability);
        return state;
    }

    private _resetPoolCounts() {
        this._pools.forEach((pools) => pools.forEach((pool) => { pool.count = 0; }));
    }

    private _finalizePools() {
        this._pools.forEach((pools) => pools.forEach((pool) => {
            pool.mesh.count = pool.count;
            pool.mesh.visible = pool.count > 0;
            if (pool.count <= 0) return;
            pool.mesh.instanceMatrix.needsUpdate = true;
            if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
            pool.mesh.computeBoundingSphere();
        }));
    }

    private _hidePools() {
        this._pools.forEach((pools) => pools.forEach((pool) => {
            pool.mesh.count = 0;
            pool.mesh.visible = false;
        }));
    }

    private _disposePools() {
        this._pools.forEach((pools) => pools.forEach((pool) => {
            pool.mesh.removeFromParent();
            pool.mesh.dispose();
            pool.material.dispose();
        }));
        this._pools.clear();
    }
}
