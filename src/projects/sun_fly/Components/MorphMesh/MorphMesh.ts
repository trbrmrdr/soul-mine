import { Camera, Color, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import * as THREE from 'three';
import { FolderApi } from "tweakpane";

import {
    normalizeWorldDataWindowSize,
    windowModeToSize,
} from "../../config";
import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneCanonicalFolderToggle,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { monkeyPatch } from "../../../../helper/ShaderHelpers";
import options from "../../options";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import { WorldField } from "../WorldField/WorldField";
import {
    resolveSurfaceVerticalLod,
    surfaceVerticalDistanceCells,
    surfaceVerticalLodTraceLevelId,
    type SurfaceVerticalLod,
} from "../WorldField/SurfaceVerticalLodPolicy";
import { createSurfaceVerticalLodSection } from "../WorldField/SurfaceVerticalLodGui";
import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import {
    advanceWorldFieldSamplingTime,
    computeWorldFieldSamplingTimeScale,
    createWorldFieldSamplingClock,
    WORLD_FIELD_MAX_FRAME_DELTA,
} from "../WorldField/WorldFieldSamplingTime";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import {
    createWorldFieldAnalyticHeightUniforms,
    type WorldFieldAnalyticHeightUniforms,
} from "../WorldField/WorldFieldAnalyticHeightUniforms";
import { CustomPlaneGeometry, type CustomPlaneTransitionEdge } from "./CustomPlaneGeometry";
import { MorphMeshLodDebug } from "./MorphMeshLodDebug";
import { MorphMeshSurfaceCarrier } from "./MorphMeshSurfaceCarrier";
import {
    constrainMorphMeshLodResolution,
    constrainMorphMeshLodWindow,
    createMorphMeshLodConfig,
    createMorphMeshLodLayout,
    getMorphMeshLodBand,
    getMorphMeshLodTransition,
    applyMorphMeshLodConfigInPlace,
    normalizeMorphMeshLodConfig,
    type MorphMeshLodBand,
    type MorphMeshLodLayout,
    type MorphMeshLodResolutionKey,
    type MorphMeshLodWindowKey,
} from "./MorphMeshLodConfig";
import {
    MORPH_MESH_GUI,
    MORPH_MESH_CHUNK_REPRESENTATION_INFO,
    MORPH_MESH_LOD_LEGEND,
    MORPH_MESH_MATERIAL_INFO,
    MORPH_MESH_ROOT_INFO,
    MORPH_MESH_SCATTER_GUI,
    MORPH_MESH_SURFACE_LAYOUT_INFO,
    MORPH_MESH_SURFACE_LAYOUT_MONITORS,
    MORPH_MESH_SURFACE_RESOLUTION_INFO,
    MORPH_MESH_VERTICAL_LOD_INFO,
    MORPH_MESH_WORLD_FIELD_INFO,
} from "./MorphMeshGuiMeta";
import {
    createMorphMeshRepresentationConfig,
    MorphMeshChunkRepresentationAdapter,
    normalizeMorphMeshRepresentationConfig,
    type MorphMeshRepresentationConfig,
} from "./MorphMeshChunkRepresentation";
import {
    applyMorphMeshEnvironmentConfigInPlace,
    createMorphMeshEnvironmentConfig,
    createMorphMeshEnvironmentPreset,
    type MorphMeshEnvironmentConfig,
    type MorphMeshEnvironmentPreset,
} from "./MorphMeshEnvironmentConfig";
import {
    MORPH_ENV_MATERIAL_ADVANCED_INFO,
    MORPH_ENV_MATERIAL_ALPHA_INFO,
    MORPH_ENV_MATERIAL_INFO,
    MORPH_ENV_SCALE_INFO,
    MORPH_ENV_SCATTER_INFO,
    MORPH_ENV_SCATTER_GROUND_MASK_INFO,
    MORPH_ENV_SCATTER_POPULATION_INFO,
    MORPH_ENV_SCATTER_REPRESENTATION_INFO,
    MORPH_ENV_SCATTER_TRANSITION_INFO,
    MORPH_ENV_SCATTER_VERTICAL_LOD_INFO,
    MORPH_ENV_SHADOW_INFO,
    MORPH_ENV_TERRAIN_INFO,
    MORPH_ENV_WIND_INFO,
} from "./MorphMeshEnvironmentGuiMeta";
import {
    createMorphMeshTerrainUniforms,
    MORPH_TERRAIN_FRAGMENT_HEADER,
    MORPH_TERRAIN_MAP_FRAGMENT,
    MORPH_TERRAIN_NORMAL_FRAGMENT,
    MORPH_TERRAIN_OPACITY_FRAGMENT,
    MORPH_TERRAIN_ROUGHNESS_FRAGMENT,
    MORPH_TERRAIN_VERTEX_ASSIGN,
    MORPH_TERRAIN_VERTEX_VARYINGS,
    releaseMorphMeshTerrainTextures,
    updateMorphMeshTerrainUniforms,
} from "./MorphMeshTerrainMaterial";
import {
    getDefaultMorphMeshTerrainTheme,
    getMorphMeshTerrainThemeOptions,
    MORPH_MESH_TERRAIN_THEMES,
    normalizeMorphMeshTerrainTheme,
    type MorphMeshTerrainTheme,
} from "./MorphMeshTerrainCatalog";
import { addMorphMeshTerrainTexturePreview } from "./MorphMeshTerrainPreview";
import {
    MorphMeshEnvironmentScatter,
    type MorphScatterWindRuntime,
} from "./MorphMeshEnvironmentScatter";
import {
    MorphMeshEnvironmentScatterAuthoredSchematicSource,
} from "./MorphMeshEnvironmentScatterAuthoredSchematicSource";
import { MorphMeshScaleReference } from "./MorphMeshScaleReference";
import type { WorldWind, WorldWindResolvedState } from "../WorldWind/WorldWind";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";
import {
    CHUNK_WINDOW_INERT_BAND_REASON,
    chunkOuterWindowToRadius,
    chunkRadiusToOuterWindow,
} from "../WorldField/ChunkWindowGui";
import { ChunkLayerControl } from "../WorldField/ChunkLayerControl";
import {
    createChunkTraceEffectiveField,
    createChunkTraceFocusCellField,
    resolveEffectiveVerticalZoneFromWorld,
} from "../WorldField/ChunkTraceDebugFields";
import { createChunkTraceHeroProbeField } from "../WorldField/ChunkTraceHeroProbe";
import {
    MorphWorldLayerAdapter,
    type MorphWorldLayerAggregateState,
} from "./MorphMeshWorldLayerAdapter";
import { MorphMeshMapProjectionAdapter } from "./MorphMeshMapProjection";
import { MorphMeshAuthoredSchematicSource } from "./MorphMeshAuthoredSchematicSource";

type MorphMeshHeroLike = unknown;
export type MorphMeshSurfaceDisplayMode = "flat" | "wireframe" | "hidden";
export type MorphMeshQuickDisplayMode = "hidden" | "wireframe" | "solid";
export type MorphMeshQuickMaterialMode = "legacy" | "pbr";
export type MorphMeshQuickHeightMode = "legacy" | "hybrid" | "layered";

export type MorphMeshGuiContext = {
    title?: string;
    parentFolder?: FolderApi;
    ancestors?: FolderApi[];
    surfaceContentFolder?: FolderApi;
    surfaceContentAncestors?: FolderApi[];
    surfaceObjectTitle?: string;
    worldSystemsFolder?: FolderApi;
    worldSystemsAncestors?: FolderApi[];
    worldScaleFolder?: FolderApi;
};

function createMorphMeshConfigDefaults() {
    return {
        enable: true,
        lod: createMorphMeshLodConfig(),
        representation: createMorphMeshRepresentationConfig(),
        environment: createMorphMeshEnvironmentConfig(),
        shaderMat: {
            dTime: -1,
            display: "flat" as MorphMeshSurfaceDisplayMode,
            opacity: 1,
            wirframe: false,
            doubleSide: true,
            diffuse: "#1978d1",
            roughness: 0.5,
            metalness: 0.1,
            amplitude: 0.4,
            frequency: 0.5,
            speed: new THREE.Vector2(0, 0.5),
            cameraDens: 1.52,
            cameraDensDepth: 0.75,
            cameraDensSize: 1,
            cameraRad: 3.03,
            uDistortionFrequency: 1.5,
            uDistortionStrength: 0.65,
            uDisplacementFrequency: 2.120,
            uDisplacementStrength: 0.152,
        },
    };
}

export class MorphMesh extends THREE.Group {
    get shaderMat() {
        return (this.mesh?.material as ShaderMaterial) ?? (this._surfaceMaterials[0] as ShaderMaterial);
    }

    readonly worldField: WorldField

    dPosMap_time: THREE.Vector2
    fieldOffset: THREE.Vector2
    
    mesh: Mesh | null = null
    private _surfaceMeshes: Mesh[] = []
    private _surfaceMaterials: ShaderMaterial[] = []
    private _surfaceDepthMeshes: Mesh[] = []
    private _surfaceDepthMaterials: ShaderMaterial[] = []
    private readonly _surfaceCarrier = new MorphMeshSurfaceCarrier()
    private _surfaceStateKey = ""
    private _surfaceDirty = true
    private _lastChunkSize = -1
    private _lastChunkWindowMode: number | null = null
    private _lastSurfaceWindowMode: number | null = null
    private _materialConfigDirty = true
    private _lastMaterialConfigKey = ""
    /** Render-only Map representation override; carrier resources stay resident. */
    private _schematicPresentationActive = false
    private _physicsSamplingStartTime = 0
    private _physicsSamplingEndTime = 0
    private _physicsSamplingContinuous = false
    private readonly _fieldSamplingClock = createWorldFieldSamplingClock()
    private _guiFolder: FolderApi | null = null
    private _environmentGuiFolder: FolderApi | null = null
    private _environmentWindGuiFolder: FolderApi | null = null
    private _environmentSunGuiFolder: FolderApi | null = null
    private _surfaceObjectsGuiFolder: FolderApi | null = null
    private _surfaceLayoutGuiFolder: FolderApi | null = null
    private _localSurfaceLayoutGuiFolder: FolderApi | null = null
    private _localSurfaceObjectLayoutGuiFolder: FolderApi | null = null
    private _surfaceChunkLayerControl: ChunkLayerControl | null = null
    private _surfaceObjectChunkLayerControl: ChunkLayerControl | null = null
    private readonly _surfaceLayoutModeSyncers = new Set<() => void>()
    private readonly _surfaceObjectChunkGuiSyncers = new Set<() => void>()
    private readonly _quickControlTargetDisposers: Array<() => void> = []
    private readonly _configListeners = new Set<() => void>()
    private _syncEnvironmentGui: (() => void) | null = null
    private _terrainTexturePreview: { refresh(): void; dispose(): void } | null = null
    private readonly _environmentScatter = new MorphMeshEnvironmentScatter()
    readonly surfaceObjectChunkRepresentationProvider = this._environmentScatter.chunkRepresentationProvider
    private readonly _surfaceWorldLayerLayoutOrigin = new Vector3()
    private readonly _surfaceWorldLayerFocusWorld = new Vector3()
    private readonly _surfaceWorldLayerSnapshotProvider = new MorphWorldLayerAdapter({
        ownerId: "morph_mesh",
        layerId: "surface",
        spatialType: "surface_shell",
        runtimeKind: "carrier",
        presenceMode: "none",
        source: {
            writeAggregate: target => this._writeSurfaceWorldLayerAggregate(target),
        },
    })
    /** Read-only adapters for future centralized SunFly/Map wiring. */
    readonly worldLayerSnapshotProviders = [
        this._surfaceWorldLayerSnapshotProvider,
        this._environmentScatter.worldLayerSnapshotProvider,
    ] as const
    /** Low-resolution height/density source for World Map; no PBR or extra texture. */
    readonly mapProjectionProvider = new MorphMeshMapProjectionAdapter({
        getWorldField: () => this.worldField,
        surfaceLayer: this._surfaceWorldLayerSnapshotProvider,
        isEnabled: () => this.config.enable === true,
        getMetersPerWorldUnit: () => this.config.environment.scale.meters_per_unit,
    })
    /** Owner-authored neutral source; Map remains a read-only consumer. */
    readonly authoredSchematicSource = new MorphMeshAuthoredSchematicSource({
        getWorldField: () => this.worldField,
        getEnvironmentConfig: () => this.config.environment,
    })
    /** Ready owner-side Objects source; registration remains an integration task. */
    readonly surfaceObjectAuthoredSchematicSource =
        new MorphMeshEnvironmentScatterAuthoredSchematicSource({
            getWorldField: () => this.worldField,
            getEnvironmentConfig: () => this.config.environment,
        })
    private _worldWind: WorldWind | null = null
    private readonly _worldWindSurfaceState: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    }
    private readonly _worldWindSurfaceRuntime: MorphScatterWindRuntime = {
        enabled: false,
        directionToDeg: 0,
        speed: 0,
        strength: 0,
        waveScale: 1,
    }
    private readonly _worldWindSurfaceSamplePosition = new Vector3()
    private readonly _scaleReference = new MorphMeshScaleReference()
    private readonly _terrainFlowOffset = new Vector2()
    private readonly _terrainFlowShift = new Vector3()
    private readonly _terrainFlowLastShift = new Vector3()
    private _hasTerrainFlowSample = false
    private _lodDebug: MorphMeshLodDebug | null = null
    private readonly _surfaceFrustum = new THREE.Frustum()
    private readonly _surfaceProjectionView = new THREE.Matrix4()
    private readonly _surfaceWorldSphere = new THREE.Sphere()
    private _environmentSun: THREE.DirectionalLight | null = null
    private _environmentSunTarget: THREE.Object3D | null = null
    private _environmentShadowHelper: THREE.CameraHelper | null = null
    private _shadowRenderer: THREE.WebGLRenderer | null = null
    private _shadowRendererState: { enabled: boolean; type: THREE.ShadowMapType } | null = null
    private readonly _sunTargetWorld = new Vector3()
    private readonly _sunPositionWorld = new Vector3()
    private readonly _sunDirectionWorld = new Vector3()
    private readonly _externalSunDirection = new Vector3()
    private readonly _externalSunColor = new THREE.Color()
    private _hasExternalSunDirection = false
    private _hasExternalSunColor = false
    private _hasExternalSunIntensity = false
    private _externalSunDayFactor = 1
    private _externalSunIntensity = 0
    private readonly _surfaceLayoutRuntime = {
        mode: "Near / Mid / Far",
        chunk_size: 0,
        near_width: 0,
        mid_width: 0,
        far_width: 0,
        vertical_lod: "Off",
        altitude_cells: 0,
    }
    /** Вертикальная политика по общему SurfaceVerticalLodPolicy. */
    private _verticalLodTier: SurfaceVerticalLod = "near";
    // Canonical Production Focus (Hero-адрес): задаёт canonical окно planned
    // trace и публикуемый focus снапшота. Копируется целиком из snapshot, чтобы
    // читать согласованно (snapshot переиспользуется владельцем кадра).
    private readonly _productionFocusCell = { x: 0, y: 0, z: 0 };
    private readonly _productionFocusOrigin = new Vector3();
    private readonly _productionFocusScroll = new Vector3();
    private _productionFocusCellSize = 1;
    private _productionFocusValid = false;
    private _worldWindowWarningKey = "";
    // Canonical scene-позиция Hero для additive Hero Probe, Focus Cell и
    // Effective: из ProductionFocus либо из hero кадра prepareFrameState.
    private readonly _traceHeroWorld = new Vector3();
    private _traceHeroWorldValid = false;
    /** Латч Y-клетки героя для Effective-зоны (state key без дёргания). */
    private readonly _effectiveVerticalLatch = { heroCellY: Number.NaN };

    config = createMorphMeshConfigDefaults();

    /** Неизменяемый срез для локального и центрального Chunk-представления. */
    readonly chunkRepresentationProvider = new MorphMeshChunkRepresentationAdapter({
        isEnabled: () => this.config.enable === true,
        isProductionDrawRequested: () => this._shouldBuildSurfaceMeshes(),
        getSchematicSourceStatus: () => this.mapProjectionProvider
            .getMorphMeshMapProjectionSnapshot(),
        getDisplayMode: () => this._getSurfaceDisplayMode(),
        getRepresentationMode: () => this.config.representation.mode,
        isSimplifiedActive: () => this.config.lod.mid_resolution < this.config.lod.near_resolution
            || this.config.lod.far_resolution < this.config.lod.near_resolution,
        getNearResolution: () => this.config.lod.near_resolution,
        getMidResolution: () => this.config.lod.mid_resolution,
        getFarResolution: () => this.config.lod.far_resolution,
        getProductionMeshCount: () => this._surfaceMeshes.length,
        getVisibleMeshCount: () => {
            let visible = 0;
            this._surfaceMeshes.forEach(mesh => {
                if (mesh.visible) visible++;
            });
            return visible;
        },
        getTopologyRevision: () => this._surfaceStateKey || 0,
    });

    saveConfig() {
        this._normalizeLodConfigInPlace();
        this._normalizeRepresentationConfigInPlace();
        this._normalizeShaderConfigInPlace();
        applyMorphMeshEnvironmentConfigInPlace(this.config.environment, this.config.environment);
        this.chunkRepresentationProvider.refresh();
        this.surfaceObjectChunkRepresentationProvider.refresh();
        options.Set('morphMesh_config', this.config);
        this._configListeners.forEach(listener => listener());
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    setWorldWind(worldWind: WorldWind | null) {
        this._worldWind = worldWind;
    }

    applyMaterialConfig(force = false) {
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials(force);
        this.saveConfig();
    }

    applyRuntimeMaterialConfig() {
        this._normalizeShaderConfigInPlace();
        this._materialConfigDirty = true;
        this._ensureSurfaceLayout();
        if (this._surfaceMaterials.length > 0) {
            this._applyShaderConfigToMaterials();
        }
        this._setMeshesVisible(this.config.enable);
        this.syncFieldState();
        this._syncLodDebug();
    }

    applyQuickLegacyMaterialPatch(patch: {
        diffuse?: string;
        roughness?: number;
        metalness?: number;
    }, commit = true) {
        const shader = this.config.shaderMat;
        if (patch.diffuse != null && /^#[0-9a-f]{6}$/i.test(patch.diffuse)) shader.diffuse = patch.diffuse;
        if (patch.roughness != null) shader.roughness = Math.max(0, Math.min(1, patch.roughness));
        if (patch.metalness != null) shader.metalness = Math.max(0, Math.min(1, patch.metalness));
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials();
        this._setMeshesVisible(this.config.enable);
        if (commit) {
            this.saveConfig();
            (options.gui as any)?.refresh?.();
        }
    }

    applyQuickWorldFieldMotionPatch(patch: {
        amplitude?: number;
        frequency?: number;
        speedX?: number;
        speedZ?: number;
    }, commit = true) {
        const shader = this.config.shaderMat;
        if (patch.amplitude != null) shader.amplitude = Math.max(0, Math.min(3, patch.amplitude));
        if (patch.frequency != null) shader.frequency = Math.max(0, Math.min(0.5, patch.frequency));
        if (patch.speedX != null) shader.speed.x = Math.max(0, Math.min(2, patch.speedX));
        if (patch.speedZ != null) shader.speed.y = Math.max(0, Math.min(2, patch.speedZ));
        this._applyWorldFieldMotionConfig(commit);
        if (commit) (options.gui as any)?.refresh?.();
    }

    private _applyWorldFieldMotionConfig(commit = true) {
        this._normalizeShaderConfigInPlace();
        const prevSpeed = this.worldField.speed.clone();
        this._preserveFieldPhaseOnSpeedChange(
            prevSpeed,
            this.config.shaderMat.speed,
            this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : this.worldField.time,
        );
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials();
        this.syncFieldState(
            this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : this.worldField.time,
        );
        this._syncLodDebug();
        if (commit) this.saveConfig();
    }

    private _normalizeLodConfigInPlace(lod = this.config.lod) {
        // Identity вложенных debug И vertical_lod сохраняется: иначе GUI-секция
        // вертикали остаётся привязанной к осиротевшему объекту, а production
        // читает вечный enabled=false (identity-orphan баг).
        applyMorphMeshLodConfigInPlace(this.config.lod, normalizeMorphMeshLodConfig(lod));
    }

    private _normalizeRepresentationConfigInPlace(
        representation: unknown = this.config.representation,
    ) {
        const next = normalizeMorphMeshRepresentationConfig(
            representation && typeof representation === "object"
                ? representation as Partial<MorphMeshRepresentationConfig>
                : null,
        );
        Object.assign(this.config.representation, next);
    }

    private _normalizeShaderConfigInPlace() {
        const shader = this.config.shaderMat as any;
        const display = shader.display;
        if (display !== "flat" && display !== "wireframe" && display !== "hidden") {
            shader.display = shader.wirframe === true ? "wireframe" : "flat";
        }
        shader.opacity = Math.max(0, Math.min(1, Number(shader.opacity ?? 1)));
        shader.wirframe = shader.display === "wireframe";
        // Back-fill для старых сейвов: раньше terrain всегда рисовался DoubleSide.
        shader.doubleSide = shader.doubleSide !== false;
    }

    private _getSurfaceDisplayMode(): MorphMeshSurfaceDisplayMode {
        this._normalizeShaderConfigInPlace();
        return this.config.shaderMat.display as MorphMeshSurfaceDisplayMode;
    }

    private _getSurfaceOpacity() {
        this._normalizeShaderConfigInPlace();
        return this.config.shaderMat.opacity;
    }

    private _isTerrainSoftAlphaEnabled() {
        const material = this.config.environment.material;
        return this._isTerrainMaterialEnabled()
            && material.alpha_enabled === true
            && material.alpha_mode === "soft"
            // При нулевой силе shader возвращает alpha=1 для каждого fragment.
            // Материал тоже должен вернуться в opaque pass с depthWrite=true,
            // иначе полностью непрозрачная земля всё ещё теряет Z-буфер.
            && material.alpha_strength > 0.0001;
    }

    private _isTerrainDitherOpacityEnabled() {
        return this._isTerrainMaterialEnabled()
            && this.config.environment.material.opacity_composite === "dither";
    }

    private _isSurfaceTransparent() {
        if (this._isTerrainDitherOpacityEnabled()) return false;
        return this._getSurfaceOpacity() < 1 || this._isTerrainSoftAlphaEnabled();
    }

    private _shouldUseDepthProxy() {
        // The legacy cloud mask is kept for old flat presets. Environment PBR
        // opacity must expose the actual sky/background, so an opaque depth-only
        // proxy would defeat the requested transparency.
        return this._getSurfaceOpacity() < 1 && !this._isTerrainMaterialEnabled();
    }

    /** Whether an underside cloud can rely on the currently rendered surface depth. */
    isCloudIslandDepthCapSafe() {
        if (!this._shouldBuildSurfaceMeshes()) return false;
        return this._shouldUseDepthProxy() || !this._isSurfaceTransparent();
    }

    private _isEnvironmentEnabled() {
        return this.config.environment.enabled === true;
    }

    private _isTerrainHeightEnabled() {
        return this._isEnvironmentEnabled() && this.config.environment.terrain.enabled === true;
    }

    private _isTerrainMaterialEnabled() {
        return this._isEnvironmentEnabled()
            && this.config.environment.material.source === "environment"
            && this.config.environment.material.enabled === true;
    }

    private _isEnvironmentSunEnabled() {
        const sun = this.config.environment.sun;
        return this._isEnvironmentEnabled()
            && (this._hasExternalSunDirection || sun.enabled === true || sun.shadows.enabled === true);
    }

    get environmentSunGuiFolder() {
        return this._environmentSunGuiFolder;
    }

    get environmentGuiFolder() {
        return this._environmentGuiFolder;
    }

    get environmentWindGuiFolder() {
        return this._environmentWindGuiFolder;
    }

    get surfaceObjectsGuiFolder() {
        return this._surfaceObjectsGuiFolder;
    }

    get localSurfaceObjectLayoutGuiFolder() {
        return this._localSurfaceObjectLayoutGuiFolder;
    }

    setSurfaceObjectChunkHostAvailability(
        _available: boolean,
        _unavailableReason = "Центральная страница Chunks → Objects не подключена",
    ) {
        // Compatibility hook for the composition root. The owner projection is
        // now an ordinary local Folder and is never gated by the central page.
    }

    getSurfaceObjectChunkRepresentationSnapshot() {
        return this.surfaceObjectChunkRepresentationProvider
            .getMorphMeshScatterChunkRepresentationSnapshot();
    }

    setSurfaceObjectSchematicHostAvailability(available: boolean, unavailableReason = "") {
        this.surfaceObjectChunkRepresentationProvider.setSchematicHostAvailability(
            available,
            unavailableReason,
        );
    }

    getScatterDebugChunks() {
        return this._environmentScatter.getDebugChunks();
    }

    forEachScatterDebugPoint(
        visit: Parameters<MorphMeshEnvironmentScatter["forEachDebugPoint"]>[0],
    ) {
        this._environmentScatter.forEachDebugPoint(visit);
    }

    /** Active sun whose already-rendered shadow map can be reused by local effects. */
    getEnvironmentShadowLight(): THREE.DirectionalLight | null {
        const light = this._environmentSun;
        return light?.visible && light.castShadow ? light : null;
    }

    /**
     * CloudField передаёт каноническое направление и уже разрешённые цвет/яркость.
     * Отсутствующие optional-значения сохраняют legacy fallback для standalone MorphMesh.
     */
    setCloudSunRuntime(
        direction: Vector3 | null | undefined,
        dayFactor = 1,
        color?: THREE.ColorRepresentation | null,
        resolvedIntensity?: number | null,
    ) {
        this._hasExternalSunDirection = !!direction;
        if (direction) this._externalSunDirection.copy(direction).normalize();
        this._externalSunDayFactor = Math.max(0, Math.min(1, Number(dayFactor) || 0));
        this._hasExternalSunColor = !!direction && color != null;
        if (this._hasExternalSunColor) this._externalSunColor.set(color!);
        const intensity = Number(resolvedIntensity);
        this._hasExternalSunIntensity = !!direction && resolvedIntensity != null && Number.isFinite(intensity);
        if (this._hasExternalSunIntensity) this._externalSunIntensity = Math.max(0, intensity);
    }

    private _shouldBuildSurfaceMeshes() {
        return this.config.enable
            && this._getSurfaceDisplayMode() !== "hidden"
            && this._getSurfaceOpacity() > 0;
    }

    private _applyStoredConfigInPlace(storedConfig: any, rawStoredConfig: any = storedConfig) {
        if (!storedConfig || typeof storedConfig !== 'object') return;

        this.config.enable = storedConfig.enable ?? this.config.enable;
        this._normalizeLodConfigInPlace(storedConfig.lod);
        this._normalizeRepresentationConfigInPlace(rawStoredConfig?.representation);

        applyMorphMeshEnvironmentConfigInPlace(
            this.config.environment,
            storedConfig.environment ?? null,
        );

        const nextShaderConfig = storedConfig.shaderMat ?? {};
        const speed = this.config.shaderMat.speed;

        Object.assign(this.config.shaderMat, nextShaderConfig);
        speed.set(
            nextShaderConfig.speed?.x ?? speed.x,
            nextShaderConfig.speed?.y ?? speed.y
        );
        this.config.shaderMat.speed = speed;
        this._normalizeShaderConfigInPlace();
    }



    constructor(worldField: WorldField | null = null) {
        super()
        this.add(this._environmentScatter);
        this.add(this._scaleReference);
        this.add(this._surfaceCarrier);
        this.worldField = worldField ?? new WorldField();
        // Сохраняем публичные ссылки для совместимости с текущим кодом.
        this.fieldOffset = this.worldField.fieldOffset;
        this.dPosMap_time = this.worldField.dPosMapTime;

        const rawStoredConfig = options.Get('morphMesh_config', null);
        const storedConfig = options.Read('morphMesh_config', this.config, true);
        this._applyStoredConfigInPlace(storedConfig, rawStoredConfig);
        this._normalizeLodConfigInPlace();
        this._normalizeRepresentationConfigInPlace();
        this.surfaceObjectChunkRepresentationProvider.setAuthoredSchematicSource(
            this.surfaceObjectAuthoredSchematicSource,
        );
        this._syncSurfaceLayoutRuntime();

        this.position.x = this._getMainChunkSize() * 0.3;
        if (this._shouldBuildSurfaceMeshes()) {
            this._rebuildSurfaceMeshes(true);
            this._applyShaderConfigToMaterials();
        }

        if (this.config.enable) {
            this.syncFieldState();
        } else {
            this.releaseSurfaceResources();
            this._syncWorldFieldState();
        }
    }

    private _getMainChunkSize() {
        return Math.max(1, Number(this.worldField.chunkConfig.chunkSize) || 1);
    }

    private _getActiveSurfaceWindowMode() {
        return this.config.lod.far_window;
    }

    private _getRecommendedWorldWindowMode() {
        const surfaceWindow = windowModeToSize(this._getActiveSurfaceWindowMode());
        // Рекомендация только для диагностики.
        // Автоматически менять размер окна мира нельзя: глобальная чанковая схема уже стабильна.
        return surfaceWindow + 2;
    }

    private _warnIfWorldFieldWindowTooSmall() {
        const surfaceWindow = windowModeToSize(this._getActiveSurfaceWindowMode());
        const worldWindow = normalizeWorldDataWindowSize(this.worldField.chunkConfig.ch_size);
        const recommendedWindow = this._getRecommendedWorldWindowMode();

        if (worldWindow >= recommendedWindow) {
            this._worldWindowWarningKey = "";
            return;
        }

        const warningKey = `${surfaceWindow}|${worldWindow}|${recommendedWindow}`;
        if (warningKey === this._worldWindowWarningKey) return;
        this._worldWindowWarningKey = warningKey;

        console.warn("[MorphMesh][window_too_small]", {
            surfaceWindow,
            worldWindow,
            recommendedWindow,
            reason: "runtime world window has no safe padding around visible surface; rebuild hitch may appear on field window boundary",
        });
    }

    private _getRenderWindowSize() {
        const wanted = windowModeToSize(this._getActiveSurfaceWindowMode());
        const available = normalizeWorldDataWindowSize(this.worldField.chunkConfig.ch_size);
        return Math.max(1, Math.min(wanted, available));
    }

    private _getLodLayout(): MorphMeshLodLayout {
        this._normalizeLodConfigInPlace();
        return createMorphMeshLodLayout(
            this.config.lod,
            normalizeWorldDataWindowSize(this.worldField.chunkConfig.ch_size),
            this._verticalLodTier,
        );
    }

    /**
     * Вертикальная политика (амендмент §3.1): |дистанция по Y| canonical
     * ГЕРОЯ от фактической поверхности в клетках выбирает tier
     * near/fit/far/off с гистерезисом — hero-driven geometry policy, как и
     * residency. Камера больше НЕ входит в метрику: она остаётся только
     * frustum/visible/submitted. Tier понижает пер-band разрешение секторов
     * через обычный stateKey-rebuild; при off поверхность остаётся на
     * Far-разрешении и не исчезает (дыра в мире хуже низкополигональной земли).
     */
    private _syncVerticalLodTier() {
        const config = this.config.lod.vertical_lod;
        if (!config.enabled || !this._traceHeroWorldValid) {
            this._verticalLodTier = "near";
            this._surfaceLayoutRuntime.vertical_lod = config.enabled ? "No hero" : "Off";
            this._surfaceLayoutRuntime.altitude_cells = 0;
            return;
        }
        const surfaceY = this.worldField.sampleHeightWorld(this._traceHeroWorld);
        // B.4: метрика — |дистанция по Y| (общий helper), не «высота над
        // поверхностью»: из-под мира тот же tier, что сверху с той же дистанции.
        const chunkSize = Math.max(0.0001, Number(this.worldField.chunkConfig.chunkSize) || 1);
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
        this._surfaceLayoutRuntime.vertical_lod = this._verticalLodTier;
        this._surfaceLayoutRuntime.altitude_cells = altitudeCells;
    }

    private _getForcedRepresentationLodBand(): MorphMeshLodBand | null {
        const mode = this.config.representation.mode;
        return mode === "near" || mode === "mid" || mode === "far"
            ? mode
            : null;
    }

    private _getForcedRepresentationResolution(band: MorphMeshLodBand) {
        const value = band === "near"
            ? this.config.lod.near_resolution
            : band === "mid"
                ? this.config.lod.mid_resolution
                : this.config.lod.far_resolution;
        return Math.max(2, Math.floor(value));
    }

    private _getActiveDebugLodLayout(): MorphMeshLodLayout {
        return this._getLodLayout();
    }

    private _syncSurfaceLayoutRuntime() {
        this._normalizeRepresentationConfigInPlace();
        const chunkSize = this._getMainChunkSize();
        const layout = this._getActiveDebugLodLayout();
        const forcedBand = this._getForcedRepresentationLodBand();
        const productionMode = "Near / Mid / Far";
        const representationState = this.chunkRepresentationProvider.refresh();
        this._surfaceLayoutRuntime.mode = forcedBand
            ? `${productionMode} · Force ${forcedBand}`
            : this.config.representation.mode === "map_schematic"
                ? representationState.effectiveMode === "map_schematic"
                    ? `${productionMode} · Map schematic`
                    : `${productionMode} · Map unavailable → Auto`
                : productionMode;
        this._surfaceLayoutRuntime.chunk_size = chunkSize;
        this._surfaceLayoutRuntime.near_width = layout.nearWindow * chunkSize;
        this._surfaceLayoutRuntime.mid_width = layout.midWindow * chunkSize;
        this._surfaceLayoutRuntime.far_width = layout.farWindow * chunkSize;
    }

    get surfaceLayoutGuiFolder() {
        return this._surfaceLayoutGuiFolder;
    }

    /** Каноническая object-side проекция; central Chunks mount её не заменяет. */
    get localSurfaceLayoutGuiFolder() {
        return this._localSurfaceLayoutGuiFolder;
    }

    get surfaceLayoutRuntime() {
        this._syncSurfaceLayoutRuntime();
        return this._surfaceLayoutRuntime;
    }

    getMorphMeshChunkRepresentationSnapshot() {
        return this.chunkRepresentationProvider.getMorphMeshChunkRepresentationSnapshot();
    }

    /**
     * Composition-root override for `Map · Schematic`. It hides only the
     * production carrier/depth meshes, preserving D traces and other Morph
     * children. Config, topology and GPU resources are not rebuilt.
     */
    setSchematicPresentationActive(active: boolean) {
        const next = active === true;
        if (this._schematicPresentationActive === next) return;
        this._schematicPresentationActive = next;
        this._setMeshesVisible(this.config.enable);
    }

    private _writeSurfaceWorldLayerAggregate(target: MorphWorldLayerAggregateState) {
        const worldField = this.worldField;
        const chunkSize = this._getMainChunkSize();
        // Canonical focus (Hero-адрес): HERO_MOVE и WORLD_SCROLL публикуют один
        // focusCell. Fallback на WorldField-центр, если integration hook ещё не
        // подключён. Реальный carrier-стриминг не пересеивается — это read-only
        // проекция (эталон Grass).
        const hasFocus = this._productionFocusValid;
        const focusCellX = hasFocus ? this._productionFocusCell.x : worldField.chunkDebug.centerChunkX;
        const focusCellZ = hasFocus ? this._productionFocusCell.z : worldField.chunkDebug.centerChunkZ;
        const availableWindow = normalizeWorldDataWindowSize(worldField.chunkConfig.ch_size);
        const farWindow = Math.min(this.config.lod.far_window, availableWindow);
        const nearWindow = Math.min(this.config.lod.near_window, farWindow);
        const midWindow = Math.max(nearWindow, Math.min(this.config.lod.mid_window, farWindow));
        worldField.layoutFieldToWorldPosition(
            0,
            0,
            worldField.origin.y,
            this._surfaceWorldLayerLayoutOrigin,
        );
        worldField.layoutFieldToWorldPosition(
            focusCellX * chunkSize,
            focusCellZ * chunkSize,
            worldField.origin.y,
            this._surfaceWorldLayerFocusWorld,
        );

        let visibleSectors = 0;
        this._surfaceMeshes.forEach(mesh => {
            if (mesh.visible) visibleSectors++;
        });

        target.enabled = this.config.enable === true;
        target.available = worldField.chunkConfig.enabled === true;
        target.unavailableReason = target.available ? "" : "WorldField data is disabled";
        // Пустой carrier не изобретает topology identity; следующий rebuild
        // опубликует уже существующий production state key.
        target.topologyRevision = this._surfaceStateKey || 0;
        target.originX = worldField.origin.x;
        target.originY = worldField.origin.y;
        target.originZ = worldField.origin.z;
        // MorphMesh имеет собственный production offset (0.3 chunk), а
        // layout transform добавляет WORLD_SCROLL. Оба остаются одной проекцией.
        target.layoutToWorldOffsetX = this.position.x
            + this._surfaceWorldLayerLayoutOrigin.x - worldField.origin.x;
        target.layoutToWorldOffsetY = this.position.y
            + this._surfaceWorldLayerLayoutOrigin.y - worldField.origin.y;
        target.layoutToWorldOffsetZ = this.position.z
            + this._surfaceWorldLayerLayoutOrigin.z - worldField.origin.z;
        target.presenceAuthorityOwnerId = null;
        target.metersPerWorldUnit = Math.max(0.001, this.config.environment.scale.meters_per_unit);
        target.cellSizeX = chunkSize;
        target.cellSizeY = chunkSize;
        target.cellSizeZ = chunkSize;
        target.focusSource = hasFocus ? "hero" : "custom";
        target.focusWorldX = this.position.x + this._surfaceWorldLayerFocusWorld.x;
        target.focusWorldY = this.position.y + this._surfaceWorldLayerFocusWorld.y;
        target.focusWorldZ = this.position.z + this._surfaceWorldLayerFocusWorld.z;
        target.focusCellX = focusCellX;
        target.focusCellY = 0;
        target.focusCellZ = focusCellZ;
        target.nearWindowXZ = nearWindow;
        target.midWindowXZ = midWindow;
        target.farWindowXZ = farWindow;
        target.preloadWindowXZ = null;
        target.plannedRecords = farWindow * farWindow;
        target.retainedRecords = this._surfaceMeshes.length;
        target.preparedRecords = this._surfaceMeshes.length;
        target.submittedRecords = visibleSectors;
        target.frustumVisibleRecords = visibleSectors;
        target.enteringRecords = 0;
        target.retiringRecords = 0;
        target.transitionRecords = 0;
        target.requestedInstances = 0;
        target.candidateInstances = 0;
        target.acceptedInstances = 0;
        target.residentInstances = 0;
        target.submittedInstances = 0;
        target.forcedReleaseRecords = 0;
        target.budget = null;
    }

    private _getSurfaceStateKey() {
        this._normalizeLodConfigInPlace();
        this._normalizeRepresentationConfigInPlace();
        const forcedBand = this._getForcedRepresentationLodBand();
        const forcedKey = forcedBand
            ? `${forcedBand}:${this._getForcedRepresentationResolution(forcedBand)}`
            : "auto";
        const layout = this._getLodLayout();
        return [
            "near_mid_far",
            this._getMainChunkSize().toFixed(6),
            layout.stateKey,
            forcedKey,
        ].join("|");
    }

    private _disposeSurfaceMeshes() {
        this._surfaceDepthMeshes.forEach(mesh => {
            this._surfaceCarrier.remove(mesh);
            (mesh.material as ShaderMaterial)?.dispose();
        });
        this._surfaceMeshes.forEach(mesh => {
            this._surfaceCarrier.remove(mesh);
            mesh.geometry?.dispose();
            const mat = mesh.material as ShaderMaterial;
            mat?.dispose();
            (mesh.customDepthMaterial as ShaderMaterial | null)?.dispose?.();
        });
        this._surfaceDepthMeshes = [];
        this._surfaceDepthMaterials = [];
        this._surfaceMeshes = [];
        this._surfaceMaterials = [];
        this.mesh = null;
        this._materialConfigDirty = true;
        this._lastMaterialConfigKey = "";
        this._surfaceStateKey = "";
        this._surfaceDirty = true;
        this._boundsStateKey = "";
    }

    releaseSurfaceResources() {
        this._disposeSurfaceMeshes();
        this._lodDebug?.hide();
        this.worldField.setSurfaceTextureDemand("morph_mesh", false);
        this._lastChunkSize = -1;
        this._lastChunkWindowMode = null;
        this._lastSurfaceWindowMode = null;
    }

    setEnabled(value: boolean) {
        this.config.enable = value === true;
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this.releaseSurfaceResources();
            this._syncWorldFieldState();
            this._syncLodDebug();
            return;
        }

        this._surfaceDirty = true;
        this._ensureSurfaceLayout();
        if (this._surfaceMaterials.length > 0) {
            this._applyShaderConfigToMaterials(true);
        }
        this.syncFieldState();
    }

    private _appendSurfaceSector({
        x,
        z,
        chunkSize,
        resolution,
        denseResolution,
        transitionEdge,
        band,
    }: {
        x: number;
        z: number;
        chunkSize: number;
        resolution: number;
        denseResolution?: number;
        transitionEdge?: CustomPlaneTransitionEdge | null;
        band: MorphMeshLodBand;
    }) {
        const fieldOffset = new Vector2(x * chunkSize, z * chunkSize);
        const geometry = new CustomPlaneGeometry({
            chunkSize,
            resolution,
            denseResolution,
            transitionEdge,
        });
        const material = this._createSurfaceMaterial(geometry.normalStep.clone(), fieldOffset);
        const sectorMesh = new Mesh(geometry, material);
        sectorMesh.position.set(fieldOffset.x, 0, fieldOffset.y);
        sectorMesh.visible = this.config.enable && this._getSurfaceDisplayMode() !== "hidden" && this._getSurfaceOpacity() > 0;
        sectorMesh.frustumCulled = true;
        sectorMesh.userData.morphLodBand = band;
        sectorMesh.customDepthMaterial = this._createSurfaceShadowMaterial(
            geometry.normalStep.clone(),
            fieldOffset,
        );
        sectorMesh.castShadow = false;
        sectorMesh.receiveShadow = false;

        // Прозрачная цветная поверхность не пишет depth. Отдельный дешёвый
        // depth-only proxy использует ту же геометрию и общие uniforms поля,
        // но собственный depth shader: screen-space небо получает корректную
        // пространственную маску, а alpha-смешивание MorphMesh остаётся прежним.
        const depthMaterial = this._createSurfaceDepthMaterial(
            geometry.normalStep.clone(),
            fieldOffset,
        );
        const depthMesh = new Mesh(geometry, depthMaterial);
        depthMesh.name = "MorphMeshDepthProxy";
        depthMesh.position.copy(sectorMesh.position);
        depthMesh.visible = sectorMesh.visible && this._shouldUseDepthProxy();
        depthMesh.frustumCulled = sectorMesh.frustumCulled;
        depthMesh.userData.morphDepthProxy = true;
        sectorMesh.userData.morphDepthProxy = depthMesh;

        this._surfaceMeshes.push(sectorMesh);
        this._surfaceMaterials.push(material);
        this._surfaceDepthMeshes.push(depthMesh);
        this._surfaceDepthMaterials.push(depthMaterial);
        this._surfaceCarrier.add(depthMesh);
        this._surfaceCarrier.add(sectorMesh);
        if (band === "near") {
            this.mesh = sectorMesh;
        }
    }

    private _rebuildSurfaceMeshes(force = false) {
        this._normalizeLodConfigInPlace();
        this._normalizeRepresentationConfigInPlace();
        const nextStateKey = this._getSurfaceStateKey();
        if (!force && this._surfaceStateKey === nextStateKey && this._surfaceMeshes.length > 0) return;

        this._disposeSurfaceMeshes();

        const chunkSize = this._getMainChunkSize();
        this.position.x = chunkSize * 0.3;
        const forcedBand = this._getForcedRepresentationLodBand();

        const layout = this._getLodLayout();
        for (let z = -layout.radius; z <= layout.radius; z++) {
            for (let x = -layout.radius; x <= layout.radius; x++) {
                const band = forcedBand ?? getMorphMeshLodBand(x, z, layout);
                const resolution = forcedBand
                    ? this._getForcedRepresentationResolution(forcedBand)
                    : layout.resolutions[band];
                const transition = forcedBand
                    ? null
                    : getMorphMeshLodTransition(x, z, layout);
                this._appendSurfaceSector({
                    x,
                    z,
                    chunkSize,
                    resolution,
                    denseResolution: transition?.denseResolution,
                    transitionEdge: transition?.edge,
                    band,
                });
            }
        }

        if (!this.mesh && this._surfaceMeshes.length > 0) {
            this.mesh = this._surfaceMeshes[0];
        }

        this._surfaceStateKey = nextStateKey;
        this._surfaceDirty = false;
        this._lastChunkSize = this._getMainChunkSize();
        this._lastChunkWindowMode = this.worldField.chunkConfig.ch_size;
        this._lastSurfaceWindowMode = this._getActiveSurfaceWindowMode();
        this._materialConfigDirty = true;
    }

    private _ensureSurfaceLayout() {
        this._syncSurfaceLayoutRuntime();
        if (!this._shouldBuildSurfaceMeshes()) {
            if (this._surfaceMeshes.length > 0) {
                this._disposeSurfaceMeshes();
            }
            return;
        }

        this._warnIfWorldFieldWindowTooSmall();

        const chunkSize = this._getMainChunkSize();
        const chunkWindowMode = this.worldField.chunkConfig.ch_size;
        const surfaceWindowMode = this._getActiveSurfaceWindowMode();
        const nextStateKey = this._getSurfaceStateKey();
        if (nextStateKey !== this._surfaceStateKey) {
            this._surfaceDirty = true;
        }

        if (this._surfaceDirty ||
            chunkSize !== this._lastChunkSize ||
            chunkWindowMode !== this._lastChunkWindowMode ||
            surfaceWindowMode !== this._lastSurfaceWindowMode ||
            this._surfaceMeshes.length === 0) {
            this._rebuildSurfaceMeshes(true);
        }
    }

    // Общие uniform-объекты для всех секторных материалов (Phase 2b).
    // Все сектора рисуют одно и то же поле, поэтому per-frame значения
    // (время/фаза/текстура высот/камера) биндятся ОДИН раз в общий объект,
    // а не в цикле по каждому из ch_size² материалов. Per-sector остаются
    // только uMeshFieldOffset и uNormalSampleStep.
    private _sharedFieldUniforms: (WorldFieldUniforms & WorldFieldHeightTextureUniforms & WorldFieldAnalyticHeightUniforms & {
        cameraPos: THREE.IUniform<Vector3>;
        uTerrainFlowOffset: THREE.IUniform<Vector2>;
    }) | null = null;

    private _ensureSharedFieldUniforms() {
        if (this._sharedFieldUniforms) return this._sharedFieldUniforms;
        const shader = this.config.shaderMat;
        this._sharedFieldUniforms = {
            time: { value: 0 },
            amplitude: { value: shader.amplitude },
            frequency: { value: shader.frequency },
            speed: { value: shader.speed.clone() },
            uFieldOffset: { value: new THREE.Vector2() },
            uDPosMap_time: { value: new THREE.Vector2() },
            uDpos: { value: new Vector3(-5, -0.02, 0) },
            uTexture_height: { value: null },
            uTexture_size: { value: 0 },
            uTexture_px: { value: 0 },
            uTexture_offset: { value: new THREE.Vector2() },
            uTexture_ring_offset: { value: new THREE.Vector2() },
            uTexture_window_chunks: { value: 1 },
            uTexture_chunk_resolution: { value: 1 },
            uMeshFieldOffset: { value: new THREE.Vector2() },
            ...createWorldFieldAnalyticHeightUniforms(),
            uTerrainFlowOffset: { value: this._terrainFlowOffset },
            cameraPos: { value: new Vector3() },
        } as WorldFieldUniforms & WorldFieldHeightTextureUniforms & WorldFieldAnalyticHeightUniforms & {
            cameraPos: THREE.IUniform<Vector3>;
            uTerrainFlowOffset: THREE.IUniform<Vector2>;
        };
        return this._sharedFieldUniforms;
    }

    private _createSurfaceMaterial(normalSampleStep: Vector2, meshFieldOffset: Vector2) {
        const shader = this.config.shaderMat;
        const opacity = this._getSurfaceOpacity();
        const shared = this._ensureSharedFieldUniforms();
        const terrainMaterialEnabled = this._isTerrainMaterialEnabled();

        const uniforms = {
            ...THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
            ...(terrainMaterialEnabled ? createMorphMeshTerrainUniforms(this.config.environment) : {}),
            // Ссылки на общие IUniform-объекты (одни и те же для всех секторов).
            time: shared.time,
            amplitude: shared.amplitude,
            frequency: shared.frequency,
            speed: shared.speed,
            uFieldOffset: shared.uFieldOffset,
            uDPosMap_time: shared.uDPosMap_time,
            uDpos: shared.uDpos,
            uTexture_height: shared.uTexture_height,
            uTexture_size: shared.uTexture_size,
            uTexture_px: shared.uTexture_px,
            uTexture_offset: shared.uTexture_offset,
            uTexture_ring_offset: shared.uTexture_ring_offset,
            uTexture_window_chunks: shared.uTexture_window_chunks,
            uTexture_chunk_resolution: shared.uTexture_chunk_resolution,
            // Амплитуда текстурной ветки displace_text.glsl. Без неё uniform
            // равен нулю и вся поверхность внутри атласа высот рисуется плоской.
            uTexture_amplitude: shared.uTexture_amplitude,
            uWorldFieldAnalyticMeta: shared.uWorldFieldAnalyticMeta,
            uWorldFieldTerrainSeedDetail: shared.uWorldFieldTerrainSeedDetail,
            uWorldFieldTerrainWarpMacro: shared.uWorldFieldTerrainWarpMacro,
            uWorldFieldTerrainHillsRidge: shared.uWorldFieldTerrainHillsRidge,
            uTerrainFlowOffset: shared.uTerrainFlowOffset,
            cameraPos: shared.cameraPos,
            // Per-sector uniforms.
            uMeshFieldOffset: { value: meshFieldOffset.clone() },
            // Environment albedo не должен умножаться на legacy blue diffuse.
            diffuse: { value: new Color(terrainMaterialEnabled ? 0xffffff : shader.diffuse) },
            roughness: { value: shader.roughness },
            // Environment terrain is dielectric. Legacy metalness is retained
            // only for the old MorphMesh material.
            metalness: { value: terrainMaterialEnabled ? 0 : shader.metalness },
            cameraDens: { value: shader.cameraDens },
            cameraDensDepth: { value: shader.cameraDensDepth },
            cameraDensSize: { value: shader.cameraDensSize },
            cameraRad: { value: shader.cameraRad },
            target: { value: new Vector3() },
            uDistortionFrequency: { value: shader.uDistortionFrequency },
            uDistortionStrength: { value: shader.uDistortionStrength },
            uDisplacementFrequency: { value: shader.uDisplacementFrequency },
            uDisplacementStrength: { value: shader.uDisplacementStrength },
            // Для точной нормали в vertex-шейдере для каждого сектора.
            uNormalSampleStep: { value: normalSampleStep },
            // Dedicated alpha avoids ShaderLib physical/OPAQUE overrides.
            uMorphSurfaceOpacity: { value: opacity },
        };

        const vertexShader = monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
            header: `
uniform vec2 uNormalSampleStep;
${terrainMaterialEnabled ? MORPH_TERRAIN_VERTEX_VARYINGS : ''}
// adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html

${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}
${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/WorldField/analytic_height.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}

float displaceLight(vec3 pos){
    return getPosInMesh(vec2(pos.x, pos.z));
}

vec2 getSurfaceNormalStep() {
    float textureStep = uTexture_px * uTexture_size;
    if (textureStep > 0.0) {
        return vec2(textureStep);
    }
    return uNormalSampleStep;
}
`,
            main: `
    vec2 normalStep = getSurfaceNormalStep();
    float centerHeight = displaceLight(position);
    float heightLeft = displaceLight(position - vec3(normalStep.x, 0.0, 0.0));
    float heightRight = displaceLight(position + vec3(normalStep.x, 0.0, 0.0));
    float heightBack = displaceLight(position - vec3(0.0, 0.0, normalStep.y));
    float heightFront = displaceLight(position + vec3(0.0, 0.0, normalStep.y));

    vec3 displacedPosition = position + vec3(0.0, centerHeight, 0.0);
    vec3 displacedTangent = vec3(normalStep.x * 2.0, heightRight - heightLeft, 0.0);
    vec3 displacedBitangent = vec3(0.0, heightFront - heightBack, normalStep.y * 2.0);
    vec3 displacedNormal = normalize(cross(displacedBitangent, displacedTangent));
    ${terrainMaterialEnabled ? MORPH_TERRAIN_VERTEX_ASSIGN : ''}
`,
            '#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
                'vec3 transformedNormal = objectNormal;',
                `vec3 transformedNormal = displacedNormal;`
            ),
            '#include <displacementmap_vertex>': `
        transformed = displacedPosition;`,
        });
        const fragmentShader = terrainMaterialEnabled
            ? monkeyPatch(THREE.ShaderChunk.meshphysical_frag, {
                header: MORPH_TERRAIN_FRAGMENT_HEADER,
                '#include <map_fragment>': MORPH_TERRAIN_MAP_FRAGMENT,
                '#include <roughnessmap_fragment>': MORPH_TERRAIN_ROUGHNESS_FRAGMENT,
                '#include <normal_fragment_maps>': MORPH_TERRAIN_NORMAL_FRAGMENT,
                '#include <opaque_fragment>': MORPH_TERRAIN_OPACITY_FRAGMENT,
            })
            : THREE.ShaderChunk.meshphysical_frag;

        // ShaderMaterial does not copy Material.opacity back into the cloned
        // ShaderLib uniform. Seed the actual fragment alpha explicitly.
        if ((uniforms as any).opacity) (uniforms as any).opacity.value = opacity;

        const material = new ShaderMaterial({
            lights: true,
            // Terrain смотрят сверху; FrontSide экономит растеризацию обратных граней.
            side: shader.doubleSide !== false ? THREE.DoubleSide : THREE.FrontSide,
            wireframe: this._getSurfaceDisplayMode() === "wireframe",
            transparent: this._isSurfaceTransparent(),
            opacity,
            depthWrite: !this._isSurfaceTransparent(),
            blending: THREE.NormalBlending,
            premultipliedAlpha: false,
            defines: {
                STANDARD: '',
                PHYSICAL: '',
            },
            uniforms,
            vertexShader,
            fragmentShader,
        });
        material.name = terrainMaterialEnabled
            ? `MorphMeshSurfacePBR:${this.config.environment.material.theme}`
            : "MorphMeshSurfaceLegacy";
        return material;
    }

    private _createSurfaceDepthMaterial(normalSampleStep: Vector2, meshFieldOffset: Vector2) {
        // Обычный depth-proxy рисуется раньше освещённой поверхности. Он не должен
        // переиспользовать physical shader или light-uniform wrappers: при новом
        // DirectionalLight с тенью proxy иначе запросит directionalLightShadows
        // раньше, чем WebGLLights успеет заполнить этот массив.
        const material = this._createSurfaceShadowMaterial(normalSampleStep, meshFieldOffset);
        material.name = "MorphMeshSurfaceDepthProxy";
        material.colorWrite = false;
        material.toneMapped = false;
        return material;
    }

    private _createSurfaceShadowMaterial(normalSampleStep: Vector2, meshFieldOffset: Vector2) {
        const shared = this._ensureSharedFieldUniforms();
        const uniforms = {
            ...THREE.UniformsUtils.clone(THREE.ShaderLib.depth.uniforms),
            time: shared.time,
            amplitude: shared.amplitude,
            frequency: shared.frequency,
            speed: shared.speed,
            uFieldOffset: shared.uFieldOffset,
            uDPosMap_time: shared.uDPosMap_time,
            uDpos: shared.uDpos,
            uTexture_height: shared.uTexture_height,
            uTexture_size: shared.uTexture_size,
            uTexture_px: shared.uTexture_px,
            uTexture_offset: shared.uTexture_offset,
            uTexture_ring_offset: shared.uTexture_ring_offset,
            uTexture_window_chunks: shared.uTexture_window_chunks,
            uTexture_chunk_resolution: shared.uTexture_chunk_resolution,
            // Амплитуда текстурной ветки displace_text.glsl. Без неё uniform
            // равен нулю и вся поверхность внутри атласа высот рисуется плоской.
            uTexture_amplitude: shared.uTexture_amplitude,
            uWorldFieldAnalyticMeta: shared.uWorldFieldAnalyticMeta,
            uWorldFieldTerrainSeedDetail: shared.uWorldFieldTerrainSeedDetail,
            uWorldFieldTerrainWarpMacro: shared.uWorldFieldTerrainWarpMacro,
            uWorldFieldTerrainHillsRidge: shared.uWorldFieldTerrainHillsRidge,
            uMeshFieldOffset: { value: meshFieldOffset.clone() },
            uNormalSampleStep: { value: normalSampleStep },
        };
        const material = new ShaderMaterial({
            uniforms,
            defines: {
                DEPTH_PACKING: THREE.RGBADepthPacking,
            },
            vertexShader: monkeyPatch(THREE.ShaderLib.depth.vertexShader, {
                header: `
${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}
${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/WorldField/analytic_height.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}
`,
                main: `
    float morphShadowHeight = getPosInMesh(position.xz);
    vec3 morphShadowPosition = position + vec3(0.0, morphShadowHeight, 0.0);
`,
                '#include <begin_vertex>': 'vec3 transformed = morphShadowPosition;',
            }),
            fragmentShader: THREE.ShaderLib.depth.fragmentShader,
            side: this.config.shaderMat.doubleSide !== false ? THREE.DoubleSide : THREE.FrontSide,
            depthTest: true,
            depthWrite: true,
        });
        material.name = "MorphMeshSurfaceShadowDepth";
        return material;
    }

    private _setMeshesVisible(value: boolean) {
        const visible = value
            && !this._schematicPresentationActive
            && this._getSurfaceDisplayMode() !== "hidden"
            && this._getSurfaceOpacity() > 0;
        this._surfaceMeshes.forEach(mesh => {
            mesh.visible = visible;
            const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
            if (depthProxy) depthProxy.visible = visible && this._shouldUseDepthProxy();
        });
    }

    private _syncCameraFrustumVisibility(camera: Camera) {
        const surfaceVisible = this.config.enable
            && !this._schematicPresentationActive
            && this._getSurfaceDisplayMode() !== "hidden"
            && this._getSurfaceOpacity() > 0;
        if (!surfaceVisible) {
            this._surfaceMeshes.forEach(mesh => {
                mesh.visible = false;
                const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
                if (depthProxy) depthProxy.visible = false;
            });
            return;
        }

        this._normalizeLodConfigInPlace();
        camera.updateWorldMatrix(true, false);
        this.tmpCameraPos.setFromMatrixPosition(camera.matrixWorld);
        // Off означает честное «не отсекать». Делегировать скрытое отсечение
        // Three.js здесь нельзя: режим нужен для прямого сравнения всех секторов.
        if (!this.config.lod.frustum_visibility) {
            this._surfaceMeshes.forEach(mesh => {
                mesh.frustumCulled = false;
                mesh.visible = true;
                const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
                if (depthProxy) {
                    depthProxy.frustumCulled = false;
                    depthProxy.visible = this._shouldUseDepthProxy();
                }
            });
            return;
        }

        // ArrayCamera (WebXR) имеет отдельный frustum на каждый глаз; там оставляем
        // штатный per-subcamera culling Three.js вместо одного общего frustum.
        if ((camera as any).isArrayCamera === true) {
            this._surfaceMeshes.forEach(mesh => {
                mesh.frustumCulled = true;
                mesh.visible = true;
                const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
                if (depthProxy) {
                    depthProxy.frustumCulled = true;
                    depthProxy.visible = this._shouldUseDepthProxy();
                }
            });
            return;
        }

        this._surfaceProjectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._surfaceFrustum.setFromProjectionMatrix(this._surfaceProjectionView);
        this.updateWorldMatrix(true, false);
        this._surfaceCarrier.updateWorldMatrix(false, true);

        this._surfaceMeshes.forEach(mesh => {
            const sphere = mesh.geometry.boundingSphere;
            if (!sphere) {
                mesh.geometry.computeBoundingSphere();
            }
            mesh.updateWorldMatrix(false, false);
            mesh.frustumCulled = false;
            this._surfaceWorldSphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
            mesh.visible = this._surfaceFrustum.intersectsSphere(this._surfaceWorldSphere);
            const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
            if (depthProxy) {
                depthProxy.frustumCulled = false;
                depthProxy.visible = mesh.visible && this._shouldUseDepthProxy();
            }
        });
    }

    private _syncLodDebug() {
        const debug = this.config.lod.debug;
        if (!debug.enabled) {
            this._lodDebug?.hide();
            return;
        }

        if (!this._lodDebug) {
            this._lodDebug = new MorphMeshLodDebug();
            this.add(this._lodDebug);
        }
        const layout = this._getActiveDebugLodLayout();
        const verticalLod = this.config.lod.vertical_lod;
        // Canonical cell + масштаб берём из ProductionFocus (unwrapped layout),
        // чтобы HERO_MOVE и WORLD_SCROLL давали одинаковый focus. Без wiring focus
        // остаётся invalid — trace дегрейдится к origin-anchored (не ломается).
        const cellSize = this._productionFocusValid
            ? this._productionFocusCellSize
            : this._getMainChunkSize();
        // Центр canonical focus-cell в мировых координатах → в MorphMesh-local.
        // Непрерывное движение уходит только в transform trace-root (updateSurface),
        // геометрия остаётся локальной к focus-cell.
        const worldCenterX = this._productionFocusValid
            ? this._productionFocusOrigin.x
                + this._productionFocusCell.x * cellSize
                + this._productionFocusScroll.x
            : this.position.x;
        const worldCenterZ = this._productionFocusValid
            ? this._productionFocusOrigin.z
                + this._productionFocusCell.z * cellSize
                + this._productionFocusScroll.z
            : this.position.z;
        // Центр основной focus-клетки в MorphMesh-local остаётся world/content
        // trace. Hero Probe добавляется отдельно и не переносит эту сетку.
        const focusCellCenterX = worldCenterX - this.position.x;
        const focusCellCenterZ = worldCenterZ - this.position.z;
        const baseY = Math.abs(Number(this.config.shaderMat.amplitude) || 0)
            + 0.12 + debug.height_offset - this.position.y;
        this._lodDebug.sync({
            cellSize,
            nearWindow: layout.nearWindow,
            midWindow: layout.midWindow,
            farWindow: layout.farWindow,
            focusCellX: this._productionFocusValid ? this._productionFocusCell.x : 0,
            focusCellZ: this._productionFocusValid ? this._productionFocusCell.z : 0,
            centerX: worldCenterX - this.position.x,
            centerZ: worldCenterZ - this.position.z,
            baseY,
            configRevision: [
                cellSize,
                layout.nearWindow,
                layout.midWindow,
                layout.farWindow,
                verticalLod.near_end_cells,
                verticalLod.fit_end_cells,
                verticalLod.far_end_cells,
                debug.height_offset,
            ].join("|"),
            // Planned vertical bounds доступны независимо от runtime enable
            // (правило «Planned D независим от production master»). Показ гейтит
            // дочерний Vertical D.
            verticalDebugEnabled: debug.vertical_lod_enabled,
            verticalLod: {
                nearEndCells: verticalLod.near_end_cells,
                fitEndCells: verticalLod.fit_end_cells,
                farEndCells: verticalLod.far_end_cells,
            },
            // Фактическое production-состояние вертикали (не пересчёт в debug).
            activeVerticalLevelId: surfaceVerticalLodTraceLevelId(this._verticalLodTier),
            focusCell: {
                enabled: debug.show_focus_cell === true,
                centerX: focusCellCenterX,
                centerZ: focusCellCenterZ,
                heroOffsetY: this._traceHeroWorldValid
                    ? (this._traceHeroWorld.y - this.position.y) - baseY
                    : 0,
            },
            heroProbe: {
                enabled: debug.hero_probe === true,
                valid: this._traceHeroWorldValid,
                centerX: this._traceHeroWorld.x - this.position.x,
                centerY: this._traceHeroWorld.y - this.position.y,
                centerZ: this._traceHeroWorld.z - this.position.z,
            },
            effective: {
                enabled: debug.effective_zones === true,
                // Вертикальная стадия от canonical Hero (не камеры): один семпл
                // поверхности под героем, только при включённом Effective.
                verticalZone: debug.effective_zones === true && this._traceHeroWorldValid
                    ? resolveEffectiveVerticalZoneFromWorld(
                        this._traceHeroWorld.y,
                        this.worldField.sampleHeightWorld(this._traceHeroWorld),
                        this.worldField.origin.y,
                        cellSize,
                        verticalLod,
                        this._effectiveVerticalLatch,
                    )
                    : "near",
            },
        });
    }

    private _forEachSurfaceMaterial(cb: (mat: ShaderMaterial) => void) {
        this._surfaceMaterials.forEach(mat => cb(mat));
    }

    private _getMaterialConfigKey() {
        const shader = this.config.shaderMat;
        const environment = this.config.environment;
        const terrainMaterial = environment.material;
        return [
            this._getSurfaceDisplayMode(),
            this._getSurfaceOpacity().toFixed(6),
            shader.doubleSide !== false ? "ds" : "fs",
            shader.diffuse,
            shader.roughness.toFixed(6),
            shader.metalness.toFixed(6),
            shader.cameraDens.toFixed(6),
            shader.cameraDensDepth.toFixed(6),
            shader.cameraDensSize.toFixed(6),
            shader.cameraRad.toFixed(6),
            shader.uDistortionFrequency.toFixed(6),
            shader.uDistortionStrength.toFixed(6),
            shader.uDisplacementFrequency.toFixed(6),
            shader.uDisplacementStrength.toFixed(6),
            this._isTerrainMaterialEnabled() ? "terrain" : "legacy",
            environment.biome,
            terrainMaterial.theme,
            environment.scale.meters_per_unit.toFixed(6),
            terrainMaterial.texture_scale.toFixed(6),
            terrainMaterial.ground_tile.toFixed(6),
            terrainMaterial.transition_tile.toFixed(6),
            terrainMaterial.rock_tile.toFixed(6),
            terrainMaterial.patch_size.toFixed(6),
            terrainMaterial.transition_strength.toFixed(6),
            terrainMaterial.rock_coverage.toFixed(6),
            terrainMaterial.slope_influence.toFixed(6),
            terrainMaterial.debug_view,
            terrainMaterial.slope_start.toFixed(6),
            terrainMaterial.slope_end.toFixed(6),
            terrainMaterial.geology_scale.toFixed(6),
            terrainMaterial.geology_strength.toFixed(6),
            terrainMaterial.gravel_strength.toFixed(6),
            terrainMaterial.normal_strength.toFixed(6),
            terrainMaterial.roughness_floor.toFixed(6),
            terrainMaterial.alpha_enabled ? "alpha" : "solid",
            terrainMaterial.alpha_mode,
            terrainMaterial.alpha_source,
            terrainMaterial.alpha_invert ? "invert" : "normal",
            terrainMaterial.alpha_strength.toFixed(6),
            terrainMaterial.alpha_cutoff.toFixed(6),
            terrainMaterial.alpha_softness.toFixed(6),
            terrainMaterial.alpha_height_min_m.toFixed(6),
            terrainMaterial.alpha_height_max_m.toFixed(6),
            terrainMaterial.opacity_composite,
        ].join("|");
    }

    private _applyShaderConfigToMaterials(force = false) {
        const nextKey = this._getMaterialConfigKey();
        if (!force && !this._materialConfigDirty && this._lastMaterialConfigKey === nextKey) {
            // TextureLoader finishes asynchronously. Keep the cheap sampler
            // readiness sync alive even when scalar material config is stable.
            if (this._isTerrainMaterialEnabled()) {
                this._forEachSurfaceMaterial(material => {
                    updateMorphMeshTerrainUniforms(material.uniforms, this.config.environment);
                });
            }
            return;
        }

        const displayMode = this._getSurfaceDisplayMode();
        const opacity = this._getSurfaceOpacity();
        const wireframe = displayMode === "wireframe";
        const transparent = this._isSurfaceTransparent();
        const depthWrite = !transparent;
        const side = this.config.shaderMat.doubleSide !== false ? THREE.DoubleSide : THREE.FrontSide;
        this._forEachSurfaceMaterial(material => {
            // side — рендер-стейт, перекомпиляция шейдера не требуется.
            if (material.side !== side) {
                material.side = side;
            }
            if (material.wireframe !== wireframe) {
                material.wireframe = wireframe;
                material.needsUpdate = true;
            }
            if (material.transparent !== transparent) {
                material.transparent = transparent;
                material.needsUpdate = true;
            }
            if (material.depthWrite !== depthWrite) {
                material.depthWrite = depthWrite;
                material.needsUpdate = true;
            }
            if (material.opacity !== opacity) {
                material.opacity = opacity;
                material.needsUpdate = true;
            }

            const uniforms = material.uniforms;
            if (uniforms.opacity) uniforms.opacity.value = opacity;
            if (uniforms.uMorphSurfaceOpacity) uniforms.uMorphSurfaceOpacity.value = opacity;
            uniforms.diffuse.value.set(this._isTerrainMaterialEnabled() ? 0xffffff : this.config.shaderMat.diffuse);
            uniforms.roughness.value = this.config.shaderMat.roughness;
            if (uniforms.metalness) uniforms.metalness.value = this._isTerrainMaterialEnabled()
                ? 0
                : this.config.shaderMat.metalness;

            uniforms.cameraDens.value = this.config.shaderMat.cameraDens;
            uniforms.cameraDensDepth.value = this.config.shaderMat.cameraDensDepth;
            uniforms.cameraDensSize.value = this.config.shaderMat.cameraDensSize;
            uniforms.cameraRad.value = this.config.shaderMat.cameraRad;

            uniforms.uDistortionFrequency.value = this.config.shaderMat.uDistortionFrequency;
            uniforms.uDistortionStrength.value = this.config.shaderMat.uDistortionStrength;
            uniforms.uDisplacementFrequency.value = this.config.shaderMat.uDisplacementFrequency;
            uniforms.uDisplacementStrength.value = this.config.shaderMat.uDisplacementStrength;
            uniforms.speed.value.copy(this.config.shaderMat.speed);
            if (this._isTerrainMaterialEnabled()) {
                updateMorphMeshTerrainUniforms(uniforms, this.config.environment);
            }
        });
        this._surfaceDepthMaterials.forEach(material => {
            let needsUpdate = false;
            if (material.side !== side) {
                material.side = side;
                needsUpdate = true;
            }
            if (material.wireframe !== wireframe) {
                material.wireframe = wireframe;
                needsUpdate = true;
            }
            if (needsUpdate) material.needsUpdate = true;
        });

        this._lastMaterialConfigKey = nextKey;
        this._materialConfigDirty = false;
    }

    private _readShaderConfigFromMaterial() {
        const mat = this.shaderMat;
        if (!mat) return;

        this.config.shaderMat.diffuse = "#" + mat.uniforms.diffuse.value.getHexString();
        this.config.shaderMat.roughness = mat.uniforms.roughness.value;
        this.config.shaderMat.metalness = mat.uniforms.metalness?.value ?? this.config.shaderMat.metalness;
        this.config.shaderMat.amplitude = mat.uniforms.amplitude.value;
        this.config.shaderMat.frequency = mat.uniforms.frequency.value;
        this.config.shaderMat.speed.copy(mat.uniforms.speed.value);

        this.config.shaderMat.cameraDens = mat.uniforms.cameraDens.value;
        this.config.shaderMat.cameraDensDepth = mat.uniforms.cameraDensDepth.value;
        this.config.shaderMat.cameraDensSize = mat.uniforms.cameraDensSize.value;
        this.config.shaderMat.cameraRad = mat.uniforms.cameraRad.value;

        this.config.shaderMat.uDistortionFrequency = mat.uniforms.uDistortionFrequency.value;
        this.config.shaderMat.uDistortionStrength = mat.uniforms.uDistortionStrength.value;
        this.config.shaderMat.uDisplacementFrequency = mat.uniforms.uDisplacementFrequency.value;
        this.config.shaderMat.uDisplacementStrength = mat.uniforms.uDisplacementStrength.value;
    }

    _line: THREE.Line | null = null;
    _prevRenderer: THREE.WebGLRenderer | null = null
    getPosMaxIn(_from: Vector3, _to: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        const from = _from;
        const to = _to;
        const n = to.clone().sub(from).normalize();
        const len = to.distanceTo(from);
        const sampleCount = Math.max(
            2,
            (len / this._getMainChunkSize()) * Math.max(1, this.config.lod.near_resolution)
        );

        let maxY = this.getPosInMesh(to);
        const ret = [maxY.clone()];

        const dt = len / sampleCount;
        for (let i = dt; i < len; i += dt) {
            const dvIt = n.clone().multiplyScalar(i);
            const t = from.clone().add(dvIt);
            const thisM = this.getPosInMesh(t);
            ret.push(thisM.clone());
            if (thisM.y > maxY.y) {
                maxY = thisM.clone();
            }
        }

        return { arr: ret, maxY }
    }

    convertToMesh(pos: Vector3) {
        const local = pos.clone();
        this.worldToLocal(local);

        const size = Math.max(1, this.worldField.heightTextureSize || this._getMainChunkSize() * this._getRenderWindowSize());
        const resolution = Math.max(1, Math.round(1 / Math.max(0.0000001, this.worldField.heightTexturePx || 0)));

        const tmp = new Vector3(local.x, local.z, 0)
            .add(new Vector3(size / 2, size / 2, 0))
            .multiplyScalar(1 / size)
            .multiplyScalar(resolution);

        const texX = Math.round(tmp.x);
        const texZ = Math.round(resolution - tmp.y);
        return new Vector3(texX, 0, texZ);
    }

    groundPoints: Vector3[] = []
    count_sector = 4
    half_count_sector = Math.round(this.count_sector * 0.5)
    getPosInMeshOne(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        return this.worldField.samplePointWorld(pos);
    }

    getPosInMeshBatch(points: Vector3[], renderer: THREE.WebGLRenderer = this._prevRenderer) {
        return points.map(point => this.worldField.samplePointWorld(point));
    }

    _raycaster = new THREE.Raycaster();
    _iterSec = [];
    _intersec: Vector3 | null = null;
    getPosInMesh(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer): Vector3 {
        return this.getPosInMeshOne(pos, renderer);
    }

    sampleHeight(posWorld: Vector3): number {
        return this.worldField.sampleHeightWorld(posWorld);
    }

    sampleNormal(posWorld: Vector3, eps = 0.5): Vector3 {
        return this.worldField.sampleNormalWorld(posWorld, eps);
    }

    wrapFieldOffset() {
        this.worldField.wrapFieldOffset();
    }

    applyScroll(move: Vector3) {
        this.worldField.applyScroll(move);
    }

    resetTravelOffset() {
        this.worldField.resetTravelOffset();
    }

    private _preserveFieldPhaseOnSpeedChange(prevSpeed: Vector2, nextSpeed: Vector2, time: number) {
        const t = Number(time) || 0;
        if (Math.abs(t) <= 0.000001) return;

        // Компенсация фазы шума: при смене speed сохраняем текущий phaseWorld,
        // чтобы поверхность не телепортировалась.
        this.fieldOffset.x += t * (nextSpeed.x - prevSpeed.x);
        this.fieldOffset.y -= t * (nextSpeed.y - prevSpeed.y);
        this.worldField.wrapFieldOffset();
    }

    setFlowDirectionWorld(directionWorld: Vector3) {
        const speedVec = this.config.shaderMat.speed;
        const mag = speedVec.length();
        if (mag <= 0.000001) return;

        const dx = Number(directionWorld.x) || 0;
        const dz = Number(directionWorld.z) || 0;
        const len = Math.hypot(dx, dz);
        if (len <= 0.000001) return;

        const prevSpeed = speedVec.clone();
        speedVec.set((dx / len) * mag, (dz / len) * mag);
        this._preserveFieldPhaseOnSpeedChange(prevSpeed, speedVec, this.worldField.time);
        // speed — общий uniform-объект всех секторов.
        this._ensureSharedFieldUniforms().speed.value.copy(speedVec);
    }

    syncFieldState(time = this.worldField.time) {
        this._syncWorldFieldState(time);
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this.worldField.setSurfaceTextureDemand("morph_mesh", false);
            return;
        }

        this._ensureSurfaceLayout();
        this.worldField.setSurfaceTextureDemand("morph_mesh", true);
        if (this._surfaceMaterials.length > 0) {
            // Uniform-объекты общие для всех секторов — бинд один, а не ch_size² раз.
            this.worldField.bindMaterialUniforms(this._ensureSharedFieldUniforms());
        }
    }

    // Лёгкий пер-кадровый sync поля для CPU-клиентов (Hero и др.):
    // обновляет мир и surface texture, но НЕ трогает материалы —
    // их всё равно биндит prepareFrameState перед рендером в этом же кадре.
    // Выбор времени совпадает с prepareFrameState, чтобы Hero читал
    // ровно тот мир, который будет нарисован.
    prepareFieldState(elapsed: number, frameDelta?: number) {
        const fixedTime = this.config.shaderMat.dTime >= 0;
        const inputTime = fixedTime ? this.config.shaderMat.dTime : elapsed;
        const time = advanceWorldFieldSamplingTime(
            this._fieldSamplingClock,
            inputTime,
            !fixedTime,
            frameDelta,
        );
        const previousTime = this.worldField.time;
        const frameTimeDelta = time - previousTime;
        this._physicsSamplingEndTime = time;
        this._physicsSamplingContinuous = Number.isFinite(previousTime)
            && Number.isFinite(time)
            && frameTimeDelta >= 0
            && frameTimeDelta <= WORLD_FIELD_MAX_FRAME_DELTA + 0.000001;
        this._physicsSamplingStartTime = this._physicsSamplingContinuous
            ? previousTime
            : time;
        this._syncWorldFieldState(time);
        if (!this.config.enable) {
            this.worldField.setSurfaceTextureDemand("morph_mesh", false);
            return;
        }

        this._ensureSurfaceLayout();
        this.worldField.setSurfaceTextureDemand("morph_mesh", true);
    }

    beginPhysicsSamplingFrame(simulatedDelta = WORLD_FIELD_MAX_FRAME_DELTA) {
        const budget = Math.max(0, Math.min(
            WORLD_FIELD_MAX_FRAME_DELTA,
            Number(simulatedDelta) || 0,
        ));
        const frameSpan = Math.max(0, this._physicsSamplingEndTime - this._physicsSamplingStartTime);
        if (this._physicsSamplingContinuous && frameSpan > budget) {
            this._physicsSamplingStartTime = this._physicsSamplingEndTime - budget;
        }
        this.worldField.setSamplingTime(this._physicsSamplingStartTime);
    }

    getPhysicsSamplingTimeScale(simulatedDelta = WORLD_FIELD_MAX_FRAME_DELTA) {
        return computeWorldFieldSamplingTimeScale(
            this._physicsSamplingStartTime,
            this._physicsSamplingEndTime,
            simulatedDelta,
            this._physicsSamplingContinuous,
        );
    }

    setPhysicsSamplingProgress(progress: number) {
        if (!this._physicsSamplingContinuous) {
            this.worldField.setSamplingTime(this._physicsSamplingEndTime);
            return;
        }
        const k = Math.max(0, Math.min(1, Number(progress) || 0));
        this.worldField.setSamplingTime(
            this._physicsSamplingStartTime
            + (this._physicsSamplingEndTime - this._physicsSamplingStartTime) * k,
        );
    }

    endPhysicsSamplingFrame() {
        this.worldField.setSamplingTime(this._physicsSamplingEndTime);
    }

    getFieldShiftWorld(mult = 1): Vector3 {
        return this.worldField.getFieldShiftWorld(mult);
    }

    private _syncWorldFieldState(time = this.worldField.time) {
        const environment = this.config.environment;
        const material = environment.material;
        const metersPerUnit = Math.max(0.001, environment.scale.meters_per_unit);
        this.worldField.setGroundHeightMaskConfig({
            enabled: environment.enabled === true
                && material.alpha_enabled === true
                && material.alpha_source === "height",
            mode: material.alpha_mode,
            heightMin: material.alpha_height_min_m / metersPerUnit,
            heightMax: material.alpha_height_max_m / metersPerUnit,
            invert: material.alpha_invert,
            strength: material.alpha_strength,
            cutoff: material.alpha_cutoff,
            softness: material.alpha_softness,
        });
        this.worldField.setTerrainConfig(
            this._isTerrainHeightEnabled() ? environment.terrain : null,
        );
        this.worldField.sync({
            amplitude: this.config.shaderMat.amplitude,
            frequency: this.config.shaderMat.frequency,
            speed: this.config.shaderMat.speed,
            time,
            fieldOffset: this.fieldOffset,
            origin: this.position,
        });
        this._syncTerrainFlowOffset();
    }

    private _syncTerrainFlowOffset() {
        const current = this.worldField.getEnvironmentShiftWorld(1, this._terrainFlowShift);
        if (!this._hasTerrainFlowSample) {
            this._terrainFlowOffset.set(-current.x, -current.z);
            this._terrainFlowLastShift.copy(current);
            this._hasTerrainFlowSample = true;
        } else {
            const period = Math.max(0.0001, this.worldField.getWorldPeriod());
            // fieldOffset is intentionally wrapped. Recover the shortest delta
            // across that periodic seam and integrate it into an unwrapped UV
            // phase, instead of feeding the discontinuous height-window offset
            // to the material.
            const dx = current.x - this._terrainFlowLastShift.x;
            const dz = current.z - this._terrainFlowLastShift.z;
            const unwrappedDx = dx - Math.round(dx / period) * period;
            const unwrappedDz = dz - Math.round(dz / period) * period;
            this._terrainFlowOffset.x -= unwrappedDx;
            this._terrainFlowOffset.y -= unwrappedDz;
            this._terrainFlowLastShift.copy(current);
        }
        const shared = this._sharedFieldUniforms;
        if (shared) shared.uTerrainFlowOffset.value.copy(this._terrainFlowOffset);
    }

    private _ensureEnvironmentSun() {
        if (this._environmentSun && this._environmentSunTarget) {
            return this._environmentSun;
        }
        const target = new THREE.Object3D();
        target.name = "MorphMeshEnvironmentSunTarget";
        const light = new THREE.DirectionalLight(0xffffff, 1);
        light.name = "MorphMeshEnvironmentSun";
        light.target = target;
        this.add(target);
        this.add(light);
        const shadowHelper = new THREE.CameraHelper(light.shadow.camera);
        shadowHelper.name = "MorphMeshEnvironmentSunShadowHelper";
        shadowHelper.visible = false;
        this.add(shadowHelper);
        this._environmentSun = light;
        this._environmentSunTarget = target;
        this._environmentShadowHelper = shadowHelper;
        return light;
    }

    private _restoreRendererShadowState() {
        if (this._shadowRenderer && this._shadowRendererState) {
            this._shadowRenderer.shadowMap.enabled = this._shadowRendererState.enabled;
            this._shadowRenderer.shadowMap.type = this._shadowRendererState.type;
        }
        this._shadowRenderer = null;
        this._shadowRendererState = null;
    }

    private _syncEnvironmentSun(renderer: THREE.WebGLRenderer | null, camera: Camera) {
        const enabled = this._isEnvironmentSunEnabled();
        if (!enabled) {
            if (this._environmentSun) this._environmentSun.visible = false;
            if (this._environmentShadowHelper) this._environmentShadowHelper.visible = false;
            this._surfaceMeshes.forEach(mesh => {
                mesh.castShadow = false;
                mesh.receiveShadow = false;
            });
            this._restoreRendererShadowState();
            return;
        }

        const light = this._ensureEnvironmentSun();
        const sun = this.config.environment.sun;
        const shadow = sun.shadows;
        light.visible = true;
        const usesCloudSun = this._hasExternalSunDirection;
        if (usesCloudSun && this._hasExternalSunColor) light.color.copy(this._externalSunColor);
        else light.color.set(sun.color);
        light.intensity = usesCloudSun && this._hasExternalSunIntensity
            ? this._externalSunIntensity
            : sun.intensity * (usesCloudSun ? this._externalSunDayFactor : 1);
        const shadowsActive = shadow.enabled && light.intensity > 0.0001;

        if (usesCloudSun) {
            this._sunDirectionWorld.copy(this._externalSunDirection);
        } else {
            const azimuth = THREE.MathUtils.degToRad(sun.azimuth);
            const elevation = THREE.MathUtils.degToRad(sun.elevation);
            this._sunDirectionWorld.set(
                Math.cos(elevation) * Math.cos(azimuth),
                Math.sin(elevation),
                Math.cos(elevation) * Math.sin(azimuth),
            ).normalize();
        }

        camera.getWorldPosition(this._sunTargetWorld);
        if (shadowsActive) {
            const shadowTexel = Math.max(0.001, (shadow.radius * 2) / shadow.map_size);
            this._sunTargetWorld.x = Math.round(this._sunTargetWorld.x / shadowTexel) * shadowTexel;
            this._sunTargetWorld.z = Math.round(this._sunTargetWorld.z / shadowTexel) * shadowTexel;
        }
        this._sunTargetWorld.y = this.worldField.sampleHeightWorld(this._sunTargetWorld);
        this._sunPositionWorld.copy(this._sunTargetWorld)
            .addScaledVector(this._sunDirectionWorld, sun.distance);
        this._environmentSunTarget!.position.copy(this.worldToLocal(this._sunTargetWorld.clone()));
        light.position.copy(this.worldToLocal(this._sunPositionWorld.clone()));

        light.castShadow = shadowsActive;
        this._surfaceMeshes.forEach(mesh => {
            mesh.castShadow = shadowsActive;
            mesh.receiveShadow = shadowsActive;
        });
        if (this._environmentShadowHelper) {
            this._environmentShadowHelper.visible = false;
        }

        if (!shadowsActive || !renderer) {
            this._restoreRendererShadowState();
            return;
        }
        if (this._shadowRenderer !== renderer || !this._shadowRendererState) {
            this._restoreRendererShadowState();
            this._shadowRenderer = renderer;
            this._shadowRendererState = {
                enabled: renderer.shadowMap.enabled,
                type: renderer.shadowMap.type,
            };
        }
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        light.shadow.mapSize.set(shadow.map_size, shadow.map_size);
        light.shadow.bias = shadow.bias;
        light.shadow.normalBias = shadow.normal_bias;
        const shadowCamera = light.shadow.camera;
        shadowCamera.left = -shadow.radius;
        shadowCamera.right = shadow.radius;
        shadowCamera.top = shadow.radius;
        shadowCamera.bottom = -shadow.radius;
        shadowCamera.near = shadow.near;
        shadowCamera.far = Math.max(shadow.near + 1, shadow.far);
        shadowCamera.updateProjectionMatrix();
        if (this._environmentShadowHelper) {
            this._environmentShadowHelper.visible = sun.helpers && shadowsActive;
            this._environmentShadowHelper.update();
        }
    }

    tmpCameraPos = new Vector3()

    private _resolveSurfaceWind(position: Vector3 | null | undefined) {
        const worldWind = this._worldWind;
        if (!worldWind) return null;
        const local = this.config.environment.wind;
        const localEnabled = this.config.environment.enabled && local.enabled;
        const samplePosition = this._worldWindSurfaceSamplePosition.copy(position ?? this.position);
        samplePosition.y = this.worldField.sampleHeightWorld(samplePosition);
        const resolved = worldWind.resolveDirectionalConsumer(
            "surface",
            local.direction,
            localEnabled ? local.speed : 0,
            samplePosition,
            this._worldWindSurfaceState,
        );
        const mode = worldWind.config.consumers.surface.mode;
        const reference = Math.max(0.001, worldWind.config.base.speed);
        const strengthScale = mode === "local"
            ? 1
            : Math.max(0, Math.min(2.5, resolved.horizontalSpeed / reference));
        const runtime = this._worldWindSurfaceRuntime;
        runtime.enabled = mode !== "off"
            && resolved.horizontalSpeed > 0.00001
            && (mode !== "local" || localEnabled);
        runtime.directionToDeg = resolved.directionToDeg;
        runtime.speed = resolved.horizontalSpeed;
        runtime.strength = local.strength * strengthScale;
        runtime.waveScale = local.wave_scale;
        return runtime;
    }

    prepareFrameState(
        elapsed: number,
        hero: MorphMeshHeroLike,
        camera: Camera,
        renderer: THREE.WebGLRenderer = this._prevRenderer,
        transitionDelta?: number,
    ) {
        this._prevRenderer = renderer;
        // Fallback Hero Probe/Effective до подключения setProductionFocus:
        // читаем ту же scene-позицию, что и остальные consumers этого кадра.
        const heroTracePos = (hero as any)?.posHero ?? null;
        if (!this._productionFocusValid) {
            if (heroTracePos) {
                this._traceHeroWorld.copy(heroTracePos);
                this._traceHeroWorldValid = true;
            } else {
                this._traceHeroWorldValid = false;
            }
        }
        this._environmentScatter.setHeroProbeAnchor(
            this._traceHeroWorldValid ? this._traceHeroWorld : null,
        );
        const fixedTime = this.config.shaderMat.dTime >= 0;
        const inputTime = fixedTime ? this.config.shaderMat.dTime : elapsed;
        const time = advanceWorldFieldSamplingTime(this._fieldSamplingClock, inputTime, !fixedTime);
        this._syncWorldFieldState(time);
        this._syncEnvironmentSun(renderer, camera);
        this._syncVerticalLodTier();
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this._syncLodDebug();
            this.worldField.setSurfaceTextureDemand("morph_mesh", false);
            this._environmentScatter.update(
                elapsed,
                this.worldField,
                this.config.environment,
                false,
                this._resolveSurfaceWind((hero as any)?.posHero ?? null),
                camera,
                transitionDelta,
            );
            this._scaleReference.visible = false;
            this._surfaceChunkLayerControl?.refreshRepresentation();
            this._surfaceObjectChunkLayerControl?.refreshRepresentation();
            return;
        }

        this._ensureSurfaceLayout();
        this.worldField.setSurfaceTextureDemand("morph_mesh", true);
        if (this._surfaceMaterials.length > 0) {
            this._applyShaderConfigToMaterials();
            this._setMeshesVisible(true);
            this._syncSectorBounds();
            this._syncCameraFrustumVisibility(camera);
        }
        this._syncLodDebug();
        this._environmentScatter.update(
            elapsed,
            this.worldField,
            this.config.environment,
            true,
            this._resolveSurfaceWind((hero as any)?.posHero ?? null),
            camera,
            transitionDelta,
        );
        this._scaleReference.update(
            this.config.environment,
            this.worldField,
            (hero as any)?.posHero ?? null,
        );
        if (this._surfaceMaterials.length > 0) {
            // Один бинд в общие uniform-объекты вместо цикла по ch_size² материалам.
            const shared = this._ensureSharedFieldUniforms();
            this.worldField.bindMaterialUniforms(shared);
            this._surfaceCarrier.resolveHeightTextureOffset(
                this.worldField,
                shared.uTexture_offset.value,
            );
            this._surfaceCarrier.resolveAnalyticHeightOffset(
                this.worldField,
                shared.uWorldFieldAnalyticMeta.value,
            );
            shared.cameraPos.value.copy(this.tmpCameraPos);
        }
        this._surfaceChunkLayerControl?.refreshRepresentation();
        this._surfaceObjectChunkLayerControl?.refreshRepresentation();
    }

    // Phase 2c: bounding volume секторов считается по плоской геометрии (Y=0),
    // а displacement живёт в вершинном шейдере — у краёв фрустума сектора
    // отсекались раньше времени. Расширяем Y-границы на амплитуду поля.
    private _boundsStateKey = "";
    private _syncSectorBounds() {
        const amplitude = Math.abs(Number(this.config.shaderMat.amplitude) || 0);
        const nextKey = `${amplitude.toFixed(6)}|${this._surfaceStateKey}`;
        if (nextKey === this._boundsStateKey) return;

        const pad = 0.5;
        this._surfaceMeshes.forEach(mesh => {
            const geometry = mesh.geometry;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            geometry.boundingBox.min.y = -amplitude - pad;
            geometry.boundingBox.max.y = amplitude + pad;
            if (!geometry.boundingSphere) geometry.computeBoundingSphere();
            geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
        });
        this._boundsStateKey = nextKey;
    }

    draw(
        renderer: THREE.WebGLRenderer,
        elapsed: number,
        hero: MorphMeshHeroLike,
        camera: Camera,
        transitionDelta?: number,
    ) {
        this.prepareFrameState(elapsed, hero, camera, renderer, transitionDelta);
    }

    /**
     * Canonical Production Focus (Hero-адрес) для planned trace и публикуемого
     * focus снапшота. WorldField и surface carrier следуют тому же canonical
     * адресу; retained overlap не пересоздаётся. `camera` остаётся отдельной
     * frustum/vertical-LOD зависимостью и приходит через `draw(...)`; параметр
     * принят ради симметрии с owner-контрактом IslandField.
     */
    setProductionFocus(focus: ProductionFocusSnapshot | null | undefined, camera: Camera | null = null) {
        // Authoritative relocation/revision WorldField уже завершён в
        // SunFlyApp до fan-out владельцев. Morph только потребляет итоговый
        // snapshot; повторная запись здесь перемещала бы WorldField дважды.
        this._surfaceCarrier.setProductionFocus(focus);
        if (focus && focus.valid) {
            this._productionFocusCell.x = Math.round(focus.focusCell.x);
            this._productionFocusCell.y = Math.round(focus.focusCell.y);
            this._productionFocusCell.z = Math.round(focus.focusCell.z);
            this._productionFocusOrigin.copy(focus.origin);
            this._productionFocusScroll.copy(focus.layoutScrollOffset);
            this._productionFocusCellSize = Math.max(0.0001, focus.cellSize);
            this._productionFocusValid = true;
            this._traceHeroWorld.copy(focus.heroWorldPosition);
            this._traceHeroWorldValid = true;
        } else {
            // Ревью 1.3: невалидный снапшот не липнет — иначе vertical tier и
            // Hero Probe/vertical tier зависают на последнем валидном герое. Сброс возвращает
            // fallback posHero в prepareFrameState; «No hero» — только без него.
            this._productionFocusValid = false;
            this._traceHeroWorldValid = false;
        }
        this._environmentScatter.setProductionFocus(focus);
        void camera;
    }

    /** Bounded streaming handoff for direct multi-window Hero placement. */
    markHeroPlacementDiscontinuity() {
        this._environmentScatter.markHeroPlacementDiscontinuity();
    }

    update_uniform() {
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials();
        this.syncFieldState();
        this.saveConfig();
    }

    applySurfaceLayoutModeChange() {
        this.applyChunkGuiConfig();
        this._surfaceLayoutModeSyncers.forEach(sync => sync());
    }

    applyEnabledChange() {
        this.setEnabled(this.config.enable);
        this.saveConfig();
        (options.gui as any)?.refresh?.();
    }

    getSurfaceDisplayMode(): MorphMeshSurfaceDisplayMode {
        return this._getSurfaceDisplayMode();
    }

    getQuickDisplayMode(): MorphMeshQuickDisplayMode {
        const display = this._getSurfaceDisplayMode();
        return display === "hidden" || display === "wireframe" ? display : "solid";
    }

    setQuickDisplayMode(mode: MorphMeshQuickDisplayMode) {
        this.config.shaderMat.display = mode === "solid" ? "flat" : mode;
        this.applyMaterialConfig();
        this._setMeshesVisible(this.config.enable);
        this._syncLodDebug();
        (options.gui as any)?.refresh?.();
    }

    getQuickMaterialMode(): MorphMeshQuickMaterialMode {
        return this._isTerrainMaterialEnabled() ? "pbr" : "legacy";
    }

    setQuickMaterialMode(mode: MorphMeshQuickMaterialMode) {
        const environment = this.config.environment;
        environment.material.source = mode === "pbr" ? "environment" : "legacy";
        environment.material.enabled = mode === "pbr";
        if (mode === "pbr") environment.enabled = true;
        this._applyEnvironmentConfig(true);
    }

    getQuickHeightMode(): MorphMeshQuickHeightMode {
        if (!this._isTerrainHeightEnabled() || this.config.environment.terrain.blend <= 0.001) return "legacy";
        return this.config.environment.terrain.blend >= 0.999 ? "layered" : "hybrid";
    }

    setQuickHeightMode(mode: MorphMeshQuickHeightMode) {
        const environment = this.config.environment;
        const terrain = environment.terrain;
        if (mode === "legacy") {
            terrain.enabled = false;
        } else {
            environment.enabled = true;
            terrain.enabled = true;
            if (mode === "layered") terrain.blend = 1;
            else if (terrain.blend <= 0.001 || terrain.blend >= 0.999) terrain.blend = 0.5;
        }
        this._applyEnvironmentConfig();
    }

    setQuickSurfaceOpacity(opacity: number, commit = true) {
        this.config.shaderMat.opacity = Math.max(0, Math.min(1, Number(opacity) || 0));
        if (commit) this.applyMaterialConfig();
        else {
            this._materialConfigDirty = true;
            this._applyShaderConfigToMaterials();
        }
        this._setMeshesVisible(this.config.enable);
        if (commit) (options.gui as any)?.refresh?.();
    }

    applyQuickEnvironmentPatch(patch: {
        enabled?: boolean;
        terrainEnabled?: boolean;
        terrainBlend?: number;
        theme?: MorphMeshTerrainTheme;
        textureScale?: number;
        scatterEnabled?: boolean;
        rocks?: boolean;
        scrub?: boolean;
        groundCover?: boolean;
        scatterGroundMaskMode?: "off" | "replace";
        objectScale?: number;
        scatterDebug?: boolean;
        scatterMapDebug?: boolean;
        materialDebugView?: MorphMeshEnvironmentConfig["material"]["debug_view"];
        alphaEnabled?: boolean;
        alphaMode?: "masked" | "soft";
        alphaSource?: "ground" | "transition" | "rock" | "height";
        alphaInvert?: boolean;
        alphaStrength?: number;
        alphaCutoff?: number;
        alphaSoftness?: number;
        alphaHeightMinM?: number;
        alphaHeightMaxM?: number;
        opacityComposite?: "blend" | "dither";
    }, rebuildMaterialVariant = false, commit = true) {
        const environment = this.config.environment;
        if (patch.enabled != null) environment.enabled = patch.enabled;
        if (patch.terrainEnabled != null) environment.terrain.enabled = patch.terrainEnabled;
        if (patch.terrainBlend != null) environment.terrain.blend = patch.terrainBlend;
        if (patch.theme != null) {
            const definition = MORPH_MESH_TERRAIN_THEMES[patch.theme];
            environment.biome = definition.biome;
            environment.material.theme = patch.theme;
        }
        if (patch.textureScale != null) environment.material.texture_scale = patch.textureScale;
        if (patch.scatterEnabled != null) environment.scatter.enabled = patch.scatterEnabled;
        if (patch.rocks != null) environment.scatter.rocks = patch.rocks;
        if (patch.scrub != null) environment.scatter.scrub = patch.scrub;
        if (patch.groundCover != null) environment.scatter.ground_cover = patch.groundCover;
        if (patch.scatterGroundMaskMode != null) environment.scatter.ground_mask_mode = patch.scatterGroundMaskMode;
        if (patch.objectScale != null) environment.scale.object_scale = patch.objectScale;
        if (patch.scatterDebug != null) environment.scatter.debug_enabled = patch.scatterDebug;
        if (patch.scatterMapDebug != null) environment.scatter.map_debug_enabled = patch.scatterMapDebug;
        if (patch.materialDebugView != null) environment.material.debug_view = patch.materialDebugView;
        if (patch.alphaEnabled != null) environment.material.alpha_enabled = patch.alphaEnabled;
        if (patch.alphaMode != null) environment.material.alpha_mode = patch.alphaMode;
        if (patch.alphaSource != null) environment.material.alpha_source = patch.alphaSource;
        if (patch.alphaInvert != null) environment.material.alpha_invert = patch.alphaInvert;
        if (patch.alphaStrength != null) environment.material.alpha_strength = patch.alphaStrength;
        if (patch.alphaCutoff != null) environment.material.alpha_cutoff = patch.alphaCutoff;
        if (patch.alphaSoftness != null) environment.material.alpha_softness = patch.alphaSoftness;
        if (patch.alphaHeightMinM != null) environment.material.alpha_height_min_m = patch.alphaHeightMinM;
        if (patch.alphaHeightMaxM != null) environment.material.alpha_height_max_m = patch.alphaHeightMaxM;
        if (patch.opacityComposite != null) environment.material.opacity_composite = patch.opacityComposite;
        if (patch.alphaEnabled === true) {
            environment.enabled = true;
            environment.material.source = "environment";
            environment.material.enabled = true;
            this.config.shaderMat.display = "flat";
        }
        if (patch.terrainEnabled === true || patch.scatterEnabled === true) environment.enabled = true;
        this._applyEnvironmentConfig(rebuildMaterialVariant || patch.theme != null, commit);
    }

    setSurfaceDisplayMode(mode: MorphMeshSurfaceDisplayMode) {
        this.config.shaderMat.display = mode;
        if (mode === "flat") {
            const environment = this.config.environment;
            environment.enabled = true;
            environment.material.source = "environment";
            environment.material.enabled = true;
            this._activateCurrentEnvironmentStyle();
            this._applyEnvironmentConfig(true);
            return;
        }
        this.applyMaterialConfig();
        this._setMeshesVisible(this.config.enable);
        this._syncLodDebug();
        (options.gui as any)?.refresh?.();
    }

    registerSurfaceLayoutModeSync(sync: () => void) {
        this._surfaceLayoutModeSyncers.add(sync);
        sync();
    }

    applySurfaceLayoutWindowChange(changed: MorphMeshLodWindowKey) {
        constrainMorphMeshLodWindow(this.config.lod, changed);
        this.applyChunkGuiConfig();
    }

    applySurfaceLayoutResolutionChange(changed: MorphMeshLodResolutionKey) {
        constrainMorphMeshLodResolution(this.config.lod, changed);
        this.applyChunkGuiConfig();
    }

    applySurfaceRepresentationChange() {
        this._normalizeRepresentationConfigInPlace();
        const nextStateKey = this._getSurfaceStateKey();
        if (nextStateKey !== this._surfaceStateKey) {
            this._surfaceDirty = true;
        }
        this._syncSurfaceLayoutRuntime();
        if (this.config.enable) {
            this._ensureSurfaceLayout();
        } else {
            this.releaseSurfaceResources();
            this._syncWorldFieldState();
        }
        this._surfaceChunkLayerControl?.refresh();
        this._syncLodDebug();
        this.saveConfig();
        (options.gui as any)?.refresh?.();
        this._surfaceLayoutModeSyncers.forEach(sync => sync());
    }

    applySurfaceLayoutRuntimeChange() {
        this._normalizeLodConfigInPlace();
        this._syncSurfaceLayoutRuntime();
        this._syncLodDebug();
        this._surfaceChunkLayerControl?.refresh();
        this.saveConfig();
        (options.gui as any)?.refresh?.();
    }

    resetSurfaceLayoutConfig() {
        // Тот же identity-контракт, что _normalizeLodConfigInPlace: debug и
        // vertical_lod остаются теми же объектами для GUI/production.
        applyMorphMeshLodConfigInPlace(this.config.lod, createMorphMeshLodConfig());
        Object.assign(this.config.representation, createMorphMeshRepresentationConfig());
        this.applySurfaceLayoutModeChange();
    }

    applyChunkGuiConfig() {
        this._normalizeLodConfigInPlace();
        this._normalizeRepresentationConfigInPlace();
        this._normalizeShaderConfigInPlace();
        this._surfaceDirty = true;
        this._syncSurfaceLayoutRuntime();
        this._surfaceChunkLayerControl?.refresh();
        if (!this.config.enable) {
            this.releaseSurfaceResources();
            this._syncWorldFieldState();
            this.saveConfig();
            (options.gui as any)?.refresh?.();
            return;
        }

        this._ensureSurfaceLayout();
        this._materialConfigDirty = true;
        if (this._surfaceMaterials.length > 0) {
            this._applyShaderConfigToMaterials();
        }
        this.syncFieldState();
        this._syncLodDebug();
        this.saveConfig();
        (options.gui as any)?.refresh?.();
    }

    /**
     * Owner seed-патч рельефа для WorldRecipe: меняет terrain.seed и проводит
     * обычный environment-путь (generation state key → пересборка окна).
     */
    applyTerrainSeedPatch(seed: number) {
        const terrain = this.config.environment.terrain;
        terrain.seed = Math.max(1, Math.min(999999, Math.round(Number(seed) || terrain.seed)));
        this._applyEnvironmentConfig();
    }

    private _applyEnvironmentConfig(rebuildMaterialVariant = false, commit = true) {
        applyMorphMeshEnvironmentConfigInPlace(this.config.environment, this.config.environment);
        this.surfaceObjectChunkRepresentationProvider.refresh();
        this._surfaceObjectChunkGuiSyncers.forEach((sync) => sync());
        this._surfaceObjectChunkLayerControl?.refresh();
        this._environmentScatter.invalidate();
        if (rebuildMaterialVariant) {
            this._disposeSurfaceMeshes();
            // PBR textures не должны оставаться в GPU-кеше после выключения
            // Environment или смены biome.
            releaseMorphMeshTerrainTextures();
            this._surfaceDirty = true;
        }
        this._materialConfigDirty = true;
        if (this.config.enable) {
            this.syncFieldState();
            if (this._surfaceMaterials.length > 0) {
                this._applyShaderConfigToMaterials(true);
            }
        } else {
            this._syncWorldFieldState();
        }
        if (commit) {
            this.saveConfig();
            this._syncEnvironmentGui?.();
            (options.gui as any)?.refresh?.();
        }
    }

    private _applyEnvironmentMasterChange() {
        const environment = this.config.environment;
        const material = environment.material;
        material.source = environment.enabled ? "environment" : "legacy";
        material.enabled = material.source === "environment";
        if (material.enabled) {
            this._activateCurrentEnvironmentStyle();
            this.config.shaderMat.display = "flat";
        }
        this._applyEnvironmentConfig(true);
    }

    private _activateCurrentEnvironmentStyle() {
        const environment = this.config.environment;
        // Environment is an atomic style switch. A first enable must be
        // immediately visible without requiring a separate Template click.
        environment.terrain.enabled = true;
        environment.wind.enabled = true;
        environment.sun.enabled = true;
        environment.scatter.enabled = true;
        environment.scatter.scrub = environment.biome === "desert";
        environment.scatter.ground_cover = environment.biome === "temperate";
    }

    private _applyMaterialSourceChange() {
        const material = this.config.environment.material;
        material.enabled = material.source === "environment";
        if (material.enabled) {
            this.config.environment.enabled = true;
        }
        this._applyEnvironmentConfig(true);
    }

    private _applyBiomeChange() {
        const environment = this.config.environment;
        environment.material.theme = getDefaultMorphMeshTerrainTheme(environment.biome);
        environment.scatter.scrub = environment.biome === "desert";
        environment.scatter.ground_cover = environment.biome === "temperate";
        this._applyEnvironmentConfig(true);
    }

    private _applyEnvironmentPreset(preset: MorphMeshEnvironmentPreset) {
        applyMorphMeshEnvironmentConfigInPlace(
            this.config.environment,
            createMorphMeshEnvironmentPreset(preset),
        );
        if (preset !== "legacy_off") {
            // Preset review должен сразу показывать albedo. Opacity остаётся
            // общим пользовательским состоянием для Legacy и Environment PBR.
            this.config.shaderMat.display = "flat";
        }
        this._applyEnvironmentConfig(true);
    }

    dispose() {
        this._quickControlTargetDisposers.splice(0).forEach(dispose => dispose());
        this._configListeners.clear();
        this._environmentScatter.dispose();
        this.remove(this._environmentScatter);
        this._scaleReference.dispose();
        this.remove(this._scaleReference);
        this._terrainTexturePreview?.dispose();
        this._terrainTexturePreview = null;
        this._syncEnvironmentGui = null;
        this._surfaceObjectChunkGuiSyncers.clear();
        this._surfaceLayoutGuiFolder = null;
        this._localSurfaceLayoutGuiFolder = null;
        this._localSurfaceObjectLayoutGuiFolder = null;
        this._surfaceObjectsGuiFolder = null;
        this._environmentSunGuiFolder = null;
        this._environmentWindGuiFolder = null;
        this._environmentGuiFolder = null;
        this._restoreRendererShadowState();
        if (this._environmentSun) {
            this._environmentSun.shadow.map?.dispose();
            this.remove(this._environmentSun);
        }
        if (this._environmentSunTarget) this.remove(this._environmentSunTarget);
        if (this._environmentShadowHelper) {
            this.remove(this._environmentShadowHelper);
            this._environmentShadowHelper.dispose();
        }
        this._environmentSun = null;
        this._environmentSunTarget = null;
        this._environmentShadowHelper = null;
        this._disposeSurfaceMeshes();
        releaseMorphMeshTerrainTextures();
        this._lodDebug?.dispose();
        this._lodDebug = null;
    }

    getSurfaceChunkLayerControl() {
        if (this._surfaceChunkLayerControl) return this._surfaceChunkLayerControl;
        const lod = this.config.lod;
        const representation = this.config.representation;
        const windowChanged = (key: MorphMeshLodWindowKey) => () => this.applySurfaceLayoutWindowChange(key);
        const resolutionChanged = (key: MorphMeshLodResolutionKey) => () => this.applySurfaceLayoutResolutionChange(key);
        this._surfaceChunkLayerControl = new ChunkLayerControl({
            id: "morph",
            title: "MorphMesh Surface",
            tabTitle: "Morph",
            accent: MORPH_MESH_GUI.accent,
            distributionSource: "WorldField Height + Ground Height Mask",
            enabled: {
                id: "enabled", label: "Surface Layer (Слой поверхности)",
                model: this.config as unknown as Record<string, any>, key: "enable", kind: "boolean",
                onChange: () => this.applyEnabledChange(), quick: true,
            },
            info: MORPH_MESH_SURFACE_LAYOUT_INFO,
            monitors: { model: this._surfaceLayoutRuntime, items: MORPH_MESH_SURFACE_LAYOUT_MONITORS },
            statusRows: [
                { label: "Vertical LOD · read-only", getValue: () => String(this._surfaceLayoutRuntime.vertical_lod) },
                { label: "Altitude, cells · read-only", getValue: () => Number(this._surfaceLayoutRuntime.altitude_cells || 0).toFixed(1) },
            ],
            debug: {
                model: lod.debug, key: "enabled",
                tooltip: "MorphMesh chunk traces; the surface may remain disabled",
                legend: MORPH_MESH_LOD_LEGEND,
                onChange: () => this.applySurfaceLayoutRuntimeChange(),
                heightOffset: {
                    id: "debug_height_offset",
                    label: "Trace Height Offset, world (Смещение высоты)",
                    model: lod.debug,
                    key: "height_offset",
                    min: -20,
                    max: 20,
                    step: 0.05,
                    onChange: () => this.applySurfaceLayoutRuntimeChange(),
                },
                heroProbe: createChunkTraceHeroProbeField({
                    model: lod.debug,
                    key: "hero_probe",
                    onChange: () => this.applySurfaceLayoutRuntimeChange(),
                }),
                focusCell: createChunkTraceFocusCellField({
                    model: lod.debug,
                    key: "show_focus_cell",
                    onChange: () => this.applySurfaceLayoutRuntimeChange(),
                }),
                effective: createChunkTraceEffectiveField({
                    model: lod.debug,
                    key: "effective_zones",
                    onChange: () => this.applySurfaceLayoutRuntimeChange(),
                }),
            },
            reset: {
                target: lod,
                getDefaults: () => createMorphMeshLodConfig(),
                onReset: () => this.resetSurfaceLayoutConfig(),
                tooltip: "Reset MorphMesh chunk layout (Сбросить чанки поверхности)",
            },
            bands: [
                { band: "near", title: "Near (Ближняя)", min: 1, max: 31, getOuterWindow: () => lod.near_window, setOuterWindow: value => { lod.near_window = value; }, onChange: windowChanged("near") },
                { band: "mid", title: "Mid (Средняя)", min: 1, max: 31, getOuterWindow: () => lod.mid_window, setOuterWindow: value => { lod.mid_window = value; }, onChange: windowChanged("mid") },
                { band: "far", title: "Far (Дальняя)", min: 1, max: 31, getOuterWindow: () => lod.far_window, setOuterWindow: value => { lod.far_window = value; }, onChange: windowChanged("far") },
                // Inert-зона debug-контракта единых 4 зон: runtime-тира нет.
                { band: "preload", title: "Preload · inert", min: 1, max: 33, getOuterWindow: () => lod.far_window + 2, setOuterWindow: () => undefined, disabled: () => true, disabledReason: () => CHUNK_WINDOW_INERT_BAND_REASON, onChange: () => undefined },
            ],
            sections: [
                // Вертикаль по общему SurfaceVerticalLodPolicy через canonical
                // helper: границы меняют только выбор tier, пересборка идёт штатным
                // stateKey-путём. Surface temporal smoothing не применяет → поле
                // smoothing скрыто.
                createSurfaceVerticalLodSection({
                    config: lod.vertical_lod,
                    debug: {
                        model: lod.debug as unknown as Record<string, any>,
                        key: "vertical_lod_enabled",
                        tooltip: "Planned vertical LOD: XY/ZY thresholds + 12-рёберные Near/Fit/Far призмы",
                        legend: [
                            { id: "morph_vertical_near", label: "Near end", description: "Полная детализация: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.near, shape: "volume" },
                            { id: "morph_vertical_fit", label: "Fit end", description: "Среднее качество: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.mid, shape: "volume" },
                            { id: "morph_vertical_far", label: "Far end", description: "Грубая детализация: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.far, shape: "volume" },
                        ],
                        onChange: () => this.applySurfaceLayoutRuntimeChange(),
                    },
                    info: MORPH_MESH_VERTICAL_LOD_INFO,
                    getDefaults: () => createMorphMeshLodConfig().vertical_lod,
                    onChange: () => this.applySurfaceLayoutRuntimeChange(),
                    onReset: () => this.applySurfaceLayoutRuntimeChange(),
                    resetTooltip: "Reset MorphMesh vertical LOD",
                    smoothing: { applied: false, hidden: true },
                    quickEnable: true,
                }),
                {
                    id: "quality", title: "Quality (Качество)",
                    info: MORPH_MESH_SURFACE_RESOLUTION_INFO,
                    reset: {
                        target: lod as unknown as Record<string, any>,
                        getDefaults: () => {
                            const defaults = createMorphMeshLodConfig();
                            return {
                                near_resolution: defaults.near_resolution,
                                mid_resolution: defaults.mid_resolution,
                                far_resolution: defaults.far_resolution,
                            };
                        },
                        onReset: () => this.applySurfaceLayoutResolutionChange("near"),
                        tooltip: "Reset MorphMesh Near/Mid/Far resolutions",
                    },
                    fields: [
                        { id: "near_resolution", label: "Near Resolution (Ближнее)", model: lod as unknown as Record<string, any>, key: "near_resolution", min: 2, max: 300, step: 1, onChange: resolutionChanged("near"), quick: true },
                        { id: "mid_resolution", label: "Mid Resolution (Среднее)", model: lod as unknown as Record<string, any>, key: "mid_resolution", min: 2, max: 240, step: 1, onChange: resolutionChanged("mid"), quick: true },
                        { id: "far_resolution", label: "Far Resolution (Дальнее)", model: lod as unknown as Record<string, any>, key: "far_resolution", min: 2, max: 200, step: 1, onChange: resolutionChanged("far"), quick: true },
                    ],
                },
            ],
            representation: {
                getSnapshot: () => this.chunkRepresentationProvider.getChunkRepresentationSnapshot(),
                selector: {
                    id: "representation_mode",
                    label: "Representation (Отображение)",
                    model: representation as unknown as Record<string, any>,
                    key: "mode",
                    kind: "select",
                    options: {
                        "Auto · Production": "auto",
                        "Near · LOD 0": "near",
                        "Mid · LOD 1": "mid",
                        "Far · LOD 2": "far",
                        "Map · Schematic Gizmo": "map_schematic",
                    },
                    onChange: () => this.applySurfaceRepresentationChange(),
                },
                info: MORPH_MESH_CHUNK_REPRESENTATION_INFO,
            },
        });
        this.registerSurfaceLayoutModeSync(() => this._surfaceChunkLayerControl?.refresh());
        return this._surfaceChunkLayerControl;
    }

    getSurfaceObjectChunkLayerControl() {
        if (this._surfaceObjectChunkLayerControl) return this._surfaceObjectChunkLayerControl;
        const scatter = this.config.environment.scatter;
        const apply = () => this._applyEnvironmentConfig();
        this._surfaceObjectChunkLayerControl = new ChunkLayerControl({
            id: "objects",
            title: "Surface Objects",
            tabTitle: "Objects",
            accent: MORPH_MESH_SCATTER_GUI.accent,
            distributionSource: "Biome Scatter × Ground Height Mask",
            enabled: {
                id: "enabled", label: "Object Layer (Слой объектов)",
                model: scatter as unknown as Record<string, any>, key: "enabled", kind: "boolean",
                onChange: apply, quick: true,
            },
            info: MORPH_ENV_SCATTER_INFO,
            statusRows: [
                { label: "Vertical LOD · read-only", getValue: () => String(this._environmentScatter.runtime.vertical_lod) },
                { label: "Altitude, cells · read-only", getValue: () => Number(this._environmentScatter.runtime.altitude_cells || 0).toFixed(1) },
            ],
            debug: {
                model: scatter as unknown as Record<string, any>, key: "debug_enabled",
                tooltip: "Surface object chunk traces; models may remain disabled",
                legend: [
                    { id: "scatter_near", label: "Near", description: "Full-quality geometry and stable identities", color: CHUNK_TIER_COLORS.near, shape: "area" },
                    { id: "scatter_mid", label: "Mid", description: "Simplified geometry with the same transforms", color: CHUNK_TIER_COLORS.mid, shape: "area" },
                    { id: "scatter_preload", label: "Preload", description: "Incoming production records and scale fade", color: CHUNK_TIER_COLORS.preload, shape: "area" },
                ],
                onChange: apply,
                heightOffset: {
                    id: "debug_height_offset",
                    label: "Trace Height Offset, world (Смещение высоты)",
                    model: scatter as unknown as Record<string, any>,
                    key: "debug_height_offset",
                    min: -20,
                    max: 20,
                    step: 0.05,
                    onChange: () => this.saveConfig(),
                },
                heroProbe: createChunkTraceHeroProbeField({
                    model: scatter as unknown as Record<string, any>,
                    key: "debug_hero_probe",
                    onChange: () => this.saveConfig(),
                }),
                focusCell: createChunkTraceFocusCellField({
                    model: scatter as unknown as Record<string, any>,
                    key: "debug_show_focus_cell",
                    onChange: () => this.saveConfig(),
                }),
                effective: createChunkTraceEffectiveField({
                    model: scatter as unknown as Record<string, any>,
                    key: "debug_effective_zones",
                    onChange: () => this.saveConfig(),
                }),
            },
            reset: {
                target: scatter as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createMorphMeshEnvironmentConfig().scatter;
                    return {
                        near_chunks: defaults.near_chunks,
                        mid_chunks: defaults.mid_chunks,
                        preload_chunks: defaults.preload_chunks,
                        fade_seconds: defaults.fade_seconds,
                        rock_per_chunk: defaults.rock_per_chunk,
                        scrub_per_chunk: defaults.scrub_per_chunk,
                        cover_per_chunk: defaults.cover_per_chunk,
                        vertical_lod: { ...defaults.vertical_lod },
                        debug_enabled: defaults.debug_enabled,
                        debug_vertical_lod_enabled: defaults.debug_vertical_lod_enabled,
                        debug_height_offset: defaults.debug_height_offset,
                        debug_hero_probe: defaults.debug_hero_probe,
                        debug_show_focus_cell: defaults.debug_show_focus_cell,
                        debug_effective_zones: defaults.debug_effective_zones,
                    };
                },
                onReset: apply,
                tooltip: "Reset Surface Objects chunks (Сбросить чанки объектов)",
            },
            bands: [
                { band: "near", title: "Near (Ближняя)", min: 1, max: 63, getOuterWindow: () => chunkRadiusToOuterWindow(scatter.near_chunks), setOuterWindow: value => { scatter.near_chunks = chunkOuterWindowToRadius(value); }, onChange: apply },
                { band: "mid", title: "Mid (Средняя)", min: 1, max: 63, getOuterWindow: () => chunkRadiusToOuterWindow(scatter.mid_chunks), setOuterWindow: value => { scatter.mid_chunks = chunkOuterWindowToRadius(value); }, onChange: apply },
                // Inert-зона debug-контракта единых 4 зон: у scatter нет Far —
                // внешняя зона всегда Preload; синтетика = внешнее окно + 2.
                { band: "far", title: "Far · inert", min: 1, max: 73, getOuterWindow: () => chunkRadiusToOuterWindow(scatter.mid_chunks + scatter.preload_chunks) + 2, setOuterWindow: () => undefined, disabled: () => true, disabledReason: () => CHUNK_WINDOW_INERT_BAND_REASON, onChange: () => undefined },
            ],
            advancedBands: [
                { band: "preload", title: "Preload (Предзагрузка)", min: 1, max: 71, getInnerWindow: () => chunkRadiusToOuterWindow(scatter.mid_chunks), getOuterWindow: () => chunkRadiusToOuterWindow(scatter.mid_chunks + scatter.preload_chunks), setOuterWindow: value => { scatter.preload_chunks = Math.max(0, chunkOuterWindowToRadius(value) - scatter.mid_chunks); }, onChange: apply },
            ],
            sections: [
                // Вертикаль через canonical helper. Scatter реально применяет
                // temporal smoothing (computeSurfaceRepresentationWeight +
                // smoothing_s) → поле smoothing показано.
                createSurfaceVerticalLodSection({
                    config: scatter.vertical_lod,
                    debug: {
                        model: scatter as unknown as Record<string, any>,
                        key: "debug_vertical_lod_enabled",
                        tooltip: "Planned vertical LOD: XY/ZY thresholds + 12-рёберные Near/Fit/Far призмы",
                        legend: [
                            { id: "scatter_vertical_near", label: "Near end", description: "Полная детализация: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.near, shape: "volume" },
                            { id: "scatter_vertical_fit", label: "Fit end", description: "Среднее качество: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.mid, shape: "volume" },
                            { id: "scatter_vertical_far", label: "Far end", description: "Грубая детализация: порог высоты + XZ footprint призмы", color: CHUNK_TIER_COLORS.far, shape: "volume" },
                        ],
                        onChange: apply,
                    },
                    info: MORPH_ENV_SCATTER_VERTICAL_LOD_INFO,
                    getDefaults: () => createMorphMeshEnvironmentConfig().scatter.vertical_lod,
                    onChange: apply,
                    onReset: apply,
                    resetTooltip: "Reset Surface Objects vertical LOD",
                    smoothing: { applied: true },
                    quickEnable: true,
                }),
                {
                    id: "distribution_generation", title: "Distribution / Generation (Распределение / Генерация)",
                    info: MORPH_ENV_SCATTER_POPULATION_INFO,
                    fields: [
                        { id: "rock_per_chunk", label: "Rocks / Chunk (Камни)", model: scatter as unknown as Record<string, any>, key: "rock_per_chunk", min: 0, max: 32, step: 1, onChange: apply, quick: true },
                        { id: "scrub_per_chunk", label: "Shrubs / Chunk (Кусты)", model: scatter as unknown as Record<string, any>, key: "scrub_per_chunk", min: 0, max: 256, step: 1, onChange: apply, quick: true },
                        { id: "cover_per_chunk", label: "Cover / Chunk (Покров)", model: scatter as unknown as Record<string, any>, key: "cover_per_chunk", min: 0, max: 512, step: 1, onChange: apply, quick: true },
                    ],
                },
                {
                    id: "transition", title: "Edge Transition (Переход края)",
                    info: MORPH_ENV_SCATTER_TRANSITION_INFO,
                    fields: [
                        { id: "fade_seconds", label: "Appear / Leave, sec (Появление)", model: scatter as unknown as Record<string, any>, key: "fade_seconds", min: 0.05, max: 5, step: 0.05, onChange: apply, quick: true },
                    ],
                },
            ],
            representation: {
                getSnapshot: () => this.surfaceObjectChunkRepresentationProvider.getChunkRepresentationSnapshot(),
                info: MORPH_ENV_SCATTER_REPRESENTATION_INFO,
            },
        });
        this._surfaceObjectChunkGuiSyncers.add(() => this._surfaceObjectChunkLayerControl?.refresh());
        return this._surfaceObjectChunkLayerControl;
    }

    addChunkLayoutGui(
        folder: FolderApi,
        registerLocal = false,
    ) {
        this._surfaceLayoutGuiFolder = folder;
        if (registerLocal) this._localSurfaceLayoutGuiFolder = folder;
        this.getSurfaceChunkLayerControl().mount(folder);
        return folder;
    }

    addSurfaceObjectChunkLayoutGui(
        folder: FolderApi,
        registerLocal = false,
    ) {
        if (registerLocal) this._localSurfaceObjectLayoutGuiFolder = folder;
        this.getSurfaceObjectChunkLayerControl().mount(folder);
        return folder;
    }

    initGUI(context: MorphMeshGuiContext = {}) {
        if (this._guiFolder) return this._guiFolder;
        const parentFolder = context.parentFolder ?? options.gui as unknown as FolderApi;
        const rootAncestors = context.ancestors ?? [];
        const folderWaver = this._guiFolder = parentFolder.addFolder({
            title: context.title ?? "World Surface · MorphMesh",
            expanded: false
        });
        const registerQuickTarget = (
            id: SunFlyQuickControlTargetId,
            ancestors: FolderApi[],
            target: { element: HTMLElement },
            absolute = false,
        ) => {
            this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: absolute ? ancestors : [...rootAncestors, ...ancestors],
                target,
            }));
        };
        const updateMaterialOnly = () => {
            this._normalizeShaderConfigInPlace();
            this._materialConfigDirty = true;
            this._ensureSurfaceLayout();
            if (this._surfaceMaterials.length > 0) {
                this._applyShaderConfigToMaterials();
            }
            this._setMeshesVisible(this.config.enable);
            this.syncFieldState();
            this._syncLodDebug();
            this.saveConfig();
        };
        const updateWorldRuntime = () => this._applyWorldFieldMotionConfig();
        // Часто используемые controls всегда находятся в первых строках.
        const morphEnabledBinding = folderWaver.addInput(this.config, "enable", { label: "MorphMesh enabled" })
            .on("change", () => this.applyEnabledChange());
        addConfigEnableToggle({
            folder: folderWaver,
            getEnabled: () => this.config.enable === true,
            setEnabled: (enabled) => {
                this.config.enable = enabled;
                this.applyEnabledChange();
            },
            tooltip: "Создаёт или освобождает поверхность MorphMesh",
            sourceBinding: morphEnabledBinding,
        });
        addConfigDescriptionList({
            folder: folderWaver,
            expanded: false,
            items: MORPH_MESH_ROOT_INFO,
        });
        const surfaceChunkFolder = folderWaver.addFolder({
            title: "Chunks · Morph",
            expanded: false,
        });
        this.addChunkLayoutGui(surfaceChunkFolder, true);
        addTweakpaneCanonicalFolderToggle({
            folder: folderWaver,
            target: surfaceChunkFolder,
            tooltip: "Показать или скрыть Chunks · Morph",
        });
        addConfigResetButton({
            folder: folderWaver,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshConfigDefaults() as unknown as Record<string, any>,
            tooltip: "Сбросить весь MorphMesh к значениям по умолчанию",
            onReset: () => {
                this._applyEnvironmentConfig(true, false);
                this.applyEnabledChange();
                this._surfaceChunkLayerControl?.refresh();
                this._surfaceObjectChunkLayerControl?.refresh();
            },
        });
        const displayBinding = folderWaver.addInput(this.config.shaderMat, 'display', {
            label: "display type",
            options: {
                flat: "flat",
                wireframe: "wireframe",
                hidden: "hidden",
            },
        }).on('change', updateMaterialOnly);
        const morphOpacityBinding = folderWaver.addInput(this.config.shaderMat, 'opacity', { label: 'opacity', min: 0, max: 1, step: 0.01 }).on('change', updateMaterialOnly);
        folderWaver.addInput(this.config.shaderMat, 'doubleSide', { label: 'double side' }).on('change', updateMaterialOnly);
        const surfaceMaterialBinding = folderWaver.addInput(this.config.environment.material, "source", {
            label: "surface material",
            options: { Legacy: "legacy", "Environment PBR": "environment" },
        }).on("change", () => this._applyMaterialSourceChange());
        folderWaver.addInput(this.config.environment, "biome", {
            label: "biome",
            options: { Temperate: "temperate", Desert: "desert" },
        }).on("change", () => this._applyBiomeChange());
        const allThemeOptions = {
            ...getMorphMeshTerrainThemeOptions("temperate"),
            ...getMorphMeshTerrainThemeOptions("desert"),
        };
        folderWaver.addInput(this.config.environment.material, "theme", {
            label: "material theme",
            options: allThemeOptions,
        }).on("change", () => {
            const environment = this.config.environment;
            const definition = MORPH_MESH_TERRAIN_THEMES[environment.material.theme];
            environment.biome = definition.biome;
            environment.material.theme = normalizeMorphMeshTerrainTheme(
                environment.material.theme,
                environment.biome,
            );
            this._applyEnvironmentConfig(true);
            this._terrainTexturePreview?.refresh();
        });
        folderWaver.addButton({ title: "Reset display" }).on("click", () => {
            this.config.shaderMat.display = "flat";
            this.config.shaderMat.opacity = 1;
            this.config.shaderMat.doubleSide = true;
            updateMaterialOnly();
        });

        const materialFolder = folderWaver.addFolder({
            title: "Legacy material",
            expanded: false,
        });
        addConfigResetButton({
            folder: materialFolder,
            target: this.config.shaderMat as unknown as Record<string, any>,
            getDefaults: () => ({ diffuse: "#1978d1", roughness: 0.5, metalness: 0.1 }),
            onReset: updateMaterialOnly,
            tooltip: "Reset legacy MorphMesh material",
        });
        const legacyColorBinding = materialFolder.addInput(this.config.shaderMat, 'diffuse', { label: 'color' }).on('change', updateMaterialOnly);
        const legacyRoughnessBinding = materialFolder.addInput(this.config.shaderMat, 'roughness', { label: 'roughness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        const legacyMetalnessBinding = materialFolder.addInput(this.config.shaderMat, 'metalness', { label: 'metalness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        addConfigDescriptionList({
            folder: materialFolder,
            expanded: false,
            items: MORPH_MESH_MATERIAL_INFO,
        });

        const environmentFolder = this._environmentGuiFolder = folderWaver.addFolder({
            title: "Surface Generation & Materials",
            expanded: false,
        });
        addConfigResetButton({
            folder: environmentFolder,
            target: this.config.environment as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig(),
            onReset: () => this._applyEnvironmentConfig(true),
            tooltip: "Reset MorphMesh environment",
        });
        const environmentEnabledBinding = environmentFolder.addInput(this.config.environment, "enabled", { label: "enable" })
            .on("change", () => this._applyEnvironmentMasterChange());
        addConfigEnableToggle({
            folder: environmentFolder,
            getEnabled: () => this.config.environment.enabled === true,
            setEnabled: (enabled) => {
                this.config.environment.enabled = enabled;
                this._applyEnvironmentMasterChange();
            },
            tooltip: "Включает генерацию рельефа, материалов и объектов окружения MorphMesh",
            sourceBinding: environmentEnabledBinding,
        });

        const scaleParent = context.worldSystemsFolder ?? environmentFolder;
        const scaleFolder = context.worldScaleFolder ?? scaleParent.addFolder({
            title: context.worldSystemsFolder ? "World Scale" : "Physical Scale (Hummingbird)",
            expanded: false,
        });
        const scaleAncestors = context.worldSystemsFolder
            ? [...(context.worldSystemsAncestors ?? rootAncestors), scaleFolder]
            : [folderWaver, environmentFolder, scaleFolder];
        const physicalScale = this.config.environment.scale;
        addConfigResetButton({
            folder: scaleFolder,
            target: physicalScale as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().scale,
            onReset: () => this._applyEnvironmentConfig(true),
            tooltip: "Reset 10 cm hummingbird scale calibration",
        });
        scaleFolder.addInput(physicalScale, "reference_enabled", { label: "show 10 cm reference" }).on("change", () => this._applyEnvironmentConfig());
        scaleFolder.addInput(physicalScale, "reference_length_m", { label: "reference length, m", min: 0.02, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scaleFolder.addInput(physicalScale, "meters_per_unit", { label: "meters / world unit", min: 0.005, max: 1, step: 0.005 }).on("change", () => this._applyEnvironmentConfig(true));
        const objectScaleBinding = scaleFolder.addInput(physicalScale, "object_scale", { label: "environment object scale", min: 0.05, max: 20, step: 0.05 }).on("change", () => this._applyEnvironmentConfig());
        addConfigDescriptionList({ folder: scaleFolder, expanded: false, items: MORPH_ENV_SCALE_INFO });

        const terrain = this.config.environment.terrain;
        const terrainFolder = environmentFolder.addFolder({ title: "Terrain height", expanded: false });
        addConfigResetButton({
            folder: terrainFolder,
            target: terrain as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().terrain,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset layered terrain",
        });
        const terrainEnabledBinding = terrainFolder.addInput(terrain, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        addConfigEnableToggle({
            folder: terrainFolder,
            getEnabled: () => terrain.enabled === true,
            setEnabled: (enabled) => {
                terrain.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Включает слоистое изменение высоты поверхности",
            sourceBinding: terrainEnabledBinding,
        });
        terrainFolder.addInput(terrain, "seed", { label: "seed", min: 1, max: 999999, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        const terrainBlendBinding = terrainFolder.addInput(terrain, "blend", { label: "legacy / layered", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "warp_scale", { label: "warp scale", min: 0.01, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "warp_strength", { label: "warp strength", min: 0, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "macro_scale", { label: "macro scale", min: 0.01, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "macro_strength", { label: "macro strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "hills_scale", { label: "hills scale", min: 0.01, max: 8, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "hills_strength", { label: "hills strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "ridge_scale", { label: "ridge scale", min: 0.01, max: 8, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "ridge_strength", { label: "ridge strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "detail_scale", { label: "detail scale", min: 0.01, max: 16, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "detail_strength", { label: "detail strength", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        addConfigDescriptionList({ folder: terrainFolder, expanded: false, items: MORPH_ENV_TERRAIN_INFO });

        const terrainMaterialFolder = environmentFolder.addFolder({ title: "Terrain material", expanded: false });
        const terrainMaterial = this.config.environment.material;
        let syncTerrainAlphaBindings = () => {};
        addConfigResetButton({
            folder: terrainMaterialFolder,
            target: terrainMaterial as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createMorphMeshEnvironmentConfig().material;
                return {
                    ...defaults,
                    source: terrainMaterial.source,
                    enabled: terrainMaterial.enabled,
                    theme: terrainMaterial.theme,
                };
            },
            onReset: () => {
                this._applyEnvironmentConfig();
                syncTerrainAlphaBindings();
            },
            tooltip: "Reset terrain material tuning",
        });
        const terrainThemeBinding = terrainMaterialFolder.addInput(terrainMaterial, "theme", {
            label: "theme",
            options: allThemeOptions,
        }).on("change", () => {
            const definition = MORPH_MESH_TERRAIN_THEMES[terrainMaterial.theme];
            this.config.environment.biome = definition.biome;
            this._applyEnvironmentConfig(true);
            this._terrainTexturePreview?.refresh();
        });
        const terrainMaterialDebugViewBinding = terrainMaterialFolder.addInput(terrainMaterial, "debug_view", {
            label: "material view",
            options: { Final: "final", "Blend weights (G/T/R)": "weights", "Ground only": "ground", "Transition only": "transition", "Rock only": "rock", "Alpha mask": "alpha" },
        }).on("change", () => this._applyEnvironmentConfig());
        const terrainTextureScaleBinding = terrainMaterialFolder.addInput(terrainMaterial, "texture_scale", { label: "global texture scale", min: 0.05, max: 20, step: 0.05 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "patch_size", { label: "material patch, m", min: 0.1, max: 100, step: 0.1 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "transition_strength", { label: "transition coverage", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "rock_coverage", { label: "rock coverage", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "slope_influence", { label: "slope influence", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "normal_strength", { label: "normal strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "roughness_floor", { label: "roughness floor", min: 0.5, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        const materialAlphaFolder = terrainMaterialFolder.addFolder({ title: "Terrain alpha", expanded: false });
        addConfigResetButton({
            folder: materialAlphaFolder,
            target: terrainMaterial as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createMorphMeshEnvironmentConfig().material;
                return {
                    alpha_enabled: defaults.alpha_enabled,
                    alpha_mode: defaults.alpha_mode,
                    alpha_source: defaults.alpha_source,
                    alpha_invert: defaults.alpha_invert,
                    alpha_strength: defaults.alpha_strength,
                    alpha_cutoff: defaults.alpha_cutoff,
                    alpha_softness: defaults.alpha_softness,
                    alpha_height_min_m: defaults.alpha_height_min_m,
                    alpha_height_max_m: defaults.alpha_height_max_m,
                    opacity_composite: defaults.opacity_composite,
                };
            },
            onReset: () => {
                this._applyEnvironmentConfig();
                syncTerrainAlphaBindings();
            },
            tooltip: "Reset terrain alpha mask",
        });
        const alphaEnabledBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_enabled", { label: "enable alpha mask" }).on("change", () => this._applyEnvironmentConfig());
        addConfigEnableToggle({
            folder: materialAlphaFolder,
            getEnabled: () => terrainMaterial.alpha_enabled === true,
            setEnabled: (enabled) => {
                terrainMaterial.alpha_enabled = enabled;
                this._applyEnvironmentConfig();
                syncTerrainAlphaBindings();
            },
            tooltip: "Включает alpha-маску материала поверхности",
            sourceBinding: alphaEnabledBinding,
        });
        const alphaModeBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_mode", { label: "alpha mode", options: { Masked: "masked", "Soft preview": "soft" } }).on("change", () => this._applyEnvironmentConfig());
        const alphaSourceBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_source", { label: "alpha source", options: { Height: "height", Ground: "ground", Transition: "transition", Rock: "rock" } }).on("change", () => this._applyEnvironmentConfig());
        const alphaInvertBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_invert", { label: "invert alpha" }).on("change", () => this._applyEnvironmentConfig());
        const alphaStrengthBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_strength", { label: "alpha strength", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        const alphaCutoffBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_cutoff", { label: "alpha cutoff", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        const alphaSoftnessBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_softness", { label: "alpha softness", min: 0.001, max: 0.5, step: 0.001 }).on("change", () => this._applyEnvironmentConfig());
        const alphaHeightMinBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_height_min_m", { label: "height min, m", min: -2, max: 2, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        const alphaHeightMaxBinding = materialAlphaFolder.addInput(terrainMaterial, "alpha_height_max_m", { label: "height max, m", min: -2, max: 2, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        const opacityCompositeBinding = materialAlphaFolder.addInput(terrainMaterial, "opacity_composite", { label: "opacity overlap", options: { "Smooth blend": "blend", "Depth-safe dither": "dither" } }).on("change", () => this._applyEnvironmentConfig());
        syncTerrainAlphaBindings = () => {
            const alphaEnabled = terrainMaterial.alpha_enabled === true;
            alphaModeBinding.disabled = !alphaEnabled;
            alphaSourceBinding.disabled = !alphaEnabled;
            alphaInvertBinding.disabled = !alphaEnabled;
            alphaStrengthBinding.disabled = !alphaEnabled;
            alphaCutoffBinding.disabled = !alphaEnabled;
            alphaSoftnessBinding.disabled = !alphaEnabled || terrainMaterial.alpha_mode !== "soft";
            const heightDisabled = !alphaEnabled || terrainMaterial.alpha_source !== "height";
            alphaHeightMinBinding.disabled = heightDisabled;
            alphaHeightMaxBinding.disabled = heightDisabled;
        };
        alphaEnabledBinding.on("change", syncTerrainAlphaBindings);
        alphaModeBinding.on("change", syncTerrainAlphaBindings);
        alphaSourceBinding.on("change", syncTerrainAlphaBindings);
        syncTerrainAlphaBindings();
        addConfigDescriptionList({ folder: materialAlphaFolder, expanded: false, items: MORPH_ENV_MATERIAL_ALPHA_INFO });
        const materialAdvancedFolder = terrainMaterialFolder.addFolder({ title: "Advanced blend", expanded: false });
        addConfigResetButton({
            folder: materialAdvancedFolder,
            target: terrainMaterial as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createMorphMeshEnvironmentConfig().material;
                return {
                    ground_tile: defaults.ground_tile,
                    transition_tile: defaults.transition_tile,
                    rock_tile: defaults.rock_tile,
                    slope_start: defaults.slope_start,
                    slope_end: defaults.slope_end,
                };
            },
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset advanced terrain blend",
        });
        materialAdvancedFolder.addInput(terrainMaterial, "ground_tile", { label: "ground ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "transition_tile", { label: "transition ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "rock_tile", { label: "rock ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "slope_start", { label: "slope start", min: 0, max: 1, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "slope_end", { label: "slope end", min: 0, max: 1, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        addConfigDescriptionList({ folder: materialAdvancedFolder, expanded: false, items: MORPH_ENV_MATERIAL_ADVANCED_INFO });
        this._terrainTexturePreview = addMorphMeshTerrainTexturePreview(
            terrainMaterialFolder,
            () => this.config.environment.material.theme,
        );
        addConfigDescriptionList({ folder: terrainMaterialFolder, expanded: false, items: MORPH_ENV_MATERIAL_INFO });

        const scatter = this.config.environment.scatter;
        const scatterParent = context.surfaceContentFolder ?? environmentFolder;
        const scatterFolder = this._surfaceObjectsGuiFolder = scatterParent.addFolder({
            title: context.surfaceObjectTitle ?? "Surface Objects",
            expanded: false,
        });
        const scatterAncestors = context.surfaceContentFolder
            ? [...(context.surfaceContentAncestors ?? rootAncestors), scatterFolder]
            : [folderWaver, environmentFolder, scatterFolder];
        const scatterEnabledBinding = scatterFolder.addInput(scatter, "enabled", { label: "enable surface objects" }).on("change", () => this._applyEnvironmentConfig());
        addConfigEnableToggle({
            folder: scatterFolder,
            getEnabled: () => scatter.enabled === true,
            setEnabled: (enabled) => {
                scatter.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Создаёт или освобождает камни, кусты и покров на поверхности",
            sourceBinding: scatterEnabledBinding,
        });
        addConfigDescriptionList({ folder: scatterFolder, expanded: false, items: MORPH_ENV_SCATTER_INFO });
        const surfaceObjectChunkFolder = scatterFolder.addFolder({
            title: "Chunks · Objects",
            expanded: false,
        });
        this.addSurfaceObjectChunkLayoutGui(surfaceObjectChunkFolder, true);
        addTweakpaneCanonicalFolderToggle({
            folder: scatterFolder,
            target: surfaceObjectChunkFolder,
            tooltip: "Показать или скрыть Chunks · Objects",
        });
        addConfigResetButton({
            folder: scatterFolder,
            target: scatter as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createMorphMeshEnvironmentConfig().scatter;
                return {
                    enabled: defaults.enabled,
                    ground_mask_mode: defaults.ground_mask_mode,
                    seed: defaults.seed,
                    rocks: defaults.rocks,
                    scrub: defaults.scrub,
                    ground_cover: defaults.ground_cover,
                    near_chunks: defaults.near_chunks,
                    mid_chunks: defaults.mid_chunks,
                    preload_chunks: defaults.preload_chunks,
                    fade_seconds: defaults.fade_seconds,
                    rock_per_chunk: defaults.rock_per_chunk,
                    scrub_per_chunk: defaults.scrub_per_chunk,
                    cover_per_chunk: defaults.cover_per_chunk,
                    vertical_lod: { ...defaults.vertical_lod },
                    max_slope: defaults.max_slope,
                    rock_size_m: defaults.rock_size_m,
                    scrub_size_m: defaults.scrub_size_m,
                    cover_size_m: defaults.cover_size_m,
                    cast_shadows: defaults.cast_shadows,
                    map_debug_enabled: defaults.map_debug_enabled,
                    debug_enabled: defaults.debug_enabled,
                    debug_height_offset: defaults.debug_height_offset,
                };
            },
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset rocks, shrubs and ground-cover distribution",
        });
        scatterFolder.addInput(scatter, "seed", { label: "seed", min: 1, max: 999999, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        const scatterRocksBinding = scatterFolder.addInput(scatter, "rocks", { label: "rocks" }).on("change", () => this._applyEnvironmentConfig());
        const scatterScrubBinding = scatterFolder.addInput(scatter, "scrub", { label: "desert shrubs" }).on("change", () => this._applyEnvironmentConfig());
        const scatterGroundCoverBinding = scatterFolder.addInput(scatter, "ground_cover", { label: "temperate ground cover" }).on("change", () => this._applyEnvironmentConfig());
        const scatterGroundMaskFolder = scatterFolder.addFolder({ title: "Ground Height Mask", expanded: false });
        const scatterGroundMaskBinding = scatterGroundMaskFolder.addInput(scatter, "ground_mask_mode", {
            label: "mode",
            options: { Off: "off", Height: "replace" },
        }).on("change", () => this._applyEnvironmentConfig());
        scatterGroundMaskFolder.addMonitor(this._environmentScatter.runtime, "ground_mask_source", { label: "source", readonly: true });
        addConfigDescriptionList({ folder: scatterGroundMaskFolder, expanded: false, items: MORPH_ENV_SCATTER_GROUND_MASK_INFO });
        addConfigResetButton({
            folder: scatterGroundMaskFolder,
            target: scatter as unknown as Record<string, any>,
            getDefaults: () => ({ ground_mask_mode: createMorphMeshEnvironmentConfig().scatter.ground_mask_mode }),
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset Surface object Ground Height Mask",
        });
        scatterFolder.addInput(scatter, "max_slope", { label: "max slope", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "rock_size_m", { label: "rock size, m", min: 0.005, max: 2, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "scrub_size_m", { label: "shrub size, m", min: 0.01, max: 3, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "cover_size_m", { label: "ground cover size, m", min: 0.002, max: 1, step: 0.002 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "cast_shadows", { label: "cast shadows" }).on("change", () => this._applyEnvironmentConfig());

        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphEnabled, [folderWaver], morphEnabledBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphDisplay, [folderWaver], displayBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphMaterial, [folderWaver], surfaceMaterialBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphSurface, [folderWaver], surfaceMaterialBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphOpacity, [folderWaver], morphOpacityBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyColor, [folderWaver, materialFolder], legacyColorBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyRoughness, [folderWaver, materialFolder], legacyRoughnessBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyMetalness, [folderWaver, materialFolder], legacyMetalnessBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphEnvironment, [folderWaver, environmentFolder], environmentEnabledBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphTheme, [folderWaver, environmentFolder, terrainMaterialFolder], terrainThemeBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphTextureScale, [folderWaver, environmentFolder, terrainMaterialFolder], terrainTextureScaleBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphMaterialDebugView, [folderWaver, environmentFolder, terrainMaterialFolder], terrainMaterialDebugViewBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphTerrainEnabled, [folderWaver, environmentFolder, terrainFolder], terrainEnabledBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphHeightLayout, [folderWaver, environmentFolder], terrainFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphTerrainBlend, [folderWaver, environmentFolder, terrainFolder], terrainBlendBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaEnabled, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaEnabledBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaMode, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaModeBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaSource, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaSourceBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaInvert, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaInvertBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaStrength, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaStrengthBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaCutoff, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaCutoffBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaSoftness, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaSoftnessBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaHeightMin, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaHeightMinBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaHeightMax, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], alphaHeightMaxBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphOpacityComposite, [folderWaver, environmentFolder, terrainMaterialFolder, materialAlphaFolder], opacityCompositeBinding);
        const externalScatterFolder = context.surfaceContentFolder != null;
        const externalScaleFolder = context.worldSystemsFolder != null;
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterEnabled, scatterAncestors, scatterEnabledBinding, externalScatterFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterRocks, scatterAncestors, scatterRocksBinding, externalScatterFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterScrub, scatterAncestors, scatterScrubBinding, externalScatterFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterGroundCover, scatterAncestors, scatterGroundCoverBinding, externalScatterFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterGroundMask, [...scatterAncestors, scatterGroundMaskFolder], scatterGroundMaskBinding, externalScatterFolder);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphScatterObjectScale, scaleAncestors, objectScaleBinding, externalScaleFolder);

        const wind = this.config.environment.wind;
        // This is the preserved local Surface branch, not the canonical world
        // owner. World Wind lives once at Visual World / Layer / 0.2 Wind.
        const windFolder = this._environmentWindGuiFolder = environmentFolder.addFolder({
            title: "Surface Legacy Wind",
            expanded: false,
        });
        addConfigResetButton({
            folder: windFolder,
            target: wind as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().wind,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset environment wind",
        });
        const windEnabledBinding = windFolder.addInput(wind, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        addConfigEnableToggle({
            folder: windFolder,
            getEnabled: () => wind.enabled === true,
            setEnabled: (enabled) => {
                wind.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Включает сохранённый локальный legacy-ветер поверхности",
            sourceBinding: windEnabledBinding,
        });
        windFolder.addInput(wind, "sync_grass", { label: "sync grass" }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "direction", { label: "direction °", min: -180, max: 180, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "speed", { label: "speed", min: 0, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "strength", { label: "grass strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "wave_scale", { label: "grass wave", min: 0.02, max: 8, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        addConfigDescriptionList({ folder: windFolder, expanded: false, items: MORPH_ENV_WIND_INFO });

        const sun = this.config.environment.sun;
        const shadows = sun.shadows;
        const sunParent = context.worldSystemsFolder ?? environmentFolder;
        const sunFolder = this._environmentSunGuiFolder = sunParent.addFolder({
            title: "World Shadows",
            expanded: false,
        });
        addConfigResetButton({
            folder: sunFolder,
            target: shadows as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().sun.shadows,
            onReset: () => {
                sun.helpers = createMorphMeshEnvironmentConfig().sun.helpers;
                this._applyEnvironmentConfig();
                (sunFolder as any).refresh?.();
            },
            tooltip: "Reset world shadows",
        });
        const shadowsEnabledBinding = sunFolder.addInput(shadows, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        addConfigEnableToggle({
            folder: sunFolder,
            getEnabled: () => shadows.enabled === true,
            setEnabled: (enabled) => {
                shadows.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Включает направленные тени мира",
            sourceBinding: shadowsEnabledBinding,
        });
        sunFolder.addInput(sun, "helpers", { label: "shadow camera helper" }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "map_size", { label: "map size", options: { "512": 512, "1024": 1024, "2048": 2048, "4096": 4096 } }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "radius", { label: "radius", min: 4, max: 250, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "near", { label: "near", min: 0.01, max: 100, step: 0.1 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "far", { label: "far", min: 10, max: 2000, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "bias", { label: "bias", min: -0.02, max: 0.02, step: 0.0001 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(shadows, "normal_bias", { label: "normal bias", min: 0, max: 2, step: 0.001 }).on("change", () => this._applyEnvironmentConfig());
        addConfigDescriptionList({ folder: sunFolder, expanded: false, items: MORPH_ENV_SHADOW_INFO });

        const worldFieldFolder = folderWaver.addFolder({
            title: "World field motion",
            expanded: false,
        });
        addConfigResetButton({
            folder: worldFieldFolder,
            target: this.config.shaderMat as unknown as Record<string, any>,
            getDefaults: () => ({
                dTime: -1,
                amplitude: 0.4,
                frequency: 0.5,
                speed: new THREE.Vector2(0, 0.5),
            }),
            onReset: updateWorldRuntime,
            tooltip: "Reset MorphMesh world motion",
        });
        worldFieldFolder.addInput(this.config.shaderMat, 'dTime', { step: 0.001, min: -1, max: 100, }).on('change', updateWorldRuntime);
        const baseAmplitudeBinding = worldFieldFolder.addInput(this.config.shaderMat, 'amplitude', { label: 'amplitude', min: 0, max: 3 }).on('change', updateWorldRuntime);
        const baseFrequencyBinding = worldFieldFolder.addInput(this.config.shaderMat, 'frequency', { label: 'frequency', min: 0, max: 0.5 }).on('change', updateWorldRuntime);
        const baseSpeedBinding = worldFieldFolder.addInput(this.config.shaderMat, 'speed', { label: 'speed', min: 0, max: 2 }).on('change', updateWorldRuntime);
        addConfigDescriptionList({
            folder: worldFieldFolder,
            expanded: false,
            items: MORPH_MESH_WORLD_FIELD_INFO,
        });
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphBaseAmplitude, [folderWaver, worldFieldFolder], baseAmplitudeBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphBaseFrequency, [folderWaver, worldFieldFolder], baseFrequencyBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.morphBaseSpeed, [folderWaver, worldFieldFolder], baseSpeedBinding);

        // Shader detail был legacy-интерфейсом неиспользуемых/dead веток.
        // Поля остаются в config для совместимости старых save, но из GUI скрыты.
        this._syncEnvironmentGui = () => {
            const environmentEnabled = this._isEnvironmentEnabled();
            const pbr = this._isTerrainMaterialEnabled();
            (materialFolder as any).disabled = pbr;
            (terrainMaterialFolder as any).disabled = !pbr;
            (terrainFolder as any).disabled = !environmentEnabled;
            (scatterFolder as any).disabled = !environmentEnabled;
            (windFolder as any).disabled = !environmentEnabled;
            (sunFolder as any).disabled = !environmentEnabled;
            this._terrainTexturePreview?.refresh();
        };
        this._syncEnvironmentGui();
        return folderWaver;
    }
}
