import {
    AxesHelper,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Color,
    DoubleSide,
    DynamicDrawUsage,
    Float32BufferAttribute,
    GridHelper,
    Group,
    InstancedMesh,
    LineBasicMaterial,
    LineSegments,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Quaternion,
    Vector3,
} from "three";

import type { HeroMapActorSnapshot } from "../Hero/HeroMapActorSnapshot";
import type {
    MorphMeshMapProjectionProvider,
    MorphMeshMapProjectionSample,
} from "../MorphMesh/MorphMeshMapProjection";
import type { WorldLayerSnapshot, WorldLayerSnapshotProvider, WorldLayerTier } from "../WorldField/WorldLayerSnapshot";
import type { WorldLayerSnapshotRegistry } from "../WorldField/WorldLayerSnapshotRegistry";
import { WORLD_MAP_COLORS } from "./WorldMapGuiMeta";
import { normalizeWorldMapConfig, type WorldMapConfig } from "./WorldMapConfig";

export type WorldMapHeroSource = {
    getMapActorSnapshot(): Readonly<HeroMapActorSnapshot>;
};

export type WorldMapRuntimeSources = {
    registry: WorldLayerSnapshotRegistry;
    morphSurface: MorphMeshMapProjectionProvider | null;
    hero: WorldMapHeroSource | null;
};

type TierMeshMap = Record<"near" | "mid" | "far" | "preload", InstancedMesh>;

const TIER_ORDER: Array<keyof TierMeshMap> = ["near", "mid", "far", "preload"];
const ZONE_VERTEX_CAPACITY = TIER_ORDER.length * 8;

function disposeMaterial(material: Material | Material[]) {
    if (Array.isArray(material)) {
        material.forEach(item => item.dispose());
        return;
    }
    material.dispose();
}

export class WorldMapRuntime extends Group {
    config: WorldMapConfig;
    readonly monitors = {
        providers: 0,
        available_layers: 0,
        retained_records: 0,
        shown_records: 0,
        surface_samples: 0,
        meters_per_unit: 0,
    };

    private readonly _grid = new GridHelper(1, 24, 0x38627b, 0x203849);
    private readonly _axes = new AxesHelper(1);
    private readonly _surface = new Mesh(
        new BufferGeometry(),
        new MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            side: DoubleSide,
        }),
    );
    private readonly _zones: LineSegments;
    private readonly _recordGeometry = new BoxGeometry(1, 1, 1);
    private _recordMeshes: TierMeshMap;
    private _recordCapacity = 0;
    private readonly _recordCounts = { near: 0, mid: 0, far: 0, preload: 0 };
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _identityRotation = new Quaternion();
    private readonly _surfaceSample: MorphMeshMapProjectionSample = {
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        density: 1,
    };
    private _surfaceResolution = 0;
    private _surfaceHeights = new Float32Array(0);
    private _surfaceDensities = new Float32Array(0);
    private readonly _surfaceLowColor = new Color(0x17354f);
    private readonly _surfaceHighColor = new Color(0x6fbf89);
    private readonly _surfaceEmptyColor = new Color(0x17202d);
    private readonly _surfaceColor = new Color();
    private readonly _tierColors = {
        near: new Color(WORLD_MAP_COLORS.near),
        mid: new Color(WORLD_MAP_COLORS.mid),
        far: new Color(WORLD_MAP_COLORS.far),
        preload: new Color(WORLD_MAP_COLORS.preload),
    };
    private readonly _heroHeadingColor = new Color(WORLD_MAP_COLORS.heading);
    private readonly _heroVelocityColor = new Color(WORLD_MAP_COLORS.velocity);
    private readonly _zonePositions = new Float32Array(ZONE_VERTEX_CAPACITY * 3);
    private readonly _zoneColors = new Float32Array(ZONE_VERTEX_CAPACITY * 3);
    private readonly _zonePositionAttribute = new BufferAttribute(this._zonePositions, 3);
    private readonly _zoneColorAttribute = new BufferAttribute(this._zoneColors, 3);
    private _lastRefreshAt = -Infinity;
    private _zoneStateKey = "";
    private readonly _heroProxy = new Mesh(
        new BoxGeometry(1, 1, 1),
        new MeshBasicMaterial({
            color: WORLD_MAP_COLORS.hero,
            transparent: true,
            opacity: 0.46,
            wireframe: true,
            depthWrite: false,
        }),
    );
    private readonly _heroVectorPositions = new Float32Array(12);
    private readonly _heroVectorColors = new Float32Array(12);
    private readonly _heroVectorPositionAttribute = new BufferAttribute(this._heroVectorPositions, 3);
    private readonly _heroVectors: LineSegments;

    constructor(private readonly _sources: WorldMapRuntimeSources, config?: Partial<WorldMapConfig>) {
        super();
        this.name = "WorldMapRuntime";
        this.config = normalizeWorldMapConfig(config);
        this._grid.name = "WorldMapGrid";
        this._axes.name = "WorldMapOrigin";
        this._surface.name = "WorldMapSurfaceProxy";

        this._zonePositionAttribute.setUsage(DynamicDrawUsage);
        this._zoneColorAttribute.setUsage(DynamicDrawUsage);
        const zoneGeometry = new BufferGeometry();
        zoneGeometry.setAttribute("position", this._zonePositionAttribute);
        zoneGeometry.setAttribute("color", this._zoneColorAttribute);
        zoneGeometry.setDrawRange(0, 0);
        this._zones = new LineSegments(
            zoneGeometry,
            new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }),
        );
        this._zones.name = "WorldMapZoneOutlines";
        this._zones.frustumCulled = false;

        for (let vertex = 0; vertex < 4; vertex++) {
            const color = vertex < 2 ? this._heroHeadingColor : this._heroVelocityColor;
            const offset = vertex * 3;
            this._heroVectorColors[offset] = color.r;
            this._heroVectorColors[offset + 1] = color.g;
            this._heroVectorColors[offset + 2] = color.b;
        }
        this._heroVectorPositionAttribute.setUsage(DynamicDrawUsage);
        const heroVectorGeometry = new BufferGeometry();
        heroVectorGeometry.setAttribute("position", this._heroVectorPositionAttribute);
        heroVectorGeometry.setAttribute("color", new Float32BufferAttribute(this._heroVectorColors, 3));
        this._heroVectors = new LineSegments(
            heroVectorGeometry,
            new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1 }),
        );
        this._heroProxy.name = "WorldMapHeroProxy";
        this._heroVectors.name = "WorldMapHeroVectors";
        this._heroVectors.frustumCulled = false;
        this._recordMeshes = this._createRecordMeshes(Math.max(1, this.config.record_limit));
        this.add(this._grid, this._axes, this._surface, this._zones);
        TIER_ORDER.forEach(tier => this.add(this._recordMeshes[tier]));
        this.add(this._heroProxy, this._heroVectors);
        this.applyConfig(this.config);
    }

    setSources(sources: Partial<WorldMapRuntimeSources>) {
        if (sources.registry) this._sources.registry = sources.registry;
        if (sources.morphSurface !== undefined) this._sources.morphSurface = sources.morphSurface;
        if (sources.hero !== undefined) this._sources.hero = sources.hero;
        this.invalidate();
    }

    applyConfig(config: Partial<WorldMapConfig>) {
        const normalized = normalizeWorldMapConfig({ ...this.config, ...config });
        Object.assign(this.config, normalized);
        this.visible = this.config.enabled;
        (this._surface.material as MeshBasicMaterial).opacity = this.config.surface_opacity;
        this._surface.visible = this.config.show_surface;
        this._zones.visible = this.config.show_zones;
        this._grid.visible = this.config.show_grid;
        this._axes.visible = this.config.show_origin;
        TIER_ORDER.forEach(tier => { this._recordMeshes[tier].visible = this.config.show_records; });
        this._heroProxy.visible = this.config.show_hero;
        this._heroVectors.visible = this.config.show_hero;
        if (this._recordCapacity !== Math.max(1, this.config.record_limit)) {
            this._replaceRecordMeshes(Math.max(1, this.config.record_limit));
        }
        this.invalidate();
    }

    invalidate() {
        this._lastRefreshAt = -Infinity;
        this._zoneStateKey = "";
    }

    update(elapsed: number) {
        this.visible = this.config.enabled;
        if (!this.visible) return;
        this._syncHero();
        if (elapsed - this._lastRefreshAt < this.config.refresh_interval_s) return;
        this._lastRefreshAt = elapsed;
        this._refreshSurface();
        this._refreshWorldLayers();
    }

    dispose() {
        this._surface.geometry.dispose();
        disposeMaterial(this._surface.material);
        this._zones.geometry.dispose();
        disposeMaterial(this._zones.material);
        this._grid.geometry.dispose();
        disposeMaterial(this._grid.material);
        this._axes.geometry.dispose();
        disposeMaterial(this._axes.material);
        this._recordGeometry.dispose();
        TIER_ORDER.forEach(tier => {
            this._recordMeshes[tier].dispose();
            disposeMaterial(this._recordMeshes[tier].material);
        });
        this._heroProxy.geometry.dispose();
        disposeMaterial(this._heroProxy.material);
        this._heroVectors.geometry.dispose();
        disposeMaterial(this._heroVectors.material);
        this.clear();
    }

    private _refreshSurface() {
        if (!this.config.show_surface) {
            this._surface.visible = false;
            this.monitors.surface_samples = 0;
            return;
        }
        const provider = this._sources.morphSurface;
        const map = provider?.getMorphMeshMapProjectionSnapshot();
        this._surface.visible = this.config.show_surface && map?.available === true
            && (map.enabled || this.config.show_disabled_layers);
        if (!provider || !map || !this._surface.visible) {
            this.monitors.surface_samples = 0;
            return;
        }

        const resolution = this.config.surface_resolution;
        this._ensureSurfaceGeometry(resolution);
        const geometry = this._surface.geometry;
        const positions = geometry.getAttribute("position") as Float32BufferAttribute;
        const colors = geometry.getAttribute("color") as Float32BufferAttribute;
        const halfX = map.worldSize.x * 0.5;
        const halfZ = map.worldSize.z * 0.5;
        let minHeight = Infinity;
        let maxHeight = -Infinity;
        let sampledCount = 0;

        for (let z = 0; z < resolution; z++) {
            const tz = resolution <= 1 ? 0.5 : z / (resolution - 1);
            const worldZ = map.centerWorld.z + (tz * 2 - 1) * halfZ;
            for (let x = 0; x < resolution; x++) {
                const tx = resolution <= 1 ? 0.5 : x / (resolution - 1);
                const worldX = map.centerWorld.x + (tx * 2 - 1) * halfX;
                const index = z * resolution + x;
                if (!provider.sampleMorphMeshMapPoint(worldX, worldZ, this._surfaceSample)) {
                    this._surfaceHeights[index] = map.centerWorld.y;
                    this._surfaceDensities[index] = 0;
                    continue;
                }
                const height = this._surfaceSample.worldY;
                this._surfaceHeights[index] = height;
                this._surfaceDensities[index] = this._surfaceSample.density;
                sampledCount++;
                if (height < minHeight) minHeight = height;
                if (height > maxHeight) maxHeight = height;
            }
        }
        if (sampledCount === 0) {
            this._surface.visible = false;
            this.monitors.surface_samples = 0;
            return;
        }
        if (!Number.isFinite(minHeight)) minHeight = map.centerWorld.y;
        if (!Number.isFinite(maxHeight)) maxHeight = minHeight + 1;
        const heightSpan = Math.max(0.0001, maxHeight - minHeight);
        for (let z = 0; z < resolution; z++) {
            const tz = resolution <= 1 ? 0.5 : z / (resolution - 1);
            const worldZ = map.centerWorld.z + (tz * 2 - 1) * halfZ;
            for (let x = 0; x < resolution; x++) {
                const tx = resolution <= 1 ? 0.5 : x / (resolution - 1);
                const worldX = map.centerWorld.x + (tx * 2 - 1) * halfX;
                const index = z * resolution + x;
                const worldY = map.centerWorld.y
                    + (this._surfaceHeights[index] - map.centerWorld.y) * this.config.height_exaggeration;
                positions.setXYZ(index, worldX, worldY, worldZ);
                const heightK = (this._surfaceHeights[index] - minHeight) / heightSpan;
                this._surfaceColor.copy(this._surfaceLowColor).lerp(this._surfaceHighColor, heightK);
                this._surfaceColor.lerp(this._surfaceEmptyColor, 1 - this._surfaceDensities[index]);
                colors.setXYZ(index, this._surfaceColor.r, this._surfaceColor.g, this._surfaceColor.b);
            }
        }
        positions.needsUpdate = true;
        colors.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        this._grid.position.set(map.centerWorld.x, minHeight - 0.03, map.centerWorld.z);
        this._grid.scale.set(map.worldSize.x, 1, map.worldSize.z);
        this._axes.position.set(map.centerWorld.x - halfX, minHeight, map.centerWorld.z - halfZ);
        this._axes.scale.setScalar(Math.max(0.1, Math.min(map.worldSize.x, map.worldSize.z) * 0.08));
        this.monitors.surface_samples = sampledCount;
        this.monitors.meters_per_unit = map.metersPerWorldUnit;
    }

    private _refreshWorldLayers() {
        const counts = this._recordCounts;
        counts.near = counts.mid = counts.far = counts.preload = 0;
        this.monitors.providers = 0;
        this.monitors.available_layers = 0;
        this.monitors.retained_records = 0;
        let zoneSnapshot: Readonly<WorldLayerSnapshot> | null = null;
        let proxyCount = 0;
        const morphProvider = this._sources.morphSurface;
        const morphMap = morphProvider?.getMorphMeshMapProjectionSnapshot() ?? null;
        const canProjectGroundRecords = morphProvider != null
            && morphMap?.available === true
            && (morphMap.enabled || this.config.show_disabled_layers);

        this._sources.registry.forEach((provider, snapshot) => {
            this.monitors.providers++;
            if (snapshot.available) this.monitors.available_layers++;
            if (!this._matchesLayer(snapshot.ownerId)) return;
            if (!snapshot.available || (!snapshot.enabled && !this.config.show_disabled_layers)) return;
            this.monitors.retained_records += snapshot.counts.retainedRecords;
            if (!zoneSnapshot || snapshot.ownerId === "morph_mesh" && snapshot.layerId === "surface") {
                zoneSnapshot = snapshot;
            }
            if (!this.config.show_records || !provider.forEachWorldLayerRecord) return;
            const projectTreeGround = canProjectGroundRecords
                && snapshot.ownerId === "world_visual_lab_trees"
                && snapshot.layerId === "ground";
            provider.forEachWorldLayerRecord(record => {
                if (proxyCount >= this.config.record_limit) return;
                if (record.phase === "hidden") return;
                const tier = this._normalizeTier(record.tier);
                const index = counts[tier];
                if (index >= this._recordCapacity) return;
                const presence = Math.max(0.04, Math.min(1, record.presenceRender));
                let centerY = record.centerY;
                if (
                    projectTreeGround
                    && morphProvider!.sampleMorphMeshMapPoint(
                        record.centerX,
                        record.centerZ,
                        this._surfaceSample,
                    )
                ) {
                    // Tree records publish their chunk center on the layout plane.
                    // The map-only proxy follows the same cheap Morph height sample
                    // as the surface projection; production tree transforms remain
                    // owned by WorldVisualLab and are never changed here.
                    centerY = morphMap!.centerWorld.y
                        + (this._surfaceSample.worldY - morphMap!.centerWorld.y)
                            * this.config.height_exaggeration
                        + 0.012;
                }
                this._position.set(record.centerX, centerY, record.centerZ);
                this._scale.set(
                    Math.max(0.02, record.halfX * 2 * presence),
                    Math.max(0.02, record.halfY * 2 * presence),
                    Math.max(0.02, record.halfZ * 2 * presence),
                );
                this._matrix.compose(this._position, this._identityRotation, this._scale);
                this._recordMeshes[tier].setMatrixAt(index, this._matrix);
                counts[tier]++;
                proxyCount++;
            });
        });

        let shown = 0;
        TIER_ORDER.forEach(tier => {
            const mesh = this._recordMeshes[tier];
            mesh.count = Math.min(counts[tier], this._recordCapacity);
            mesh.instanceMatrix.needsUpdate = true;
            shown += mesh.count;
        });
        this.monitors.shown_records = shown;
        this._syncZones(zoneSnapshot);
    }

    private _syncZones(snapshot: Readonly<WorldLayerSnapshot> | null) {
        if (!this.config.show_zones || !snapshot?.windows || !snapshot.focusWorld || !snapshot.cellSize) {
            this._zones.visible = false;
            return;
        }
        this._zones.visible = true;
        const stateKey = [
            snapshot.ownerId,
            snapshot.layerId,
            snapshot.focusCell?.x,
            snapshot.focusCell?.y,
            snapshot.focusCell?.z,
            snapshot.focusWorld.x.toFixed(4),
            snapshot.focusWorld.y.toFixed(4),
            snapshot.focusWorld.z.toFixed(4),
            snapshot.cellSize.x.toFixed(4),
            snapshot.windows.near?.xz,
            snapshot.windows.mid?.xz,
            snapshot.windows.far?.xz,
            snapshot.windows.preload?.xz,
        ].join("|");
        if (stateKey === this._zoneStateKey) return;
        this._zoneStateKey = stateKey;
        const y = snapshot.focusWorld.y + Math.max(0.02, snapshot.cellSize.y * 0.02);
        let vertexOffset = 0;
        vertexOffset = this._writeZoneWindow(snapshot.windows.preload, this._tierColors.preload, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        vertexOffset = this._writeZoneWindow(snapshot.windows.far, this._tierColors.far, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        vertexOffset = this._writeZoneWindow(snapshot.windows.mid, this._tierColors.mid, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        vertexOffset = this._writeZoneWindow(snapshot.windows.near, this._tierColors.near, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        this._zones.geometry.setDrawRange(0, vertexOffset);
        this._zonePositionAttribute.needsUpdate = true;
        this._zoneColorAttribute.needsUpdate = true;
    }

    private _syncHero() {
        if (!this.config.show_hero) {
            this._heroProxy.visible = false;
            this._heroVectors.visible = false;
            return;
        }
        const snapshot = this._sources.hero?.getMapActorSnapshot();
        const visible = snapshot?.active === true;
        this._heroProxy.visible = visible;
        this._heroVectors.visible = visible;
        if (!snapshot || !visible) return;
        this._heroProxy.position.copy(snapshot.boundsCenter);
        this._heroProxy.quaternion.copy(snapshot.orientation);
        this._heroProxy.scale.set(
            Math.max(0.02, snapshot.boundsExtents.x * 2),
            Math.max(0.02, snapshot.boundsExtents.y * 2),
            Math.max(0.02, snapshot.boundsExtents.z * 2),
        );
        const origin = snapshot.position;
        const headingEnd = this._position.copy(origin).addScaledVector(
            snapshot.heading,
            Math.max(0.3, snapshot.boundsRadius * 2),
        );
        const velocityEnd = this._scale.copy(origin).addScaledVector(snapshot.velocity, 0.25);
        const positions = this._heroVectorPositions;
        positions[0] = origin.x;
        positions[1] = origin.y;
        positions[2] = origin.z;
        positions[3] = headingEnd.x;
        positions[4] = headingEnd.y;
        positions[5] = headingEnd.z;
        positions[6] = origin.x;
        positions[7] = origin.y;
        positions[8] = origin.z;
        positions[9] = velocityEnd.x;
        positions[10] = velocityEnd.y;
        positions[11] = velocityEnd.z;
        this._heroVectorPositionAttribute.needsUpdate = true;
    }

    private _writeZoneWindow(
        window: { xz: number; y: number } | null,
        color: Color,
        focusX: number,
        focusZ: number,
        cellSizeX: number,
        y: number,
        vertexOffset: number,
    ) {
        if (!window) return vertexOffset;
        const half = window.xz * cellSizeX * 0.5;
        const x0 = focusX - half;
        const x1 = focusX + half;
        const z0 = focusZ - half;
        const z1 = focusZ + half;
        vertexOffset = this._writeZoneEdge(x0, z0, x1, z0, y, color, vertexOffset);
        vertexOffset = this._writeZoneEdge(x1, z0, x1, z1, y, color, vertexOffset);
        vertexOffset = this._writeZoneEdge(x1, z1, x0, z1, y, color, vertexOffset);
        return this._writeZoneEdge(x0, z1, x0, z0, y, color, vertexOffset);
    }

    private _writeZoneEdge(
        ax: number,
        az: number,
        bx: number,
        bz: number,
        y: number,
        color: Color,
        vertexOffset: number,
    ) {
        const a = vertexOffset * 3;
        const b = a + 3;
        this._zonePositions[a] = ax;
        this._zonePositions[a + 1] = y;
        this._zonePositions[a + 2] = az;
        this._zonePositions[b] = bx;
        this._zonePositions[b + 1] = y;
        this._zonePositions[b + 2] = bz;
        this._zoneColors[a] = color.r;
        this._zoneColors[a + 1] = color.g;
        this._zoneColors[a + 2] = color.b;
        this._zoneColors[b] = color.r;
        this._zoneColors[b + 1] = color.g;
        this._zoneColors[b + 2] = color.b;
        return vertexOffset + 2;
    }

    private _ensureSurfaceGeometry(resolution: number) {
        if (this._surfaceResolution === resolution) return;
        this._surfaceResolution = resolution;
        const vertexCount = resolution * resolution;
        const positions = new Float32Array(vertexCount * 3);
        const colors = new Float32Array(vertexCount * 3);
        const indices: number[] = [];
        for (let z = 0; z < resolution - 1; z++) {
            for (let x = 0; x < resolution - 1; x++) {
                const a = z * resolution + x;
                const b = a + 1;
                const c = a + resolution;
                const d = c + 1;
                indices.push(a, c, b, b, c, d);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        geometry.setIndex(indices);
        this._surface.geometry.dispose();
        this._surface.geometry = geometry;
        this._surfaceHeights = new Float32Array(vertexCount);
        this._surfaceDensities = new Float32Array(vertexCount);
    }

    private _matchesLayer(ownerId: string) {
        return this.config.selected_layer === "all" || this.config.selected_layer === ownerId;
    }

    private _normalizeTier(tier: WorldLayerTier): keyof TierMeshMap {
        return tier === "near" || tier === "mid" || tier === "far" || tier === "preload"
            ? tier
            : "near";
    }

    private _createRecordMeshes(capacity: number): TierMeshMap {
        const create = (tier: keyof TierMeshMap) => {
            const mesh = new InstancedMesh(
                this._recordGeometry,
                new MeshBasicMaterial({
                    color: WORLD_MAP_COLORS[tier],
                    transparent: true,
                    opacity: tier === "preload" ? 0.28 : 0.4,
                    wireframe: true,
                    depthWrite: false,
                }),
                capacity,
            );
            mesh.name = `WorldMapRecords:${tier}`;
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            mesh.count = 0;
            mesh.frustumCulled = false;
            return mesh;
        };
        this._recordCapacity = capacity;
        return {
            near: create("near"),
            mid: create("mid"),
            far: create("far"),
            preload: create("preload"),
        };
    }

    private _replaceRecordMeshes(capacity: number) {
        const previous = this._recordMeshes;
        TIER_ORDER.forEach(tier => previous[tier].removeFromParent());
        this._recordMeshes = this._createRecordMeshes(capacity);
        TIER_ORDER.forEach(tier => {
            this._recordMeshes[tier].visible = this.config.show_records;
            this.add(this._recordMeshes[tier]);
            previous[tier].dispose();
            disposeMaterial(previous[tier].material);
        });
    }
}
