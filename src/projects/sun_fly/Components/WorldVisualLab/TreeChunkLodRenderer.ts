import {
    BufferGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    LineBasicMaterial,
    LineSegments,
    Matrix4,
    MeshBasicMaterial,
    Points,
    PointsMaterial,
    Quaternion,
    Vector3,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils";

import TreeObject from "../Three/Three";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldFieldChunk } from "../WorldField/WorldFieldChunk";
import { stableSpawnRank } from "../WorldGeneration/SeamlessSpawnContract";
import { getTreeSpeciesCatalogItem } from "./TreeSpeciesCatalog";
import { TreeDensityField } from "./TreeDensityField";
import { WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS } from "./WorldVisualLabDebugColors";
import type { TreeFadeCurve, TreeSpeciesCalibration, WorldVisualLabConfig } from "./WorldVisualLabConfig";

export type TreeLodBand = "near" | "mid" | "far" | "preload";

export type TreeLodModel = {
    name: string;
    gltf: GLTF;
};

export type TreeLodDebugChunk = {
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    band: TreeLodBand;
    fade: number;
    instances: number;
    readyInstances: number;
    assetFade: number;
};

type TreeEntry = {
    id: number;
    rank: number;
    speciesId: string;
    model: TreeLodModel | null;
    fieldX: number;
    fieldZ: number;
    localHeight: number;
    scale: number;
    rootOffset: number;
    yaw: number;
    color: Color;
    full: TreeObject | null;
    assetFade: number;
};

type TreeChunkRecord = {
    id: string;
    sourceKey: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    debugCornerHeights: [number, number, number, number];
    revision: number;
    band: TreeLodBand;
    group: Group;
    entries: TreeEntry[];
    proxy: InstancedMesh | null;
    fade: number;
    targetFade: number;
    detailFade: number;
    targetDetailFade: number;
    retained: boolean;
};

const UP = new Vector3(0, 1, 0);

function hash01(x: number, z: number, seed: number, salt = 0) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ salt, 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 0xffffffff;
}

function treeColor(speciesId: string) {
    if (speciesId.includes("yellow")) return new Color(0xb7c94c);
    if (speciesId.includes("red")) return new Color(0xa94f43);
    if (speciesId.includes("blue")) return new Color(0x596fb7);
    if (speciesId.includes("pink")) return new Color(0xc574a8);
    if (speciesId.includes("white")) return new Color(0xc8d2c5);
    return new Color(0x4f8a55);
}

function advanceFade(value: number, target: number, delta: number, duration: number) {
    if (value === target) return value;
    const step = Math.max(0, delta) / Math.max(0.0001, duration);
    return target > value ? Math.min(target, value + step) : Math.max(target, value - step);
}

function applyFadeCurve(value: number, curve: TreeFadeCurve) {
    const t = Math.max(0, Math.min(1, value));
    if (curve === "linear") return t;
    if (curve === "smoothstep") return t * t * (3 - 2 * t);
    return t * t * t * (t * (t * 6 - 15) + 10);
}

function createLowPolyTreeGeometry() {
    const trunk = new CylinderGeometry(0.09, 0.15, 0.36, 5, 1, false);
    trunk.translate(0, 0.18, 0);
    const lowerCanopy = new ConeGeometry(0.5, 0.64, 6, 1, false);
    lowerCanopy.translate(0, 0.57, 0);
    const upperCanopy = new ConeGeometry(0.34, 0.56, 6, 1, false);
    upperCanopy.translate(0, 0.72, 0);
    const geometry = mergeGeometries([trunk, lowerCanopy, upperCanopy], false) ?? new BufferGeometry();
    trunk.dispose();
    lowerCanopy.dispose();
    upperCanopy.dispose();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.name = "TreeFarLowPolyProxy";
    return geometry;
}

const TREE_DEBUG_COLORS: Record<TreeLodBand, Color> = {
    near: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.solid),
    mid: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.solid),
    far: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.solid),
    preload: new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.preload.solid),
};

function createEmptyDebugGeometry(name: string) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([], 3));
    geometry.setAttribute("color", new Float32BufferAttribute([], 3));
    geometry.computeBoundingSphere();
    geometry.name = name;
    return geometry;
}

export class TreeChunkLodRenderer extends Group {
    readonly runtime = {
        active_chunks: 0,
        near_chunks: 0,
        mid_chunks: 0,
        far_chunks: 0,
        preload_chunks: 0,
        instances: 0,
        full_models: 0,
        pooled_models: 0,
        proxies: 0,
        waiting_assets: 0,
        transitions: 0,
        fade_progress: "idle",
        data_window_limited: false,
        near_window: "3×3",
        mid_window: "5×5",
        far_window: "7×7",
        preload_window: "9×9",
        ground_mask_source: "Off",
    };

    private readonly _density = new TreeDensityField();
    private readonly _records = new Map<string, TreeChunkRecord>();
    private readonly _emptyRecordIds = new Set<string>();
    private readonly _treePool = new Map<string, TreeObject[]>();
    private readonly _proxyGeometry = createLowPolyTreeGeometry();
    private readonly _debugRoot = new Group();
    private readonly _debugLines = new LineSegments(
        createEmptyDebugGeometry("TreeChunkLodDebugLines"),
        new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }),
    );
    private readonly _debugPoints = new Points(
        createEmptyDebugGeometry("TreeChunkLodDebugPoints"),
        new PointsMaterial({ vertexColors: true, size: 5, sizeAttenuation: false, depthTest: false, depthWrite: false }),
    );
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _quaternion = new Quaternion();
    private readonly _matrix = new Matrix4();
    private readonly _fieldShift = new Vector3();
    private _layoutKey = "";
    private _debugGeometryKey = "";

    constructor() {
        super();
        this.name = "TreeChunkLodRenderer";
        this._debugRoot.name = "TreeChunkLodGroundDebug";
        this._debugLines.name = "TreeChunkLodGroundCells";
        this._debugPoints.name = "TreeChunkLodCandidates";
        this._debugLines.frustumCulled = false;
        this._debugPoints.frustumCulled = false;
        this._debugLines.renderOrder = 1000;
        this._debugPoints.renderOrder = 1001;
        this._debugRoot.add(this._debugLines, this._debugPoints);
        this.add(this._debugRoot);
        this.visible = false;
    }

    update(
        delta: number,
        worldField: WorldField,
        config: WorldVisualLabConfig["trees"],
        models: TreeLodModel[],
    ) {
        const enabled = config.chunk_lod_enabled
            && ((config.enabled && config.count > 0) || config.lod_debug);
        this.runtime.ground_mask_source = config.ground_mask_mode === "off"
            ? "Off"
            : worldField.isGroundHeightMaskEnabled() ? "Ready" : "Morph Height Alpha off";
        this.visible = enabled;
        if (!enabled) {
            this.clearRecords();
            return;
        }

        const layoutKey = this._getLayoutKey(worldField, config);
        if (layoutKey !== this._layoutKey) {
            this.clearRecords();
            this._layoutKey = layoutKey;
        }

        this.position.set(
            worldField.origin.x + worldField.getFieldShiftWorld(1, this._fieldShift).x,
            worldField.origin.y,
            worldField.origin.z + this._fieldShift.z,
        );

        const desired = this._collectDesiredChunks(worldField, config);
        this._syncRecords(desired, worldField, config, !config.enabled);
        this._syncModelAvailability(models, config);
        this._updateRecords(Math.min(0.1, Math.max(0, delta)), config);
        this._syncRuntime(worldField, config);
        this._syncDebugGeometry(config);
    }

    sampleDensityAtField(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
        worldField: WorldField,
    ) {
        return this._sampleDistributionDensity(fieldX, fieldZ, chunkSize, config, worldField);
    }

    getDebugChunks(): TreeLodDebugChunk[] {
        return Array.from(this._records.values()).map(record => ({
            key: record.sourceKey,
            chunkX: record.chunkX,
            chunkZ: record.chunkZ,
            centerX: record.centerX,
            centerZ: record.centerZ,
            size: record.size,
            band: record.band,
            fade: record.fade,
            instances: record.entries.length,
            readyInstances: record.entries.filter(entry => entry.model != null).length,
            assetFade: record.entries.length > 0
                ? record.entries.reduce((sum, entry) => sum + entry.assetFade, 0) / record.entries.length
                : 1,
        }));
    }

    forEachDebugPoint(visitor: (fieldX: number, fieldZ: number, band: TreeLodBand, fade: number, ready: boolean) => void) {
        this._records.forEach(record => {
            record.entries.forEach(entry => visitor(
                entry.fieldX,
                entry.fieldZ,
                record.band,
                record.fade * entry.assetFade,
                entry.model != null,
            ));
        });
    }

    clearRecords() {
        this._records.forEach(record => this._disposeRecord(record));
        this._records.clear();
        this._emptyRecordIds.clear();
        this._resetDebugGeometry();
        this._debugRoot.visible = false;
        this.visible = false;
        this._syncRuntimeEmpty();
    }

    dispose() {
        this.clearRecords();
        this._treePool.forEach(pool => pool.forEach(tree => {
            tree.mixer?.stopAllAction();
            tree.removeFromParent();
        }));
        this._treePool.clear();
        this._proxyGeometry.dispose();
        this._debugLines.geometry.dispose();
        this._debugPoints.geometry.dispose();
        (this._debugLines.material as LineBasicMaterial).dispose();
        (this._debugPoints.material as PointsMaterial).dispose();
        this.clear();
    }

    private _getLayoutKey(worldField: WorldField, config: WorldVisualLabConfig["trees"]) {
        const speciesKey = Object.entries(config.species)
            .filter(([, preset]) => preset.enabled !== false)
            .map(([id, preset]) => [
                id,
                preset.target_height_m.toFixed(3),
                preset.individual_scale.toFixed(3),
                preset.generation_scale_min.toFixed(3),
                preset.generation_scale_max.toFixed(3),
                preset.root_offset_m.toFixed(3),
            ].join(":"))
            .join("|");
        return [
            config.enabled ? 1 : 0,
            config.count,
            config.near_chunks,
            config.mid_chunks,
            config.far_chunks,
            config.preload_chunks,
            config.clear_radius_ch.toFixed(3),
            config.far_proxy_enabled ? 1 : 0,
            config.density_enabled ? 1 : 0,
            config.ground_mask_mode,
            config.ground_mask_mode === "off" ? "-" : worldField.getGroundHeightMaskKey(),
            config.density_seed,
            config.density_scale_ch.toFixed(3),
            config.density_coverage.toFixed(3),
            config.density_softness.toFixed(3),
            config.scale.toFixed(4),
            config.root_offset.toFixed(4),
            config.use_species_scale ? 1 : 0,
            worldField.chunkConfig.chunkSize,
            worldField.chunkDebug.windowSize,
            speciesKey,
        ].join("|");
    }

    private _collectDesiredChunks(worldField: WorldField, config: WorldVisualLabConfig["trees"]) {
        const desired = new Map<string, { chunk: WorldFieldChunk; band: TreeLodBand }>();
        const maxRadius = config.far_chunks + config.preload_chunks;
        const cx = worldField.chunkDebug.centerChunkX;
        const cz = worldField.chunkDebug.centerChunkZ;
        worldField.activeChunks.forEach(chunk => {
            const distance = Math.max(Math.abs(chunk.chunkX - cx), Math.abs(chunk.chunkZ - cz));
            if (distance > maxRadius) return;
            const band: TreeLodBand = distance <= config.near_chunks
                ? "near"
                : distance <= config.mid_chunks
                    ? "mid"
                    : distance <= config.far_chunks ? "far" : "preload";
            desired.set(`${chunk.key}@${chunk.revision}`, { chunk, band });
        });
        return desired;
    }

    private _syncRecords(
        desired: Map<string, { chunk: WorldFieldChunk; band: TreeLodBand }>,
        worldField: WorldField,
        config: WorldVisualLabConfig["trees"],
        traceOnly = false,
    ) {
        const newRecords: TreeChunkRecord[] = [];
        this._emptyRecordIds.forEach(id => {
            if (!desired.has(id)) this._emptyRecordIds.delete(id);
        });
        this._records.forEach(record => {
            record.retained = false;
            record.targetFade = 0;
        });
        desired.forEach(({ chunk, band }, id) => {
            let record = this._records.get(id);
            if (!record) {
                if (this._emptyRecordIds.has(id)) return;
                record = this._createRecord(id, chunk, band, worldField, traceOnly ? { ...config, count: 0 } : config);
                if (record.entries.length === 0 && !traceOnly) {
                    this._emptyRecordIds.add(id);
                    return;
                }
                this._records.set(id, record);
                newRecords.push(record);
            } else if (record.band !== band) {
                record.band = band;
                if (!traceOnly) this._syncRecordRepresentation(record, config);
            }
            record.retained = true;
            // Preload prepares deterministic identities and assets but never draws
            // a visible placeholder at the edge of the world.
            record.targetFade = band === "preload" ? 0 : 1;
        });
        if (!traceOnly) this._trimNewRecordsToBudget(newRecords, config.count);
        newRecords.forEach(record => {
            if (record.entries.length === 0 && !traceOnly) {
                this._records.delete(record.id);
                this._emptyRecordIds.add(record.id);
                return;
            }
            this.add(record.group);
            if (!traceOnly) this._syncRecordRepresentation(record, config);
        });
    }

    private _createRecord(
        id: string,
        chunk: WorldFieldChunk,
        band: TreeLodBand,
        worldField: WorldField,
        config: WorldVisualLabConfig["trees"],
    ): TreeChunkRecord {
        const group = new Group();
        group.name = `tree_chunk_${chunk.key}`;
        const entries = this._createEntries(chunk, worldField, config);
        const fullVisible = this._usesFullRepresentation(band, config);
        const record: TreeChunkRecord = {
            id,
            sourceKey: chunk.key,
            chunkX: chunk.chunkX,
            chunkZ: chunk.chunkZ,
            centerX: chunk.centerX,
            centerZ: chunk.centerZ,
            size: chunk.size,
            debugCornerHeights: [
                chunk.sampleHeightWorld(chunk.centerX - chunk.size * 0.5, chunk.centerZ - chunk.size * 0.5),
                chunk.sampleHeightWorld(chunk.centerX + chunk.size * 0.5, chunk.centerZ - chunk.size * 0.5),
                chunk.sampleHeightWorld(chunk.centerX + chunk.size * 0.5, chunk.centerZ + chunk.size * 0.5),
                chunk.sampleHeightWorld(chunk.centerX - chunk.size * 0.5, chunk.centerZ + chunk.size * 0.5),
            ],
            revision: chunk.revision,
            band,
            group,
            entries,
            proxy: null,
            fade: 0,
            targetFade: band === "preload" ? 0 : 1,
            detailFade: fullVisible ? 1 : 0,
            targetDetailFade: fullVisible ? 1 : 0,
            retained: true,
        };
        return record;
    }

    private _createEntries(
        chunk: WorldFieldChunk,
        worldField: WorldField,
        config: WorldVisualLabConfig["trees"],
    ) {
        if (config.count <= 0) return [];
        const speciesIds = Object.entries(config.species)
            .filter(([, preset]) => preset.enabled !== false)
            .map(([id]) => id);
        if (speciesIds.length === 0) return [];
        const dataRadius = Math.max(0, Math.floor((worldField.chunkDebug.windowSize - 1) * 0.5));
        const effectiveRadius = Math.max(0, Math.min(config.far_chunks, dataRadius));
        const cells = Math.max(1, (effectiveRadius * 2 + 1) ** 2);
        const usesOwnDensity = config.ground_mask_mode !== "replace" && config.density_enabled;
        const expectedDensity = usesOwnDensity ? Math.max(0.1, config.density_coverage) : 1;
        const candidates = Math.max(1, Math.ceil(config.count / cells / expectedDensity));
        const acceptance = Math.min(1, config.count / Math.max(1, cells * candidates * expectedDensity));
        const clearRadius = config.clear_radius_ch * chunk.size;
        const centerX = worldField.chunkDebug.centerFieldX;
        const centerZ = worldField.chunkDebug.centerFieldZ;
        const entries: TreeEntry[] = [];
        for (let slot = 0; slot < candidates; slot++) {
            const canonicalId = ((chunk.chunkX * 73856093) ^ (chunk.chunkZ * 19349663) ^ (slot * 83492791)) | 0;
            if (stableSpawnRank(canonicalId, config.density_seed + 1709) > acceptance) continue;
            const fieldX = chunk.centerX + (hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 1) - 0.5) * chunk.size * 0.9;
            const fieldZ = chunk.centerZ + (hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 2) - 0.5) * chunk.size * 0.9;
            if (Math.max(Math.abs(fieldX - centerX), Math.abs(fieldZ - centerZ)) < clearRadius) continue;
            const density = this._sampleDistributionDensity(fieldX, fieldZ, chunk.size, config, worldField);
            if (stableSpawnRank(canonicalId, config.density_seed + 2903) > density) continue;
            const speciesId = speciesIds[Math.floor(hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 3) * speciesIds.length) % speciesIds.length];
            const preset = config.species[speciesId];
            const scale = this._getRuntimeScale(canonicalId, speciesId, preset, config);
            const rootOffset = config.root_offset + (
                config.use_species_scale && preset
                    ? preset.root_offset_m / Math.max(0.001, config.calibration.meters_per_world_unit)
                    : 0
            );
            entries.push({
                id: canonicalId,
                rank: stableSpawnRank(canonicalId, config.density_seed + 4973),
                speciesId,
                model: null,
                fieldX,
                fieldZ,
                localHeight: chunk.sampleHeightWorld(fieldX, fieldZ),
                scale,
                rootOffset,
                yaw: hash01(chunk.chunkX, chunk.chunkZ, config.density_seed, slot * 7 + 4) * Math.PI * 2,
                color: treeColor(speciesId),
                full: null,
                assetFade: 0,
            });
        }
        return entries;
    }

    private _sampleDistributionDensity(
        fieldX: number,
        fieldZ: number,
        chunkSize: number,
        config: WorldVisualLabConfig["trees"],
        worldField: WorldField,
    ) {
        const ownDensity = config.ground_mask_mode === "replace"
            ? 1
            : this._density.sample(fieldX, fieldZ, chunkSize, config);
        const groundDensity = config.ground_mask_mode === "off"
            ? 1
            : worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        if (config.ground_mask_mode === "replace") return groundDensity;
        if (config.ground_mask_mode === "multiply") return ownDensity * groundDensity;
        return ownDensity;
    }

    private _trimNewRecordsToBudget(newRecords: TreeChunkRecord[], budget: number) {
        const newSet = new Set(newRecords);
        let retainedCount = 0;
        this._records.forEach(record => {
            if (record.retained && !newSet.has(record)) retainedCount += record.entries.length;
        });
        const allowedNew = Math.max(0, Math.floor(budget) - retainedCount);
        const ranked = newRecords
            .flatMap(record => record.entries.map(entry => ({ record, entry })))
            .sort((a, b) => a.entry.rank - b.entry.rank);
        const keep = new Set(ranked.slice(0, allowedNew).map(item => item.entry));
        newRecords.forEach(record => {
            record.entries = record.entries.filter(entry => keep.has(entry));
        });
    }

    private _getRuntimeScale(
        id: number,
        speciesId: string,
        preset: TreeSpeciesCalibration | undefined,
        config: WorldVisualLabConfig["trees"],
    ) {
        if (!config.use_species_scale || !preset) return config.scale;
        const catalog = getTreeSpeciesCatalogItem(speciesId);
        const metersPerUnit = Math.max(0.001, config.calibration.meters_per_world_unit);
        const normalizedScale = preset.target_height_m / metersPerUnit / Math.max(0.0001, catalog.nativeHeight);
        const variationK = stableSpawnRank(id, config.density_seed + 4021);
        const variation = preset.generation_scale_min + (preset.generation_scale_max - preset.generation_scale_min) * variationK;
        return normalizedScale * preset.individual_scale * variation * config.scale;
    }

    private _usesFullRepresentation(band: TreeLodBand, config: WorldVisualLabConfig["trees"]) {
        return band === "near"
            || band === "mid"
            || (!config.far_proxy_enabled && (band === "far" || band === "preload"));
    }

    private _syncModelAvailability(models: TreeLodModel[], config: WorldVisualLabConfig["trees"]) {
        const byName = new Map(models.map(model => [model.name, model]));
        const changed = new Set<TreeChunkRecord>();
        this._records.forEach(record => {
            record.entries.forEach(entry => {
                const model = byName.get(entry.speciesId);
                if (!model || entry.model === model) return;
                if (entry.full) this._releaseFullTree(entry.full);
                entry.full = null;
                entry.model = model;
                entry.assetFade = 0;
                changed.add(record);
            });
        });
        changed.forEach(record => this._syncRecordRepresentation(record, config));
    }

    private _syncRecordRepresentation(record: TreeChunkRecord, config: WorldVisualLabConfig["trees"]) {
        const fullVisible = this._usesFullRepresentation(record.band, config);
        // Preload owns stable identities and asset readiness, not scene clones.
        // The real GLTF is acquired from the pool only when the record reaches Far,
        // where record.fade is still zero and can reveal it without a pop.
        const shouldCreateFull = fullVisible && record.band !== "preload";
        record.targetDetailFade = fullVisible ? 1 : 0;
        if (shouldCreateFull) {
            record.entries.forEach(entry => {
                if (!entry.model) return;
                const tree = entry.full ??= this._createFullTree(entry);
                if (!tree) return;
                if (tree.parent !== record.group) record.group.add(tree);
                tree.visible = record.detailFade > 0.005;
                tree.scene.traverse(object => {
                    const mesh = object as any;
                    if (!mesh.isMesh) return;
                    mesh.castShadow = record.band === "near";
                    mesh.receiveShadow = record.band === "near";
                });
            });
        }
        if (config.far_proxy_enabled && !record.proxy && record.entries.length > 0) {
            const material = new MeshBasicMaterial({
                color: 0xffffff,
                vertexColors: false,
                transparent: false,
                depthWrite: true,
            });
            record.proxy = new InstancedMesh(this._proxyGeometry, material, record.entries.length);
            record.proxy.name = `${record.group.name}_far_proxy`;
            record.proxy.castShadow = false;
            record.proxy.receiveShadow = false;
            record.group.add(record.proxy);
        }
        if (!config.far_proxy_enabled && record.proxy) {
            record.proxy.removeFromParent();
            (record.proxy.material as MeshBasicMaterial).dispose();
            record.proxy = null;
        }
        if (record.proxy) record.proxy.visible = record.detailFade < 0.995;
        this._updateRecordVisuals(record, config);
    }

    private _createFullTree(entry: TreeEntry) {
        if (!entry.model) return null;
        const pool = this._treePool.get(entry.speciesId);
        const tree = pool?.pop() ?? new TreeObject(entry.model.gltf, entry.speciesId, entry.id);
        tree.id_in_arr = entry.id;
        tree.name = `tree_${entry.speciesId}_${entry.id}`;
        tree.scene.rotation.y = entry.yaw;
        tree.visible = true;
        tree.activeAction = null;
        tree.lastAction = null;
        tree.setAction();
        return tree;
    }

    private _releaseFullTree(tree: TreeObject) {
        tree.mixer?.stopAllAction();
        tree.visible = false;
        tree.removeFromParent();
        const pool = this._treePool.get(tree.speciesId) ?? [];
        pool.push(tree);
        this._treePool.set(tree.speciesId, pool);
    }

    private _updateRecords(delta: number, config: WorldVisualLabConfig["trees"]) {
        const remove: string[] = [];
        this._records.forEach(record => {
            const previousFade = record.fade;
            const previousDetailFade = record.detailFade;
            record.fade = advanceFade(
                record.fade,
                record.targetFade,
                delta,
                record.targetFade > record.fade ? config.fade_in_s : config.fade_out_s,
            );
            record.detailFade = advanceFade(
                record.detailFade,
                record.targetDetailFade,
                delta,
                config.lod_crossfade_s,
            );
            let assetChanged = false;
            record.entries.forEach(entry => {
                if (!entry.model || entry.assetFade >= 1) return;
                const next = advanceFade(entry.assetFade, 1, delta, config.fade_in_s);
                assetChanged = assetChanged || next !== entry.assetFade;
                entry.assetFade = next;
            });
            if (!record.retained && record.fade <= 0.0001) {
                remove.push(record.id);
                return;
            }
            if (!this._usesFullRepresentation(record.band, config) && record.detailFade <= 0.0001) {
                record.entries.forEach(entry => {
                    if (!entry.full) return;
                    this._releaseFullTree(entry.full);
                    entry.full = null;
                });
            }
            if (record.band === "preload" && record.fade <= 0.0001) {
                record.entries.forEach(entry => {
                    if (!entry.full) return;
                    this._releaseFullTree(entry.full);
                    entry.full = null;
                });
            }
            if (Math.abs(record.fade - previousFade) > 0.0001
                || Math.abs(record.detailFade - previousDetailFade) > 0.0001
                || assetChanged) {
                this._updateRecordVisuals(record, config);
            }
            if (record.band === "near" && delta > 0) {
                record.entries.forEach(entry => entry.full?.mixer?.update(Math.min(0.05, delta)));
            }
        });
        remove.forEach(id => {
            const record = this._records.get(id);
            if (!record) return;
            this._disposeRecord(record);
            this._records.delete(id);
        });
    }

    private _updateRecordVisuals(record: TreeChunkRecord, config: WorldVisualLabConfig["trees"]) {
        const fadeStrength = applyFadeCurve(record.fade, config.fade_curve);
        const fullStrength = applyFadeCurve(record.detailFade, config.fade_curve);
        if (fullStrength > 0.005) {
            record.entries.forEach(entry => {
                const tree = entry.full;
                if (!tree) return;
                const assetStrength = applyFadeCurve(entry.assetFade, config.fade_curve);
                tree.visible = fadeStrength > 0.005 && fullStrength > 0.005 && assetStrength > 0.005;
                tree.position.set(
                    entry.fieldX,
                    entry.localHeight - tree.oxy_three.y + entry.rootOffset,
                    entry.fieldZ,
                );
                const scale = Math.max(0.0001, entry.scale * fadeStrength * fullStrength * assetStrength);
                tree.scene.scale.setScalar(scale);
            });
        }
        const proxy = record.proxy;
        if (!proxy) return;
        const proxyStrength = applyFadeCurve(1 - record.detailFade, config.fade_curve);
        proxy.visible = fadeStrength > 0.005 && proxyStrength > 0.005;
        record.entries.forEach((entry, index) => {
            const height = Math.max(0.0001, getTreeSpeciesCatalogItem(entry.speciesId).nativeHeight * entry.scale * fadeStrength * proxyStrength);
            const width = Math.max(0.0001, height * 0.42);
            this._position.set(entry.fieldX, entry.localHeight + entry.rootOffset, entry.fieldZ);
            this._quaternion.setFromAxisAngle(UP, entry.yaw);
            this._scale.set(width, height, width);
            this._matrix.compose(this._position, this._quaternion, this._scale);
            proxy.setMatrixAt(index, this._matrix);
            proxy.setColorAt(index, entry.color);
        });
        proxy.instanceMatrix.needsUpdate = true;
        if (proxy.instanceColor) proxy.instanceColor.needsUpdate = true;
        proxy.computeBoundingSphere();
    }

    private _disposeRecord(record: TreeChunkRecord) {
        record.entries.forEach(entry => {
            if (entry.full) this._releaseFullTree(entry.full);
            entry.full = null;
        });
        if (record.proxy) {
            record.proxy.removeFromParent();
            (record.proxy.material as MeshBasicMaterial).dispose();
            record.proxy = null;
        }
        record.group.removeFromParent();
        record.group.clear();
    }

    private _syncDebugGeometry(config: WorldVisualLabConfig["trees"]) {
        this._debugRoot.visible = config.lod_debug;
        if (!this._debugRoot.visible) {
            this._debugGeometryKey = "off";
            return;
        }
        const key = Array.from(this._records.values())
            .map(record => {
                const assetFade = record.entries.length > 0
                    ? record.entries.reduce((sum, entry) => sum + entry.assetFade, 0) / record.entries.length
                    : 1;
                const ready = record.entries.filter(entry => entry.model != null).length;
                return `${record.id}:${record.band}:${record.entries.length}:${ready}:${Math.round(record.fade * 12)}:${Math.round(record.detailFade * 12)}:${Math.round(assetFade * 12)}`;
            })
            .sort()
            .join("|");
        if (key === this._debugGeometryKey) return;
        this._debugGeometryKey = key;

        const linePositions: number[] = [];
        const lineColors: number[] = [];
        const pointPositions: number[] = [];
        const pointColors: number[] = [];
        const pushLineVertex = (x: number, y: number, z: number, color: Color) => {
            linePositions.push(x, y, z);
            lineColors.push(color.r, color.g, color.b);
        };
        const pushPoint = (x: number, y: number, z: number, color: Color) => {
            pointPositions.push(x, y, z);
            pointColors.push(color.r, color.g, color.b);
        };

        this._records.forEach(record => {
            const half = record.size * 0.5;
            const x0 = record.centerX - half;
            const x1 = record.centerX + half;
            const z0 = record.centerZ - half;
            const z1 = record.centerZ + half;
            const lift = Math.max(0.03, record.size * 0.0015);
            const [y00, y10, y11, y01] = record.debugCornerHeights.map(value => value + lift) as [number, number, number, number];
            const recordFade = applyFadeCurve(record.fade, config.fade_curve);
            const debugStrength = record.band === "preload" ? 0.28 : 0.15 + recordFade * 0.85;
            const color = TREE_DEBUG_COLORS[record.band].clone().multiplyScalar(debugStrength);
            pushLineVertex(x0, y00, z0, color); pushLineVertex(x1, y10, z0, color);
            pushLineVertex(x1, y10, z0, color); pushLineVertex(x1, y11, z1, color);
            pushLineVertex(x1, y11, z1, color); pushLineVertex(x0, y01, z1, color);
            pushLineVertex(x0, y01, z1, color); pushLineVertex(x0, y00, z0, color);
            pushPoint(record.centerX, (y00 + y10 + y11 + y01) * 0.25 + lift, record.centerZ, color);
            record.entries.forEach(entry => {
                const entryStrength = applyFadeCurve(record.fade * entry.assetFade, config.fade_curve);
                const entryColor = entry.model
                    ? TREE_DEBUG_COLORS[record.band].clone().multiplyScalar(0.12 + entryStrength * 0.88)
                    : new Color(WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.waiting.solid);
                pushPoint(entry.fieldX, entry.localHeight + entry.rootOffset + lift * 2, entry.fieldZ, entryColor);
            });
        });

        const lineGeometry = createEmptyDebugGeometry("TreeChunkLodDebugLines");
        lineGeometry.setAttribute("position", new Float32BufferAttribute(linePositions, 3));
        lineGeometry.setAttribute("color", new Float32BufferAttribute(lineColors, 3));
        const pointGeometry = createEmptyDebugGeometry("TreeChunkLodDebugPoints");
        pointGeometry.setAttribute("position", new Float32BufferAttribute(pointPositions, 3));
        pointGeometry.setAttribute("color", new Float32BufferAttribute(pointColors, 3));
        this._debugLines.geometry.dispose();
        this._debugPoints.geometry.dispose();
        this._debugLines.geometry = lineGeometry;
        this._debugPoints.geometry = pointGeometry;
    }

    private _resetDebugGeometry() {
        this._debugGeometryKey = "";
        const lineGeometry = createEmptyDebugGeometry("TreeChunkLodDebugLines");
        const pointGeometry = createEmptyDebugGeometry("TreeChunkLodDebugPoints");
        this._debugLines.geometry.dispose();
        this._debugPoints.geometry.dispose();
        this._debugLines.geometry = lineGeometry;
        this._debugPoints.geometry = pointGeometry;
    }

    private _syncRuntime(worldField: WorldField, config: WorldVisualLabConfig["trees"]) {
        this._syncRuntimeEmpty();
        this.runtime.active_chunks = this._records.size;
        this.runtime.data_window_limited = Math.floor((worldField.chunkDebug.windowSize - 1) * 0.5) < config.far_chunks + config.preload_chunks;
        this.runtime.near_window = `${config.near_chunks * 2 + 1}×${config.near_chunks * 2 + 1}`;
        this.runtime.mid_window = `${config.mid_chunks * 2 + 1}×${config.mid_chunks * 2 + 1}`;
        this.runtime.far_window = `${config.far_chunks * 2 + 1}×${config.far_chunks * 2 + 1}`;
        const preloadRadius = config.far_chunks + config.preload_chunks;
        this.runtime.preload_window = `${preloadRadius * 2 + 1}×${preloadRadius * 2 + 1}`;
        const activeFadeValues: number[] = [];
        this._records.forEach(record => {
            this.runtime.instances += record.entries.length;
            if (record.band === "near") this.runtime.near_chunks++;
            if (record.band === "mid") this.runtime.mid_chunks++;
            if (record.band === "far") this.runtime.far_chunks++;
            if (record.band === "preload") this.runtime.preload_chunks++;
            const recordTransition = Math.abs(record.fade - record.targetFade) > 0.02
                || Math.abs(record.detailFade - record.targetDetailFade) > 0.02
                || record.entries.some(entry => entry.model != null && entry.assetFade < 0.98);
            if (recordTransition) {
                this.runtime.transitions++;
                activeFadeValues.push(record.fade);
            }
            record.entries.forEach(entry => {
                if (entry.full) this.runtime.full_models++;
                if (!entry.model) this.runtime.waiting_assets++;
                else if (entry.assetFade < 0.98) activeFadeValues.push(entry.assetFade);
            });
            if (record.proxy?.visible) this.runtime.proxies += record.entries.length;
        });
        this.runtime.pooled_models = Array.from(this._treePool.values()).reduce((sum, pool) => sum + pool.length, 0);
        this.runtime.fade_progress = activeFadeValues.length > 0
            ? `${Math.round(Math.min(...activeFadeValues) * 100)}–${Math.round(Math.max(...activeFadeValues) * 100)}%`
            : "idle";
    }

    private _syncRuntimeEmpty() {
        this.runtime.active_chunks = 0;
        this.runtime.near_chunks = 0;
        this.runtime.mid_chunks = 0;
        this.runtime.far_chunks = 0;
        this.runtime.preload_chunks = 0;
        this.runtime.instances = 0;
        this.runtime.full_models = 0;
        this.runtime.pooled_models = 0;
        this.runtime.proxies = 0;
        this.runtime.waiting_assets = 0;
        this.runtime.transitions = 0;
        this.runtime.fade_progress = "idle";
        this.runtime.data_window_limited = false;
    }
}
