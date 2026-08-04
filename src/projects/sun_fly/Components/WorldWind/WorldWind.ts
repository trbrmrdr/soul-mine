import { Camera, Group, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import options from "../../options";
import type {
    DebugMapAvailability,
    DebugMapWorldOverlayContext,
    DebugMapWorldOverlayProvider,
} from "../DebugMap/DebugMapDock";
import type { WorldField } from "../WorldField/WorldField";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    ChunkLayerControl,
    type ChunkLayerField,
} from "../WorldField/ChunkLayerControl";
import {
    applyWorldWindConfigInPlace,
    createWorldWindConfig,
    type WorldWindConfig,
    type WorldWindConsumerMode,
    type WorldWindConsumerId,
    type WorldWindLegacyConfig,
    type WorldWindParticleAnchor,
    type WorldWindParticlePresentation,
    type WorldWindParticleRenderStyle,
    type WorldWindParticleShape,
    type WorldWindParticleSizeSpace,
    type WorldWindHeightReference,
    type WorldWindLayoutMode,
    type WorldWindRegionId,
    type WorldWindSceneDepthMode,
    type WorldWindVisualizationMode,
    type WorldWindVisualizationQuality,
} from "./WorldWindConfig";
import {
    createWorldWindRegionGridLegend,
    WORLD_WIND_CHUNK_REPRESENTATION_INFO,
    WORLD_WIND_CONTROL_LIMITS,
    WORLD_WIND_DEBUG_COLORS,
    WORLD_WIND_GUI,
    WORLD_WIND_HEIGHT_LAYER_COLORS,
    WORLD_WIND_HEIGHT_REFERENCE_OPTIONS,
    WORLD_WIND_REGION_COVERAGE_OPTIONS,
    WORLD_WIND_REGION_COLOR_BY_OPTIONS,
    WORLD_WIND_REGION_DEPTH_MODE_OPTIONS,
    WORLD_WIND_REGION_PROFILE_OPTIONS,
    WORLD_WIND_REGION_SAMPLE_COLOR_BY_OPTIONS,
} from "./WorldWindGuiMeta";
import {
    initWorldWindGUI,
    type WorldWindGuiHandle,
    type WorldWindGuiRegisterTarget,
} from "./WorldWindGui";
import {
    createChunkTraceEffectiveField,
} from "../WorldField/ChunkTraceDebugFields";
import {
    createChunkTraceHeroProbeField,
    type ChunkTraceHeroProbeDomain,
    type ChunkTraceHeroProbeDomainBand,
} from "../WorldField/ChunkTraceHeroProbe";
import { ChunkVolumeTraceView } from "../WorldField/ChunkVolumeTraceView";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import { WorldWindDebugRenderer } from "./WorldWindDebugRenderer";
import { WorldWindParticleRenderer } from "./WorldWindParticleRenderer";
import { WorldWindRegionTraceView } from "./WorldWindRegionTraceView";
import type { WorldWindRegionSetLayout } from "./WorldWindRegionLayout";
import { WorldWindVolumeTraceView } from "./WorldWindVolumeTraceView";
import { WorldWindVolumeLayout } from "./WorldWindVolumeLayout";
import { WorldWindChunkRepresentationAdapter } from "./WorldWindChunkRepresentation";
import { WorldWindAuthoredSchematicSource } from "./WorldWindAuthoredSchematicSource";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";
import {
    createWorldWindSample,
    WorldWindSystem,
    type WorldWindSample,
} from "./WorldWindSystem";

export const WORLD_WIND_CONFIG_KEY = SUN_FLY_STORAGE_KEYS.worldWind;

export type WorldWindQuickPatch = {
    enabled?: boolean;
    direction?: number;
    speed?: number;
    verticalSpeed?: number;
    gustEnabled?: boolean;
    gustAmount?: number;
    verticalProfilesEnabled?: boolean;
    verticalSurfaceSpeed?: number;
    verticalAirSpeed?: number;
    verticalCloudSpeed?: number;
    visualizationEnabled?: boolean;
    visualizationLayoutMode?: WorldWindLayoutMode;
    visualizationMode?: WorldWindVisualizationMode;
    visualizationPresentation?: WorldWindParticlePresentation;
    visualizationRenderStyle?: WorldWindParticleRenderStyle;
    visualizationShape?: WorldWindParticleShape;
    visualizationQuality?: WorldWindVisualizationQuality;
    visualizationCount?: number;
    visualizationParticlesPerChunk?: number;
    visualizationVerticalCells?: number;
    visualizationSizeSpace?: WorldWindParticleSizeSpace;
    visualizationSize?: number;
    visualizationWorldSize?: number;
    visualizationSizeVariation?: number;
    visualizationOpacity?: number;
    visualizationStreakLength?: number;
    visualizationLifetimeRange?: { min: number; max: number };
    visualizationSpawnSpread?: number;
    visualizationMotionScale?: number;
    visualizationEdgeFade?: number;
    visualizationHeightReference?: WorldWindHeightReference;
    visualizationAnchor?: WorldWindParticleAnchor;
    visualizationWindowChunks?: number;
    visualizationHeightRange?: { min: number; max: number };
    visualizationDensity?: number;
    visualizationIndicatorShare?: number;
    visualizationIndicatorThreshold?: number;
    visualizationLayerColorMix?: number;
    visualizationOrbLight?: number;
    visualizationOrbRim?: number;
    visualizationOrbEmission?: number;
    visualizationColorLow?: string;
    visualizationColorHigh?: string;
    regionSelected?: WorldWindRegionId;
    regionShowAll?: boolean;
    regionShowPlanned?: boolean;
    regionShowResidency?: boolean;
    regionShowOrigin?: boolean;
    regionNearWindow?: number;
    regionMidWindow?: number;
    regionFarWindow?: number;
    regionPreloadWindow?: number;
    particleConsumerMode?: WorldWindConsumerMode;
    debugEnabled?: boolean;
    debugSceneDepthMode?: WorldWindSceneDepthMode;
    debugMapDensity?: boolean;
    debugMapVectors?: boolean;
    debugMapFlowEnabled?: boolean;
    debugMapFlowSpeed?: number;
    debugMapSurface?: boolean;
    debugMapGrass?: boolean;
    debugMapCloud?: boolean;
    debugMapTrees?: boolean;
    debugDensityPoints?: number;
    debugDensitySize?: number;
    debugDensityOpacity?: number;
};

export type WorldWindResolvedState = {
    readonly velocity: Vector3;
    directionToDeg: number;
    horizontalSpeed: number;
    verticalSpeed: number;
    /** Pure world branch before consumer blend; used by response adapters. */
    worldHorizontalSpeed?: number;
};

export type WorldWindDirectionalDebugSource = {
    title: string;
    getLocal: () => {
        enabled: boolean;
        directionToDeg: number;
        speed: number;
    };
    getSampleWorldY?: (fieldX: number, fieldZ: number) => number;
    availability?: () => DebugMapAvailability;
};

type WorldWindDirectionalMapConsumerId = "surface" | "grass" | "cloud" | "trees";
type WorldWindMapFlowClock = { phase: number; elapsed: number };

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const hash01 = (x: number, z: number, salt: number) => {
    const value = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123;
    return value - Math.floor(value);
};

function degreesToVelocity(directionToDeg: number, speed: number, out: Vector3) {
    const radians = directionToDeg * DEG_TO_RAD;
    return out.set(Math.cos(radians) * speed, 0, Math.sin(radians) * speed);
}

/**
 * Canonical project owner for volumetric wind.
 *
 * The old Morph/Grass/Cloud values remain local branch inputs. This class owns
 * the shared world-space field, persistence and visualization, but never writes
 * resolved values back into those local configs.
 */
export class WorldWind extends Group {
    readonly system: WorldWindSystem;
    readonly config: WorldWindConfig;
    readonly particleRenderer: WorldWindParticleRenderer;
    readonly debugRenderer: WorldWindDebugRenderer;
    readonly chunkRepresentationProvider: WorldWindChunkRepresentationAdapter;
    readonly authoredSchematicSource: WorldWindAuthoredSchematicSource;

    private readonly _listeners = new Set<() => void>();
    private readonly _anchorWorld = new Vector3();
    // Canonical Production Focus (Hero-адрес) для Region Grid residency. Заполняется
    // adapter-ом setProductionFocus и потребляется ровно один раз за кадр в update.
    private readonly _residencyFocusWorld = new Vector3();
    private _hasResidencyFocus = false;
    // Canonical Hero focus for the owner-scoped Region Grid Hero Probe.
    private readonly _frameResidencyFocusWorld = new Vector3();
    private _frameResidencyFocusValid = false;
    private readonly _particleTraceAnchorWorld = new Vector3();
    private readonly _particleTraceLayout = new WorldWindVolumeLayout();
    private readonly _particleChunkTrace = new WorldWindVolumeTraceView("WorldWindParticleVolumeTrace");
    private readonly _particleRegionTrace = new WorldWindRegionTraceView();
    /** Actual N/M/F/P residency search window around Hero; regions stay authored. */
    private readonly _particleRegionHeroProbeTrace = new ChunkVolumeTraceView({
        name: "WorldWindRegionHeroProbe",
        opacity: 1,
        renderOrder: 38,
    });
    private readonly _regionHeroProbeDomainPool: ChunkTraceHeroProbeDomainBand[] = [
        this._createRegionHeroProbeDomainBand("ground"),
        this._createRegionHeroProbeDomainBand("mid"),
        this._createRegionHeroProbeDomainBand("sky"),
    ];
    private readonly _regionHeroProbeDomainBands: ChunkTraceHeroProbeDomainBand[] = [];
    private readonly _regionHeroProbeDomain: ChunkTraceHeroProbeDomain = {
        revision: "",
        bands: this._regionHeroProbeDomainBands,
    };
    private readonly _particleTraceLayerStyle = {
        surfaceColor: WORLD_WIND_HEIGHT_LAYER_COLORS.surface,
        airColor: WORLD_WIND_HEIGHT_LAYER_COLORS.air,
        cloudColor: WORLD_WIND_HEIGHT_LAYER_COLORS.cloud,
        surfaceHeightWorld: 0,
        surfaceFullHeight: 0,
        surfaceFadeHeight: 1,
        cloudCenterWorldY: 0,
        cloudHalfHeight: 0,
        cloudFadeHeight: 1,
    };
    private _particleChunkLayerControl: ChunkLayerControl | null = null;
    private _cloudSliceHeight = Number.NaN;
    private _cloudHalfHeight = 0;
    private _guiHandle: WorldWindGuiHandle | null = null;
    private readonly _legacySource: WorldWindLegacyConfig | null;
    private readonly _surfaceField = new Vector2();
    private readonly _logicalSamplePosition = new Vector3();
    private readonly _sampleContext: {
        surfaceDensity01?: number;
        surfaceDistance?: number;
        cloudCenterY?: number;
        cloudHalfHeight?: number;
    } = {};
    private readonly _localVelocity = new Vector3();
    private readonly _resolvedVelocity = new Vector3();
    private readonly _resolvedWorldVelocity = new Vector3();
    private readonly _resolvedState: WorldWindResolvedState = {
        velocity: this._resolvedVelocity,
        directionToDeg: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };
    private readonly _mapPosition = new Vector3();
    private readonly _mapPoint = new Vector2();
    private readonly _mapSample = createWorldWindSample();
    private readonly _mapVector = new Vector3();
    private readonly _mapVolume = new Vector3();
    private readonly _mapConsumerState: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };
    private readonly _mapFlowClocks = new Map<"world" | WorldWindDirectionalMapConsumerId, WorldWindMapFlowClock>();
    private readonly _directionalDebugSources = new Map<
        WorldWindDirectionalMapConsumerId,
        WorldWindDirectionalDebugSource
    >();
    private readonly _debugMapProvider: DebugMapWorldOverlayProvider;

    constructor(
        readonly worldField: WorldField,
        legacySource: WorldWindLegacyConfig | null = null,
    ) {
        super();
        this.name = "WorldWind";
        this._legacySource = legacySource;

        const stored = options.Get(WORLD_WIND_CONFIG_KEY, null) as Partial<WorldWindConfig> | null;
        this.system = new WorldWindSystem(stored ?? undefined, legacySource);
        this.config = this.system.config;
        this.particleRenderer = new WorldWindParticleRenderer(this.system);
        this.debugRenderer = new WorldWindDebugRenderer(this.system);
        this.authoredSchematicSource = new WorldWindAuthoredSchematicSource(this);
        this.chunkRepresentationProvider = new WorldWindChunkRepresentationAdapter({
            isOwnerEnabled: () => this.config.enabled === true,
            isParticleLayerEnabled: () => this.config.visualization.enabled === true,
            isRegionGridActive: () => this.config.visualization.layout_mode === "world_regions_v1"
                && this.particleRenderer.runtime.layout_mode === "world_regions_v1",
            isParticleConsumerActive: () => {
                const consumer = this.config.consumers.particles;
                return consumer.mode === "world"
                    || (consumer.mode === "blend" && consumer.mix > 0.0001);
            },
            isParticleOpacityVisible: () => this.config.visualization.opacity > 0.0001,
            isParticleRendererVisible: () => this.particleRenderer.visible === true,
            isTraceEnabled: () => this.config.visualization.chunk_debug_enabled === true,
            getActiveRegionCount: () => this.particleRenderer.runtime.active_regions,
            getResidentCellCount: () => this.particleRenderer.runtime.resident_region_cells,
            getVisibleCellCount: () => this.particleRenderer.runtime.visible_region_cells,
            getPackedRangeCount: () => this.particleRenderer.runtime.packed_resident_ranges,
            getActiveParticleCount: () => this.particleRenderer.runtime.active_particles,
            getPoolCapacity: () => this.particleRenderer.runtime.pool_capacity,
            getPresentation: () => this.config.visualization.presentation,
            getTopologyRevision: () => this.particleRenderer.regionLayout.topologyRevision,
        });
        this.add(
            this.particleRenderer,
            this.debugRenderer,
            this._particleChunkTrace,
            this._particleRegionTrace,
            this._particleRegionHeroProbeTrace,
        );

        // Persist migration once. Existing saves keep their values, while a new
        // save receives the legacy direction/speed as its initial Base Air.
        options.Set(WORLD_WIND_CONFIG_KEY, this.config);

        this._debugMapProvider = {
            id: "world-wind",
            title: "World Wind",
            order: 40,
            isEnabled: () => this.config.debug.map_density_enabled
                || this.config.debug.map_vectors_enabled
                || this.config.debug.map_surface_enabled
                || this.config.debug.map_grass_enabled
                || this.config.debug.map_cloud_enabled
                || this.config.debug.map_trees_enabled,
            isChannelEnabled: (channel) => this._isDebugMapChannelEnabled(channel),
            getChannelAvailability: (channel) => this._getDebugMapChannelAvailability(channel),
            getChannelCompositeKey: (channel) => this._getDebugMapChannelCompositeKey(channel),
            draw: (context) => this._drawDebugMap(context),
            legendLines: () => [
                `WW ${this.config.debug.source} · ${this.config.debug.slice} slice`,
                `Sky ${this.config.consumers.cloud.mode} · Ground ${this.config.consumers.grass.mode}/${this.config.consumers.surface.mode}`,
                `Character ${this.config.consumers.spirit.mode} · Trees ${this.config.consumers.trees.mode} · Particles ${this.config.consumers.particles.mode}`,
            ],
        };
    }

    get debugMapProvider() {
        return this._debugMapProvider;
    }

    registerDirectionalDebugSource(
        consumer: WorldWindDirectionalMapConsumerId,
        source: WorldWindDirectionalDebugSource,
    ) {
        this._directionalDebugSources.set(consumer, source);
        this._emit();
        return () => {
            if (this._directionalDebugSources.get(consumer) !== source) return;
            this._directionalDebugSources.delete(consumer);
            this._emit();
        };
    }

    /** Canonical GUI projection used only for navigation links between owners. */
    get guiHandle() {
        return this._guiHandle;
    }

    /** Canonical local `Chunks · Wind` Folder for central navigation wiring. */
    get particleChunkGuiFolder() {
        return this._guiHandle?.particleChunkFolder ?? null;
    }

    subscribeConfig(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    beginFrame(deltaSeconds: number, elapsedSeconds?: number) {
        return this.system.beginFrame(deltaSeconds, elapsedSeconds);
    }

    /**
     * Canonical Production Focus adapter (Hero residency-адрес). Ровно та же роль,
     * что у `IslandField.update(productionFocus, camera, delta)`: Hero focus выбирает
     * XYZ residency, focus cell, stable IDs и seed Region Grid. Камера остаётся
     * frustum/visibility и никогда не является residency focus.
     *
     * Adapter opt-in и не меняет существующий контракт `update(...)`: пока
     * integration pass в `Sun-FlayApp` не начнёт вызывать его перед `update(...)`,
     * residency берёт Hero-позицию из позиционного `anchorWorld` (тот же
     * `hero.posHero`). Один вызов действует ровно на один следующий кадр.
     */
    setProductionFocus(focus: ProductionFocusSnapshot | null | undefined) {
        if (focus && focus.valid) {
            this._residencyFocusWorld.copy(focus.heroWorldPosition);
            this._hasResidencyFocus = true;
        } else {
            this._hasResidencyFocus = false;
        }
    }

    update(
        anchorWorld: Vector3 | null | undefined,
        camera: Camera | null | undefined,
        deltaSeconds = 0,
        cloudSliceHeight?: number,
        cloudHalfHeight?: number,
    ) {
        if (anchorWorld) this._anchorWorld.copy(anchorWorld);
        if (Number.isFinite(cloudSliceHeight)) this._cloudSliceHeight = Number(cloudSliceHeight);
        if (Number.isFinite(cloudHalfHeight)) this._cloudHalfHeight = Math.max(0, Number(cloudHalfHeight));
        // Region Grid residency focus всегда Hero: canonical Production Focus, если он
        // задан этим кадром через setProductionFocus, иначе позиционный Hero anchor.
        // Камера (optimizationCamera) сюда не подставляется — она только frustum ниже.
        const residencyFocusWorld = this._hasResidencyFocus
            ? this._residencyFocusWorld
            : this._anchorWorld;
        // Copy for the owner-scoped debug Hero Probe; residency does not read it.
        this._frameResidencyFocusWorld.copy(residencyFocusWorld);
        this._frameResidencyFocusValid = this._hasResidencyFocus || anchorWorld != null;
        this.particleRenderer.update(
            this.worldField,
            residencyFocusWorld,
            camera,
            deltaSeconds,
            this._cloudSliceHeight,
            this._cloudHalfHeight,
        );
        this._updateParticleChunkTrace(camera);
        this.debugRenderer.update(
            this.worldField,
            residencyFocusWorld,
            camera,
            deltaSeconds,
            this._cloudSliceHeight,
            this._cloudHalfHeight,
            this.config.visualization.layout_mode === "world_regions_v1"
                ? this.particleRenderer.regionLayout
                : null,
        );
        this._particleChunkLayerControl?.refreshRepresentation();
        // Production Focus действует ровно один кадр: следующий кадр обязан задать его
        // заново либо снова падать на позиционный Hero anchor.
        this._hasResidencyFocus = false;
    }

    sampleWorld(position: Vector3, out: WorldWindSample = this.system.sample) {
        const logicalPosition = this._toLogicalFieldPosition(position);
        this._prepareSampleContext(position);
        return this.system.sampleWorld(
            logicalPosition,
            out,
            this._sampleContext,
        );
    }

    /**
     * Read-only authored sampler for fixed editor/document projections. It uses
     * the canonical WorldWindSystem but excludes procedural terrain phase and
     * WORLD_SCROLL from the queried XZ address.
     */
    sampleAuthoredWorld(position: Vector3, out: WorldWindSample = this.system.sample) {
        this.worldField.worldToAuthoredFieldXZ(position.x, position.z, this._surfaceField);
        this._logicalSamplePosition.set(
            this._surfaceField.x,
            position.y - this.worldField.origin.y,
            this._surfaceField.y,
        );
        this._prepareSampleContext(position);
        return this.system.sampleAuthoredWorld(
            this._logicalSamplePosition,
            out,
            this._sampleContext,
        );
    }

    resolveConsumer(
        consumerId: WorldWindConsumerId,
        localVelocity: Vector3,
        position: Vector3,
        out: Vector3 = this.system.consumerVelocity,
        worldOut?: Vector3,
    ) {
        const logicalPosition = this._toLogicalFieldPosition(position);
        this._prepareSampleContext(position);
        return this.system.resolveConsumer(
            consumerId,
            localVelocity,
            logicalPosition,
            out,
            this._sampleContext,
            worldOut,
        );
    }

    resolveDirectionalConsumer(
        consumerId: WorldWindConsumerId,
        localDirectionToDeg: number,
        localSpeed: number,
        position: Vector3,
        out: WorldWindResolvedState = this._resolvedState,
    ) {
        degreesToVelocity(localDirectionToDeg, Math.max(0, localSpeed), this._localVelocity);
        this.resolveConsumer(
            consumerId,
            this._localVelocity,
            position,
            out.velocity,
            this._resolvedWorldVelocity,
        );
        out.horizontalSpeed = Math.hypot(out.velocity.x, out.velocity.z);
        out.worldHorizontalSpeed = Math.hypot(
            this._resolvedWorldVelocity.x,
            this._resolvedWorldVelocity.z,
        );
        out.verticalSpeed = out.velocity.y;
        if (out.horizontalSpeed > 1e-7) {
            out.directionToDeg = Math.atan2(out.velocity.z, out.velocity.x) * RAD_TO_DEG;
        } else {
            out.directionToDeg = localDirectionToDeg;
        }
        return out;
    }

    applyQuickPatch(patch: WorldWindQuickPatch, commit = true) {
        if (patch.enabled != null) this.config.enabled = patch.enabled;
        if (patch.direction != null) this.config.base.direction_to_deg = patch.direction;
        if (patch.speed != null) this.config.base.speed = patch.speed;
        if (patch.verticalSpeed != null) this.config.base.vertical_speed = patch.verticalSpeed;
        if (patch.gustEnabled != null) this.config.gust.enabled = patch.gustEnabled;
        if (patch.gustAmount != null) this.config.gust.strength = patch.gustAmount;
        if (patch.verticalProfilesEnabled != null) {
            this.config.vertical_profiles.enabled = patch.verticalProfilesEnabled;
        }
        if (patch.verticalSurfaceSpeed != null) {
            this.config.vertical_profiles.surface.speed_multiplier = patch.verticalSurfaceSpeed;
        }
        if (patch.verticalAirSpeed != null) {
            this.config.vertical_profiles.air.speed_multiplier = patch.verticalAirSpeed;
        }
        if (patch.verticalCloudSpeed != null) {
            this.config.vertical_profiles.cloud.speed_multiplier = patch.verticalCloudSpeed;
        }
        if (patch.visualizationEnabled != null) {
            this.config.visualization.enabled = patch.visualizationEnabled;
            if (patch.visualizationEnabled) {
                if (this.config.consumers.particles.mode === "off") {
                    this.config.consumers.particles.mode = "world";
                }
            }
        }
        if (patch.visualizationLayoutMode != null) {
            this.config.visualization.layout_mode = patch.visualizationLayoutMode;
        }
        if (patch.visualizationMode != null) {
            // Compatibility for old callers: vectors are now an independent
            // Debug View, never a particle renderer mode.
            this.config.visualization.mode = "particles";
            this.config.visualization.enabled = patch.visualizationMode !== "vectors";
            this.config.debug.enabled = patch.visualizationMode !== "particles";
            if (this.config.visualization.enabled && this.config.consumers.particles.mode === "off") {
                this.config.consumers.particles.mode = "world";
            }
        }
        if (patch.visualizationPresentation != null) {
            this.config.visualization.presentation = patch.visualizationPresentation;
        }
        if (patch.visualizationRenderStyle != null) {
            this.config.visualization.render_style = patch.visualizationRenderStyle;
        }
        if (patch.visualizationShape != null) {
            this.config.visualization.shape = patch.visualizationShape;
        }
        if (patch.visualizationQuality != null) {
            this.config.visualization.quality = patch.visualizationQuality;
        }
        if (patch.visualizationCount != null) {
            this.config.visualization.count = patch.visualizationCount;
            this.config.visualization.quality = "custom";
        }
        if (patch.visualizationParticlesPerChunk != null) {
            this.config.visualization.particles_per_chunk = patch.visualizationParticlesPerChunk;
        }
        if (patch.visualizationVerticalCells != null) {
            this.config.visualization.vertical_cells = patch.visualizationVerticalCells;
        }
        if (patch.visualizationSizeSpace != null) {
            this.config.visualization.size_space = patch.visualizationSizeSpace;
        }
        if (patch.visualizationSize != null) this.config.visualization.size = patch.visualizationSize;
        if (patch.visualizationWorldSize != null) {
            this.config.visualization.world_size = patch.visualizationWorldSize;
        }
        if (patch.visualizationSizeVariation != null) {
            this.config.visualization.size_variation = patch.visualizationSizeVariation;
        }
        if (patch.visualizationOpacity != null) this.config.visualization.opacity = patch.visualizationOpacity;
        if (patch.visualizationStreakLength != null) this.config.visualization.streak_length = patch.visualizationStreakLength;
        if (patch.visualizationLifetimeRange != null) {
            this.config.visualization.lifetime_min = Math.min(
                patch.visualizationLifetimeRange.min,
                patch.visualizationLifetimeRange.max,
            );
            this.config.visualization.lifetime_max = Math.max(
                patch.visualizationLifetimeRange.min,
                patch.visualizationLifetimeRange.max,
            );
        }
        if (patch.visualizationSpawnSpread != null) {
            this.config.visualization.spawn_spread = patch.visualizationSpawnSpread;
        }
        if (patch.visualizationMotionScale != null) {
            this.config.visualization.motion_scale = patch.visualizationMotionScale;
        }
        if (patch.visualizationEdgeFade != null) {
            this.config.visualization.edge_fade = patch.visualizationEdgeFade;
        }
        if (patch.visualizationHeightReference != null) {
            this.config.visualization.height_reference = patch.visualizationHeightReference;
        }
        if (patch.visualizationAnchor != null) {
            this.config.visualization.anchor = patch.visualizationAnchor;
        }
        if (patch.visualizationWindowChunks != null) this.config.visualization.window_chunks = patch.visualizationWindowChunks;
        if (patch.visualizationHeightRange != null) {
            this.config.visualization.min_height = Math.min(patch.visualizationHeightRange.min, patch.visualizationHeightRange.max);
            this.config.visualization.max_height = Math.max(patch.visualizationHeightRange.min, patch.visualizationHeightRange.max);
        }
        if (patch.visualizationDensity != null) {
            this.config.visualization.density_response = patch.visualizationDensity;
        }
        if (patch.visualizationIndicatorShare != null) {
            this.config.visualization.indicator_share = patch.visualizationIndicatorShare;
        }
        if (patch.visualizationIndicatorThreshold != null) {
            this.config.visualization.indicator_threshold = patch.visualizationIndicatorThreshold;
        }
        if (patch.visualizationLayerColorMix != null) {
            this.config.visualization.layer_color_mix = patch.visualizationLayerColorMix;
        }
        if (patch.visualizationOrbLight != null) {
            this.config.visualization.orb_light = patch.visualizationOrbLight;
        }
        if (patch.visualizationOrbRim != null) {
            this.config.visualization.orb_rim = patch.visualizationOrbRim;
        }
        if (patch.visualizationOrbEmission != null) {
            this.config.visualization.orb_emission = patch.visualizationOrbEmission;
        }
        if (patch.visualizationColorLow != null) {
            this.config.visualization.color_low = patch.visualizationColorLow;
        }
        if (patch.visualizationColorHigh != null) {
            this.config.visualization.color_high = patch.visualizationColorHigh;
        }
        if (patch.regionSelected != null) {
            this.config.region_grid.debug.selected_region = patch.regionSelected;
        }
        if (patch.regionShowAll != null) {
            this.config.region_grid.debug.show_all_regions = patch.regionShowAll;
        }
        if (patch.regionShowPlanned != null) {
            this.config.region_grid.debug.show_planned = patch.regionShowPlanned;
        }
        if (patch.regionShowResidency != null) {
            this.config.region_grid.debug.show_residency = patch.regionShowResidency;
            this.config.region_grid.debug.show_residency_cells = patch.regionShowResidency;
        }
        if (patch.regionShowOrigin != null) {
            this.config.region_grid.debug.show_origin = patch.regionShowOrigin;
        }
        if (patch.regionNearWindow != null) {
            this.config.region_grid.residency.near_window = patch.regionNearWindow;
        }
        if (patch.regionMidWindow != null) {
            this.config.region_grid.residency.mid_window = patch.regionMidWindow;
        }
        if (patch.regionFarWindow != null) {
            this.config.region_grid.residency.far_window = patch.regionFarWindow;
        }
        if (patch.regionPreloadWindow != null) {
            this.config.region_grid.residency.preload_window = patch.regionPreloadWindow;
        }
        if (patch.particleConsumerMode != null) {
            this.config.consumers.particles.mode = patch.particleConsumerMode === "local"
                ? "off"
                : patch.particleConsumerMode;
        }
        if (patch.debugEnabled != null) this.config.debug.enabled = patch.debugEnabled;
        if (patch.debugSceneDepthMode != null) {
            this.config.debug.scene_depth_mode = patch.debugSceneDepthMode;
        }
        if (patch.debugMapDensity != null) this.config.debug.map_density_enabled = patch.debugMapDensity;
        if (patch.debugMapVectors != null) this.config.debug.map_vectors_enabled = patch.debugMapVectors;
        if (patch.debugMapFlowEnabled != null) this.config.debug.map_flow_enabled = patch.debugMapFlowEnabled;
        if (patch.debugMapFlowSpeed != null) this.config.debug.map_flow_speed = patch.debugMapFlowSpeed;
        if (patch.debugMapSurface != null) this.config.debug.map_surface_enabled = patch.debugMapSurface;
        if (patch.debugMapGrass != null) this.config.debug.map_grass_enabled = patch.debugMapGrass;
        if (patch.debugMapCloud != null) this.config.debug.map_cloud_enabled = patch.debugMapCloud;
        if (patch.debugMapTrees != null) this.config.debug.map_trees_enabled = patch.debugMapTrees;
        if (patch.debugDensityPoints != null) this.config.debug.density_points = patch.debugDensityPoints;
        if (patch.debugDensitySize != null) this.config.debug.density_size = patch.debugDensitySize;
        if (patch.debugDensityOpacity != null) this.config.debug.density_opacity = patch.debugDensityOpacity;
        this.commitConfig(commit);
    }

    resetConfig() {
        applyWorldWindConfigInPlace(
            this.config,
            createWorldWindConfig(this._legacySource),
            this._legacySource,
        );
        this.system.applyConfig(this.config, this._legacySource);
        this.system.resetIntegration();
        this.particleRenderer.commitLayout();
        options.Set(WORLD_WIND_CONFIG_KEY, this.config);
        this._guiHandle?.refresh();
        this._particleChunkLayerControl?.refresh();
        this._emit();
    }

    /** One canonical chunk-aware projection shared by Chunks and Quick Control. */
    getParticleChunkLayerControl() {
        if (this._particleChunkLayerControl) return this._particleChunkLayerControl;
        const visualization = this.config.visualization;
        const regionGrid = this.config.region_grid;
        const apply = (event?: { last?: boolean }) => this.commitConfig(event?.last !== false);
        const applyEnabled = (event?: { last?: boolean }) => {
            if (visualization.enabled && this.config.consumers.particles.mode === "off") {
                this.config.consumers.particles.mode = "world";
            }
            apply(event);
        };
        const applyResidencyTrace = (event?: { last?: boolean }) => {
            regionGrid.debug.show_residency = regionGrid.debug.show_residency_cells;
            apply(event);
        };
        const regionRecordFields: ChunkLayerField[] = [];
        (["ground", "mid", "sky"] as const).forEach((id) => {
            const title = id === "ground" ? "Ground" : id === "mid" ? "Mid" : "Sky";
            const region = regionGrid.regions[id] as unknown as Record<string, any>;
            const regionModeDisabled = () => visualization.layout_mode !== "world_regions_v1";
            const boundedDisabled = () => regionModeDisabled()
                || regionGrid.regions[id].coverage !== "bounded";
            regionRecordFields.push(
                { id: `${id}_enabled`, label: `${title} · enabled`, model: region, key: "enabled", kind: "boolean", disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_profile`, label: `${title} · profile`, model: region, key: "profile", kind: "select", options: WORLD_WIND_REGION_PROFILE_OPTIONS, disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_coverage`, label: `${title} · coverage`, model: region, key: "coverage", kind: "select", options: WORLD_WIND_REGION_COVERAGE_OPTIONS, disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_center_x`, label: `${title} · center X, cells`, model: region, key: "center_cell_x", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.center_cell_x, disabled: boundedDisabled, onChange: apply },
                { id: `${id}_center_z`, label: `${title} · center Z, cells`, model: region, key: "center_cell_z", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.center_cell_z, disabled: boundedDisabled, onChange: apply },
                { id: `${id}_size_x`, label: `${title} · size X, cells`, model: region, key: "size_cells_x", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.size_cells_x, disabled: boundedDisabled, onChange: apply },
                { id: `${id}_size_z`, label: `${title} · size Z, cells`, model: region, key: "size_cells_z", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.size_cells_z, disabled: boundedDisabled, onChange: apply },
                { id: `${id}_base_y`, label: `${title} · base Y, cells`, model: region, key: "base_cell_y", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.base_cell_y, disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_height`, label: `${title} · height, cells`, model: region, key: "height_cells", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.height_cells, disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_edge_fade`, label: `${title} · edge fade, cells`, model: region, key: "edge_fade_cells", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.edge_fade_cells, disabled: regionModeDisabled, onChange: apply },
                { id: `${id}_priority`, label: `${title} · priority`, model: region, key: "priority", ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.priority, disabled: regionModeDisabled, onChange: apply },
            );
        });
        this._particleChunkLayerControl = new ChunkLayerControl({
            id: "wind",
            title: "Wind Particles",
            tabTitle: "Wind",
            accent: WORLD_WIND_GUI.accent,
            distributionSource: "WorldField cubic grid → Ground/Mid/Sky regions → one GPU pool (Legacy Slab compatible)",
            enabled: {
                id: "enabled",
                label: "Particle Layer (Слой частиц)",
                model: visualization as unknown as Record<string, any>,
                key: "enabled",
                kind: "boolean",
                onChange: applyEnabled,
                quick: true,
            },
            info: [
                {
                    name: "world grid",
                    desc: "Размер X/Y/Z-куба всегда равен WorldField base cell size. Ground/Mid/Sky задаются целыми cell indices и не следуют за Hero/Camera по Y.",
                },
                {
                    name: "residency",
                    desc: "Near/Mid/Far/Preload — вложенные 3D-окна вокруг focus cell. Preload резервирует stable GPU identities, Far остаётся видимой границей; физическое поле от LOD не меняется.",
                },
                {
                    name: "D",
                    desc: "Показывает Ground/Mid/Sky и residency одним LineSegments draw. Trace не создаёт частицы и работает при выключенном Particle Layer.",
                },
            ],
            monitors: {
                model: this.particleRenderer.runtime as unknown as Record<string, any>,
                items: [
                    { key: "layout_mode", label: "layout" },
                    { key: "planned_regions", label: "planned regions" },
                    { key: "active_regions", label: "active regions" },
                    { key: "planned_region_cells", label: "planned region cells" },
                    { key: "resident_region_cells", label: "resident Preload cells" },
                    { key: "preload_region_cells", label: "Preload shell cells" },
                    { key: "visible_region_cells", label: "visible Far cells" },
                    { key: "sampled_resident_cells", label: "sampled resident cells" },
                    { key: "packed_resident_ranges", label: "packed ranges" },
                    { key: "cell_size", label: "world cell size", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "focus_cell_x", label: "focus cell X" },
                    { key: "focus_cell_y", label: "focus cell Y" },
                    { key: "focus_cell_z", label: "focus cell Z" },
                    { key: "residency_focus_cell_x", label: "residency focus X" },
                    { key: "residency_focus_cell_y", label: "residency focus Y" },
                    { key: "residency_focus_cell_z", label: "residency focus Z" },
                    { key: "ground_min_y", label: "Ground min Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "ground_max_y", label: "Ground max Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "mid_min_y", label: "Mid min Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "mid_max_y", label: "Mid max Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "sky_min_y", label: "Sky min Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "sky_max_y", label: "Sky max Y", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "active_cells", label: "active cells" },
                    { key: "active_volume_cells", label: "active XYZ cells" },
                    { key: "active_particles", label: "active particles" },
                    { key: "particles_per_cell", label: "particles / XZ cell", format: (value: number) => Number(value || 0).toFixed(1) },
                    { key: "particles_per_volume_cell", label: "particles / XYZ cell", format: (value: number) => Number(value || 0).toFixed(1) },
                    { key: "stable_particles_per_cell", label: "stable slots / XYZ cell" },
                    { key: "sparse_pool", label: "sparse cap fallback" },
                    { key: "sparse_step_x", label: "sparse step X" },
                    { key: "sparse_step_y", label: "sparse step Y" },
                    { key: "sparse_step_z", label: "sparse step Z" },
                    { key: "retained_region_cells", label: "retained cells" },
                    { key: "incoming_region_cells", label: "incoming cells" },
                    { key: "outgoing_region_cells", label: "outgoing cells" },
                    { key: "plane_delta_stable", label: "plane delta stable" },
                    { key: "swept_preload", label: "swept preload" },
                    { key: "hysteresis_cells", label: "hysteresis, cells", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "teleport_reset", label: "teleport reset" },
                    { key: "residency_culled_cells", label: "residency culled" },
                    { key: "frustum_culled_cells", label: "frustum culled" },
                    { key: "altitude_policy_culled_cells", label: "altitude-policy culled" },
                    { key: "surface_full_delta_y", label: "Surface full ΔY", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "surface_fade_delta_y", label: "Surface fade end ΔY", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "cloud_core_bottom_y", label: "Cloud core bottom", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "cloud_core_top_y", label: "Cloud core top", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "cloud_fade_bottom_y", label: "Cloud fade bottom", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "cloud_fade_top_y", label: "Cloud fade top", format: (value: number) => Number(value || 0).toFixed(2) },
                    { key: "quality_cap", label: "quality cap" },
                    { key: "pool_capacity", label: "pool capacity" },
                    { key: "vertical_layers", label: "Y layers" },
                    { key: "draw_calls", label: "particle draws" },
                ],
            },
            debug: {
                model: visualization as unknown as Record<string, any>,
                key: "chunk_debug_enabled",
                tooltip: "Show fixed regions and actual residency ranges without increasing particle count",
                legend: [
                    {
                        id: "wind_particle_surface_cells",
                        label: "Surface cells",
                        description: "Y slabs classified from the center-column terrain reference; particles sample terrain per point",
                        color: WORLD_WIND_HEIGHT_LAYER_COLORS.surface,
                        shape: "area",
                        visible: () => visualization.layout_mode === "legacy_slab",
                    },
                    {
                        id: "wind_particle_air_cells",
                        label: "Free Air cells",
                        description: "XYZ cells dominated by the Free Air domain",
                        color: WORLD_WIND_HEIGHT_LAYER_COLORS.air,
                        shape: "area",
                        visible: () => visualization.layout_mode === "legacy_slab",
                    },
                    {
                        id: "wind_particle_cloud_cells",
                        label: "Cloud cells",
                        description: "XYZ cells inside or near the real cloud slab",
                        color: WORLD_WIND_HEIGHT_LAYER_COLORS.cloud,
                        shape: "area",
                        visible: () => visualization.layout_mode === "legacy_slab",
                    },
                    ...createWorldWindRegionGridLegend(this.config).map((item) => {
                        const itemVisible = item.visible;
                        return {
                            ...item,
                            visible: () => visualization.layout_mode === "world_regions_v1"
                                && (itemVisible?.() ?? true),
                        };
                    }),
                ],
                onChange: () => this.commitConfig(true),
                heightOffset: {
                    id: "chunk_debug_height_offset",
                    label: "Trace Height Offset, world (Смещение высоты)",
                    model: visualization as unknown as Record<string, any>,
                    key: "chunk_debug_height_offset",
                    min: -20,
                    max: 20,
                    step: 0.05,
                    onChange: apply,
                },
                heroProbe: createChunkTraceHeroProbeField({
                    model: visualization as unknown as Record<string, any>,
                    key: "chunk_debug_hero_probe",
                    // Legacy Slab remains comparison-only.
                    disabled: () => visualization.layout_mode !== "world_regions_v1",
                    disabledReason: () => "Hero Probe действует только в Region Grid; Legacy Slab остаётся comparison-only",
                    onChange: apply,
                }),
                effective: createChunkTraceEffectiveField({
                    model: visualization as unknown as Record<string, any>,
                    key: "chunk_debug_effective_zones",
                    disabled: () => true,
                    disabledReason: () => "Окна владельца уже объёмные — зонирование выполняется в residency",
                    onChange: apply,
                }),
            },
            reset: {
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createWorldWindConfig(this._legacySource);
                    return {
                        visualization: {
                            layout_mode: defaults.visualization.layout_mode,
                            anchor: defaults.visualization.anchor,
                            height_reference: defaults.visualization.height_reference,
                            window_chunks: defaults.visualization.window_chunks,
                            vertical_cells: defaults.visualization.vertical_cells,
                            min_height: defaults.visualization.min_height,
                            max_height: defaults.visualization.max_height,
                            edge_fade: defaults.visualization.edge_fade,
                            quality: defaults.visualization.quality,
                            particles_per_chunk: defaults.visualization.particles_per_chunk,
                            count: defaults.visualization.count,
                            chunk_debug_enabled: defaults.visualization.chunk_debug_enabled,
                            chunk_debug_height_offset: defaults.visualization.chunk_debug_height_offset,
                            chunk_debug_hero_probe: defaults.visualization.chunk_debug_hero_probe,
                            chunk_debug_effective_zones: defaults.visualization.chunk_debug_effective_zones,
                            presentation: defaults.visualization.presentation,
                            indicator_share: defaults.visualization.indicator_share,
                            indicator_threshold: defaults.visualization.indicator_threshold,
                        },
                        region_grid: defaults.region_grid,
                    };
                },
                onReset: () => apply({ last: true }),
                tooltip: "Reset Wind chunk layout, quality, presentation and debug (not Production Enable)",
            },
            bands: [
                {
                    band: "near",
                    title: "Near",
                    min: 1,
                    max: 31,
                    step: 2,
                    getOuterWindow: () => regionGrid.residency.near_window,
                    setOuterWindow: value => { regionGrid.residency.near_window = value; },
                    disabled: () => visualization.layout_mode !== "world_regions_v1",
                    onChange: apply,
                },
                {
                    band: "mid",
                    title: "Mid",
                    min: 1,
                    max: 31,
                    step: 2,
                    getOuterWindow: () => regionGrid.residency.mid_window,
                    setOuterWindow: value => { regionGrid.residency.mid_window = value; },
                    disabled: () => visualization.layout_mode !== "world_regions_v1",
                    onChange: apply,
                },
                {
                    band: "far",
                    title: "Far",
                    min: 1,
                    max: 31,
                    step: 2,
                    getOuterWindow: () => regionGrid.residency.far_window,
                    setOuterWindow: value => { regionGrid.residency.far_window = value; },
                    disabled: () => visualization.layout_mode !== "world_regions_v1",
                    onChange: apply,
                },
            ],
            advancedBands: [
                {
                    band: "preload",
                    title: "Preload",
                    min: 1,
                    max: 31,
                    step: 2,
                    getInnerWindow: () => regionGrid.residency.far_window,
                    getOuterWindow: () => regionGrid.residency.preload_window,
                    setOuterWindow: value => { regionGrid.residency.preload_window = value; },
                    disabled: () => visualization.layout_mode !== "world_regions_v1",
                    onChange: apply,
                },
            ],
            representation: {
                getSnapshot: () => this.chunkRepresentationProvider.getChunkRepresentationSnapshot(),
                info: WORLD_WIND_CHUNK_REPRESENTATION_INFO,
            },
            sections: [
                {
                    id: "debug_options",
                    title: "Region Grid Trace Options (Параметры трассировки)",
                    advanced: true,
                    foldable: true,
                    reset: {
                        target: regionGrid.debug as unknown as Record<string, any>,
                        getDefaults: () => createWorldWindConfig(this._legacySource).region_grid.debug as unknown as Record<string, any>,
                        onReset: () => apply({ last: true }),
                        tooltip: "Reset Wind Region Grid trace options",
                    },
                    fields: [
                        { id: "selected_region", label: "Selected Region (Регион)", model: regionGrid.debug as unknown as Record<string, any>, key: "selected_region", kind: "select", options: { Ground: "ground", Mid: "mid", Sky: "sky" }, disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply, quick: true },
                        { id: "show_all_regions", label: "Show All Regions (Все регионы)", model: regionGrid.debug as unknown as Record<string, any>, key: "show_all_regions", kind: "boolean", disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply, quick: true },
                        { id: "show_planned", label: "Planned Bounds", model: regionGrid.debug as unknown as Record<string, any>, key: "show_planned", kind: "boolean", disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                        { id: "show_focus_cell", label: "Focus Cell", model: regionGrid.debug as unknown as Record<string, any>, key: "show_focus_cell", kind: "boolean", disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                        { id: "show_residency_cells", label: "Residency Cells", model: regionGrid.debug as unknown as Record<string, any>, key: "show_residency_cells", kind: "boolean", disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: applyResidencyTrace },
                        { id: "show_origin", label: "World Origin", model: regionGrid.debug as unknown as Record<string, any>, key: "show_origin", kind: "boolean", disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                        { id: "color_by", label: "Trace Color By", model: regionGrid.debug as unknown as Record<string, any>, key: "color_by", kind: "select", options: WORLD_WIND_REGION_COLOR_BY_OPTIONS, disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                        { id: "sample_color_by", label: "Sample Color By", model: regionGrid.debug as unknown as Record<string, any>, key: "sample_color_by", kind: "select", options: WORLD_WIND_REGION_SAMPLE_COLOR_BY_OPTIONS, disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                        { id: "depth_mode", label: "Depth Mode", model: regionGrid.debug as unknown as Record<string, any>, key: "depth_mode", kind: "select", options: WORLD_WIND_REGION_DEPTH_MODE_OPTIONS, disabled: () => visualization.layout_mode !== "world_regions_v1", onChange: apply },
                    ],
                },
                {
                    id: "region_layout",
                    title: "Distribution / Generation (Распределение / Генерация)",
                    foldable: true,
                    reset: {
                        target: regionGrid.regions as unknown as Record<string, any>,
                        getDefaults: () => createWorldWindConfig(this._legacySource).region_grid.regions as unknown as Record<string, any>,
                        onReset: () => apply({ last: true }),
                        tooltip: "Reset Ground/Mid/Sky Region Grid records",
                    },
                    // Region Grid residency-фокус — canonical Production Focus (Hero).
                    // Ручной Hero/Camera anchor больше не управляет production и здесь
                    // не показывается; он остался только в Legacy Slab · Migration ниже.
                    fields: [
                        ...regionRecordFields,
                    ],
                },
                {
                    id: "population",
                    title: "Quality (Качество)",
                    fields: [
                        {
                            id: "particles_per_chunk",
                            label: "Particles / Chunk (Частиц на чанк)",
                            model: visualization as unknown as Record<string, any>,
                            key: "particles_per_chunk",
                            min: 1,
                            max: 512,
                            step: 1,
                            onChange: apply,
                            quick: true,
                        },
                        {
                            id: "pool_cap",
                            label: "Total Pool Cap (Общий лимит)",
                            model: visualization as unknown as Record<string, any>,
                            key: "count",
                            min: 16,
                            max: 16384,
                            step: 1,
                            disabled: () => visualization.quality !== "custom",
                            onChange: apply,
                            quick: true,
                        },
                    ],
                },
                {
                    id: "residency_transition",
                    title: "Edge Transition (Переход края)",
                    fields: [
                        {
                            id: "hysteresis_cells",
                            label: "Hysteresis (Гистерезис), cells",
                            model: regionGrid.residency as unknown as Record<string, any>,
                            key: "hysteresis_cells",
                            min: 0,
                            max: 0.49,
                            step: 0.01,
                            disabled: () => visualization.layout_mode !== "world_regions_v1",
                            onChange: apply,
                        },
                        {
                            id: "swept_preload_max_cells",
                            label: "Swept Preload Max (Предел пролёта), cells",
                            model: regionGrid.residency as unknown as Record<string, any>,
                            key: "swept_preload_max_cells",
                            min: 0,
                            max: 31,
                            step: 1,
                            disabled: () => visualization.layout_mode !== "world_regions_v1",
                            onChange: apply,
                        },
                    ],
                    foldable: true,
                },
                {
                    id: "presentation",
                    title: "Presentation (Отображение)",
                    fields: [
                        {
                            id: "presentation",
                            label: "Mode (Режим)",
                            model: visualization as unknown as Record<string, any>,
                            key: "presentation",
                            kind: "select",
                            options: {
                                Tracers: "tracers",
                                Density: "density",
                                Hybrid: "hybrid",
                            },
                            onChange: apply,
                        },
                        {
                            id: "indicator_share",
                            label: "Indicator Share (Доля индикаторов)",
                            model: visualization as unknown as Record<string, any>,
                            key: "indicator_share",
                            min: 0,
                            max: 1,
                            step: 0.01,
                            disabled: () => visualization.presentation !== "hybrid",
                            onChange: apply,
                        },
                        {
                            id: "indicator_threshold",
                            label: "Indicator Threshold (Порог)",
                            model: visualization as unknown as Record<string, any>,
                            key: "indicator_threshold",
                            min: 0,
                            max: 0.99,
                            step: 0.01,
                            disabled: () => visualization.presentation !== "hybrid",
                            onChange: apply,
                        },
                    ],
                    foldable: true,
                },
                {
                    id: "legacy_slab_migration",
                    title: "Legacy Slab · Migration",
                    advanced: true,
                    fields: [
                        {
                            id: "layout_mode",
                            label: "Layout (Раскладка)",
                            model: visualization as unknown as Record<string, any>,
                            key: "layout_mode",
                            kind: "select",
                            options: {
                                "Region Grid": "world_regions_v1",
                                "Legacy Slab": "legacy_slab",
                            },
                            onChange: apply,
                        },
                        {
                            // Legacy-only XZ якорь окна slab; Region Grid его игнорирует
                            // (residency = canonical Production Focus от Hero).
                            id: "anchor",
                            label: "Focus Anchor · Legacy (Якорь фокуса)",
                            model: visualization as unknown as Record<string, any>,
                            key: "anchor",
                            kind: "select",
                            options: { Hero: "hero", Camera: "camera" },
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "height_reference",
                            label: "Height Reference (Отсчёт Y)",
                            model: visualization as unknown as Record<string, any>,
                            key: "height_reference",
                            kind: "select",
                            options: WORLD_WIND_HEIGHT_REFERENCE_OPTIONS,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "window_chunks",
                            label: "Active Window (Активное окно)",
                            model: visualization as unknown as Record<string, any>,
                            key: "window_chunks",
                            min: 1,
                            max: 31,
                            step: 2,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "vertical_cells",
                            label: "Y Window, cells",
                            model: visualization as unknown as Record<string, any>,
                            key: "vertical_cells",
                            min: 1,
                            max: 15,
                            step: 1,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "min_height",
                            label: "Min Height (Нижняя высота)",
                            model: visualization as unknown as Record<string, any>,
                            key: "min_height",
                            ...WORLD_WIND_CONTROL_LIMITS.visualization.min_height,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "max_height",
                            label: "Max Height (Верхняя высота)",
                            model: visualization as unknown as Record<string, any>,
                            key: "max_height",
                            ...WORLD_WIND_CONTROL_LIMITS.visualization.max_height,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                        {
                            id: "edge_fade",
                            label: "Edge Fade (Затухание края)",
                            model: visualization as unknown as Record<string, any>,
                            key: "edge_fade",
                            ...WORLD_WIND_CONTROL_LIMITS.visualization.edge_fade,
                            disabled: () => visualization.layout_mode !== "legacy_slab",
                            onChange: apply,
                        },
                    ],
                    foldable: true,
                },
            ],
        });
        return this._particleChunkLayerControl;
    }

    commitConfig(commit = true) {
        this.system.applyConfig(this.config, this._legacySource);
        if (commit) {
            this.particleRenderer.commitLayout();
            options.Set(WORLD_WIND_CONFIG_KEY, this.config);
            this._guiHandle?.refresh();
            this._particleChunkLayerControl?.refresh();
            this._emit();
        }
    }

    /** Installs the one canonical World Wind UI owner. */
    initGUI(
        parentFolder: FolderApi,
        parentAncestors: FolderApi[] = [],
        navigationRoot: FolderApi = parentFolder,
        registerTarget?: WorldWindGuiRegisterTarget,
    ) {
        if (!this._guiHandle) {
            this._guiHandle = initWorldWindGUI({
                parent: parentFolder,
                parentAncestors,
                navigationRoot,
                config: this.config,
                getDefaults: () => createWorldWindConfig(this._legacySource),
                runtimeModel: this.system.runtime as unknown as Record<string, any>,
                regionRuntimeModel: this.particleRenderer.runtime as unknown as Record<string, any>,
                onChange: (change) => {
                    if (change.source.startsWith("visualization.enabled")
                        && this.config.visualization.enabled
                        && this.config.consumers.particles.mode === "off") {
                        this.config.consumers.particles.mode = "world";
                    }
                    if (!change.commit) this.commitConfig(false);
                },
                onCommit: () => {
                    this.commitConfig(true);
                },
                onReset: () => this.commitConfig(true),
                registerTarget,
                buildParticleChunkFolder: (folder) => {
                    const control = this.getParticleChunkLayerControl();
                    control.mount(folder);
                    return control;
                },
            });
        }
        return this._guiHandle.folder;
    }

    dispose() {
        this._guiHandle?.dispose();
        this._guiHandle = null;
        this.particleRenderer.dispose();
        this.debugRenderer.dispose();
        this._particleChunkTrace.dispose();
        this._particleRegionTrace.dispose();
        this._particleRegionHeroProbeTrace.dispose();
        this._particleChunkLayerControl = null;
        this._mapFlowClocks.clear();
        this._listeners.clear();
        this.removeFromParent();
        this.clear();
    }

    private _emit() {
        this._listeners.forEach(listener => listener());
    }

    private _updateParticleChunkTrace(camera: Camera | null | undefined) {
        const visualization = this.config.visualization;
        if (!visualization.chunk_debug_enabled) {
            this._particleChunkTrace.hide();
            this._particleRegionTrace.hide();
            this._particleRegionHeroProbeTrace.hide();
            return;
        }
        if (visualization.layout_mode === "world_regions_v1") {
            this._particleChunkTrace.hide();
            this._particleRegionTrace.update(
                true,
                this.particleRenderer.regionLayout,
                this.config.region_grid.debug,
                visualization.chunk_debug_height_offset,
                this.config.region_grid.debug.depth_mode,
            );
            const regionLayout = this.particleRenderer.regionLayout;
            const residency = this.config.region_grid.residency;
            const heroProbeEnabled = visualization.chunk_debug_hero_probe === true
                && this._frameResidencyFocusValid;
            const traceHeightOffset = Number(visualization.chunk_debug_height_offset) || 0;
            if (heroProbeEnabled) {
                this._syncRegionHeroProbeDomain(regionLayout, traceHeightOffset);
            }
            this._particleRegionHeroProbeTrace.updateHeroProbeVolume({
                enabled: heroProbeEnabled,
                cellSize: regionLayout.cellSize,
                bands: [
                    { id: "preload", window: residency.preload_window, color: CHUNK_TIER_COLORS.preload },
                    { id: "far", window: residency.far_window, color: CHUNK_TIER_COLORS.far },
                    { id: "mid", window: residency.mid_window, color: CHUNK_TIER_COLORS.mid },
                    { id: "near", window: residency.near_window, color: CHUNK_TIER_COLORS.near },
                ],
                focusCellX: regionLayout.residencyFocusCell.x,
                focusCellY: regionLayout.residencyFocusCell.y,
                focusCellZ: regionLayout.residencyFocusCell.z,
                configRevision: [
                    regionLayout.topologyRevision,
                    residency.near_window,
                    residency.mid_window,
                    residency.far_window,
                    residency.preload_window,
                ].join("|"),
                centerX: 0,
                centerY: 0,
                centerZ: 0,
                heightOffset: 0,
                focusCellHighlightEnabled: false,
                heroProbe: {
                    enabled: heroProbeEnabled,
                    valid: this._frameResidencyFocusValid,
                    centerX: this._frameResidencyFocusWorld.x,
                    centerY: this._frameResidencyFocusWorld.y + traceHeightOffset,
                    centerZ: this._frameResidencyFocusWorld.z,
                    domain: this._regionHeroProbeDomain,
                },
            });
            return;
        }
        this._particleRegionTrace.hide();
        this._particleRegionHeroProbeTrace.hide();
        const anchor = this._particleTraceAnchorWorld.copy(this._anchorWorld);
        if (visualization.anchor === "camera" && camera) camera.getWorldPosition(anchor);
        const layout = this._particleTraceLayout.update(
            this.worldField,
            anchor,
            {
                windowChunks: visualization.window_chunks,
                verticalCells: visualization.vertical_cells,
                minHeight: visualization.min_height,
                maxHeight: visualization.max_height,
                heightReference: visualization.height_reference,
            },
        );
        const profiles = this.config.vertical_profiles;
        const traceSurfaceHeight = this.worldField.sampleHeightWorld(layout.centerWorld);
        // Trace is structural evidence, not a terrain mesh. Quantization avoids
        // rebuilding its color buffer for every sub-pixel procedural height tick.
        this._particleTraceLayerStyle.surfaceHeightWorld = Math.round(traceSurfaceHeight * 4) / 4;
        this._particleTraceLayerStyle.surfaceFullHeight = profiles.surface_full_height;
        this._particleTraceLayerStyle.surfaceFadeHeight = profiles.surface_fade_height;
        this._particleTraceLayerStyle.cloudCenterWorldY = Number.isFinite(this._cloudSliceHeight)
            ? this._cloudSliceHeight
            : 0;
        this._particleTraceLayerStyle.cloudHalfHeight = Number.isFinite(this._cloudHalfHeight)
            ? Math.max(0, this._cloudHalfHeight)
            : 0;
        this._particleTraceLayerStyle.cloudFadeHeight = profiles.cloud_fade_height;
        this._particleChunkTrace.update(
            true,
            layout,
            visualization.chunk_debug_height_offset,
            this.config.debug.scene_depth_mode,
            this._particleTraceLayerStyle,
        );
    }

    private _syncRegionHeroProbeDomain(
        layout: WorldWindRegionSetLayout,
        heightOffset: number,
    ) {
        const target = this._regionHeroProbeDomainBands;
        target.length = 0;
        let poolIndex = 0;
        const inverseCellSize = 1 / Math.max(0.01, layout.cellSize);
        for (const region of layout.regions) {
            // Fixed authored region is the deterministic Domain source. Camera
            // and retained residency cells intentionally do not participate.
            if (!region.configured || !region.enabled || region.planned.cellCount <= 0) continue;
            const band = this._regionHeroProbeDomainPool[poolIndex++];
            if (!band) break;
            band.id = region.id;
            band.centerX = region.planned.centerWorld.x;
            band.centerY = region.planned.centerWorld.y + heightOffset;
            band.centerZ = region.planned.centerWorld.z;
            band.halfSizeCellsX = region.planned.sizeWorld.x * inverseCellSize * 0.5;
            band.halfSizeCellsY = region.planned.sizeWorld.y * inverseCellSize * 0.5;
            band.halfSizeCellsZ = region.planned.sizeWorld.z * inverseCellSize * 0.5;
            band.alpha = 1;
            target.push(band);
        }
        let revision = String(layout.topologyRevision);
        for (const band of target) {
            revision += `|${band.id}:${band.centerX}:${band.centerY}:${band.centerZ}`
                + `:${band.halfSizeCellsX}:${band.halfSizeCellsY}:${band.halfSizeCellsZ}`;
        }
        this._regionHeroProbeDomain.revision = revision;
    }

    private _createRegionHeroProbeDomainBand(id: string): ChunkTraceHeroProbeDomainBand {
        return {
            id,
            centerX: 0,
            centerY: 0,
            centerZ: 0,
            halfSizeCellsX: 0,
            halfSizeCellsY: 0,
            halfSizeCellsZ: 0,
            alpha: 1,
        };
    }

    private _prepareSampleContext(position: Vector3) {
        const usesSurfaceDensity = this.worldField.isGroundHeightMaskEnabled();
        // _toLogicalFieldPosition() prepares _surfaceField immediately before
        // this call. Domain evidence is always published, even when physical
        // profile modulation and Ground Height Mask are disabled.
        this._sampleContext.surfaceDistance = position.y
            - (
                this.worldField.origin.y
                + this.worldField.sampleHeightField(this._surfaceField.x, this._surfaceField.y)
            );

        const surfaceDensity = usesSurfaceDensity
            ? this.worldField.sampleGroundHeightMaskAtField(
                this._surfaceField.x,
                this._surfaceField.y,
            )
            : null;
        if (surfaceDensity == null) {
            delete this._sampleContext.surfaceDensity01;
        } else {
            this._sampleContext.surfaceDensity01 = surfaceDensity;
        }

        if (this._cloudHalfHeight > 0 && Number.isFinite(this._cloudSliceHeight)) {
            this._sampleContext.cloudCenterY = this._cloudSliceHeight - this.worldField.origin.y;
            this._sampleContext.cloudHalfHeight = this._cloudHalfHeight;
        } else {
            delete this._sampleContext.cloudCenterY;
            delete this._sampleContext.cloudHalfHeight;
        }
        return this._sampleContext;
    }

    /** Converts render/scene coordinates into the canonical logical WorldField domain. */
    private _toLogicalFieldPosition(position: Vector3) {
        this.worldField.worldToFieldPosition(position, this._surfaceField);
        return this._logicalSamplePosition.set(
            this._surfaceField.x,
            position.y - this.worldField.origin.y,
            this._surfaceField.y,
        );
    }

    private _isDirectionalDebugChannel(
        channel: DebugMapWorldOverlayContext["channel"],
    ): channel is WorldWindDirectionalMapConsumerId {
        return channel === "surface" || channel === "grass" || channel === "cloud" || channel === "trees";
    }

    private _isDebugMapChannelEnabled(
        channel: Exclude<NonNullable<DebugMapWorldOverlayContext["channel"]>, "all">,
    ) {
        if (channel === "density") return this.config.debug.map_density_enabled;
        if (channel === "vectors") return this.config.debug.map_vectors_enabled;
        if (channel === "surface") return this.config.debug.map_surface_enabled;
        if (channel === "grass") return this.config.debug.map_grass_enabled;
        if (channel === "cloud") return this.config.debug.map_cloud_enabled;
        return this.config.debug.map_trees_enabled;
    }

    private _getDebugMapChannelAvailability(
        channel: Exclude<NonNullable<DebugMapWorldOverlayContext["channel"]>, "all">,
    ): DebugMapAvailability {
        if (channel === "density" || channel === "vectors") {
            return this.config.enabled
                ? { available: true }
                : { available: false, reason: "World Wind выключен" };
        }
        const source = this._directionalDebugSources.get(channel);
        if (!source) {
            return {
                available: false,
                reason: channel === "trees"
                    ? "Trees consumer ещё не подключён к рендеру деревьев"
                    : `${channel} local wind source не зарегистрирован`,
            };
        }
        const sourceState = source.availability?.() ?? { available: true };
        if (!sourceState.available) return sourceState;
        const consumer = this.config.consumers[channel];
        if (consumer.mode === "off") {
            return { available: false, reason: `${source.title}: consumer mode Off` };
        }
        if ((consumer.mode === "world" || consumer.mode === "blend") && !this.config.enabled) {
            return { available: false, reason: `${source.title}: World Wind выключен` };
        }
        return { available: true };
    }

    private _getDebugMapChannelCompositeKey(
        channel: Exclude<NonNullable<DebugMapWorldOverlayContext["channel"]>, "all">,
    ) {
        if (channel === "density" || channel === "trees") return null;
        if (channel === "vectors") {
            if (this.config.debug.source !== "resolved") return null;
            if (this.config.debug.slice === "ground") return "resolved:ground";
            if (this.config.debug.slice === "cloud") return "resolved:cloud";
            return null;
        }
        const consumer = this.config.consumers[channel];
        const unitResponse = [
            consumer.response,
            consumer.gust_response,
            consumer.noise_response,
            consumer.density_response,
            consumer.vertical_response,
        ].every(value => Math.abs(value - 1) <= 1e-6);
        if (consumer.mode !== "world" || !unitResponse) return null;
        return channel === "cloud" ? "resolved:cloud" : "resolved:ground";
    }

    private _drawDebugMap(context: DebugMapWorldOverlayContext) {
        if (this._isDirectionalDebugChannel(context.channel)) {
            this._drawConsumerDebugMap(context, context.channel);
            return;
        }
        const config = this.config.debug;
        const drawDensity = context.channel !== "vectors";
        const drawVectors = context.channel !== "density";
        const grid = Math.max(1, config.map_grid_xz | 0);
        const cell = context.worldSize / grid;
        const mapCell = context.size / grid;
        const halfWorld = context.worldSize * 0.5;
        const firstCellX = Math.ceil((context.centerFieldX - halfWorld) / cell - 0.5);
        const lastCellX = Math.floor((context.centerFieldX + halfWorld) / cell - 0.5);
        const firstCellZ = Math.ceil((context.centerFieldZ - halfWorld) / cell - 0.5);
        const lastCellZ = Math.floor((context.centerFieldZ + halfWorld) / cell - 0.5);
        const ctx = context.ctx;
        const color = this._debugSourceColor();

        let flowPhase = 0;
        if (drawVectors && config.map_flow_enabled) {
            const phaseY = this._resolveMapSliceHeight(
                context,
                context.centerFieldX,
                context.centerFieldZ,
            );
            context.worldField.fieldToWorldPosition(
                context.centerFieldX,
                context.centerFieldZ,
                phaseY,
                this._mapPosition,
            );
            this.sampleWorld(this._mapPosition, this._mapSample);
            this._selectDebugVector(this._mapSample, this._mapVector);
            flowPhase = this._advanceMapFlowClock(
                "world",
                Math.hypot(this._mapVector.x, this._mapVector.z),
                cell,
            );
        }

        ctx.save();
        ctx.lineCap = "round";
        for (let cellZ = firstCellZ; cellZ <= lastCellZ; cellZ += 1) {
            for (let cellX = firstCellX; cellX <= lastCellX; cellX += 1) {
                const centerFieldX = (cellX + 0.5) * cell;
                const centerFieldZ = (cellZ + 0.5) * cell;

                if (drawDensity) {
                    this._drawDebugDensityCell(
                        context,
                        centerFieldX,
                        centerFieldZ,
                        cellX,
                        cellZ,
                        cell,
                        mapCell,
                    );
                }
                if (!drawVectors) continue;

                const fieldX = centerFieldX;
                const fieldZ = centerFieldZ;
                const y = this._resolveMapSliceHeight(context, fieldX, fieldZ);
                context.worldField.fieldToWorldPosition(fieldX, fieldZ, y, this._mapPosition);
                this.sampleWorld(this._mapPosition, this._mapSample);
                this._selectDebugVector(this._mapSample, this._mapVector);
                context.fieldToMap(fieldX, fieldZ, this._mapPoint);

                const strength = clamp(this._mapSample.strength01, 0, 1);
                const density = clamp(this._mapSample.density01, 0, 1);
                const length = mapCell * config.map_vector_scale * (0.12 + strength * 0.34);
                const horizontal = Math.hypot(this._mapVector.x, this._mapVector.z);
                if (horizontal <= 1e-8 || length <= 0) continue;
                const dx = this._mapVector.x / horizontal * length;
                const dy = -this._mapVector.z / horizontal * length;
                this._drawMapVectorGlyph(
                    ctx,
                    color,
                    0.35 + density * 0.65,
                    mapCell,
                    dx,
                    dy,
                    flowPhase + hash01(cellX, cellZ, 401),
                );
            }
        }
        ctx.restore();
    }

    private _drawConsumerDebugMap(
        context: DebugMapWorldOverlayContext,
        consumerId: WorldWindDirectionalMapConsumerId,
    ) {
        const source = this._directionalDebugSources.get(consumerId);
        if (!source) return;
        const local = source.getLocal();
        const grid = Math.max(1, this.config.debug.map_grid_xz | 0);
        const cell = context.worldSize / grid;
        const mapCell = context.size / grid;
        const halfWorld = context.worldSize * 0.5;
        const firstCellX = Math.ceil((context.centerFieldX - halfWorld) / cell - 0.5);
        const lastCellX = Math.floor((context.centerFieldX + halfWorld) / cell - 0.5);
        const firstCellZ = Math.ceil((context.centerFieldZ - halfWorld) / cell - 0.5);
        const lastCellZ = Math.floor((context.centerFieldZ + halfWorld) / cell - 0.5);
        const referenceSpeed = Math.max(0.001, this.config.base.speed, local.speed);
        const colors: Record<WorldWindDirectionalMapConsumerId, string> = {
            surface: "#ffcf66",
            grass: "#66f08c",
            cloud: "#72c7ff",
            trees: "#d4a1ff",
        };
        const ctx = context.ctx;
        let flowPhase = 0;
        if (this.config.debug.map_flow_enabled) {
            const phaseY = source.getSampleWorldY?.(
                context.centerFieldX,
                context.centerFieldZ,
            ) ?? this._resolveMapSliceHeight(
                context,
                context.centerFieldX,
                context.centerFieldZ,
            );
            context.worldField.fieldToWorldPosition(
                context.centerFieldX,
                context.centerFieldZ,
                phaseY,
                this._mapPosition,
            );
            const phaseState = this.resolveDirectionalConsumer(
                consumerId,
                local.directionToDeg,
                local.enabled ? local.speed : 0,
                this._mapPosition,
                this._mapConsumerState,
            );
            flowPhase = this._advanceMapFlowClock(
                consumerId,
                Math.hypot(phaseState.velocity.x, phaseState.velocity.z),
                cell,
            );
        }
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = colors[consumerId];
        ctx.fillStyle = colors[consumerId];
        for (let cellZ = firstCellZ; cellZ <= lastCellZ; cellZ += 1) {
            for (let cellX = firstCellX; cellX <= lastCellX; cellX += 1) {
                const fieldX = (cellX + 0.5) * cell;
                const fieldZ = (cellZ + 0.5) * cell;
                const y = source.getSampleWorldY?.(fieldX, fieldZ)
                    ?? this._resolveMapSliceHeight(context, fieldX, fieldZ);
                context.worldField.fieldToWorldPosition(fieldX, fieldZ, y, this._mapPosition);
                const resolved = this.resolveDirectionalConsumer(
                    consumerId,
                    local.directionToDeg,
                    local.enabled ? local.speed : 0,
                    this._mapPosition,
                    this._mapConsumerState,
                );
                const horizontal = Math.hypot(resolved.velocity.x, resolved.velocity.z);
                if (horizontal <= 1e-8) continue;
                context.fieldToMap(fieldX, fieldZ, this._mapPoint);
                const strength = clamp(horizontal / referenceSpeed, 0, 2);
                const length = mapCell * this.config.debug.map_vector_scale * (0.14 + Math.min(1, strength) * 0.34);
                const dx = resolved.velocity.x / horizontal * length;
                const dy = -resolved.velocity.z / horizontal * length;
                this._drawMapVectorGlyph(
                    ctx,
                    colors[consumerId],
                    0.35 + Math.min(1, strength) * 0.6,
                    mapCell,
                    dx,
                    dy,
                    flowPhase + hash01(cellX, cellZ, 503),
                );
                ctx.globalAlpha = 0.22 + Math.min(1, strength) * 0.28;
                ctx.beginPath();
                ctx.arc(this._mapPoint.x, this._mapPoint.y, Math.max(1, mapCell * 0.07), 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.globalAlpha = 0.9;
        ctx.font = "9px ui-monospace,monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${source.title} · ${this.config.consumers[consumerId].mode}`, 6, context.size - 7);
        ctx.restore();
    }

    private _drawMapVectorGlyph(
        ctx: CanvasRenderingContext2D,
        color: string,
        alpha: number,
        mapCell: number,
        dx: number,
        dy: number,
        rawPhase: number,
    ) {
        const startX = this._mapPoint.x - dx * 0.35;
        const startY = this._mapPoint.y - dy * 0.35;
        const endX = this._mapPoint.x + dx * 0.65;
        const endY = this._mapPoint.y + dy * 0.65;
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1, mapCell * 0.045);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        if (!this.config.debug.map_flow_enabled) return;

        const phase = rawPhase - Math.floor(rawPhase);
        ctx.fillStyle = color;
        ctx.globalAlpha = Math.min(1, alpha + 0.24);
        ctx.beginPath();
        ctx.arc(
            startX + (endX - startX) * phase,
            startY + (endY - startY) * phase,
            Math.max(0.8, mapCell * 0.06),
            0,
            Math.PI * 2,
        );
        ctx.fill();
    }

    private _advanceMapFlowClock(
        id: "world" | WorldWindDirectionalMapConsumerId,
        horizontalSpeed: number,
        cellWorldSize: number,
    ) {
        const elapsed = Number.isFinite(this.system.runtime.elapsedSeconds)
            ? this.system.runtime.elapsedSeconds
            : 0;
        let clock = this._mapFlowClocks.get(id);
        if (!clock) {
            clock = { phase: 0, elapsed };
            this._mapFlowClocks.set(id, clock);
        }
        const delta = clamp(elapsed - clock.elapsed, 0, 0.5);
        clock.elapsed = elapsed;
        const phaseDelta = Math.max(0, horizontalSpeed)
            * delta
            * this.config.debug.map_flow_speed
            / Math.max(0.001, cellWorldSize);
        clock.phase = (clock.phase + phaseDelta) % 1;
        return clock.phase;
    }

    private _drawDebugDensityCell(
        context: DebugMapWorldOverlayContext,
        centerFieldX: number,
        centerFieldZ: number,
        cellX: number,
        cellZ: number,
        cell: number,
        mapCell: number,
    ) {
        const config = this.config.debug;
        const count = Math.max(1, config.density_points | 0);
        const jitter = clamp(config.density_jitter, 0, 1);
        const ctx = context.ctx;
        ctx.fillStyle = WORLD_WIND_DEBUG_COLORS.density;

        for (let index = 0; index < count; index += 1) {
            const offsetX = (hash01(cellX, cellZ, index * 3 + 1) - 0.5) * cell * jitter;
            const offsetZ = (hash01(cellX, cellZ, index * 3 + 2) - 0.5) * cell * jitter;
            const fieldX = centerFieldX + offsetX;
            const fieldZ = centerFieldZ + offsetZ;
            const y = this._resolveMapSliceHeight(context, fieldX, fieldZ);
            context.worldField.fieldToWorldPosition(fieldX, fieldZ, y, this._mapPosition);
            this.sampleWorld(this._mapPosition, this._mapSample);
            const density = clamp(this._mapSample.density01, 0, 1);
            if (hash01(cellX, cellZ, index * 3 + 3) > density) continue;

            context.fieldToMap(fieldX, fieldZ, this._mapPoint);
            const radius = Math.max(
                0.45,
                mapCell * config.density_size * 0.5,
            );
            ctx.globalAlpha = config.density_opacity;
            ctx.beginPath();
            ctx.arc(this._mapPoint.x, this._mapPoint.y, radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    private _resolveMapSliceHeight(
        context: DebugMapWorldOverlayContext,
        fieldX: number,
        fieldZ: number,
    ) {
        const slice = this.config.debug.slice;
        if (slice === "ground") {
            return context.worldField.origin.y
                + context.worldField.sampleHeightField(fieldX, fieldZ)
                + 0.15;
        }
        if (slice === "cloud") {
            return Number.isFinite(this._cloudSliceHeight)
                ? this._cloudSliceHeight
                : this._anchorWorld.y + 12;
        }
        if (slice === "custom") return this.config.debug.slice_height;
        return this._anchorWorld.y;
    }

    private _selectDebugVector(sample: WorldWindSample, out: Vector3) {
        const source = this.config.debug.source;
        if (source === "base") return out.copy(sample.base);
        if (source === "volume") {
            return out.copy(sample.gust).add(sample.noise).add(sample.density);
        }
        if (source === "difference") return out.copy(sample.final).sub(sample.base);
        return out.copy(sample.final);
    }

    private _debugSourceColor() {
        const source = this.config.debug.source;
        if (source === "base") return WORLD_WIND_DEBUG_COLORS.base;
        if (source === "volume") return WORLD_WIND_DEBUG_COLORS.noise;
        if (source === "difference") return WORLD_WIND_DEBUG_COLORS.difference;
        return WORLD_WIND_DEBUG_COLORS.resolved;
    }

}

export default WorldWind;
