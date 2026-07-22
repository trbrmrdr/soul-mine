import {
    Box3,
    Camera,
    DoubleSide,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    RawShaderMaterial,
    Sphere,
    Vector2,
    Vector3,
} from "three";

import { EditsPlaneGeometry } from "../EditsPlaneGeometry";
import type {
    IslandSurfaceContext,
    IslandSurfaceRecordView,
} from "../IslandField/IslandFieldSurfaceContext";
import {
    getIslandFieldBoundaryRadiusAtAngle,
    getIslandFieldHorizontalExtent,
    hashIslandFieldCell,
    sampleIslandFieldSurface,
    type IslandFieldSurfaceSample,
} from "../IslandField/IslandFieldGenerator";
import type { WorldVolumeResidencyTier } from "../WorldWind/WorldVolumeGrid";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import type {
    WorldLayerRecordSnapshot,
    WorldLayerRecordVisitor,
    WorldLayerTier,
} from "../WorldField/WorldLayerSnapshot";
import type { GrassIslandSurfaceConfig } from "./GrassConfig";
import type { GrassInteractionState } from "../Hero/HeroMotionTypes";
import { GRASS_ROOT_DENSITY_ATTRIBUTE } from "./GrassBladeMaterial";

type IslandGrassBand = "near" | "mid" | "far";
type MutableWorldLayerRecordSnapshot = {
    -readonly [Key in keyof WorldLayerRecordSnapshot]: WorldLayerRecordSnapshot[Key];
};

type IslandGrassEntry = {
    key: string;
    band: IslandGrassBand;
    layoutKey: string;
    allocation: number;
    mesh: Mesh;
    instances: number;
    outgoingMesh: Mesh | null;
    outgoingInstances: number;
};

export type IslandGrassBudgetRequest = {
    key: string;
    band: IslandGrassBand;
    visible: boolean;
    requested: number;
    layoutKey: string;
};

export type IslandGrassBudgetExisting = {
    key: string;
    band: IslandGrassBand;
    allocation: number;
    layoutKey: string;
};

export type IslandGrassRendererParams = {
    uniforms: AnyUniformMap;
    vertexShader: string;
    fragmentShader: string;
};

export type IslandGrassUpdateInput = {
    islandField: IslandSurfaceContext | null;
    camera: Camera | null;
    config: GrassIslandSurfaceConfig;
    nearPerChunk: number;
    midPerChunk: number;
    farPerChunk: number;
    bladeW: number;
    bladeH: number;
    densityKey?: string;
    sampleDensityAtField?: ((fieldX: number, fieldZ: number) => number) | null;
    heroInteraction?: GrassInteractionState | null;
    interaction?: {
        enabled: boolean;
        radius: number;
        softness: number;
        reactHeight: number;
        pressure: number;
    };
};

const BAND_JOINTS: Record<IslandGrassBand, number> = {
    near: 10,
    mid: 5,
    far: 2,
};
const BAND_ORDER: Record<IslandGrassBand, number> = { near: 0, mid: 1, far: 2 };
const ORDERED_BANDS: IslandGrassBand[] = ["near", "mid", "far"];
const TAU = Math.PI * 2;
const R2_X = 0.7548776662466927;
const R2_Z = 0.5698402909980532;
const fract = (value: number) => value - Math.floor(value);

const normalizeAllocation = (value: number) => Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;

/**
 * Stable priority allocator for the independent island-grass instance budget.
 *
 * Bands are processed Near -> Mid -> Far. Inside each band, records in the
 * current camera frustum are processed before prepared offscreen records, while
 * stable allocations with the same layout are preserved inside each visibility
 * class. A newly visible Near may therefore consume lower-band/offscreen budget
 * without proportionally reshuffling all sibling records.
 */
export function allocateIslandGrassBudget(
    requests: readonly IslandGrassBudgetRequest[],
    existing: readonly IslandGrassBudgetExisting[],
    maxInstances: number,
) {
    const allocations = new Map<string, number>();
    const existingByKey = new Map(existing.map(entry => [entry.key, entry]));
    const sortedRequests = requests
        .filter(request => normalizeAllocation(request.requested) > 0)
        .slice()
        .sort((a, b) => BAND_ORDER[a.band] - BAND_ORDER[b.band]
            || a.key.localeCompare(b.key));
    let remaining = normalizeAllocation(maxInstances);

    ORDERED_BANDS.forEach((band) => {
        const bandRequests = sortedRequests.filter(request => request.band === band);
        [true, false].forEach((visible) => {
            const priorityRequests = bandRequests.filter(request => request.visible === visible);
            const stable: Array<{
                request: IslandGrassBudgetRequest;
                existing: IslandGrassBudgetExisting;
            }> = [];
            const fresh: IslandGrassBudgetRequest[] = [];

            priorityRequests.forEach((request) => {
                const previous = existingByKey.get(request.key);
                if (previous
                    && previous.band === request.band
                    && previous.layoutKey === request.layoutKey) {
                    stable.push({ request, existing: previous });
                } else {
                    fresh.push(request);
                }
            });

            stable.forEach(({ request, existing: previous }) => {
                const count = Math.min(
                    normalizeAllocation(request.requested),
                    normalizeAllocation(previous.allocation),
                    remaining,
                );
                allocations.set(request.key, count);
                remaining -= count;
            });

            fresh.forEach((request) => {
                const count = Math.min(normalizeAllocation(request.requested), remaining);
                allocations.set(request.key, count);
                remaining -= count;
            });

            stable.forEach(({ request }) => {
                const current = allocations.get(request.key) ?? 0;
                const growth = Math.min(
                    normalizeAllocation(request.requested) - current,
                    remaining,
                );
                if (growth <= 0) return;
                allocations.set(request.key, current + growth);
                remaining -= growth;
            });
        });
    });

    return allocations;
}

const mulberry32 = (seed: number) => {
    let value = seed >>> 0;
    return () => {
        value = (value + 0x6D2B79F5) | 0;
        let result = Math.imul(value ^ (value >>> 15), 1 | value);
        result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
        return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
};

const tierToBand = (tier: WorldVolumeResidencyTier): IslandGrassBand | null => {
    if (tier === "near" || tier === "mid" || tier === "far") return tier;
    return null;
};

const surfaceSample: IslandFieldSurfaceSample = {
    radial: 0,
    inside: false,
    top: 0,
    bottom: 0,
    sideDistance: 0,
};
const belowCameraSample: IslandFieldSurfaceSample = {
    radial: 0,
    inside: false,
    top: 0,
    bottom: 0,
    sideDistance: 0,
};

/** Grass-owned adapter for analytic IslandField top surfaces. */
export class IslandGrassRenderer extends Group {
    readonly monitors = {
        records: 0,
        visible_records: 0,
        instances: 0,
        resident_instances: 0,
        visible_instances: 0,
        requested_instances: 0,
        rebuilds: 0,
        budget_limited: "no",
        /** Точная память instance-атрибутов (11 float32 + normalized rootDensity = 45 B). */
        buffer_kb: 0,
    };
    readonly worldLayerState = {
        topologyRevision: 0,
        retainedRecordCount: 0,
        enteringRecords: 0,
        retiringRecords: 0,
    };

    private readonly _uniforms: AnyUniformMap;
    private readonly _material: RawShaderMaterial;
    private readonly _entries = new Map<string, IslandGrassEntry>();
    private readonly _bladeGeometries: Partial<Record<IslandGrassBand, EditsPlaneGeometry>> = {};
    private readonly _rootWorld = new Vector3();
    private readonly _rootLocal = new Vector3();
    private readonly _cameraWorld = new Vector3();
    private readonly _interactionSurface: IslandFieldSurfaceSample = {
        radial: 0,
        inside: false,
        top: 0,
        bottom: 0,
        sideDistance: 0,
    };
    private _lastIslandField: IslandSurfaceContext | null = null;
    private _lastCellSize = 1;
    private readonly _recordSnapshot: WorldLayerRecordSnapshot = {
        key: "",
        topologyRevision: 0,
        cellX: 0,
        cellY: 0,
        cellZ: 0,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        halfX: 0,
        halfY: 0,
        halfZ: 0,
        tier: "none",
        phase: "hidden",
        presenceLinear: 0,
        presenceRender: 0,
        lodProgress: 1,
        prepared: false,
        frustumVisible: false,
        submitted: false,
        population: 0,
        releaseReason: null,
    };
    private _bladeKey = "";

    constructor(params: IslandGrassRendererParams) {
        super();
        this.name = "IslandGrassRenderer";
        // Share live visual/wind values, but own every 2D interaction uniform:
        // the current atlas has no Y/record key and would bend stacked islands.
        this._uniforms = {
            ...params.uniforms,
            uInteractionEnabled: { value: 0 },
            uInteractionPulseEnabled: { value: 0 },
            uInteractionPulseSpreadEnabled: { value: 0 },
            uGrassGroundMaskEnabled: { value: 0 },
            uGroundHeightMaskEnabled: { value: 0 },
            uLodExperimental: { value: 0 },
            uOrganicRootsEnabled: { value: 0 },
            uGrassChunkFade: { value: 1 },
            uGrassSourcePerChunk: { value: 1 },
            uLodPerChunk: { value: new Vector3(1, 1, 1) },
            uIslandInteractionEnabled: { value: 0 },
            uIslandInteractionCenter: { value: new Vector2() },
            uIslandInteractionDirection: { value: new Vector2(0, 1) },
            uIslandInteractionRadius: { value: 0 },
            uIslandInteractionSoftness: { value: 0 },
            uIslandInteractionStrength: { value: 0 },
            uIslandLodProgress: { value: 1 },
            uIslandLodRole: { value: 0 },
        };
        this._material = new RawShaderMaterial({
            side: DoubleSide,
            depthTest: true,
            depthWrite: true,
            uniforms: this._uniforms,
            defines: { CAMERA_TILE: "", ISLAND_SURFACE: "" },
            vertexShader: params.vertexShader,
            fragmentShader: params.fragmentShader,
        });
        this._material.name = "Grass:IslandSurface";
    }

    update(input: IslandGrassUpdateInput) {
        const islandField = input.islandField;
        this._lastIslandField = islandField;
        if (!input.config.enabled || !islandField?.config.enabled) {
            this._releaseEntries();
            this.visible = false;
            this._clearCurrentMonitors();
            this.worldLayerState.retainedRecordCount = 0;
            this.worldLayerState.enteringRecords = 0;
            this.worldLayerState.retiringRecords = 0;
            return;
        }
        this.visible = true;
        const cellSize = islandField.getCellSize();
        this._lastCellSize = cellSize;
        islandField.getWorldRootPosition(this._rootWorld);
        this._rootLocal.copy(this._rootWorld);
        if (this.parent) {
            this.parent.updateWorldMatrix(true, false);
            this.parent.worldToLocal(this._rootLocal);
        }
        this.position.copy(this._rootLocal);
        input.camera?.getWorldPosition(this._cameraWorld);
        this._syncBladeGeometries(input.bladeW, input.bladeH);

        const records: Array<{
            record: IslandSurfaceRecordView;
            band: IslandGrassBand;
            requested: number;
            layoutKey: string;
        }> = [];
        const recordsByKey = new Map<string, IslandSurfaceRecordView>();
        islandField.forEachRecord((record) => {
            recordsByKey.set(record.key, record);
            const band = tierToBand(record.tier);
            if (!band || !record.retained || !record.hasMesh) return;
            const perChunk = band === "near"
                ? input.nearPerChunk
                : band === "mid"
                    ? input.midPerChunk
                    : input.farPerChunk;
            const footprintCells = Math.max(
                0.2,
                Math.PI * record.shape.radiusXCells * record.shape.radiusZCells,
            );
            const requested = Math.max(
                0,
                Math.round(perChunk * footprintCells * input.config.density_scale),
            );
            if (requested > 0) {
                records.push({
                    record,
                    band,
                    requested,
                    layoutKey: this._makeLayoutKey(
                        record,
                        band,
                        cellSize,
                        input.config.edge_inset,
                        input.config.use_density_map ? input.densityKey ?? "density" : "uniform",
                    ),
                });
            }
        });
        records.sort((a, b) => BAND_ORDER[a.band] - BAND_ORDER[b.band]
            || a.record.key.localeCompare(b.record.key));
        const requestedTotal = records.reduce((sum, item) => sum + item.requested, 0);
        const budget = Math.max(0, Math.floor(input.config.max_instances));
        const allocations = allocateIslandGrassBudget(
            records.map(({ record, band, requested, layoutKey }) => ({
                key: record.key,
                band,
                visible: record.frustumVisible || record.visible,
                requested,
                layoutKey,
            })),
            [...this._entries.values()].map(entry => ({
                key: entry.key,
                band: entry.band,
                allocation: entry.allocation,
                layoutKey: entry.layoutKey,
            })),
            budget,
        );
        const desired = new Set<string>();
        let allocatedInstances = 0;
        let actualInstances = 0;
        let visibleInstances = 0;
        let visibleRecords = 0;

        records.forEach(({ record, band, layoutKey }) => {
            const count = allocations.get(record.key) ?? 0;
            if (count <= 0) return;
            desired.add(record.key);
            let entry = this._entries.get(record.key);
            if (!entry || entry.layoutKey !== layoutKey || entry.allocation !== count) {
                let outgoingMesh: Mesh | null = null;
                let outgoingInstances = 0;
                const isLodReplacement = entry
                    && entry.band !== band
                    && record.lodProgress < 0.9999;
                if (isLodReplacement && entry) {
                    if (entry.outgoingMesh) this._disposeEntryMesh(entry.outgoingMesh);
                    outgoingMesh = entry.mesh;
                    outgoingInstances = entry.instances;
                    this._entries.delete(entry.key);
                } else if (entry) {
                    this._removeEntry(entry);
                }
                entry = this._createEntry(
                    record,
                    band,
                    count,
                    cellSize,
                    input.config.edge_inset,
                    layoutKey,
                    input.config.use_density_map ? input.sampleDensityAtField : null,
                );
                entry.outgoingMesh = outgoingMesh;
                entry.outgoingInstances = outgoingInstances;
                this._entries.set(record.key, entry);
                this.monitors.rebuilds++;
            }
            entry.mesh.userData.islandGrassRetiringLodRole = 0;
            entry.mesh.userData.islandGrassRetiringLodProgress = 1;
            this._syncEntryForRecord(entry, record, cellSize, input);
            allocatedInstances += entry.allocation;
            actualInstances += entry.instances + entry.outgoingInstances;
            if (entry.mesh.visible) visibleInstances += entry.instances;
            if (entry.outgoingMesh?.visible) visibleInstances += entry.outgoingInstances;
            if (entry.mesh.visible || entry.outgoingMesh?.visible) visibleRecords++;
        });

        this._entries.forEach((entry) => {
            if (desired.has(entry.key)) return;
            const record = recordsByKey.get(entry.key);
            const retiringWithShell = record
                && (!record.retained || tierToBand(record.tier) === null)
                && record.hasMesh
                && record.renderFade > 0.0001;
            if (!retiringWithShell || !record) {
                this._removeEntry(entry);
                return;
            }

            // Preload/outside не создаёт новую запись. Но уже существующая Far
            // остаётся связана с уходящей shell до нулевого общего presence.
            this._collapseRetiringLod(entry, record);
            this._syncRetiringEntryForRecord(entry, record, cellSize, input);
            actualInstances += entry.instances;
            if (entry.mesh.visible) visibleInstances += entry.instances;
            if (entry.mesh.visible) visibleRecords++;
        });
        this._enforceTransientInstanceCap(budget, desired);
        // The pressure path above runs only during overlapping world-edge and
        // LOD transitions. Recount from submitted instanceCount so monitors are
        // an exact GPU-side contract rather than an estimate made before trim.
        actualInstances = 0;
        visibleInstances = 0;
        visibleRecords = 0;
        let enteringRecords = 0;
        let retiringRecords = 0;
        // 11 float32 + normalized effective-density byte на инстанс.
        const instanceBytes = 45;
        let bufferBytes = 0;
        this._entries.forEach((entry) => {
            actualInstances += entry.instances + entry.outgoingInstances;
            bufferBytes += (entry.instances + entry.outgoingInstances) * instanceBytes;
            if (entry.mesh.visible) visibleInstances += entry.instances;
            if (entry.outgoingMesh?.visible) visibleInstances += entry.outgoingInstances;
            if (entry.mesh.visible || entry.outgoingMesh?.visible) visibleRecords++;
            const record = recordsByKey.get(entry.key);
            if (!record) return;
            if (!record.retained) retiringRecords++;
            else if (record.renderFade < 0.999999) enteringRecords++;
        });
        this.monitors.records = this._entries.size;
        this.monitors.visible_records = visibleRecords;
        this.monitors.instances = allocatedInstances;
        this.monitors.resident_instances = actualInstances;
        this.monitors.visible_instances = visibleInstances;
        this.monitors.requested_instances = requestedTotal;
        this.monitors.budget_limited = allocatedInstances < requestedTotal ? "yes" : "no";
        this.monitors.buffer_kb = bufferBytes / 1024;
        this.worldLayerState.topologyRevision = islandField.metrics.residencyRevision;
        this.worldLayerState.retainedRecordCount = this._entries.size;
        this.worldLayerState.enteringRecords = enteringRecords;
        this.worldLayerState.retiringRecords = retiringRecords;
    }

    /**
     * Read-only Grass-проекция IslandField records. Presence принадлежит
     * IslandField: здесь нет второго таймера, curve или release lifecycle.
     */
    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        const islandField = this._lastIslandField;
        if (!islandField) return;
        const cellSize = this._lastCellSize;
        const snapshot = this._recordSnapshot as MutableWorldLayerRecordSnapshot;
        islandField.forEachRecord((record) => {
            const entry = this._entries.get(record.key);
            if (!entry) return;
            // World Map получает полный логический footprint записи. Visual
            // renderScale/fade не должен схлопывать retained proxy до нуля.
            const horizontal = getIslandFieldHorizontalExtent(record.shape, cellSize);
            const top = record.shape.topReliefCells * cellSize;
            const bottom = (
                record.shape.edgeDepthCells + record.shape.coreDepthCells
            ) * cellSize;
            const presence = Math.max(0, Math.min(1, record.renderFade));
            snapshot.key = record.key;
            snapshot.topologyRevision = islandField.metrics.residencyRevision;
            snapshot.cellX = record.cellX;
            snapshot.cellY = record.cellY;
            snapshot.cellZ = record.cellZ;
            snapshot.centerX = this._rootWorld.x + record.localX;
            snapshot.centerY = this._rootWorld.y + record.localY + (top - bottom) * 0.5;
            snapshot.centerZ = this._rootWorld.z + record.localZ;
            snapshot.halfX = horizontal;
            snapshot.halfY = Math.max(0.01, (top + bottom) * 0.5);
            snapshot.halfZ = horizontal;
            snapshot.tier = record.tier as WorldLayerTier;
            snapshot.phase = record.retained
                ? "resident"
                : presence > 0.000001
                    ? "retiring"
                    : "hidden";
            snapshot.presenceLinear = presence;
            snapshot.presenceRender = record.retained ? 1 : presence;
            snapshot.lodProgress = Math.max(0, Math.min(1, record.lodProgress));
            snapshot.prepared = record.hasMesh;
            snapshot.frustumVisible = record.frustumVisible;
            snapshot.submitted = entry.mesh.visible || entry.outgoingMesh?.visible === true;
            snapshot.population = entry.instances + entry.outgoingInstances;
            snapshot.releaseReason = record.retained ? null : "outside_window";
            visit(snapshot);
        });
    }

    private _makeLayoutKey(
        record: IslandSurfaceRecordView,
        band: IslandGrassBand,
        cellSize: number,
        edgeInset: number,
        densityKey = "uniform",
    ) {
        const shape = record.shape;
        return [
            band,
            Math.max(0, cellSize).toFixed(5),
            edgeInset.toFixed(4),
            densityKey,
            this._bladeKey,
            shape.radiusXCells.toFixed(5),
            shape.radiusZCells.toFixed(5),
            shape.rotation.toFixed(5),
            shape.topReliefCells.toFixed(5),
            shape.edgeDepthCells.toFixed(5),
            shape.coreDepthCells.toFixed(5),
            shape.undersidePower.toFixed(5),
            shape.boundaryIrregularity.toFixed(5),
            shape.boundarySmoothness.toFixed(5),
            Math.round(shape.contourSegments),
            shape.phaseA.toFixed(5),
            shape.phaseB.toFixed(5),
            shape.detailPhase.toFixed(5),
            shape.islandType,
        ].join("|");
    }

    private _createEntry(
        record: IslandSurfaceRecordView,
        band: IslandGrassBand,
        count: number,
        cellSize: number,
        edgeInset: number,
        layoutKey: string,
        sampleDensityAtField: ((fieldX: number, fieldZ: number) => number) | null = null,
    ): IslandGrassEntry {
        const geometry = this._createGeometry(
            record,
            band,
            count,
            cellSize,
            edgeInset,
            sampleDensityAtField,
        );
        const mesh = new Mesh(geometry, this._material);
        mesh.name = `IslandGrass:${record.key}:${band}`;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.islandGrassFade = record.renderFade;
        mesh.onBeforeRender = () => {
            this._uniforms.uGrassChunkFade.value = Number(mesh.userData.islandGrassFade) || 0;
            const lodProgress = Number(mesh.userData.islandGrassLodProgress);
            const lodRole = Number(mesh.userData.islandGrassLodRole);
            this._uniforms.uIslandLodProgress.value = Number.isFinite(lodProgress)
                ? Math.max(0, Math.min(1, lodProgress))
                : 1;
            this._uniforms.uIslandLodRole.value = Number.isFinite(lodRole) ? lodRole : 0;
            const interaction = mesh.userData.islandGrassInteraction;
            const interactionEnabled = interaction?.enabled === true;
            this._uniforms.uIslandInteractionEnabled.value = interactionEnabled ? 1 : 0;
            this._uniforms.uIslandInteractionCenter.value.set(
                Number(interaction?.centerX) || 0,
                Number(interaction?.centerZ) || 0,
            );
            this._uniforms.uIslandInteractionDirection.value.set(
                Number(interaction?.directionX) || 0,
                Number(interaction?.directionZ) || 1,
            );
            this._uniforms.uIslandInteractionRadius.value = interactionEnabled
                ? Math.max(0, Number(interaction.radius) || 0)
                : 0;
            this._uniforms.uIslandInteractionSoftness.value = interactionEnabled
                ? Math.max(0, Number(interaction.softness) || 0)
                : 0;
            this._uniforms.uIslandInteractionStrength.value = interactionEnabled
                ? Math.max(0, Number(interaction.strength) || 0)
                : 0;
            this._material.uniformsNeedUpdate = true;
        };
        this.add(mesh);
        return {
            key: record.key,
            band,
            layoutKey,
            allocation: count,
            mesh,
            instances: geometry.instanceCount,
            outgoingMesh: null,
            outgoingInstances: 0,
        };
    }

    private _createGeometry(
        record: IslandSurfaceRecordView,
        band: IslandGrassBand,
        count: number,
        cellSize: number,
        edgeInset: number,
        sampleDensityAtField: ((fieldX: number, fieldZ: number) => number) | null = null,
    ) {
        const blade = this._bladeGeometries[band]!;
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(blade.index);
        geometry.attributes.position = blade.attributes.position;
        geometry.attributes.uv = blade.attributes.uv;
        const offsets: number[] = [];
        const orientations: number[] = [];
        const stretches: number[] = [];
        const sins: number[] = [];
        const cosines: number[] = [];
        const ranks: number[] = [];
        const densities: number[] = [];
        const seed = Math.floor(hashIslandFieldCell(
            record.cellX,
            record.cellY,
            record.cellZ,
            0x51A7,
            211,
        ) * 0xffffffff) >>> 0;
        const random = mulberry32(seed);
        const phaseX = random();
        const phaseZ = random();
        const acceptedRadial = Math.max(0.05, 1 - Math.max(0, Math.min(0.45, edgeInset)));
        const shapeCos = Math.cos(record.shape.rotation);
        const shapeSin = Math.sin(record.shape.rotation);
        for (let candidate = 0; candidate < count; candidate++) {
            const order = candidate + 0.5;
            const angle = fract(phaseZ + order * R2_Z) * TAU;
            const boundaryRadius = Math.max(
                0.000001,
                getIslandFieldBoundaryRadiusAtAngle(angle, record.shape),
            );
            const radial = Math.sqrt(fract(phaseX + order * R2_X))
                * acceptedRadial
                * boundaryRadius;
            const shapeX = Math.cos(angle) * radial * record.shape.radiusXCells * cellSize;
            const shapeZ = Math.sin(angle) * radial * record.shape.radiusZCells * cellSize;
            // sampleIslandFieldSurface rotates world-local X/Z into shape space;
            // apply the exact inverse here so polar roots follow rotated islands.
            const x = shapeCos * shapeX - shapeSin * shapeZ;
            const z = shapeSin * shapeX + shapeCos * shapeZ;
            sampleIslandFieldSurface(x, z, record.shape, cellSize, surfaceSample);
            const density = sampleDensityAtField
                ? Math.max(0, Math.min(1, sampleDensityAtField(record.localX + x, record.localZ + z)))
                : 1;
            const densityRank = hashIslandFieldCell(
                record.cellX,
                record.cellY,
                record.cellZ,
                seed ^ Math.imul(candidate + 1, 0x45d9f3b),
                307,
            );
            if (densityRank > density) continue;
            const radialK = radial / Math.max(0.000001, acceptedRadial * boundaryRadius);
            const radialEdgeDensity = Math.max(0, Math.min(1, (1 - radialK) / 0.22));
            const effectiveDensity = Math.max(0, Math.min(1, density * radialEdgeDensity));
            const lodRank = hashIslandFieldCell(
                record.cellX,
                record.cellY,
                record.cellZ,
                seed ^ Math.imul(candidate + 1, 0x27d4eb2d),
                311,
            );
            offsets.push(x, surfaceSample.top, z);
            const angleY = Math.PI - random() * Math.PI * 2;
            const sin = Math.sin(angleY * 0.5);
            const cosine = Math.cos(angleY * 0.5);
            sins.push(sin);
            cosines.push(cosine);
            orientations.push(0, sin, 0, cosine);
            stretches.push(random());
            // LOD-rank намеренно независим от density acceptance: иначе карта
            // с density=50% завершала бы переход уже на половине lodProgress.
            ranks.push(lodRank);
            densities.push(Math.max(1, Math.min(255, Math.round(effectiveDensity * 255))));
        }
        geometry.setAttribute("offset", new InstancedBufferAttribute(new Float32Array(offsets), 3));
        geometry.setAttribute("orientation", new InstancedBufferAttribute(new Float32Array(orientations), 4));
        geometry.setAttribute("stretch", new InstancedBufferAttribute(new Float32Array(stretches), 1));
        geometry.setAttribute("halfRootAngleSin", new InstancedBufferAttribute(new Float32Array(sins), 1));
        geometry.setAttribute("halfRootAngleCos", new InstancedBufferAttribute(new Float32Array(cosines), 1));
        geometry.setAttribute("rootRank", new InstancedBufferAttribute(new Float32Array(ranks), 1));
        geometry.setAttribute(
            GRASS_ROOT_DENSITY_ATTRIBUTE,
            new InstancedBufferAttribute(new Uint8Array(densities), 1, true),
        );
        geometry.instanceCount = stretches.length;
        const radius = getIslandFieldHorizontalExtent(record.shape, cellSize);
        const depth = (
            record.shape.topReliefCells
            + record.shape.edgeDepthCells
            + record.shape.coreDepthCells
        ) * cellSize;
        geometry.boundingBox = new Box3(
            new Vector3(-radius, -depth, -radius),
            new Vector3(radius, record.shape.topReliefCells * cellSize + 2, radius),
        );
        geometry.boundingSphere = new Sphere(new Vector3(0, -depth * 0.25, 0), Math.hypot(radius, depth));
        return geometry;
    }

    private _syncEntryInteraction(
        mesh: Mesh,
        record: IslandSurfaceRecordView,
        cellSize: number,
        input: IslandGrassUpdateInput,
    ) {
        const state = input.heroInteraction;
        const interaction = input.interaction;
        const enabled = input.config.interaction_enabled === true
            && interaction?.enabled === true
            && state != null
            && record.visible
            && record.renderFade > 0.0001;
        const target = mesh.userData.islandGrassInteraction ??= {};
        target.enabled = false;
        if (!enabled || !state) return;

        const renderScale = Math.max(0.0001, record.renderScale || 1);
        const centerWorldX = this._rootWorld.x + record.localX;
        const centerWorldY = this._rootWorld.y + record.localY;
        const centerWorldZ = this._rootWorld.z + record.localZ;
        const localX = (state.position.x - centerWorldX) / renderScale;
        const localZ = (state.position.z - centerWorldZ) / renderScale;
        sampleIslandFieldSurface(
            localX,
            localZ,
            record.shape,
            cellSize,
            this._interactionSurface,
        );
        if (!this._interactionSurface.inside) return;

        const surfaceWorldY = centerWorldY + this._interactionSurface.top * renderScale;
        const verticalDistance = state.position.y - surfaceWorldY;
        const reactHeight = Math.max(
            0.001,
            Number(interaction.reactHeight) || 0,
            Number(state.height) || 0,
        );
        const softnessWorld = Math.max(
            0.001,
            Number(state.softness) || Number(interaction.softness) || 0.001,
        );
        if (verticalDistance < -softnessWorld || verticalDistance > reactHeight + softnessWorld) return;
        const heightT = Math.max(0, Math.min(1, verticalDistance / reactHeight));
        const heightStrength = 1 - heightT * heightT * (3 - 2 * heightT);
        const radiusWorld = Math.max(
            0.001,
            Number(interaction.radius) || 0,
            Number(state.radius) || 0,
        );
        const directionX = Number(state.forward.x) || 0;
        const directionZ = Number(state.forward.z) || 0;
        const directionLength = Math.hypot(directionX, directionZ);
        target.enabled = true;
        target.centerX = localX;
        target.centerZ = localZ;
        target.directionX = directionLength > 0.0001 ? directionX / directionLength : 0;
        target.directionZ = directionLength > 0.0001 ? directionZ / directionLength : 1;
        target.radius = radiusWorld / renderScale;
        target.softness = softnessWorld / renderScale;
        const statePressure = Number(state.pressure);
        target.strength = Math.max(0, Math.min(
            2,
            heightStrength
                * (Number(interaction.pressure) || 0)
                * Math.max(0, Number.isFinite(statePressure) ? statePressure : 1),
        ));
    }

    private _syncEntryForRecord(
        entry: IslandGrassEntry,
        record: IslandSurfaceRecordView,
        cellSize: number,
        input: IslandGrassUpdateInput,
    ) {
        const hiddenBelow = input.camera
            ? this._isOccludedFromBelow(record, cellSize)
            : false;
        const baseVisible = record.visible && record.renderFade > 0.0001 && !hiddenBelow;
        if (!entry.outgoingMesh) {
            this._syncEntryMesh(entry.mesh, record, record.renderFade, baseVisible, 0, 1);
            this._syncEntryInteraction(entry.mesh, record, cellSize, input);
            return;
        }

        const lodProgress = Math.max(0, Math.min(1, record.lodProgress));
        this._syncEntryMesh(
            entry.mesh,
            record,
            record.renderFade,
            baseVisible && lodProgress > 0.0001,
            1,
            lodProgress,
        );
        this._syncEntryInteraction(entry.mesh, record, cellSize, input);
        this._syncEntryMesh(
            entry.outgoingMesh,
            record,
            record.renderFade,
            baseVisible && lodProgress < 0.9999,
            -1,
            lodProgress,
        );
        this._syncEntryInteraction(entry.outgoingMesh, record, cellSize, input);
        if (lodProgress >= 0.9999) {
            this._disposeEntryMesh(entry.outgoingMesh);
            entry.outgoingMesh = null;
            entry.outgoingInstances = 0;
        }
    }

    /**
     * World-edge fade may begin during a shell LOD overlap. Keep the visually
     * dominant half and freeze its complementary root subset; active records can
     * then use the normal cap without exceeding 2 × max_instances transiently.
     */
    private _collapseRetiringLod(
        entry: IslandGrassEntry,
        record: IslandSurfaceRecordView,
    ) {
        if (!entry.outgoingMesh) {
            entry.mesh.userData.islandGrassRetiringLodRole ??= 0;
            entry.mesh.userData.islandGrassRetiringLodProgress ??= 1;
            return;
        }
        const lodProgress = Math.max(0, Math.min(1, record.lodProgress));
        if (lodProgress < 0.5) {
            const currentMesh = entry.mesh;
            entry.mesh = entry.outgoingMesh;
            entry.instances = entry.outgoingInstances;
            entry.outgoingMesh = null;
            entry.outgoingInstances = 0;
            this._disposeEntryMesh(currentMesh);
            entry.mesh.userData.islandGrassRetiringLodRole = -1;
        } else {
            this._disposeEntryMesh(entry.outgoingMesh);
            entry.outgoingMesh = null;
            entry.outgoingInstances = 0;
            entry.mesh.userData.islandGrassRetiringLodRole = 1;
        }
        entry.mesh.userData.islandGrassRetiringLodProgress = lodProgress;
    }

    /**
     * Canonical active roots are capped at max_instances and an outgoing world
     * set may add one more cap. If a simultaneous active LOD overlap would form
     * a third set, trim its old buffers (Far/offscreen first). This path is
     * deterministic and only touches an already transient mesh.
     */
    private _enforceTransientInstanceCap(
        maxInstances: number,
        desired: ReadonlySet<string>,
    ) {
        const hardCap = Math.max(0, Math.floor(maxInstances)) * 2;
        let resident = 0;
        this._entries.forEach(entry => {
            resident += entry.instances + entry.outgoingInstances;
        });
        let excess = resident - hardCap;
        if (excess <= 0) return;

        const overlaps = Array.from(this._entries.values())
            .filter(entry => entry.outgoingMesh && entry.outgoingInstances > 0)
            .sort((a, b) => Number(a.outgoingMesh!.visible) - Number(b.outgoingMesh!.visible)
                || BAND_ORDER[b.band] - BAND_ORDER[a.band]
                || a.key.localeCompare(b.key));
        for (const entry of overlaps) {
            if (excess <= 0 || !entry.outgoingMesh) break;
            const remove = Math.min(excess, entry.outgoingInstances);
            const keep = entry.outgoingInstances - remove;
            excess -= remove;
            if (keep <= 0) {
                this._disposeEntryMesh(entry.outgoingMesh);
                entry.outgoingMesh = null;
                entry.outgoingInstances = 0;
                // The target LOD becomes authoritative immediately under
                // pressure; leaving role=1 would create a one-frame root hole.
                entry.mesh.userData.islandGrassLodRole = 0;
                entry.mesh.userData.islandGrassLodProgress = 1;
            } else {
                (entry.outgoingMesh.geometry as InstancedBufferGeometry).instanceCount = keep;
                entry.outgoingInstances = keep;
            }
        }

        if (excess <= 0) return;
        const retiring = Array.from(this._entries.values())
            .filter(entry => !desired.has(entry.key))
            .sort((a, b) => Number(a.mesh.visible) - Number(b.mesh.visible)
                || BAND_ORDER[b.band] - BAND_ORDER[a.band]
                || a.key.localeCompare(b.key));
        for (const entry of retiring) {
            if (excess <= 0) break;
            const remove = Math.min(excess, entry.instances);
            const keep = entry.instances - remove;
            excess -= remove;
            if (keep <= 0) {
                this._removeEntry(entry);
            } else {
                (entry.mesh.geometry as InstancedBufferGeometry).instanceCount = keep;
                entry.instances = keep;
                entry.allocation = Math.min(entry.allocation, keep);
            }
        }
    }

    private _syncRetiringEntryForRecord(
        entry: IslandGrassEntry,
        record: IslandSurfaceRecordView,
        cellSize: number,
        input: IslandGrassUpdateInput,
    ) {
        const hiddenBelow = input.camera
            ? this._isOccludedFromBelow(record, cellSize)
            : false;
        const baseVisible = record.visible && record.renderFade > 0.0001 && !hiddenBelow;
        const lodRole = Number(entry.mesh.userData.islandGrassRetiringLodRole) || 0;
        const lodProgress = Number(entry.mesh.userData.islandGrassRetiringLodProgress);
        this._syncEntryMesh(
            entry.mesh,
            record,
            record.renderFade,
            baseVisible,
            lodRole,
            Number.isFinite(lodProgress) ? lodProgress : 1,
        );
        this._syncEntryInteraction(entry.mesh, record, cellSize, input);
    }

    private _isOccludedFromBelow(record: IslandSurfaceRecordView, cellSize: number) {
        const worldX = this._rootWorld.x + record.localX;
        const worldY = this._rootWorld.y + record.localY;
        const worldZ = this._rootWorld.z + record.localZ;
        const dx = this._cameraWorld.x - worldX;
        const dz = this._cameraWorld.z - worldZ;
        const renderScale = Math.max(0.05, record.renderScale || 1);
        sampleIslandFieldSurface(
            dx / renderScale,
            dz / renderScale,
            record.shape,
            cellSize,
            belowCameraSample,
        );
        if (!belowCameraSample.inside) return false;
        return this._cameraWorld.y < worldY + belowCameraSample.bottom * renderScale;
    }

    private _syncBladeGeometries(width: number, height: number) {
        const key = `${Math.max(0.0001, width).toFixed(5)}|${Math.max(0.0001, height).toFixed(5)}`;
        if (key === this._bladeKey) return;
        this._bladeKey = key;
        Object.values(this._bladeGeometries).forEach(geometry => geometry?.dispose());
        (Object.keys(BAND_JOINTS) as IslandGrassBand[]).forEach((band) => {
            this._bladeGeometries[band] = new EditsPlaneGeometry(
                Math.max(0.0001, width),
                Math.max(0.0001, height),
                1,
                BAND_JOINTS[band],
            );
        });
        this._releaseEntries();
    }

    private _removeEntry(entry: IslandGrassEntry) {
        this._disposeEntryMesh(entry.mesh);
        if (entry.outgoingMesh) this._disposeEntryMesh(entry.outgoingMesh);
        entry.outgoingMesh = null;
        entry.outgoingInstances = 0;
        this._entries.delete(entry.key);
    }

    private _syncEntryMesh(
        mesh: Mesh,
        record: IslandSurfaceRecordView,
        fade: number,
        visible: boolean,
        lodRole = 0,
        lodProgress = 1,
    ) {
        mesh.position.set(record.localX, record.localY, record.localZ);
        mesh.scale.setScalar(record.renderScale);
        mesh.userData.islandGrassFade = fade;
        mesh.userData.islandGrassLodRole = lodRole;
        mesh.userData.islandGrassLodProgress = lodProgress;
        mesh.visible = visible;
    }

    private _disposeEntryMesh(mesh: Mesh) {
        mesh.onBeforeRender = () => undefined;
        const geometry = mesh.geometry;
        // Index/position/uv belong to the shared band blade template. Detach them
        // before disposal so one streamed record cannot invalidate neighbours.
        geometry.setIndex(null);
        geometry.deleteAttribute("position");
        geometry.deleteAttribute("uv");
        geometry.dispose();
        mesh.removeFromParent();
    }

    private _releaseEntries() {
        [...this._entries.values()].forEach(entry => this._removeEntry(entry));
    }

    private _clearCurrentMonitors() {
        this.monitors.records = 0;
        this.monitors.visible_records = 0;
        this.monitors.instances = 0;
        this.monitors.resident_instances = 0;
        this.monitors.visible_instances = 0;
        this.monitors.requested_instances = 0;
        this.monitors.budget_limited = "no";
        this.monitors.buffer_kb = 0;
    }

    dispose() {
        this._releaseEntries();
        Object.values(this._bladeGeometries).forEach(geometry => geometry?.dispose());
        this._material.dispose();
        this.removeFromParent();
    }
}
