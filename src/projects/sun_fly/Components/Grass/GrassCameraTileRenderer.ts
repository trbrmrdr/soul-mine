import {
    Box3,
    Camera,
    DoubleSide,
    Frustum,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    RawShaderMaterial,
    Sphere,
    Vector2,
    Vector3,
} from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import {
    advanceChunkPresence,
    canReleaseChunkPresence,
    createChunkPresence,
    getChunkPresencePhase,
    raiseChunkPresence,
    retargetChunkPresence,
    type ChunkPresenceState,
} from "../WorldField/ChunkPresenceLifecycle";
import type {
    WorldLayerReleaseReason,
    WorldLayerRecordSnapshot,
    WorldLayerRecordVisitor,
} from "../WorldField/WorldLayerSnapshot";
import { keepSpawnByDensity } from "../WorldGeneration/SeamlessSpawnContract";
import { evalCurve, type Curve4 } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import { GrassDensityField } from "./GrassDensityField";
import type { GrassWorldFieldPort } from "./GrassWorldContext";
import type { GrassDensityMapLike } from "./GrassDensityMap";
import type { GrassStreamFadeMode } from "./GrassConfig";
import { GRASS_CAMERA_TILES_DEBUG_COLORS } from "./GrassGuiMeta";
import {
    GRASS_ENERGY_TARGET_POOL_LIMIT,
    type GrassEnergyTarget,
    type GrassEnergyTargetHandle,
    type GrassEnergyTargetRequest,
} from "./GrassEnergyPorts";
import { GRASS_ROOT_DENSITY_ATTRIBUTE } from "./GrassBladeMaterial";
import { getGrassTileLodHandoff, type GrassLodBand } from "./GrassLodHandoff";

type GrassTileBand = GrassLodBand;
type MutableWorldLayerRecordSnapshot = {
    -readonly [Key in keyof WorldLayerRecordSnapshot]: WorldLayerRecordSnapshot[Key];
};

export type GrassLodDebugTile = {
    relativeChunkX: number;
    relativeChunkZ: number;
    band: GrassTileBand;
    streamK: number;
    streamTimeK: number;
    streamDepthK: number;
    sourceCount: number;
    acceptedCount: number;
};

export type GrassLodDebugSnapshot = {
    tileSize: number;
    fieldCenterX: number;
    fieldCenterZ: number;
    rawFieldCenterX: number;
    rawFieldCenterZ: number;
    wrapDeltaX: number;
    wrapDeltaZ: number;
    fieldPeriod: number;
    gridOriginLocalX: number;
    gridOriginLocalZ: number;
    windowTiles: number;
    /** Near window width; historical field name retained by Debug Map contract. */
    centerTiles: number;
    midTiles: number;
    transitionBlendWorld: number;
    nearPerChunk: number;
    midPerChunk: number;
    farPerChunk: number;
    tiles: GrassLodDebugTile[];
};

type GrassTileEntry = {
    key: string;
    chunkX: number;
    chunkZ: number;
    mesh: Mesh;
    geometry: InstancedBufferGeometry;
    band: GrassTileBand;
    candidateInstances: number;
    lodMorph: number;
    lodSparseCandidateInstances: number;
    rootTopologyRevision: number;
    instances: number;
    fade: number;
    streamAge: number;
    streamStartRadius: number;
    streamDepthBaseK: number;
    streamTimeK: number;
    streamDepthK: number;
    retained: boolean;
    presence: ChunkPresenceState;
    retireOrder: number;
    frustumVisible: boolean;
    releaseReason: WorldLayerReleaseReason | null;
};

type GrassCanonicalRootBucket = {
    count: number;
    cursor: number;
    offsets: Float32Array;
    seeds: Uint32Array;
    candidateIndices: Uint32Array;
    ranks: Float32Array;
    densities: Uint8Array;
};

type GrassCanonicalRootSample = {
    x: number;
    z: number;
    seed: number;
};

export type GrassCameraTileRendererParams = {
    uniforms: AnyUniformMap;
    vertexShader: string;
    fragmentShader: string;
};

export type GrassCameraTileUpdateInput = {
    camera: Camera | null;
    tileSize: number;
    windowTiles: number;
    nearTiles: number;
    midTiles: number;
    densityMap: GrassDensityMapLike;
    groundMaskMode: "off" | "replace" | "multiply";
    worldField: GrassWorldFieldPort;
    densityPeriod: number;
    fieldCenterX: number;
    fieldCenterZ: number;
    /** Центр уже приведён WorldField к unwrapped production data-space. */
    fieldCenterUnwrapped?: boolean;
    delta: number;
    streamFade: {
        mode: GrassStreamFadeMode;
        time: number;
        depthCh: number;
        curve: Curve4;
    };
    frustumCullingEnabled: boolean;
    debugEnabled: boolean;
    nearInstances: number;
    midInstances: number;
    farInstances: number;
    maxInstances: number;
    lodTransitionBlendWorld: number;
    amplitude: number;
    bladeW: number;
    bladeH: number;
};

const TILE_JOINTS: Record<GrassTileBand, number> = {
    near: 10,
    mid: 5,
    far: 2,
};

const TILE_BANDS: readonly GrassTileBand[] = ["near", "mid", "far"];

/** Одна ограниченная исходящая оболочка поверх steady XZ-окна. */
export const getGrassTransitionRecordCap = (windowTiles: number) => {
    const width = Math.max(1, Math.floor(Number(windowTiles) || 1));
    return width <= 1 ? 1 : width * width - (width - 2) * (width - 2);
};

// Первые N элементов R2-последовательности всегда являются стабильным
// подмножеством первых M элементов (N <= M). Поэтому смена плотности не
// создаёт новый случайный layout: Mid/Far используют тот же порядок roots,
// что и Near, но заканчивают draw раньше.
const R2_X = 0.7548776662466927;
const R2_Z = 0.5698402909980532;
const fract = (value: number) => value - Math.floor(value);

const hashTileSeed = (x: number, z: number, salt: number) => {
    let h = 0x6A09E667
        ^ Math.imul(x | 0, 0x9E3779B1)
        ^ Math.imul(z | 0, 0x85EBCA77)
        ^ Math.imul(salt | 0, 0xC2B2AE3D);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
    h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
    return (h ^ (h >>> 15)) >>> 0;
};

const mulberry32 = (seed: number) => {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

const getStablePerTileCount = (total: number, tileCount: number) => {
    if (tileCount <= 0 || total <= 0) return 0;
    // Не распределяем остаток по camera-relative ordinal: при сдвиге окна
    // сохранённый мировой chunk иначе получал бы случайный +1/-1 root.
    // Floor сохраняет safety cap; недобор всегда меньше одного root на chunk.
    return Math.floor(Math.max(0, Math.floor(total)) / tileCount);
};

// Canonical field-chunks травы. Root identity живёт в WorldField, а render tile
// остаётся только frustum-контейнером. При полёте общий field shift двигает уже
// созданные chunks; на границе базовой клетки меняется только входящий край и
// LOD-prefix, но не пересобирается весь layout.
export class GrassCameraTileRenderer extends Group {
    readonly monitors = {
        tiles: 0,
        visible_tiles: 0,
        instances: 0,
        visible_instances: 0,
        near_tiles: 0,
        mid_tiles: 0,
        far_tiles: 0,
        near_instances: 0,
        mid_instances: 0,
        far_instances: 0,
        near_tile_range: "0..0",
        mid_tile_range: "0..0",
        far_tile_range: "0..0",
        visible_near_tiles: 0,
        visible_mid_tiles: 0,
        visible_far_tiles: 0,
        visible_near_instances: 0,
        visible_mid_instances: 0,
        visible_far_instances: 0,
        rebuilds: 0,
        stream_updates: 0,
        stream_active: 0,
        stream_k: 1,
    };
    readonly worldLayerState = {
        topologyRevision: 0,
        transitionRecordCap: 1,
        forcedReleaseRecords: 0,
        retainedRecordCount: 0,
        enteringRecords: 0,
        retiringRecords: 0,
        candidateInstances: 0,
        acceptedInstances: 0,
        residentInstances: 0,
        rawFieldCenterX: 0,
        rawFieldCenterZ: 0,
        unwrappedFieldCenterX: 0,
        unwrappedFieldCenterZ: 0,
        wrapDeltaX: 0,
        wrapDeltaZ: 0,
        lastForcedReleaseReason: null as WorldLayerReleaseReason | null,
    };

    private readonly _uniforms: AnyUniformMap;
    private readonly _material: RawShaderMaterial;
    private readonly _entries: GrassTileEntry[] = [];
    private readonly _entryByKey = new Map<string, GrassTileEntry>();
    private readonly _densityField = new GrassDensityField();
    private readonly _bladeGeometries: Partial<Record<GrassTileBand, EditsPlaneGeometry>> = {};
    private readonly _frustum = new Frustum();
    private readonly _projectionView = new Matrix4();
    private readonly _cameraInverse = new Matrix4();
    private readonly _tmpSphere = new Sphere();
    private readonly _debugRoot = new Group();
    private readonly _debugMeshes: Partial<Record<GrassTileBand, InstancedMesh>> = {};
    private readonly _debugMaterials: Partial<Record<GrassTileBand, MeshBasicMaterial>> = {};
    private readonly _debugMatrix = new Matrix4();
    private readonly _debugPosition = new Vector3();
    private readonly _debugScale = new Vector3();
    private readonly _debugRotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI * 0.5);
    private _debugGeometry: PlaneGeometry | null = null;
    private _debugCapacityKey = "";
    private _layoutKey = "";
    private _fieldLayoutKey = "";
    private _boundsKey = "";
    private _hasFieldCenter = false;
    private _fieldPeriod = 0;
    private _lastFieldCenterX = 0;
    private _lastFieldCenterZ = 0;
    private _unwrappedFieldCenterX = 0;
    private _unwrappedFieldCenterZ = 0;
    private _rawFieldCenterX = 0;
    private _rawFieldCenterZ = 0;
    private _wrapDeltaX = 0;
    private _wrapDeltaZ = 0;
    private _debugTileSize = 1;
    private _debugWindowTiles = 1;
    private _debugNearTiles = 1;
    private _debugMidTiles = 1;
    private _debugTransitionBlendWorld = 0;
    private _topologyRevision = 0;
    private _rootTopologySequence = 0;
    private _retireSequence = 0;
    private _forcedReleaseRecords = 0;
    private _transitionRecordCap = 1;
    private _lastWorldField: GrassWorldFieldPort | null = null;
    private _lastDensityMap: GrassDensityMapLike | null = null;
    private _lastGroundMaskMode: "off" | "replace" | "multiply" = "off";
    private _lastDensityPeriod = 0;
    private _lastAmplitude = 0;
    private _lastBladeHeight = 0;
    private readonly _energyQueryField = new Vector2();
    private readonly _energyNearestEntries: Array<GrassTileEntry | null> = new Array(
        GRASS_ENERGY_TARGET_POOL_LIMIT,
    ).fill(null);
    private readonly _energyNearestCandidateIndices = new Int32Array(GRASS_ENERGY_TARGET_POOL_LIMIT);
    private readonly _energyNearestDistancesSq = new Float64Array(GRASS_ENERGY_TARGET_POOL_LIMIT);
    private readonly _energyNearestTies = new Uint32Array(GRASS_ENERGY_TARGET_POOL_LIMIT);
    private readonly _canonicalRootSample: GrassCanonicalRootSample = { x: 0, z: 0, seed: 0 };
    private readonly _recordCenter = new Vector3();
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

    private readonly _lodPerChunk = new Vector3();

    constructor(params: GrassCameraTileRendererParams) {
        super();
        this.name = "GrassCameraTileRenderer";
        this._uniforms = params.uniforms;
        this._uniforms.uLodPerChunk = this._uniforms.uLodPerChunk ?? { value: this._lodPerChunk };
        this._uniforms.uGrassChunkFade = this._uniforms.uGrassChunkFade ?? { value: 1 };
        this._uniforms.uGrassSourcePerChunk = this._uniforms.uGrassSourcePerChunk ?? { value: 1 };
        this._uniforms.uGroundLodMorph = this._uniforms.uGroundLodMorph ?? { value: 1 };
        this._uniforms.uGroundLodSparsePerChunk = this._uniforms.uGroundLodSparsePerChunk ?? { value: 1 };
        this._uniforms.uGrassLocalTileCenter = this._uniforms.uGrassLocalTileCenter ?? {
            value: new Vector2(),
        };
        this._material = new RawShaderMaterial({
            side: DoubleSide,
            uniforms: this._uniforms,
            defines: { CAMERA_TILE: "" },
            vertexShader: params.vertexShader,
            fragmentShader: params.fragmentShader,
        });
        this._material.name = "Grass:CameraTileSurface";
        this._debugRoot.name = "GrassCameraTilesDebug";
        this._debugRoot.visible = false;
        this.add(this._debugRoot);
    }

    sampleDensityMapAtField(
        fieldX: number,
        fieldZ: number,
        chunkWorld: number,
        config: GrassDensityMapLike,
        worldPeriod: number,
    ) {
        return this._densityField.sample(fieldX, fieldZ, chunkWorld, config, worldPeriod);
    }

    isEnergyTargetLookupAvailable() {
        return this._lastWorldField != null
            && this._lastDensityMap != null
            && this._entries.length > 0;
    }

    getEnergyTargetLookupUnavailableReason() {
        if (!this._lastWorldField) return "Grass world port has not published a tile frame";
        if (!this._lastDensityMap || this._entries.length === 0) return "Grass root tiles are not allocated";
        return null;
    }

    /**
     * Событийный поиск ближайшего root только по retained chunks внутри radius.
     * Обычный frame update ради этого roots не сканирует.
     */
    findEnergyTarget(request: GrassEnergyTargetRequest, out: GrassEnergyTarget) {
        const worldField = this._lastWorldField;
        const densityMap = this._lastDensityMap;
        if (!worldField || !densityMap) return false;

        const tileSize = Math.max(0.25, this._debugTileSize);
        const searchRadius = Math.max(0, Number(request.searchRadius) || 0);
        worldField.worldToDataFieldPosition(request.sourcePosition, this._energyQueryField);
        const queryFieldX = this._energyQueryField.x + this._wrapDeltaX;
        const queryFieldZ = this._energyQueryField.y + this._wrapDeltaZ;
        const minChunkX = worldField.generator.getChunkIndex(queryFieldX - searchRadius, tileSize);
        const maxChunkX = worldField.generator.getChunkIndex(queryFieldX + searchRadius, tileSize);
        const minChunkZ = worldField.generator.getChunkIndex(queryFieldZ - searchRadius, tileSize);
        const maxChunkZ = worldField.generator.getChunkIndex(queryFieldZ + searchRadius, tileSize);
        const radiusSq = searchRadius * searchRadius;
        const stableSeed = Number(request.stableSeed) | 0;
        const nearestPoolSize = Math.max(1, Math.min(
            GRASS_ENERGY_TARGET_POOL_LIMIT,
            Math.floor(Number(request.nearestPoolSize) || 1),
        ));
        const nearestEntries = this._energyNearestEntries;
        const nearestIndices = this._energyNearestCandidateIndices;
        const nearestDistances = this._energyNearestDistancesSq;
        const nearestTies = this._energyNearestTies;
        let nearestCount = 0;
        for (let index = 0; index < nearestPoolSize; index++) {
            nearestEntries[index] = null;
            nearestIndices[index] = -1;
            nearestDistances[index] = Number.POSITIVE_INFINITY;
            nearestTies[index] = 0xffffffff;
        }

        for (let chunkZ = minChunkZ; chunkZ <= maxChunkZ; chunkZ++) {
            for (let chunkX = minChunkX; chunkX <= maxChunkX; chunkX++) {
                const entry = this._entryByKey.get(`${chunkX}|${chunkZ}`);
                if (!entry?.retained || entry.candidateInstances <= 0) continue;
                const tileSeed = hashTileSeed(chunkX, chunkZ, 0x47);
                for (let candidateIndex = 0; candidateIndex < entry.candidateInstances; candidateIndex++) {
                    const root = this._sampleCanonicalRoot(chunkX, chunkZ, candidateIndex, tileSize);
                    const fieldX = chunkX * tileSize + root.x;
                    const fieldZ = chunkZ * tileSize + root.z;
                    const dx = fieldX - queryFieldX;
                    const dz = fieldZ - queryFieldZ;
                    const distanceSq = dx * dx + dz * dz;
                    if (distanceSq > radiusSq) continue;
                    if (nearestCount === nearestPoolSize
                        && distanceSq > nearestDistances[nearestPoolSize - 1] + 0.0000001) continue;
                    if (!this._isCanonicalRootAccepted(
                        candidateIndex,
                        tileSeed,
                        tileSize,
                        fieldX,
                        fieldZ,
                        densityMap,
                        this._lastDensityPeriod,
                        this._lastGroundMaskMode,
                        worldField,
                    )) continue;
                    const tie = hashTileSeed(chunkX, chunkZ, candidateIndex ^ 0x4E);
                    let insertAt = nearestCount;
                    for (let index = 0; index < nearestCount; index++) {
                        if (distanceSq < nearestDistances[index] - 0.0000001
                            || (Math.abs(distanceSq - nearestDistances[index]) <= 0.0000001
                                && tie < nearestTies[index])) {
                            insertAt = index;
                            break;
                        }
                    }
                    if (insertAt >= nearestPoolSize) continue;
                    const last = Math.min(nearestCount, nearestPoolSize - 1);
                    for (let index = last; index > insertAt; index--) {
                        nearestEntries[index] = nearestEntries[index - 1];
                        nearestIndices[index] = nearestIndices[index - 1];
                        nearestDistances[index] = nearestDistances[index - 1];
                        nearestTies[index] = nearestTies[index - 1];
                    }
                    nearestEntries[insertAt] = entry;
                    nearestIndices[insertAt] = candidateIndex;
                    nearestDistances[insertAt] = distanceSq;
                    nearestTies[insertAt] = tie;
                    if (nearestCount < nearestPoolSize) nearestCount++;
                }
            }
        }

        if (nearestCount <= 0) return false;
        const selectedRank = hashTileSeed(stableSeed, nearestCount, 0x71) % nearestCount;
        const selectedEntry = nearestEntries[selectedRank];
        const selectedCandidateIndex = nearestIndices[selectedRank];
        if (!selectedEntry || selectedCandidateIndex < 0) return false;
        return this._writeEnergyTarget(selectedEntry, selectedCandidateIndex, out);
    }

    resolveEnergyTarget(handle: GrassEnergyTargetHandle, out: GrassEnergyTarget) {
        const entry = this._entryByKey.get(`${handle.chunkX}|${handle.chunkZ}`);
        if (!entry?.retained
            || entry.rootTopologyRevision !== (handle.topologyRevision | 0)
            || handle.candidateIndex < 0
            || handle.candidateIndex >= entry.candidateInstances) {
            return false;
        }
        const worldField = this._lastWorldField;
        const densityMap = this._lastDensityMap;
        if (!worldField || !densityMap) return false;
        const tileSize = Math.max(0.25, this._debugTileSize);
        const root = this._sampleCanonicalRoot(
            entry.chunkX,
            entry.chunkZ,
            handle.candidateIndex,
            tileSize,
        );
        const fieldX = entry.chunkX * tileSize + root.x;
        const fieldZ = entry.chunkZ * tileSize + root.z;
        if (!this._isCanonicalRootAccepted(
            handle.candidateIndex,
            hashTileSeed(entry.chunkX, entry.chunkZ, 0x47),
            tileSize,
            fieldX,
            fieldZ,
            densityMap,
            this._lastDensityPeriod,
            this._lastGroundMaskMode,
            worldField,
        )) return false;
        return this._writeEnergyTarget(entry, handle.candidateIndex, out);
    }

    private _writeEnergyTarget(
        entry: GrassTileEntry,
        candidateIndex: number,
        out: GrassEnergyTarget,
    ) {
        const worldField = this._lastWorldField;
        if (!worldField) return false;
        const tileSize = Math.max(0.25, this._debugTileSize);
        const root = this._sampleCanonicalRoot(entry.chunkX, entry.chunkZ, candidateIndex, tileSize);
        const fieldX = entry.chunkX * tileSize + root.x - this._wrapDeltaX;
        const fieldZ = entry.chunkZ * tileSize + root.z - this._wrapDeltaZ;
        worldField.dataFieldToWorldPosition(fieldX, fieldZ, worldField.origin.y, out.position);
        out.position.y = worldField.sampleHeightWorld(out.position);
        out.handle.chunkX = entry.chunkX;
        out.handle.chunkZ = entry.chunkZ;
        out.handle.candidateIndex = candidateIndex;
        out.handle.topologyRevision = entry.rootTopologyRevision;
        return true;
    }

    update(input: GrassCameraTileUpdateInput) {
        const tileSize = Math.max(0.25, Number(input.tileSize) || 0.25);
        const windowTiles = Math.max(1, Math.floor(input.windowTiles));
        const nearTiles = Math.max(1, Math.min(windowTiles, Math.floor(input.nearTiles)));
        const midTiles = Math.max(nearTiles, Math.min(windowTiles, Math.floor(input.midTiles)));
        const totalTileCount = windowTiles * windowTiles;
        const nearTileCount = nearTiles * nearTiles;
        const midTileCount = Math.max(0, midTiles * midTiles - nearTileCount);
        const farTileCount = Math.max(0, totalTileCount - midTiles * midTiles);
        this._forcedReleaseRecords = 0;
        this.worldLayerState.lastForcedReleaseReason = null;
        this._transitionRecordCap = getGrassTransitionRecordCap(windowTiles);
        this._lastWorldField = input.worldField;
        this._lastDensityMap = input.densityMap;
        this._lastGroundMaskMode = input.groundMaskMode;
        this._lastDensityPeriod = input.densityPeriod;
        this._lastAmplitude = input.amplitude;
        this._lastBladeHeight = input.bladeH;
        const layoutKey = [
            tileSize.toFixed(5),
            windowTiles,
            nearTiles,
            midTiles,
            input.densityMap.enabled ? "density" : "full",
            input.densityMap.enabled ? Number(input.densityMap.scale_ch).toFixed(4) : "-",
            input.densityMap.enabled ? Number(input.densityMap.coverage).toFixed(4) : "-",
            input.densityMap.enabled ? Number(input.densityMap.softness).toFixed(4) : "-",
            input.densityMap.enabled ? Math.round(input.densityMap.seed) : "-",
            input.densityMap.enabled ? Math.round(Number(input.densityMap.samples_per_chunk) || 4) : "-",
            input.densityMap.enabled ? Number(input.densityPeriod).toFixed(3) : "-",
            input.groundMaskMode,
            input.groundMaskMode === "off" ? "-" : input.worldField.getGroundHeightMaskKey(),
            Math.max(0, Math.floor(input.nearInstances)),
            Math.max(0, Math.floor(input.midInstances)),
            Math.max(0, Math.floor(input.farInstances)),
            Number(input.bladeW).toFixed(5),
            Number(input.bladeH).toFixed(5),
        ].join("|");

        const fieldCenter = this._getUnwrappedFieldCenter(input);
        this._rawFieldCenterX = Number(input.fieldCenterX) || 0;
        this._rawFieldCenterZ = Number(input.fieldCenterZ) || 0;
        this._wrapDeltaX = fieldCenter.x - this._rawFieldCenterX;
        this._wrapDeltaZ = fieldCenter.z - this._rawFieldCenterZ;
        const normalizedInput = {
            ...input,
            tileSize,
            windowTiles,
            nearTiles,
            midTiles,
            fieldCenterX: fieldCenter.x,
            fieldCenterZ: fieldCenter.z,
        };
        // Candidate prefixes are needed while geometry is created: every dense
        // root stores the nearby sparse root it grows from during N/M/F handoff.
        this._lodPerChunk.set(
            getStablePerTileCount(input.nearInstances, nearTileCount),
            getStablePerTileCount(input.midInstances, midTileCount),
            getStablePerTileCount(input.farInstances, farTileCount),
        );
        this._uniforms.uLodPerChunk.value.copy(this._lodPerChunk);
        if (normalizedInput.densityMap.enabled) {
            this._densityField.syncWindow({
                centerChunkX: Math.round(normalizedInput.fieldCenterX / tileSize),
                centerChunkZ: Math.round(normalizedInput.fieldCenterZ / tileSize),
                windowRadius: Math.floor(windowTiles * 0.5),
                preloadMargin: 1,
                tileSize,
                config: normalizedInput.densityMap,
                worldPeriod: normalizedInput.densityPeriod,
            });
        } else {
            this._densityField.clear();
        }
        if (layoutKey !== this._layoutKey) {
            this._rebuild(normalizedInput);
            this._layoutKey = layoutKey;
        }

        const fieldLayoutKey = (
            `${Math.round(normalizedInput.fieldCenterX / tileSize)}`
            + `|${Math.round(normalizedInput.fieldCenterZ / tileSize)}`
        );
        if (fieldLayoutKey !== this._fieldLayoutKey) {
            this._syncEntries(normalizedInput, false);
            this._fieldLayoutKey = fieldLayoutKey;
            this.monitors.stream_updates++;
        }
        this._syncEntryPositions(normalizedInput);
        this._updateEntryLodHandoffs(normalizedInput);
        this._updateEntryTransitions(normalizedInput, Math.max(0, Math.min(0.1, Number(input.delta) || 0)));
        this._syncMonitors();
        this._debugTileSize = tileSize;
        this._debugWindowTiles = windowTiles;
        this._debugNearTiles = nearTiles;
        this._debugMidTiles = midTiles;
        this._debugTransitionBlendWorld = Math.max(0, input.lodTransitionBlendWorld);

        this._syncBounds(tileSize, input.amplitude, input.bladeH);
        this._updateCameraVisibility(input.frustumCullingEnabled ? input.camera : null);
        this._updateDebugVisibility(input.debugEnabled === true, tileSize, input.amplitude, input.bladeH);
        this.worldLayerState.topologyRevision = this._topologyRevision;
        this.worldLayerState.transitionRecordCap = this._transitionRecordCap;
        this.worldLayerState.forcedReleaseRecords = this._forcedReleaseRecords;
        this.worldLayerState.retainedRecordCount = this._entries.length;
        let candidateInstances = 0;
        let acceptedInstances = 0;
        let residentInstances = 0;
        for (let index = 0; index < this._entries.length; index++) {
            const entry = this._entries[index];
            if (entry.retained) {
                candidateInstances += entry.candidateInstances;
                acceptedInstances += entry.instances;
            }
            residentInstances += entry.instances;
        }
        this.worldLayerState.candidateInstances = candidateInstances;
        this.worldLayerState.acceptedInstances = acceptedInstances;
        this.worldLayerState.residentInstances = residentInstances;
        this.worldLayerState.rawFieldCenterX = this._rawFieldCenterX;
        this.worldLayerState.rawFieldCenterZ = this._rawFieldCenterZ;
        this.worldLayerState.unwrappedFieldCenterX = this._unwrappedFieldCenterX;
        this.worldLayerState.unwrappedFieldCenterZ = this._unwrappedFieldCenterZ;
        this.worldLayerState.wrapDeltaX = this._wrapDeltaX;
        this.worldLayerState.wrapDeltaZ = this._wrapDeltaZ;
    }

    getLodDebugSnapshot(): GrassLodDebugSnapshot {
        const centerChunkX = Math.round(this._unwrappedFieldCenterX / this._debugTileSize);
        const centerChunkZ = Math.round(this._unwrappedFieldCenterZ / this._debugTileSize);
        return {
            tileSize: this._debugTileSize,
            fieldCenterX: this._unwrappedFieldCenterX,
            fieldCenterZ: this._unwrappedFieldCenterZ,
            rawFieldCenterX: this._rawFieldCenterX,
            rawFieldCenterZ: this._rawFieldCenterZ,
            wrapDeltaX: this._wrapDeltaX,
            wrapDeltaZ: this._wrapDeltaZ,
            fieldPeriod: this._fieldPeriod,
            gridOriginLocalX: centerChunkX * this._debugTileSize - this._unwrappedFieldCenterX,
            gridOriginLocalZ: centerChunkZ * this._debugTileSize - this._unwrappedFieldCenterZ,
            windowTiles: this._debugWindowTiles,
            centerTiles: this._debugNearTiles,
            midTiles: this._debugMidTiles,
            transitionBlendWorld: this._debugTransitionBlendWorld,
            nearPerChunk: this._lodPerChunk.x,
            midPerChunk: this._lodPerChunk.y,
            farPerChunk: this._lodPerChunk.z,
            tiles: this._entries.map(entry => ({
                relativeChunkX: entry.chunkX - centerChunkX,
                relativeChunkZ: entry.chunkZ - centerChunkZ,
                band: entry.band,
                streamK: entry.fade,
                streamTimeK: entry.streamTimeK,
                streamDepthK: entry.streamDepthK,
                sourceCount: entry.candidateInstances,
                acceptedCount: entry.instances,
            })),
        };
    }

    /**
     * Read-only обход production tile records. Используется world-layer/map
     * adapter-ами и передаёт один scratch view: consumer не сохраняет ссылку.
     */
    forEachWorldLayerRecord(visit: WorldLayerRecordVisitor) {
        const worldField = this._lastWorldField;
        if (!worldField) return;
        const halfXZ = this._debugTileSize * 0.5;
        const halfY = Math.max(0.01, Math.abs(this._lastAmplitude) + Math.abs(this._lastBladeHeight));
        const record = this._recordSnapshot as MutableWorldLayerRecordSnapshot;
        for (let index = 0; index < this._entries.length; index++) {
            const entry = this._entries[index];
            worldField.dataFieldToWorldPosition(
                entry.chunkX * this._debugTileSize - this._wrapDeltaX,
                entry.chunkZ * this._debugTileSize - this._wrapDeltaZ,
                worldField.origin.y,
                this._recordCenter,
            );
            record.key = entry.key;
            record.topologyRevision = this._topologyRevision;
            record.cellX = entry.chunkX;
            record.cellY = 0;
            record.cellZ = entry.chunkZ;
            record.centerX = this._recordCenter.x;
            record.centerY = this._recordCenter.y;
            record.centerZ = this._recordCenter.z;
            record.halfX = halfXZ;
            record.halfY = halfY;
            record.halfZ = halfXZ;
            record.tier = entry.band;
            record.phase = entry.retained
                ? "resident"
                : entry.fade > 0.001
                    ? "retiring"
                    : "hidden";
            record.presenceLinear = entry.presence.linearPresence;
            // Карта показывает логическое присутствие retained-записи; shader
            // fade остаётся только production-деталью Grass renderer-а.
            record.presenceRender = entry.retained ? 1 : entry.fade;
            record.lodProgress = 1;
            record.prepared = true;
            record.frustumVisible = entry.frustumVisible;
            record.submitted = entry.mesh.visible;
            record.population = entry.instances;
            record.releaseReason = entry.releaseReason;
            visit(record);
        }
    }

    private _rebuild(input: GrassCameraTileUpdateInput) {
        this.monitors.rebuilds++;
        this._disposeEntries();

        this._bladeGeometries.near = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.near);
        this._bladeGeometries.mid = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.mid);
        this._bladeGeometries.far = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.far);
        this._syncEntries(input, true);
        this._fieldLayoutKey = (
            `${Math.round(input.fieldCenterX / input.tileSize)}`
            + `|${Math.round(input.fieldCenterZ / input.tileSize)}`
        );
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _syncEntries(input: GrassCameraTileUpdateInput, immediateNew: boolean) {
        this._topologyRevision++;
        const windowRadius = Math.floor(input.windowTiles * 0.5);
        const nearRadius = Math.floor(input.nearTiles * 0.5);
        const midRadius = Math.floor(input.midTiles * 0.5);
        const centerChunkX = Math.round(input.fieldCenterX / input.tileSize);
        const centerChunkZ = Math.round(input.fieldCenterZ / input.tileSize);
        const totalTileCount = input.windowTiles * input.windowTiles;
        const nearTileCount = input.nearTiles * input.nearTiles;
        const bandTileCounts: Record<GrassTileBand, number> = {
            near: nearTileCount,
            mid: Math.max(0, input.midTiles * input.midTiles - nearTileCount),
            far: Math.max(0, totalTileCount - input.midTiles * input.midTiles),
        };
        const bandInstances: Record<GrassTileBand, number> = {
            near: Math.max(0, Math.floor(input.nearInstances)),
            mid: Math.max(0, Math.floor(input.midInstances)),
            far: Math.max(0, Math.floor(input.farInstances)),
        };
        this._entries.forEach(entry => {
            entry.retained = false;
            entry.releaseReason = "outside_window";
        });

        // Сначала помечаем полное desired-окно. Capacity pressure ниже имеет
        // право освобождать только действительно outgoing records, а не ещё не
        // посещённую retained-запись текущего окна.
        for (let z = -windowRadius; z <= windowRadius; z++) {
            for (let x = -windowRadius; x <= windowRadius; x++) {
                const isNear = Math.abs(x) <= nearRadius && Math.abs(z) <= nearRadius;
                const isFar = Math.abs(x) > midRadius || Math.abs(z) > midRadius;
                const band: GrassTileBand = isNear ? "near" : isFar ? "far" : "mid";
                const candidateInstances = getStablePerTileCount(
                    bandInstances[band],
                    bandTileCounts[band],
                );
                const chunkX = centerChunkX + x;
                const chunkZ = centerChunkZ + z;
                const key = `${chunkX}|${chunkZ}`;
                const existing = this._entryByKey.get(key);
                if (existing && candidateInstances > 0) {
                    existing.retained = true;
                    existing.releaseReason = null;
                }
            }
        }

        // Retained identities обновляются до создания нового края. Это сначала
        // применяет возможное уменьшение LOD/population и освобождает budget.
        for (let z = -windowRadius; z <= windowRadius; z++) {
            for (let x = -windowRadius; x <= windowRadius; x++) {
                const isNear = Math.abs(x) <= nearRadius && Math.abs(z) <= nearRadius;
                const isFar = Math.abs(x) > midRadius || Math.abs(z) > midRadius;
                const band: GrassTileBand = isNear ? "near" : isFar ? "far" : "mid";
                const candidateInstances = getStablePerTileCount(
                    bandInstances[band],
                    bandTileCounts[band],
                );
                const chunkX = centerChunkX + x;
                const chunkZ = centerChunkZ + z;
                const existing = this._entryByKey.get(`${chunkX}|${chunkZ}`);
                if (!existing) continue;
                if (existing
                    && candidateInstances > 0
                    && existing.band === band
                    && existing.candidateInstances === candidateInstances) {
                    existing.retained = true;
                    existing.releaseReason = null;
                    continue;
                }
                const roots = candidateInstances > 0
                    ? this._createCanonicalRootBucket(input, chunkX, chunkZ, candidateInstances)
                    : null;
                if (!roots || roots.count <= 0) {
                    existing.retained = false;
                    existing.releaseReason = "outside_window";
                    continue;
                }
                const count = roots.count;

                existing.retained = true;
                existing.releaseReason = null;
                if (existing.band !== band || existing.candidateInstances !== candidateInstances) {
                    const additional = Math.max(0, count - existing.instances);
                    if (this._ensureInstanceCapacity(additional, input.maxInstances)) {
                        this._replaceEntryGeometry(existing, input, band, candidateInstances, roots);
                    }
                }
            }
        }

        // Только теперь создаётся incoming edge. Geometry не выделяется, пока
        // steady + transition buffers не помещаются в общий hard instance cap.
        for (let z = -windowRadius; z <= windowRadius; z++) {
            for (let x = -windowRadius; x <= windowRadius; x++) {
                const isNear = Math.abs(x) <= nearRadius && Math.abs(z) <= nearRadius;
                const isFar = Math.abs(x) > midRadius || Math.abs(z) > midRadius;
                const band: GrassTileBand = isNear ? "near" : isFar ? "far" : "mid";
                const candidateInstances = getStablePerTileCount(
                    bandInstances[band],
                    bandTileCounts[band],
                );
                if (candidateInstances <= 0) continue;
                const chunkX = centerChunkX + x;
                const chunkZ = centerChunkZ + z;
                const key = `${chunkX}|${chunkZ}`;
                if (this._entryByKey.has(key)) continue;
                const roots = this._createCanonicalRootBucket(input, chunkX, chunkZ, candidateInstances);
                const count = roots.count;
                if (count <= 0 || !this._ensureInstanceCapacity(count, input.maxInstances)) {
                    continue;
                }
                this._addEntry(
                    input,
                    key,
                    chunkX,
                    chunkZ,
                    band,
                    candidateInstances,
                    count,
                    roots,
                    immediateNew,
                );
            }
        }
        this._entries.forEach(entry => {
            this._retargetEntryPresence(entry, entry.retained ? 1 : 0, input);
        });
        this._enforceTransitionReserve();
        this._ensureInstanceCapacity(0, input.maxInstances);
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _addEntry(
        input: GrassCameraTileUpdateInput,
        key: string,
        chunkX: number,
        chunkZ: number,
        band: GrassTileBand,
        candidateInstances: number,
        count: number,
        roots: GrassCanonicalRootBucket,
        immediateNew: boolean,
    ) {
        const geometry = this._createGeometry(
            band,
            count,
            roots,
        );
        const mesh = new Mesh(geometry, this._material);
        const centerX = input.fieldCenterX / Math.max(0.0001, input.tileSize);
        const centerZ = input.fieldCenterZ / Math.max(0.0001, input.tileSize);
        const entry: GrassTileEntry = {
            key,
            chunkX,
            chunkZ,
            mesh,
            geometry,
            band,
            candidateInstances,
            lodMorph: 1,
            lodSparseCandidateInstances: candidateInstances,
            rootTopologyRevision: ++this._rootTopologySequence,
            instances: count,
            fade: immediateNew ? 1 : 0,
            streamAge: immediateNew ? Number.POSITIVE_INFINITY : 0,
            streamStartRadius: Math.max(
                Math.abs(chunkX - centerX),
                Math.abs(chunkZ - centerZ),
            ),
            streamDepthBaseK: immediateNew ? 1 : 0,
            streamTimeK: immediateNew ? 1 : 0,
            streamDepthK: immediateNew ? 1 : 0,
            retained: true,
            presence: createChunkPresence(immediateNew ? 1 : 0),
            retireOrder: 0,
            frustumVisible: true,
            releaseReason: null,
        };
        mesh.name = `GrassFieldTile_${chunkX}_${chunkZ}`;
        mesh.frustumCulled = false;
        mesh.onBeforeRender = () => {
            this._uniforms.uGrassChunkFade.value = entry.fade;
            this._uniforms.uGrassSourcePerChunk.value = entry.candidateInstances;
            this._uniforms.uGroundLodMorph.value = entry.lodMorph;
            this._uniforms.uGroundLodSparsePerChunk.value = entry.lodSparseCandidateInstances;
            this._uniforms.uGrassLocalTileCenter.value.set(
                entry.mesh.position.x,
                entry.mesh.position.z,
            );
            // Эти uniforms относятся к конкретному draw одного tile.
            this._material.uniformsNeedUpdate = true;
        };
        this.add(mesh);
        this._entries.push(entry);
        this._entryByKey.set(key, entry);
    }

    private _createCanonicalRootBucket(
        input: GrassCameraTileUpdateInput,
        chunkX: number,
        chunkZ: number,
        candidateInstances: number,
    ): GrassCanonicalRootBucket {
        const tileSeed = hashTileSeed(chunkX, chunkZ, 0x47);
        const accepted = new Uint8Array(candidateInstances);
        let count = 0;

        for (let index = 0; index < candidateInstances; index++) {
            const root = this._sampleCanonicalRoot(chunkX, chunkZ, index, input.tileSize);
            const fieldX = chunkX * input.tileSize + root.x;
            const fieldZ = chunkZ * input.tileSize + root.z;
            const density = this._sampleCanonicalRootDensity(
                input.tileSize,
                fieldX,
                fieldZ,
                input.densityMap,
                input.densityPeriod,
                input.groundMaskMode,
                input.worldField,
            );
            if (!keepSpawnByDensity(
                index,
                density,
                tileSeed ^ input.densityMap.seed ^ 0xD3,
            )) continue;
            // Zero остаётся sentinel для rejected root. Для любого принятого
            // root сохраняем ровно один normalized byte effective density.
            accepted[index] = Math.max(1, Math.min(255, Math.round(density * 255)));
            count++;
        }

        const bucket: GrassCanonicalRootBucket = {
            count,
            cursor: 0,
            offsets: new Float32Array(count * 2),
            seeds: new Uint32Array(count),
            candidateIndices: new Uint32Array(count),
            ranks: new Float32Array(count),
            densities: new Uint8Array(count),
        };
        for (let index = 0; index < candidateInstances; index++) {
            if (accepted[index] === 0) continue;
            const root = this._sampleCanonicalRoot(chunkX, chunkZ, index, input.tileSize);
            const cursor = bucket.cursor++;
            bucket.offsets[cursor * 2] = root.x;
            bucket.offsets[cursor * 2 + 1] = root.z;
            bucket.seeds[cursor] = root.seed;
            bucket.candidateIndices[cursor] = index;
            bucket.ranks[cursor] = (index + 0.5) / Math.max(1, candidateInstances);
            bucket.densities[cursor] = accepted[index];
        }
        return bucket;
    }

    private _sampleCanonicalRoot(
        chunkX: number,
        chunkZ: number,
        candidateIndex: number,
        tileSize: number,
    ) {
        const tileSeed = hashTileSeed(chunkX, chunkZ, 0x47);
        const phaseX = ((tileSeed & 0xffff) + 0.5) / 65536;
        const phaseZ = (((tileSeed >>> 16) & 0xffff) + 0.5) / 65536;
        const seed = hashTileSeed(chunkX, chunkZ, candidateIndex ^ 0x6D);
        const rnd = mulberry32(seed);
        const order = candidateIndex + 0.5;
        const jitter = 0.008;
        const u = fract(phaseX + order * R2_X + (rnd() * 2 - 1) * jitter);
        const v = fract(phaseZ + order * R2_Z + (rnd() * 2 - 1) * jitter);
        const half = tileSize * 0.5;
        const out = this._canonicalRootSample;
        out.x = (u * 2 - 1) * half;
        out.z = (v * 2 - 1) * half;
        out.seed = seed;
        return out;
    }

    private _isCanonicalRootAccepted(
        candidateIndex: number,
        tileSeed: number,
        tileSize: number,
        fieldX: number,
        fieldZ: number,
        densityMap: GrassDensityMapLike,
        densityPeriod: number,
        groundMaskMode: "off" | "replace" | "multiply",
        worldField: GrassWorldFieldPort,
    ) {
        const density = this._sampleCanonicalRootDensity(
            tileSize,
            fieldX,
            fieldZ,
            densityMap,
            densityPeriod,
            groundMaskMode,
            worldField,
        );
        return keepSpawnByDensity(
            candidateIndex,
            density,
            tileSeed ^ densityMap.seed ^ 0xD3,
        );
    }

    private _sampleCanonicalRootDensity(
        tileSize: number,
        fieldX: number,
        fieldZ: number,
        densityMap: GrassDensityMapLike,
        densityPeriod: number,
        groundMaskMode: "off" | "replace" | "multiply",
        worldField: GrassWorldFieldPort,
    ) {
        const ownDensity = groundMaskMode === "replace" ? 1 : this._densityField.sample(
            fieldX,
            fieldZ,
            tileSize,
            densityMap,
            densityPeriod,
        );
        const groundDensity = groundMaskMode === "off"
            ? 1
            : worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        const density = groundMaskMode === "replace"
            ? groundDensity
            : groundMaskMode === "multiply"
                ? ownDensity * groundDensity
                : ownDensity;
        return density;
    }

    private _replaceEntryGeometry(
        entry: GrassTileEntry,
        input: GrassCameraTileUpdateInput,
        band: GrassTileBand,
        candidateInstances: number,
        roots: GrassCanonicalRootBucket,
    ) {
        const count = roots.count;
        // Старый buffer освобождается до новой LOD geometry: даже краткий
        // synchronous replacement не должен обходить общий instance hard cap.
        entry.geometry.dispose();
        const geometry = this._createGeometry(
            band,
            count,
            roots,
        );
        entry.geometry = geometry;
        entry.mesh.geometry = geometry;
        entry.band = band;
        entry.candidateInstances = candidateInstances;
        entry.rootTopologyRevision = ++this._rootTopologySequence;
        entry.instances = count;
        entry.mesh.name = `GrassFieldTile_${entry.chunkX}_${entry.chunkZ}`;
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _syncEntryPositions(input: GrassCameraTileUpdateInput) {
        this._entries.forEach(entry => {
            // Identity остаётся в непрерывном unwrapped field. Для визуальной
            // позиции сначала возвращаем её в wrapped domain, затем вычитаем
            // тот же raw center: (identity - wrapDelta) - rawCenter.
            const wrappedFieldX = entry.chunkX * input.tileSize - this._wrapDeltaX;
            const wrappedFieldZ = entry.chunkZ * input.tileSize - this._wrapDeltaZ;
            entry.mesh.position.set(
                wrappedFieldX - this._rawFieldCenterX,
                0,
                wrappedFieldZ - this._rawFieldCenterZ,
            );
        });
    }

    private _updateEntryLodHandoffs(input: GrassCameraTileUpdateInput) {
        this._entries.forEach((entry) => {
            const sparseCount = entry.band === "near"
                ? this._lodPerChunk.y
                : entry.band === "mid"
                    ? this._lodPerChunk.z
                    : entry.candidateInstances;
            entry.lodSparseCandidateInstances = Math.max(
                0,
                Math.min(entry.candidateInstances, Math.floor(sparseCount)),
            );
            entry.lodMorph = getGrassTileLodHandoff({
                band: entry.band,
                chunkX: entry.chunkX,
                chunkZ: entry.chunkZ,
                fieldCenterX: input.fieldCenterX,
                fieldCenterZ: input.fieldCenterZ,
                tileSize: input.tileSize,
                nearTiles: input.nearTiles,
                midTiles: input.midTiles,
                blendWorld: input.lodTransitionBlendWorld,
            });
        });
    }

    private _getUnwrappedFieldCenter(input: GrassCameraTileUpdateInput) {
        const rawX = Number(input.fieldCenterX) || 0;
        const rawZ = Number(input.fieldCenterZ) || 0;
        const period = Math.max(0, Number(input.densityPeriod) || 0);
        if (input.fieldCenterUnwrapped === true) {
            this._hasFieldCenter = true;
            this._fieldPeriod = period;
            this._lastFieldCenterX = rawX;
            this._lastFieldCenterZ = rawZ;
            this._unwrappedFieldCenterX = rawX;
            this._unwrappedFieldCenterZ = rawZ;
            return { x: rawX, z: rawZ };
        }
        if (!this._hasFieldCenter || Math.abs(period - this._fieldPeriod) > 0.0001) {
            this._hasFieldCenter = true;
            this._fieldPeriod = period;
            this._lastFieldCenterX = rawX;
            this._lastFieldCenterZ = rawZ;
            this._unwrappedFieldCenterX = rawX;
            this._unwrappedFieldCenterZ = rawZ;
            return { x: rawX, z: rawZ };
        }
        let dx = rawX - this._lastFieldCenterX;
        let dz = rawZ - this._lastFieldCenterZ;
        if (period > 0.0001) {
            dx -= Math.round(dx / period) * period;
            dz -= Math.round(dz / period) * period;
        }
        this._unwrappedFieldCenterX += dx;
        this._unwrappedFieldCenterZ += dz;
        this._lastFieldCenterX = rawX;
        this._lastFieldCenterZ = rawZ;
        return { x: this._unwrappedFieldCenterX, z: this._unwrappedFieldCenterZ };
    }

    private _updateEntryTransitions(input: GrassCameraTileUpdateInput, delta: number) {
        const duration = Math.max(0, Number(input.streamFade.time) || 0);
        const depthChunks = Math.max(0, Number(input.streamFade.depthCh) || 0);
        const centerChunkX = input.fieldCenterX / Math.max(0.0001, input.tileSize);
        const centerChunkZ = input.fieldCenterZ / Math.max(0.0001, input.tileSize);
        let streamActive = 0;
        let streamMinK = 1;
        let enteringRecords = 0;
        let retiringRecords = 0;
        for (let index = this._entries.length - 1; index >= 0; index--) {
            const entry = this._entries[index];
            if (entry.presence.target === 1 && entry.presence.linearPresence < 0.9999) {
                entry.streamAge += delta;
                entry.streamTimeK = duration <= 0 ? 1 : Math.min(1, entry.streamAge / duration);
                const radius = Math.max(
                    Math.abs(entry.chunkX - centerChunkX),
                    Math.abs(entry.chunkZ - centerChunkZ),
                );
                // Depth измеряет не абсолютное положение tile внутри окна, а
                // сколько chunk-space он прошёл внутрь после собственного
                // появления. Поэтому новый внешний ряд всегда начинает с 0,
                // а Hybrid не перескакивает через time-fade в первый же кадр.
                const travelledInward = Math.max(0, entry.streamStartRadius - radius);
                const nextDepthK = depthChunks <= 0
                    ? 1
                    : Math.min(1, entry.streamDepthBaseK + travelledInward / depthChunks);
                entry.streamDepthK = Math.max(entry.streamDepthK, nextDepthK);
                const linearK = input.streamFade.mode === "time"
                    ? entry.streamTimeK
                    : input.streamFade.mode === "depth"
                        ? entry.streamDepthK
                        : Math.max(entry.streamTimeK, entry.streamDepthK);
                raiseChunkPresence(entry.presence, linearK);
                entry.fade = evalCurve(input.streamFade.curve, entry.presence.linearPresence);
                if (entry.fade < 0.9999) {
                    streamActive++;
                    streamMinK = Math.min(streamMinK, entry.fade);
                } else {
                    entry.fade = 1;
                }
            } else if (entry.presence.target === 0 && entry.presence.linearPresence > 0) {
                const releaseStep = duration <= 0 ? 1 : delta / duration;
                advanceChunkPresence(entry.presence, releaseStep);
                entry.fade = evalCurve(input.streamFade.curve, entry.presence.linearPresence);
                if (entry.fade > 0.0001) {
                    streamActive++;
                    streamMinK = Math.min(streamMinK, entry.fade);
                }
            }
            if (canReleaseChunkPresence(entry.presence, entry.retained)) this._removeEntry(entry);
        }
        for (let index = 0; index < this._entries.length; index++) {
            const phase = getChunkPresencePhase(this._entries[index].presence);
            if (phase === "entering") enteringRecords++;
            if (phase === "retiring") retiringRecords++;
        }
        this.worldLayerState.enteringRecords = enteringRecords;
        this.worldLayerState.retiringRecords = retiringRecords;
        this.monitors.stream_active = streamActive;
        this.monitors.stream_k = streamActive > 0 ? streamMinK : 1;
    }

    private _retargetEntryPresence(
        entry: GrassTileEntry,
        target: 0 | 1,
        input: GrassCameraTileUpdateInput,
    ) {
        const previous = entry.presence.target;
        retargetChunkPresence(entry.presence, target);
        if (previous === target) return;
        if (target === 0) {
            entry.retireOrder = ++this._retireSequence;
            entry.releaseReason = "outside_window";
            return;
        }
        entry.releaseReason = null;

        // Re-entry продолжает существующую фазу без reseed. Time/Depth drivers
        // получают текущую linearPresence как новую базу и не могут дать pop.
        const current = entry.presence.linearPresence;
        const duration = Math.max(0, Number(input.streamFade.time) || 0);
        const depthChunks = Math.max(0, Number(input.streamFade.depthCh) || 0);
        const centerChunkX = input.fieldCenterX / Math.max(0.0001, input.tileSize);
        const centerChunkZ = input.fieldCenterZ / Math.max(0.0001, input.tileSize);
        entry.streamAge = duration > 0 ? current * duration : 0;
        entry.streamTimeK = current;
        entry.streamDepthK = current;
        entry.streamDepthBaseK = depthChunks > 0 ? current : 1;
        entry.streamStartRadius = Math.max(
            Math.abs(entry.chunkX - centerChunkX),
            Math.abs(entry.chunkZ - centerChunkZ),
        );
    }

    private _enforceTransitionReserve() {
        let outgoing = 0;
        for (let index = 0; index < this._entries.length; index++) {
            if (!this._entries[index].retained) outgoing++;
        }
        while (outgoing > this._transitionRecordCap) {
            let victim: GrassTileEntry | null = null;
            for (let index = 0; index < this._entries.length; index++) {
                const entry = this._entries[index];
                if (entry.retained) continue;
                if (!victim
                    || entry.presence.linearPresence < victim.presence.linearPresence
                    || (entry.presence.linearPresence === victim.presence.linearPresence
                        && entry.retireOrder < victim.retireOrder)) {
                    victim = entry;
                }
            }
            if (!victim) break;
            this._forceReleaseOutgoing(victim);
            outgoing--;
        }
    }

    /** Освобождает outgoing buffers до выделения incoming geometry. */
    private _ensureInstanceCapacity(additionalInstances: number, maxInstances: number) {
        const cap = Math.max(0, Math.floor(Number(maxInstances) || 0));
        const additional = Math.max(0, Math.floor(Number(additionalInstances) || 0));
        let resident = 0;
        for (let index = 0; index < this._entries.length; index++) {
            resident += this._entries[index].instances;
        }
        while (resident + additional > cap) {
            let victim: GrassTileEntry | null = null;
            for (let index = 0; index < this._entries.length; index++) {
                const entry = this._entries[index];
                if (entry.retained) continue;
                if (!victim
                    || entry.presence.linearPresence < victim.presence.linearPresence
                    || (entry.presence.linearPresence === victim.presence.linearPresence
                        && entry.retireOrder < victim.retireOrder)) {
                    victim = entry;
                }
            }
            if (!victim) return false;
            resident -= victim.instances;
            this._forceReleaseOutgoing(victim);
        }
        return true;
    }

    private _forceReleaseOutgoing(entry: GrassTileEntry) {
        if (entry.retained) return false;
        entry.releaseReason = "budget_pressure";
        this.worldLayerState.lastForcedReleaseReason = entry.releaseReason;
        this._forcedReleaseRecords++;
        this._removeEntry(entry);
        return true;
    }

    private _syncMonitors() {
        const active = this._entries.filter(entry => entry.fade > 0.0001);
        const retained = active.filter(entry => entry.retained);
        this.monitors.tiles = active.length;
        this.monitors.instances = active.reduce((sum, entry) => sum + entry.instances, 0);
        const setBand = (band: GrassTileBand) => {
            const entries = retained.filter(entry => entry.band === band);
            const values = entries.map(entry => entry.instances);
            const range = values.length > 0
                ? `${Math.min(...values)}..${Math.max(...values)}`
                : "0..0";
            const instances = entries.reduce((sum, entry) => sum + entry.instances, 0);
            if (band === "near") {
                this.monitors.near_tiles = entries.length;
                this.monitors.near_instances = instances;
                this.monitors.near_tile_range = range;
            } else if (band === "mid") {
                this.monitors.mid_tiles = entries.length;
                this.monitors.mid_instances = instances;
                this.monitors.mid_tile_range = range;
            } else {
                this.monitors.far_tiles = entries.length;
                this.monitors.far_instances = instances;
                this.monitors.far_tile_range = range;
            }
        };
        TILE_BANDS.forEach(setBand);
    }

    private _createGeometry(
        band: GrassTileBand,
        count: number,
        roots: GrassCanonicalRootBucket,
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
        const coss = new Float32Array(count);
        const rootRanks = new Float32Array(count);
        const rootDensities = new Uint8Array(count);
        const sparseCandidateInstances = band === "near"
            ? Math.floor(this._lodPerChunk.y)
            : band === "mid"
                ? Math.floor(this._lodPerChunk.z)
                : Math.floor(this._lodPerChunk.z);
        const cloneOrigins = this._createCloneOrigins(roots, sparseCandidateInstances);
        const min = -0.35;
        const max = 0.35;

        for (let i = 0; i < count; i++) {
            // Low-discrepancy roots равномерно заполняют весь tile без
            // случайных пустых полос у его кромок. Порядок не зависит от
            // выбранного LOD count, поэтому плотность меняет только prefix.
            const rootSeed = roots.seeds[i];
            offsets[i * 3] = roots.offsets[i * 2];
            offsets[i * 3 + 1] = 0;
            offsets[i * 3 + 2] = roots.offsets[i * 2 + 1];
            rootRanks[i] = roots.ranks[i];
            rootDensities[i] = roots.densities[i];

            const rootRnd = mulberry32(rootSeed);

            const angleY = Math.PI - rootRnd() * (2 * Math.PI);
            sins[i] = Math.sin(angleY * 0.5);
            coss[i] = Math.cos(angleY * 0.5);
            let qx = 0;
            let qy = Math.sin(angleY * 0.5);
            let qz = 0;
            let qw = Math.cos(angleY * 0.5);

            const angleX = rootRnd() * (max - min) + min;
            const sx = Math.sin(angleX * 0.5);
            const cx = Math.cos(angleX * 0.5);
            let nx = qw * sx + qx * cx;
            let ny = qy * cx + qz * sx;
            let nz = qz * cx - qy * sx;
            let nw = qw * cx - qx * sx;
            qx = nx; qy = ny; qz = nz; qw = nw;

            const angleZ = rootRnd() * (max - min) + min;
            const sz = Math.sin(angleZ * 0.5);
            const cz = Math.cos(angleZ * 0.5);
            nx = qx * cz + qy * sz;
            ny = qy * cz - qx * sz;
            nz = qw * sz + qz * cz;
            nw = qw * cz - qz * sz;
            const invLength = 1 / Math.max(0.000001, Math.hypot(nx, ny, nz, nw));
            orientations[i * 4] = nx * invLength;
            orientations[i * 4 + 1] = ny * invLength;
            orientations[i * 4 + 2] = nz * invLength;
            orientations[i * 4 + 3] = nw * invLength;
            stretches[i] = rootRnd();
        }

        geometry.setAttribute("offset", new InstancedBufferAttribute(offsets, 3));
        geometry.setAttribute("orientation", new InstancedBufferAttribute(orientations, 4));
        geometry.setAttribute("stretch", new InstancedBufferAttribute(stretches, 1));
        geometry.setAttribute("halfRootAngleSin", new InstancedBufferAttribute(sins, 1));
        geometry.setAttribute("halfRootAngleCos", new InstancedBufferAttribute(coss, 1));
        geometry.setAttribute("rootRank", new InstancedBufferAttribute(rootRanks, 1));
        geometry.setAttribute("lodCloneOrigin", new InstancedBufferAttribute(cloneOrigins, 2));
        geometry.setAttribute(
            GRASS_ROOT_DENSITY_ATTRIBUTE,
            new InstancedBufferAttribute(rootDensities, 1, true),
        );
        geometry.instanceCount = count;
        return geometry;
    }

    private _createCloneOrigins(
        roots: GrassCanonicalRootBucket,
        sparseCandidateInstances: number,
    ) {
        const origins = new Float32Array(roots.offsets);
        const sparseCount = Math.max(0, Math.floor(sparseCandidateInstances));
        if (sparseCount <= 0 || roots.count <= 1) return origins;

        // One representative common root per local cell is enough to make the
        // split read as a nearby clone without an O(N²) nearest-neighbour pass.
        const gridSize = 8;
        const representatives = new Int32Array(gridSize * gridSize);
        representatives.fill(-1);
        let extent = 0.0001;
        for (let index = 0; index < roots.count; index++) {
            extent = Math.max(
                extent,
                Math.abs(roots.offsets[index * 2]),
                Math.abs(roots.offsets[index * 2 + 1]),
            );
        }
        const toCell = (value: number) => Math.max(
            0,
            Math.min(gridSize - 1, Math.floor(((value / extent) * 0.5 + 0.5) * gridSize)),
        );

        let commonRoots = 0;
        for (let index = 0; index < roots.count; index++) {
            if (roots.candidateIndices[index] >= sparseCount) continue;
            commonRoots++;
            const cellX = toCell(roots.offsets[index * 2]);
            const cellZ = toCell(roots.offsets[index * 2 + 1]);
            const cell = cellZ * gridSize + cellX;
            if (representatives[cell] < 0) representatives[cell] = index;
        }
        if (commonRoots === 0) return origins;

        for (let index = 0; index < roots.count; index++) {
            if (roots.candidateIndices[index] < sparseCount) continue;
            const x = roots.offsets[index * 2];
            const z = roots.offsets[index * 2 + 1];
            let best = -1;
            let bestDistanceSq = Number.POSITIVE_INFINITY;
            for (let cell = 0; cell < representatives.length; cell++) {
                const candidate = representatives[cell];
                if (candidate < 0) continue;
                const dx = roots.offsets[candidate * 2] - x;
                const dz = roots.offsets[candidate * 2 + 1] - z;
                const distanceSq = dx * dx + dz * dz;
                if (distanceSq < bestDistanceSq) {
                    best = candidate;
                    bestDistanceSq = distanceSq;
                }
            }
            if (best < 0) continue;
            origins[index * 2] = roots.offsets[best * 2];
            origins[index * 2 + 1] = roots.offsets[best * 2 + 1];
        }
        return origins;
    }

    private _syncBounds(tileSize: number, amplitude: number, bladeH: number) {
        const boundsKey = [tileSize, amplitude, bladeH]
            .map(value => Number(value).toFixed(5))
            .join("|");
        if (boundsKey === this._boundsKey) return;
        this._boundsKey = boundsKey;

        const half = tileSize * 0.5;
        // Небольшой запас включает tile до того, как реальные травинки войдут
        // в экран, поэтому переключение visible происходит за краем кадра.
        const pad = Math.max(0.35, Math.abs(bladeH) * 1.5);
        const yMin = -Math.abs(amplitude) - pad;
        const yMax = Math.abs(amplitude) + Math.abs(bladeH) * 2.5 + pad;
        this._entries.forEach(entry => {
            entry.geometry.boundingBox = entry.geometry.boundingBox ?? new Box3();
            entry.geometry.boundingBox.min.set(-half - pad, yMin, -half - pad);
            entry.geometry.boundingBox.max.set(half + pad, yMax, half + pad);
            entry.geometry.boundingSphere = entry.geometry.boundingSphere ?? new Sphere();
            entry.geometry.boundingBox.getBoundingSphere(entry.geometry.boundingSphere);
        });
    }

    private _updateCameraVisibility(camera: Camera | null) {
        let visibleTiles = 0;
        let visibleInstances = 0;
        const visibleBands: Record<GrassTileBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };
        const visibleBandInstances: Record<GrassTileBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };

        if (camera) {
            camera.updateWorldMatrix(true, false);
            this._cameraInverse.copy(camera.matrixWorld).invert();
            this._projectionView.multiplyMatrices(camera.projectionMatrix, this._cameraInverse);
            this._frustum.setFromProjectionMatrix(this._projectionView);
            this.updateWorldMatrix(true, true);
        }

        this._entries.forEach(entry => {
            // A newly streamed edge exists in memory before it has grown in.
            // Do not submit or count a zero-scale tile during that frame: besides
            // keeping the monitors honest, this avoids a useless full instance draw.
            let frustumVisible = true;
            if (camera && entry.geometry.boundingSphere) {
                this._tmpSphere.copy(entry.geometry.boundingSphere).applyMatrix4(entry.mesh.matrixWorld);
                frustumVisible = this._frustum.intersectsSphere(this._tmpSphere);
            }
            entry.frustumVisible = frustumVisible;
            const visible = entry.fade > 0.0001 && frustumVisible;
            entry.mesh.visible = visible;
            if (visible) {
                visibleTiles++;
                visibleInstances += entry.instances;
                visibleBands[entry.band]++;
                visibleBandInstances[entry.band] += entry.instances;
            }
        });

        this.monitors.visible_tiles = visibleTiles;
        this.monitors.visible_instances = visibleInstances;
        this.monitors.visible_near_tiles = visibleBands.near;
        this.monitors.visible_mid_tiles = visibleBands.mid;
        this.monitors.visible_far_tiles = visibleBands.far;
        this.monitors.visible_near_instances = visibleBandInstances.near;
        this.monitors.visible_mid_instances = visibleBandInstances.mid;
        this.monitors.visible_far_instances = visibleBandInstances.far;
    }

    private _updateDebugVisibility(enabled: boolean, tileSize: number, amplitude: number, bladeH: number) {
        this._debugRoot.visible = enabled;
        if (!enabled) return;

        this._ensureDebugMeshes();
        const counts: Record<GrassTileBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };
        const planeSize = Math.max(0.01, tileSize * 0.92);
        const debugY = Math.abs(amplitude) + Math.abs(bladeH) * 0.2 + 0.03;
        this._debugScale.set(planeSize, planeSize, 1);

        // Debug показывает именно прошедшие frustum-test плитки. Матрицы
        // обновляются только при активном D и уплотняются в три draw call.
        this._entries.forEach(entry => {
            if (!entry.mesh.visible) return;
            const debugMesh = this._debugMeshes[entry.band];
            if (!debugMesh) return;
            const index = counts[entry.band]++;
            this._debugPosition.set(entry.mesh.position.x, debugY, entry.mesh.position.z);
            this._debugMatrix.compose(this._debugPosition, this._debugRotation, this._debugScale);
            debugMesh.setMatrixAt(index, this._debugMatrix);
        });

        TILE_BANDS.forEach(band => {
            const mesh = this._debugMeshes[band];
            if (!mesh) return;
            mesh.count = counts[band];
            mesh.instanceMatrix.needsUpdate = true;
        });
    }

    private _ensureDebugMeshes() {
        const capacities: Record<GrassTileBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };
        this._entries.forEach(entry => capacities[entry.band]++);
        const nextKey = TILE_BANDS.map(band => `${band}:${capacities[band]}`).join("|");
        if (this._debugGeometry && this._debugCapacityKey === nextKey) return;

        this._disposeDebugMeshes();
        this._debugGeometry = new PlaneGeometry(1, 1, 1, 1);
        TILE_BANDS.forEach(band => {
            const capacity = capacities[band];
            if (capacity <= 0 || !this._debugGeometry) return;
            const material = new MeshBasicMaterial({
                color: GRASS_CAMERA_TILES_DEBUG_COLORS[band],
                transparent: true,
                opacity: 0.2,
                depthTest: false,
                depthWrite: false,
                side: DoubleSide,
            });
            const mesh = new InstancedMesh(this._debugGeometry, material, capacity);
            mesh.name = `GrassCameraTilesDebug_${band}`;
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.renderOrder = 1000;
            this._debugMaterials[band] = material;
            this._debugMeshes[band] = mesh;
            this._debugRoot.add(mesh);
        });
        this._debugCapacityKey = nextKey;
    }

    private _disposeDebugMeshes() {
        TILE_BANDS.forEach(band => {
            const mesh = this._debugMeshes[band];
            mesh?.removeFromParent();
            mesh?.dispose();
            this._debugMaterials[band]?.dispose();
            delete this._debugMeshes[band];
            delete this._debugMaterials[band];
        });
        this._debugGeometry?.dispose();
        this._debugGeometry = null;
        this._debugCapacityKey = "";
    }

    private _disposeEntries() {
        this._entries.forEach(entry => {
            entry.mesh.removeFromParent();
            entry.geometry.dispose();
        });
        this._entries.length = 0;
        this._entryByKey.clear();
        TILE_BANDS.forEach(band => {
            this._bladeGeometries[band]?.dispose();
            delete this._bladeGeometries[band];
        });
        this._debugCapacityKey = "";
        this._fieldLayoutKey = "";
    }

    private _removeEntry(entry: GrassTileEntry) {
        const index = this._entries.indexOf(entry);
        if (index >= 0) this._entries.splice(index, 1);
        this._entryByKey.delete(entry.key);
        entry.mesh.removeFromParent();
        entry.geometry.dispose();
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    dispose() {
        this._disposeEntries();
        this._disposeDebugMeshes();
        this._densityField.clear();
        this._material.dispose();
        this.removeFromParent();
    }
}
