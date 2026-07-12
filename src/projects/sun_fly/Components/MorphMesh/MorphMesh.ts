import { Camera, Color, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import * as THREE from 'three';
import { FolderApi } from "tweakpane";

import { normalizeMorphMeshSurfaceConfig, windowModeToSize } from "../../config";
import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
} from "../../../../base/tweakpane/TweakpaneTools";
import { monkeyPatch } from "../../../../helper/ShaderHelpers";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import { CustomPlaneGeometry, type CustomPlaneTransitionEdge } from "./CustomPlaneGeometry";
import { MorphMeshLodDebug } from "./MorphMeshLodDebug";
import {
    constrainMorphMeshLodResolution,
    constrainMorphMeshLodWindow,
    createMorphMeshLodConfig,
    createMorphMeshLodLayout,
    getMorphMeshMidWindowDefault,
    getMorphMeshLodBand,
    getMorphMeshLodTransition,
    normalizeMorphMeshLodConfig,
    type MorphMeshLodBand,
    type MorphMeshLodLayout,
    type MorphMeshLodResolutionKey,
    type MorphMeshLodWindowKey,
} from "./MorphMeshLodConfig";
import {
    MORPH_MESH_GUI,
    MORPH_MESH_LOD_LEGEND,
    MORPH_MESH_MATERIAL_INFO,
    MORPH_MESH_ROOT_INFO,
    MORPH_MESH_SURFACE_LAYOUT_INFO,
    MORPH_MESH_SURFACE_LAYOUT_MONITORS,
    MORPH_MESH_WORLD_FIELD_INFO,
} from "./MorphMeshGuiMeta";
import {
    applyMorphMeshEnvironmentConfigInPlace,
    createMorphMeshEnvironmentConfig,
    createMorphMeshEnvironmentPreset,
    type MorphMeshEnvironmentPreset,
} from "./MorphMeshEnvironmentConfig";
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
} from "./MorphMeshTerrainCatalog";
import { addMorphMeshTerrainTexturePreview } from "./MorphMeshTerrainPreview";
import { MorphMeshEnvironmentScatter } from "./MorphMeshEnvironmentScatter";
import { MorphMeshScaleReference } from "./MorphMeshScaleReference";

type MorphMeshHeroLike = unknown;
export type MorphMeshSurfaceDisplayMode = "flat" | "wireframe" | "hidden";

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
    private _surfaceStateKey = ""
    private _surfaceDirty = true
    private _lastChunkSize = -1
    private _lastChunkWindowMode: number | null = null
    private _lastSurfaceWindowMode: number | null = null
    private _materialConfigDirty = true
    private _lastMaterialConfigKey = ""
    private _guiFolder: FolderApi | null = null
    private _environmentGuiFolder: FolderApi | null = null
    private _environmentSunGuiFolder: FolderApi | null = null
    private _surfaceLayoutGuiFolder: FolderApi | null = null
    private readonly _surfaceLayoutModeSyncers = new Set<() => void>()
    private _syncEnvironmentGui: (() => void) | null = null
    private _terrainTexturePreview: { refresh(): void; dispose(): void } | null = null
    private readonly _environmentScatter = new MorphMeshEnvironmentScatter()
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
    private _environmentSunHelper: THREE.DirectionalLightHelper | null = null
    private _environmentShadowHelper: THREE.CameraHelper | null = null
    private _shadowRenderer: THREE.WebGLRenderer | null = null
    private _shadowRendererState: { enabled: boolean; type: THREE.ShadowMapType } | null = null
    private readonly _sunTargetWorld = new Vector3()
    private readonly _sunPositionWorld = new Vector3()
    private readonly _sunDirectionWorld = new Vector3()
    private readonly _externalSunDirection = new Vector3()
    private _hasExternalSunDirection = false
    private _externalSunDayFactor = 1
    private readonly _surfaceLayoutRuntime = {
        mode: "Center / Outer",
        chunk_size: 0,
        near_width: 0,
        mid_width: 0,
        far_width: 0,
    }

    config = {
        enable: true,
        surface: normalizeMorphMeshSurfaceConfig(null),
        lod: createMorphMeshLodConfig(normalizeMorphMeshSurfaceConfig(null)),
        environment: createMorphMeshEnvironmentConfig(),
        shaderMat: {
            dTime: -1,
            display: "flat" as MorphMeshSurfaceDisplayMode,
            opacity: 1,
            wirframe: false,
            // false → FrontSide: terrain видно сверху, обратные грани не растеризуем.
            doubleSide: true,
            diffuse: '#1978d1',
            roughness: 0.5,
            metalness: 0.1,
            amplitude: 0.4,
            frequency: 0.5,
            speed: new THREE.Vector2(0, .5),

            cameraDens: 1.52,
            cameraDensDepth: 0.75,
            cameraDensSize: 1,
            cameraRad: 3.03,

            uDistortionFrequency: 1.5,
            uDistortionStrength: 0.65,
            uDisplacementFrequency: 2.120,
            uDisplacementStrength: 0.152,
        }
    };

     saveConfig() {
        this._normalizeSurfaceConfigInPlace();
        this._normalizeLodConfigInPlace();
        this._normalizeShaderConfigInPlace();
        applyMorphMeshEnvironmentConfigInPlace(this.config.environment, this.config.environment);
        options.Set('morphMesh_config', this.config);
    }

    applyMaterialConfig(force = false) {
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials(force);
        this.saveConfig();
    }

    private _normalizeSurfaceConfigInPlace(surface = this.config.surface) {
        const next = normalizeMorphMeshSurfaceConfig(surface);
        next.ch_size_c = Math.min(next.ch_size_c, next.ch_size);
        Object.assign(this.config.surface, next);
    }

    private _normalizeLodConfigInPlace(lod = this.config.lod) {
        const next = normalizeMorphMeshLodConfig(lod, this.config.surface);
        const debug = this.config.lod.debug;
        Object.assign(this.config.lod, next);
        Object.assign(debug, next.debug);
        this.config.lod.debug = debug;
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

    private _shouldUseDepthProxy() {
        // The legacy cloud mask is kept for old flat presets. Environment PBR
        // opacity must expose the actual sky/background, so an opaque depth-only
        // proxy would defeat the requested transparency.
        return this._getSurfaceOpacity() < 1 && !this._isTerrainMaterialEnabled();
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
        return this._isEnvironmentEnabled() && this.config.environment.sun.enabled === true;
    }

    get environmentSunGuiFolder() {
        return this._environmentSunGuiFolder;
    }

    get environmentGuiFolder() {
        return this._environmentGuiFolder;
    }

    getScatterDebugChunks() {
        return this._environmentScatter.getDebugChunks();
    }

    setCloudSunRuntime(direction: Vector3 | null | undefined, dayFactor = 1) {
        this._hasExternalSunDirection = !!direction;
        if (direction) this._externalSunDirection.copy(direction).normalize();
        this._externalSunDayFactor = Math.max(0, Math.min(1, Number(dayFactor) || 0));
    }

    private _shouldBuildSurfaceMeshes() {
        return this.config.enable
            && this._getSurfaceDisplayMode() !== "hidden"
            && this._getSurfaceOpacity() > 0;
    }

    private _applyStoredConfigInPlace(storedConfig: any, rawStoredConfig: any = storedConfig) {
        if (!storedConfig || typeof storedConfig !== 'object') return;

        this.config.enable = storedConfig.enable ?? this.config.enable;
        const storedLod = rawStoredConfig?.lod && typeof rawStoredConfig.lod === "object"
            ? rawStoredConfig.lod
            : null;
        this._normalizeSurfaceConfigInPlace(storedConfig.surface);

        let lodForMigration = storedLod
            ? {
                ...storedLod,
                near_window: storedLod.near_window ?? this.config.surface.ch_size_c,
                far_window: storedLod.far_window ?? this.config.surface.ch_size,
                near_resolution: storedLod.near_resolution ?? this.config.surface.centerResolution,
                far_resolution: storedLod.far_resolution ?? this.config.surface.outerResolution,
            }
            : null;
        if (storedLod) {
            const oldNearWindow = Number(lodForMigration?.near_window);
            const oldMidWindow = Number(storedLod.mid_window);
            const oldFarWindow = Number(lodForMigration?.far_window);
            const hasCollapsedFirstIterationMid = storedLod.schema_version !== 3
                && Number.isFinite(oldNearWindow)
                && Number.isFinite(oldMidWindow)
                && Number.isFinite(oldFarWindow)
                && oldMidWindow <= oldNearWindow
                && oldFarWindow > oldNearWindow;

            if (hasCollapsedFirstIterationMid) {
                lodForMigration = {
                    ...lodForMigration,
                    mid_window: getMorphMeshMidWindowDefault(oldNearWindow, oldFarWindow),
                };
            }
        }
        this._normalizeLodConfigInPlace(lodForMigration);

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
        this.worldField = worldField ?? new WorldField();
        // Сохраняем публичные ссылки для совместимости с текущим кодом.
        this.fieldOffset = this.worldField.fieldOffset;
        this.dPosMap_time = this.worldField.dPosMapTime;

        const rawStoredConfig = options.Get('morphMesh_config', null);
        const storedConfig = options.Read('morphMesh_config', this.config, true);
        this._applyStoredConfigInPlace(storedConfig, rawStoredConfig);
        this._normalizeSurfaceConfigInPlace();
        this._normalizeLodConfigInPlace();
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
        return this.config.lod.enabled
            ? this.config.lod.far_window
            : this.config.surface.ch_size;
    }

    private _getRecommendedWorldWindowMode() {
        const surfaceWindow = windowModeToSize(this._getActiveSurfaceWindowMode());
        // Рекомендация только для диагностики.
        // Автоматически менять размер окна мира нельзя: глобальная чанковая схема уже стабильна.
        return surfaceWindow + 2;
    }

    private _warnIfWorldFieldWindowTooSmall() {
        const surfaceWindow = windowModeToSize(this._getActiveSurfaceWindowMode());
        const worldWindow = windowModeToSize(this.worldField.chunkConfig.ch_size);
        const recommendedWindow = this._getRecommendedWorldWindowMode();

        if (worldWindow >= recommendedWindow) {
            return;
        }

        console.warn("[MorphMesh][window_too_small]", {
            surfaceWindow,
            worldWindow,
            recommendedWindow,
            reason: "runtime world window has no safe padding around visible surface; rebuild hitch may appear on field window boundary",
        });
    }

    private _getRenderWindowSize() {
        const wanted = windowModeToSize(this._getActiveSurfaceWindowMode());
        const available = windowModeToSize(this.worldField.chunkConfig.ch_size);
        return Math.max(1, Math.min(wanted, available));
    }

    private _getCenterWindowSize() {
        const wanted = windowModeToSize(this.config.surface.ch_size_c);
        const available = this._getRenderWindowSize();
        return Math.max(1, Math.min(wanted, available));
    }

    private _getExperimentalLodLayout(): MorphMeshLodLayout {
        this._normalizeLodConfigInPlace();
        return createMorphMeshLodLayout(
            this.config.lod,
            windowModeToSize(this.worldField.chunkConfig.ch_size),
        );
    }

    private _getActiveDebugLodLayout(): MorphMeshLodLayout {
        if (this.config.lod.enabled) return this._getExperimentalLodLayout();
        return createMorphMeshLodLayout(
            {
                ...this.config.lod,
                near_window: this.config.surface.ch_size_c,
                mid_window: this.config.surface.ch_size_c,
                far_window: this.config.surface.ch_size,
                near_resolution: this.config.surface.centerResolution,
                mid_resolution: this.config.surface.outerResolution,
                far_resolution: this.config.surface.outerResolution,
            },
            windowModeToSize(this.worldField.chunkConfig.ch_size),
        );
    }

    private _syncSurfaceLayoutRuntime() {
        const chunkSize = this._getMainChunkSize();
        const layout = this._getActiveDebugLodLayout();
        this._surfaceLayoutRuntime.mode = this.config.lod.enabled ? "Near / Mid / Far" : "Center / Outer";
        this._surfaceLayoutRuntime.chunk_size = chunkSize;
        this._surfaceLayoutRuntime.near_width = layout.nearWindow * chunkSize;
        this._surfaceLayoutRuntime.mid_width = this.config.lod.enabled ? layout.midWindow * chunkSize : 0;
        this._surfaceLayoutRuntime.far_width = layout.farWindow * chunkSize;
    }

    get surfaceLayoutGuiFolder() {
        return this._surfaceLayoutGuiFolder;
    }

    get surfaceLayoutRuntime() {
        this._syncSurfaceLayoutRuntime();
        return this._surfaceLayoutRuntime;
    }

    private _isCenterSector(x: number, z: number, centerRadius: number) {
        return Math.abs(x) <= centerRadius && Math.abs(z) <= centerRadius;
    }

    private _getCenterTransitionEdge(x: number, z: number, centerRadius: number): CustomPlaneTransitionEdge | null {
        if (this._isCenterSector(x, z, centerRadius)) return null;

        const boundary = centerRadius + 1;
        if (Math.abs(z) <= centerRadius) {
            if (x === boundary) return "left";
            if (x === -boundary) return "right";
        }
        if (Math.abs(x) <= centerRadius) {
            if (z === boundary) return "bottom";
            if (z === -boundary) return "top";
        }

        return null;
    }

    private _getSurfaceStateKey() {
        this._normalizeLodConfigInPlace();
        if (this.config.lod.enabled) {
            const layout = this._getExperimentalLodLayout();
            return [
                "near_mid_far",
                this._getMainChunkSize().toFixed(6),
                layout.stateKey,
            ].join("|");
        }

        return [
            "center_outer",
            this._getMainChunkSize().toFixed(6),
            this._getRenderWindowSize(),
            this._getCenterWindowSize(),
            this.config.surface.ch_size,
            this.config.surface.ch_size_c,
            this.config.surface.centerResolution,
            this.config.surface.outerResolution,
        ].join("|");
    }

    private _disposeSurfaceMeshes() {
        this._surfaceDepthMeshes.forEach(mesh => {
            this.remove(mesh);
            (mesh.material as ShaderMaterial)?.dispose();
        });
        this._surfaceMeshes.forEach(mesh => {
            this.remove(mesh);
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
        this.worldField.disposeSurfaceTexture();
        this._lastChunkSize = -1;
        this._lastChunkWindowMode = null;
        this._lastSurfaceWindowMode = null;
    }

    setEnabled(value: boolean) {
        this.config.enable = value === true;
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this._lodDebug?.hide();
            this.releaseSurfaceResources();
            this._syncWorldFieldState();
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
        experimental,
    }: {
        x: number;
        z: number;
        chunkSize: number;
        resolution: number;
        denseResolution?: number;
        transitionEdge?: CustomPlaneTransitionEdge | null;
        band: MorphMeshLodBand;
        experimental: boolean;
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
        sectorMesh.userData.morphLodExperimental = experimental;
        sectorMesh.customDepthMaterial = this._createSurfaceShadowMaterial(
            geometry.normalStep.clone(),
            fieldOffset,
        );
        sectorMesh.castShadow = false;
        sectorMesh.receiveShadow = false;

        // Прозрачная цветная поверхность не пишет depth. Отдельный дешёвый
        // depth-only proxy использует ту же displaced vertex geometry/uniforms,
        // поэтому screen-space небо получает корректную пространственную маску,
        // а alpha-смешивание MorphMesh остаётся прежним.
        const depthMaterial = this._createSurfaceDepthMaterial(material);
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
        this.add(depthMesh);
        this.add(sectorMesh);
        if (band === "near") {
            this.mesh = sectorMesh;
        }
    }

    private _rebuildSurfaceMeshes(force = false) {
        this._normalizeSurfaceConfigInPlace();
        this._normalizeLodConfigInPlace();
        const nextStateKey = this._getSurfaceStateKey();
        if (!force && this._surfaceStateKey === nextStateKey && this._surfaceMeshes.length > 0) return;

        this._disposeSurfaceMeshes();

        const chunkSize = this._getMainChunkSize();
        this.position.x = chunkSize * 0.3;

        if (this.config.lod.enabled) {
            const layout = this._getExperimentalLodLayout();
            for (let z = -layout.radius; z <= layout.radius; z++) {
                for (let x = -layout.radius; x <= layout.radius; x++) {
                    const band = getMorphMeshLodBand(x, z, layout);
                    const resolution = layout.resolutions[band];
                    const transition = getMorphMeshLodTransition(x, z, layout);
                    this._appendSurfaceSector({
                        x,
                        z,
                        chunkSize,
                        resolution,
                        denseResolution: transition?.denseResolution,
                        transitionEdge: transition?.edge,
                        band,
                        experimental: true,
                    });
                }
            }
        } else {
            // Точный fallback к прежнему center/outer layout.
            const windowSize = this._getRenderWindowSize();
            const radius = Math.floor(windowSize * 0.5);
            const centerWindowSize = this._getCenterWindowSize();
            const centerRadius = Math.floor(centerWindowSize * 0.5);
            const centerResolution = Math.max(2, Math.floor(this.config.surface.centerResolution));
            const outerResolution = Math.max(2, Math.floor(this.config.surface.outerResolution));
            for (let z = -radius; z <= radius; z++) {
                for (let x = -radius; x <= radius; x++) {
                    const isCenter = this._isCenterSector(x, z, centerRadius);
                    const transitionEdge = !isCenter && centerResolution !== outerResolution
                        ? this._getCenterTransitionEdge(x, z, centerRadius)
                        : null;
                    this._appendSurfaceSector({
                        x,
                        z,
                        chunkSize,
                        resolution: isCenter ? centerResolution : outerResolution,
                        denseResolution: transitionEdge ? centerResolution : undefined,
                        transitionEdge,
                        band: isCenter ? "near" : "far",
                        experimental: false,
                    });
                }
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
    private _sharedFieldUniforms: (WorldFieldUniforms & WorldFieldHeightTextureUniforms & {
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
            uMeshFieldOffset: { value: new THREE.Vector2() },
            uTerrainFlowOffset: { value: this._terrainFlowOffset },
            cameraPos: { value: new Vector3() },
        } as WorldFieldUniforms & WorldFieldHeightTextureUniforms & {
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
            transparent: opacity < 1,
            opacity,
            depthWrite: opacity >= 1,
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

    private _createSurfaceDepthMaterial(source: ShaderMaterial) {
        const material = new ShaderMaterial({
            uniforms: source.uniforms,
            defines: { ...(source.defines ?? {}) },
            vertexShader: source.vertexShader,
            fragmentShader: `
void main() {
    gl_FragColor = vec4(0.0);
}
`,
            side: source.side,
            wireframe: source.wireframe,
            transparent: false,
            depthTest: true,
            depthWrite: true,
            colorWrite: false,
            toneMapped: false,
        });
        material.name = "MorphMeshSurfaceDepthProxy";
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
        const visible = value && this._getSurfaceDisplayMode() !== "hidden" && this._getSurfaceOpacity() > 0;
        this._surfaceMeshes.forEach(mesh => {
            mesh.visible = visible;
            const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
            if (depthProxy) depthProxy.visible = visible && this._shouldUseDepthProxy();
        });
    }

    private _syncCameraFrustumVisibility(camera: Camera) {
        const surfaceVisible = this.config.enable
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
        // ArrayCamera (WebXR) имеет отдельный frustum на каждый глаз; там оставляем
        // штатный per-subcamera culling Three.js вместо одного общего frustum.
        if (!this.config.lod.frustum_visibility || (camera as any).isArrayCamera === true) {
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
        const enabled = this.config.enable
            && this.config.lod.debug.enabled
            && this._surfaceMeshes.length > 0;
        if (!enabled) {
            this._lodDebug?.hide();
            return;
        }

        if (!this._lodDebug) {
            this._lodDebug = new MorphMeshLodDebug();
            this.add(this._lodDebug);
        }
        this._lodDebug.sync({
            chunkSize: this._getMainChunkSize(),
            amplitude: this.config.shaderMat.amplitude,
            sectors: this._surfaceMeshes,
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
        const transparent = opacity < 1;
        const depthWrite = opacity >= 1;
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
            (len / this._getMainChunkSize()) * Math.max(1, this.config.surface.centerResolution)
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
            this.worldField.disposeSurfaceTexture();
            return;
        }

        this._ensureSurfaceLayout();
        this.worldField.updateSurfaceTexture();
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
    prepareFieldState(elapsed: number) {
        const time = this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : elapsed;
        this._syncWorldFieldState(time);
        if (!this.config.enable) {
            this.worldField.disposeSurfaceTexture();
            return;
        }

        this._ensureSurfaceLayout();
        this.worldField.updateSurfaceTexture();
    }

    getFieldShiftWorld(mult = 1): Vector3 {
        return this.worldField.getFieldShiftWorld(mult);
    }

    private _syncWorldFieldState(time = this.worldField.time) {
        this.worldField.setTerrainConfig(
            this._isTerrainHeightEnabled() ? this.config.environment.terrain : null,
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
        const lightHelper = new THREE.DirectionalLightHelper(light, 8, 0xffc45c);
        lightHelper.name = "MorphMeshEnvironmentSunDirectionHelper";
        const shadowHelper = new THREE.CameraHelper(light.shadow.camera);
        shadowHelper.name = "MorphMeshEnvironmentSunShadowHelper";
        lightHelper.visible = false;
        shadowHelper.visible = false;
        this.add(lightHelper, shadowHelper);
        this._environmentSun = light;
        this._environmentSunTarget = target;
        this._environmentSunHelper = lightHelper;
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
            if (this._environmentSunHelper) this._environmentSunHelper.visible = false;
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
        light.color.set(sun.color);
        const usesCloudTimeline = sun.source === "cloud_timeline" && this._hasExternalSunDirection;
        light.intensity = sun.intensity * (usesCloudTimeline ? this._externalSunDayFactor : 1);

        if (usesCloudTimeline) {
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
        if (shadow.enabled) {
            const shadowTexel = Math.max(0.001, (shadow.radius * 2) / shadow.map_size);
            this._sunTargetWorld.x = Math.round(this._sunTargetWorld.x / shadowTexel) * shadowTexel;
            this._sunTargetWorld.z = Math.round(this._sunTargetWorld.z / shadowTexel) * shadowTexel;
        }
        this._sunTargetWorld.y = this.worldField.sampleHeightWorld(this._sunTargetWorld);
        this._sunPositionWorld.copy(this._sunTargetWorld)
            .addScaledVector(this._sunDirectionWorld, sun.distance);
        this._environmentSunTarget!.position.copy(this.worldToLocal(this._sunTargetWorld.clone()));
        light.position.copy(this.worldToLocal(this._sunPositionWorld.clone()));

        light.castShadow = shadow.enabled;
        this._surfaceMeshes.forEach(mesh => {
            mesh.castShadow = shadow.enabled;
            mesh.receiveShadow = shadow.enabled;
        });
        if (this._environmentSunHelper) {
            this._environmentSunHelper.visible = sun.helpers;
            this._environmentSunHelper.update();
        }
        if (this._environmentShadowHelper) {
            this._environmentShadowHelper.visible = false;
        }

        if (!shadow.enabled || !renderer) {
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
            this._environmentShadowHelper.visible = sun.helpers && shadow.enabled;
            this._environmentShadowHelper.update();
        }
    }

    tmpCameraPos = new Vector3()

    prepareFrameState(elapsed: number, hero: MorphMeshHeroLike, camera: Camera, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        this._prevRenderer = renderer;
        const time = this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : elapsed;
        this._syncWorldFieldState(time);
        this._syncEnvironmentSun(renderer, camera);
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this._lodDebug?.hide();
            this.worldField.disposeSurfaceTexture();
            this._environmentScatter.update(elapsed, this.worldField, this.config.environment, false);
            this._scaleReference.visible = false;
            return;
        }

        this._ensureSurfaceLayout();
        if (this._surfaceMaterials.length > 0) {
            this._applyShaderConfigToMaterials();
            this._setMeshesVisible(true);
            this._syncSectorBounds();
            this._syncCameraFrustumVisibility(camera);
        }
        this._syncLodDebug();
        this.worldField.updateSurfaceTexture();
        this._environmentScatter.update(elapsed, this.worldField, this.config.environment, true);
        this._scaleReference.update(
            this.config.environment,
            this.worldField,
            (hero as any)?.posHero ?? null,
        );
        if (this._surfaceMaterials.length > 0) {
            // Один бинд в общие uniform-объекты вместо цикла по ch_size² материалам.
            const shared = this._ensureSharedFieldUniforms();
            this.worldField.bindMaterialUniforms(shared);
            shared.cameraPos.value.copy(this.tmpCameraPos);
        }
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

    draw(renderer: THREE.WebGLRenderer, elapsed: number, hero: MorphMeshHeroLike, camera: Camera) {
        this.prepareFrameState(elapsed, hero, camera, renderer);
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

    applyFallbackSurfaceLayoutChange() {
        this.applyChunkGuiConfig();
    }

    applySurfaceLayoutRuntimeChange() {
        this._normalizeSurfaceConfigInPlace();
        this._normalizeLodConfigInPlace();
        this._syncSurfaceLayoutRuntime();
        this._syncLodDebug();
        this.saveConfig();
        (options.gui as any)?.refresh?.();
    }

    resetSurfaceLayoutConfig() {
        const surfaceDefaults = normalizeMorphMeshSurfaceConfig(null);
        Object.assign(this.config.surface, surfaceDefaults);

        const lodDefaults = createMorphMeshLodConfig(surfaceDefaults);
        const debug = this.config.lod.debug;
        Object.assign(this.config.lod, lodDefaults);
        Object.assign(debug, lodDefaults.debug);
        this.config.lod.debug = debug;
        this.applySurfaceLayoutModeChange();
    }

    applyChunkGuiConfig() {
        this._normalizeSurfaceConfigInPlace();
        this._normalizeLodConfigInPlace();
        this._normalizeShaderConfigInPlace();
        this._surfaceDirty = true;
        this._syncSurfaceLayoutRuntime();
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

    private _applyEnvironmentConfig(rebuildMaterialVariant = false) {
        applyMorphMeshEnvironmentConfigInPlace(this.config.environment, this.config.environment);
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
        this.saveConfig();
        this._syncEnvironmentGui?.();
        (options.gui as any)?.refresh?.();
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
            this._activateCurrentEnvironmentStyle();
            this.config.shaderMat.display = "flat";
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
        this._environmentScatter.dispose();
        this.remove(this._environmentScatter);
        this._scaleReference.dispose();
        this.remove(this._scaleReference);
        this._terrainTexturePreview?.dispose();
        this._terrainTexturePreview = null;
        this._syncEnvironmentGui = null;
        this._environmentSunGuiFolder = null;
        this._environmentGuiFolder = null;
        this._restoreRendererShadowState();
        if (this._environmentSun) {
            this._environmentSun.shadow.map?.dispose();
            this.remove(this._environmentSun);
        }
        if (this._environmentSunTarget) this.remove(this._environmentSunTarget);
        if (this._environmentSunHelper) {
            this.remove(this._environmentSunHelper);
            this._environmentSunHelper.dispose();
        }
        if (this._environmentShadowHelper) {
            this.remove(this._environmentShadowHelper);
            this._environmentShadowHelper.dispose();
        }
        this._environmentSun = null;
        this._environmentSunTarget = null;
        this._environmentSunHelper = null;
        this._environmentShadowHelper = null;
        this._disposeSurfaceMeshes();
        releaseMorphMeshTerrainTextures();
        this._lodDebug?.dispose();
        this._lodDebug = null;
    }

    addSurfaceLayoutGui(folder: FolderApi) {
        const changeSurfaceWindow = (key: MorphMeshLodWindowKey) => () => {
            this.applySurfaceLayoutWindowChange(key);
        };
        const changeSurfaceResolution = (key: MorphMeshLodResolutionKey) => () => {
            this.applySurfaceLayoutResolutionChange(key);
        };

        addConfigDescriptionList({
            folder,
            expanded: false,
            items: MORPH_MESH_SURFACE_LAYOUT_INFO,
            model: this._surfaceLayoutRuntime,
            monitors: MORPH_MESH_SURFACE_LAYOUT_MONITORS,
        });
        addConfigDebugToggle({
            folder,
            model: this.config.lod.debug,
            key: "enabled",
            tooltip: "MorphMesh Surface Layout world debug",
            legend: MORPH_MESH_LOD_LEGEND,
            onChange: () => this.applySurfaceLayoutRuntimeChange(),
        });
        addConfigResetButton({
            folder,
            target: this.config.surface,
            getDefaults: () => normalizeMorphMeshSurfaceConfig(null),
            onReset: () => this.resetSurfaceLayoutConfig(),
            tooltip: "Reset MorphMesh Surface Layout",
        });
        folder.addInput(this.config, "enable", { label: MORPH_MESH_GUI.enabled })
            .on("change", () => this.applyEnabledChange());
        addLabeledSectionBlade({ folder, title: "Mode", accent: MORPH_MESH_GUI.accent });
        folder.addInput(this.config.lod, "enabled", { label: MORPH_MESH_GUI.experimental }).on("change", () => this.applySurfaceLayoutModeChange());
        folder.addInput(this.config.lod, "frustum_visibility", { label: MORPH_MESH_GUI.cameraFrustum }).on("change", () => this.applySurfaceLayoutRuntimeChange());

        const fallbackBindings: any[] = [];
        addLabeledSectionBlade({ folder, title: "Center / Outer fallback", accent: MORPH_MESH_GUI.accent });
        fallbackBindings.push(
            folder.addInput(this.config.surface, "ch_size", { label: MORPH_MESH_GUI.renderWindow, min: 1, max: 31, step: 2 }).on("change", () => this.applyFallbackSurfaceLayoutChange()),
            folder.addInput(this.config.surface, "ch_size_c", { label: MORPH_MESH_GUI.centerWindow, min: 1, max: 31, step: 2 }).on("change", () => this.applyFallbackSurfaceLayoutChange()),
            folder.addInput(this.config.surface, "centerResolution", { label: MORPH_MESH_GUI.centerResolution, min: 2, max: 300, step: 1 }).on("change", () => this.applyFallbackSurfaceLayoutChange()),
            folder.addInput(this.config.surface, "outerResolution", { label: MORPH_MESH_GUI.outerResolution, min: 2, max: 200, step: 1 }).on("change", () => this.applyFallbackSurfaceLayoutChange()),
        );

        const experimentalBindings: any[] = [];
        addLabeledSectionBlade({ folder, title: "Near / Mid / Far", accent: MORPH_MESH_GUI.accent });
        experimentalBindings.push(
            folder.addInput(this.config.lod, "near_window", { label: MORPH_MESH_GUI.nearWindow, min: 1, max: 31, step: 2 }).on("change", changeSurfaceWindow("near")),
            folder.addInput(this.config.lod, "mid_window", { label: MORPH_MESH_GUI.midWindow, min: 1, max: 31, step: 2 }).on("change", changeSurfaceWindow("mid")),
            folder.addInput(this.config.lod, "far_window", { label: MORPH_MESH_GUI.farWindow, min: 1, max: 31, step: 2 }).on("change", changeSurfaceWindow("far")),
            folder.addInput(this.config.lod, "near_resolution", { label: MORPH_MESH_GUI.nearResolution, min: 2, max: 300, step: 1 }).on("change", changeSurfaceResolution("near")),
            folder.addInput(this.config.lod, "mid_resolution", { label: MORPH_MESH_GUI.midResolution, min: 2, max: 240, step: 1 }).on("change", changeSurfaceResolution("mid")),
            folder.addInput(this.config.lod, "far_resolution", { label: MORPH_MESH_GUI.farResolution, min: 2, max: 200, step: 1 }).on("change", changeSurfaceResolution("far")),
        );
        this.registerSurfaceLayoutModeSync(() => {
            const experimental = this.config.lod.enabled === true;
            fallbackBindings.forEach(api => { api.disabled = experimental; });
            experimentalBindings.forEach(api => { api.disabled = !experimental; });
        });
        return folder;
    }

    initGUI() {
        if (this._guiFolder) return this._guiFolder;
        const folderWaver = this._guiFolder = options.gui.addFolder({
            title: MORPH_MESH_GUI.folder,
            expanded: false
        });
        addConfigEnableToggle({
            folder: folderWaver,
            getEnabled: () => this.config.enable === true,
            setEnabled: (enabled) => {
                this.config.enable = enabled;
                this.applyEnabledChange();
            },
            tooltip: "MorphMesh",
        });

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
        const updateWorldRuntime = () => {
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
            this.saveConfig();
        };
        addConfigDescriptionList({
            folder: folderWaver,
            expanded: false,
            items: MORPH_MESH_ROOT_INFO,
        });

        // Часто используемые controls всегда находятся в первых строках.
        folderWaver.addInput(this.config, "enable", { label: "MorphMesh enabled" })
            .on("change", () => this.applyEnabledChange());
        folderWaver.addInput(this.config.shaderMat, 'display', {
            label: "display type",
            options: {
                flat: "flat",
                wireframe: "wireframe",
                hidden: "hidden",
            },
        }).on('change', updateMaterialOnly);
        folderWaver.addInput(this.config.shaderMat, 'opacity', { label: 'opacity', min: 0, max: 1, step: 0.01 }).on('change', updateMaterialOnly);
        folderWaver.addInput(this.config.shaderMat, 'doubleSide', { label: 'double side' }).on('change', updateMaterialOnly);
        folderWaver.addInput(this.config.environment.material, "source", {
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

        const sizeFolder = this._surfaceLayoutGuiFolder = folderWaver.addFolder({
            title: MORPH_MESH_GUI.surfaceFolder,
            expanded: false,
        });
        this.addSurfaceLayoutGui(sizeFolder);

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
        materialFolder.addInput(this.config.shaderMat, 'diffuse', { label: 'color' }).on('change', updateMaterialOnly);
        materialFolder.addInput(this.config.shaderMat, 'roughness', { label: 'roughness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        materialFolder.addInput(this.config.shaderMat, 'metalness', { label: 'metalness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        addConfigDescriptionList({
            folder: materialFolder,
            expanded: false,
            items: MORPH_MESH_MATERIAL_INFO,
        });

        const environmentFolder = this._environmentGuiFolder = folderWaver.addFolder({
            title: "Environment (SeedThree)",
            expanded: false,
        });
        addConfigEnableToggle({
            folder: environmentFolder,
            getEnabled: () => this.config.environment.enabled === true,
            setEnabled: (enabled) => {
                this.config.environment.enabled = enabled;
                this._applyEnvironmentMasterChange();
            },
            tooltip: "MorphMesh environment",
        });
        addConfigResetButton({
            folder: environmentFolder,
            target: this.config.environment as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig(),
            onReset: () => this._applyEnvironmentConfig(true),
            tooltip: "Reset MorphMesh environment",
        });
        environmentFolder.addInput(this.config.environment, "enabled", { label: "enable" })
            .on("change", () => this._applyEnvironmentMasterChange());

        const scaleFolder = environmentFolder.addFolder({ title: "Physical scale (Hummingbird)", expanded: true });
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
        scaleFolder.addInput(physicalScale, "object_scale", { label: "environment object scale", min: 0.05, max: 20, step: 0.05 }).on("change", () => this._applyEnvironmentConfig());
        const presetFolder = environmentFolder.addFolder({ title: "Presets", expanded: true });
        presetFolder.addButton({ title: "Temperate balanced" })
            .on("click", () => this._applyEnvironmentPreset("temperate_balanced"));
        presetFolder.addButton({ title: "Desert balanced" })
            .on("click", () => this._applyEnvironmentPreset("desert_balanced"));
        presetFolder.addButton({ title: "Legacy / all off" })
            .on("click", () => this._applyEnvironmentPreset("legacy_off"));

        const terrain = this.config.environment.terrain;
        const terrainFolder = environmentFolder.addFolder({ title: "Terrain height", expanded: false });
        addConfigEnableToggle({
            folder: terrainFolder,
            getEnabled: () => terrain.enabled === true,
            setEnabled: (enabled) => {
                terrain.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Terrain height",
        });
        addConfigResetButton({
            folder: terrainFolder,
            target: terrain as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().terrain,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset layered terrain",
        });
        terrainFolder.addInput(terrain, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "seed", { label: "seed", min: 1, max: 999999, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        terrainFolder.addInput(terrain, "blend", { label: "legacy / layered", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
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

        const terrainMaterialFolder = environmentFolder.addFolder({ title: "Terrain material", expanded: false });
        const terrainMaterial = this.config.environment.material;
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
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset terrain material tuning",
        });
        terrainMaterialFolder.addInput(terrainMaterial, "theme", {
            label: "theme",
            options: allThemeOptions,
        }).on("change", () => {
            const definition = MORPH_MESH_TERRAIN_THEMES[terrainMaterial.theme];
            this.config.environment.biome = definition.biome;
            this._applyEnvironmentConfig(true);
            this._terrainTexturePreview?.refresh();
        });
        terrainMaterialFolder.addInput(terrainMaterial, "debug_view", {
            label: "material view",
            options: { Final: "final", "Blend weights (G/T/R)": "weights", "Ground only": "ground", "Transition only": "transition", "Rock only": "rock" },
        }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "texture_scale", { label: "global texture scale", min: 0.05, max: 20, step: 0.05 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "patch_size", { label: "material patch, m", min: 0.1, max: 100, step: 0.1 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "transition_strength", { label: "transition coverage", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "rock_coverage", { label: "rock coverage", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "slope_influence", { label: "slope influence", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "normal_strength", { label: "normal strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        terrainMaterialFolder.addInput(terrainMaterial, "roughness_floor", { label: "roughness floor", min: 0.5, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        const materialAdvancedFolder = terrainMaterialFolder.addFolder({ title: "Advanced blend", expanded: false });
        materialAdvancedFolder.addInput(terrainMaterial, "ground_tile", { label: "ground ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "transition_tile", { label: "transition ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "rock_tile", { label: "rock ratio, m", min: 0.02, max: 20, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "slope_start", { label: "slope start", min: 0, max: 1, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        materialAdvancedFolder.addInput(terrainMaterial, "slope_end", { label: "slope end", min: 0, max: 1, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        this._terrainTexturePreview = addMorphMeshTerrainTexturePreview(
            terrainMaterialFolder,
            () => this.config.environment.material.theme,
        );

        const scatter = this.config.environment.scatter;
        const scatterFolder = environmentFolder.addFolder({ title: "Surface objects (LOD)", expanded: false });
        addConfigEnableToggle({
            folder: scatterFolder,
            getEnabled: () => scatter.enabled === true,
            setEnabled: (enabled) => {
                scatter.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Surface objects",
        });
        addConfigDebugToggle({
            folder: scatterFolder,
            model: scatter as unknown as Record<string, any>,
            key: "debug_enabled",
            tooltip: "Surface object Near / Mid / Preload chunk overlay",
            legend: [
                { id: "scatter_near", label: "Near", description: "Full density and crossed cards", color: "#48ff7a", shape: "area" },
                { id: "scatter_mid", label: "Mid", description: "Reduced density and simple cards", color: "#ffcf4a", shape: "area" },
                { id: "scatter_preload", label: "Preload", description: "Prepared invisible guard ring", color: "#9a72ff", shape: "area" },
            ],
            onChange: () => this._applyEnvironmentConfig(),
        });
        addConfigResetButton({
            folder: scatterFolder,
            target: scatter as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().scatter,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset rocks, shrubs and ground-cover distribution",
        });
        scatterFolder.addInput(scatter, "enabled", { label: "enable surface objects" }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "seed", { label: "seed", min: 1, max: 999999, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "rocks", { label: "rocks" }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "scrub", { label: "desert shrubs" }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "ground_cover", { label: "temperate ground cover" }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "near_chunks", { label: "near radius chunks", min: 1, max: 31, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "mid_chunks", { label: "mid radius chunks", min: 1, max: 31, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "preload_chunks", { label: "preload guard chunks", min: 0, max: 4, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "fade_seconds", { label: "LOD fade seconds", min: 0.05, max: 5, step: 0.05 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "mid_density", { label: "mid density", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "rock_per_chunk", { label: "rocks / chunk", min: 0, max: 32, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "scrub_per_chunk", { label: "shrubs / chunk", min: 0, max: 256, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "cover_per_chunk", { label: "cover / chunk", min: 0, max: 512, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "max_slope", { label: "max slope", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "rock_size_m", { label: "rock size, m", min: 0.005, max: 2, step: 0.005 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "scrub_size_m", { label: "shrub size, m", min: 0.01, max: 3, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "cover_size_m", { label: "ground cover size, m", min: 0.002, max: 1, step: 0.002 }).on("change", () => this._applyEnvironmentConfig());
        scatterFolder.addInput(scatter, "cast_shadows", { label: "cast shadows" }).on("change", () => this._applyEnvironmentConfig());
        const scatterRuntimeFolder = scatterFolder.addFolder({ title: "Runtime pool", expanded: false });
        scatterRuntimeFolder.addMonitor(this._environmentScatter.runtime, "near_chunks", { label: "Near chunks", readonly: true });
        scatterRuntimeFolder.addMonitor(this._environmentScatter.runtime, "mid_chunks", { label: "Mid chunks", readonly: true });
        scatterRuntimeFolder.addMonitor(this._environmentScatter.runtime, "preload_chunks", { label: "Preload chunks", readonly: true });
        scatterRuntimeFolder.addMonitor(this._environmentScatter.runtime, "instances", { label: "instances", readonly: true });
        scatterRuntimeFolder.addMonitor(this._environmentScatter.runtime, "transitions", { label: "fading chunks", readonly: true });

        const wind = this.config.environment.wind;
        const windFolder = environmentFolder.addFolder({ title: "Wind sync", expanded: false });
        addConfigEnableToggle({
            folder: windFolder,
            getEnabled: () => wind.enabled === true,
            setEnabled: (enabled) => {
                wind.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Environment wind",
        });
        addConfigResetButton({
            folder: windFolder,
            target: wind as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().wind,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset environment wind",
        });
        windFolder.addInput(wind, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "sync_grass", { label: "sync grass" }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "sync_clouds", { label: "sync clouds" }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "direction", { label: "direction °", min: -180, max: 180, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "speed", { label: "speed", min: 0, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "strength", { label: "grass strength", min: 0, max: 2, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "wave_scale", { label: "grass wave", min: 0.02, max: 8, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        windFolder.addInput(wind, "cloud_speed_scale", { label: "cloud speed x", min: 0, max: 4, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());

        const sun = this.config.environment.sun;
        const sunFolder = this._environmentSunGuiFolder = environmentFolder.addFolder({ title: "Sun", expanded: false });
        addConfigEnableToggle({
            folder: sunFolder,
            getEnabled: () => sun.enabled === true,
            setEnabled: (enabled) => {
                sun.enabled = enabled;
                this._applyEnvironmentConfig();
            },
            tooltip: "Environment sun",
        });
        addConfigResetButton({
            folder: sunFolder,
            target: sun as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().sun,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset environment sun",
        });
        sunFolder.addInput(sun, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "helpers", { label: "direction / shadow helpers" }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "source", {
            label: "direction source",
            options: { "Morph manual": "morph_manual", "Cloud timeline": "cloud_timeline" },
        }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "sync_clouds", { label: "sync clouds" }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "azimuth", { label: "azimuth °", min: -180, max: 180, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "elevation", { label: "elevation °", min: -15, max: 89, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "color", { label: "color" }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "intensity", { label: "intensity", min: 0, max: 8, step: 0.01 }).on("change", () => this._applyEnvironmentConfig());
        sunFolder.addInput(sun, "distance", { label: "distance", min: 10, max: 1000, step: 1 }).on("change", () => this._applyEnvironmentConfig());

        const shadowFolder = sunFolder.addFolder({ title: "Shadows", expanded: false });
        const shadows = sun.shadows;
        addConfigResetButton({
            folder: shadowFolder,
            target: shadows as unknown as Record<string, any>,
            getDefaults: () => createMorphMeshEnvironmentConfig().sun.shadows,
            onReset: () => this._applyEnvironmentConfig(),
            tooltip: "Reset sun shadows",
        });
        shadowFolder.addInput(shadows, "enabled", { label: "enable" }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "map_size", { label: "map size", options: { "512": 512, "1024": 1024, "2048": 2048, "4096": 4096 } }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "radius", { label: "radius", min: 4, max: 250, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "near", { label: "near", min: 0.01, max: 100, step: 0.1 }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "far", { label: "far", min: 10, max: 2000, step: 1 }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "bias", { label: "bias", min: -0.02, max: 0.02, step: 0.0001 }).on("change", () => this._applyEnvironmentConfig());
        shadowFolder.addInput(shadows, "normal_bias", { label: "normal bias", min: 0, max: 2, step: 0.001 }).on("change", () => this._applyEnvironmentConfig());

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
        worldFieldFolder.addInput(this.config.shaderMat, 'amplitude', { label: 'amplitude', min: 0, max: 3 }).on('change', updateWorldRuntime);
        worldFieldFolder.addInput(this.config.shaderMat, 'frequency', { label: 'frequency', min: 0, max: 0.5 }).on('change', updateWorldRuntime);
        worldFieldFolder.addInput(this.config.shaderMat, 'speed', { label: 'speed', min: 0, max: 2 }).on('change', updateWorldRuntime);
        addConfigDescriptionList({
            folder: worldFieldFolder,
            expanded: false,
            items: MORPH_MESH_WORLD_FIELD_INFO,
        });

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
