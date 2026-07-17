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
    Vector3,
} from "three";

import { EditsPlaneGeometry } from "../EditsPlaneGeometry";
import type { IslandField, IslandFieldRecordView } from "../IslandField/IslandField";
import {
    getIslandFieldBoundaryRadiusAtAngle,
    getIslandFieldHorizontalExtent,
    hashIslandFieldCell,
    sampleIslandFieldSurface,
    type IslandFieldSurfaceSample,
} from "../IslandField/IslandFieldGenerator";
import type { WorldVolumeResidencyTier } from "../WorldWind/WorldVolumeGrid";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import type { GrassIslandSurfaceConfig } from "./GrassConfig";

type IslandGrassBand = "near" | "mid" | "far";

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
    islandField: IslandField | null;
    camera: Camera | null;
    config: GrassIslandSurfaceConfig;
    nearPerChunk: number;
    midPerChunk: number;
    farPerChunk: number;
    bladeW: number;
    bladeH: number;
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
    };

    private readonly _uniforms: AnyUniformMap;
    private readonly _material: RawShaderMaterial;
    private readonly _entries = new Map<string, IslandGrassEntry>();
    private readonly _bladeGeometries: Partial<Record<IslandGrassBand, EditsPlaneGeometry>> = {};
    private readonly _rootWorld = new Vector3();
    private readonly _rootLocal = new Vector3();
    private readonly _cameraWorld = new Vector3();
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
        if (!input.config.enabled || !islandField?.config.enabled) {
            this._releaseEntries();
            this.visible = false;
            this._clearCurrentMonitors();
            return;
        }
        this.visible = true;
        const cellSize = islandField.getCellSize();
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
            record: IslandFieldRecordView;
            band: IslandGrassBand;
            requested: number;
            layoutKey: string;
        }> = [];
        islandField.forEachRecord((record) => {
            const band = tierToBand(record.tier);
            if (!band || !record.hasMesh) return;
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
                );
                entry.outgoingMesh = outgoingMesh;
                entry.outgoingInstances = outgoingInstances;
                this._entries.set(record.key, entry);
                this.monitors.rebuilds++;
            }
            const hiddenBelow = input.camera
                ? this._isOccludedFromBelow(record, cellSize)
                : false;
            const baseVisible = record.visible && record.renderFade > 0.0001 && !hiddenBelow;
            const lodProgress = entry.outgoingMesh
                ? Math.max(0, Math.min(1, record.lodProgress))
                : 1;
            this._syncEntryMesh(
                entry.mesh,
                record,
                record.renderFade * lodProgress,
                baseVisible && lodProgress > 0.0001,
            );
            if (entry.outgoingMesh) {
                const outgoingK = 1 - lodProgress;
                this._syncEntryMesh(
                    entry.outgoingMesh,
                    record,
                    record.renderFade * outgoingK,
                    baseVisible && outgoingK > 0.0001,
                );
                if (lodProgress >= 0.9999) {
                    this._disposeEntryMesh(entry.outgoingMesh);
                    entry.outgoingMesh = null;
                    entry.outgoingInstances = 0;
                }
            }
            allocatedInstances += entry.allocation;
            actualInstances += entry.instances + entry.outgoingInstances;
            if (entry.mesh.visible) visibleInstances += entry.instances;
            if (entry.outgoingMesh?.visible) visibleInstances += entry.outgoingInstances;
            if (entry.mesh.visible || entry.outgoingMesh?.visible) visibleRecords++;
        });

        this._entries.forEach((entry) => {
            if (!desired.has(entry.key)) this._removeEntry(entry);
        });
        this.monitors.records = this._entries.size;
        this.monitors.visible_records = visibleRecords;
        this.monitors.instances = allocatedInstances;
        this.monitors.resident_instances = actualInstances;
        this.monitors.visible_instances = visibleInstances;
        this.monitors.requested_instances = requestedTotal;
        this.monitors.budget_limited = allocatedInstances < requestedTotal ? "yes" : "no";
    }

    private _makeLayoutKey(
        record: IslandFieldRecordView,
        band: IslandGrassBand,
        cellSize: number,
        edgeInset: number,
    ) {
        const shape = record.shape;
        return [
            band,
            Math.max(0, cellSize).toFixed(5),
            edgeInset.toFixed(4),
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
        record: IslandFieldRecordView,
        band: IslandGrassBand,
        count: number,
        cellSize: number,
        edgeInset: number,
        layoutKey: string,
    ): IslandGrassEntry {
        const geometry = this._createGeometry(record, band, count, cellSize, edgeInset);
        const mesh = new Mesh(geometry, this._material);
        mesh.name = `IslandGrass:${record.key}:${band}`;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.islandGrassFade = record.renderFade;
        mesh.onBeforeRender = () => {
            this._uniforms.uGrassChunkFade.value = Number(mesh.userData.islandGrassFade) || 0;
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
        record: IslandFieldRecordView,
        band: IslandGrassBand,
        count: number,
        cellSize: number,
        edgeInset: number,
    ) {
        const blade = this._bladeGeometries[band]!;
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(blade.index);
        geometry.attributes.position = blade.attributes.position;
        geometry.attributes.uv = blade.attributes.uv;
        const offsets = new Float32Array(count * 3);
        const orientations = new Float32Array(count * 4);
        const stretches = new Float32Array(count);
        const sins = new Float32Array(count);
        const cosines = new Float32Array(count);
        const ranks = new Float32Array(count);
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
        for (let accepted = 0; accepted < count; accepted++) {
            const order = accepted + 0.5;
            const angle = fract(phaseZ + order * R2_Z) * TAU;
            const radial = Math.sqrt(fract(phaseX + order * R2_X))
                * acceptedRadial
                * getIslandFieldBoundaryRadiusAtAngle(angle, record.shape);
            const shapeX = Math.cos(angle) * radial * record.shape.radiusXCells * cellSize;
            const shapeZ = Math.sin(angle) * radial * record.shape.radiusZCells * cellSize;
            // sampleIslandFieldSurface rotates world-local X/Z into shape space;
            // apply the exact inverse here so polar roots follow rotated islands.
            const x = shapeCos * shapeX - shapeSin * shapeZ;
            const z = shapeSin * shapeX + shapeCos * shapeZ;
            sampleIslandFieldSurface(x, z, record.shape, cellSize, surfaceSample);
            const offset = accepted * 3;
            offsets[offset] = x;
            offsets[offset + 1] = surfaceSample.top;
            offsets[offset + 2] = z;
            const angleY = Math.PI - random() * Math.PI * 2;
            sins[accepted] = Math.sin(angleY * 0.5);
            cosines[accepted] = Math.cos(angleY * 0.5);
            orientations[accepted * 4] = 0;
            orientations[accepted * 4 + 1] = sins[accepted];
            orientations[accepted * 4 + 2] = 0;
            orientations[accepted * 4 + 3] = cosines[accepted];
            stretches[accepted] = random();
            ranks[accepted] = (accepted + 0.5) / Math.max(1, count);
        }
        geometry.setAttribute("offset", new InstancedBufferAttribute(offsets, 3));
        geometry.setAttribute("orientation", new InstancedBufferAttribute(orientations, 4));
        geometry.setAttribute("stretch", new InstancedBufferAttribute(stretches, 1));
        geometry.setAttribute("halfRootAngleSin", new InstancedBufferAttribute(sins, 1));
        geometry.setAttribute("halfRootAngleCos", new InstancedBufferAttribute(cosines, 1));
        geometry.setAttribute("rootRank", new InstancedBufferAttribute(ranks, 1));
        geometry.instanceCount = count;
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

    private _isOccludedFromBelow(record: IslandFieldRecordView, cellSize: number) {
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
        record: IslandFieldRecordView,
        fade: number,
        visible: boolean,
    ) {
        mesh.position.set(record.localX, record.localY, record.localZ);
        mesh.scale.setScalar(record.renderScale);
        mesh.userData.islandGrassFade = fade;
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
    }

    dispose() {
        this._releaseEntries();
        Object.values(this._bladeGeometries).forEach(geometry => geometry?.dispose());
        this._material.dispose();
        this.removeFromParent();
    }
}
