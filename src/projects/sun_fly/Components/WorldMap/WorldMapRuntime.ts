import {
    AxesHelper,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Color,
    DoubleSide,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    LineBasicMaterial,
    LineSegments,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    SphereGeometry,
    type Texture,
    Vector3,
} from "three";

import type { HeroMapActorSnapshot } from "../Hero/HeroMapActorSnapshot";
import type {
    MorphMeshMapProjectionSnapshot,
    MorphMeshMapProjectionProvider,
    MorphMeshMapProjectionSample,
} from "../MorphMesh/MorphMeshMapProjection";
import type { WorldLayerSnapshot, WorldLayerSnapshotProvider, WorldLayerTier } from "../WorldField/WorldLayerSnapshot";
import type { WorldLayerSnapshotRegistry } from "../WorldField/WorldLayerSnapshotRegistry";
import {
    getWorldAuthoredSchematicChannelKey,
    type WorldAuthoredSchematicChannel,
} from "../WorldField/WorldAuthoredSchematicSource";
import { WORLD_MAP_COLORS } from "./WorldMapGuiMeta";
import {
    applyWorldMapConfigInPlace,
    normalizeWorldMapConfig,
    type WorldMapConfig,
    type WorldMapConfigPatch,
} from "./WorldMapConfig";
import {
    resolveWorldMapPageMembership,
    resolveWorldMapDocumentLayout,
    type WorldMapDocumentGridSource,
    type WorldMapDocumentLayout,
    type WorldMapGridReference,
} from "./WorldMapDocument";
import { SUN_FLY_WORLD_LANDMARKS, type WorldLandmarkDescriptor } from "./WorldLandmark";
import { WorldMapMorphOverview } from "./WorldMapMorphOverview";
import { localizeWorldMapReason } from "./WorldMapRepresentationText";
import {
    WorldMapSchematicLayers,
    type WorldMapRepresentationLayerGuiEntry,
    type WorldMapSchematicLayerDescriptor,
} from "./WorldMapSchematicLayers";

export type WorldMapHeroSource = {
    getMapActorSnapshot(): Readonly<HeroMapActorSnapshot>;
};

export type WorldMapRuntimeSources = {
    registry: WorldLayerSnapshotRegistry;
    morphSurface: MorphMeshMapProjectionProvider | null;
    hero: WorldMapHeroSource | null;
    /** Preferred canonical grid source. Morph snapshot is the compatibility fallback. */
    documentGrid?: WorldMapDocumentGridSource | null;
    /** Owner snapshots + explicit real schematic consumer; no raw preview path. */
    schematicLayers?: readonly WorldMapSchematicLayerDescriptor[] | null;
    /** The same authored descriptors are shared with the future scene consumer. */
    landmarks?: readonly WorldLandmarkDescriptor[] | null;
};

export type WorldMapExternalRepresentationOwner = "morph_mesh";

type TierMeshMap = Record<"near" | "mid" | "far" | "preload", InstancedMesh>;

const TIER_ORDER: Array<keyof TierMeshMap> = ["near", "mid", "far", "preload"];
const ZONE_VERTEX_CAPACITY = TIER_ORDER.length * 8;
const LANDMARK_CAPACITY = 64;

function disposeMaterial(material: Material | Material[]) {
    if (Array.isArray(material)) {
        material.forEach(item => item.dispose());
        return;
    }
    material.dispose();
}

export class WorldMapRuntime extends Group {
    config: WorldMapConfig;
    private readonly _configListeners = new Set<() => void>();
    readonly monitors = {
        providers: 0,
        available_layers: 0,
        retained_records: 0,
        shown_records: 0,
        ring_culled: 0,
        representation_layers: 0,
        schematic_available: 0,
        schematic_shown: 0,
        schematic_edges: 0,
        schematic_vectors: 0,
        surface_samples: 0,
        surface_status: "-",
        meters_per_unit: 0,
        base_cell_size: 0,
        document_pages: 0,
        document_cells: 0,
        selected_page: "-",
        selected_page_address: "-",
        selected_page_height: "-",
        landmark_id: "-",
        landmark_archetype: "-",
        landmark_position: "-",
        landmark_aabb: "-",
        landmark_page: "-",
        landmark_membership: "-",
        document_size_x: 0,
        document_size_y: 0,
        document_size_z: 0,
    };

    private readonly _documentGrid = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({ color: 0x203849, transparent: true, opacity: 0.72 }),
    );
    private readonly _documentBounds = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({ color: 0x203849, transparent: true, opacity: 0.92 }),
    );
    private readonly _pageGrid = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({ color: 0x38627b, transparent: true, opacity: 0.94 }),
    );
    private readonly _selectedPage = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({ color: 0x58d9ff, transparent: true, opacity: 1 }),
    );
    /** Рамки страниц кольца полной детализации (page_ring) на XZ-срезе; цвет — Mid-тир. */
    private readonly _ringGrid = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({ color: WORLD_MAP_COLORS.mid, transparent: true, opacity: 0.85 }),
    );
    /**
     * Проекция активной dock-карты на 3D-карту (Overlay Stack). Текстуру и
     * мировое покрытие подаёт host через setDockOverlay; здесь только плоскость.
     */
    private readonly _dockOverlay = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide }),
    );
    private readonly _axes = new AxesHelper(1);
    /** Перекрестие hero_start из WorldRecipe; видимость включает host. */
    private readonly _heroStartMarker = new AxesHelper(1);
    private readonly _morphOverview = new WorldMapMorphOverview();
    private readonly _schematicLayers: WorldMapSchematicLayers;
    private readonly _zones: LineSegments;
    /** Runtime diagnostics use bounds ellipsoids, never authored-preview boxes. */
    private readonly _recordGeometry = new SphereGeometry(0.5, 8, 6);
    private _recordMeshes: TierMeshMap;
    private _recordCapacity = 0;
    private readonly _recordCounts = { near: 0, mid: 0, far: 0, preload: 0 };
    private readonly _landmarkGeometry = new BoxGeometry(1, 1, 1);
    private readonly _landmarkMesh = new InstancedMesh(
        this._landmarkGeometry,
        new MeshBasicMaterial({
            color: 0xffcf5a,
            transparent: true,
            opacity: 0.86,
            wireframe: true,
            depthWrite: false,
        }),
        LANDMARK_CAPACITY,
    );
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
    private _documentStateKey = "";
    private _documentLayout: WorldMapDocumentLayout | null = null;
    /**
     * Несохраняемый owner-preview. Он показывает одну schematic-проекцию и не
     * включает Map Editor, не меняет camera/input и не останавливает simulation.
     */
    private _externalRepresentationOwner: WorldMapExternalRepresentationOwner | null = null;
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
        this._documentGrid.name = "WorldMapDocumentCellGrid";
        this._documentBounds.name = "WorldMapDocumentBounds";
        this._pageGrid.name = "WorldMapDocumentPageGrid";
        this._selectedPage.name = "WorldMapSelectedPage";
        this._ringGrid.name = "WorldMapPageRingFrames";
        this._documentGrid.frustumCulled = false;
        this._documentBounds.frustumCulled = false;
        this._pageGrid.frustumCulled = false;
        this._selectedPage.frustumCulled = false;
        this._ringGrid.frustumCulled = false;
        this._axes.name = "WorldMapOrigin";
        this._heroStartMarker.name = "WorldMapHeroStartMarker";
        this._heroStartMarker.visible = false;
        this._schematicLayers = new WorldMapSchematicLayers(this._sources.schematicLayers ?? []);
        this._landmarkMesh.name = "WorldMapCanonicalLandmarks";
        this._landmarkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this._landmarkMesh.count = 0;
        this._landmarkMesh.frustumCulled = false;
        this._landmarkMesh.visible = false;
        this._dockOverlay.name = "WorldMapDockOverlay";
        this._dockOverlay.rotation.x = -Math.PI / 2;
        this._dockOverlay.frustumCulled = false;
        this._dockOverlay.visible = false;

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
        this.add(
            this._documentGrid,
            this._documentBounds,
            this._pageGrid,
            this._selectedPage,
            this._ringGrid,
            this._dockOverlay,
            this._axes,
            this._heroStartMarker,
            this._morphOverview,
            this._schematicLayers,
            this._landmarkMesh,
            this._zones,
        );
        TIER_ORDER.forEach(tier => this.add(this._recordMeshes[tier]));
        this.add(this._heroProxy, this._heroVectors);
        this.applyConfig(this.config);
    }

    setSources(sources: Partial<WorldMapRuntimeSources>) {
        if (sources.registry) this._sources.registry = sources.registry;
        if (sources.morphSurface !== undefined) this._sources.morphSurface = sources.morphSurface;
        if (sources.hero !== undefined) this._sources.hero = sources.hero;
        if (sources.documentGrid !== undefined) this._sources.documentGrid = sources.documentGrid;
        if (sources.schematicLayers !== undefined) {
            this._sources.schematicLayers = sources.schematicLayers;
            this._schematicLayers.setDescriptors(sources.schematicLayers ?? []);
        }
        if (sources.landmarks !== undefined) this._sources.landmarks = sources.landmarks;
        this.invalidate();
    }

    setExternalRepresentationRequest(ownerId: WorldMapExternalRepresentationOwner | null) {
        const next = ownerId === "morph_mesh" ? ownerId : null;
        if (this._externalRepresentationOwner === next) return;
        this._externalRepresentationOwner = next;
        this.invalidate();
    }

    hasExternalRepresentationRequest(ownerId?: WorldMapExternalRepresentationOwner) {
        return ownerId == null
            ? this._externalRepresentationOwner != null
            : this._externalRepresentationOwner === ownerId;
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    applyConfig(config: WorldMapConfigPatch | Partial<WorldMapConfig>) {
        applyWorldMapConfigInPlace(this.config, config);
        this.visible = this.config.enabled && this.config.editor.enabled;
        this._zones.visible = this.config.runtime_overlay.enabled && this.config.show_zones;
        this._documentBounds.visible = this._documentTraceVisible("bounds");
        this._documentGrid.visible = this._documentTraceVisible("base_cells");
        this._pageGrid.visible = this._documentTraceVisible("page_grid");
        this._selectedPage.visible = this._documentTraceVisible("selected_page");
        this._ringGrid.visible = this._ringFramesVisible();
        if (!this.config.show_dock_overlay || !this.config.editor.enabled) {
            this._dockOverlay.visible = false;
        }
        this._axes.visible = this._documentTraceVisible("origin");
        TIER_ORDER.forEach(tier => {
            this._recordMeshes[tier].visible = this.config.runtime_overlay.enabled
                && this.config.show_records
                && this.config.runtime_overlay[tier];
        });
        this._heroProxy.visible = this.config.show_hero;
        this._heroVectors.visible = this.config.show_hero;
        this._landmarkMesh.visible = this.config.show_landmarks;
        if (this._recordCapacity !== Math.max(1, this.config.record_limit)) {
            this._replaceRecordMeshes(Math.max(1, this.config.record_limit));
        }
        this.invalidate();
        this._configListeners.forEach(listener => listener());
    }

    invalidate() {
        this._lastRefreshAt = -Infinity;
        this._zoneStateKey = "";
        this._documentStateKey = "";
    }

    getDocumentLayout(): Readonly<WorldMapDocumentLayout> | null {
        return this._documentLayout;
    }

    update(elapsed: number) {
        this.visible = (this.config.enabled && this.config.editor.enabled)
            || this._externalRepresentationOwner != null;
        if (!this.visible) return;
        this._syncHero();
        if (elapsed - this._lastRefreshAt < this.config.refresh_interval_s) return;
        this._lastRefreshAt = elapsed;
        const morphProvider = this._sources.morphSurface;
        const morphMap = morphProvider?.getMorphMeshMapProjectionSnapshot() ?? null;
        this._syncDocumentLayout(morphMap);
        // Общие descriptors сначала вычисляют availability, channels и display slots,
        // затем отдельный Morph renderer читает slot выбранного канала в том же цикле.
        this._refreshSchematicLayers(morphProvider);
        this._refreshSurface(morphProvider, morphMap);
        this._refreshWorldLayers(morphProvider, morphMap);
        this._syncLandmarks();
    }

    dispose() {
        this._morphOverview.dispose();
        this._schematicLayers.dispose();
        this._zones.geometry.dispose();
        disposeMaterial(this._zones.material);
        this._documentGrid.geometry.dispose();
        disposeMaterial(this._documentGrid.material);
        this._documentBounds.geometry.dispose();
        disposeMaterial(this._documentBounds.material);
        this._pageGrid.geometry.dispose();
        disposeMaterial(this._pageGrid.material);
        this._selectedPage.geometry.dispose();
        disposeMaterial(this._selectedPage.material);
        this._ringGrid.geometry.dispose();
        disposeMaterial(this._ringGrid.material);
        this._dockOverlay.geometry.dispose();
        disposeMaterial(this._dockOverlay.material);
        this._axes.geometry.dispose();
        disposeMaterial(this._axes.material);
        this._heroStartMarker.geometry.dispose();
        disposeMaterial(this._heroStartMarker.material);
        this._recordGeometry.dispose();
        this._landmarkMesh.dispose();
        disposeMaterial(this._landmarkMesh.material);
        this._landmarkGeometry.dispose();
        TIER_ORDER.forEach(tier => {
            this._recordMeshes[tier].dispose();
            disposeMaterial(this._recordMeshes[tier].material);
        });
        this._heroProxy.geometry.dispose();
        disposeMaterial(this._heroProxy.material);
        this._heroVectors.geometry.dispose();
        disposeMaterial(this._heroVectors.material);
        this._configListeners.clear();
        this.clear();
    }

    private _syncDocumentLayout(map: Readonly<MorphMeshMapProjectionSnapshot> | null) {
        const reference = this._readGridReference(map);
        if (!reference) {
            this._documentLayout = null;
            this._documentStateKey = "";
            this._documentGrid.visible = false;
            this._documentBounds.visible = false;
            this._pageGrid.visible = false;
            this._selectedPage.visible = false;
            this._ringGrid.visible = false;
            this._axes.visible = false;
            this.monitors.base_cell_size = 0;
            this.monitors.document_pages = 0;
            this.monitors.document_cells = 0;
            this.monitors.selected_page = "-";
            this.monitors.selected_page_address = "-";
            this.monitors.selected_page_height = "-";
            this.monitors.document_size_x = 0;
            this.monitors.document_size_y = 0;
            this.monitors.document_size_z = 0;
            return;
        }

        const document = this.config.document;
        const stateKey = [
            reference.originWorld.x,
            reference.originWorld.y,
            reference.originWorld.z,
            reference.baseCellSize,
            document.min_cell_x,
            document.min_cell_y,
            document.min_cell_z,
            document.page_cells,
            document.page_cells_y,
            document.pages_x,
            document.pages_y,
            document.pages_z,
            document.selected_page_x,
            document.selected_page_y,
            document.selected_page_z,
            this.config.page_ring_enabled ? 1 : 0,
            this.config.page_ring,
        ].join("|");
        if (stateKey !== this._documentStateKey) {
            this._documentStateKey = stateKey;
            this._documentLayout = resolveWorldMapDocumentLayout(document, reference);
            this._rebuildDocumentLines(this._documentLayout);
        }

        const layout = this._documentLayout!;
        this._documentBounds.visible = this._documentTraceVisible("bounds");
        this._documentGrid.visible = this._documentTraceVisible("base_cells");
        this._pageGrid.visible = this._documentTraceVisible("page_grid");
        this._selectedPage.visible = this._documentTraceVisible("selected_page");
        this._ringGrid.visible = this._ringFramesVisible();
        this._axes.visible = this._documentTraceVisible("origin");
        this._axes.position.set(
            layout.reference.originWorld.x,
            layout.reference.originWorld.y,
            layout.reference.originWorld.z,
        );
        this._axes.scale.setScalar(Math.max(
            0.1,
            Math.min(layout.bounds.sizeX, layout.bounds.sizeY, layout.bounds.sizeZ) * 0.1,
        ));
        this.monitors.base_cell_size = layout.reference.baseCellSize;
        this.monitors.meters_per_unit = layout.reference.metersPerWorldUnit;
        this.monitors.document_pages = layout.pageCount;
        this.monitors.document_cells = layout.totalCellsX * layout.totalCellsY * layout.totalCellsZ;
        this.monitors.selected_page = `${layout.selectedPage.pageX}, ${layout.selectedPage.pageY}, ${layout.selectedPage.pageZ}`;
        this.monitors.selected_page_address = this.config.document_trace.enabled
            && this.config.document_trace.page_address
            ? `page ${layout.selectedPage.pageX}/${layout.selectedPage.pageY}/${layout.selectedPage.pageZ} · first cell ${layout.selectedPage.minCellX}/${layout.selectedPage.minCellY}/${layout.selectedPage.minCellZ}`
            : "hidden";
        this.monitors.selected_page_height = `${layout.selectedPage.bounds.minY.toFixed(2)} … ${layout.selectedPage.bounds.maxY.toFixed(2)} world Y`;
        this.monitors.document_size_x = layout.bounds.sizeX;
        this.monitors.document_size_y = layout.bounds.sizeY;
        this.monitors.document_size_z = layout.bounds.sizeZ;
    }

    private _readGridReference(
        map: Readonly<MorphMeshMapProjectionSnapshot> | null,
    ): WorldMapGridReference | null {
        const explicit = this._sources.documentGrid?.getWorldMapGridReference() ?? null;
        const origin = explicit?.originWorld ?? map?.gridOriginWorld;
        const baseCellSize = Number(explicit?.baseCellSize ?? map?.baseCellSize);
        const metersPerWorldUnit = Math.max(
            0.001,
            Number(explicit?.metersPerWorldUnit ?? map?.metersPerWorldUnit) || 1,
        );
        if (!origin || !Number.isFinite(baseCellSize) || baseCellSize <= 0) return null;
        if (![origin.x, origin.y, origin.z].every(Number.isFinite)) return null;
        return { originWorld: origin, baseCellSize, metersPerWorldUnit };
    }

    private _rebuildDocumentLines(layout: Readonly<WorldMapDocumentLayout>) {
        const { bounds, selectedPage, reference } = layout;
        const cellVertices: number[] = [];
        const boundsVertices: number[] = [];
        const pageVertices: number[] = [];
        const selectedVertices: number[] = [];
        const sliceY = selectedPage.bounds.centerY;
        const lift = Math.max(0.005, reference.baseCellSize * 0.001);
        const writeLine = (
            target: number[],
            ax: number,
            ay: number,
            az: number,
            bx: number,
            by: number,
            bz: number,
        ) => target.push(ax, ay, az, bx, by, bz);
        const writeRectXZ = (target: number[], box: typeof bounds, y: number) => {
            writeLine(target, box.minX, y, box.minZ, box.maxX, y, box.minZ);
            writeLine(target, box.maxX, y, box.minZ, box.maxX, y, box.maxZ);
            writeLine(target, box.maxX, y, box.maxZ, box.minX, y, box.maxZ);
            writeLine(target, box.minX, y, box.maxZ, box.minX, y, box.minZ);
        };
        const writeBox = (target: number[], box: typeof bounds, offset = 0) => {
            writeRectXZ(target, box, box.minY + offset);
            writeRectXZ(target, box, box.maxY + offset);
            writeLine(target, box.minX, box.minY + offset, box.minZ, box.minX, box.maxY + offset, box.minZ);
            writeLine(target, box.maxX, box.minY + offset, box.minZ, box.maxX, box.maxY + offset, box.minZ);
            writeLine(target, box.maxX, box.minY + offset, box.maxZ, box.maxX, box.maxY + offset, box.maxZ);
            writeLine(target, box.minX, box.minY + offset, box.maxZ, box.minX, box.maxY + offset, box.maxZ);
        };

        for (let x = 0; x <= layout.totalCellsX; x++) {
            const worldX = bounds.minX + x * reference.baseCellSize;
            writeLine(cellVertices, worldX, sliceY, bounds.minZ, worldX, sliceY, bounds.maxZ);
        }
        for (let z = 0; z <= layout.totalCellsZ; z++) {
            const worldZ = bounds.minZ + z * reference.baseCellSize;
            writeLine(cellVertices, bounds.minX, sliceY, worldZ, bounds.maxX, sliceY, worldZ);
        }
        writeBox(boundsVertices, bounds);
        for (let pageX = 0; pageX <= this.config.document.pages_x; pageX++) {
            const worldX = bounds.minX
                + pageX * this.config.document.page_cells * reference.baseCellSize;
            writeLine(pageVertices, worldX, bounds.minY, bounds.minZ, worldX, bounds.maxY, bounds.minZ);
            writeLine(pageVertices, worldX, bounds.minY, bounds.maxZ, worldX, bounds.maxY, bounds.maxZ);
            writeLine(pageVertices, worldX, bounds.minY, bounds.minZ, worldX, bounds.minY, bounds.maxZ);
            writeLine(pageVertices, worldX, bounds.maxY, bounds.minZ, worldX, bounds.maxY, bounds.maxZ);
        }
        for (let pageY = 0; pageY <= this.config.document.pages_y; pageY++) {
            const worldY = bounds.minY
                + pageY * this.config.document.page_cells_y * reference.baseCellSize;
            writeRectXZ(pageVertices, bounds, worldY);
        }
        for (let pageZ = 0; pageZ <= this.config.document.pages_z; pageZ++) {
            const worldZ = bounds.minZ
                + pageZ * this.config.document.page_cells * reference.baseCellSize;
            writeLine(pageVertices, bounds.minX, bounds.minY, worldZ, bounds.maxX, bounds.minY, worldZ);
            writeLine(pageVertices, bounds.minX, bounds.maxY, worldZ, bounds.maxX, bounds.maxY, worldZ);
            writeLine(pageVertices, bounds.minX, bounds.minY, worldZ, bounds.minX, bounds.maxY, worldZ);
            writeLine(pageVertices, bounds.maxX, bounds.minY, worldZ, bounds.maxX, bounds.maxY, worldZ);
        }
        writeBox(selectedVertices, selectedPage.bounds, lift);
        // Плотная клеточная решётка ГРАНЕЙ выбранной страницы (клетка = чанк).
        // Канон: плотная решётка только у выбранного; крайние линии совпадают
        // с рёбрами writeBox и не дублируются.
        {
            const sel = selectedPage.bounds;
            const cellsXZ = Math.max(1, this.config.document.page_cells);
            const cellsY = Math.max(1, this.config.document.page_cells_y);
            for (let i = 1; i < cellsXZ; i++) {
                const x = sel.minX + i * reference.baseCellSize;
                writeLine(selectedVertices, x, sel.minY + lift, sel.minZ, x, sel.maxY + lift, sel.minZ);
                writeLine(selectedVertices, x, sel.minY + lift, sel.maxZ, x, sel.maxY + lift, sel.maxZ);
                writeLine(selectedVertices, x, sel.minY + lift, sel.minZ, x, sel.minY + lift, sel.maxZ);
                writeLine(selectedVertices, x, sel.maxY + lift, sel.minZ, x, sel.maxY + lift, sel.maxZ);
                const z = sel.minZ + i * reference.baseCellSize;
                writeLine(selectedVertices, sel.minX, sel.minY + lift, z, sel.minX, sel.maxY + lift, z);
                writeLine(selectedVertices, sel.maxX, sel.minY + lift, z, sel.maxX, sel.maxY + lift, z);
                writeLine(selectedVertices, sel.minX, sel.minY + lift, z, sel.maxX, sel.minY + lift, z);
                writeLine(selectedVertices, sel.minX, sel.maxY + lift, z, sel.maxX, sel.maxY + lift, z);
            }
            for (let i = 1; i < cellsY; i++) {
                writeRectXZ(selectedVertices, sel, sel.minY + i * reference.baseCellSize + lift);
            }
        }

        const ringVertices: number[] = [];
        if (this.config.page_ring_enabled) {
            const document = this.config.document;
            const ring = Math.max(0, Math.floor(this.config.page_ring));
            const pageSize = document.page_cells * reference.baseCellSize;
            const selX = document.selected_page_x;
            const selZ = document.selected_page_z;
            const ringY = sliceY + lift * 0.5;
            const minPX = Math.max(0, selX - ring);
            const maxPX = Math.min(document.pages_x - 1, selX + ring);
            const minPZ = Math.max(0, selZ - ring);
            const maxPZ = Math.min(document.pages_z - 1, selZ + ring);
            for (let px = minPX; px <= maxPX; px++) {
                for (let pz = minPZ; pz <= maxPZ; pz++) {
                    if (px === selX && pz === selZ) continue;
                    const minX = bounds.minX + px * pageSize;
                    const maxX = minX + pageSize;
                    const minZ = bounds.minZ + pz * pageSize;
                    const maxZ = minZ + pageSize;
                    writeLine(ringVertices, minX, ringY, minZ, maxX, ringY, minZ);
                    writeLine(ringVertices, maxX, ringY, minZ, maxX, ringY, maxZ);
                    writeLine(ringVertices, maxX, ringY, maxZ, minX, ringY, maxZ);
                    writeLine(ringVertices, minX, ringY, maxZ, minX, ringY, minZ);
                }
            }
        }

        this._replaceLineGeometry(this._documentGrid, cellVertices);
        this._replaceLineGeometry(this._documentBounds, boundsVertices);
        this._replaceLineGeometry(this._pageGrid, pageVertices);
        this._replaceLineGeometry(this._selectedPage, selectedVertices);
        this._replaceLineGeometry(this._ringGrid, ringVertices);
    }

    private _documentTraceVisible(
        channel: Exclude<keyof WorldMapConfig["document_trace"], "enabled" | "page_address">,
    ) {
        return this.config.document_trace.enabled && this.config.document_trace[channel];
    }

    /** Рамки кольца принадлежат fixed document trace, не residency overlay. */
    private _ringFramesVisible() {
        return this.config.document_trace.enabled
            && this.config.document_trace.page_ring
            && this.config.page_ring_enabled
            && this.config.editor.enabled;
    }

    private _replaceLineGeometry(lines: LineSegments, vertices: number[]) {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        lines.geometry.dispose();
        lines.geometry = geometry;
    }

    private _refreshSurface(
        provider: MorphMeshMapProjectionProvider | null,
        map: Readonly<MorphMeshMapProjectionSnapshot> | null,
    ) {
        let morphDescriptor: WorldMapSchematicLayerDescriptor | null = null;
        for (const descriptor of this._schematicLayers.descriptors) {
            if (descriptor.groupId !== "morph") continue;
            morphDescriptor = descriptor;
            break;
        }
        const source = morphDescriptor?.source ?? null;
        const sourceSnapshot = source?.getWorldAuthoredSchematicSnapshot() ?? null;
        let channel: Readonly<WorldAuthoredSchematicChannel> | null = null;
        if (source) {
            for (const candidate of source.channels) {
                if (candidate.id !== this.config.surface_mode) continue;
                channel = candidate;
                break;
            }
        }
        const channelKey = source && channel
            ? getWorldAuthoredSchematicChannelKey(source.ownerId, source.layerId, channel.id)
            : "";
        const channelEnabled = channel != null && (
            Object.prototype.hasOwnProperty.call(this.config.schematic_channels, channelKey)
                ? this.config.schematic_channels[channelKey] !== false
                : channel.defaultEnabled
        );
        const sourceAvailable = sourceSnapshot?.available === true && channel != null;
        const sourceUnavailableReason = sourceSnapshot?.available === false
            ? localizeWorldMapReason(
                sourceSnapshot.unavailableReason,
                "Authored source MorphMesh недоступен.",
            )
            : channel == null
                ? `Authored source MorphMesh не публикует канал ${this.config.surface_mode}.`
                : "";
        const result = this._morphOverview.refresh({
            provider,
            snapshot: map,
            source,
            sourceAvailable,
            sourceUnavailableReason,
            sourceRevision: sourceSnapshot?.authoredRevision ?? "missing:morph",
            channel,
            channelEnabled,
            displayOffsetCells: source && channel
                ? this._schematicLayers.getDisplayOffsetCells(
                    source.ownerId,
                    source.layerId,
                    channel.id,
                )
                : 0,
            documentRevision: this._documentStateKey,
            layout: this._documentLayout,
            config: this.config,
            externalVisible: this._externalRepresentationOwner === "morph_mesh",
        });
        this.monitors.surface_samples = result.samples;
        this.monitors.surface_status = result.available
            ? `${this.config.surface_mode} · document + page detail`
            : result.unavailableReason;
        if (map) this.monitors.meters_per_unit = map.metersPerWorldUnit;
    }

    private _refreshWorldLayers(
        morphProvider: MorphMeshMapProjectionProvider | null,
        morphMap: Readonly<MorphMeshMapProjectionSnapshot> | null,
    ) {
        const counts = this._recordCounts;
        counts.near = counts.mid = counts.far = counts.preload = 0;
        this.monitors.providers = 0;
        this.monitors.available_layers = 0;
        this.monitors.retained_records = 0;
        const hideAllRecordPools = () => {
            TIER_ORDER.forEach(tier => {
                this._recordMeshes[tier].count = 0;
                this._recordMeshes[tier].visible = false;
            });
        };
        if (this._isExternalRepresentationOnly()) {
            this.monitors.shown_records = 0;
            this._zones.visible = false;
            hideAllRecordPools();
            return;
        }
        if (!this.config.runtime_overlay.enabled) {
            this.monitors.shown_records = 0;
            this._zones.visible = false;
            hideAllRecordPools();
            return;
        }
        // Page-ring (W2.3): полная детализация только выбранной страницы и кольца
        // соседей; дальние страницы представлены рамками сетки документа.
        const ringLayout = this.config.page_ring_enabled && this.config.editor.enabled
            ? this._documentLayout
            : null;
        let ringMinX = -Infinity;
        let ringMaxX = Infinity;
        let ringMinY = -Infinity;
        let ringMaxY = Infinity;
        let ringMinZ = -Infinity;
        let ringMaxZ = Infinity;
        if (ringLayout) {
            const page = ringLayout.selectedPage.bounds;
            const ring = Math.max(0, Math.floor(this.config.page_ring));
            ringMinX = Math.max(ringLayout.bounds.minX, page.minX - page.sizeX * ring);
            ringMaxX = Math.min(ringLayout.bounds.maxX, page.maxX + page.sizeX * ring);
            ringMinY = Math.max(ringLayout.bounds.minY, page.minY - page.sizeY * ring);
            ringMaxY = Math.min(ringLayout.bounds.maxY, page.maxY + page.sizeY * ring);
            ringMinZ = Math.max(ringLayout.bounds.minZ, page.minZ - page.sizeZ * ring);
            ringMaxZ = Math.min(ringLayout.bounds.maxZ, page.maxZ + page.sizeZ * ring);
        }
        let ringCulled = 0;
        let zoneSnapshot: Readonly<WorldLayerSnapshot> | null = null;
        let proxyCount = 0;
        const canProjectGroundRecords = morphProvider != null
            && morphMap?.available === true
            && morphMap.enabled;

        this._sources.registry.forEach((provider, snapshot) => {
            this.monitors.providers++;
            if (snapshot.available) this.monitors.available_layers++;
            if (!this._matchesLayer(snapshot.ownerId, snapshot.layerId)) return;
            // `show_disabled_layers` belongs exclusively to deterministic
            // authored/schematic layers. Live residency diagnostics never
            // resurrect a disabled production owner or its retained records.
            if (!snapshot.available || !snapshot.enabled) return;
            this.monitors.retained_records += snapshot.counts.retainedRecords;
            if (!zoneSnapshot || snapshot.ownerId === "morph_mesh" && snapshot.layerId === "surface") {
                zoneSnapshot = snapshot;
            }
            if (!this.config.show_records || !provider.forEachWorldLayerRecord) return;
            const projectTreeGround = canProjectGroundRecords
                && snapshot.ownerId === "world_visual_lab_trees"
                && snapshot.layerId === "ground";
            // Поверхностные слои живут на высоте рельефа, а не в Y-странице
            // документа: кольцо режет их только по XZ, иначе смена selected Y
            // «выключает» траву/деревья целиком.
            const ringSkipY = snapshot.spatialType === "surface_shell"
                || snapshot.spatialType === "surface_2d";
            provider.forEachWorldLayerRecord(record => {
                if (proxyCount >= this.config.record_limit) return;
                if (record.phase === "hidden") return;
                const tier = this._normalizeTier(record.tier);
                if (!this.config.runtime_overlay[tier]) return;
                // Кольцо действует только ВНУТРИ документа: дальние страницы
                // ПРИГЛУШАЮТСЯ, но не прячутся — карта всегда показывает все
                // слои (правило стадий). Записи вне документа — обычный
                // runtime-overlay вокруг камеры/героя, их кольцо не трогает.
                let ringDim = 1;
                if (ringLayout) {
                    const documentBounds = ringLayout.bounds;
                    const insideDocument = record.centerX >= documentBounds.minX
                        && record.centerX <= documentBounds.maxX
                        && record.centerY >= documentBounds.minY
                        && record.centerY <= documentBounds.maxY
                        && record.centerZ >= documentBounds.minZ
                        && record.centerZ <= documentBounds.maxZ;
                    if (insideDocument && (
                        record.centerX < ringMinX || record.centerX > ringMaxX
                        || (!ringSkipY && (record.centerY < ringMinY || record.centerY > ringMaxY))
                        || record.centerZ < ringMinZ || record.centerZ > ringMaxZ
                    )) {
                        ringCulled++;
                        ringDim = 0.18;
                    }
                }
                const index = counts[tier];
                if (index >= this._recordCapacity) return;
                const presence = Math.max(0.04, Math.min(1, record.presenceRender)) * ringDim;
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
                    const pivotY = this._documentLayout?.reference.originWorld.y
                        ?? morphMap!.gridOriginWorld.y;
                    centerY = pivotY
                        + (this._surfaceSample.worldY - pivotY)
                            * this.config.height_exaggeration
                        + 0.012;
                }
                this._position.set(record.centerX, centerY, record.centerZ);
                this._scale.set(
                    Math.max(0.02, record.halfX * 2 * presence),
                    snapshot.spatialType === "surface_2d" || snapshot.spatialType === "surface_shell"
                        ? Math.max(0.04, (snapshot.cellSize?.y ?? record.halfY * 2) * 0.08)
                        : Math.max(0.02, record.halfY * 2 * presence),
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
            mesh.visible = this.config.show_records && this.config.runtime_overlay[tier];
            mesh.instanceMatrix.needsUpdate = true;
            shown += mesh.count;
        });
        this.monitors.shown_records = shown;
        this.monitors.ring_culled = ringCulled;
        this._syncZones(zoneSnapshot);
    }

    private _syncZones(snapshot: Readonly<WorldLayerSnapshot> | null) {
        if (
            !this.config.runtime_overlay.enabled
            || !this.config.show_zones
            || !snapshot?.windows
            || !snapshot.focusWorld
            || !snapshot.cellSize
            || (snapshot.spatialType !== "surface_2d" && snapshot.spatialType !== "surface_shell")
        ) {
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
            Number(this.config.runtime_overlay.near),
            Number(this.config.runtime_overlay.mid),
            Number(this.config.runtime_overlay.far),
            Number(this.config.runtime_overlay.preload),
        ].join("|");
        if (stateKey === this._zoneStateKey) return;
        this._zoneStateKey = stateKey;
        const y = snapshot.focusWorld.y + Math.max(0.02, snapshot.cellSize.y * 0.02);
        let vertexOffset = 0;
        if (this.config.runtime_overlay.preload) {
            vertexOffset = this._writeZoneWindow(snapshot.windows.preload, this._tierColors.preload, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        }
        if (this.config.runtime_overlay.far) {
            vertexOffset = this._writeZoneWindow(snapshot.windows.far, this._tierColors.far, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        }
        if (this.config.runtime_overlay.mid) {
            vertexOffset = this._writeZoneWindow(snapshot.windows.mid, this._tierColors.mid, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        }
        if (this.config.runtime_overlay.near) {
            vertexOffset = this._writeZoneWindow(snapshot.windows.near, this._tierColors.near, snapshot.focusWorld.x, snapshot.focusWorld.z, snapshot.cellSize.x, y, vertexOffset);
        }
        this._zones.geometry.setDrawRange(0, vertexOffset);
        this._zonePositionAttribute.needsUpdate = true;
        this._zoneColorAttribute.needsUpdate = true;
    }

    /**
     * Overlay Stack: активная dock-карта на 3D-карте. Host подаёт живую
     * текстуру канваса и мировой квадрат покрытия вьюпорта dock; null или
     * выключенный канал show_dock_overlay прячут плоскость.
     */
    setDockOverlay(input: {
        texture: Texture;
        centerX: number;
        centerZ: number;
        size: number;
        opacity?: number;
    } | null) {
        const mesh = this._dockOverlay;
        const material = mesh.material as MeshBasicMaterial;
        const layout = this._documentLayout;
        const active = input != null
            && layout != null
            && this.config.show_dock_overlay
            && this.config.editor.enabled;
        if (!active) {
            mesh.visible = false;
            if (material.map) {
                material.map = null;
                material.needsUpdate = true;
            }
            return;
        }
        if (material.map !== input.texture) {
            material.map = input.texture;
            material.needsUpdate = true;
        }
        material.opacity = Math.max(0.05, Math.min(1, input.opacity ?? 0.85));
        const lift = Math.max(0.01, layout.reference.baseCellSize * 0.004);
        mesh.position.set(
            input.centerX,
            layout.selectedPage.bounds.centerY + lift * 6,
            input.centerZ,
        );
        mesh.scale.set(Math.max(0.01, input.size), Math.max(0.01, input.size), 1);
        mesh.visible = true;
    }

    private _refreshSchematicLayers(morphProvider: MorphMeshMapProjectionProvider | null) {
        const result = this._schematicLayers.refresh({
            layout: this._documentLayout,
            config: this.config,
            morphSurface: morphProvider,
        });
        this.monitors.representation_layers = result.descriptors;
        this.monitors.schematic_available = result.available;
        this.monitors.schematic_shown = result.shown;
        this.monitors.schematic_edges = result.edgeInstances;
        this.monitors.schematic_vectors = result.vectorInstances;
    }

    private _syncLandmarks() {
        const layout = this._documentLayout;
        const descriptors = this._sources.landmarks ?? SUN_FLY_WORLD_LANDMARKS;
        const active = layout != null
            && this.config.enabled
            && this.config.editor.enabled
            && this.config.editor.view !== "production"
            && this.config.show_landmarks;
        let shown = 0;
        let firstResolved = false;
        if (active && layout) {
            for (let index = 0; index < descriptors.length && shown < LANDMARK_CAPACITY; index++) {
                const descriptor = descriptors[index];
                const pointMembership = resolveWorldMapPageMembership(layout, {
                    kind: "point",
                    point: descriptor.authoredPosition,
                });
                const aabbMembership = resolveWorldMapPageMembership(layout, {
                    kind: "aabb",
                    bounds: descriptor.authoredAabb,
                });
                if (!firstResolved) {
                    firstResolved = true;
                    this.monitors.landmark_id = descriptor.id;
                    this.monitors.landmark_archetype = descriptor.archetypeId;
                    this.monitors.landmark_position = `${descriptor.authoredPosition.x}/${descriptor.authoredPosition.y}/${descriptor.authoredPosition.z}`;
                    this.monitors.landmark_aabb = `${descriptor.authoredAabb.minX}/${descriptor.authoredAabb.minY}/${descriptor.authoredAabb.minZ} … ${descriptor.authoredAabb.maxX}/${descriptor.authoredAabb.maxY}/${descriptor.authoredAabb.maxZ}`;
                    this.monitors.landmark_page = pointMembership.pages.length > 0
                        ? pointMembership.pages.map((page) => `${page.pageX}/${page.pageY}/${page.pageZ}`).join(", ")
                        : pointMembership.unavailableReason ?? "outside document";
                    this.monitors.landmark_membership = aabbMembership.pages.length > 0
                        ? `${aabbMembership.pages.length} page(s) · ${aabbMembership.fullyInsideDocument ? "inside" : "clipped"}`
                        : aabbMembership.unavailableReason ?? "outside document";
                }
                if (!aabbMembership.intersectsDocument) continue;
                const bounds = descriptor.authoredAabb;
                this._position.set(
                    (bounds.minX + bounds.maxX) * 0.5,
                    (bounds.minY + bounds.maxY) * 0.5,
                    (bounds.minZ + bounds.maxZ) * 0.5,
                );
                this._scale.set(
                    Math.max(0.02, bounds.maxX - bounds.minX),
                    Math.max(0.02, bounds.maxY - bounds.minY),
                    Math.max(0.02, bounds.maxZ - bounds.minZ),
                );
                this._matrix.compose(this._position, this._identityRotation, this._scale);
                this._landmarkMesh.setMatrixAt(shown++, this._matrix);
            }
        }
        if (!firstResolved) {
            this.monitors.landmark_id = descriptors[0]?.id ?? "-";
            this.monitors.landmark_archetype = descriptors[0]?.archetypeId ?? "-";
            this.monitors.landmark_position = descriptors[0]
                ? `${descriptors[0].authoredPosition.x}/${descriptors[0].authoredPosition.y}/${descriptors[0].authoredPosition.z}`
                : "-";
            this.monitors.landmark_aabb = descriptors[0]
                ? `${descriptors[0].authoredAabb.minX}/${descriptors[0].authoredAabb.minY}/${descriptors[0].authoredAabb.minZ} … ${descriptors[0].authoredAabb.maxX}/${descriptors[0].authoredAabb.maxY}/${descriptors[0].authoredAabb.maxZ}`
                : "-";
            this.monitors.landmark_page = layout ? "hidden" : "document unavailable";
            this.monitors.landmark_membership = layout ? "hidden" : "document unavailable";
        }
        this._landmarkMesh.count = shown;
        this._landmarkMesh.visible = shown > 0;
        this._landmarkMesh.instanceMatrix.needsUpdate = true;
    }

    private _syncHero() {
        if (this._isExternalRepresentationOnly() || !this.config.show_hero) {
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

    /** Крест старта как attach-цель TransformControls хоста; позицией владеет sync. */
    get heroStartMarkerObject() {
        return this._heroStartMarker;
    }

    /** Перекрестие стартовой позиции героя (WorldRecipe); зовёт host. */
    setHeroStartMarker(x: number, y: number, z: number, visible: boolean) {
        this._heroStartMarker.visible = visible;
        if (!visible) return;
        const pivotY = this._documentLayout?.reference.originWorld.y ?? 0;
        const cell = Number(this.monitors.base_cell_size) || 5;
        this._heroStartMarker.scale.setScalar(Math.max(1.5, cell * 1.5));
        this._heroStartMarker.position.set(
            x,
            pivotY + (y - pivotY) * this.config.height_exaggeration + 0.02,
            z,
        );
    }

    private _matchesLayer(ownerId: string, layerId: string) {
        return this.config.selected_layer === "all"
            || this.config.selected_layer === `${ownerId}/${layerId}`
            || this.config.selected_layer === ownerId;
    }

    /**
     * Owner-опции фильтра из live registry и neutral authored descriptors.
     * Ручной список запрещён; Wind и другие source-only слои тоже появляются
     * автоматически. Вызывается при построении GUI, не per-frame.
     */
    getLayerOwnerOptions(): Record<string, string> {
        const options: Record<string, string> = { All: "all" };
        const seen = new Set<string>();
        const addOption = (ownerId: string, layerId: string) => {
            if (!ownerId || !layerId) return;
            const address = `${ownerId}/${layerId}`;
            if (seen.has(address)) return;
            seen.add(address);
            const ownerLabel = ownerId
                .split("_")
                .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
                .join(" ");
            const layerLabel = layerId
                .split("_")
                .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
                .join(" ");
            options[`${ownerLabel} · ${layerLabel}`] = address;
        };
        this._sources.registry.forEach((_provider, snapshot) => {
            addOption(snapshot.ownerId, snapshot.layerId);
        });
        for (const descriptor of this._schematicLayers.descriptors) {
            addOption(descriptor.source.ownerId, descriptor.source.layerId);
        }
        return options;
    }

    getRepresentationLayerGuiEntries(): readonly WorldMapRepresentationLayerGuiEntry[] {
        return this._schematicLayers.getGuiEntries();
    }

    private _isExternalRepresentationOnly() {
        const editorProjectionActive = this.config.editor.enabled
            && this.config.editor.view !== "production"
            && this.config.enabled;
        return this._externalRepresentationOwner != null && !editorProjectionActive;
    }

    private _normalizeTier(tier: WorldLayerTier): keyof TierMeshMap {
        return tier === "near" || tier === "mid" || tier === "far" || tier === "preload"
            ? tier
            : "near";
    }

    private _createShapePool(
        name: string,
        geometry: BufferGeometry,
        wireframe: boolean,
        capacity: number,
    ): TierMeshMap {
        const create = (tier: keyof TierMeshMap) => {
            const mesh = new InstancedMesh(
                geometry,
                new MeshBasicMaterial({
                    color: WORLD_MAP_COLORS[tier],
                    transparent: true,
                    opacity: wireframe
                        ? (tier === "preload" ? 0.28 : 0.4)
                        : (tier === "preload" ? 0.22 : 0.5),
                    wireframe,
                    depthWrite: false,
                }),
                capacity,
            );
            mesh.name = `WorldMap${name}:${tier}`;
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            mesh.count = 0;
            mesh.frustumCulled = false;
            return mesh;
        };
        return {
            near: create("near"),
            mid: create("mid"),
            far: create("far"),
            preload: create("preload"),
        };
    }

    private _createRecordMeshes(capacity: number): TierMeshMap {
        this._recordCapacity = capacity;
        return this._createShapePool("Records", this._recordGeometry, true, capacity);
    }

    private _replaceRecordMeshes(capacity: number) {
        const previous = this._recordMeshes;
        TIER_ORDER.forEach(tier => previous[tier].removeFromParent());
        this._recordMeshes = this._createRecordMeshes(capacity);
        TIER_ORDER.forEach(tier => {
            this._recordMeshes[tier].visible = this.config.runtime_overlay.enabled
                && this.config.show_records
                && this.config.runtime_overlay[tier];
            this.add(this._recordMeshes[tier]);
            previous[tier].dispose();
            disposeMaterial(previous[tier].material);
        });
    }
}
