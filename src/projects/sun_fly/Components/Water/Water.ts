import {
    Camera,
    Color,
    Group,
    Mesh,
    Vector2,
    Vector3,
    Vector4,
    type RawShaderMaterial,
    type WebGLRenderer,
} from "three";

import {
    createWaterConfigDefaults,
    normalizeWaterConfigInPlace,
    type WaterConfig,
} from "./WaterConfig";
import {
    resolveWaterContactContext,
    resolveWaterLightContext,
    resolveWaterWindContext,
    resolveWaterWorldContext,
    type WaterContactContext,
    type WaterContactInput,
    type WaterContactState,
    type WaterLightContext,
    type WaterLightInput,
    type WaterWindContext,
    type WaterWindInput,
    type WaterWindState,
    type WaterWorldContext,
    type WaterWorldInput,
} from "./WaterContext";
import { WaterDebugView } from "./WaterDebugView";
import {
    applyWaterStaticUniforms,
    applyWaterSpectralUniforms,
    applyWaterWaveUniforms,
    createWaterMaterial,
    type WaterWaveBounds,
} from "./WaterMaterial";
import { WaterProfiler } from "./WaterProfiler";
import { WaterTileGrid } from "./WaterTiles";
import { WaterWake } from "./WaterWake";
import { WaterSpectralSimulation } from "./WaterSpectralSimulation";

export type WaterOptions = {
    config?: WaterConfig;
    world?: WaterWorldInput;
    wind?: WaterWindInput;
    contact?: WaterContactInput;
    light?: WaterLightInput;
};

/** Runtime-only диагностика для GUI monitors; не сохраняется. */
export type WaterRuntimeState = {
    tiles_visible: number;
    tiles_total: number;
    tiles_frustum_culled: number;
    tiles_coverage_culled: number;
    tiles_pending: number;
    tiles_entering: number;
    tiles_retiring: number;
    presence_min: number;
    chunk_size: number;
    triangles: number;
    draw_calls: number;
    wake_points: number;
    height_source: string;
    world_source: string;
    wind_source: string;
    contact_source: string;
    light_source: string;
    spectral_status: string;
};

const WATER_SURFACE_DEMAND_ID = "water";
// Сглаживание направления/силы ветра от порта: World Wind меняет вектор
// быстро, а поле волн должно поворачиваться медленно — иначе вся вода «едет».
const WIND_SMOOTHING_S = 3;
const TIME_WRAP_S = 4096;
const degToRad = Math.PI / 180;
const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Water — owner водного слоя. Одна instanced-сетка тайлов вокруг production
 * focus + одно плоское дальнее кольцо и один общий dli/waves FFT-domain.
 * Coverage и frustum считаются один раз за кадр по единственной
 * optimizationCamera приложения: игровая/debug-preview камера остаётся
 * источником правды, а orbit-camera разработчика только наблюдает результат.
 * Все позиции живут в canonical data-field XZ порта мира; вода переживает
 * WORLD_SCROLL, а берег использует inverse Ground Height Mask Morph/WorldField.
 *
 * Группа остаётся в начале координат: shader сам переводит field → world.
 */
export class Water extends Group {
    readonly config: WaterConfig;
    readonly runtimeState: WaterRuntimeState;
    readonly profiler = new WaterProfiler();

    private _world: WaterWorldContext;
    private _wind: WaterWindContext;
    private _contact: WaterContactContext;
    private _light: WaterLightContext;

    private readonly _material: RawShaderMaterial;
    private readonly _grid = new WaterTileGrid();
    private readonly _wake = new WaterWake();
    private readonly _spectral = new WaterSpectralSimulation();
    private readonly _tileMesh: Mesh;
    private readonly _farMesh: Mesh;
    private _debugView: WaterDebugView | null = null;
    private _surfaceDemandWorld: WaterWorldContext | null = null;

    private _time = 0;
    private readonly _reportStats = {
        total: 0,
        visible: 0,
        frustumCulled: 0,
        coverageCulled: 0,
        pending: 0,
        triangles: 0,
        entering: 0,
        retiring: 0,
        presenceMin: 1,
    };
    private readonly _waveBounds: WaterWaveBounds = { amplitude: 0, drift: 0 };
    private readonly _spectralOptions = {
        enabled: true,
        resolution: 256,
        size: 250,
        windX: 10,
        windZ: 10,
        choppiness: 1.5,
        timeScale: 1,
    };
    private _windDirRad = 0;
    private _windLoad = 1;
    private _windInitialized = false;

    private readonly _anchorWorld = new Vector3();
    private readonly _anchorField = new Vector2();
    private readonly _fieldOrigin = new Vector3();
    private readonly _windSample = new Vector3();
    private readonly _windState: WaterWindState = { directionDeg: 0, speed: 0 };
    private readonly _contactState: WaterContactState = {
        position: new Vector3(),
        direction: new Vector3(0, 0, 1),
        speed: 0,
        radius: 0.5,
        strength: 1,
    };
    private readonly _contactField = new Vector2();
    private readonly _lightDir = new Vector3();
    private readonly _lightColor = new Color();
    private readonly _skyZenith = new Color();
    private readonly _skyHorizon = new Color();
    private readonly _fadeRange = new Vector2();

    constructor(options: WaterOptions = {}) {
        super();
        this.name = "Water";
        this.config = options.config ?? createWaterConfigDefaults();
        normalizeWaterConfigInPlace(this.config);
        this._world = resolveWaterWorldContext(options.world);
        this._wind = resolveWaterWindContext(options.wind);
        this._contact = resolveWaterContactContext(options.contact);
        this._light = resolveWaterLightContext(options.light);
        this.runtimeState = {
            tiles_visible: 0,
            tiles_total: 0,
            tiles_frustum_culled: 0,
            tiles_coverage_culled: 0,
            tiles_pending: 0,
            tiles_entering: 0,
            tiles_retiring: 0,
            presence_min: 1,
            chunk_size: this.config.surface.tile_size,
            triangles: 0,
            draw_calls: 0,
            wake_points: 0,
            height_source: "нет",
            world_source: "static plane",
            wind_source: "local",
            contact_source: "none",
            light_source: "manual",
            spectral_status: "dli/waves FFT · init",
        };
        this._material = createWaterMaterial(this.config);

        this._tileMesh = new Mesh(this._grid.tileGeometry, this._material);
        this._tileMesh.name = "Water:Tiles";
        this._farMesh = new Mesh(this._grid.farGeometry, this._material);
        this._farMesh.name = "Water:Far";
        for (const mesh of [this._tileMesh, this._farMesh]) {
            // Отсечение своё (per-tile), три-culling всего меша выключен.
            mesh.frustumCulled = false;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.onBeforeRender = (renderer) => {
                this.profiler.beginGpu(renderer);
            };
            mesh.onAfterRender = () => {
                this.profiler.endGpu();
            };
            this.add(mesh);
        }
        this.applyConfig();
    }

    // ------------------------------------------------------------------
    // Ports
    // ------------------------------------------------------------------

    setWorldInput(input: WaterWorldInput) {
        this._world = resolveWaterWorldContext(input);
        this._grid.invalidateCoverage();
        this._syncSurfaceDemand();
    }

    setWindInput(input: WaterWindInput) {
        this._wind = resolveWaterWindContext(input);
    }

    setContactInput(input: WaterContactInput) {
        this._contact = resolveWaterContactContext(input);
    }

    setLightInput(input: WaterLightInput) {
        this._light = resolveWaterLightContext(input);
    }

    // ------------------------------------------------------------------
    // Config
    // ------------------------------------------------------------------

    /** Нормализует config in-place и применяет: uniforms/раскладка; геометрия пересоздаётся только по ключу. */
    applyConfig() {
        const config = this.config;
        normalizeWaterConfigInPlace(config);
        applyWaterStaticUniforms(this._material, config);
        this._grid.rebuildTileGeometry(config.surface.tile_quads);
        const inner = Math.max(0.1, (config.surface.radius_tiles + 0.5) * config.surface.tile_size);
        this._grid.rebuildFarGeometry(config.surface.far_quads, Math.max(1.05, config.surface.far_extent / inner));
        this._wake.setCapacity(config.wake.capacity);
        if (!config.wake.enabled) this._wake.clear();
        this.profiler.enabled = config.debug.profiler;
        this._tileMesh.renderOrder = config.render.render_order;
        this._farMesh.renderOrder = config.render.render_order;
        this._syncVisibility();
        this._syncSurfaceDemand();
    }

    // ------------------------------------------------------------------
    // Actions
    // ------------------------------------------------------------------

    /** Placement/teleport героя: след не строит мост старая→новая точка. */
    markHeroPlacementDiscontinuity() {
        this._wake.clear();
    }

    clearWake() {
        this._wake.clear();
    }

    /** Сбрасывает CPU-кэш покрытия: тайлы пересчитаются в бюджете кадра. */
    rescanCoverage() {
        this._grid.invalidateCoverage();
    }

    /** A/B-замер: 3 с без воды → 3 с с водой; результат в profiler.state (config не трогается). */
    measureAb(durationS = 3) {
        this.profiler.enabled = true;
        this.profiler.startAb(durationS);
    }

    // ------------------------------------------------------------------
    // Frame update
    // ------------------------------------------------------------------

    /**
     * @param delta   секунды кадра;
     * @param elapsed непрерывные секунды приложения.
     * @param optimizationCamera единственная камера frustum/visibility этого кадра.
     */
    update(delta: number, elapsed: number, optimizationCamera: Camera | null) {
        const config = this.config;
        const dt = Math.max(0, Math.min(0.1, delta));
        this._time = elapsed % TIME_WRAP_S;
        this.profiler.beginFrame(dt);
        this._syncVisibility();
        if (!config.enabled) {
            this._updateRuntimeState();
            return;
        }
        const t0 = this.profiler.stamp();
        const world = this._world;
        const u = this._material.uniforms;

        world.bindMaterialUniforms(this._material);
        world.fieldToWorldPosition(0, 0, 0, this._fieldOrigin);
        world.getAnchorPosition(this._anchorWorld);
        world.worldToFieldPosition(this._anchorWorld, this._anchorField);
        this._grid.syncCoverageRevision(world.getCoverageRevision());
        const worldChunkSize = world.getChunkWorldSize();
        const chunkSize = Number.isFinite(worldChunkSize) && worldChunkSize > 0
            ? worldChunkSize
            : config.surface.tile_size;
        this._grid.setLayout(
            this._anchorField,
            chunkSize,
            config.surface.radius_tiles,
            config.surface.far_enabled,
            config.cull.stream_fade,
            dt,
        );
        this._grid.rebuildFarGeometry(
            config.surface.far_quads,
            Math.max(1.05, config.surface.far_extent / this._grid.farInner),
        );
        this.runtimeState.chunk_size = chunkSize;

        u.uWaterTime.value = this._time;
        u.uWaterFieldOrigin.value.copy(this._fieldOrigin);
        // Fade обязан совпадать с центром снапнутой canonical-сетки/far-ring.
        // Неснапнутый focus сдвигал квадрат fade внутри сетки и проявлял шов.
        (u.uWaterAnchor.value as Vector2).set(
            this._grid.centerTx * chunkSize,
            this._grid.centerTz * chunkSize,
        );
        u.uWaterWaveFade.value.copy(this._grid.getWaveFadeRange(config.surface.wave_fade, this._fadeRange));

        this._updateWind(dt);
        this._updateLight();
        this._updateWake();

        // Coverage: CPU-выборки высоты в бюджете кадра (от центра наружу).
        const cull = config.cull;
        this._grid.sampleCoverage(
            world,
            cull.coverage ? cull.samples_per_frame : 0,
            cull.coverage_samples,
            cull.refresh_s,
            elapsed,
        );

        this._cull(optimizationCamera);
        this._updateDebug();
        if (t0) this.profiler.setCpuUpdateMs(this.profiler.stamp() - t0);
        this._updateRuntimeState();
    }

    /**
     * Optional pre-render step for the shared spectral backend. It is separate
     * from owner update so the existing update API and non-spectral fallback
     * stay intact while the renderer-backed path is validated.
     */
    updateSpectral(renderer: WebGLRenderer, delta: number) {
        const baseDrawCalls = (this._reportStats.visible > 0 ? 1 : 0)
            + (this.config.surface.far_enabled ? 1 : 0);
        if (!this.config.enabled || !this.config.waves.enabled) {
            applyWaterSpectralUniforms(this._material, null, null, this.config.waves.size * 500, false);
            this.runtimeState.draw_calls = this.config.enabled ? baseDrawCalls : 0;
            this.runtimeState.spectral_status = this._spectral.status;
            return;
        }
        if (this._reportStats.visible <= 0 || this.profiler.abHideWater) {
            this.runtimeState.draw_calls = this.profiler.abHideWater ? 0 : baseDrawCalls;
            this.runtimeState.spectral_status = `${this._spectral.status} · camera idle`;
            return;
        }
        this.profiler.beginGpu(renderer);
        this._spectral.update(renderer, delta);
        this.profiler.endGpu();
        applyWaterSpectralUniforms(
            this._material,
            this._spectral.displacementTexture,
            this._spectral.normalTexture,
            this.config.waves.size * 500,
            this._spectral.ready,
        );
        this.runtimeState.draw_calls = baseDrawCalls + this._spectral.lastPasses;
        this.runtimeState.spectral_status = this._spectral.status;
    }

    dispose() {
        this._syncSurfaceDemand(false);
        this.remove(this._tileMesh);
        this.remove(this._farMesh);
        this._grid.dispose();
        this._material.dispose();
        this._spectral.dispose();
        this.profiler.dispose();
        if (this._debugView) {
            this.remove(this._debugView);
            this._debugView.dispose();
            this._debugView = null;
        }
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private _syncVisibility() {
        const shown = this.config.enabled && !this.profiler.abHideWater;
        this.visible = this.config.enabled;
        this._tileMesh.visible = shown;
        this._farMesh.visible = shown && this.config.surface.far_enabled;
        if (this._debugView) this._debugView.visible = shown && this.config.debug.enabled;
    }

    private _syncSurfaceDemand(enabled = this.config.enabled) {
        const nextWorld = enabled && this._world.available ? this._world : null;
        if (this._surfaceDemandWorld && this._surfaceDemandWorld !== nextWorld) {
            this._surfaceDemandWorld.setSurfaceTextureDemand(WATER_SURFACE_DEMAND_ID, false);
        }
        if (nextWorld) nextWorld.setSurfaceTextureDemand(WATER_SURFACE_DEMAND_ID, true);
        this._surfaceDemandWorld = nextWorld;
    }

    /**
     * Один cull за owner-update по optimizationCamera приложения. Все последующие
     * render-pass используют тот же набор тайлов и не меняют источник правды.
     */
    private _cull(camera: Camera | null) {
        const config = this.config;
        const t0 = this.profiler.stamp();
        const wakeHeight = config.wake.enabled ? config.wake.height : 0;
        const stats = this._grid.cull({
            camera,
            coverage: config.cull.coverage,
            groundMask: this._world.hasGroundCoverageMask(),
            level: config.surface.level,
            yPad: this._waveBounds.amplitude + wakeHeight + 0.05,
            drift: this._waveBounds.drift,
            coverageMargin: config.cull.coverage_margin,
            collectDebug: config.debug.enabled && config.debug.channels.culled,
        }, this._fieldOrigin);
        if (t0) this.profiler.setCpuCullMs(this.profiler.stamp() - t0);
        const report = this._reportStats;
        report.visible = stats.visible;
        report.frustumCulled = stats.frustumCulled;
        report.coverageCulled = stats.coverageCulled;
        report.pending = stats.pending;
        report.triangles = stats.triangles;
        report.total = stats.total;
        report.entering = stats.entering;
        report.retiring = stats.retiring;
        report.presenceMin = stats.presenceMin;
    }

    private _updateWind(dt: number) {
        const waves = this.config.waves;
        let directionDeg = waves.direction_deg;
        let load = 1;
        let source = "local";
        if (waves.wind_follow && this._wind.available) {
            this._windSample.set(this._anchorWorld.x, this.config.surface.level, this._anchorWorld.z);
            if (this._wind.resolveWind(waves.direction_deg, waves.wind_full_speed, this._windSample, this._windState)) {
                directionDeg = this._windState.directionDeg;
                const windK = Math.max(0, Math.min(1, this._windState.speed / Math.max(0.05, waves.wind_full_speed)));
                load = mixNumber(1, windK, waves.wind_amp);
                source = "world";
            }
        } else if (waves.wind_follow) {
            source = `local · ${this._wind.unavailableReason ?? "нет провайдера"}`;
        }
        const targetRad = directionDeg * degToRad;
        if (!this._windInitialized) {
            this._windDirRad = targetRad;
            this._windLoad = load;
            this._windInitialized = true;
        } else {
            const k = 1 - Math.exp(-dt / WIND_SMOOTHING_S);
            let delta = (targetRad - this._windDirRad) % (Math.PI * 2);
            if (delta > Math.PI) delta -= Math.PI * 2;
            if (delta < -Math.PI) delta += Math.PI * 2;
            this._windDirRad += delta * k;
            this._windLoad = mixNumber(this._windLoad, load, k);
        }
        applyWaterWaveUniforms(this._material, this.config, this._windDirRad / degToRad, this._windLoad, this._waveBounds);
        // Schema-3 storage stays compatible; the FFT backend receives the
        // original physical units of dli/waves.
        const physicalWindSpeed = Math.max(0.1, waves.wind_speed * 10 * this._windLoad);
        const physicalSize = Math.max(25, waves.size * 500);
        const physicalChoppiness = Math.max(0, waves.steepness * 1.5);
        const spectral = this._spectralOptions;
        spectral.enabled = waves.enabled;
        // First world integration keeps the exact algorithm at 256²; the
        // original 512² remains a later measured quality tier.
        spectral.resolution = 256;
        spectral.size = physicalSize;
        spectral.windX = Math.cos(this._windDirRad) * physicalWindSpeed;
        spectral.windZ = Math.sin(this._windDirRad) * physicalWindSpeed;
        spectral.choppiness = physicalChoppiness;
        spectral.timeScale = waves.time_scale;
        this._spectral.configure(spectral);
        // Conservative cull bounds from significant deep-water wave height.
        const spectralAmplitude = physicalWindSpeed * physicalWindSpeed / 9.81 * 0.12;
        this._waveBounds.amplitude = Math.max(this._waveBounds.amplitude, spectralAmplitude);
        this._waveBounds.drift = Math.max(this._waveBounds.drift, spectralAmplitude * physicalChoppiness);
        // Отдельная художественно стабильная оценка: culling остаётся
        // консервативным, а берег не превращается в широкую неподвижную полосу.
        const visibleAmplitude = physicalWindSpeed * physicalWindSpeed / 9.81 * 0.025;
        this._material.uniforms.uWaterShoreWaveDepth.value = Math.max(
            0.18,
            Math.min(3, Math.max(visibleAmplitude, this._waveBounds.amplitude * 0.25) * 1.25),
        );
        this.runtimeState.wind_source = source;
    }

    private _updateLight() {
        const color = this.config.color;
        const u = this._material.uniforms;
        let source = "manual";
        let hasWorld = false;
        if (color.sun_source === "world" && this._light.available && this._light.getSunDirectionWorld(this._lightDir)
            && this._lightDir.lengthSq() > 1e-8) {
            hasWorld = true;
            source = "world";
        }
        if (!hasWorld) {
            const az = color.sun_azimuth_deg * degToRad;
            const el = color.sun_elevation_deg * degToRad;
            this._lightDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
            if (color.sun_source === "world") {
                source = `manual · ${this._light.available ? "провайдер без направления" : (this._light.unavailableReason ?? "нет провайдера")}`;
            }
        }
        u.uWaterSunDir.value.copy(this._lightDir).normalize();
        if (hasWorld && this._light.getSunColor(this._lightColor)) {
            (u.uWaterSunColor.value as Color).copy(this._lightColor);
        } else {
            (u.uWaterSunColor.value as Color).set(color.sun_color);
        }
        let worldSky = false;
        if (color.sky_source === "world" && this._light.available && this._light.getSkyColors(this._skyZenith, this._skyHorizon)) {
            (u.uWaterZenith.value as Color).copy(this._skyZenith);
            (u.uWaterHorizon.value as Color).copy(this._skyHorizon);
            source += " · небо world";
            worldSky = true;
        } else {
            (u.uWaterZenith.value as Color).set(color.zenith);
            (u.uWaterHorizon.value as Color).set(color.horizon);
        }
        // Режим ocean: при небе world HDR-небо = градиент zenith/horizon порта × sky_intensity.
        (u.uWaterOceanMode.value as Vector4).z = worldSky ? 1 : 0;
        this.runtimeState.light_source = source;
    }

    private _updateWake() {
        const wake = this.config.wake;
        const level = this.config.surface.level;
        let source = "off";
        if (wake.enabled) {
            source = this._contact.available ? "idle" : (this._contact.unavailableReason ?? "none");
            if (this._contact.available && this._contact.readContact(this._contactState)) {
                const state = this._contactState;
                const above = state.position.y - level;
                if (above <= wake.touch_height && state.speed >= wake.speed_min) {
                    this._world.worldToFieldPosition(state.position, this._contactField);
                    const hasGroundMask = this._world.hasGroundCoverageMask();
                    const groundCoverage = hasGroundMask
                        ? Math.max(0, Math.min(1, this._world.sampleGroundCoverageField(this._contactField.x, this._contactField.y)))
                        : (this._world.sampleHeightWorld(state.position) < level ? 0 : 1);
                    const waterCoverage = 1 - groundCoverage;
                    if (waterCoverage > 0.001) {
                        if (this._wake.isTeleport(this._contactField.x, this._contactField.y, wake.teleport_distance)) {
                            this._wake.clear();
                        }
                        const speedK = Math.max(0, Math.min(1,
                            (state.speed - wake.speed_min) / Math.max(0.01, wake.speed_full - wake.speed_min)));
                        const heightK = above <= 0 ? 1 : 1 - 0.7 * Math.min(1, above / Math.max(0.001, wake.touch_height));
                        const strength = state.strength * speedK * heightK * waterCoverage;
                        if (strength > 0.001) {
                            this._wake.tryAdd(
                                this._contactField.x,
                                this._contactField.y,
                                state.radius * wake.radius_scale,
                                strength,
                                this._time,
                                wake.spacing,
                                wake.interval_s,
                            );
                            source = "active";
                        }
                    } else {
                        source = "над сушей";
                    }
                }
            }
        }
        this._wake.update(this._material, this._time, wake.life_s, wake.ring_speed, wake.ring_wavelength);
        this.runtimeState.contact_source = source;
        this.runtimeState.wake_points = this._wake.liveCount;
    }

    private _updateDebug() {
        const debug = this.config.debug;
        if (!debug.enabled) {
            if (this._debugView) this._debugView.visible = false;
            return;
        }
        if (!this._debugView) {
            this._debugView = new WaterDebugView();
            this.add(this._debugView);
        }
        // Контуры поднимаем над гребнями волн и следа, иначе поверхность их режет.
        const debugLevel = this.config.surface.level + this._waveBounds.amplitude
            + (this.config.wake.enabled ? this.config.wake.height : 0);
        this._debugView.sync(
            this._grid,
            this._wake,
            debug.channels,
            this._fieldOrigin,
            this._anchorWorld,
            debugLevel,
            this._time,
            this.config.wake.life_s,
        );
        this._debugView.visible = this._debugView.visible && !this.profiler.abHideWater;
    }

    private _updateRuntimeState() {
        const state = this.runtimeState;
        const stats = this._reportStats;
        const enabled = this.config.enabled;
        state.tiles_total = enabled ? stats.total : 0;
        state.tiles_visible = enabled ? stats.visible : 0;
        state.tiles_frustum_culled = enabled ? stats.frustumCulled : 0;
        state.tiles_coverage_culled = enabled ? stats.coverageCulled : 0;
        state.tiles_pending = enabled ? stats.pending : 0;
        state.tiles_entering = enabled ? stats.entering : 0;
        state.tiles_retiring = enabled ? stats.retiring : 0;
        state.presence_min = enabled ? stats.presenceMin : 1;
        state.triangles = enabled ? stats.triangles : 0;
        state.draw_calls = enabled
            ? (stats.visible > 0 ? 1 : 0) + (this.config.surface.far_enabled ? 1 : 0) + this._spectral.lastPasses
            : 0;
        state.spectral_status = this._spectral.status;
        state.world_source = this._world.available ? "world field" : (this._world.unavailableReason ?? "static plane");
        const u = this._material.uniforms;
        state.height_source = !enabled
            ? "—"
            : (u.uTexture_height.value && Number(u.uTexture_size.value) > 0.0001 ? "height texture" : "analytic");
    }
}
