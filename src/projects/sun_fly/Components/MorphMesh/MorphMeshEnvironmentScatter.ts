import * as THREE from "three";

import {
    ChunkLayerTraceView,
    type ChunkLayerTraceCell,
} from "../WorldField/ChunkLayerTraceView";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldFieldChunk } from "../WorldField/WorldFieldChunk";
import { keepSpawnByDensity, smoothstep01 } from "../WorldGeneration/SeamlessSpawnContract";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";
import { MORPH_MESH_TERRAIN_ASSET_ROOT, MORPH_MESH_TERRAIN_THEMES } from "./MorphMeshTerrainCatalog";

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

function hash01(x: number, z: number, seed: number, salt = 0) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ salt, 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 0xffffffff;
}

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
    };

    private readonly _loader = new THREE.TextureLoader();
    private readonly _records = new Map<string, ChunkRecord>();
    private _traceChunks: MorphScatterDebugChunk[] = [];
    private readonly _textures: THREE.Texture[] = [];
    private readonly _materials = new Map<string, ScatterMaterial>();
    private readonly _geometries = new Map<string, THREE.BufferGeometry>();
    private readonly _fieldShift = new THREE.Vector3();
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

    constructor() {
        super();
        this.name = "MorphMeshEnvironmentScatterPool";
        this._debugRoot.name = "MorphScatterChunkLodDebug";
        this._debugPoints.name = "MorphScatterChunkCenters";
        this._debugRoot.add(this._chunkTrace, this._debugPoints);
        this.add(this._debugRoot);
        this.visible = false;
    }

    update(
        elapsed: number,
        worldField: WorldField,
        environment: MorphMeshEnvironmentConfig,
        morphEnabled: boolean,
        worldWind: MorphScatterWindRuntime | null = null,
    ) {
        const config = environment.scatter;
        const enabled = morphEnabled && environment.enabled && config.enabled;
        const traceEnabled = config.debug_enabled === true;
        this.runtime.ground_mask_source = config.ground_mask_mode === "off"
            ? "Off"
            : worldField.isGroundHeightMaskEnabled() ? "Ready" : "Morph Height Alpha off";
        this.visible = enabled || traceEnabled;
        this._debugRoot.visible = traceEnabled;
        if (!traceEnabled) this._chunkTrace.hide();
        this.position.copy(worldField.getFieldShiftWorld(1, this._fieldShift));
        if (!enabled) {
            this._clearRecords();
            this._disposeAssets();
            if (traceEnabled) {
                const desired = this._collectDesiredChunks(worldField, environment);
                this._syncTraceChunks(desired);
                this._syncTraceDebugGeometry(worldField, environment);
            } else {
                this._traceChunks = [];
                this._resetDebugGeometry();
            }
            this._lastElapsed = elapsed;
            return;
        }

        const assetKey = `${environment.biome}|${environment.material.theme}`;
        if (assetKey !== this._assetKey) {
            this._clearRecords();
            this._disposeAssets();
            this._assetKey = assetKey;
        }
        this._ensureAssets(environment);

        const distributionKey = [
            this._getDistributionKey(environment),
            config.ground_mask_mode === "off" ? "-" : worldField.getGroundHeightMaskKey(),
        ].join("|");
        if (distributionKey !== this._distributionKey) {
            this._clearRecords();
            this._distributionKey = distributionKey;
        }

        const desired = this._collectDesiredChunks(worldField, environment);
        this._syncTraceChunks(desired);
        this._syncPlannedChunkTrace(worldField, environment);
        const desiredKey = Array.from(desired.entries())
            .map(([id, entry]) => `${id}:${entry.band}`)
            .sort()
            .join("|");
        this._syncChunkRecords(desired, worldField, environment);
        const dt = this._lastElapsed < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, elapsed - this._lastElapsed));
        this._lastElapsed = elapsed;
        this._updateTransitions(dt, worldField, environment);
        this._updateWind(elapsed, dt, environment, worldWind);
        this._syncRuntime();
        const debugFadeKey = config.debug_enabled
            ? Array.from(this._records.values()).map(record => `${record.id}:${Math.round(record.fade * 10)}`).join("|")
            : "";
        const debugGeometryKey = config.debug_enabled ? `${desiredKey}|${debugFadeKey}` : "off";
        if (debugGeometryKey !== this._debugGeometryKey) {
            this._desiredKey = desiredKey;
            this._debugGeometryKey = debugGeometryKey;
            this._syncDebugGeometry(environment);
        }
    }

    invalidate() {
        this._desiredKey = "";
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
        this._records.forEach(record => {
            if (!record.retained) return;
            for (let index = 0; index < record.debugPoints.length; index += 3) {
                visit(
                    record.debugPoints[index],
                    record.debugPoints[index + 2],
                    record.band,
                    record.fade,
                );
            }
        });
    }

    dispose() {
        this._clearRecords();
        this._disposeAssets();
        this._chunkTrace.dispose();
        this._debugPoints.geometry.dispose();
        (this._debugPoints.material as THREE.Material).dispose();
    }

    private _getDistributionKey(environment: MorphMeshEnvironmentConfig) {
        const c = environment.scatter;
        const s = environment.scale;
        return [
            c.seed, c.rocks, c.scrub, c.ground_cover,
            c.ground_mask_mode,
            c.rock_per_chunk, c.scrub_per_chunk, c.cover_per_chunk, c.max_slope,
            c.rock_size_m, c.scrub_size_m, c.cover_size_m, c.cast_shadows,
            s.meters_per_unit, s.object_scale,
        ].join("|");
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
            const id = `${chunk.key}@${chunk.revision}`;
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
            if (!record) {
                record = this._createChunkRecord(id, chunk, band, worldField, environment);
                this._records.set(id, record);
            } else if (record.band !== band) {
                this._setRecordBand(record, band);
            }
            record.retained = true;
        });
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
        const baseSeed = c.seed ^ Math.imul(chunk.chunkX, 73856093) ^ Math.imul(chunk.chunkZ, 19349663);

        if (c.rocks) this._populateChunk(rocks, worldField, chunk, c.rock_per_chunk, baseSeed, 101, c.max_slope, "rock", environment);
        if (c.scrub) {
            const entries: MatrixEntry[] = [];
            this._populateChunk(entries, worldField, chunk, c.scrub_per_chunk, baseSeed, 211, c.max_slope, "scrub", environment);
            entries.forEach(entry => scrub[entry.variant % 3].push(entry));
        }
        if (c.ground_cover) {
            this._populateChunk(cover, worldField, chunk, c.cover_per_chunk, baseSeed, 307, c.max_slope, "cover", environment);
        }

        if (rocks.length) meshes.push(this._makeMesh(rocks, "rock", band, this._material(`rock:${environment.material.theme}`, environment), c.cast_shadows, group));
        if (c.scrub) {
            ["sagebrush", "blackbrush", "creosote"].forEach((species, index) => {
                if (scrub[index].length) meshes.push(this._makeMesh(scrub[index], "card", band, this._material(`card:${species}`, environment), c.cast_shadows, group));
            });
        }
        if (cover.length) meshes.push(this._makeMesh(cover, "card", band, this._material("card:grass_tuft", environment), c.cast_shadows, group));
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
        record.meshes.forEach(mesh => {
            const kind = mesh.userData.scatterGeometryKind as "rock" | "card";
            mesh.geometry = this._geometry(`${kind}:${band}`);
            mesh.computeBoundingSphere();
        });
    }

    private _populateChunk(
        target: MatrixEntry[], worldField: WorldField, chunk: WorldFieldChunk, count: number,
        seed: number, salt: number, maxSlope: number, kind: "rock" | "scrub" | "cover",
        environment: MorphMeshEnvironmentConfig,
    ) {
        const physical = environment.scale.object_scale / Math.max(0.001, environment.scale.meters_per_unit);
        const baseMeters = kind === "rock" ? environment.scatter.rock_size_m : kind === "scrub" ? environment.scatter.scrub_size_m : environment.scatter.cover_size_m;
        const baseSize = baseMeters * physical;
        for (let index = 0; index < count; index++) {
            const fieldX = chunk.centerX + (hash01(index, salt, seed, 1) - 0.5) * chunk.size * 0.92;
            const fieldZ = chunk.centerZ + (hash01(index, salt, seed, 2) - 0.5) * chunk.size * 0.92;
            if (environment.scatter.ground_mask_mode === "replace") {
                const groundMask = worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
                if (!keepSpawnByDensity(index, groundMask, seed ^ salt ^ 0x474d)) continue;
            }
            worldField.sampleNormalField(fieldX, fieldZ, 0.45, this._normal);
            if (1 - this._normal.y > maxSlope) continue;
            const sizeNoise = 0.65 + hash01(index, salt, seed, 4) * 0.8;
            this._position.set(fieldX, worldField.sampleHeightField(fieldX, fieldZ), fieldZ);
            this._yaw.setFromAxisAngle(UP, hash01(index, salt, seed, 3) * Math.PI * 2);
            if (kind === "rock") {
                this._tilt.setFromUnitVectors(UP, this._normal);
                this._rotation.copy(this._tilt).multiply(this._yaw);
                this._scale.set(baseSize * sizeNoise * 1.15, baseSize * sizeNoise * 0.72, baseSize * sizeNoise);
            } else {
                this._rotation.copy(this._yaw);
                this._scale.setScalar(baseSize * sizeNoise);
            }
            this._matrix.compose(this._position, this._rotation, this._scale);
            target.push({ matrix: this._matrix.clone(), variant: Math.floor(hash01(index, salt, seed, 5) * 3) });
        }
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
            record.group.visible = record.fade > 0.001;
            record.meshes.forEach(mesh => { mesh.userData.scatterFade = record.fade; });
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
        const visibleX = record.centerX + this._fieldShift.x;
        const visibleZ = record.centerZ + this._fieldShift.z;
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
        const records = Array.from(this._records.values());
        this.runtime.active_chunks = records.length;
        this.runtime.near_chunks = records.filter(r => r.retained && r.band === "near").length;
        this.runtime.mid_chunks = records.filter(r => r.retained && r.band === "mid").length;
        this.runtime.preload_chunks = records.filter(r => r.retained && r.band === "preload").length;
        this.runtime.instances = records.reduce((sum, r) => sum + r.instances, 0);
        this.runtime.visible_instances = Math.round(records.reduce((sum, r) => sum + r.instances * r.fade, 0));
        this.runtime.transitions = records.filter(r => r.fade > 0.001 && r.fade < 0.999).length;
    }

    private _syncDebugGeometry(environment: MorphMeshEnvironmentConfig) {
        if (!environment.scatter.debug_enabled) return;
        const points: number[] = [];
        const pointColors: number[] = [];
        const bandColor = (band: MorphScatterBand) => band === "near" ? new THREE.Color(0x48ff7a) : band === "mid" ? new THREE.Color(0xffcf4a) : new THREE.Color(0x9a72ff);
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
            const color = chunk.band === "near" ? new THREE.Color(0x48ff7a)
                : chunk.band === "mid" ? new THREE.Color(0xffcf4a) : new THREE.Color(0x9a72ff);
            points.push(chunk.centerX, y + 0.02, chunk.centerZ);
            pointColors.push(color.r, color.g, color.b);
        });
        this._replaceDebugPointGeometry(points, pointColors);
    }

    private _syncPlannedChunkTrace(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        if (!environment.scatter.debug_enabled) {
            this._chunkTrace.hide();
            return;
        }
        const cells: ChunkLayerTraceCell[] = this._traceChunks.map((chunk) => ({
            key: chunk.key,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            color: chunk.band === "near" ? 0x48ff7a : chunk.band === "mid" ? 0xffcf4a : 0x9a72ff,
        }));
        const stateKey = this._traceChunks
            .map((chunk) => `${chunk.key}:${chunk.band}`)
            .sort()
            .join("|");
        this._chunkTrace.updateCells(true, cells, {
            stateKey,
            yOffset: 0.025 / Math.max(0.001, environment.scale.meters_per_unit)
                + environment.scatter.debug_height_offset,
            sampleHeight: (x, z) => worldField.sampleHeightField(x, z),
        });
    }

    private _replaceDebugPointGeometry(points: number[], pointColors: number[]) {
        this._debugPoints.geometry.dispose();
        this._debugPoints.geometry = new THREE.BufferGeometry();
        this._debugPoints.geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
        this._debugPoints.geometry.setAttribute("color", new THREE.Float32BufferAttribute(pointColors, 3));
    }

    private _resetDebugGeometry() {
        this._chunkTrace.hide();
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

    private _clearRecords() {
        Array.from(this._records.keys()).forEach(id => this._removeRecord(id));
        this._records.clear();
        this._syncRuntime();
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
