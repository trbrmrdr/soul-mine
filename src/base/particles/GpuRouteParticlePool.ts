import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Color,
    DataTexture,
    FloatType,
    Group,
    NearestFilter,
    Points,
    RGBAFormat,
    ShaderMaterial,
    Vector3,
    WebGLRenderer,
} from "three";

import {
    GpuRouteParticleFrame,
    GPU_ROUTE_PARTICLE_NO_SOURCE,
    createGpuRouteParticlePoolConfig,
    normalizeGpuRouteParticlePoolConfigInPlace,
    resolveGpuRouteParticleSourcePort,
    type GpuRouteParticlePoolConfig,
    type GpuRouteParticleSourceInput,
    type GpuRouteParticleSourcePort,
} from "./GpuRouteParticleTypes";
import {
    fillGpuRouteParticleStaticData,
    type GpuRouteParticleLaneLayout,
} from "./GpuRouteParticlePacking";

const VERTEX_SHADER = require("./shaders/routeParticle.vert.glsl");
const FRAGMENT_SHADER = require("./shaders/routeParticle.frag.glsl");

const UNSUPPORTED_VERTEX_TEXTURES = "Vertex texture sampling is unavailable";
const UNSUPPORTED_FLOAT_TEXTURES = "Float DataTexture sampling is unavailable";
const SOURCE_CAPACITY_EXCEEDED = "Particle source capacity exceeds configured route capacity";
const SOURCE_WRITE_FAILED = "Particle source did not publish a frame";
const MAX_FRAME_DELTA_SECONDS = 0.25;

export type GpuRouteParticlePoolRuntime = {
    supported: boolean;
    sourceAvailable: boolean;
    unavailableReason: string | null;
    activeRoutes: number;
    activeParticles: number;
    particleBudget: number;
    routeCapacity: number;
    routeLaneParticles: number;
    collectorLaneParticles: number;
    haloLaneParticles: number;
    burstLaneParticles: number;
    drawCalls: number;
    uploadBytes: number;
    resourceBuilds: number;
};

/**
 * Reusable analytical particle carrier.
 *
 * The CPU publishes at most 128 abstract routes into three tiny Float
 * DataTextures. A single THREE.Points draw expands them into deterministic
 * route, collector, halo and burst lanes in the vertex shader. The pool owns
 * no gameplay state, persistence, GUI or project object.
 */
export class GpuRouteParticlePool extends Group {
    readonly config: GpuRouteParticlePoolConfig;
    readonly runtime: GpuRouteParticlePoolRuntime = {
        supported: true,
        sourceAvailable: false,
        unavailableReason: GPU_ROUTE_PARTICLE_NO_SOURCE.unavailableReason,
        activeRoutes: 0,
        activeParticles: 0,
        particleBudget: 0,
        routeCapacity: 0,
        routeLaneParticles: 0,
        collectorLaneParticles: 0,
        haloLaneParticles: 0,
        burstLaneParticles: 0,
        drawCalls: 0,
        uploadBytes: 0,
        resourceBuilds: 0,
    };

    private _source: GpuRouteParticleSourcePort;
    private _frame: GpuRouteParticleFrame | null = null;
    private _sourcePhaseTexture: DataTexture | null = null;
    private _targetProgressTexture: DataTexture | null = null;
    private _routeMetaTexture: DataTexture | null = null;
    private _geometry: BufferGeometry | null = null;
    private _material: ShaderMaterial | null = null;
    private _points: Points<BufferGeometry, ShaderMaterial> | null = null;
    private _resourceBudget = 0;
    private _resourceRouteCapacity = 0;
    private _elapsedSeconds = 0;
    private _disposed = false;

    constructor(
        config: GpuRouteParticlePoolConfig = createGpuRouteParticlePoolConfig(),
        source: GpuRouteParticleSourceInput = null,
    ) {
        super();
        this.config = config;
        normalizeGpuRouteParticlePoolConfigInPlace(this.config);
        this._source = resolveGpuRouteParticleSourcePort(source);
        this.name = "GpuRouteParticlePool";
        this.visible = false;
    }

    setSourcePort(source: GpuRouteParticleSourceInput) {
        this._source = resolveGpuRouteParticleSourcePort(source);
        this.runtime.sourceAvailable = this._source.available;
        this.runtime.unavailableReason = this._source.available
            ? null
            : this._source.unavailableReason;
    }

    /**
     * Called after external config edits. Style changes update uniforms in
     * place; only budget/capacity changes invalidate the immutable topology.
     */
    applyConfig() {
        if (this._disposed) return;
        normalizeGpuRouteParticlePoolConfigInPlace(this.config);
        if (!this.config.enabled) {
            this.releaseHeavyResources();
            return;
        }
        if (this._resourceBudget > 0
            && (this._resourceBudget !== this.config.budget
                || this._resourceRouteCapacity !== this.config.routeCapacity)) {
            this.releaseHeavyResources();
        }
        this._syncStyleUniforms();
    }

    update(renderer: WebGLRenderer, deltaSeconds: number) {
        if (this._disposed) return;
        if (!this.config.enabled) {
            this.releaseHeavyResources();
            this.runtime.sourceAvailable = false;
            this.runtime.unavailableReason = null;
            return;
        }

        const source = this._source;
        this.runtime.sourceAvailable = source.available;
        if (!source.available) {
            this._setContentVisible(false);
            this.runtime.unavailableReason = source.unavailableReason;
            this.runtime.activeRoutes = 0;
            this.runtime.uploadBytes = 0;
            return;
        }
        if (!Number.isFinite(source.capacity)
            || source.capacity < 0
            || source.capacity > this.config.routeCapacity) {
            this._setContentVisible(false);
            this.runtime.unavailableReason = SOURCE_CAPACITY_EXCEEDED;
            this.runtime.activeRoutes = 0;
            this.runtime.uploadBytes = 0;
            return;
        }

        const supportReason = this._getRendererUnsupportedReason(renderer);
        if (supportReason) {
            this.releaseHeavyResources();
            this.runtime.supported = false;
            this.runtime.sourceAvailable = true;
            this.runtime.unavailableReason = supportReason;
            return;
        }
        this.runtime.supported = true;

        if (this._resourceBudget !== this.config.budget
            || this._resourceRouteCapacity !== this.config.routeCapacity) {
            this.releaseHeavyResources();
        }
        if (!this._frame) this._createResources();
        const frame = this._frame;
        if (!frame || !this._material) return;

        const finiteDelta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
        this._elapsedSeconds += Math.max(0, Math.min(MAX_FRAME_DELTA_SECONDS, finiteDelta));
        frame.reset();
        if (!source.writeFrame(frame)) {
            this._setContentVisible(false);
            this.runtime.unavailableReason = SOURCE_WRITE_FAILED;
            this.runtime.activeRoutes = 0;
            this.runtime.uploadBytes = 0;
            return;
        }

        const hasVisibleContent = frame.activeRouteCount > 0
            || frame.collectorCharge > 0.0001
            || frame.burstStrength > 0.0001;
        if (!hasVisibleContent) {
            this._setContentVisible(false);
            this.runtime.unavailableReason = null;
            this.runtime.activeRoutes = 0;
            this.runtime.uploadBytes = 0;
            return;
        }

        this._sourcePhaseTexture!.needsUpdate = true;
        this._targetProgressTexture!.needsUpdate = true;
        this._routeMetaTexture!.needsUpdate = true;
        this._syncFrameUniforms(frame);
        this._setContentVisible(hasVisibleContent);
        this.runtime.unavailableReason = null;
        this.runtime.activeRoutes = frame.activeRouteCount;
        this.runtime.uploadBytes = frame.capacity * 4 * 4 * 3;
    }

    /** Releases every GPU-owned resource while keeping config/source handles. */
    releaseHeavyResources() {
        if (this._points) {
            this._points.removeFromParent();
            this._points = null;
        }
        this._geometry?.dispose();
        this._material?.dispose();
        this._sourcePhaseTexture?.dispose();
        this._targetProgressTexture?.dispose();
        this._routeMetaTexture?.dispose();
        this._geometry = null;
        this._material = null;
        this._sourcePhaseTexture = null;
        this._targetProgressTexture = null;
        this._routeMetaTexture = null;
        this._frame = null;
        this._resourceBudget = 0;
        this._resourceRouteCapacity = 0;
        this.visible = false;
        this.runtime.activeRoutes = 0;
        this.runtime.activeParticles = 0;
        this.runtime.particleBudget = 0;
        this.runtime.routeCapacity = 0;
        this.runtime.routeLaneParticles = 0;
        this.runtime.collectorLaneParticles = 0;
        this.runtime.haloLaneParticles = 0;
        this.runtime.burstLaneParticles = 0;
        this.runtime.drawCalls = 0;
        this.runtime.uploadBytes = 0;
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.releaseHeavyResources();
        this._source = GPU_ROUTE_PARTICLE_NO_SOURCE;
        this.runtime.sourceAvailable = false;
        this.runtime.unavailableReason = "Particle pool disposed";
        this.removeFromParent();
    }

    private _createResources() {
        const budget = this.config.budget;
        const routeCapacity = this.config.routeCapacity;
        const frame = new GpuRouteParticleFrame(routeCapacity);
        const positions = new Float32Array(budget * 3);
        const particleData = new Float32Array(budget * 4);
        const layout = fillGpuRouteParticleStaticData(particleData, budget, routeCapacity);
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(positions, 3));
        geometry.setAttribute("aParticleData", new BufferAttribute(particleData, 4));
        geometry.setDrawRange(0, budget);

        const sourcePhaseTexture = this._createFrameTexture(frame.sourcePhase, routeCapacity);
        const targetProgressTexture = this._createFrameTexture(frame.targetProgress, routeCapacity);
        const routeMetaTexture = this._createFrameTexture(frame.routeMeta, routeCapacity);
        sourcePhaseTexture.name = "GpuRouteParticlePool:SourcePhase";
        targetProgressTexture.name = "GpuRouteParticlePool:TargetProgress";
        routeMetaTexture.name = "GpuRouteParticlePool:RouteMeta";

        const material = new ShaderMaterial({
            name: "GpuRouteParticlePool:Material",
            transparent: true,
            depthTest: true,
            depthWrite: false,
            blending: AdditiveBlending,
            toneMapped: false,
            uniforms: {
                uRouteSourcePhase: { value: sourcePhaseTexture },
                uRouteTargetProgress: { value: targetProgressTexture },
                uRouteMeta: { value: routeMetaTexture },
                uRouteCapacity: { value: routeCapacity },
                uTime: { value: 0 },
                uPointSizePx: { value: 8 },
                uOpacity: { value: 1 },
                uRouteColor: { value: new Color() },
                uCollectorColor: { value: new Color() },
                uHaloColor: { value: new Color() },
                uBurstColor: { value: new Color() },
                uWakeRadius: { value: 0 },
                uRouteArc: { value: 0 },
                uRouteJitter: { value: 0 },
                uCollectorSpiral: { value: 0 },
                uHaloRadius: { value: 0 },
                uHaloSpeed: { value: 0 },
                uBurstDistance: { value: 0 },
                uBurstSpread: { value: 0 },
                uCollectorPosition: { value: new Vector3() },
                uCollectorCharge: { value: 0 },
                uBurstOrigin: { value: new Vector3() },
                uBurstDirection: { value: new Vector3(0, 0, 1) },
                uBurstProgress: { value: 1 },
                uBurstStrength: { value: 0 },
                uBurstSeed: { value: 0 },
            },
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER,
        });
        const points = new Points(geometry, material);
        points.name = "GpuRouteParticlePool:Points";
        points.frustumCulled = false;
        points.renderOrder = this.config.style.renderOrder;
        points.userData.bloom = false;
        points.visible = false;

        this._frame = frame;
        this._geometry = geometry;
        this._material = material;
        this._points = points;
        this._sourcePhaseTexture = sourcePhaseTexture;
        this._targetProgressTexture = targetProgressTexture;
        this._routeMetaTexture = routeMetaTexture;
        this._resourceBudget = budget;
        this._resourceRouteCapacity = routeCapacity;
        this.add(points);
        this._syncStyleUniforms();
        this._publishTopologyRuntime(layout);
        this.runtime.resourceBuilds++;
    }

    private _createFrameTexture(data: Float32Array, width: number) {
        const texture = new DataTexture(data, width, 1, RGBAFormat, FloatType);
        texture.minFilter = NearestFilter;
        texture.magFilter = NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.unpackAlignment = 1;
        texture.needsUpdate = true;
        return texture;
    }

    private _syncStyleUniforms() {
        const material = this._material;
        if (!material) return;
        const uniforms = material.uniforms;
        const style = this.config.style;
        const motion = this.config.motion;
        uniforms.uPointSizePx.value = style.pointSizePx;
        uniforms.uOpacity.value = style.opacity;
        this._setColor(uniforms.uRouteColor.value, style.routeColor, "#91f6ff");
        this._setColor(uniforms.uCollectorColor.value, style.collectorColor, "#fff2a6");
        this._setColor(uniforms.uHaloColor.value, style.haloColor, "#ffe27a");
        this._setColor(uniforms.uBurstColor.value, style.burstColor, "#fff7d6");
        uniforms.uWakeRadius.value = motion.wakeRadius;
        uniforms.uRouteArc.value = motion.routeArc;
        uniforms.uRouteJitter.value = motion.routeJitter;
        uniforms.uCollectorSpiral.value = motion.collectorSpiral;
        uniforms.uHaloRadius.value = motion.haloRadius;
        uniforms.uHaloSpeed.value = motion.haloSpeed;
        uniforms.uBurstDistance.value = motion.burstDistance;
        uniforms.uBurstSpread.value = motion.burstSpread;
        if (this._points) this._points.renderOrder = style.renderOrder;
    }

    private _syncFrameUniforms(frame: GpuRouteParticleFrame) {
        const uniforms = this._material!.uniforms;
        uniforms.uTime.value = this._elapsedSeconds;
        uniforms.uCollectorPosition.value.set(frame.collectorX, frame.collectorY, frame.collectorZ);
        uniforms.uCollectorCharge.value = frame.collectorCharge;
        uniforms.uBurstOrigin.value.set(frame.burstOriginX, frame.burstOriginY, frame.burstOriginZ);
        uniforms.uBurstDirection.value.set(
            frame.burstDirectionX,
            frame.burstDirectionY,
            frame.burstDirectionZ,
        );
        uniforms.uBurstProgress.value = frame.burstProgress;
        uniforms.uBurstStrength.value = frame.burstStrength;
        uniforms.uBurstSeed.value = frame.burstSeed;
    }

    private _publishTopologyRuntime(layout: GpuRouteParticleLaneLayout) {
        this.runtime.particleBudget = this.config.budget;
        this.runtime.routeCapacity = this.config.routeCapacity;
        this.runtime.routeLaneParticles = layout.routeCount;
        this.runtime.collectorLaneParticles = layout.collectorCount;
        this.runtime.haloLaneParticles = layout.haloCount;
        this.runtime.burstLaneParticles = layout.burstCount;
    }

    private _setContentVisible(visible: boolean) {
        this.visible = visible;
        if (this._points) this._points.visible = visible;
        this.runtime.activeParticles = visible ? this._resourceBudget : 0;
        this.runtime.drawCalls = visible ? 1 : 0;
    }

    private _getRendererUnsupportedReason(renderer: WebGLRenderer) {
        if (renderer.capabilities.maxVertexTextures < 3) return UNSUPPORTED_VERTEX_TEXTURES;
        if (!renderer.capabilities.isWebGL2 && !renderer.extensions.has("OES_texture_float")) {
            return UNSUPPORTED_FLOAT_TEXTURES;
        }
        return null;
    }

    private _setColor(target: Color, value: string | number, fallback: string) {
        try {
            target.set(value as any);
        } catch (_) {
            target.set(fallback);
        }
    }
}

export default GpuRouteParticlePool;
