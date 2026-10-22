import * as THREE from "three";

import {
    ChunkLayerTraceView,
    type ChunkLayerTraceBand,
    type ChunkLayerTraceVerticalLevel,
} from "../WorldField/ChunkLayerTraceView";
import {
    CHUNK_TIER_COLORS,
    CHUNK_TRACE_INERT_BAND_ALPHA,
} from "../WorldField/ChunkTierColors";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldFieldChunk } from "../WorldField/WorldFieldChunk";
import { chunkRadiusToOuterWindow } from "../WorldField/ChunkWindowGui";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    computeSurfaceRepresentationWeight,
    resolveSurfaceVerticalLod,
    surfaceVerticalDistanceCells,
    surfaceVerticalLodTraceLevelId,
    type SurfaceVerticalLod,
} from "../WorldField/SurfaceVerticalLodPolicy";
import { resolveEffectiveVerticalZoneFromWorld } from "../WorldField/ChunkTraceDebugFields";
import { smoothstep01 } from "../WorldGeneration/SeamlessSpawnContract";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";
import {
    forEachMorphMeshEnvironmentScatterCellSample,
    getMorphMeshEnvironmentScatterCellSamplerKey,
    hasMorphMeshEnvironmentScatterPopulation,
    type MorphMeshEnvironmentScatterCell,
    type MorphMeshEnvironmentScatterSurfaceSampler,
} from "./MorphMeshEnvironmentScatterCellSampler";
import { MORPH_MESH_TERRAIN_ASSET_ROOT, MORPH_MESH_TERRAIN_THEMES } from "./MorphMeshTerrainCatalog";
import {
    MorphWorldLayerAdapter,
    resolveMorphScatterPresencePhase,
    type MorphWorldLayerAggregateState,
    type MorphWorldLayerRecordState,
} from "./MorphMeshWorldLayerAdapter";
import {
    MorphMeshScatterChunkRepresentationAdapter,
    type MorphMeshScatterSchematicPointVisitor,
} from "./MorphMeshScatterChunkRepresentation";

const COVER_ASSET_ROOT = "assets/sun_fly/environment/seedthree/ground-cover";
const UP = new THREE.Vector3(0, 1, 0);

export type MorphScatterBand = "near" | "mid" | "preload";
export type MorphScatterWindRuntime = {
    enabled: boolean;
    directionToDeg: number;
    speed: number;
    strength: number;
    waveScale: number;
};
export type MorphScatterDebugChunk = {
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    band: MorphScatterBand;
    fade: number;
    instances: number;
};

type ScatterUniforms = {
    time: { value: number };
    direction: { value: THREE.Vector2 };
    strength: { value: number };
    speed: { value: number };
    scale: { value: number };
    fade: { value: number };
};

type ScatterMaterial = THREE.MeshStandardMaterial & {
    userData: { scatterUniforms?: ScatterUniforms };
};

type ChunkRecord = {
    id: string;
    sourceKey: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    revision: number;
    band: MorphScatterBand;
    group: THREE.Group;
    meshes: THREE.InstancedMesh[];
    fade: number;
    targetFade: number;
    retained: boolean;
    instances: number;
    debugPoints: number[];
};

type MatrixEntry = { matrix: THREE.Matrix4; variant: number };

function createCardGeometry(crossed: boolean) {
    const geometry = new THREE.BufferGeometry();
    const positions = crossed
        ? [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5]
        : [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0];
    const planeCount = crossed ? 2 : 1;
    const uvs = Array.from({ length: planeCount }, () => [0, 0, 1, 0, 1, 1, 0, 1]).flat();
    const normals = Array.from({ length: planeCount * 4 }, () => [0, 1, 0]).flat();
    const indices = crossed ? [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] : [0, 1, 2, 0, 2, 3];
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.name = crossed ? "MorphScatterCrossCardNear" : "MorphScatterSingleCardMid";
    return geometry;
}

export class MorphMeshEnvironmentScatter extends THREE.Group {
    readonly runtime = {
        active_chunks: 0,
        near_chunks: 0,
        mid_chunks: 0,
        preload_chunks: 0,
        instances: 0,
        visible_instances: 0,
        transitions: 0,
        ground_mask_source: "Off",
        vertical_lod: "Off",
        altitude_cells: 0,
        vertical_detail: 1,
    };

    private readonly _loader = new THREE.TextureLoader();
    private readonly _records = new Map<string, ChunkRecord>();
    private _placementDiscontinuityPending = false;
    private _traceChunks: MorphScatterDebugChunk[] = [];
    private readonly _textures: THREE.Texture[] = [];
    private readonly _materials = new Map<string, ScatterMaterial>();
    private readonly _geometries = new Map<string, THREE.BufferGeometry>();
    private readonly _fieldShift = new THREE.Vector3();
    private readonly _dataWindowFocus = new THREE.Vector2();
    private readonly _normal = new THREE.Vector3();
    private readonly _position = new THREE.Vector3();
    private readonly _scale = new THREE.Vector3();
    private readonly _rotation = new THREE.Quaternion();
    private readonly _tilt = new THREE.Quaternion();
    private readonly _yaw = new THREE.Quaternion();
    private readonly _matrix = new THREE.Matrix4();
    private readonly _debugRoot = new THREE.Group();
    private readonly _chunkTrace = new ChunkLayerTraceView("MorphScatterChunkLayoutTrace");
    private readonly _debugPoints = new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({ vertexColors: true, size: 4, sizeAttenuation: false, depthTest: false, depthWrite: false }),
    );
    private _assetKey = "";
    private _distributionKey = "";
    private _desiredKey = "";
    private _debugGeometryKey = "";
    private _lastElapsed = -1;
    private _windPhase = 0;
    private _windPhaseInitialized = false;
    private _verticalLodTier: SurfaceVerticalLod = "near";
    private _verticalDetail = 1;
    // Canonical Production Focus (Hero-адрес): задаёт canonical окно planned trace
    // и публикуемый focus. Field-домен стриминг records не пересеивается — focus
    // задаёт только адрес/окно (эталон Grass).
    private readonly _productionFocusCell = { x: 0, y: 0, z: 0 };
    private _productionFocusCellSize = 1;
    private _productionFocusValid = false;
    private readonly _traceWorldCenter = new THREE.Vector3();
    private readonly _traceFieldCenter = new THREE.Vector2();
    // Canonical Hero для additive Hero Probe, Focus Cell и Effective.
    private readonly _traceHeroWorld = new THREE.Vector3();
    private _traceHeroWorldValid = false;
    /** Латч Y-клетки героя для Effective-зоны (state key без дёргания). */
    private readonly _effectiveVerticalLatch = { heroCellY: Number.NaN };
    private readonly _traceHeroFieldXZ = new THREE.Vector2();
    // Пул для v2 trace: bands (near/mid/preload + inert far) и vertical-призмы.
    private readonly _traceBands: ChunkLayerTraceBand[] = [
        { id: "near", outerWindow: 1, color: CHUNK_TIER_COLORS.near },
        { id: "mid", outerWindow: 1, color: CHUNK_TIER_COLORS.mid },
        { id: "preload", outerWindow: 1, color: CHUNK_TIER_COLORS.preload },
        // Far отсутствует в runtime scatter (внешняя зона всегда Preload):
        // inert-полоса контракта единых 4 зон — внешнее реальное окно + 2.
        {
            id: "far",
            outerWindow: 1,
            color: CHUNK_TIER_COLORS.far,
            alpha: CHUNK_TRACE_INERT_BAND_ALPHA,
        },
    ];
    private readonly _traceVerticalLevels: ChunkLayerTraceVerticalLevel[] = [
        { id: "near_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.near, alpha: 0.85 },
        { id: "fit_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.mid, alpha: 0.6 },
        { id: "far_end", height: 0, outerWindow: 1, color: CHUNK_TIER_COLORS.far, alpha: 0.4 },
    ];
    private _worldLayerWorldField: WorldField | null = null;
    private _worldLayerEnvironment: MorphMeshEnvironmentConfig | null = null;
    private _worldLayerMorphEnabled = false;
    private _forcedReleaseRecords = 0;
    private _retainedInstances = 0;
    private _retainedPoints = 0;
    private _representationTopologyRevision = 0;
    private readonly _representationWorldTopology = {
        enabled: false,
        activeChunkCount: -1,
        centerChunkX: Number.NaN,
        centerChunkZ: Number.NaN,
        chunkSize: Number.NaN,
        chunkResolution: Number.NaN,
        samplePointCount: -1,
        surfaceMin: Number.NaN,
        surfaceMax: Number.NaN,
    };
    private readonly _worldLayerFocusWorld = new THREE.Vector3();
    private readonly _worldLayerOriginWorld = new THREE.Vector3();
    private readonly _worldLayerRecordCenter = new THREE.Vector3();
    private readonly _worldLayerRecordState: MorphWorldLayerRecordState = {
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
    readonly worldLayerSnapshotProvider = new MorphWorldLayerAdapter({
        ownerId: "morph_mesh",
        layerId: "environment_scatter",
        spatialType: "surface_shell",
        runtimeKind: "retained_records",
        presenceMode: "record_presence",
        source: {
            writeAggregate: target => this._writeWorldLayerAggregate(target),
            forEachRecord: visit => this._forEachWorldLayerRecord(visit),
        },
    });
    readonly chunkRepresentationProvider = new MorphMeshScatterChunkRepresentationAdapter({
        isProductionEnabled: () => this._isProductionEnabled(),
        getProductionDisabledReason: () => this._getProductionDisabledReason(),
        isProductionVisible: () => this._verticalDetail > 0.001,
        getProductionVisibilityUnavailableReason: () => this._verticalLodTier === "off"
            ? "Surface Objects are hidden by Vertical LOD (off)"
            : "Surface Objects vertical detail has faded to zero",
        isSimplifiedActive: () => this._verticalLodTier !== "near"
            || this.runtime.mid_chunks + this.runtime.preload_chunks > 0,
        isWorldDataAvailable: () => this._isWorldDataAvailable(),
        getWorldDataUnavailableReason: () => this._getWorldDataUnavailableReason(),
        hasActiveChunks: () => (this._worldLayerWorldField?.activeChunks.size ?? 0) > 0,
        hasEnabledPopulation: () => this._hasEnabledPopulation(),
        getRetainedRecordCount: () => this.runtime.near_chunks
            + this.runtime.mid_chunks
            + this.runtime.preload_chunks,
        getRetainedInstanceCount: () => this._retainedInstances,
        getRetainedPointCount: () => this._retainedPoints,
        getTopologyRevision: () => this._representationTopologyRevision,
        forEachSchematicPoint: visit => this._forEachSchematicPoint(visit),
    });

    constructor() {
        super();
        this.name = "MorphMeshEnvironmentScatterPool";
        this._debugRoot.name = "MorphScatterChunkLodDebug";
        this._debugPoints.name = "MorphScatterChunkCenters";
        this._debugRoot.add(this._chunkTrace, this._debugPoints);
        this.add(this._debugRoot);
        this.visible = false;
    }

    /**
     * Canonical Production Focus (Hero-адрес) от MorphMesh для planned trace и
     * публикуемого focus. Field-домен residency records не пересеивается: focus
     * задаёт только canonical адрес/окно. Camera приходит через `update(...)`.
     */
    setProductionFocus(focus: ProductionFocusSnapshot | null | undefined) {
        if (!focus || !focus.valid) {
            // Ревью 1.3: невалидный снапшот не липнет — vertical tier и Hero Probe
            // не должны зависать на последнем валидном герое. Fallback-якорь снова
            // приходит через setHeroProbeAnchor (posHero) из Morph.
            this._productionFocusValid = false;
            this._traceHeroWorldValid = false;
            return;
        }
        this._productionFocusCell.x = Math.round(focus.focusCell.x);
        this._productionFocusCell.y = Math.round(focus.focusCell.y);
        this._productionFocusCell.z = Math.round(focus.focusCell.z);
        this._productionFocusCellSize = Math.max(0.0001, focus.cellSize);
        this._productionFocusValid = true;
        this._traceHeroWorld.copy(focus.heroWorldPosition);
        this._traceHeroWorldValid = true;
    }

    /**
     * Fallback canonical Hero для additive Hero Probe/Effective.
     * MorphMesh передаёт ту же scene-позицию Hero, что видят другие consumers;
     * residency, records и seed её не читают.
     */
    setHeroProbeAnchor(position: { x: number; y: number; z: number } | null) {
        if (position) {
            this._traceHeroWorld.set(position.x, position.y, position.z);
            this._traceHeroWorldValid = true;
        } else if (!this._productionFocusValid) {
            this._traceHeroWorldValid = false;
        }
    }

    update(
        elapsed: number,
        worldField: WorldField,
        environment: MorphMeshEnvironmentConfig,
        morphEnabled: boolean,
        worldWind: MorphScatterWindRuntime | null = null,
        camera: THREE.Camera | null = null,
        transitionDelta?: number,
    ) {
        this._forcedReleaseRecords = 0;
        this._worldLayerWorldField = worldField;
        this._worldLayerEnvironment = environment;
        this._worldLayerMorphEnabled = morphEnabled;
        this._syncRepresentationWorldTopology(worldField);
        const config = environment.scatter;
        const enabled = morphEnabled && environment.enabled && config.enabled;
        const traceEnabled = config.debug_enabled === true;
        const traceDataEnabled = traceEnabled || config.map_debug_enabled === true;
        const dt = Number.isFinite(transitionDelta)
            ? Math.min(0.1, Math.max(0, Number(transitionDelta)))
            : this._lastElapsed < 0
                ? 1 / 60
                : Math.min(0.1, Math.max(0, elapsed - this._lastElapsed));
        this._lastElapsed = elapsed;
        if (this._syncVerticalLod(worldField, environment, dt)) {
            this._syncRecordGeometryForVerticalTier();
        }
        this.runtime.ground_mask_source = config.ground_mask_mode === "off"
            ? "Off"
            : worldField.isGroundHeightMaskEnabled() ? "Ready" : "Morph Height Alpha off";
        this.visible = (enabled && this._verticalDetail > 0.001) || traceEnabled;
        this._debugRoot.visible = traceEnabled;
        if (!traceEnabled) this._chunkTrace.hide();
        this.position.copy(worldField.getDataFieldShiftWorld(1, this._fieldShift));
        worldField.getDataWindowCenterField(this._dataWindowFocus);
        if (!enabled) {
            this._clearRecords("owner_disabled");
            this._disposeAssets();
            if (traceEnabled) {
                const desired = this._collectDesiredChunks(worldField, environment);
                this._syncTraceChunks(desired);
                this._syncTraceDebugGeometry(worldField, environment);
            } else {
                this._traceChunks = [];
                this._resetDebugGeometry();
            }
            this.chunkRepresentationProvider.refresh();
            return;
        }

        const assetKey = `${environment.biome}|${environment.material.theme}`;
        if (assetKey !== this._assetKey) {
            this._clearRecords("topology_reset");
            this._disposeAssets();
            this._assetKey = assetKey;
        }
        this._ensureAssets(environment);

        const distributionKey = [
            this._getDistributionKey(environment),
            config.ground_mask_mode === "off" ? "-" : worldField.getGroundHeightMaskKey(),
        ].join("|");
        if (distributionKey !== this._distributionKey) {
            this._clearRecords("topology_reset");
            this._distributionKey = distributionKey;
            this._representationTopologyRevision++;
        }

        const desired = this._collectDesiredChunks(worldField, environment);
        if (traceDataEnabled) this._syncTraceChunks(desired);
        else if (this._traceChunks.length > 0) this._traceChunks = [];
        if (traceEnabled) {
            this._syncPlannedChunkTrace(worldField, environment);
        } else {
            this._chunkTrace.hide();
        }
        this._syncChunkRecords(desired, worldField, environment);
        this._updateTransitions(dt, worldField, environment);
        this._updateWind(elapsed, dt, environment, worldWind);
        this._syncRuntime();
        this.chunkRepresentationProvider.refresh();
        if (traceEnabled) {
            const desiredKey = Array.from(desired.entries())
                .map(([id, entry]) => `${id}:${entry.band}`)
                .sort()
                .join("|");
            const debugFadeKey = Array.from(this._records.values())
                .map(record => `${record.id}:${Math.round(record.fade * 10)}`)
                .join("|");
            const debugGeometryKey = `${desiredKey}|${debugFadeKey}`;
            if (debugGeometryKey !== this._debugGeometryKey) {
                this._desiredKey = desiredKey;
                this._debugGeometryKey = debugGeometryKey;
                this._syncDebugGeometry(environment);
            }
        } else {
            this._desiredKey = "";
            if (this._debugGeometryKey !== "off") this._resetDebugGeometry();
        }
    }

    invalidate() {
        this._desiredKey = "";
        this._representationTopologyRevision++;
    }

    getDebugChunks(): MorphScatterDebugChunk[] {
        if (this._records.size === 0 && this._traceChunks.length > 0) return [...this._traceChunks];
        return Array.from(this._records.values()).map(record => ({
            key: record.sourceKey,
            chunkX: record.chunkX,
            chunkZ: record.chunkZ,
            centerX: record.centerX,
            centerZ: record.centerZ,
            size: record.size,
            band: record.band,
            fade: record.fade,
            instances: record.instances,
        }));
    }

    forEachDebugPoint(
        visit: (fieldX: number, fieldZ: number, band: MorphScatterBand, fade: number) => void,
    ) {
        this.chunkRepresentationProvider.forEachSchematicPoint(
            (fieldX, _fieldY, fieldZ, _kind, band, presence) => {
                visit(fieldX, fieldZ, band, presence);
            },
        );
    }

    private _forEachSchematicPoint(visit: MorphMeshScatterSchematicPointVisitor) {
        let hasRetainedRecords = false;
        this._records.forEach(record => {
            if (!record.retained) return;
            hasRetainedRecords = true;
            for (let index = 0; index < record.debugPoints.length; index += 3) {
                visit(
                    record.debugPoints[index],
                    record.debugPoints[index + 1],
                    record.debugPoints[index + 2],
                    "record",
                    record.band,
                    record.fade,
                );
            }
        });
        if (hasRetainedRecords) return;

        const worldField = this._worldLayerWorldField;
        const environment = this._worldLayerEnvironment;
        if (!worldField || !environment || !this._isWorldDataAvailable()) return;

        const desired = this._collectDesiredChunks(worldField, environment);
        desired.forEach(({ chunk, band }) => {
            const presence = band === "preload" ? 0 : 1;
            this._forEachCellSample(worldField, chunk, environment, (sample) => {
                visit(
                    sample.fieldX,
                    sample.fieldY,
                    sample.fieldZ,
                    sample.kind,
                    band,
                    presence,
                );
                return true;
            });
        });
    }

    private _isProductionEnabled() {
        const environment = this._worldLayerEnvironment;
        return this._worldLayerMorphEnabled
            && environment?.enabled === true
            && environment.scatter.enabled === true;
    }

    private _getProductionDisabledReason() {
        const environment = this._worldLayerEnvironment;
        if (!this._worldLayerWorldField || !environment) return "Morph scatter runtime has not updated yet";
        if (!this._worldLayerMorphEnabled) return "MorphMesh surface is disabled";
        if (!environment.enabled) return "MorphMesh environment is disabled";
        if (!environment.scatter.enabled) return "Surface Objects are disabled";
        return "";
    }

    /**
     * Реальный XYZ apply-path Surface Objects: вертикальная высота над
     * фактической Morph-поверхностью меняет draw visibility и используемую
     * geometry tier, но не пересеивает XZ identities и retained records.
     */
    private _syncVerticalLod(
        worldField: WorldField,
        environment: MorphMeshEnvironmentConfig,
        delta: number,
    ) {
        const config = environment.scatter.vertical_lod;
        const previousTier = this._verticalLodTier;
        // Амендмент §3.1: метрика вертикали — canonical ГЕРОЙ, не камера.
        if (!config.enabled || !this._traceHeroWorldValid) {
            this._verticalLodTier = "near";
            this._verticalDetail = 1;
            this.runtime.vertical_lod = config.enabled ? "No hero" : "Off";
            this.runtime.altitude_cells = 0;
            this.runtime.vertical_detail = 1;
            return previousTier !== this._verticalLodTier;
        }

        const surfaceY = worldField.sampleHeightWorld(this._traceHeroWorld);
        // B.4: метрика — |дистанция по Y| (общий helper), не «высота над
        // поверхностью»: из-под мира тот же tier, что сверху.
        const chunkSize = Math.max(0.0001, Number(worldField.chunkDebug.chunkSize) || 1);
        const altitudeCells = surfaceVerticalDistanceCells(
            this._traceHeroWorld.y,
            surfaceY,
            chunkSize,
        );
        this._verticalLodTier = resolveSurfaceVerticalLod(
            altitudeCells,
            this._verticalLodTier,
            config,
        );
        const targetDetail = computeSurfaceRepresentationWeight(altitudeCells, config);
        const smoothing = Math.max(0, config.smoothing_s);
        const response = smoothing <= 0.0001
            ? 1
            : 1 - Math.exp(-Math.max(0, delta) / smoothing);
        this._verticalDetail += (targetDetail - this._verticalDetail) * response;
        if (Math.abs(targetDetail - this._verticalDetail) < 0.001) {
            this._verticalDetail = targetDetail;
        }
        this.runtime.vertical_lod = this._verticalLodTier;
        this.runtime.altitude_cells = altitudeCells;
        this.runtime.vertical_detail = this._verticalDetail;
        return previousTier !== this._verticalLodTier;
    }

    private _isWorldDataAvailable() {
        return this._worldLayerWorldField?.chunkConfig.enabled === true;
    }

    private _getWorldDataUnavailableReason() {
        if (!this._worldLayerWorldField || !this._worldLayerEnvironment) {
            return "Morph scatter runtime has not updated yet";
        }
        return this._worldLayerWorldField.chunkConfig.enabled
            ? ""
            : "WorldField data is disabled";
    }

    private _hasEnabledPopulation() {
        const environment = this._worldLayerEnvironment;
        return environment
            ? hasMorphMeshEnvironmentScatterPopulation(environment)
            : false;
    }

    /** Обновляет revision схемы без строк, обхода чанков и создания объектов. */
    private _syncRepresentationWorldTopology(worldField: WorldField) {
        const source = worldField.chunkDebug;
        const target = this._representationWorldTopology;
        const enabled = worldField.chunkConfig.enabled === true;
        if (target.enabled === enabled
            && target.activeChunkCount === worldField.activeChunks.size
            && Object.is(target.centerChunkX, source.centerChunkX)
            && Object.is(target.centerChunkZ, source.centerChunkZ)
            && Object.is(target.chunkSize, source.chunkSize)
            && Object.is(target.chunkResolution, source.chunkResolution)
            && target.samplePointCount === source.samplePointCount
            && Object.is(target.surfaceMin, source.surfaceMin)
            && Object.is(target.surfaceMax, source.surfaceMax)) return;

        target.enabled = enabled;
        target.activeChunkCount = worldField.activeChunks.size;
        target.centerChunkX = source.centerChunkX;
        target.centerChunkZ = source.centerChunkZ;
        target.chunkSize = source.chunkSize;
        target.chunkResolution = source.chunkResolution;
        target.samplePointCount = source.samplePointCount;
        target.surfaceMin = source.surfaceMin;
        target.surfaceMax = source.surfaceMax;
        this._representationTopologyRevision++;
    }

    dispose() {
        this._clearRecords("dispose");
        this._disposeAssets();
        this._worldLayerWorldField = null;
        this._worldLayerEnvironment = null;
        this._worldLayerMorphEnabled = false;
        this.chunkRepresentationProvider.refresh();
        this._chunkTrace.dispose();
        this._debugPoints.geometry.dispose();
        (this._debugPoints.material as THREE.Material).dispose();
    }

    /**
     * Placement may cross several windows in one editor sample. Retained
     * overlap is preserved, but the next residency sync releases every
     * non-overlapping generation immediately instead of accumulating fades.
     */
    markHeroPlacementDiscontinuity() {
        this._placementDiscontinuityPending = true;
    }

    private _getDistributionKey(environment: MorphMeshEnvironmentConfig) {
        return getMorphMeshEnvironmentScatterCellSamplerKey(environment);
    }

    private _collectDesiredChunks(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        const desired = new Map<string, { chunk: WorldFieldChunk; band: MorphScatterBand }>();
        const config = environment.scatter;
        const maxRadius = config.mid_chunks + config.preload_chunks;
        const cx = worldField.chunkDebug.centerChunkX;
        const cz = worldField.chunkDebug.centerChunkZ;
        worldField.activeChunks.forEach(chunk => {
            const distance = Math.max(Math.abs(chunk.chunkX - cx), Math.abs(chunk.chunkZ - cz));
            if (distance > maxRadius) return;
            const band: MorphScatterBand = distance <= config.near_chunks ? "near" : distance <= config.mid_chunks ? "mid" : "preload";
            // LOD-zone is mutable render state, not object identity. Keeping one
            // id preserves transforms while Purple/Mid/Near swap only geometry.
            const id = chunk.key;
            desired.set(id, { chunk, band });
        });
        return desired;
    }

    private _syncTraceChunks(desired: Map<string, { chunk: WorldFieldChunk; band: MorphScatterBand }>) {
        this._traceChunks = Array.from(desired.entries()).map(([key, { chunk, band }]) => ({
            key,
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            band,
            fade: band === "preload" ? 0 : 1,
            instances: 0,
        }));
    }

    private _syncChunkRecords(
        desired: Map<string, { chunk: WorldFieldChunk; band: MorphScatterBand }>,
        worldField: WorldField,
        environment: MorphMeshEnvironmentConfig,
    ) {
        this._records.forEach(record => {
            record.retained = false;
            record.targetFade = 0;
        });
        desired.forEach(({ chunk, band }, id) => {
            let record = this._records.get(id);
            if (record && record.revision !== chunk.revision) {
                this._removeRecord(id);
                record = undefined;
            }
            if (!record) {
                record = this._createChunkRecord(id, chunk, band, worldField, environment);
                this._records.set(id, record);
            } else if (record.band !== band) {
                this._setRecordBand(record, band);
            }
            record.retained = true;
        });
        if (this._placementDiscontinuityPending) {
            const outgoing: string[] = [];
            this._records.forEach((record, id) => {
                if (!record.retained) outgoing.push(id);
            });
            outgoing.forEach((id) => this._removeRecord(id));
            this._placementDiscontinuityPending = false;
        }
    }

    private _createChunkRecord(
        id: string,
        chunk: WorldFieldChunk,
        band: MorphScatterBand,
        worldField: WorldField,
        environment: MorphMeshEnvironmentConfig,
    ): ChunkRecord {
        const group = new THREE.Group();
        group.name = `MorphScatterChunk:${chunk.key}:${band}`;
        const meshes: THREE.InstancedMesh[] = [];
        const rocks: MatrixEntry[] = [];
        const scrub: MatrixEntry[][] = [[], [], []];
        const cover: MatrixEntry[] = [];
        const c = environment.scatter;
        const geometryBand = this._getGeometryBand(band);

        this._forEachCellSample(worldField, chunk, environment, (sample) => {
            this._position.set(sample.fieldX, sample.fieldY, sample.fieldZ);
            this._yaw.setFromAxisAngle(UP, sample.yaw);
            this._normal.set(sample.normalX, sample.normalY, sample.normalZ);
            if (sample.kind === "rock") {
                this._tilt.setFromUnitVectors(UP, this._normal);
                this._rotation.copy(this._tilt).multiply(this._yaw);
            } else {
                this._rotation.copy(this._yaw);
            }
            this._scale.set(sample.scaleX, sample.scaleY, sample.scaleZ);
            this._matrix.compose(this._position, this._rotation, this._scale);
            const entry: MatrixEntry = {
                matrix: this._matrix.clone(),
                variant: sample.variant,
            };
            if (sample.kind === "rock") rocks.push(entry);
            else if (sample.kind === "scrub") scrub[sample.variant % 3].push(entry);
            else cover.push(entry);
            return true;
        });

        if (rocks.length) meshes.push(this._makeMesh(rocks, "rock", geometryBand, this._material(`rock:${environment.material.theme}`, environment), c.cast_shadows, group));
        if (c.scrub) {
            ["sagebrush", "blackbrush", "creosote"].forEach((species, index) => {
                if (scrub[index].length) meshes.push(this._makeMesh(scrub[index], "card", geometryBand, this._material(`card:${species}`, environment), c.cast_shadows, group));
            });
        }
        if (cover.length) meshes.push(this._makeMesh(cover, "card", geometryBand, this._material("card:grass_tuft", environment), c.cast_shadows, group));
        const debugPoints = [...rocks, ...scrub.flat(), ...cover].flatMap(entry => {
            const elements = entry.matrix.elements;
            return [elements[12], elements[13], elements[14]];
        });
        this.add(group);
        return {
            id, sourceKey: chunk.key, chunkX: chunk.chunkX, chunkZ: chunk.chunkZ,
            centerX: chunk.centerX, centerZ: chunk.centerZ, size: chunk.size, revision: chunk.revision,
            band, group, meshes, fade: 0, targetFade: 0, retained: true,
            instances: meshes.reduce((sum, mesh) => sum + mesh.count, 0),
            debugPoints,
        };
    }

    private _setRecordBand(record: ChunkRecord, band: MorphScatterBand) {
        record.band = band;
        record.group.name = `MorphScatterChunk:${record.sourceKey}:${band}`;
        this._applyRecordGeometryBand(record);
    }

    private _getGeometryBand(band: MorphScatterBand): MorphScatterBand {
        if (this._verticalLodTier === "near") return band;
        if (this._verticalLodTier === "fit") return band === "near" ? "mid" : band;
        return "preload";
    }

    private _applyRecordGeometryBand(record: ChunkRecord) {
        const geometryBand = this._getGeometryBand(record.band);
        record.meshes.forEach(mesh => {
            const kind = mesh.userData.scatterGeometryKind as "rock" | "card";
            mesh.geometry = this._geometry(`${kind}:${geometryBand}`);
            mesh.computeBoundingSphere();
        });
    }

    private _syncRecordGeometryForVerticalTier() {
        this._records.forEach(record => this._applyRecordGeometryBand(record));
    }

    private _forEachCellSample(
        worldField: WorldField,
        chunk: WorldFieldChunk,
        environment: MorphMeshEnvironmentConfig,
        visit: Parameters<typeof forEachMorphMeshEnvironmentScatterCellSample>[3],
    ) {
        const cell: MorphMeshEnvironmentScatterCell = {
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
        };
        // Scatter переведён на канал `ground_mask` чанка (этап 1 матрицы слоёв):
        // records строятся из опубликованного data snapshot, а не из height →
        // mask на лету. Grass остаётся на `sampleGroundHeightMaskAtField`.
        const surface: MorphMeshEnvironmentScatterSurfaceSampler = {
            sampleHeight: (fieldX, fieldZ) => worldField.sampleHeightField(fieldX, fieldZ),
            sampleGroundMask: (fieldX, fieldZ) => (
                worldField.sampleGroundMaskChannelAtField(fieldX, fieldZ)
            ),
        };
        return forEachMorphMeshEnvironmentScatterCellSample(
            cell,
            environment,
            surface,
            visit,
        );
    }

    private _makeMesh(entries: MatrixEntry[], geometryKind: "rock" | "card", band: MorphScatterBand, material: ScatterMaterial, castShadow: boolean, parent: THREE.Group) {
        const geometry = this._geometry(`${geometryKind}:${band}`);
        const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
        entries.forEach((entry, index) => mesh.setMatrixAt(index, entry.matrix));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.userData.scatterFade = 0;
        mesh.userData.scatterGeometryKind = geometryKind;
        mesh.onBeforeRender = () => {
            const uniforms = material.userData.scatterUniforms;
            if (uniforms) uniforms.fade.value = mesh.userData.scatterFade;
        };
        mesh.computeBoundingSphere();
        parent.add(mesh);
        return mesh;
    }

    private _ensureAssets(environment: MorphMeshEnvironmentConfig) {
        this._geometry("rock:near");
        this._geometry("rock:mid");
        this._geometry("rock:preload");
        this._geometry("card:near");
        this._geometry("card:mid");
        this._geometry("card:preload");
        if (environment.scatter.rocks) this._material(`rock:${environment.material.theme}`, environment);
    }

    private _geometry(key: string) {
        const cached = this._geometries.get(key);
        if (cached) return cached;
        const near = key.endsWith(":near");
        const geometry = key.startsWith("rock:")
            ? new THREE.IcosahedronGeometry(0.72, near ? 1 : 0)
            : createCardGeometry(near);
        geometry.name = `MorphScatterGeometry:${key}`;
        this._geometries.set(key, geometry);
        return geometry;
    }

    private _material(key: string, environment: MorphMeshEnvironmentConfig) {
        const cached = this._materials.get(key);
        if (cached) return cached;
        const card = key.startsWith("card:");
        const name = key.slice(key.indexOf(":") + 1);
        const base = card
            ? `${COVER_ASSET_ROOT}/${name}`
            : `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${MORPH_MESH_TERRAIN_THEMES[environment.material.theme].rock}`;
        const albedoUrl = card && name === "grass_tuft" ? `${base}.png` : `${base}_albedo.png`;
        const material = new THREE.MeshStandardMaterial({
            map: this._loadTexture(albedoUrl, true),
            normalMap: this._loadTexture(`${base}_normal.png`),
            roughnessMap: this._loadTexture(`${base}_roughness.png`),
            roughness: 1,
            metalness: 0,
            side: card ? THREE.DoubleSide : THREE.FrontSide,
            alphaTest: card ? 0.42 : 0,
        }) as ScatterMaterial;
        material.name = `MorphScatterMaterial:${key}`;
        this._patchMaterial(material, card);
        this._materials.set(key, material);
        return material;
    }

    private _patchMaterial(material: ScatterMaterial, windEnabled: boolean) {
        const uniforms: ScatterUniforms = {
            time: { value: 0 }, direction: { value: new THREE.Vector2(1, 0) }, strength: { value: 0 },
            speed: { value: 0 }, scale: { value: 1 }, fade: { value: 1 },
        };
        material.userData.scatterUniforms = uniforms;
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, {
                uScatterTime: uniforms.time, uScatterWindDirection: uniforms.direction,
                uScatterWindStrength: uniforms.strength, uScatterWindSpeed: uniforms.speed,
                uScatterWindScale: uniforms.scale, uScatterFade: uniforms.fade,
            });
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\nuniform float uScatterTime; uniform vec2 uScatterWindDirection; uniform float uScatterWindStrength; uniform float uScatterWindSpeed; uniform float uScatterWindScale; uniform float uScatterFade;`)
                .replace("#include <begin_vertex>", `#include <begin_vertex>\nfloat scatterStableRank = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);\nfloat scatterScaleFade = smoothstep(scatterStableRank - 0.08, scatterStableRank + 0.08, uScatterFade);\ntransformed *= scatterScaleFade;\n${windEnabled ? `float scatterPhase = uScatterTime + (instanceMatrix[3].x + instanceMatrix[3].z) * 0.13 * uScatterWindScale; transformed.xz += uScatterWindDirection * sin(scatterPhase) * uScatterWindStrength * position.y * 0.32;` : ""}`);
        };
        material.customProgramCacheKey = () => `morph-scatter-pool-v4:${windEnabled ? "wind" : "solid"}`;
    }

    private _loadTexture(url: string, srgb = false) {
        const texture = this._loader.load(url, loaded => {
            if (srgb) loaded.colorSpace = THREE.SRGBColorSpace;
            loaded.wrapS = loaded.wrapT = THREE.RepeatWrapping;
            loaded.anisotropy = 4;
            loaded.needsUpdate = true;
        });
        this._textures.push(texture);
        return texture;
    }

    private _updateTransitions(dt: number, worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        const speed = 1 / Math.max(0.05, environment.scatter.fade_seconds);
        const remove: string[] = [];
        this._records.forEach(record => {
            record.targetFade = record.retained
                ? this._getSpatialSpawnVisibility(record, worldField, environment)
                : 0;
            if (record.fade < record.targetFade) record.fade = Math.min(record.targetFade, record.fade + dt * speed);
            else if (record.fade > record.targetFade) record.fade = Math.max(record.targetFade, record.fade - dt * speed);
            const displayFade = record.fade * this._verticalDetail;
            record.group.visible = displayFade > 0.001;
            record.meshes.forEach(mesh => { mesh.userData.scatterFade = displayFade; });
            if (!record.retained && record.fade <= 0.001) remove.push(record.id);
        });
        remove.forEach(id => this._removeRecord(id));
    }

    private _getSpatialSpawnVisibility(record: ChunkRecord, worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        if (record.band !== "preload") return 1;
        const preloadChunks = Math.max(0, environment.scatter.preload_chunks);
        if (preloadChunks <= 0) return 1;
        const chunkSize = Math.max(0.001, record.size || worldField.chunkDebug.chunkSize);
        const innerRadius = (environment.scatter.mid_chunks + 0.5) * chunkSize;
        const outerRadius = (environment.scatter.mid_chunks + preloadChunks + 0.5) * chunkSize;
        const visibleX = record.centerX - this._dataWindowFocus.x;
        const visibleZ = record.centerZ - this._dataWindowFocus.y;
        const distance = Math.max(Math.abs(visibleX), Math.abs(visibleZ));
        return smoothstep01((outerRadius - distance) / Math.max(0.001, outerRadius - innerRadius));
    }

    private _updateWind(
        elapsed: number,
        delta: number,
        environment: MorphMeshEnvironmentConfig,
        worldWind: MorphScatterWindRuntime | null,
    ) {
        const local = environment.wind;
        const wind = worldWind ?? {
            enabled: local.enabled,
            directionToDeg: local.direction,
            speed: local.speed,
            strength: local.strength,
            waveScale: local.wave_scale,
        };
        const angle = THREE.MathUtils.degToRad(wind.directionToDeg);
        if (worldWind) {
            if (!this._windPhaseInitialized) {
                this._windPhase = elapsed * (0.7 + wind.speed * 1.8);
                this._windPhaseInitialized = true;
            } else {
                this._windPhase += delta * (0.7 + wind.speed * 1.8);
            }
        } else {
            this._windPhase = elapsed * (0.7 + wind.speed * 1.8);
            this._windPhaseInitialized = false;
        }
        this._materials.forEach(material => {
            const uniforms = material.userData.scatterUniforms;
            if (!uniforms) return;
            uniforms.time.value = this._windPhase;
            uniforms.direction.value.set(Math.cos(angle), Math.sin(angle));
            uniforms.strength.value = wind.enabled ? wind.strength : 0;
            uniforms.speed.value = wind.speed;
            uniforms.scale.value = wind.waveScale;
        });
    }

    private _syncRuntime() {
        let active = 0;
        let near = 0;
        let mid = 0;
        let preload = 0;
        let instances = 0;
        let visibleInstances = 0;
        let transitions = 0;
        let retainedInstances = 0;
        let retainedPoints = 0;
        this._records.forEach(record => {
            active++;
            if (record.retained) {
                if (record.band === "near") near++;
                else if (record.band === "mid") mid++;
                else if (record.band === "preload") preload++;
                retainedInstances += record.instances;
                retainedPoints += Math.floor(record.debugPoints.length / 3);
            }
            instances += record.instances;
            const displayFade = record.fade * this._verticalDetail;
            visibleInstances += record.instances * displayFade;
            if (displayFade > 0.001 && displayFade < 0.999) transitions++;
        });
        this.runtime.active_chunks = active;
        this.runtime.near_chunks = near;
        this.runtime.mid_chunks = mid;
        this.runtime.preload_chunks = preload;
        this.runtime.instances = instances;
        this.runtime.visible_instances = Math.round(visibleInstances);
        this.runtime.transitions = transitions;
        this._retainedInstances = retainedInstances;
        this._retainedPoints = retainedPoints;
    }

    private _syncDebugGeometry(environment: MorphMeshEnvironmentConfig) {
        if (!environment.scatter.debug_enabled) return;
        const points: number[] = [];
        const pointColors: number[] = [];
        const bandColor = (band: MorphScatterBand) => band === "near"
            ? new THREE.Color(CHUNK_TIER_COLORS.near)
            : band === "mid"
                ? new THREE.Color(CHUNK_TIER_COLORS.mid)
                : new THREE.Color(CHUNK_TIER_COLORS.preload);
        this._records.forEach(record => {
            if (!record.retained) return;
            const color = bandColor(record.band);
            const brightness = 0.2 + record.fade * 0.8;
            for (let index = 0; index < record.debugPoints.length; index += 3) {
                points.push(
                    record.debugPoints[index],
                    record.debugPoints[index + 1] + 0.018 / Math.max(0.001, environment.scale.meters_per_unit),
                    record.debugPoints[index + 2],
                );
                pointColors.push(color.r * brightness, color.g * brightness, color.b * brightness);
            }
        });
        this._replaceDebugPointGeometry(points, pointColors);
    }

    private _syncTraceDebugGeometry(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        this._syncPlannedChunkTrace(worldField, environment);
        const key = `trace:${environment.scatter.debug_height_offset}:${this._traceChunks
            .map((chunk) => `${chunk.key}:${chunk.band}`)
            .sort()
            .join("|")}`;
        if (key === this._debugGeometryKey) return;
        this._debugGeometryKey = key;
        const points: number[] = [];
        const pointColors: number[] = [];
        this._traceChunks.forEach((chunk) => {
            const y = worldField.sampleHeightField(chunk.centerX, chunk.centerZ)
                + 0.025 / Math.max(0.001, environment.scale.meters_per_unit)
                + environment.scatter.debug_height_offset;
            const color = chunk.band === "near" ? new THREE.Color(CHUNK_TIER_COLORS.near)
                : chunk.band === "mid" ? new THREE.Color(CHUNK_TIER_COLORS.mid)
                    : new THREE.Color(CHUNK_TIER_COLORS.preload);
            points.push(chunk.centerX, y + 0.02, chunk.centerZ);
            pointColors.push(color.r, color.g, color.b);
        });
        this._replaceDebugPointGeometry(points, pointColors);
    }

    private _syncPlannedChunkTrace(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        const scatter = environment.scatter;
        if (!scatter.debug_enabled) {
            this._chunkTrace.hide();
            return;
        }
        const cellSize = this._productionFocusValid
            ? this._productionFocusCellSize
            : Math.max(0.0001, Number(worldField.chunkDebug.chunkSize) || 1);
        // Near/Mid/Preload как полные нечётные окна (radius → окно). Far у scatter
        // нет — внешняя зона всегда Preload.
        const nearWindow = chunkRadiusToOuterWindow(scatter.near_chunks);
        const midWindow = chunkRadiusToOuterWindow(scatter.mid_chunks);
        const preloadWindow = chunkRadiusToOuterWindow(scatter.mid_chunks + scatter.preload_chunks);
        // Inert far: синтетическое окно = внешнее реальное окно + 2 клетки.
        const inertFarWindow = preloadWindow + 2;
        this._traceBands[0].outerWindow = nearWindow;
        this._traceBands[1].outerWindow = midWindow;
        this._traceBands[2].outerWindow = preloadWindow;
        this._traceBands[3].outerWindow = inertFarWindow;
        // Canonical focus cell → field-space центр (локальный кадр scatter Group,
        // где живут records; Group уже сдвинут getFieldShiftWorld). Геометрия trace
        // локальна к focus-cell, WORLD_SCROLL уходит только в transform.
        // Fallback без integration hook — field-domain центр, чтобы trace остался
        // у Hero (как раньше) до подключения setProductionFocus.
        let focusCellX: number;
        let focusCellZ: number;
        let centerX: number;
        let centerZ: number;
        let focusCellCenterX: number;
        let focusCellCenterZ: number;
        if (this._productionFocusValid) {
            focusCellX = this._productionFocusCell.x;
            focusCellZ = this._productionFocusCell.z;
            worldField.layoutFieldToWorldPosition(
                focusCellX * cellSize,
                focusCellZ * cellSize,
                worldField.origin.y,
                this._traceWorldCenter,
            );
            worldField.worldToFieldXZ(
                this._traceWorldCenter.x,
                this._traceWorldCenter.z,
                this._traceFieldCenter,
            );
            centerX = this._traceFieldCenter.x;
            centerZ = this._traceFieldCenter.y;
        } else {
            focusCellX = worldField.chunkDebug.centerChunkX;
            focusCellZ = worldField.chunkDebug.centerChunkZ;
            centerX = focusCellX * cellSize;
            centerZ = focusCellZ * cellSize;
        }
        // Основной trace остаётся на canonical world/content focus-cell.
        focusCellCenterX = centerX;
        focusCellCenterZ = centerZ;
        let heroProbeCenterX = 0;
        let heroProbeCenterZ = 0;
        if (scatter.debug_hero_probe === true && this._traceHeroWorldValid) {
            worldField.worldToFieldXZ(
                this._traceHeroWorld.x,
                this._traceHeroWorld.z,
                this._traceHeroFieldXZ,
            );
            heroProbeCenterX = this._traceHeroFieldXZ.x;
            heroProbeCenterZ = this._traceHeroFieldXZ.y;
        }
        const yOffset = 0.025 / Math.max(0.001, environment.scale.meters_per_unit)
            + scatter.debug_height_offset;
        const baseY = worldField.sampleHeightField(centerX, centerZ) + yOffset;
        const verticalLod = scatter.vertical_lod;
        this._traceVerticalLevels[0].height = verticalLod.near_end_cells * cellSize;
        this._traceVerticalLevels[0].outerWindow = nearWindow;
        this._traceVerticalLevels[1].height = verticalLod.fit_end_cells * cellSize;
        this._traceVerticalLevels[1].outerWindow = midWindow;
        this._traceVerticalLevels[2].height = verticalLod.far_end_cells * cellSize;
        this._traceVerticalLevels[2].outerWindow = preloadWindow;
        this._chunkTrace.updateSurface({
            enabled: true,
            cellSize,
            bands: this._traceBands,
            focusCellX,
            focusCellZ,
            // Непрерывное движение в revision не входит → нет geometry upload
            // внутри одной focus-cell (WORLD_SCROLL остаётся transform-only).
            configRevision: [
                cellSize,
                nearWindow,
                midWindow,
                preloadWindow,
                inertFarWindow,
                verticalLod.near_end_cells,
                verticalLod.fit_end_cells,
                verticalLod.far_end_cells,
                scatter.debug_height_offset,
            ].join("|"),
            centerX,
            centerZ,
            baseY,
            // Planned vertical bounds доступны независимо от runtime enable; показ
            // гейтит дочерний Vertical D.
            verticalDebugEnabled: scatter.debug_vertical_lod_enabled,
            verticalLevels: this._traceVerticalLevels,
            // Фактическое production-состояние вертикали (не пересчёт в debug).
            activeVerticalLevelId: surfaceVerticalLodTraceLevelId(this._verticalLodTier),
            focusCell: {
                enabled: scatter.debug_show_focus_cell === true,
                centerX: focusCellCenterX,
                centerZ: focusCellCenterZ,
                heroOffsetY: this._traceHeroWorldValid
                    ? (this._traceHeroWorld.y - this.position.y) - baseY
                    : 0,
            },
            effective: {
                enabled: scatter.debug_effective_zones === true,
                verticalZone: this._resolveEffectiveVerticalZone(worldField, scatter, cellSize),
            },
            heroProbe: {
                enabled: scatter.debug_hero_probe === true,
                valid: this._traceHeroWorldValid,
                centerX: heroProbeCenterX,
                centerY: this._traceHeroWorld.y - this.position.y,
                centerZ: heroProbeCenterZ,
            },
        });
    }

    /**
     * Вертикальная стадия «Зонирования от героя»: canonical Hero против
     * порогов vertical-LOD scatter-а. Один семпл поверхности под героем,
     * только при включённом Effective; камера не участвует (§3.1).
     */
    private _resolveEffectiveVerticalZone(
        worldField: WorldField,
        scatter: MorphMeshEnvironmentConfig["scatter"],
        cellSize: number,
    ) {
        if (scatter.debug_effective_zones !== true || !this._traceHeroWorldValid) return "near";
        worldField.worldToFieldXZ(
            this._traceHeroWorld.x,
            this._traceHeroWorld.z,
            this._traceHeroFieldXZ,
        );
        return resolveEffectiveVerticalZoneFromWorld(
            this._traceHeroWorld.y - worldField.origin.y,
            worldField.sampleHeightField(this._traceHeroFieldXZ.x, this._traceHeroFieldXZ.y),
            0,
            cellSize,
            scatter.vertical_lod,
            this._effectiveVerticalLatch,
        );
    }

    private _replaceDebugPointGeometry(points: number[], pointColors: number[]) {
        this._debugPoints.geometry.dispose();
        this._debugPoints.geometry = new THREE.BufferGeometry();
        this._debugPoints.geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
        this._debugPoints.geometry.setAttribute("color", new THREE.Float32BufferAttribute(pointColors, 3));
    }

    private _resetDebugGeometry() {
        this._chunkTrace.hide();
        if (this._debugGeometryKey === "off") return;
        this._replaceDebugPointGeometry([], []);
        this._debugGeometryKey = "off";
    }

    private _removeRecord(id: string) {
        const record = this._records.get(id);
        if (!record) return;
        record.meshes.forEach(mesh => (mesh as any).dispose?.());
        this.remove(record.group);
        this._records.delete(id);
    }

    private _clearRecords(reason: "owner_disabled" | "topology_reset" | "dispose" | null = null) {
        if (reason && this._records.size > 0) this._forcedReleaseRecords += this._records.size;
        for (const id of this._records.keys()) this._removeRecord(id);
        this._records.clear();
        this._placementDiscontinuityPending = false;
        this._syncRuntime();
    }

    private _writeWorldLayerAggregate(target: MorphWorldLayerAggregateState) {
        const worldField = this._worldLayerWorldField;
        const environment = this._worldLayerEnvironment;
        if (!worldField || !environment) {
            target.enabled = false;
            target.available = false;
            target.unavailableReason = "Morph scatter runtime has not updated yet";
            return;
        }

        const config = environment.scatter;
        const enabled = this._worldLayerMorphEnabled
            && environment.enabled === true
            && config.enabled === true;
        const chunkSize = Math.max(0.001, Number(worldField.chunkDebug.chunkSize) || 1);
        const availableWindow = Math.max(1, Math.floor(Number(worldField.chunkDebug.windowSize) || 1));
        const availableRadius = Math.floor(availableWindow * 0.5);
        const nearRadius = Math.min(availableRadius, Math.max(0, Math.floor(config.near_chunks)));
        const midRadius = Math.min(availableRadius, Math.max(nearRadius, Math.floor(config.mid_chunks)));
        const preloadRadius = Math.min(
            availableRadius,
            Math.max(midRadius, Math.floor(config.mid_chunks + config.preload_chunks)),
        );
        const nearWindow = nearRadius * 2 + 1;
        const midWindow = midRadius * 2 + 1;
        const preloadWindow = preloadRadius * 2 + 1;
        const plannedRecords = preloadWindow * preloadWindow;
        const perChunkRequest = (config.rocks ? config.rock_per_chunk : 0)
            + (config.scrub ? config.scrub_per_chunk : 0)
            + (config.ground_cover ? config.cover_per_chunk : 0);

        let retainedRecords = 0;
        let preparedRecords = 0;
        let frustumVisibleRecords = 0;
        let submittedRecords = 0;
        let enteringRecords = 0;
        let retiringRecords = 0;
        let acceptedInstances = 0;
        let residentInstances = 0;
        let submittedInstances = 0;
        this._records.forEach(record => {
            retainedRecords++;
            preparedRecords++;
            const submitted = record.group.visible && record.instances > 0;
            if (submitted) {
                frustumVisibleRecords++;
                submittedRecords++;
                submittedInstances += record.instances;
            }
            const phase = resolveMorphScatterPresencePhase(
                record.fade,
                record.targetFade,
                record.retained,
            );
            if (phase === "entering") enteringRecords++;
            else if (phase === "retiring") retiringRecords++;
            else if (phase === "resident") residentInstances += record.instances;
            acceptedInstances += record.instances;
        });

        target.enabled = enabled;
        target.available = worldField.chunkConfig.enabled === true;
        target.unavailableReason = target.available ? "" : "WorldField data is disabled";
        target.topologyRevision = this._distributionKey || 0;
        target.originX = worldField.origin.x;
        target.originY = worldField.origin.y;
        target.originZ = worldField.origin.z;
        this.updateWorldMatrix(true, false);
        this._worldLayerOriginWorld.setFromMatrixPosition(this.matrixWorld);
        // Canonical focus (Hero-адрес): HERO_MOVE и WORLD_SCROLL публикуют один
        // focusCell. Field-space центр canonical cell кладём в тот же matrixWorld
        // кадр, что и records. Fallback без integration hook — WorldField-центр.
        const hasFocus = this._productionFocusValid;
        const focusCellSize = hasFocus ? this._productionFocusCellSize : chunkSize;
        let focusCellX: number;
        let focusCellZ: number;
        let focusFieldX: number;
        let focusFieldZ: number;
        if (hasFocus) {
            focusCellX = this._productionFocusCell.x;
            focusCellZ = this._productionFocusCell.z;
            worldField.layoutFieldToWorldPosition(
                focusCellX * focusCellSize,
                focusCellZ * focusCellSize,
                worldField.origin.y,
                this._traceWorldCenter,
            );
            worldField.worldToFieldXZ(
                this._traceWorldCenter.x,
                this._traceWorldCenter.z,
                this._traceFieldCenter,
            );
            focusFieldX = this._traceFieldCenter.x;
            focusFieldZ = this._traceFieldCenter.y;
        } else {
            focusCellX = worldField.chunkDebug.centerChunkX;
            focusCellZ = worldField.chunkDebug.centerChunkZ;
            focusFieldX = focusCellX * chunkSize;
            focusFieldZ = focusCellZ * chunkSize;
        }
        this._worldLayerFocusWorld
            .set(focusFieldX, worldField.origin.y, focusFieldZ)
            .applyMatrix4(this.matrixWorld);
        target.layoutToWorldOffsetX = this._worldLayerOriginWorld.x - worldField.origin.x;
        target.layoutToWorldOffsetY = this._worldLayerOriginWorld.y - worldField.origin.y;
        target.layoutToWorldOffsetZ = this._worldLayerOriginWorld.z - worldField.origin.z;
        target.presenceAuthorityOwnerId = null;
        target.metersPerWorldUnit = Math.max(0.001, environment.scale.meters_per_unit);
        target.cellSizeX = chunkSize;
        target.cellSizeY = chunkSize;
        target.cellSizeZ = chunkSize;
        target.focusSource = hasFocus ? "hero" : "custom";
        target.focusWorldX = this._worldLayerFocusWorld.x;
        target.focusWorldY = this._worldLayerFocusWorld.y;
        target.focusWorldZ = this._worldLayerFocusWorld.z;
        target.focusCellX = focusCellX;
        target.focusCellY = 0;
        target.focusCellZ = focusCellZ;
        target.nearWindowXZ = nearWindow;
        target.midWindowXZ = midWindow;
        target.farWindowXZ = null;
        target.preloadWindowXZ = preloadWindow;
        target.plannedRecords = plannedRecords;
        target.retainedRecords = retainedRecords;
        target.preparedRecords = preparedRecords;
        target.submittedRecords = submittedRecords;
        target.frustumVisibleRecords = frustumVisibleRecords;
        target.enteringRecords = enteringRecords;
        target.retiringRecords = retiringRecords;
        target.transitionRecords = enteringRecords + retiringRecords;
        target.requestedInstances = enabled ? plannedRecords * perChunkRequest : 0;
        // Scatter не хранит отклонённые density candidates: после production
        // population pass доступно только точное принятое количество.
        target.candidateInstances = acceptedInstances;
        target.acceptedInstances = acceptedInstances;
        target.residentInstances = residentInstances;
        target.submittedInstances = submittedInstances;
        target.forcedReleaseRecords = this._forcedReleaseRecords;
        target.budget = null;
    }

    private _forEachWorldLayerRecord(
        visit: (record: Readonly<MorphWorldLayerRecordState>) => void,
    ) {
        const worldField = this._worldLayerWorldField;
        if (!worldField) return;
        const state = this._worldLayerRecordState;
        const verticalHalf = Math.max(0.001, Math.abs(worldField.amplitude) + 0.5);
        this.updateWorldMatrix(true, false);
        this._records.forEach(record => {
            const submitted = record.group.visible && record.instances > 0;
            state.key = record.id;
            state.topologyRevision = record.revision;
            state.cellX = record.chunkX;
            state.cellY = 0;
            state.cellZ = record.chunkZ;
            this._worldLayerRecordCenter
                .set(record.centerX, worldField.origin.y, record.centerZ)
                .applyMatrix4(this.matrixWorld);
            state.centerX = this._worldLayerRecordCenter.x;
            state.centerY = this._worldLayerRecordCenter.y;
            state.centerZ = this._worldLayerRecordCenter.z;
            state.halfX = record.size * 0.5;
            state.halfY = verticalHalf;
            state.halfZ = record.size * 0.5;
            state.tier = record.band;
            state.phase = record.retained
                ? "resident"
                : record.fade > 0.001
                    ? "retiring"
                    : "hidden";
            state.presenceLinear = record.fade;
            // Карта показывает retained record логически, не повторяя production fade.
            state.presenceRender = record.retained ? 1 : record.fade;
            state.lodProgress = 1;
            state.prepared = true;
            state.frustumVisible = submitted;
            state.submitted = submitted;
            state.population = record.instances;
            state.releaseReason = record.retained ? null : "outside_window";
            visit(state);
        });
    }

    private _disposeAssets() {
        this._materials.forEach(material => material.dispose());
        this._geometries.forEach(geometry => geometry.dispose());
        this._textures.forEach(texture => texture.dispose());
        this._materials.clear();
        this._geometries.clear();
        this._textures.length = 0;
        this._assetKey = "";
        this._distributionKey = "";
    }
}
