import {
    Color,
    DoubleSide,
    FloatType,
    GLSL3,
    Group,
    HalfFloatType,
    InstancedBufferGeometry,
    Mesh,
    MeshStandardMaterial,
    NearestFilter,
    OrthographicCamera,
    PlaneGeometry,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderTarget,
    PMREMGenerator,
    EquirectangularReflectionMapping,
    type Texture,
    type WebGLRenderer,
} from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader";

import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";
import type { GrassWorldContext, GrassWorldInput } from "./GrassWorldContext";
import { GRASS_STATIC_WORLD_CONTEXT } from "./GrassWorldContext";
import { resolveGrassLightContext, type GrassLightInput } from "./GrassLightContext";
import {
    applyGrassReferenceRingsFromGrassBudgets,
    createGrassReferenceDefaults,
    GRASS_REFERENCE_RING_IDS,
    normalizeGrassReferenceConfigInPlace,
    resolveGrassReferenceRingGrid,
    type GrassReferenceConfig,
    type GrassReferenceGrassBudgets,
    type GrassReferenceRingConfig,
    type GrassReferenceRingId,
} from "./GrassReferenceConfig";

/**
 * Grass Reference Layer — самостоятельный owner эталонной травы
 * r3f-procedural-grass (порт vertex/fragment/compute-логики оригинала, MIT —
 * см. LICENSE.momentchan-r3f-procedural-grass.txt). Живёт в mainGroup рядом с
 * Grass как отдельный слой: свой ⏻, свой storage key, свой update; roots, LOD
 * и материал production-травы не трогает — их можно выключить и смотреть эталон
 * вместо нашей травы.
 *
 * Устройство: три кольца near/mid/far (аналог наших N/M/F), каждое — своя
 * instanced-сетка травинок и свой compute-pass (WebGL2 MRT, четыре float-текстуры:
 * параметры травинки, куст, поворот/сила ветра/высота рельефа, нормаль рельефа и
 * presence кольца). Per-blade расчёт делается один раз на травинку, vertex shader
 * читает текстуры `texelFetch` и считает только геометрию (Bezier, качание,
 * LOD, cull, псевдотолщина). Освещение — реальный MeshStandardMaterial сцены.
 * Позиции — data-field WorldField (getPosInMesh), кольца следуют за якорем
 * snap-шагом своей сетки, чтобы узор не полз при WORLD_SCROLL.
 */

const REF_VERTEX_SRC: string = require("./../shaders/grass/reference_vertex.glsl");
const REF_FRAGMENT_SRC: string = require("./../shaders/grass/reference_fragment.glsl");
const REF_COMPUTE_SRC: string = require("./../shaders/grass/reference_compute.glsl");
const NOISE_SRC: string = require("./../shaders/MorphMesh/noise.glsl");
const WORLD_PARTIALS = `
${NOISE_SRC}
${require("./../shaders/helper/ease.glsl")}
${require("./../shaders/partials/perlin3d.glsl")}
${require("./../shaders/partials/perlin4d.glsl")}
${require("./../shaders/WorldField/field_core.glsl")}
${require("./../shaders/MorphMesh/displace.glsl")}
${require("./../shaders/WorldField/analytic_height.glsl")}
${require("./../shaders/MorphMesh/displace_text.glsl")}
`;

const splitOnce = (source: string, marker: string): [string, string] => {
    // Последнее вхождение: маркер может упоминаться в комментариях шапки.
    const index = source.lastIndexOf(marker);
    if (index < 0) throw new Error(`GrassReferenceLayer: shader marker ${marker} not found`);
    return [source.slice(0, index), source.slice(index + marker.length)];
};

const [VERT_DECL, VERT_MAIN] = splitOnce(REF_VERTEX_SRC, "//__MAIN__");
const [FRAG_DECL, FRAG_REST] = splitOnce(REF_FRAGMENT_SRC, "//__COLOR__");
const [FRAG_COLOR, FRAG_REST2] = splitOnce(FRAG_REST, "//__NORMAL__");
const [FRAG_NORMAL, FRAG_OUTPUT] = splitOnce(FRAG_REST2, "//__OUTPUT__");

// Compute-pass: precision объявлена в самом файле; WorldField-партиалы используют texture2D.
const COMPUTE_FRAGMENT = `${WORLD_PARTIALS}\n${REF_COMPUTE_SRC}`;
const COMPUTE_VERTEX = "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }";

const REFERENCE_SURFACE_DEMAND_ID = "grass_reference";
const REF_MAX_WAVES = 8;
const REF_ENV_HDR_URL = "./assets/env/false-earth/potsdamer_platz_1k_nb.hdr";
const degToRad = Math.PI / 180;

type ImpactWave = { fieldX: number; fieldZ: number; startTime: number; radius: number; lifetime: number; seed: number };

export type GrassReferenceRingRuntimeState = {
    grid: number;
    blades: number;
    triangles: number;
    spacing: number;
    capped: boolean;
};

export type GrassReferenceRuntimeState = {
    blades: number;
    triangles: number;
    draw_calls: number;
    light_source: string;
    wind_source: string;
    world_source: string;
    contact_source: string;
    env_source: string;
    waves: number;
    origin_field: string;
    rings: Record<GrassReferenceRingId, GrassReferenceRingRuntimeState>;
};

export function createGrassReferenceRuntimeState(): GrassReferenceRuntimeState {
    const ringState = (): GrassReferenceRingRuntimeState => ({ grid: 0, blades: 0, triangles: 0, spacing: 0, capped: false });
    return {
        blades: 0,
        triangles: 0,
        draw_calls: 0,
        light_source: "manual",
        wind_source: "config",
        world_source: "static",
        contact_source: "нет провайдера",
        env_source: "—",
        waves: 0,
        origin_field: "—",
        rings: { near: ringState(), mid: ringState(), far: ringState() },
    };
}

/** Структурный срез актёра для изгиба травинок (тот же contact, что у травы/роз). */
export type GrassReferenceContactSource = {
    getGrassInteractionState(): {
        readonly position: Vector3;
        readonly radius?: number | null;
        readonly boundsRadius?: number | null;
        readonly height?: number | null;
        readonly boundsHeight?: number | null;
        readonly pressure?: number | null;
        readonly heightAboveSurface: number;
    };
};

export type GrassReferenceLayerOptions = {
    config?: GrassReferenceConfig;
    world?: GrassWorldInput;
    light?: GrassLightInput;
    /** Актёр для изгиба травинок (Hero); null — без контакта. */
    contact?: GrassReferenceContactSource | null;
    /** Сглаженное направление ветра травы (radians, куда дует); null — берётся `wind.direction_deg`. */
    getGrassWindDirectionRad?: (() => number | null) | null;
    /** Бюджеты production-травы для кнопки «Sync from Grass». */
    getGrassBudgets?: (() => GrassReferenceGrassBudgets | null) | null;
};

type SharedUniforms = AnyUniformMap;

/** Одно кольцо: сетка травинок + MRT compute-pass + материал. */
class ReferenceRing {
    readonly id: GrassReferenceRingId;
    readonly uniforms: AnyUniformMap;
    readonly mesh: Mesh;
    private readonly _material: MeshStandardMaterial;
    private readonly _computeMaterial: ShaderMaterial;
    private readonly _computeScene: Scene;
    private _geometry: InstancedBufferGeometry | null = null;
    private _renderTarget: WebGLRenderTarget | null = null;
    private _builtGrid = 0;
    private _builtSegments = 0;
    private readonly _originCell = new Vector2();
    private readonly _originField = new Vector2();
    private _originInitialized = false;
    grid = 0;
    spacing = 0;
    patchSize = 0;
    capped = false;

    constructor(id: GrassReferenceRingId, shared: SharedUniforms, computeQuad: PlaneGeometry) {
        this.id = id;
        this.uniforms = {
            ...shared,
            uRefRes: { value: 1 },
            uRefOriginCell: { value: new Vector2() },
            uRefSpacing: { value: 0.1 },
            uRefBladeSegments: { value: 14 },
            uRefRingRadii: { value: new Vector2(0, 10) },
            uRefBladeParamsTex: { value: null },
            uRefClumpDataTex: { value: null },
            uRefMotionTex: { value: null },
            uRefGroundTex: { value: null },
        };
        const uniforms = this.uniforms;
        this._material = new MeshStandardMaterial({ side: DoubleSide });
        this._material.name = `Grass:ReferenceLayer:${id}`;
        this._material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\n${NOISE_SRC}\n${VERT_DECL}`)
                .replace("#include <beginnormal_vertex>", VERT_MAIN)
                .replace("#include <begin_vertex>", "vec3 transformed = refWorldPosition;")
                .replace(
                    "#include <defaultnormal_vertex>",
                    "vec3 transformedNormal = normalize((viewMatrix * vec4(objectNormal, 0.0)).xyz);\n#ifdef FLIP_SIDED\ntransformedNormal = -transformedNormal;\n#endif",
                )
                .replace(
                    "#include <project_vertex>",
                    "vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;",
                )
                .replace("#include <worldpos_vertex>", "vec4 worldPosition = vec4(transformed, 1.0);");
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", `#include <common>\n${NOISE_SRC}\n${FRAG_DECL}`)
                .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAG_COLOR}`)
                .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>\n${FRAG_NORMAL}`)
                .replace("#include <opaque_fragment>", `${FRAG_OUTPUT}\n#include <opaque_fragment>`);
        };
        this._material.customProgramCacheKey = () => "grass-reference-layer-v4";
        this._computeMaterial = new ShaderMaterial({
            glslVersion: GLSL3,
            vertexShader: COMPUTE_VERTEX,
            fragmentShader: COMPUTE_FRAGMENT,
            uniforms,
            depthTest: false,
            depthWrite: false,
        });
        this._computeMaterial.name = `Grass:ReferenceCompute:${id}`;
        this._computeScene = new Scene();
        const quad = new Mesh(computeQuad, this._computeMaterial);
        quad.frustumCulled = false;
        this._computeScene.add(quad);
        this.mesh = new Mesh(new InstancedBufferGeometry(), this._material);
        this.mesh.name = `Grass:ReferenceLayer:${id}`;
        // Позиции считаются в мировых координатах внутри shader; matrix родителя игнорируется.
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;
        this.mesh.renderOrder = 1;
        this.mesh.visible = false;
    }

    get material() {
        return this._material;
    }

    /** Пересобирает сетку/RT при смене конфига кольца; возвращает true, если пересобрано. */
    ensureBuilt(ringConfig: GrassReferenceRingConfig, textureType: typeof FloatType | typeof HalfFloatType) {
        const { grid, spacing, patchSize, capped } = resolveGrassReferenceRingGrid(ringConfig);
        this.spacing = spacing;
        this.patchSize = patchSize;
        this.capped = capped;
        this.uniforms.uRefSpacing.value = spacing;
        if (grid === this._builtGrid && ringConfig.segments === this._builtSegments && this._geometry && this._renderTarget) return false;
        this._disposeGpu();
        const segments = Math.max(1, ringConfig.segments);
        const blade = new PlaneGeometry(1, 1, 1, segments);
        blade.translate(0, 0.5, 0);
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(blade.getIndex());
        geometry.setAttribute("position", blade.getAttribute("position"));
        geometry.setAttribute("normal", blade.getAttribute("normal"));
        geometry.setAttribute("uv", blade.getAttribute("uv"));
        geometry.instanceCount = grid * grid;
        this._geometry = geometry;
        this.mesh.geometry = geometry;
        this._renderTarget = new WebGLRenderTarget(grid, grid, {
            count: 4,
            type: textureType,
            format: RGBAFormat,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            depthBuffer: false,
            stencilBuffer: false,
            generateMipmaps: false,
        });
        const textures = this._renderTarget.textures;
        this.uniforms.uRefBladeParamsTex.value = textures[0];
        this.uniforms.uRefClumpDataTex.value = textures[1];
        this.uniforms.uRefMotionTex.value = textures[2];
        this.uniforms.uRefGroundTex.value = textures[3];
        this.uniforms.uRefRes.value = grid;
        this.uniforms.uRefBladeSegments.value = segments;
        this.grid = grid;
        this._builtGrid = grid;
        this._builtSegments = segments;
        return true;
    }

    /**
     * Snap-центр сетки кольца к якорю в целых индексах клеток: root каждой
     * травинки = cellIndex·spacing + jitter(cellIndex) считается на GPU из точных
     * целых, поэтому при переезде origin та же физическая травинка получает те же
     * параметры бит-в-бит (никакого мигания при движении).
     */
    updateOrigin(anchorField: Vector2, follow: boolean) {
        if (follow || !this._originInitialized) {
            const s = Math.max(0.0001, this.spacing);
            this._originCell.set(Math.round(anchorField.x / s), Math.round(anchorField.y / s));
            this._originField.set(this._originCell.x * s, this._originCell.y * s);
            this._originInitialized = true;
        }
        this.uniforms.uRefOriginCell.value.copy(this._originCell);
        return this._originField;
    }

    compute(renderer: WebGLRenderer, camera: OrthographicCamera) {
        if (!this._renderTarget) return;
        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousXr = renderer.xr.enabled;
        renderer.xr.enabled = false;
        renderer.autoClear = true;
        renderer.setRenderTarget(this._renderTarget);
        renderer.render(this._computeScene, camera);
        renderer.setRenderTarget(previousTarget);
        renderer.autoClear = previousAutoClear;
        renderer.xr.enabled = previousXr;
    }

    dispose() {
        this._disposeGpu();
        this._material.dispose();
        this._computeMaterial.dispose();
    }

    private _disposeGpu() {
        this._geometry?.dispose();
        this._geometry = null;
        this._renderTarget?.dispose();
        this._renderTarget = null;
        this._builtGrid = 0;
        this._builtSegments = 0;
    }
}

export class GrassReferenceLayer extends Group {
    readonly config: GrassReferenceConfig;
    readonly runtimeState: GrassReferenceRuntimeState;

    private _world: GrassWorldContext;
    private _light: GrassLightInput;
    private _getGrassWindDirectionRad: (() => number | null) | null;
    private _getGrassBudgets: (() => GrassReferenceGrassBudgets | null) | null;
    private _contact: GrassReferenceContactSource | null;
    private readonly _shared: SharedUniforms;
    private readonly _computeQuad: PlaneGeometry;
    private readonly _computeCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private _rings: ReferenceRing[] | null = null;
    private _textureType: typeof FloatType | typeof HalfFloatType | null = null;
    private readonly _waves: ImpactWave[] = [];
    private _waveCooldown = 0;
    private _hasLastWave = false;
    private readonly _lastWaveField = new Vector2();
    private _envMap: Texture | null = null;
    private _envLoading = false;
    private _envError: string | null = null;
    private _elapsed = 0;
    private _surfaceDemandWorld: GrassWorldContext | null = null;
    private readonly _tmpWorld = new Vector3();
    private readonly _tmpField = new Vector2();
    private readonly _anchorWorld = new Vector3();
    private readonly _anchorField = new Vector2();
    private readonly _zeroField = new Vector2();
    private readonly _lightDir = new Vector3();
    private readonly _lightColor = new Color();

    constructor(options: GrassReferenceLayerOptions = {}) {
        super();
        this.name = "GrassReferenceLayer";
        this.config = normalizeGrassReferenceConfigInPlace(options.config ?? createGrassReferenceDefaults());
        this.runtimeState = createGrassReferenceRuntimeState();
        this._world = options.world ?? GRASS_STATIC_WORLD_CONTEXT;
        this._light = options.light ?? null;
        this._getGrassWindDirectionRad = options.getGrassWindDirectionRad ?? null;
        this._getGrassBudgets = options.getGrassBudgets ?? null;
        this._contact = options.contact ?? null;
        this._computeQuad = new PlaneGeometry(2, 2);
        this._shared = {
            time: { value: 0 },
            amplitude: { value: 0 },
            frequency: { value: 0 },
            speed: { value: new Vector2() },
            uFieldOffset: { value: new Vector2() },
            uDPosMap_time: { value: null },
            uDpos: { value: new Vector3() },
            uTexture_height: { value: null },
            uTexture_size: { value: 0 },
            uTexture_px: { value: 0 },
            uTexture_offset: { value: new Vector2() },
            uTexture_ring_offset: { value: new Vector2() },
            uTexture_window_chunks: { value: 1 },
            uTexture_chunk_resolution: { value: 1 },
            uMeshFieldOffset: { value: new Vector2() },
            ...createWorldFieldAnalyticHeightUniforms(),
            uRefFieldToWorld: { value: new Vector3() },
            uRefAnchorField: { value: new Vector2() },
            uRefRingFade: { value: 1.5 },
            uRefHeightRange: { value: new Vector2() },
            uRefWidthRange: { value: new Vector2() },
            uRefBendRange: { value: new Vector2() },
            uRefRandomness: { value: new Vector3() },
            uRefClumpSize: { value: 0.8 },
            uRefClumpRadius: { value: 1.5 },
            uRefTypeTrendScale: { value: 0.1 },
            uRefCenterYaw: { value: 1 },
            uRefBladeYaw: { value: 1.2 },
            uRefClumpYaw: { value: 0.5 },
            uRefBaseWidth: { value: 0.35 },
            uRefTipThin: { value: 0.9 },
            uRefThickness: { value: 0.02 },
            uRefWindTime: { value: 0 },
            uRefWindDir: { value: new Vector2(1, 0) },
            uRefWindScale: { value: 0.25 },
            uRefWindSpeed: { value: 0.6 },
            uRefWindStrength: { value: 0.35 },
            uRefWindFacing: { value: 0.6 },
            uRefSwayFreq: { value: new Vector2(0.4, 1.5) },
            uRefSwayStrength: { value: 0.1 },
            uRefWindDistance: { value: new Vector2(10, 30) },
            uRefLod: { value: new Vector2(5, 15) },
            uRefCull: { value: new Vector3(15, 30, 1.5) },
            uRefSlopeAlign: { value: 1 },
            uRefBaseColor: { value: new Color("#000000") },
            uRefTipColor: { value: new Color("#3e8d2f") },
            uRefBladeSeedRange: { value: new Vector2(0.95, 1.03) },
            uRefClumpInternalRange: { value: new Vector2(0.95, 1.05) },
            uRefClumpSeedRange: { value: new Vector2(0.9, 1.1) },
            uRefAOPower: { value: 5 },
            uRefGroundColor: { value: new Color("#1a3310") },
            uRefNoiseParams: { value: new Vector4(5, 10, 0.7, 1) },
            uRefMidSoft: { value: 0.25 },
            uRefRimPos: { value: 0.42 },
            uRefRimSoft: { value: 0.03 },
            uRefLightDirection: { value: new Vector3(0, 1, 0) },
            uRefLightColor: { value: new Color("#ffffff") },
            uRefLightBackStrength: { value: 0.2 },
            uRefCullF: { value: new Vector3(15, 30, 1.5) },
            uRefDistFade: { value: new Vector2(6, 14) },
            uRefClumpNormalDist: { value: new Vector2(4, 12) },
            uRefDistMode: { value: 1 },
            uRefAnchorWorld: { value: new Vector3() },
            uRefContact: { value: new Vector4(0, 0, 0, 0) },
            uRefContactPush: { value: 0.5 },
            uRefContactFlatten: { value: 0.4 },
            uRefOwnLight: { value: 1 },
            uRefOwnSky: { value: new Color("#8fb7ff") },
            uRefOwnGround: { value: new Color("#2a3a1a") },
            uRefOwnAmbient: { value: 0.9 },
            uRefOwnSun: { value: 1.2 },
            uRefOwnSpecular: { value: 0.35 },
            uRefOwnShininess: { value: 24 },
            uRefWaves: { value: Array.from({ length: REF_MAX_WAVES }, () => new Vector4(0, 0, 0, 0)) },
            uRefWaveMeta: { value: Array.from({ length: REF_MAX_WAVES }, () => new Vector2(1, 0)) },
            uRefWavePush: { value: 0.7 },
            uRefWaveTime: { value: 0 },
            uRefWaveGlowColor: { value: new Color("#61ffef") },
            uRefWaveGlow: { value: 5 },
        };
        this.applyConfig();
    }

    setWorldInput(input: GrassWorldInput) {
        this._world = input ?? GRASS_STATIC_WORLD_CONTEXT;
    }

    setLightInput(input: GrassLightInput) {
        this._light = input;
    }

    setGrassWindProvider(provider: (() => number | null) | null) {
        this._getGrassWindDirectionRad = provider;
    }

    setGrassBudgetsProvider(provider: (() => GrassReferenceGrassBudgets | null) | null) {
        this._getGrassBudgets = provider;
    }

    setContactInput(source: GrassReferenceContactSource | null) {
        this._contact = source;
    }

    /** Кольца из бюджетов production-травы; false — провайдера нет или ничего не изменилось. */
    syncRingsFromGrass() {
        const budgets = this._getGrassBudgets?.() ?? null;
        if (!budgets) return false;
        const changed = applyGrassReferenceRingsFromGrassBudgets(this.config, budgets);
        this.applyConfig();
        return changed;
    }

    /** Normalize in-place + uniforms; сетки колец пересобираются лениво в update. */
    applyConfig() {
        const config = normalizeGrassReferenceConfigInPlace(this.config);
        this.visible = config.enabled;
        const u = this._shared;
        u.uRefRingFade.value = config.ring_fade;
        u.uRefHeightRange.value.set(config.shape.height.min, config.shape.height.max);
        u.uRefWidthRange.value.set(config.shape.width.min, config.shape.width.max);
        u.uRefBendRange.value.set(config.shape.bend.min, config.shape.bend.max);
        u.uRefRandomness.value.set(config.shape.randomness.x, config.shape.randomness.y, config.shape.randomness.z);
        u.uRefBaseWidth.value = config.shape.base_width;
        u.uRefTipThin.value = config.shape.tip_thin;
        u.uRefThickness.value = config.shape.thickness;
        u.uRefClumpSize.value = config.clump.size;
        u.uRefClumpRadius.value = config.clump.radius;
        u.uRefTypeTrendScale.value = config.clump.type_trend_scale;
        u.uRefCenterYaw.value = config.clump.center_yaw;
        u.uRefBladeYaw.value = config.clump.blade_yaw;
        u.uRefClumpYaw.value = config.clump.clump_yaw;
        u.uRefWindScale.value = config.wind.scale;
        u.uRefWindSpeed.value = config.wind.speed;
        u.uRefWindStrength.value = config.wind.strength;
        u.uRefWindFacing.value = config.wind.facing;
        u.uRefSwayFreq.value.set(config.wind.sway_freq.min, config.wind.sway_freq.max);
        u.uRefSwayStrength.value = config.wind.sway_strength;
        u.uRefWindDistance.value.set(config.wind.distance.min, config.wind.distance.max);
        u.uRefLod.value.set(config.performance.lod.min, config.performance.lod.max);
        u.uRefCull.value.set(config.performance.cull.min, config.performance.cull.max, config.performance.compensation);
        u.uRefCullF.value.copy(u.uRefCull.value);
        u.uRefDistMode.value = config.performance.distance_from === "anchor" ? 1 : 0;
        u.uRefSlopeAlign.value = config.slope_align ? 1 : 0;
        (u.uRefBaseColor.value as Color).set(config.color.base);
        (u.uRefTipColor.value as Color).set(config.color.tip);
        u.uRefBladeSeedRange.value.set(config.color.blade_seed_range.min, config.color.blade_seed_range.max);
        u.uRefClumpInternalRange.value.set(config.color.clump_internal_range.min, config.color.clump_internal_range.max);
        u.uRefClumpSeedRange.value.set(config.color.clump_seed_range.min, config.color.clump_seed_range.max);
        u.uRefAOPower.value = config.color.ao_power;
        (u.uRefGroundColor.value as Color).set(config.color.ground);
        u.uRefNoiseParams.value.set(config.color.noise_freq.x, config.color.noise_freq.y, config.color.noise_remap.min, config.color.noise_remap.max);
        u.uRefDistFade.value.set(config.color.dist_fade.min, config.color.dist_fade.max);
        u.uRefMidSoft.value = config.normal.mid_soft;
        u.uRefRimPos.value = config.normal.rim_pos;
        u.uRefRimSoft.value = config.normal.rim_soft;
        u.uRefClumpNormalDist.value.set(config.normal.clump_normal_dist.min, config.normal.clump_normal_dist.max);
        u.uRefLightBackStrength.value = config.lighting.back_light;
        u.uRefContactPush.value = config.contact.push;
        u.uRefContactFlatten.value = config.contact.flatten;
        u.uRefOwnLight.value = config.lighting.mode === "own" ? 1 : 0;
        (u.uRefOwnSky.value as Color).set(config.lighting.own_sky);
        (u.uRefOwnGround.value as Color).set(config.lighting.own_ground);
        u.uRefOwnAmbient.value = config.lighting.own_ambient;
        u.uRefOwnSun.value = config.lighting.own_sun;
        u.uRefOwnSpecular.value = config.lighting.own_specular;
        u.uRefOwnShininess.value = config.lighting.own_shininess;
        u.uRefWavePush.value = config.impact.enabled ? config.impact.push : 0;
        u.uRefWaveGlow.value = config.impact.enabled ? config.impact.glow : 0;
        (u.uRefWaveGlowColor.value as Color).set(config.impact.glow_color);
        this._syncRingMaterials();
        if (!config.enabled) this._releaseRings();
    }

    /**
     * Кадр слоя: якорь из GrassWorldContext (production focus / герой), snap
     * колец, compute-pass каждого включённого кольца, свет и ветер.
     */
    update(renderer: WebGLRenderer, delta: number, elapsed: number) {
        const config = this.config;
        const world = this._world;
        this._elapsed = elapsed;
        if (!config.enabled) {
            this.visible = false;
            this._setSurfaceDemand(null);
            this._releaseRings();
            return;
        }
        this.visible = true;
        this._setSurfaceDemand(world);
        // Float MRT нужен EXT_color_buffer_float; без него — half float (точность высоты ~0.03).
        if (this._textureType == null) {
            this._textureType = renderer.extensions.has("EXT_color_buffer_float") ? FloatType : HalfFloatType;
        }
        const rings = this._ensureRings();
        if (config.lighting.mode === "fe_env") {
            this._ensureEnvMap(renderer);
            this.runtimeState.env_source = this._envMap ? "HDR False Earth" : (this._envError ? `ошибка: ${this._envError}` : "загрузка…");
        } else {
            this.runtimeState.env_source = config.lighting.mode;
        }
        world.bindMaterialUniforms(this._shared as any);
        this.runtimeState.world_source = world.available ? "world" : (world.unavailableReason ?? "static");

        // world → data-field линейно со сдвигом: K = field(0,0,0); world = field - K.
        this._tmpWorld.set(0, 0, 0);
        world.worldToFieldPosition(this._tmpWorld, this._zeroField);
        world.getAnchorPosition(this._anchorWorld);
        this._tmpWorld.set(this._anchorWorld.x + config.offset.x, 0, this._anchorWorld.z + config.offset.z);
        world.worldToFieldPosition(this._tmpWorld, this._anchorField);
        const u = this._shared;
        u.uRefFieldToWorld.value.set(-this._zeroField.x, config.offset.y, -this._zeroField.y);
        u.uRefAnchorField.value.copy(this._anchorField);
        (u.uRefAnchorWorld.value as Vector3).set(
            this._anchorWorld.x + config.offset.x,
            this._anchorWorld.y,
            this._anchorWorld.z + config.offset.z,
        );
        u.uRefWindTime.value = elapsed % 4096;

        // Ветер: сглаженное направление травы или собственный угол конфига.
        let windRad = config.wind.direction_deg * degToRad;
        let windSource = "config";
        if (config.wind.follow_grass_wind) {
            const grassWind = this._getGrassWindDirectionRad?.() ?? null;
            if (grassWind != null && Number.isFinite(grassWind)) {
                windRad = grassWind;
                windSource = "grass";
            } else {
                windSource = "config · нет провайдера травы";
            }
        }
        u.uRefWindDir.value.set(Math.cos(windRad), Math.sin(windRad));
        this.runtimeState.wind_source = windSource;

        this._updateLight();
        this._updateContact();
        this._updateWaves(Math.max(0, delta));

        let totalBlades = 0;
        let totalTriangles = 0;
        let drawCalls = 0;
        let innerRadius = 0;
        let originText = "—";
        for (let i = 0; i < rings.length; i++) {
            const ring = rings[i];
            const ringConfig = config.rings[ring.id];
            const state = this.runtimeState.rings[ring.id];
            const outerRadius = Math.max(innerRadius, ringConfig.radius);
            if (!ringConfig.enabled || outerRadius <= innerRadius + 1e-6) {
                ring.mesh.visible = false;
                state.grid = 0;
                state.blades = 0;
                state.triangles = 0;
                state.spacing = 0;
                state.capped = false;
                innerRadius = Math.max(innerRadius, ringConfig.enabled ? outerRadius : innerRadius);
                continue;
            }
            ring.ensureBuilt(ringConfig, this._textureType);
            ring.uniforms.uRefRingRadii.value.set(innerRadius, outerRadius);
            const origin = ring.updateOrigin(this._anchorField, config.follow_anchor);
            if (i === 0) originText = `${origin.x.toFixed(1)}, ${origin.y.toFixed(1)}`;
            ring.compute(renderer, this._computeCamera);
            ring.mesh.visible = true;
            const blades = ring.grid * ring.grid;
            const triangles = blades * Math.max(1, ringConfig.segments) * 2;
            state.grid = ring.grid;
            state.blades = blades;
            state.triangles = triangles;
            state.spacing = ring.spacing;
            state.capped = ring.capped;
            totalBlades += blades;
            totalTriangles += triangles;
            drawCalls += 1;
            innerRadius = outerRadius;
        }
        this.runtimeState.blades = totalBlades;
        this.runtimeState.triangles = totalTriangles;
        this.runtimeState.draw_calls = drawCalls;
        this.runtimeState.origin_field = originText;
    }

    dispose() {
        this._setSurfaceDemand(null);
        this._releaseRings();
        this._computeQuad.dispose();
    }

    /** Контакт актёра → uniform изгиба: позиция XZ, радиус × scale, сила по pressure/высоте. */
    private _updateContact() {
        const config = this.config.contact;
        const u = this._shared;
        const contactUniform = u.uRefContact.value as Vector4;
        const source = this._contact;
        if (!config.enabled || !source) {
            contactUniform.w = 0;
            this.runtimeState.contact_source = source ? "выключен" : "нет провайдера";
            return;
        }
        const state = source.getGrassInteractionState();
        const radius = Math.max(0.05, state.radius ?? state.boundsRadius ?? 0.5) * config.radius_scale;
        const height = Math.max(0.01, state.height ?? state.boundsHeight ?? 1);
        const strength = state.pressure != null
            ? Math.max(0, Math.min(1, state.pressure))
            : Math.max(0, Math.min(1, 1 - state.heightAboveSurface / height));
        contactUniform.set(state.position.x, state.position.z, radius, strength);
        this.runtimeState.contact_source = strength > 0.001 ? `актёр · ${strength.toFixed(2)}` : "актёр · нет касания";
    }

    private _updateLight() {
        const config = this.config;
        const light = resolveGrassLightContext(this._light);
        const u = this._shared;
        let source = "manual";
        let hasWorld = false;
        if (config.lighting.light_source === "world" && light.available && light.getSunDirectionWorld(this._lightDir)
            && this._lightDir.lengthSq() > 1e-8) {
            hasWorld = true;
            source = "world";
        }
        if (!hasWorld) {
            const az = config.lighting.light_azimuth_deg * degToRad;
            const el = config.lighting.light_elevation_deg * degToRad;
            this._lightDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
            if (config.lighting.light_source === "world") source = "manual · нет провайдера";
        }
        u.uRefLightDirection.value.copy(this._lightDir).normalize();
        if (hasWorld && light.getSunColor(this._lightColor)) {
            (u.uRefLightColor.value as Color).copy(this._lightColor);
        } else {
            (u.uRefLightColor.value as Color).set(config.lighting.light_color);
        }
        this.runtimeState.light_source = source;
    }

    private _ensureRings() {
        if (this._rings) return this._rings;
        const rings = GRASS_REFERENCE_RING_IDS.map((id) => new ReferenceRing(id, this._shared, this._computeQuad));
        for (const ring of rings) this.add(ring.mesh);
        this._rings = rings;
        this._syncRingMaterials();
        return rings;
    }

    /** Параметры MeshStandardMaterial колец: roughness/metalness/emissive и envMap (режим fe_env). */
    private _syncRingMaterials() {
        if (!this._rings) return;
        const lighting = this.config.lighting;
        const useEnv = lighting.mode === "fe_env";
        const envMap = useEnv ? this._envMap : null;
        for (const ring of this._rings) {
            const material = ring.material;
            material.roughness = lighting.roughness;
            material.metalness = lighting.metalness;
            material.envMapIntensity = lighting.env_map_intensity;
            material.emissive.set(lighting.emissive);
            if (material.envMap !== envMap) {
                material.envMap = envMap;
                material.needsUpdate = true;
            }
        }
        this._shared.uRefOwnLight.value = lighting.mode === "own" ? 1 : 0;
    }

    /** HDR-окружение False Earth → PMREM для режима fe_env (лениво, один раз). */
    private _ensureEnvMap(renderer: WebGLRenderer) {
        if (this._envMap || this._envLoading || this._envError) return;
        this._envLoading = true;
        new RGBELoader().loadAsync(REF_ENV_HDR_URL).then((hdr) => {
            hdr.mapping = EquirectangularReflectionMapping;
            const pmrem = new PMREMGenerator(renderer);
            const target = pmrem.fromEquirectangular(hdr);
            pmrem.dispose();
            hdr.dispose();
            this._envMap = target.texture;
            this._envLoading = false;
            this._syncRingMaterials();
        }).catch((error) => {
            this._envLoading = false;
            this._envError = error instanceof Error ? error.message : String(error);
            console.warn("[GrassReferenceLayer] HDR env load failed", error);
        });
    }

    /** Impact-волна в точке мира (кнопка GUI / касание героя): кольцо толчка и свечения. */
    spawnImpactWave(worldX: number, worldZ: number) {
        const config = this.config.impact;
        this._tmpWorld.set(worldX, 0, worldZ);
        this._world.worldToFieldPosition(this._tmpWorld, this._tmpField);
        this._pushWave(this._tmpField.x, this._tmpField.y, config.radius, config.lifetime_s);
    }

    /** Волна у якоря (герой). */
    spawnImpactWaveAtAnchor() {
        this._world.getAnchorPosition(this._anchorWorld);
        this.spawnImpactWave(this._anchorWorld.x, this._anchorWorld.z);
    }

    private _pushWave(fieldX: number, fieldZ: number, radius: number, lifetime: number) {
        const wave: ImpactWave = {
            fieldX,
            fieldZ,
            startTime: this._elapsed,
            radius,
            lifetime,
            seed: ((fieldX * 12.9898 + fieldZ * 78.233) % 1 + 1) % 1,
        };
        if (this._waves.length >= REF_MAX_WAVES) this._waves.shift();
        this._waves.push(wave);
        this._lastWaveField.set(fieldX, fieldZ);
        this._hasLastWave = true;
        this._waveCooldown = this.config.impact.cooldown_s;
    }

    /** Волны от касания героя + очистка отживших; uniform-массивы. */
    private _updateWaves(delta: number) {
        const config = this.config.impact;
        this._waveCooldown = Math.max(0, this._waveCooldown - delta);
        // Отжившие волны — вон (progress ≥ 1 при age ≥ lifetime).
        for (let i = this._waves.length - 1; i >= 0; i--) {
            if (this._elapsed - this._waves[i].startTime >= this._waves[i].lifetime) this._waves.splice(i, 1);
        }
        if (config.enabled && config.from_contact && this._contact && this.config.contact.enabled) {
            const contactUniform = this._shared.uRefContact.value as Vector4;
            if (contactUniform.w >= config.contact_threshold && this._waveCooldown <= 0) {
                this._tmpWorld.set(contactUniform.x, 0, contactUniform.y);
                this._world.worldToFieldPosition(this._tmpWorld, this._tmpField);
                const dx = this._tmpField.x - this._lastWaveField.x;
                const dz = this._tmpField.y - this._lastWaveField.y;
                if (!this._hasLastWave || dx * dx + dz * dz >= config.min_distance * config.min_distance) {
                    this._pushWave(this._tmpField.x, this._tmpField.y, config.radius, config.lifetime_s);
                }
            }
        }
        const waves = this._shared.uRefWaves.value as Vector4[];
        const meta = this._shared.uRefWaveMeta.value as Vector2[];
        for (let i = 0; i < REF_MAX_WAVES; i++) {
            const wave = this._waves[i];
            if (wave && config.enabled) {
                waves[i].set(wave.fieldX, wave.fieldZ, wave.startTime, wave.radius);
                meta[i].set(wave.lifetime, wave.seed);
            } else {
                waves[i].set(0, 0, 0, 0);
                meta[i].set(1, 0);
            }
        }
        this._shared.uRefWaveTime.value = this._elapsed;
        this.runtimeState.waves = config.enabled ? this._waves.length : 0;
    }

    private _releaseRings() {
        if (!this._rings) return;
        for (const ring of this._rings) {
            this.remove(ring.mesh);
            ring.dispose();
        }
        this._rings = null;
        const state = this.runtimeState;
        state.blades = 0;
        state.triangles = 0;
        state.draw_calls = 0;
        for (const id of GRASS_REFERENCE_RING_IDS) {
            const ringState = state.rings[id];
            ringState.grid = 0;
            ringState.blades = 0;
            ringState.triangles = 0;
            ringState.spacing = 0;
            ringState.capped = false;
        }
    }

    private _setSurfaceDemand(world: GrassWorldContext | null) {
        if (this._surfaceDemandWorld === world) return;
        this._surfaceDemandWorld?.setSurfaceTextureDemand(REFERENCE_SURFACE_DEMAND_ID, false);
        this._surfaceDemandWorld = world;
        world?.setSurfaceTextureDemand(REFERENCE_SURFACE_DEMAND_ID, true);
    }
}
