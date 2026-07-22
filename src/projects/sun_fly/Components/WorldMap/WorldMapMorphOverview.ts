import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshBasicMaterial,
} from "three";

import type {
    MorphMeshMapProjectionProvider,
    MorphMeshMapProjectionSample,
    MorphMeshMapProjectionSnapshot,
} from "../MorphMesh/MorphMeshMapProjection";
import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicSource,
} from "../WorldField/WorldAuthoredSchematicSource";
import type { WorldMapConfig, WorldMapMorphOverviewMode } from "./WorldMapConfig";
import type { WorldMapBounds, WorldMapDocumentLayout } from "./WorldMapDocument";
import { localizeWorldMapReason } from "./WorldMapRepresentationText";

type SurfaceState = {
    readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
    resolution: number;
    heights: Float32Array;
    masks: Float32Array;
};

export type WorldMapMorphOverviewRefresh = {
    provider: MorphMeshMapProjectionProvider | null;
    snapshot: Readonly<MorphMeshMapProjectionSnapshot> | null;
    source: WorldAuthoredSchematicSource | null;
    sourceAvailable: boolean;
    sourceUnavailableReason: string;
    sourceRevision: string | number;
    channel: Readonly<WorldAuthoredSchematicChannel> | null;
    channelEnabled: boolean;
    displayOffsetCells: number;
    documentRevision: string;
    layout: Readonly<WorldMapDocumentLayout> | null;
    config: Readonly<WorldMapConfig>;
    externalVisible: boolean;
};

export type WorldMapMorphOverviewResult = {
    readonly samples: number;
    readonly available: boolean;
    readonly unavailableReason: string;
};

type MutableWorldMapMorphOverviewResult = {
    -readonly [Key in keyof WorldMapMorphOverviewResult]: WorldMapMorphOverviewResult[Key];
};

const createSurfaceState = (name: string, opacity: number): SurfaceState => {
    const mesh = new Mesh(
        new BufferGeometry(),
        new MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity,
            depthWrite: false,
            side: DoubleSide,
        }),
    );
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.visible = false;
    return { mesh, resolution: 0, heights: new Float32Array(0), masks: new Float32Array(0) };
};

/**
 * Two-resolution read-only view over MorphMeshMapProjectionProvider.
 * It owns only Map meshes: no Morph config, texture, material or update loop is copied.
 */
export class WorldMapMorphOverview extends Group {
    private readonly _overview: SurfaceState;
    private readonly _detail: SurfaceState;
    private readonly _sample: MorphMeshMapProjectionSample = {
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        density: 1,
    };
    private readonly _paletteLow = new Color(0x26313a);
    private readonly _paletteHigh = new Color(0x9aa7ad);
    private readonly _paletteEmpty = new Color(0x151a1e);
    private readonly _color = new Color();
    private readonly _result: MutableWorldMapMorphOverviewResult = {
        samples: 0,
        available: false,
        unavailableReason: "Map-проекция MorphMesh ещё не обновлялась.",
    };
    private _sampleCacheReady = false;
    private _sampleCacheProvider: MorphMeshMapProjectionProvider | null = null;
    private _sampleCacheSource: WorldAuthoredSchematicSource | null = null;
    private _sampleCacheChannel: Readonly<WorldAuthoredSchematicChannel> | null = null;
    private _sampleCacheDocumentRevision = "";
    private _sampleCacheSourceRevision: string | number = "";
    private _sampleCacheTopologyRevision: string | number = "";
    private _sampleCacheDensityRevision = "";
    private _sampleCacheDensityAvailable = false;
    private _sampleCacheMode: WorldMapMorphOverviewMode = "combined";
    private _sampleCacheOverviewResolution = 0;
    private _sampleCacheDetailResolution = 0;
    private _sampleCacheHeightExaggeration = 1;
    private _sampleCachePageRingEnabled = false;
    private _sampleCachePageRing = 0;
    private _sampleCacheSamples = 0;
    private _sampleCacheAvailable = false;
    private _sampleCacheDetailVisible = false;
    private _sampleCacheUnavailableReason = "";

    constructor(opacity = 0.72) {
        super();
        this.name = "WorldMapMorphOverview";
        this._overview = createSurfaceState("WorldMapMorphOverview:document", opacity * 0.76);
        this._detail = createSurfaceState("WorldMapMorphOverview:page-detail", opacity);
        this.add(this._overview.mesh, this._detail.mesh);
    }

    refresh(input: WorldMapMorphOverviewRefresh): WorldMapMorphOverviewResult {
        const { provider, snapshot, layout, config } = input;
        const mapRequested = config.enabled
            && config.editor.enabled
            && config.editor.view !== "production"
            && config.show_surface
            && input.channelEnabled;
        // Временный owner-preview намеренно не зависит от сохранённых Map D/channel,
        // но всё равно требует настоящий authored source.
        const requested = mapRequested || input.externalVisible;
        const available = requested
            && provider != null
            && input.source != null
            && input.sourceAvailable
            && snapshot?.available === true
            && layout != null
            && (snapshot.enabled || config.show_disabled_layers || input.externalVisible);
        this.position.y = layout && mapRequested
            ? layout.reference.baseCellSize * (
                config.layer_lift_cells + (config.layer_stack_enabled ? input.displayOffsetCells : 0)
            )
            : 0;
        if (!available || !provider || !snapshot || !layout) {
            this._overview.mesh.visible = false;
            this._detail.mesh.visible = false;
            this._result.samples = 0;
            this._result.available = false;
            this._result.unavailableReason = !requested
                ? config.editor.view === "production" && !input.externalVisible
                    ? "Morph Overview скрыт в Production view."
                    : !config.show_surface && !input.externalVisible
                        ? "Morph Overview скрыт локальным Map D."
                        : !input.channelEnabled && !input.externalVisible
                            ? `Канал Morph ${config.surface_mode} выключен в Map.`
                            : "Morph Overview скрыт выключенной Map-проекцией."
                : !input.sourceAvailable || !input.source
                    ? localizeWorldMapReason(
                        input.sourceUnavailableReason,
                        "Authored source MorphMesh недоступен.",
                    )
                    : localizeWorldMapReason(
                        snapshot?.unavailableReason,
                        "Map-проекция MorphMesh недоступна.",
                    );
            return this._result;
        }

        const muted = !snapshot.enabled && config.show_disabled_layers && !input.externalVisible;
        const visibilityWeight = muted ? 0.32 : 1;
        this._overview.mesh.material.opacity = config.surface_opacity * 0.76 * visibilityWeight;
        this._detail.mesh.material.opacity = config.surface_opacity * visibilityWeight;
        this._paletteLow.set(input.channel?.palette?.low ?? 0x26313a);
        this._paletteHigh.set(input.channel?.palette?.high ?? input.channel?.color ?? 0x9aa7ad);
        this._paletteEmpty.set(input.channel?.palette?.empty ?? 0x151a1e);
        if (this._matchesSampleCache(input, provider, snapshot)) {
            this._overview.mesh.visible = this._sampleCacheAvailable;
            this._detail.mesh.visible = this._sampleCacheAvailable && this._sampleCacheDetailVisible;
            this._result.samples = this._sampleCacheSamples;
            this._result.available = this._sampleCacheAvailable;
            this._result.unavailableReason = this._sampleCacheUnavailableReason;
            return this._result;
        }

        const overviewRange = this._sampleSurface({
            state: this._overview,
            provider,
            bounds: layout.bounds,
            resolution: config.surface_resolution,
            heightPivot: layout.reference.originWorld.y,
            heightExaggeration: config.height_exaggeration,
            mode: config.surface_mode,
            lift: 0,
        });
        if (overviewRange.samples <= 0) {
            this._overview.mesh.visible = false;
            this._detail.mesh.visible = false;
            this._storeSampleCache(input, provider, snapshot, 0, false, false,
                "Map-проекция MorphMesh не вернула samples документа.");
            this._result.samples = 0;
            this._result.available = false;
            this._result.unavailableReason = this._sampleCacheUnavailableReason;
            return this._result;
        }

        const detailBounds = this._resolveDetailBounds(layout, config);
        const detailRange = this._sampleSurface({
            state: this._detail,
            provider,
            bounds: detailBounds,
            resolution: config.surface_detail_resolution,
            heightPivot: layout.reference.originWorld.y,
            heightExaggeration: config.height_exaggeration,
            mode: config.surface_mode,
            lift: Math.max(0.003, layout.reference.baseCellSize * 0.0015),
            colorMinHeight: overviewRange.minHeight,
            colorMaxHeight: overviewRange.maxHeight,
        });
        this._overview.mesh.visible = true;
        this._detail.mesh.visible = detailRange.samples > 0;
        const samples = overviewRange.samples + detailRange.samples;
        const unavailableReason = snapshot.densityAvailable || config.surface_mode === "height"
            ? ""
            : "Ground Height Mask выключена; показано нейтральное значение маски.";
        this._storeSampleCache(
            input,
            provider,
            snapshot,
            samples,
            true,
            detailRange.samples > 0,
            unavailableReason,
        );
        this._result.samples = samples;
        this._result.available = true;
        this._result.unavailableReason = unavailableReason;
        return this._result;
    }

    dispose() {
        for (const state of [this._overview, this._detail]) {
            state.mesh.geometry.dispose();
            state.mesh.material.dispose();
        }
        this.clear();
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

    private _matchesSampleCache(
        input: Readonly<WorldMapMorphOverviewRefresh>,
        provider: MorphMeshMapProjectionProvider,
        snapshot: Readonly<MorphMeshMapProjectionSnapshot>,
    ) {
        const config = input.config;
        return this._sampleCacheReady
            && this._sampleCacheProvider === provider
            && this._sampleCacheSource === input.source
            && this._sampleCacheChannel === input.channel
            && this._sampleCacheDocumentRevision === input.documentRevision
            && this._sampleCacheSourceRevision === input.sourceRevision
            && this._sampleCacheTopologyRevision === snapshot.topologyRevision
            && this._sampleCacheDensityRevision === snapshot.densityRevision
            && this._sampleCacheDensityAvailable === snapshot.densityAvailable
            && this._sampleCacheMode === config.surface_mode
            && this._sampleCacheOverviewResolution === config.surface_resolution
            && this._sampleCacheDetailResolution === config.surface_detail_resolution
            && this._sampleCacheHeightExaggeration === config.height_exaggeration
            && this._sampleCachePageRingEnabled === config.page_ring_enabled
            && this._sampleCachePageRing === config.page_ring;
    }

    private _storeSampleCache(
        input: Readonly<WorldMapMorphOverviewRefresh>,
        provider: MorphMeshMapProjectionProvider,
        snapshot: Readonly<MorphMeshMapProjectionSnapshot>,
        samples: number,
        available: boolean,
        detailVisible: boolean,
        unavailableReason: string,
    ) {
        const config = input.config;
        this._sampleCacheReady = true;
        this._sampleCacheProvider = provider;
        this._sampleCacheSource = input.source;
        this._sampleCacheChannel = input.channel;
        this._sampleCacheDocumentRevision = input.documentRevision;
        this._sampleCacheSourceRevision = input.sourceRevision;
        this._sampleCacheTopologyRevision = snapshot.topologyRevision;
        this._sampleCacheDensityRevision = snapshot.densityRevision;
        this._sampleCacheDensityAvailable = snapshot.densityAvailable;
        this._sampleCacheMode = config.surface_mode;
        this._sampleCacheOverviewResolution = config.surface_resolution;
        this._sampleCacheDetailResolution = config.surface_detail_resolution;
        this._sampleCacheHeightExaggeration = config.height_exaggeration;
        this._sampleCachePageRingEnabled = config.page_ring_enabled;
        this._sampleCachePageRing = config.page_ring;
        this._sampleCacheSamples = samples;
        this._sampleCacheAvailable = available;
        this._sampleCacheDetailVisible = detailVisible;
        this._sampleCacheUnavailableReason = unavailableReason;
    }

    private _sampleSurface({
        state,
        provider,
        bounds,
        resolution,
        heightPivot,
        heightExaggeration,
        mode,
        lift,
        colorMinHeight,
        colorMaxHeight,
    }: {
        state: SurfaceState;
        provider: MorphMeshMapProjectionProvider;
        bounds: Readonly<WorldMapBounds>;
        resolution: number;
        heightPivot: number;
        heightExaggeration: number;
        mode: WorldMapMorphOverviewMode;
        lift: number;
        colorMinHeight?: number;
        colorMaxHeight?: number;
    }) {
        const safeResolution = Math.max(3, Math.round(resolution));
        this._ensureGeometry(state, safeResolution);
        let minHeight = Infinity;
        let maxHeight = -Infinity;
        let samples = 0;
        for (let z = 0; z < safeResolution; z++) {
            const tz = z / (safeResolution - 1);
            const worldZ = bounds.minZ + tz * bounds.sizeZ;
            for (let x = 0; x < safeResolution; x++) {
                const tx = x / (safeResolution - 1);
                const worldX = bounds.minX + tx * bounds.sizeX;
                const index = z * safeResolution + x;
                if (!provider.sampleMorphMeshMapPoint(worldX, worldZ, this._sample)) {
                    state.heights[index] = heightPivot;
                    state.masks[index] = 0;
                    continue;
                }
                state.heights[index] = this._sample.worldY;
                state.masks[index] = Math.max(0, Math.min(1, this._sample.density));
                minHeight = Math.min(minHeight, this._sample.worldY);
                maxHeight = Math.max(maxHeight, this._sample.worldY);
                samples++;
            }
        }
        if (samples <= 0) return { samples: 0, minHeight: heightPivot, maxHeight: heightPivot + 1 };

        const paletteMin = Number.isFinite(colorMinHeight) ? colorMinHeight! : minHeight;
        const paletteMax = Number.isFinite(colorMaxHeight) ? colorMaxHeight! : maxHeight;
        const heightSpan = Math.max(0.0001, paletteMax - paletteMin);
        const positions = state.mesh.geometry.getAttribute("position") as Float32BufferAttribute;
        const colors = state.mesh.geometry.getAttribute("color") as Float32BufferAttribute;
        for (let z = 0; z < safeResolution; z++) {
            const tz = z / (safeResolution - 1);
            const worldZ = bounds.minZ + tz * bounds.sizeZ;
            for (let x = 0; x < safeResolution; x++) {
                const tx = x / (safeResolution - 1);
                const worldX = bounds.minX + tx * bounds.sizeX;
                const index = z * safeResolution + x;
                const mask = state.masks[index];
                const heightK = Math.max(0, Math.min(1, (state.heights[index] - paletteMin) / heightSpan));
                positions.setXYZ(
                    index,
                    worldX,
                    heightPivot + (state.heights[index] - heightPivot) * heightExaggeration + lift,
                    worldZ,
                );
                if (mode === "noise_mask") {
                    this._color.copy(this._paletteLow).lerp(this._paletteHigh, mask);
                } else {
                    this._color.copy(this._paletteLow).lerp(this._paletteHigh, heightK);
                    if (mode === "combined") this._color.lerp(this._paletteEmpty, 1 - mask);
                }
                colors.setXYZ(index, this._color.r, this._color.g, this._color.b);
            }
        }
        positions.needsUpdate = true;
        colors.needsUpdate = true;
        state.mesh.geometry.computeBoundingBox();
        state.mesh.geometry.computeBoundingSphere();
        return { samples, minHeight, maxHeight };
    }

    private _ensureGeometry(state: SurfaceState, resolution: number) {
        if (state.resolution === resolution) return;
        state.resolution = resolution;
        const vertexCount = resolution * resolution;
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
        geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertexCount * 3), 3));
        geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(vertexCount * 3), 3));
        geometry.setIndex(indices);
        state.mesh.geometry.dispose();
        state.mesh.geometry = geometry;
        state.heights = new Float32Array(vertexCount);
        state.masks = new Float32Array(vertexCount);
    }
}
