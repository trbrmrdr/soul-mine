import {
    BufferAttribute,
    BufferGeometry,
    Camera,
    Color,
    DynamicDrawUsage,
    Group,
    LineBasicMaterial,
    LineSegments,
    Vector2,
    Vector3,
} from "three";

import type { WorldField } from "../WorldField/WorldField";
import {
    WORLD_WIND_DEBUG_COLORS,
    WORLD_WIND_HEIGHT_LAYER_COLORS,
    WORLD_WIND_REGION_COLORS,
    WORLD_WIND_SAMPLE_DENSITY_COLORS,
    WORLD_WIND_SAMPLE_STRENGTH_COLORS,
} from "./WorldWindGuiMeta";
import {
    WorldWindRegionSetLayout,
    type WorldWindRegionId,
    type WorldWindResolvedRegionLayout,
} from "./WorldWindRegionLayout";
import {
    createWorldWindSample,
    type WorldWindSample,
    type WorldWindSystem,
} from "./WorldWindSystem";
import { WorldWindVolumeLayout } from "./WorldWindVolumeLayout";
import { classifyWorldVolumeResidencyTier } from "./WorldVolumeGrid";

const SEGMENTS_PER_ARROW = 5;
const VERTICES_PER_SEGMENT = 2;
const VERTICES_PER_ARROW = SEGMENTS_PER_ARROW * VERTICES_PER_SEGMENT;
const EPSILON_SQ = 1e-12;

const COLOR_BASE = new Color(WORLD_WIND_DEBUG_COLORS.base);
const COLOR_GUST = new Color(WORLD_WIND_DEBUG_COLORS.gust);
const COLOR_NOISE = new Color(WORLD_WIND_DEBUG_COLORS.noise);
const COLOR_DENSITY = new Color(WORLD_WIND_DEBUG_COLORS.density);
const COLOR_RESOLVED = new Color(WORLD_WIND_DEBUG_COLORS.resolved);
const COLOR_DIFFERENCE = new Color(WORLD_WIND_DEBUG_COLORS.difference);
const COLOR_SURFACE = new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.surface);
const COLOR_AIR = new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.air);
const COLOR_CLOUD = new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.cloud);
const COLOR_REGION_GROUND = new Color(WORLD_WIND_REGION_COLORS.ground);
const COLOR_REGION_MID = new Color(WORLD_WIND_REGION_COLORS.mid);
const COLOR_REGION_SKY = new Color(WORLD_WIND_REGION_COLORS.sky);
const COLOR_RESIDENCY_NEAR = new Color(WORLD_WIND_REGION_COLORS.near);
const COLOR_RESIDENCY_MID = new Color(WORLD_WIND_REGION_COLORS.midResidency);
const COLOR_RESIDENCY_FAR = new Color(WORLD_WIND_REGION_COLORS.far);
const COLOR_RESIDENCY_PRELOAD = new Color(WORLD_WIND_REGION_COLORS.preload);
const COLOR_STRENGTH_LOW = new Color(WORLD_WIND_SAMPLE_STRENGTH_COLORS.low);
const COLOR_STRENGTH_HIGH = new Color(WORLD_WIND_SAMPLE_STRENGTH_COLORS.high);
const COLOR_DENSITY_LOW = new Color(WORLD_WIND_SAMPLE_DENSITY_COLORS.sparse);
const COLOR_DENSITY_HIGH = new Color(WORLD_WIND_SAMPLE_DENSITY_COLORS.dense);

export class WorldWindDebugRenderer extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        name: "WorldWind:DebugVectors",
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);

    private readonly _sample: WorldWindSample = createWorldWindSample();
    private readonly _sampleContext: {
        surfaceDensity01?: number;
        surfaceDistance?: number;
        cloudCenterY?: number;
        cloudHalfHeight?: number;
    } = {};
    private readonly _samplePosition = new Vector3();
    private readonly _logicalSamplePosition = new Vector3();
    private readonly _difference = new Vector3();
    private readonly _arrowDirection = new Vector3();
    private readonly _arrowEnd = new Vector3();
    private readonly _arrowBack = new Vector3();
    private readonly _arrowSide = new Vector3();
    private readonly _shaftOffsetStart = new Vector3();
    private readonly _shaftOffsetEnd = new Vector3();
    private readonly _cameraWorld = new Vector3();
    private readonly _viewDirection = new Vector3();
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _fieldXZ = new Vector2();
    private readonly _sampleCell = new Vector3();
    private readonly _semanticColor = new Color();
    private readonly _volumeLayout = new WorldWindVolumeLayout();
    private readonly _volumeAnchorWorld = new Vector3();

    private _positions = new Float32Array(0);
    private _colors = new Float32Array(0);
    private _positionAttribute: BufferAttribute | null = null;
    private _colorAttribute: BufferAttribute | null = null;
    private _layoutKey = "";
    private _vertexCursor = 0;
    private _cloudSliceHeight = Number.NaN;
    private _cloudHalfHeight = 0;

    constructor(private readonly _worldWind: WorldWindSystem) {
        super();
        this.name = "WorldWindDebugRenderer";
        this.visible = false;
        this._lines.name = "WorldWind:DebugVectorGrid";
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 33;
        this._lines.userData.bloom = false;
        this.add(this._lines);
    }

    update(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        camera: Camera | null = null,
        _deltaSeconds = 0,
        cloudSliceHeight?: number,
        cloudHalfHeight?: number,
        regionLayout?: WorldWindRegionSetLayout | null,
    ) {
        const config = this._worldWind.config;
        const debug = config.debug;
        const enabled = config.enabled
            && this._worldWind.runtime.enabled
            && debug.enabled
            && debug.vector_scale > 0.000001;

        this.visible = enabled;
        this._lines.visible = enabled;
        if (!enabled) return;
        if (Number.isFinite(cloudSliceHeight)) {
            this._cloudSliceHeight = Number(cloudSliceHeight);
        }
        if (Number.isFinite(cloudHalfHeight)) {
            this._cloudHalfHeight = Math.max(0, Number(cloudHalfHeight));
        }

        const xray = debug.scene_depth_mode === "xray";
        this._material.depthTest = !xray;
        this._lines.renderOrder = xray ? 1000 : 33;

        const gridXZ = Math.max(1, Math.floor(debug.scene_grid_xz));
        const gridY = Math.max(1, Math.floor(debug.scene_grid_y));
        const componentsPerSample = debug.source === "volume" ? 3 : 1;
        const usesRegionScope = debug.scene_scope !== "slice" && regionLayout != null;
        const scopeMultiplier = usesRegionScope ? regionLayout!.regions.length : 1;
        this._ensureLayout(gridXZ, gridY, componentsPerSample, scopeMultiplier);
        if (!this._positionAttribute || !this._colorAttribute) return;

        if (usesRegionScope && regionLayout) {
            this._renderRegionScope(
                worldField,
                anchorWorld,
                camera,
                regionLayout,
                gridXZ,
                gridY,
            );
            this._geometry.setDrawRange(0, this._vertexCursor);
            this._positionAttribute.needsUpdate = true;
            this._colorAttribute.needsUpdate = true;
            return;
        }

        this._volumeAnchorWorld.copy(anchorWorld);
        if (debug.slice === "cloud" && Number.isFinite(this._cloudSliceHeight)) {
            this._volumeAnchorWorld.y = this._cloudSliceHeight;
        } else if (debug.slice === "custom") {
            this._volumeAnchorWorld.y = debug.slice_height;
        }
        const volumeMinHeight = gridY > 1 ? debug.scene_min_height : -0.0005;
        const volumeMaxHeight = gridY > 1 ? debug.scene_max_height : 0.0005;
        this._volumeLayout.update(worldField, this._volumeAnchorWorld, {
            windowChunks: debug.scene_window_chunks,
            verticalCells: debug.scene_grid_y,
            minHeight: volumeMinHeight,
            maxHeight: volumeMaxHeight,
            heightReference: "anchor_legacy",
        });
        const chunkSize = this._volumeLayout.chunkSize;
        const windowWorld = chunkSize * debug.scene_window_chunks;
        const minHeight = debug.scene_min_height;
        const maxHeight = Math.max(minHeight, debug.scene_max_height);
        const needsExternalDensity = worldField != null
            && config.density.enabled
            && config.density.external_mode !== "ignore"
            && worldField.isGroundHeightMaskEnabled();
        const needsPhysicalDomain = config.region_grid.debug.sample_color_by === "physical_domain";
        const spacingXZ = gridXZ > 1 ? windowWorld / (gridXZ - 1) : windowWorld;
        const arrowScale = debug.vector_scale;
        const headLimit = Math.max(0.015, spacingXZ * 0.16);

        if (camera) camera.getWorldPosition(this._cameraWorld);
        else this._cameraWorld.set(anchorWorld.x, anchorWorld.y + 1, anchorWorld.z + 1);

        this._vertexCursor = 0;
        for (let layer = 0; layer < gridY; layer += 1) {
            const layer01 = gridY > 1 ? layer / (gridY - 1) : 0.5;
            for (let zIndex = 0; zIndex < gridXZ; zIndex += 1) {
                const z01 = gridXZ > 1 ? zIndex / (gridXZ - 1) : 0.5;
                const worldZ = this._volumeLayout.centerWorld.z + (z01 - 0.5) * windowWorld;
                for (let xIndex = 0; xIndex < gridXZ; xIndex += 1) {
                    const x01 = gridXZ > 1 ? xIndex / (gridXZ - 1) : 0.5;
                    const worldX = this._volumeLayout.centerWorld.x + (x01 - 0.5) * windowWorld;

                    this._samplePosition.set(worldX, anchorWorld.y, worldZ);
                    this._samplePosition.y = this._resolveSampleHeight(
                        worldField,
                        anchorWorld,
                        layer01,
                        gridY,
                        minHeight,
                        maxHeight,
                    );

                    if (worldField) {
                        worldField.worldToFieldXZ(worldX, worldZ, this._fieldXZ);
                        this._logicalSamplePosition.set(
                            this._fieldXZ.x,
                            this._samplePosition.y - worldField.origin.y,
                            this._fieldXZ.y,
                        );
                    } else {
                        this._logicalSamplePosition.copy(this._samplePosition);
                    }

                    if (needsExternalDensity && worldField) {
                        this._sampleContext.surfaceDensity01 = worldField
                            .sampleGroundHeightMaskAtField(this._fieldXZ.x, this._fieldXZ.y);
                    } else {
                        this._sampleContext.surfaceDensity01 = undefined;
                    }
                    if (worldField && (
                        needsExternalDensity
                        || config.vertical_profiles.enabled
                        || needsPhysicalDomain
                    )) {
                        this._sampleContext.surfaceDistance = this._samplePosition.y
                            - (
                                worldField.origin.y
                                + worldField.sampleHeightField(this._fieldXZ.x, this._fieldXZ.y)
                            );
                    } else {
                        this._sampleContext.surfaceDistance = undefined;
                    }
                    if (worldField && this._cloudHalfHeight > 0) {
                        this._sampleContext.cloudCenterY = this._cloudSliceHeight - worldField.origin.y;
                        this._sampleContext.cloudHalfHeight = this._cloudHalfHeight;
                    } else {
                        this._sampleContext.cloudCenterY = undefined;
                        this._sampleContext.cloudHalfHeight = undefined;
                    }

                    const sample = this._worldWind.sampleWorld(
                        this._logicalSamplePosition,
                        this._sample,
                        this._sampleContext,
                    );
                    if (!sample.enabled) continue;

                    this._writeSampleArrows(
                        sample,
                        arrowScale,
                        headLimit,
                        regionLayout ?? null,
                    );
                }
            }
        }

        this._geometry.setDrawRange(0, this._vertexCursor);
        this._positionAttribute.needsUpdate = true;
        this._colorAttribute.needsUpdate = true;
    }

    dispose() {
        this.remove(this._lines);
        this._geometry.dispose();
        this._material.dispose();
        this._positions = new Float32Array(0);
        this._colors = new Float32Array(0);
        this._positionAttribute = null;
        this._colorAttribute = null;
        this._layoutKey = "";
        this._vertexCursor = 0;
        this.visible = false;
    }

    private _resolveSampleHeight(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        layer01: number,
        gridY: number,
        minHeight: number,
        maxHeight: number,
    ) {
        const debug = this._worldWind.config.debug;
        if (gridY <= 1) {
            if (debug.slice === "ground" && worldField) {
                worldField.worldToFieldPosition(this._samplePosition, this._fieldXZ);
                return worldField.origin.y
                    + worldField.sampleHeightField(this._fieldXZ.x, this._fieldXZ.y)
                    + 0.15;
            }
            if (debug.slice === "cloud") {
                return Number.isFinite(this._cloudSliceHeight)
                    ? this._cloudSliceHeight
                    : anchorWorld.y + maxHeight;
            }
            if (debug.slice === "custom") return debug.slice_height;
            return anchorWorld.y;
        }

        const layerOffset = (layer01 - 0.5)
            * (gridY - 1)
            * this._volumeLayout.verticalCellSize;
        const relativeCellCenter = (minHeight + maxHeight) * 0.5 + layerOffset;
        if (debug.slice === "ground" && worldField) {
            worldField.worldToFieldPosition(this._samplePosition, this._fieldXZ);
            return worldField.origin.y
                + worldField.sampleHeightField(this._fieldXZ.x, this._fieldXZ.y)
                + relativeCellCenter;
        }
        // Hero/Cloud/Custom share the same snapped Y lattice as the particle
        // volume. Ground remains terrain-relative, but samples the same cell
        // centers inside the configured vertical interval.
        return this._volumeLayout.centerWorld.y + layerOffset;
    }

    private _renderRegionScope(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        camera: Camera | null,
        regionLayout: WorldWindRegionSetLayout,
        gridXZ: number,
        gridY: number,
    ) {
        const debug = this._worldWind.config.debug;
        const useResidentCells = debug.scene_scope === "resident_cells";
        const arrowScale = debug.vector_scale;
        if (camera) camera.getWorldPosition(this._cameraWorld);
        else this._cameraWorld.set(anchorWorld.x, anchorWorld.y + 1, anchorWorld.z + 1);

        this._vertexCursor = 0;
        for (let regionIndex = 0; regionIndex < regionLayout.regions.length; regionIndex += 1) {
            const region = regionLayout.regions[regionIndex];
            if (!region.enabled) continue;
            const range = useResidentCells ? region.active : region.planned;
            if (range.cellCount <= 0) continue;

            const sampleCountX = Math.max(1, Math.min(gridXZ, Math.floor(range.sizeCells.x)));
            const sampleCountY = Math.max(1, Math.min(gridY, Math.floor(range.sizeCells.y)));
            const sampleCountZ = Math.max(1, Math.min(gridXZ, Math.floor(range.sizeCells.z)));
            const spacingCells = Math.max(
                1,
                range.sizeCells.x / sampleCountX,
                range.sizeCells.z / sampleCountZ,
            );
            const headLimit = Math.max(0.015, regionLayout.cellSize * spacingCells * 0.16);

            for (let yIndex = 0; yIndex < sampleCountY; yIndex += 1) {
                const cellY = this._sampleCellIndex(
                    range.cellBounds.minY,
                    range.cellBounds.maxY,
                    yIndex,
                    sampleCountY,
                );
                for (let zIndex = 0; zIndex < sampleCountZ; zIndex += 1) {
                    const cellZ = this._sampleCellIndex(
                        range.cellBounds.minZ,
                        range.cellBounds.maxZ,
                        zIndex,
                        sampleCountZ,
                    );
                    for (let xIndex = 0; xIndex < sampleCountX; xIndex += 1) {
                        const cellX = this._sampleCellIndex(
                            range.cellBounds.minX,
                            range.cellBounds.maxX,
                            xIndex,
                            sampleCountX,
                        );
                        regionLayout.grid.cellXYZToWorld(
                            cellX,
                            cellY,
                            cellZ,
                            this._samplePosition,
                        );
                        const ownerId = this._findRegionId(
                            regionLayout,
                            cellX,
                            cellY,
                            cellZ,
                        );
                        // Overlap cells are sampled once by the same
                        // priority/stable-id owner used by the GPU pool. Without
                        // this guard the losing Region would draw a second arrow
                        // and falsely claim the same world cell in Region mode.
                        if (ownerId !== region.id) continue;
                        const sample = this._sampleAtCurrentPosition(worldField);
                        if (!sample.enabled) continue;
                        this._writeSampleArrows(
                            sample,
                            arrowScale,
                            headLimit,
                            regionLayout,
                            ownerId,
                            cellX,
                            cellY,
                            cellZ,
                        );
                    }
                }
            }
        }
    }

    private _sampleAtCurrentPosition(worldField: WorldField | null) {
        const config = this._worldWind.config;
        const needsExternalDensity = worldField != null
            && config.density.enabled
            && config.density.external_mode !== "ignore"
            && worldField.isGroundHeightMaskEnabled();
        const needsSurfaceDistance = needsExternalDensity
            || config.vertical_profiles.enabled
            || config.region_grid.debug.sample_color_by === "physical_domain";

        if (worldField) {
            worldField.worldToFieldXZ(
                this._samplePosition.x,
                this._samplePosition.z,
                this._fieldXZ,
            );
            this._logicalSamplePosition.set(
                this._fieldXZ.x,
                this._samplePosition.y - worldField.origin.y,
                this._fieldXZ.y,
            );
            this._sampleContext.surfaceDensity01 = needsExternalDensity
                ? worldField.sampleGroundHeightMaskAtField(this._fieldXZ.x, this._fieldXZ.y)
                : undefined;
            this._sampleContext.surfaceDistance = needsSurfaceDistance
                ? this._samplePosition.y - (
                    worldField.origin.y
                    + worldField.sampleHeightField(this._fieldXZ.x, this._fieldXZ.y)
                )
                : undefined;
            if (this._cloudHalfHeight > 0 && Number.isFinite(this._cloudSliceHeight)) {
                this._sampleContext.cloudCenterY = this._cloudSliceHeight - worldField.origin.y;
                this._sampleContext.cloudHalfHeight = this._cloudHalfHeight;
            } else {
                this._sampleContext.cloudCenterY = undefined;
                this._sampleContext.cloudHalfHeight = undefined;
            }
        } else {
            this._logicalSamplePosition.copy(this._samplePosition);
            this._sampleContext.surfaceDensity01 = undefined;
            this._sampleContext.surfaceDistance = undefined;
            this._sampleContext.cloudCenterY = undefined;
            this._sampleContext.cloudHalfHeight = undefined;
        }
        return this._worldWind.sampleWorld(
            this._logicalSamplePosition,
            this._sample,
            this._sampleContext,
        );
    }

    private _writeSampleArrows(
        sample: WorldWindSample,
        arrowScale: number,
        headLimit: number,
        regionLayout: WorldWindRegionSetLayout | null,
        regionId?: WorldWindRegionId,
        cellX?: number,
        cellY?: number,
        cellZ?: number,
    ) {
        const debug = this._worldWind.config.debug;
        const semanticColor = this._resolveSemanticColor(
            sample,
            regionLayout,
            regionId,
            cellX,
            cellY,
            cellZ,
        );
        // Residency has no semantic color outside the configured Preload
        // window. Hiding that arrow is more truthful than labelling it Preload.
        if (semanticColor === false) return;
        if (debug.source === "base") {
            this._writeArrow(sample.base, semanticColor ?? COLOR_BASE, arrowScale, headLimit);
        } else if (debug.source === "volume") {
            this._writeArrow(sample.gust, semanticColor ?? COLOR_GUST, arrowScale, headLimit);
            this._writeArrow(sample.noise, semanticColor ?? COLOR_NOISE, arrowScale, headLimit);
            this._writeArrow(sample.density, semanticColor ?? COLOR_DENSITY, arrowScale, headLimit);
        } else if (debug.source === "difference") {
            this._difference.copy(sample.gust)
                .add(sample.noise)
                .add(sample.density);
            this._writeArrow(
                this._difference,
                semanticColor ?? COLOR_DIFFERENCE,
                arrowScale,
                headLimit,
            );
        } else {
            this._writeArrow(sample.final, semanticColor ?? COLOR_RESOLVED, arrowScale, headLimit);
        }
    }

    private _resolveSemanticColor(
        sample: WorldWindSample,
        regionLayout: WorldWindRegionSetLayout | null,
        explicitRegionId?: WorldWindRegionId,
        explicitCellX?: number,
        explicitCellY?: number,
        explicitCellZ?: number,
    ) {
        const mode = this._worldWind.config.region_grid.debug.sample_color_by;
        if (mode === "appearance") return null;

        if (mode === "physical_domain") {
            this._semanticColor.setRGB(
                COLOR_SURFACE.r * sample.surfaceWeight
                    + COLOR_AIR.r * sample.airWeight
                    + COLOR_CLOUD.r * sample.cloudWeight,
                COLOR_SURFACE.g * sample.surfaceWeight
                    + COLOR_AIR.g * sample.airWeight
                    + COLOR_CLOUD.g * sample.cloudWeight,
                COLOR_SURFACE.b * sample.surfaceWeight
                    + COLOR_AIR.b * sample.airWeight
                    + COLOR_CLOUD.b * sample.cloudWeight,
            );
            return this._applyStrengthBrightness(this._semanticColor, sample.strength01);
        }
        if (mode === "strength") {
            return this._semanticColor
                .copy(COLOR_STRENGTH_LOW)
                .lerp(COLOR_STRENGTH_HIGH, this._clamp01(sample.strength01));
        }
        if (mode === "density") {
            this._semanticColor
                .copy(COLOR_DENSITY_LOW)
                .lerp(COLOR_DENSITY_HIGH, this._clamp01(sample.density01));
            return this._applyStrengthBrightness(this._semanticColor, sample.strength01);
        }
        if (!regionLayout) {
            this._semanticColor.copy(COLOR_RESOLVED);
            return this._applyStrengthBrightness(this._semanticColor, sample.strength01);
        }

        let cellX = explicitCellX;
        let cellY = explicitCellY;
        let cellZ = explicitCellZ;
        if (cellX == null || cellY == null || cellZ == null) {
            regionLayout.grid.worldToCell(this._samplePosition, this._sampleCell);
            cellX = this._sampleCell.x;
            cellY = this._sampleCell.y;
            cellZ = this._sampleCell.z;
        }
        if (mode === "residency") {
            let tier = classifyWorldVolumeResidencyTier(
                cellX,
                cellY,
                cellZ,
                regionLayout.residencyFocusCell,
                regionLayout.residency,
            );
            // Swept corridor может выходить за nominal Preload вокруг
            // текущего focus, но остаётся фактически resident/prepared.
            if (tier === "outside") {
                // Slice scope не имеет explicit owner, поэтому проверяем компактные
                // active bounds всех трёх fixed records без поиска/аллокаций.
                for (let regionIndex = 0; regionIndex < regionLayout.regions.length; regionIndex += 1) {
                    const region = regionLayout.regions[regionIndex];
                    if (!region.enabled || !region.hasResident) continue;
                    const bounds = region.active.cellBounds;
                    if (cellX >= bounds.minX && cellX <= bounds.maxX
                        && cellY >= bounds.minY && cellY <= bounds.maxY
                        && cellZ >= bounds.minZ && cellZ <= bounds.maxZ) {
                        tier = "preload";
                        break;
                    }
                }
            }
            if (tier === "outside") return false;
            this._semanticColor.copy(tier === "near"
                ? COLOR_RESIDENCY_NEAR
                : tier === "mid"
                    ? COLOR_RESIDENCY_MID
                    : tier === "far"
                        ? COLOR_RESIDENCY_FAR
                        : COLOR_RESIDENCY_PRELOAD);
            return this._applyStrengthBrightness(this._semanticColor, sample.strength01);
        }

        const regionId = explicitRegionId ?? this._findRegionId(
            regionLayout,
            cellX,
            cellY,
            cellZ,
        );
        this._semanticColor.copy(regionId === "ground"
            ? COLOR_REGION_GROUND
            : regionId === "sky"
                ? COLOR_REGION_SKY
                : regionId === "mid"
                    ? COLOR_REGION_MID
                    : COLOR_RESOLVED);
        return this._applyStrengthBrightness(this._semanticColor, sample.strength01);
    }

    private _findRegionId(
        regionLayout: WorldWindRegionSetLayout,
        cellX: number,
        cellY: number,
        cellZ: number,
    ): WorldWindRegionId | undefined {
        let owner: WorldWindResolvedRegionLayout | null = null;
        let ownerIndex = Number.POSITIVE_INFINITY;
        for (let index = 0; index < regionLayout.regions.length; index += 1) {
            const region = regionLayout.regions[index];
            const bounds = region.planned.cellBounds;
            if (!region.enabled
                || cellX < bounds.minX || cellX > bounds.maxX
                || cellY < bounds.minY || cellY > bounds.maxY
                || cellZ < bounds.minZ || cellZ > bounds.maxZ) continue;
            if (!owner
                || region.priority > owner.priority
                || (region.priority === owner.priority && index < ownerIndex)) {
                owner = region;
                ownerIndex = index;
            }
        }
        return owner?.id;
    }

    private _applyStrengthBrightness(color: Color, value: number) {
        return color.multiplyScalar(0.3 + this._clamp01(value) * 0.7);
    }

    private _clamp01(value: number) {
        return Math.max(0, Math.min(1, value));
    }

    private _sampleCellIndex(min: number, max: number, index: number, count: number) {
        if (count <= 1) return Math.round((min + max) * 0.5);
        return Math.round(min + (max - min) * (index / (count - 1)));
    }

    private _ensureLayout(
        gridXZ: number,
        gridY: number,
        componentsPerSample: number,
        scopeMultiplier = 1,
    ) {
        const nextKey = `${gridXZ}|${gridY}|${componentsPerSample}|${scopeMultiplier}`;
        if (nextKey === this._layoutKey && this._positionAttribute && this._colorAttribute) return;

        const sampleCount = gridXZ * gridXZ * gridY * Math.max(1, scopeMultiplier);
        const vertexCapacity = sampleCount * componentsPerSample * VERTICES_PER_ARROW;
        this._positions = new Float32Array(vertexCapacity * 3);
        this._colors = new Float32Array(vertexCapacity * 3);
        this._positionAttribute = new BufferAttribute(this._positions, 3);
        this._colorAttribute = new BufferAttribute(this._colors, 3);
        this._positionAttribute.setUsage(DynamicDrawUsage);
        this._colorAttribute.setUsage(DynamicDrawUsage);

        // Layout меняется только при изменении grid/source capacity; кадры повторно
        // заполняют те же CPU/GPU buffers без новой geometry и массивов.
        this._geometry.dispose();
        this._geometry.setAttribute("position", this._positionAttribute);
        this._geometry.setAttribute("color", this._colorAttribute);
        this._geometry.setDrawRange(0, 0);
        this._layoutKey = nextKey;
    }

    private _writeArrow(
        vector: Vector3,
        color: Color,
        scale: number,
        headLimit: number,
    ) {
        const vectorLengthSq = vector.lengthSq();
        if (vectorLengthSq <= EPSILON_SQ) return;

        this._arrowEnd.copy(this._samplePosition).addScaledVector(vector, scale);
        this._arrowDirection.copy(vector).normalize();
        const renderedLength = Math.sqrt(vectorLengthSq) * scale;
        const headLength = Math.min(renderedLength * 0.32, headLimit);
        if (headLength <= 0.000001) return;

        this._viewDirection.copy(this._cameraWorld).sub(this._arrowEnd);
        if (this._viewDirection.lengthSq() <= EPSILON_SQ) this._viewDirection.set(0, 1, 0);
        else this._viewDirection.normalize();
        this._arrowSide.crossVectors(this._arrowDirection, this._viewDirection);
        if (this._arrowSide.lengthSq() <= EPSILON_SQ) {
            this._arrowSide.crossVectors(this._arrowDirection, this._worldUp);
            if (this._arrowSide.lengthSq() <= EPSILON_SQ) this._arrowSide.set(1, 0, 0);
        }
        this._arrowSide.normalize().multiplyScalar(headLength * 0.48);
        this._arrowBack.copy(this._arrowEnd).addScaledVector(this._arrowDirection, -headLength);

        this._writeSegment(this._samplePosition, this._arrowEnd, color);
        this._shaftOffsetStart.copy(this._samplePosition).addScaledVector(this._arrowSide, 0.16);
        this._shaftOffsetEnd.copy(this._arrowEnd).addScaledVector(this._arrowSide, 0.16);
        this._writeSegment(this._shaftOffsetStart, this._shaftOffsetEnd, color);
        this._shaftOffsetStart.copy(this._samplePosition).addScaledVector(this._arrowSide, -0.16);
        this._shaftOffsetEnd.copy(this._arrowEnd).addScaledVector(this._arrowSide, -0.16);
        this._writeSegment(this._shaftOffsetStart, this._shaftOffsetEnd, color);
        this._writeSegment(
            this._arrowEnd,
            this._arrowDirection.copy(this._arrowBack).add(this._arrowSide),
            color,
        );
        this._writeSegment(
            this._arrowEnd,
            this._arrowDirection.copy(this._arrowBack).sub(this._arrowSide),
            color,
        );
    }

    private _writeSegment(start: Vector3, end: Vector3, color: Color) {
        const floatOffset = this._vertexCursor * 3;
        if (floatOffset + 5 >= this._positions.length) return;

        this._positions[floatOffset] = start.x;
        this._positions[floatOffset + 1] = start.y;
        this._positions[floatOffset + 2] = start.z;
        this._positions[floatOffset + 3] = end.x;
        this._positions[floatOffset + 4] = end.y;
        this._positions[floatOffset + 5] = end.z;

        this._colors[floatOffset] = color.r;
        this._colors[floatOffset + 1] = color.g;
        this._colors[floatOffset + 2] = color.b;
        this._colors[floatOffset + 3] = color.r;
        this._colors[floatOffset + 4] = color.g;
        this._colors[floatOffset + 5] = color.b;
        this._vertexCursor += 2;
    }
}

export default WorldWindDebugRenderer;
