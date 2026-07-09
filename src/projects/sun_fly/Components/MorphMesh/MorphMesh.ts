import { Camera, Color, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import * as THREE from 'three';

import { normalizeMorphMeshSurfaceConfig, windowModeToSize } from "../../config";
import { addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import { monkeyPatch } from "../../../../helper/ShaderHelpers";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { perfMonitor } from "../PerfMonitor";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import { CustomPlaneGeometry, type CustomPlaneTransitionEdge } from "./CustomPlaneGeometry";
import {
    MORPH_MESH_DISPLAY_INFO,
    MORPH_MESH_MATERIAL_INFO,
    MORPH_MESH_ROOT_INFO,
    MORPH_MESH_SHADER_DETAIL_INFO,
    MORPH_MESH_SIZE_INFO,
    MORPH_MESH_WORLD_FIELD_INFO,
} from "./MorphMeshGuiMeta";

type MorphMeshHeroLike = unknown;
type MorphMeshSurfaceDisplayMode = "flat" | "wireframe" | "hidden";

export class MorphMesh extends THREE.Group {
    get shaderMat() {
        return (this.mesh?.material as ShaderMaterial) ?? (this._surfaceMaterials[0] as ShaderMaterial);
    }

    boxDebug: Mesh | null = null
    readonly worldField: WorldField

    dPosMap_time: THREE.Vector2
    fieldOffset: THREE.Vector2
    
    mesh: Mesh | null = null
    private _surfaceMeshes: Mesh[] = []
    private _surfaceMaterials: ShaderMaterial[] = []
    private _surfaceStateKey = ""
    private _surfaceDirty = true
    private _lastChunkSize = -1
    private _lastChunkWindowMode: number | null = null
    private _lastSurfaceWindowMode: number | null = null
    private _materialConfigDirty = true
    private _lastMaterialConfigKey = ""

    config = {
        enable: true,
        surface: normalizeMorphMeshSurfaceConfig(null),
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
        this._normalizeShaderConfigInPlace();
        options.Set('morphMesh_config', this.config);
    }

    applyMaterialConfig(force = false) {
        this._materialConfigDirty = true;
        this._applyShaderConfigToMaterials(force);
        this.saveConfig();
    }

    private _normalizeSurfaceConfigInPlace(surface = this.config.surface) {
        Object.assign(this.config.surface, normalizeMorphMeshSurfaceConfig(surface));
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

    private _applyStoredConfigInPlace(storedConfig: any) {
        if (!storedConfig || typeof storedConfig !== 'object') return;

        this.config.enable = storedConfig.enable ?? this.config.enable;
        this._normalizeSurfaceConfigInPlace(storedConfig.surface);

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

        const storedConfig = options.Read('morphMesh_config', this.config, true);
        this._applyStoredConfigInPlace(storedConfig);
        this._normalizeSurfaceConfigInPlace();
        this._warnIfWorldFieldWindowTooSmall();

        this.position.x = this._getMainChunkSize() * 0.3;
        if (this.config.enable) {
            this._rebuildSurfaceMeshes(true);
            this._applyShaderConfigToMaterials();
        }

        this.boxDebug = new Mesh(
            new THREE.BoxGeometry(2, 2, 2),
            new THREE.MeshStandardMaterial({ color: "#ff4500" })
        );
        this.boxDebug.castShadow = true;
        this.boxDebug.position.set(-20, 0, 0);
        //@ts-ignore
        this.boxDebug.avail = true;
        this.boxDebug.visible = false;
        this.add(this.boxDebug);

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

    private _getRecommendedWorldWindowMode() {
        const surfaceWindow = windowModeToSize(this.config.surface.ch_size);
        // Рекомендация только для диагностики.
        // Автоматически менять размер окна мира нельзя: глобальная чанковая схема уже стабильна.
        return surfaceWindow + 2;
    }

    private _warnIfWorldFieldWindowTooSmall() {
        const surfaceWindow = windowModeToSize(this.config.surface.ch_size);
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
        const wanted = windowModeToSize(this.config.surface.ch_size);
        const available = windowModeToSize(this.worldField.chunkConfig.ch_size);
        return Math.max(1, Math.min(wanted, available));
    }

    private _getCenterWindowSize() {
        const wanted = windowModeToSize(this.config.surface.ch_size_c);
        const available = this._getRenderWindowSize();
        return Math.max(1, Math.min(wanted, available));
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
        return [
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
        this._surfaceMeshes.forEach(mesh => {
            this.remove(mesh);
            mesh.geometry?.dispose();
            const mat = mesh.material as ShaderMaterial;
            mat?.dispose();
        });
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
        this.worldField.disposeSurfaceTexture();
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
            return;
        }

        this._surfaceDirty = true;
        this._ensureSurfaceLayout();
        this._applyShaderConfigToMaterials(true);
        this.syncFieldState();
    }

    private _rebuildSurfaceMeshes(force = false) {
        this._normalizeSurfaceConfigInPlace();
        const nextStateKey = this._getSurfaceStateKey();
        if (!force && this._surfaceStateKey === nextStateKey && this._surfaceMeshes.length > 0) return;

        perfMonitor.count("morph_rebuild");
        this._disposeSurfaceMeshes();

        const chunkSize = this._getMainChunkSize();
        const windowSize = this._getRenderWindowSize();
        const radius = Math.floor(windowSize * 0.5);
        const centerWindowSize = this._getCenterWindowSize();
        const centerRadius = Math.floor(centerWindowSize * 0.5);
        const centerResolution = Math.max(2, Math.floor(this.config.surface.centerResolution));
        const outerResolution = Math.max(2, Math.floor(this.config.surface.outerResolution));
        this.position.x = chunkSize * 0.3;

        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const isCenter = this._isCenterSector(x, z, centerRadius);
                const fieldOffset = new Vector2(x * chunkSize, z * chunkSize);
                const transitionEdge = !isCenter && centerResolution !== outerResolution
                    ? this._getCenterTransitionEdge(x, z, centerRadius)
                    : null;
                const geometry = new CustomPlaneGeometry({
                    chunkSize,
                    resolution: isCenter ? centerResolution : outerResolution,
                    denseResolution: transitionEdge ? centerResolution : undefined,
                    transitionEdge,
                });
                const material = this._createSurfaceMaterial(geometry.normalStep.clone(), fieldOffset);
                const sectorMesh = new Mesh(geometry, material);
                sectorMesh.position.set(fieldOffset.x, 0, fieldOffset.y);
                sectorMesh.visible = this.config.enable && this._getSurfaceDisplayMode() !== "hidden" && this._getSurfaceOpacity() > 0;

                this._surfaceMeshes.push(sectorMesh);
                this._surfaceMaterials.push(material);
                this.add(sectorMesh);

                if (isCenter) {
                    this.mesh = sectorMesh;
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
        this._lastSurfaceWindowMode = this.config.surface.ch_size;
        this._materialConfigDirty = true;
    }

    private _ensureSurfaceLayout() {
        this._warnIfWorldFieldWindowTooSmall();
        const chunkSize = this._getMainChunkSize();
        const chunkWindowMode = this.worldField.chunkConfig.ch_size;
        const surfaceWindowMode = this.config.surface.ch_size;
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

    private _setMeshesVisible(value: boolean) {
        const visible = value && this._getSurfaceDisplayMode() !== "hidden" && this._getSurfaceOpacity() > 0;
        this._surfaceMeshes.forEach(mesh => {
            mesh.visible = visible;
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
        // Uniform-объекты общие для всех секторов — бинд один, а не ch_size² раз.
        this.worldField.bindMaterialUniforms(this._ensureSharedFieldUniforms());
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
            this.worldField.disposeSurfaceTexture();
            return;
        }

        this._ensureSurfaceLayout();
        this._applyShaderConfigToMaterials();
        this._setMeshesVisible(true);
        this._syncSectorBounds();
        this.worldField.updateSurfaceTexture();
        // Один бинд в общие uniform-объекты вместо цикла по ch_size² материалам.
        const shared = this._ensureSharedFieldUniforms();
        this.worldField.bindMaterialUniforms(shared);
        shared.cameraPos.value.copy(this.tmpCameraPos);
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

    dispose() {
        this._disposeSurfaceMeshes();
        if (this.boxDebug) {
            this.boxDebug.removeFromParent();
            this.boxDebug.geometry?.dispose();
            const mat = this.boxDebug.material as THREE.Material;
            mat?.dispose?.();
            this.boxDebug = null;
        }
    }

    initGUI() {
        const folderWaver = options.gui.addFolder({
            title: "MorphMesh",
            expanded: false
        });

        const updateMaterialOnly = () => {
            this._normalizeShaderConfigInPlace();
            this._materialConfigDirty = true;
            this._applyShaderConfigToMaterials();
            this._setMeshesVisible(this.config.enable);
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
            this.saveConfig();
        };
        const rebuildSurfaceGeometry = () => {
            this._normalizeShaderConfigInPlace();
            this._warnIfWorldFieldWindowTooSmall();
            this._surfaceDirty = true;
            if (!this.config.enable) {
                this.releaseSurfaceResources();
                this.saveConfig();
                return;
            }

            this._ensureSurfaceLayout();
            this._materialConfigDirty = true;
            this._applyShaderConfigToMaterials();
            this.syncFieldState();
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
        displayFolder.addInput(this.config, 'enable').on('change', () => {
            this.setEnabled(this.config.enable);
            this.saveConfig();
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

        const sizeFolder = folderWaver.addFolder({
            title: "Surface size",
            expanded: false,
        });
        sizeFolder.addInput(this.config.surface, 'ch_size', { label: "ch_size", min: 1, max: 31, step: 2 }).on('change', rebuildSurfaceGeometry);
        sizeFolder.addInput(this.config.surface, 'ch_size_c', { label: "ch_size_c", min: 1, max: 31, step: 2 }).on('change', rebuildSurfaceGeometry);
        sizeFolder.addInput(this.config.surface, 'centerResolution', {
            label: "center res",
            min: 8,
            max: 300,
            step: 1,
        }).on('change', rebuildSurfaceGeometry);
        sizeFolder.addInput(this.config.surface, 'outerResolution', {
            label: "outer res",
            min: 1,
            max: 200,
            step: 1,
        }).on('change', rebuildSurfaceGeometry);
        addConfigDescriptionList({
            folder: sizeFolder,
            expanded: false,
            items: MORPH_MESH_SIZE_INFO,
        });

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
    }
}
