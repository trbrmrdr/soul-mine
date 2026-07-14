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
    Vector3,
} from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";
import type { WorldField } from "../WorldField/WorldField";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import { keepSpawnByDensity } from "../WorldGeneration/SeamlessSpawnContract";
import { evalCurve, type Curve4 } from "../../../../base/tweakpane/MotionCurve";
import { GrassDensityField } from "./GrassDensityField";
import type { GrassDensityMapLike } from "./GrassDensityMap";
import type { GrassStreamFadeMode } from "./GrassConfig";
import { GRASS_CAMERA_TILES_DEBUG_COLORS } from "./GrassGuiMeta";

type GrassTileBand = "near" | "mid" | "far";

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
    fieldPeriod: number;
    gridOriginLocalX: number;
    gridOriginLocalZ: number;
    windowTiles: number;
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
    instances: number;
    fade: number;
    streamAge: number;
    streamStartRadius: number;
    streamTimeK: number;
    streamDepthK: number;
    targetFade: number;
    retained: boolean;
};

type GrassOrganicRootBucket = {
    count: number;
    cursor: number;
    offsets: Float32Array;
    seeds: Uint32Array;
    ranks: Float32Array;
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
    centerTiles: number;
    midTiles: number;
    experimentalEnabled: boolean;
    organicRootsEnabled: boolean;
    densityMap: GrassDensityMapLike;
    groundMaskMode: "off" | "replace" | "multiply";
    worldField: WorldField;
    densityPeriod: number;
    fieldCenterX: number;
    fieldCenterZ: number;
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
        center_tiles: 0,
        outer_tiles: 0,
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
    private _debugTileSize = 1;
    private _debugWindowTiles = 1;
    private _debugCenterTiles = 1;
    private _debugMidTiles = 1;
    private _debugTransitionBlendWorld = 0;

    private readonly _lodPerChunk = new Vector3();

    constructor(params: GrassCameraTileRendererParams) {
        super();
        this.name = "GrassCameraTileRenderer";
        this._uniforms = params.uniforms;
        this._uniforms.uGrassTileSize = this._uniforms.uGrassTileSize ?? { value: 1 };
        this._uniforms.uLodPerChunk = this._uniforms.uLodPerChunk ?? { value: this._lodPerChunk };
        this._uniforms.uOrganicRootsEnabled = this._uniforms.uOrganicRootsEnabled ?? { value: 0 };
        this._uniforms.uGrassChunkFade = this._uniforms.uGrassChunkFade ?? { value: 1 };
        this._uniforms.uGrassSourcePerChunk = this._uniforms.uGrassSourcePerChunk ?? { value: 1 };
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

    update(input: GrassCameraTileUpdateInput) {
        const tileSize = Math.max(0.25, Number(input.tileSize) || 0.25);
        const windowTiles = Math.max(1, Math.floor(input.windowTiles));
        const centerTiles = Math.max(1, Math.min(windowTiles, Math.floor(input.centerTiles)));
        const experimentalEnabled = input.experimentalEnabled === true;
        const midTiles = experimentalEnabled
            ? Math.max(centerTiles, Math.min(windowTiles, Math.floor(input.midTiles)))
            : windowTiles;
        const totalTileCount = windowTiles * windowTiles;
        const nearTileCount = centerTiles * centerTiles;
        const midTileCount = experimentalEnabled
            ? Math.max(0, midTiles * midTiles - nearTileCount)
            : Math.max(0, totalTileCount - nearTileCount);
        const farTileCount = experimentalEnabled
            ? Math.max(0, totalTileCount - midTiles * midTiles)
            : 0;
        this._uniforms.uOrganicRootsEnabled.value = input.organicRootsEnabled === true ? 1 : 0;
        const layoutKey = [
            tileSize.toFixed(5),
            windowTiles,
            centerTiles,
            experimentalEnabled ? 1 : 0,
            experimentalEnabled ? midTiles : "fallback",
            input.organicRootsEnabled === true ? "organic" : "r2",
            input.organicRootsEnabled === true && input.densityMap.enabled ? "density" : "full",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Number(input.densityMap.scale_ch).toFixed(4) : "-",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Number(input.densityMap.coverage).toFixed(4) : "-",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Number(input.densityMap.softness).toFixed(4) : "-",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Math.round(input.densityMap.seed) : "-",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Math.round(Number(input.densityMap.samples_per_chunk) || 4) : "-",
            input.organicRootsEnabled === true && input.densityMap.enabled ? Number(input.densityPeriod).toFixed(3) : "-",
            input.groundMaskMode,
            input.groundMaskMode === "off" ? "-" : input.worldField.getGroundHeightMaskKey(),
            Math.max(0, Math.floor(input.nearInstances)),
            Math.max(0, Math.floor(input.midInstances)),
            Math.max(0, Math.floor(input.farInstances)),
            Number(input.bladeW).toFixed(5),
            Number(input.bladeH).toFixed(5),
        ].join("|");

        this._uniforms.uGrassTileSize.value = tileSize;
        const fieldCenter = this._getUnwrappedFieldCenter(input);
        const normalizedInput = {
            ...input,
            tileSize,
            windowTiles,
            centerTiles,
            midTiles,
            experimentalEnabled,
            fieldCenterX: fieldCenter.x,
            fieldCenterZ: fieldCenter.z,
        };
        if (normalizedInput.organicRootsEnabled && normalizedInput.densityMap.enabled) {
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

        const fieldLayoutKey = input.organicRootsEnabled
            ? `${Math.round(normalizedInput.fieldCenterX / tileSize)}|${Math.round(normalizedInput.fieldCenterZ / tileSize)}`
            : "r2-fallback";
        if (fieldLayoutKey !== this._fieldLayoutKey) {
            this._syncEntries(normalizedInput, false);
            this._fieldLayoutKey = fieldLayoutKey;
            this.monitors.stream_updates++;
        }
        this._syncEntryPositions(normalizedInput);
        this._updateEntryTransitions(normalizedInput, Math.max(0, Math.min(0.1, Number(input.delta) || 0)));
        this._syncMonitors();

        // LOD thresholds follow candidate prefixes, not accepted density totals.
        // Тогда Far ⊂ Mid ⊂ Near: карта может вырезать roots, но не меняет
        // момент рождения общего canonical prefix.
        this._lodPerChunk.set(
            getStablePerTileCount(input.nearInstances, nearTileCount),
            getStablePerTileCount(input.midInstances, midTileCount),
            getStablePerTileCount(input.farInstances, farTileCount),
        );
        this._uniforms.uLodPerChunk.value.copy(this._lodPerChunk);
        this._debugTileSize = tileSize;
        this._debugWindowTiles = windowTiles;
        this._debugCenterTiles = centerTiles;
        this._debugMidTiles = midTiles;
        this._debugTransitionBlendWorld = Math.max(0, input.lodTransitionBlendWorld);

        this._syncBounds(tileSize, input.amplitude, input.bladeH);
        this._updateCameraVisibility(input.frustumCullingEnabled ? input.camera : null);
        this._updateDebugVisibility(input.debugEnabled === true, tileSize, input.amplitude, input.bladeH);
    }

    getLodDebugSnapshot(): GrassLodDebugSnapshot {
        const centerChunkX = Math.round(this._unwrappedFieldCenterX / this._debugTileSize);
        const centerChunkZ = Math.round(this._unwrappedFieldCenterZ / this._debugTileSize);
        return {
            tileSize: this._debugTileSize,
            fieldCenterX: this._unwrappedFieldCenterX,
            fieldCenterZ: this._unwrappedFieldCenterZ,
            fieldPeriod: this._fieldPeriod,
            gridOriginLocalX: centerChunkX * this._debugTileSize - this._unwrappedFieldCenterX,
            gridOriginLocalZ: centerChunkZ * this._debugTileSize - this._unwrappedFieldCenterZ,
            windowTiles: this._debugWindowTiles,
            centerTiles: this._debugCenterTiles,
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

    private _rebuild(input: GrassCameraTileUpdateInput) {
        this.monitors.rebuilds++;
        this._disposeEntries();

        this._bladeGeometries.near = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.near);
        this._bladeGeometries.mid = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.mid);
        if (input.experimentalEnabled) {
            this._bladeGeometries.far = new EditsPlaneGeometry(input.bladeW, input.bladeH, 1, TILE_JOINTS.far);
        }
        this._syncEntries(input, true);
        this._fieldLayoutKey = input.organicRootsEnabled
            ? `${Math.round(input.fieldCenterX / input.tileSize)}|${Math.round(input.fieldCenterZ / input.tileSize)}`
            : "r2-fallback";
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _syncEntries(input: GrassCameraTileUpdateInput, immediateNew: boolean) {
        const windowRadius = Math.floor(input.windowTiles * 0.5);
        const centerRadius = Math.floor(input.centerTiles * 0.5);
        const midRadius = Math.floor(input.midTiles * 0.5);
        const centerChunkX = input.organicRootsEnabled ? Math.round(input.fieldCenterX / input.tileSize) : 0;
        const centerChunkZ = input.organicRootsEnabled ? Math.round(input.fieldCenterZ / input.tileSize) : 0;
        const totalTileCount = input.windowTiles * input.windowTiles;
        const nearTileCount = input.centerTiles * input.centerTiles;
        const bandTileCounts: Record<GrassTileBand, number> = {
            near: nearTileCount,
            mid: input.experimentalEnabled
                ? Math.max(0, input.midTiles * input.midTiles - nearTileCount)
                : Math.max(0, totalTileCount - nearTileCount),
            far: input.experimentalEnabled
                ? Math.max(0, totalTileCount - input.midTiles * input.midTiles)
                : 0,
        };
        const bandInstances: Record<GrassTileBand, number> = {
            near: Math.max(0, Math.floor(input.nearInstances)),
            mid: Math.max(0, Math.floor(input.midInstances)),
            far: Math.max(0, Math.floor(input.farInstances)),
        };
        // The outgoing outer edge is already outside the configured render
        // window. Release it before allocating the incoming edge so repeated
        // fast crossings cannot stack fading rows above the 500k safety cap.
        // The visible transition is handled by growing the incoming edge.
        [...this._entries].forEach(entry => {
            if (Math.abs(entry.chunkX - centerChunkX) > windowRadius
                || Math.abs(entry.chunkZ - centerChunkZ) > windowRadius) {
                this._removeEntry(entry);
            }
        });
        this._entries.forEach(entry => {
            entry.retained = false;
            entry.targetFade = 0;
        });

        for (let z = -windowRadius; z <= windowRadius; z++) {
            for (let x = -windowRadius; x <= windowRadius; x++) {
                const isNear = Math.abs(x) <= centerRadius && Math.abs(z) <= centerRadius;
                const isFar = input.experimentalEnabled && (Math.abs(x) > midRadius || Math.abs(z) > midRadius);
                const band: GrassTileBand = isNear ? "near" : isFar ? "far" : "mid";
                const candidateInstances = getStablePerTileCount(
                    bandInstances[band],
                    bandTileCounts[band],
                );
                const chunkX = centerChunkX + x;
                const chunkZ = centerChunkZ + z;
                const key = `${chunkX}|${chunkZ}`;
                const existing = this._entryByKey.get(key);
                if (existing
                    && candidateInstances > 0
                    && existing.band === band
                    && existing.candidateInstances === candidateInstances) {
                    existing.retained = true;
                    existing.targetFade = 1;
                    continue;
                }
                const roots = input.organicRootsEnabled && candidateInstances > 0
                    ? this._createCanonicalRootBucket(input, chunkX, chunkZ, candidateInstances)
                    : null;
                const count = input.organicRootsEnabled ? roots?.count ?? 0 : candidateInstances;
                if (count <= 0) {
                    if (existing) {
                        existing.retained = false;
                        existing.targetFade = 0;
                    }
                    continue;
                }

                if (existing) {
                    existing.retained = true;
                    existing.targetFade = 1;
                    if (existing.band !== band || existing.candidateInstances !== candidateInstances) {
                        this._replaceEntryGeometry(existing, input, band, candidateInstances, roots);
                    }
                    continue;
                }

                const geometry = this._createGeometry(
                    band,
                    count,
                    input.tileSize * 0.5,
                    hashTileSeed(chunkX, chunkZ, 0x47),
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
                    instances: count,
                    fade: immediateNew ? 1 : 0,
                    streamAge: immediateNew ? Number.POSITIVE_INFINITY : 0,
                    streamStartRadius: Math.max(
                        Math.abs(chunkX - centerX),
                        Math.abs(chunkZ - centerZ),
                    ),
                    streamTimeK: immediateNew ? 1 : 0,
                    streamDepthK: immediateNew ? 1 : 0,
                    targetFade: 1,
                    retained: true,
                };
                mesh.name = `GrassFieldTile_${chunkX}_${chunkZ}`;
                mesh.frustumCulled = false;
                mesh.onBeforeRender = () => {
                    this._uniforms.uGrassChunkFade.value = entry.fade;
                    this._uniforms.uGrassSourcePerChunk.value = entry.candidateInstances;
                    // Meshes share one material, while these two uniforms are
                    // draw-local. Force Three.js to upload them for every tile;
                    // otherwise all following draws can reuse the first tile's
                    // fade/source threshold and blink as one large block.
                    this._material.uniformsNeedUpdate = true;
                };
                this.add(mesh);
                this._entries.push(entry);
                this._entryByKey.set(key, entry);
            }
        }
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _createCanonicalRootBucket(
        input: GrassCameraTileUpdateInput,
        chunkX: number,
        chunkZ: number,
        candidateInstances: number,
    ): GrassOrganicRootBucket {
        const tileSeed = hashTileSeed(chunkX, chunkZ, 0x47);
        const phaseX = ((tileSeed & 0xffff) + 0.5) / 65536;
        const phaseZ = (((tileSeed >>> 16) & 0xffff) + 0.5) / 65536;
        const accepted = new Uint8Array(candidateInstances);
        const half = input.tileSize * 0.5;
        const jitterWorld = input.tileSize * 0.008;
        let count = 0;

        const sampleRoot = (index: number) => {
            const seed = hashTileSeed(chunkX, chunkZ, index ^ 0x6D);
            const rnd = mulberry32(seed);
            const order = index + 0.5;
            const u = fract(phaseX + order * R2_X + (rnd() * 2 - 1) * jitterWorld / input.tileSize);
            const v = fract(phaseZ + order * R2_Z + (rnd() * 2 - 1) * jitterWorld / input.tileSize);
            return {
                x: (u * 2 - 1) * half,
                z: (v * 2 - 1) * half,
                seed,
            };
        };

        for (let index = 0; index < candidateInstances; index++) {
            const root = sampleRoot(index);
            const fieldX = chunkX * input.tileSize + root.x;
            const fieldZ = chunkZ * input.tileSize + root.z;
            const ownDensity = input.groundMaskMode === "replace" ? 1 : this._densityField.sample(
                fieldX,
                fieldZ,
                input.tileSize,
                input.densityMap,
                input.densityPeriod,
            );
            const groundDensity = input.groundMaskMode === "off"
                ? 1
                : input.worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
            const density = input.groundMaskMode === "replace"
                ? groundDensity
                : input.groundMaskMode === "multiply"
                    ? ownDensity * groundDensity
                    : ownDensity;
            if (!keepSpawnByDensity(index, density, tileSeed ^ input.densityMap.seed ^ 0xD3)) continue;
            accepted[index] = 1;
            count++;
        }

        const bucket: GrassOrganicRootBucket = {
            count,
            cursor: 0,
            offsets: new Float32Array(count * 2),
            seeds: new Uint32Array(count),
            ranks: new Float32Array(count),
        };
        for (let index = 0; index < candidateInstances; index++) {
            if (accepted[index] === 0) continue;
            const root = sampleRoot(index);
            const cursor = bucket.cursor++;
            bucket.offsets[cursor * 2] = root.x;
            bucket.offsets[cursor * 2 + 1] = root.z;
            bucket.seeds[cursor] = root.seed;
            bucket.ranks[cursor] = (index + 0.5) / Math.max(1, candidateInstances);
        }
        return bucket;
    }

    private _replaceEntryGeometry(
        entry: GrassTileEntry,
        input: GrassCameraTileUpdateInput,
        band: GrassTileBand,
        candidateInstances: number,
        roots: GrassOrganicRootBucket | null,
    ) {
        const count = input.organicRootsEnabled ? roots?.count ?? 0 : candidateInstances;
        const geometry = this._createGeometry(
            band,
            count,
            input.tileSize * 0.5,
            hashTileSeed(entry.chunkX, entry.chunkZ, 0x47),
            roots,
        );
        entry.geometry.dispose();
        entry.geometry = geometry;
        entry.mesh.geometry = geometry;
        entry.band = band;
        entry.candidateInstances = candidateInstances;
        entry.instances = count;
        entry.mesh.name = `GrassFieldTile_${entry.chunkX}_${entry.chunkZ}`;
        this._boundsKey = "";
        this._debugCapacityKey = "";
    }

    private _syncEntryPositions(input: GrassCameraTileUpdateInput) {
        this._entries.forEach(entry => {
            const shiftX = input.organicRootsEnabled ? -input.fieldCenterX : 0;
            const shiftZ = input.organicRootsEnabled ? -input.fieldCenterZ : 0;
            entry.mesh.position.set(
                entry.chunkX * input.tileSize + shiftX,
                0,
                entry.chunkZ * input.tileSize + shiftZ,
            );
        });
    }

    private _getUnwrappedFieldCenter(input: GrassCameraTileUpdateInput) {
        const rawX = Number(input.fieldCenterX) || 0;
        const rawZ = Number(input.fieldCenterZ) || 0;
        const period = Math.max(0, Number(input.densityPeriod) || 0);
        if (!input.organicRootsEnabled) return { x: 0, z: 0 };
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
        const remove: GrassTileEntry[] = [];
        let streamActive = 0;
        let streamMinK = 1;
        this._entries.forEach(entry => {
            if (entry.targetFade > 0.5 && entry.fade < 0.9999) {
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
                const nextDepthK = depthChunks <= 0 ? 1 : Math.min(1, travelledInward / depthChunks);
                entry.streamDepthK = Math.max(entry.streamDepthK, nextDepthK);
                const linearK = input.streamFade.mode === "time"
                    ? entry.streamTimeK
                    : input.streamFade.mode === "depth"
                        ? entry.streamDepthK
                        : Math.max(entry.streamTimeK, entry.streamDepthK);
                entry.fade = evalCurve(input.streamFade.curve, linearK);
                if (entry.fade < 0.9999) {
                    streamActive++;
                    streamMinK = Math.min(streamMinK, entry.fade);
                } else {
                    entry.fade = 1;
                }
            } else if (entry.targetFade <= 0.5 && entry.fade > 0) {
                const releaseStep = duration <= 0 ? 1 : delta / duration;
                entry.fade = Math.max(0, entry.fade - releaseStep);
            }
            if (!entry.retained && entry.fade <= 0.0001) remove.push(entry);
        });
        remove.forEach(entry => this._removeEntry(entry));
        this.monitors.stream_active = streamActive;
        this.monitors.stream_k = streamActive > 0 ? streamMinK : 1;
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
        this.monitors.center_tiles = this.monitors.near_tiles;
        this.monitors.outer_tiles = retained.length - this.monitors.center_tiles;
    }

    private _createGeometry(
        band: GrassTileBand,
        count: number,
        half: number,
        seed: number,
        organicRoots: GrassOrganicRootBucket | null,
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
        const rnd = mulberry32(seed);
        const phaseX = ((seed & 0xffff) + 0.5) / 65536;
        const phaseZ = (((seed >>> 16) & 0xffff) + 0.5) / 65536;
        const min = -0.35;
        const max = 0.35;

        for (let i = 0; i < count; i++) {
            // Low-discrepancy roots равномерно заполняют весь tile без
            // случайных пустых полос у его кромок. Порядок не зависит от
            // выбранного LOD count, поэтому плотность меняет только prefix.
            const rootOrder = i + 0.5;
            const organicSeed = organicRoots?.seeds[i];
            const rootX = fract(phaseX + rootOrder * R2_X);
            const rootZ = fract(phaseZ + rootOrder * R2_Z);
            offsets[i * 3] = organicRoots?.offsets[i * 2] ?? (rootX * 2 - 1) * half;
            offsets[i * 3 + 1] = 0;
            offsets[i * 3 + 2] = organicRoots?.offsets[i * 2 + 1] ?? (rootZ * 2 - 1) * half;
            rootRanks[i] = organicRoots?.ranks[i] ?? rootOrder / Math.max(1, count);

            const rootRnd = organicSeed != null ? mulberry32(organicSeed) : rnd;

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
        geometry.instanceCount = count;
        return geometry;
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
            let visible = entry.fade > 0.0001;
            if (visible && camera && entry.geometry.boundingSphere) {
                this._tmpSphere.copy(entry.geometry.boundingSphere).applyMatrix4(entry.mesh.matrixWorld);
                visible = this._frustum.intersectsSphere(this._tmpSphere);
            }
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
