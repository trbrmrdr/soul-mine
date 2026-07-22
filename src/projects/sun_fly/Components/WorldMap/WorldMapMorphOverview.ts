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
import type { WorldMapConfig, WorldMapMorphOverviewMode } from "./WorldMapConfig";
import type { WorldMapBounds, WorldMapDocumentLayout } from "./WorldMapDocument";

type SurfaceState = {
    readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
    resolution: number;
    heights: Float32Array;
    masks: Float32Array;
};

export type WorldMapMorphOverviewRefresh = {
    provider: MorphMeshMapProjectionProvider | null;
    snapshot: Readonly<MorphMeshMapProjectionSnapshot> | null;
    layout: Readonly<WorldMapDocumentLayout> | null;
    config: Readonly<WorldMapConfig>;
    externalVisible: boolean;
};

export type WorldMapMorphOverviewResult = {
    readonly samples: number;
    readonly available: boolean;
    readonly unavailableReason: string;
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
    private readonly _heightLow = new Color(0x17354f);
    private readonly _heightHigh = new Color(0x6fbf89);
    private readonly _maskLow = new Color(0x151b24);
    private readonly _maskHigh = new Color(0x8fdc9a);
    private readonly _combinedEmpty = new Color(0x17202d);
    private readonly _color = new Color();

    constructor(opacity = 0.72) {
        super();
        this.name = "WorldMapMorphOverview";
        this._overview = createSurfaceState("WorldMapMorphOverview:document", opacity * 0.76);
        this._detail = createSurfaceState("WorldMapMorphOverview:page-detail", opacity);
        this.add(this._overview.mesh, this._detail.mesh);
    }

    refresh(input: WorldMapMorphOverviewRefresh): WorldMapMorphOverviewResult {
        const { provider, snapshot, layout, config } = input;
        const requested = config.show_surface || input.externalVisible;
        const available = requested
            && provider != null
            && snapshot?.available === true
            && layout != null
            && (snapshot.enabled || config.show_disabled_layers || input.externalVisible);
        if (!available || !provider || !snapshot || !layout) {
            this._overview.mesh.visible = false;
            this._detail.mesh.visible = false;
            return {
                samples: 0,
                available: false,
                unavailableReason: !requested
                    ? "Morph overview is hidden by Map"
                    : snapshot?.unavailableReason || "MorphMesh map projection is unavailable",
            };
        }

        this._overview.mesh.material.opacity = config.surface_opacity * 0.76;
        this._detail.mesh.material.opacity = config.surface_opacity;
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
            return {
                samples: 0,
                available: false,
                unavailableReason: "MorphMesh map projection returned no document samples",
            };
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
        return {
            samples: overviewRange.samples + detailRange.samples,
            available: true,
            unavailableReason: snapshot.densityAvailable || config.surface_mode === "height"
                ? ""
                : "Ground Height Mask is disabled; the neutral mask value is shown",
        };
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
                    this._color.copy(this._maskLow).lerp(this._maskHigh, mask);
                } else {
                    this._color.copy(this._heightLow).lerp(this._heightHigh, heightK);
                    if (mode === "combined") this._color.lerp(this._combinedEmpty, 1 - mask);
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
