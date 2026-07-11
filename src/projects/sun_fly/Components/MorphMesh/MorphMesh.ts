import { Camera, Color, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import * as THREE from 'three';
import { FolderApi } from "tweakpane";

import { normalizeMorphMeshSurfaceConfig, windowModeToSize } from "../../config";
import {
    addConfigDebugToggle,
    addConfigDescriptionList,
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
    MORPH_MESH_DISPLAY_INFO,
    MORPH_MESH_GUI,
    MORPH_MESH_LOD_LEGEND,
    MORPH_MESH_MATERIAL_INFO,
    MORPH_MESH_ROOT_INFO,
    MORPH_MESH_SHADER_DETAIL_INFO,
    MORPH_MESH_SURFACE_LAYOUT_INFO,
    MORPH_MESH_SURFACE_LAYOUT_MONITORS,
    MORPH_MESH_WORLD_FIELD_INFO,
} from "./MorphMeshGuiMeta";

type MorphMeshHeroLike = unknown;
type MorphMeshSurfaceDisplayMode = "flat" | "wireframe" | "hidden";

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
    private _surfaceLayoutGuiFolder: FolderApi | null = null
    private readonly _surfaceLayoutModeSyncers = new Set<() => void>()
    private _lodDebug: MorphMeshLodDebug | null = null
    private readonly _surfaceFrustum = new THREE.Frustum()
    private readonly _surfaceProjectionView = new THREE.Matrix4()
    private readonly _surfaceWorldSphere = new THREE.Sphere()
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

        // Прозрачная цветная поверхность не пишет depth. Отдельный дешёвый
        // depth-only proxy использует ту же displaced vertex geometry/uniforms,
        // поэтому screen-space небо получает корректную пространственную маску,
        // а alpha-смешивание MorphMesh остаётся прежним.
        const depthMaterial = this._createSurfaceDepthMaterial(material);
        const depthMesh = new Mesh(geometry, depthMaterial);
        depthMesh.name = "MorphMeshDepthProxy";
        depthMesh.position.copy(sectorMesh.position);
        depthMesh.visible = sectorMesh.visible && this._getSurfaceOpacity() < 1;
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
    private _sharedFieldUniforms: (WorldFieldUniforms & WorldFieldHeightTextureUniforms & { cameraPos: THREE.IUniform<Vector3> }) | null = null;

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
            cameraPos: { value: new Vector3() },
        } as WorldFieldUniforms & WorldFieldHeightTextureUniforms & { cameraPos: THREE.IUniform<Vector3> };
        return this._sharedFieldUniforms;
    }

    private _createSurfaceMaterial(normalSampleStep: Vector2, meshFieldOffset: Vector2) {
        const shader = this.config.shaderMat;
        const opacity = this._getSurfaceOpacity();
        const shared = this._ensureSharedFieldUniforms();

        const uniforms = {
            ...THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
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
            cameraPos: shared.cameraPos,
            // Per-sector uniforms.
            uMeshFieldOffset: { value: meshFieldOffset.clone() },
            diffuse: { value: new Color(shader.diffuse) },
            roughness: { value: shader.roughness },
            metalness: { value: shader.metalness },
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
        };

        return new ShaderMaterial({
            lights: true,
            // Terrain смотрят сверху; FrontSide экономит растеризацию обратных граней.
            side: shader.doubleSide !== false ? THREE.DoubleSide : THREE.FrontSide,
            wireframe: this._getSurfaceDisplayMode() === "wireframe",
            transparent: opacity < 1,
            opacity,
            depthWrite: opacity >= 1,
            defines: {
                STANDARD: '',
                PHYSICAL: '',
            },
            uniforms,
            vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
                header: `
uniform vec2 uNormalSampleStep;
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
`,
                '#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
                    'vec3 transformedNormal = objectNormal;',
                    `vec3 transformedNormal = displacedNormal;`
                ),
                '#include <displacementmap_vertex>': `
        transformed = displacedPosition;`,
            }),
            fragmentShader: THREE.ShaderChunk.meshphysical_frag,
        });
    }

    private _createSurfaceDepthMaterial(source: ShaderMaterial) {
        return new ShaderMaterial({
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
    }

    private _setMeshesVisible(value: boolean) {
        const visible = value && this._getSurfaceDisplayMode() !== "hidden" && this._getSurfaceOpacity() > 0;
        this._surfaceMeshes.forEach(mesh => {
            mesh.visible = visible;
            const depthProxy = mesh.userData.morphDepthProxy as Mesh | undefined;
            if (depthProxy) depthProxy.visible = visible && this._getSurfaceOpacity() < 1;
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
                    depthProxy.visible = this._getSurfaceOpacity() < 1;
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
                depthProxy.visible = mesh.visible && this._getSurfaceOpacity() < 1;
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
        ].join("|");
    }

    private _applyShaderConfigToMaterials(force = false) {
        const nextKey = this._getMaterialConfigKey();
        if (!force && !this._materialConfigDirty && this._lastMaterialConfigKey === nextKey) return;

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
            uniforms.diffuse.value.set(this.config.shaderMat.diffuse);
            uniforms.roughness.value = this.config.shaderMat.roughness;
            if (uniforms.metalness) uniforms.metalness.value = this.config.shaderMat.metalness;

            uniforms.cameraDens.value = this.config.shaderMat.cameraDens;
            uniforms.cameraDensDepth.value = this.config.shaderMat.cameraDensDepth;
            uniforms.cameraDensSize.value = this.config.shaderMat.cameraDensSize;
            uniforms.cameraRad.value = this.config.shaderMat.cameraRad;

            uniforms.uDistortionFrequency.value = this.config.shaderMat.uDistortionFrequency;
            uniforms.uDistortionStrength.value = this.config.shaderMat.uDistortionStrength;
            uniforms.uDisplacementFrequency.value = this.config.shaderMat.uDisplacementFrequency;
            uniforms.uDisplacementStrength.value = this.config.shaderMat.uDisplacementStrength;
            uniforms.speed.value.copy(this.config.shaderMat.speed);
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
        this.worldField.sync({
            amplitude: this.config.shaderMat.amplitude,
            frequency: this.config.shaderMat.frequency,
            speed: this.config.shaderMat.speed,
            time,
            fieldOffset: this.fieldOffset,
            origin: this.position,
        });
    }

    tmpCameraPos = new Vector3()

    prepareFrameState(elapsed: number, hero: MorphMeshHeroLike, camera: Camera, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        this._prevRenderer = renderer;
        const time = this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : elapsed;
        this._syncWorldFieldState(time);
        if (!this.config.enable) {
            this._setMeshesVisible(false);
            this._lodDebug?.hide();
            this.worldField.disposeSurfaceTexture();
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

    dispose() {
        this._disposeSurfaceMeshes();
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

        const displayFolder = folderWaver.addFolder({
            title: "Display",
            expanded: true,
        });
        displayFolder.addInput(this.config.shaderMat, 'display', {
            label: "display",
            options: {
                flat: "flat",
                wireframe: "wireframe",
                hidden: "hidden",
            },
        }).on('change', updateMaterialOnly);
        displayFolder.addInput(this.config.shaderMat, 'opacity', { label: 'opacity', min: 0, max: 1, step: 0.01 }).on('change', updateMaterialOnly);
        displayFolder.addInput(this.config.shaderMat, 'doubleSide', { label: 'double side' }).on('change', updateMaterialOnly);
        addConfigDescriptionList({
            folder: displayFolder,
            expanded: false,
            items: MORPH_MESH_DISPLAY_INFO,
        });

        const sizeFolder = this._surfaceLayoutGuiFolder = folderWaver.addFolder({
            title: MORPH_MESH_GUI.surfaceFolder,
            expanded: false,
        });
        this.addSurfaceLayoutGui(sizeFolder);

        const materialFolder = folderWaver.addFolder({
            title: "Material",
            expanded: false,
        });
        materialFolder.addInput(this.config.shaderMat, 'diffuse', { label: 'color' }).on('change', updateMaterialOnly);
        materialFolder.addInput(this.config.shaderMat, 'roughness', { label: 'roughness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        materialFolder.addInput(this.config.shaderMat, 'metalness', { label: 'metalness', min: 0, max: 1 }).on('change', updateMaterialOnly);
        addConfigDescriptionList({
            folder: materialFolder,
            expanded: false,
            items: MORPH_MESH_MATERIAL_INFO,
        });

        const worldFieldFolder = folderWaver.addFolder({
            title: "World field motion",
            expanded: false,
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

        const shaderDetailFolder = folderWaver.addFolder({
            title: "Shader detail",
            expanded: false,
        });
        shaderDetailFolder.addInput(this.config.shaderMat, 'cameraDens', { label: 'camera_dens', min: 0, max: 5, step: 0.01 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'cameraDensDepth', { label: 'dens_depth', min: 0, max: 5, step: 0.01 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'cameraDensSize', { label: 'dens_size', min: 0, max: 5, step: 0.01 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'cameraRad', { label: 'camera_rad', min: 0, max: 10, step: 0.01 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'uDistortionFrequency', { label: 'dist_freq', min: 0, max: 8, step: 0.001 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'uDistortionStrength', { label: 'dist_strength', min: 0, max: 5, step: 0.001 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'uDisplacementFrequency', { label: 'disp_freq', min: 0, max: 8, step: 0.001 }).on('change', updateMaterialOnly);
        shaderDetailFolder.addInput(this.config.shaderMat, 'uDisplacementStrength', { label: 'disp_strength', min: 0, max: 5, step: 0.001 }).on('change', updateMaterialOnly);
        addConfigDescriptionList({
            folder: shaderDetailFolder,
            expanded: false,
            items: MORPH_MESH_SHADER_DETAIL_INFO,
        });
        return folderWaver;
    }
}
