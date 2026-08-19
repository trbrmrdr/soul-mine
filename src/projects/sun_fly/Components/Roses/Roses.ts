import {
    Camera,
    Color,
    DynamicDrawUsage,
    Frustum,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Matrix4,
    Mesh,
    Sphere,
    Vector2,
    Vector3,
    type RawShaderMaterial,
} from "three";

import {
    createRosesConfigDefaults,
    normalizeRosesConfigInPlace,
    type RosesConfig,
} from "./RosesConfig";
import {
    resolveRosesContactContext,
    resolveRosesLightContext,
    resolveRosesWindContext,
    resolveRosesWorldContext,
    type RosesContactContext,
    type RosesContactInput,
    type RosesContactState,
    type RosesLightContext,
    type RosesLightInput,
    type RosesWindContext,
    type RosesWindInput,
    type RosesWindState,
    type RosesWorldContext,
    type RosesWorldInput,
} from "./RosesContext";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import { applyRosesStaticUniforms, applyRosesVatUniforms, createRosesSharedUniforms, createRosesVatMaterial } from "./RosesMaterial";
import { loadRosesVatAssets, type RosesVatAssets, type RosesVatLodAssets } from "./RosesVatAssets";

export type RosesOptions = {
    config?: RosesConfig;
    world?: RosesWorldInput;
    wind?: RosesWindInput;
    contact?: RosesContactInput;
    light?: RosesLightInput;
};

/** Runtime-only диагностика для GUI monitors; не сохраняется. */
export type RosesRuntimeState = {
    alive: number;
    ambient: number;
    capacity: number;
    /** Alive records внутри опубликованного окна WorldField.activeChunks. */
    resident: number;
    /** Alive records вне опубликованного chunk window. */
    chunk_culled: number;
    /** Resident records вне frustum единственной optimizationCamera. */
    frustum_culled: number;
    /** Компактные instanceCount High / Low. */
    high_submitted: number;
    low_submitted: number;
    /** Сумма компактных instanceCount активных LOD draw calls. */
    submitted_instances: number;
    /** Число реально отправляемых LOD draw calls (0 / 1 / 2). */
    draw_calls: number;
    /** Треугольники реально compacted High + Low до обычного rasterization. */
    candidate_triangles: number;
    world_source: string;
    wind_source: string;
    contact_source: string;
    light_source: string;
    last_burst: number;
    /** Рост от касания травы: состояние порта травы и число burst-ов. */
    grass_source: string;
    contact_bursts: number;
    /** Ассеты розы False Earth: загрузка / готово / ошибка. */
    assets: string;
};

const ROSES_SURFACE_DEMAND_ID = "roses";
const WIND_SMOOTHING_S = 0.35;
const degToRad = Math.PI / 180;

type RosesVatMeshLevel = "high" | "low";

type RosesVatMeshEntry = {
    mesh: Mesh;
    material: RawShaderMaterial;
    geometry: InstancedBufferGeometry;
    lod: RosesVatLodAssets;
    level: RosesVatMeshLevel;
    fieldData: Float32Array;
    seedData: Float32Array;
    timingData: Float32Array;
    fieldAttribute: InstancedBufferAttribute;
    seedAttribute: InstancedBufferAttribute;
    timingAttribute: InstancedBufferAttribute;
};

/** Детерминированный PRNG сессии (mulberry32): посев воспроизводим при одном seed. */
function createRandom(seed: number) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Roses — owner роз среди травы. Два LOD instanced draw делят один пул; lifecycle
 * (delay → grow → hold → die) вычисляет vertex shader по абсолютным секундам
 * фаз в instance-атрибутах, CPU только сеет, гасит далёкие и освобождает слоты.
 * Позиции хранятся в canonical data-field XZ порта мира: при WORLD_SCROLL
 * розы остаются на своём месте рельефа. Высота берётся на GPU из WorldField.
 *
 * Группа остаётся в начале координат: shader сам переводит field → world.
 */
export class Roses extends Group {
    readonly config: RosesConfig;
    readonly runtimeState: RosesRuntimeState;

    private _world: RosesWorldContext;
    private _wind: RosesWindContext;
    private _contact: RosesContactContext;
    private _light: RosesLightContext;

    /** Общие uniform-объекты owner-а (мир, время, ветер, контакт, свет); материалы LOD их spread-ят. */
    private readonly _uniforms: AnyUniformMap;

    // Роза False Earth: два LOD-меша получают независимые compact attributes.
    private _vatAssets: RosesVatAssets | null = null;
    private _vatLoading = false;
    private _vatError: string | null = null;
    private _vatMeshes: RosesVatMeshEntry[] = [];
    private _contactSmoothed = false;
    private _lastDt = 0.016;
    private readonly _contactSmoothPos = new Vector3();
    private _contactSmoothStrength = 0;

    private _capacity = 0;
    private _field = new Float32Array(0);
    private _seed = new Float32Array(0);
    private _timing = new Float32Array(0);
    private _dieDuration = new Float32Array(0);
    private _alive = new Uint8Array(0);
    private _ambient = new Uint8Array(0);
    private _freeSlots: number[] = [];

    private _aliveCount = 0;
    private _ambientCount = 0;
    private _spawnAccumulator = 0;
    private _elapsed = 0;
    private readonly _random = createRandom(0x5eed0a5e);
    private _surfaceDemandWorld: RosesWorldContext | null = null;

    private readonly _anchorWorld = new Vector3();
    private readonly _anchorField = new Vector2();
    private readonly _fieldOrigin = new Vector3();
    private readonly _scratchWorld = new Vector3();
    private readonly _scratchField = new Vector2();
    private readonly _windState: RosesWindState = { directionDeg: 0, speed: 0 };
    private readonly _contactState: RosesContactState = { position: new Vector3(), radius: 0, strength: 0 };
    private readonly _lightDir = new Vector3();
    private readonly _lightColor = new Color();
    private readonly _optimizationCameraWorld = new Vector3();
    private readonly _frustum = new Frustum();
    private readonly _projectionScreen = new Matrix4();
    private readonly _roseBounds = new Sphere();
    private _windDirRad = 0;
    private _windLoad = 0;
    private _windInitialized = false;

    constructor(options: RosesOptions = {}) {
        super();
        this.name = "Roses";
        this.config = options.config ?? createRosesConfigDefaults();
        normalizeRosesConfigInPlace(this.config);
        this._world = resolveRosesWorldContext(options.world);
        this._wind = resolveRosesWindContext(options.wind);
        this._contact = resolveRosesContactContext(options.contact);
        this._light = resolveRosesLightContext(options.light);
        this.runtimeState = {
            alive: 0,
            ambient: 0,
            capacity: 0,
            resident: 0,
            chunk_culled: 0,
            frustum_culled: 0,
            high_submitted: 0,
            low_submitted: 0,
            submitted_instances: 0,
            draw_calls: 0,
            candidate_triangles: 0,
            world_source: "static plane",
            wind_source: "local",
            contact_source: "none",
            light_source: "manual",
            last_burst: 0,
            grass_source: "нет порта",
            contact_bursts: 0,
            assets: "загрузка…",
        };
        this._uniforms = createRosesSharedUniforms(this.config);
        this._rebuildPool(this.config.spawn.capacity);
        this.applyConfig();
    }

    // ------------------------------------------------------------------
    // Ports
    // ------------------------------------------------------------------

    setWorldInput(input: RosesWorldInput) {
        this._world = resolveRosesWorldContext(input);
        this._syncSurfaceDemand();
    }

    setWindInput(input: RosesWindInput) {
        this._wind = resolveRosesWindContext(input);
    }

    setContactInput(input: RosesContactInput) {
        this._contact = resolveRosesContactContext(input);
    }

    setLightInput(input: RosesLightInput) {
        this._light = resolveRosesLightContext(input);
    }

    // ------------------------------------------------------------------
    // Config
    // ------------------------------------------------------------------

    /** Нормализует config in-place и применяет: uniform-only, кроме capacity (пересоздаёт пул). */
    applyConfig() {
        normalizeRosesConfigInPlace(this.config);
        if (this._capacity !== this.config.spawn.capacity) {
            this._rebuildPool(this.config.spawn.capacity);
        }
        applyRosesStaticUniforms(this._uniforms, this.config);
        this.visible = this.config.enabled;
        this._syncAssets();
        for (const entry of this._vatMeshes) applyRosesVatUniforms(entry.material, this.config, this._vatAssets?.maxHeightUnits ?? 1);
        this._syncSurfaceDemand();
    }

    /** Ассеты грузятся при первом включении; submission синхронизируется централизованно. */
    private _syncAssets() {
        const enabled = this.config.enabled;
        if (enabled && !this._vatAssets && !this._vatLoading && !this._vatError) this._startVatLoad();
        if (!enabled) this._clearSubmission();
        this.runtimeState.assets = this._vatError
            ? `ошибка: ${this._vatError}`
            : this._vatMeshes.length > 0 ? "False Earth VAT" : "загрузка…";
    }

    private _startVatLoad() {
        this._vatLoading = true;
        loadRosesVatAssets().then((assets) => {
            this._vatAssets = assets;
            this._vatLoading = false;
            this._buildVatMeshes();
            this._syncAssets();
        }).catch((error) => {
            this._vatLoading = false;
            this._vatError = error instanceof Error ? error.message : String(error);
            console.warn("[Roses] VAT assets load failed", error);
            this._syncAssets();
        });
    }

    /** Два LOD-меша с независимыми compact instance-буферами поверх одного logical pool. */
    private _buildVatMeshes() {
        this._disposeVatMeshes();
        const assets = this._vatAssets;
        if (!assets) return;
        const lods: Array<[RosesVatLodAssets, RosesVatMeshLevel]> = [[assets.high, "high"], [assets.low, "low"]];
        for (const [lod, label] of lods) {
            const geometry = new InstancedBufferGeometry();
            geometry.setIndex(lod.geometry.getIndex());
            for (const name of Object.keys(lod.geometry.attributes)) {
                geometry.setAttribute(name, lod.geometry.getAttribute(name));
            }
            const fieldData = new Float32Array(this._capacity * 2);
            const seedData = new Float32Array(this._capacity);
            const timingData = new Float32Array(this._capacity * 4);
            const fieldAttribute = new InstancedBufferAttribute(fieldData, 2);
            const seedAttribute = new InstancedBufferAttribute(seedData, 1);
            const timingAttribute = new InstancedBufferAttribute(timingData, 4);
            fieldAttribute.setUsage(DynamicDrawUsage);
            seedAttribute.setUsage(DynamicDrawUsage);
            timingAttribute.setUsage(DynamicDrawUsage);
            geometry.setAttribute("iField", fieldAttribute);
            geometry.setAttribute("iSeed", seedAttribute);
            geometry.setAttribute("iTiming", timingAttribute);
            geometry.instanceCount = 0;
            const material = createRosesVatMaterial(this._uniforms, {
                posTex: lod.posTex,
                nrmTex: lod.nrmTex,
                petalDiffuse: assets.petalDiffuse,
                petalNormal: assets.petalNormal,
                outline: assets.outline,
                frameCount: lod.meta.frameCount,
                textureWidth: lod.meta.textureWidth,
                compressNormal: lod.meta.compressNormal !== false,
                maxHeightUnits: assets.maxHeightUnits,
                label,
            }, this.config);
            applyRosesVatUniforms(material, this.config, assets.maxHeightUnits);
            const mesh = new Mesh(geometry, material);
            mesh.name = `Roses:VAT:${label}`;
            mesh.frustumCulled = false;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.visible = false;
            this.add(mesh);
            this._vatMeshes.push({
                mesh,
                material,
                geometry,
                lod,
                level: label,
                fieldData,
                seedData,
                timingData,
                fieldAttribute,
                seedAttribute,
                timingAttribute,
            });
        }
        this._clearSubmission();
    }

    private _disposeVatMeshes() {
        for (const entry of this._vatMeshes) {
            this.remove(entry.mesh);
            entry.geometry.dispose();
            entry.material.dispose();
        }
        this._vatMeshes = [];
    }

    private _clearSubmission() {
        for (const entry of this._vatMeshes) {
            entry.geometry.instanceCount = 0;
            entry.mesh.visible = false;
        }
        const state = this.runtimeState;
        state.resident = 0;
        state.chunk_culled = 0;
        state.frustum_culled = 0;
        state.high_submitted = 0;
        state.low_submitted = 0;
        state.submitted_instances = 0;
        state.draw_calls = 0;
        state.candidate_triangles = 0;
    }

    // ------------------------------------------------------------------
    // Spawn API
    // ------------------------------------------------------------------

    /**
     * Burst роз вокруг мировой точки: будущий Impact/Drop carrier и кнопка GUI
     * вызывают этот же путь. Возвращает число посеянных роз.
     */
    spawnBurst(worldX: number, worldZ: number, radius = this.config.spawn.burst_radius, count = this.config.spawn.burst_count) {
        if (!this.config.enabled) return 0;
        this._freeDeadSlots(this._elapsed);
        this._scratchWorld.set(worldX, 0, worldZ);
        this._world.worldToFieldPosition(this._scratchWorld, this._scratchField);
        const centerX = this._scratchField.x;
        const centerZ = this._scratchField.y;
        let spawned = 0;
        for (let i = 0; i < count; i++) {
            if (this._freeSlots.length === 0) break;
            const angle = this._random() * Math.PI * 2;
            const r = Math.sqrt(this._random()) * Math.max(0.01, radius);
            const fx = centerX + Math.cos(angle) * r;
            const fz = centerZ + Math.sin(angle) * r;
            if (!this._world.isFieldRenderResident(fx, fz)) continue;
            if (this._world.sampleSpawnMask(fx, fz) < this.config.spawn.mask_threshold * 0.5) continue;
            this._activateSlot(fx, fz, this._elapsed, false);
            spawned++;
        }
        this.runtimeState.last_burst = spawned;
        return spawned;
    }

    /**
     * Одна роза в canonical data-field точке (рост по фронту закраски травы).
     * Проверяет spawn-маску мира и min_spacing; возвращает true, если посеяна.
     */
    spawnAtField(fieldX: number, fieldZ: number) {
        if (!this.config.enabled) return false;
        if (this._freeSlots.length === 0) {
            this._freeDeadSlots(this._elapsed);
            if (this._freeSlots.length === 0) return false;
        }
        const spawn = this.config.spawn;
        if (!this._world.isFieldRenderResident(fieldX, fieldZ)) return false;
        if (this._world.sampleSpawnMask(fieldX, fieldZ) < spawn.mask_threshold * 0.5) return false;
        const spacingSq = spawn.min_spacing * spawn.min_spacing;
        if (spacingSq > 0 && this._isTooClose(fieldX, fieldZ, spacingSq)) return false;
        this._activateSlot(fieldX, fieldZ, this._elapsed, false);
        return true;
    }

    /** world XZ → canonical data-field через порт мира (для внешних consumer-ов). */
    worldToField(worldX: number, worldZ: number, out: Vector2) {
        this._scratchWorld.set(worldX, 0, worldZ);
        return this._world.worldToFieldPosition(this._scratchWorld, out);
    }

    /** Burst вокруг якоря порта мира (кнопка «Burst at anchor»). */
    spawnBurstAtAnchor() {
        this._world.getAnchorPosition(this._anchorWorld);
        return this.spawnBurst(this._anchorWorld.x, this._anchorWorld.z);
    }

    /** Мгновенно освобождает весь пул (розы исчезают без увядания). */
    clearAll() {
        for (let slot = 0; slot < this._capacity; slot++) {
            if (this._alive[slot]) this._releaseSlot(slot);
        }
        this._clearSubmission();
    }

    // ------------------------------------------------------------------
    // Frame update
    // ------------------------------------------------------------------

    /**
     * @param delta   секунды кадра;
     * @param elapsed непрерывные секунды приложения (общая шкала фаз роз).
     * @param optimizationCamera единственная camera frustum/LOD этого owner-frame.
     */
    update(delta: number, elapsed: number, optimizationCamera: Camera | null) {
        this._elapsed = elapsed;
        const enabled = this.config.enabled;
        this.visible = enabled;
        this._syncAssets();
        if (!enabled) {
            this._clearSubmission();
            this._updateRuntimeState();
            return;
        }
        const dt = Math.max(0, Math.min(0.1, delta));
        this._lastDt = dt;
        const world = this._world;
        world.bindMaterialUniforms(this._uniforms as any);
        world.fieldToWorldPosition(0, 0, 0, this._fieldOrigin);
        world.getAnchorPosition(this._anchorWorld);
        world.worldToFieldPosition(this._anchorWorld, this._anchorField);

        const u = this._uniforms;
        u.uRoseTime.value = elapsed;
        u.uRoseFieldOrigin.value.copy(this._fieldOrigin);

        this._updateWind(dt);
        this._updateContact();
        this._updateLight();

        // Посев, досрочное увядание и освобождение слотов идут в одном
        // throttled tick: пул небольшой, а per-frame сканирование лишнее.
        this._spawnAccumulator += dt;
        const interval = Math.max(0.02, this.config.spawn.spawn_interval_s);
        if (this._spawnAccumulator >= interval) {
            this._spawnAccumulator = Math.min(this._spawnAccumulator - interval, interval);
            this._freeDeadSlots(elapsed);
            this._retireNonResident(elapsed);
            this._despawnFar(elapsed);
            if (this.config.spawn.ambient_enabled) this._spawnAmbient(elapsed);
        }
        this._compactSubmission(optimizationCamera);
        this._updateRuntimeState();
    }

    dispose() {
        this._syncSurfaceDemand(false);
        this._disposeVatMeshes();
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private _syncSurfaceDemand(enabled = this.config.enabled) {
        const nextWorld = enabled && this._world.available ? this._world : null;
        if (this._surfaceDemandWorld && this._surfaceDemandWorld !== nextWorld) {
            this._surfaceDemandWorld.setSurfaceTextureDemand(ROSES_SURFACE_DEMAND_ID, false);
        }
        if (nextWorld) nextWorld.setSurfaceTextureDemand(ROSES_SURFACE_DEMAND_ID, true);
        this._surfaceDemandWorld = nextWorld;
    }

    private _rebuildPool(capacity: number) {
        this._capacity = capacity;
        this._field = new Float32Array(capacity * 2);
        this._seed = new Float32Array(capacity);
        this._timing = new Float32Array(capacity * 4);
        this._dieDuration = new Float32Array(capacity);
        this._alive = new Uint8Array(capacity);
        this._ambient = new Uint8Array(capacity);
        this._freeSlots = [];
        for (let slot = capacity - 1; slot >= 0; slot--) {
            this._timing[slot * 4] = -1;
            this._freeSlots.push(slot);
        }
        this._aliveCount = 0;
        this._ambientCount = 0;
        this.runtimeState.capacity = capacity;
        if (this._vatAssets) this._buildVatMeshes();
        this._syncAssets();
    }

    private _activateSlot(fieldX: number, fieldZ: number, now: number, ambient: boolean) {
        const slot = this._freeSlots.pop();
        if (slot === undefined) return -1;
        const life = this.config.lifecycle;
        const delay = mixNumber(life.delay_s.min, life.delay_s.max, this._random());
        const grow = mixNumber(life.grow_s.min, life.grow_s.max, this._random());
        const hold = mixNumber(life.hold_s.min, life.hold_s.max, this._random());
        const die = mixNumber(life.die_s.min, life.die_s.max, this._random());
        const growStart = now + delay;
        this._field[slot * 2] = fieldX;
        this._field[slot * 2 + 1] = fieldZ;
        this._seed[slot] = this._random();
        this._timing[slot * 4] = growStart;
        this._timing[slot * 4 + 1] = growStart + grow;
        this._timing[slot * 4 + 2] = growStart + grow + hold;
        this._timing[slot * 4 + 3] = growStart + grow + hold + die;
        this._dieDuration[slot] = die;
        this._alive[slot] = 1;
        this._ambient[slot] = ambient ? 1 : 0;
        this._aliveCount++;
        if (ambient) this._ambientCount++;
        return slot;
    }

    private _releaseSlot(slot: number) {
        if (!this._alive[slot]) return;
        this._alive[slot] = 0;
        if (this._ambient[slot]) this._ambientCount--;
        this._ambient[slot] = 0;
        this._aliveCount--;
        this._timing[slot * 4] = -1;
        this._freeSlots.push(slot);
    }

    private _freeDeadSlots(now: number) {
        for (let slot = 0; slot < this._capacity; slot++) {
            if (this._alive[slot] && now >= this._timing[slot * 4 + 3]) this._releaseSlot(slot);
        }
    }

    /**
     * Chunk exit не меняет identity и не освобождает запись скачком: запись
     * сразу пропадает из submission, а здесь укорачивается до обычной die-фазы.
     */
    private _retireNonResident(now: number) {
        for (let slot = 0; slot < this._capacity; slot++) {
            if (!this._alive[slot]) continue;
            const fx = this._field[slot * 2];
            const fz = this._field[slot * 2 + 1];
            if (this._world.isFieldRenderResident(fx, fz)) continue;
            const base = slot * 4;
            const growEnd = this._timing[base + 1];
            if (now < growEnd) {
                this._timing[base + 2] = Math.min(this._timing[base + 2], growEnd);
                this._timing[base + 3] = Math.min(this._timing[base + 3], growEnd + this._dieDuration[slot]);
            } else if (this._timing[base + 2] > now) {
                this._timing[base + 2] = now;
                this._timing[base + 3] = Math.min(this._timing[base + 3], now + this._dieDuration[slot]);
            }
        }
    }

    /** Розы за despawn_radius начинают увядать сейчас; ещё не проросшие — просто снимаются. */
    private _despawnFar(now: number) {
        const radius = this.config.spawn.despawn_radius;
        const radiusSq = radius * radius;
        const ax = this._anchorField.x;
        const az = this._anchorField.y;
        for (let slot = 0; slot < this._capacity; slot++) {
            if (!this._alive[slot] || !this._ambient[slot]) continue;
            const dx = this._field[slot * 2] - ax;
            const dz = this._field[slot * 2 + 1] - az;
            if (dx * dx + dz * dz <= radiusSq) continue;
            const base = slot * 4;
            if (this._timing[base] > now) {
                this._releaseSlot(slot);
                continue;
            }
            if (this._timing[base + 2] > now) {
                this._timing[base + 2] = now;
                this._timing[base + 3] = now + this._dieDuration[slot];
            }
        }
    }

    private _spawnAmbient(now: number) {
        const spawn = this.config.spawn;
        if (this._ambientCount >= spawn.target_count || this._freeSlots.length === 0) return;
        const rMin = spawn.radius.min;
        const rMax = Math.max(rMin + 0.01, spawn.radius.max);
        const spacingSq = spawn.min_spacing * spawn.min_spacing;
        const ax = this._anchorField.x;
        const az = this._anchorField.y;
        for (let i = 0; i < spawn.spawn_batch; i++) {
            if (this._ambientCount >= spawn.target_count || this._freeSlots.length === 0) break;
            const angle = this._random() * Math.PI * 2;
            // Равномерно по площади кольца.
            const r = Math.sqrt(mixNumber(rMin * rMin, rMax * rMax, this._random()));
            const fx = ax + Math.cos(angle) * r;
            const fz = az + Math.sin(angle) * r;
            if (!this._world.isFieldRenderResident(fx, fz)) continue;
            if (this._world.sampleSpawnMask(fx, fz) < spawn.mask_threshold) continue;
            if (spacingSq > 0 && this._isTooClose(fx, fz, spacingSq)) continue;
            this._activateSlot(fx, fz, now, true);
        }
    }

    private _isTooClose(fx: number, fz: number, spacingSq: number) {
        for (let slot = 0; slot < this._capacity; slot++) {
            if (!this._alive[slot]) continue;
            const dx = this._field[slot * 2] - fx;
            const dz = this._field[slot * 2 + 1] - fz;
            if (dx * dx + dz * dz < spacingSq) return true;
        }
        return false;
    }

    /** Alive + active chunk + optimizationCamera frustum → compact High/Low buffers. */
    private _compactSubmission(camera: Camera | null) {
        const state = this.runtimeState;
        state.resident = 0;
        state.chunk_culled = 0;
        state.frustum_culled = 0;

        const highEntry = this._vatMeshes.find((entry) => entry.level === "high") ?? null;
        const lowEntry = this._vatMeshes.find((entry) => entry.level === "low") ?? null;
        let highCount = 0;
        let lowCount = 0;
        const rose = this.config.rose;
        const useFrustum = camera != null && rose.frustum_cull;
        if (camera) this._optimizationCameraWorld.setFromMatrixPosition(camera.matrixWorld);
        if (useFrustum && camera) {
            this._projectionScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            this._frustum.setFromProjectionMatrix(this._projectionScreen);
        }
        const height = Math.max(0.05, rose.size.min, rose.size.max);
        const swayReach = this.config.motion.wind_enabled ? Math.abs(rose.sway) : 0;
        const pushReach = this.config.motion.contact_enabled
            ? Math.abs(rose.push_amount) * 0.2 * Math.sqrt(1 + rose.push_down * rose.push_down)
            : 0;
        // Высота, наклон, ветер и contact-push входят в одну conservative sphere.
        const boundsRadius = height + swayReach + pushReach + 0.15;
        const splitSq = rose.lod_distance * rose.lod_distance;

        for (let slot = 0; slot < this._capacity; slot++) {
            if (!this._alive[slot]) continue;
            const fx = this._field[slot * 2];
            const fz = this._field[slot * 2 + 1];
            if (!this._world.isFieldRenderResident(fx, fz)) {
                state.chunk_culled++;
                continue;
            }
            state.resident++;

            const needsWorldPosition = camera != null && (useFrustum || rose.mesh === "auto");
            if (needsWorldPosition) {
                this._world.fieldToWorldPosition(fx, fz, 0, this._scratchWorld);
                this._scratchWorld.y = this._world.sampleHeightWorld(this._scratchWorld);
            }
            if (useFrustum) {
                this._roseBounds.center.copy(this._scratchWorld);
                this._roseBounds.center.y += height * 0.5;
                this._roseBounds.radius = boundsRadius;
                if (!this._frustum.intersectsSphere(this._roseBounds)) {
                    state.frustum_culled++;
                    continue;
                }
            }

            const level: RosesVatMeshLevel = rose.mesh === "auto"
                ? (!camera || this._optimizationCameraWorld.distanceToSquared(this._scratchWorld) < splitSq ? "high" : "low")
                : rose.mesh;
            const entry = level === "high" ? highEntry : lowEntry;
            if (!entry) continue;
            const write = level === "high" ? highCount++ : lowCount++;
            this._writeCompactedInstance(entry, write, slot);
        }

        this._finishCompactedEntry(highEntry, highCount);
        this._finishCompactedEntry(lowEntry, lowCount);
    }

    private _writeCompactedInstance(entry: RosesVatMeshEntry, write: number, slot: number) {
        entry.fieldData[write * 2] = this._field[slot * 2];
        entry.fieldData[write * 2 + 1] = this._field[slot * 2 + 1];
        entry.seedData[write] = this._seed[slot];
        const source = slot * 4;
        const target = write * 4;
        entry.timingData[target] = this._timing[source];
        entry.timingData[target + 1] = this._timing[source + 1];
        entry.timingData[target + 2] = this._timing[source + 2];
        entry.timingData[target + 3] = this._timing[source + 3];
    }

    private _finishCompactedEntry(entry: RosesVatMeshEntry | null, count: number) {
        if (!entry) return;
        entry.geometry.instanceCount = count;
        entry.mesh.visible = count > 0;
        if (count <= 0) return;
        this._markInstanceRange(entry.fieldAttribute, count * 2);
        this._markInstanceRange(entry.seedAttribute, count);
        this._markInstanceRange(entry.timingAttribute, count * 4);
    }

    private _markInstanceRange(attribute: InstancedBufferAttribute, floatCount: number) {
        const ranged = attribute as any;
        if (typeof ranged.clearUpdateRanges === "function" && typeof ranged.addUpdateRange === "function") {
            ranged.clearUpdateRanges();
            ranged.addUpdateRange(0, floatCount);
        }
        attribute.needsUpdate = true;
    }

    private _updateWind(dt: number) {
        const motion = this.config.motion;
        let directionDeg = motion.local_direction_deg;
        let speed = motion.local_speed;
        let source = "local";
        if (motion.wind_source === "world"
            && this._wind.available
            && this._wind.resolveWind(motion.local_direction_deg, motion.local_speed, this._anchorWorld, this._windState)) {
            directionDeg = this._windState.directionDeg;
            speed = this._windState.speed;
            source = "world";
        }
        if (!motion.wind_enabled) {
            speed = 0;
            source = "off";
        }
        const targetRad = directionDeg * degToRad;
        const targetLoad = Math.max(0, Math.min(1, speed / Math.max(0.05, motion.wind_full_speed)));
        if (!this._windInitialized) {
            this._windDirRad = targetRad;
            this._windLoad = targetLoad;
            this._windInitialized = true;
        } else {
            const k = 1 - Math.exp(-dt / WIND_SMOOTHING_S);
            let delta = (targetRad - this._windDirRad) % (Math.PI * 2);
            if (delta > Math.PI) delta -= Math.PI * 2;
            if (delta < -Math.PI) delta += Math.PI * 2;
            this._windDirRad += delta * k;
            this._windLoad = mixNumber(this._windLoad, targetLoad, k);
        }
        const u = this._uniforms;
        u.uRoseWindDir.value.set(Math.cos(this._windDirRad), Math.sin(this._windDirRad));
        u.uRoseWindLoad.value = this._windLoad;
        this.runtimeState.wind_source = source;
    }

    private _updateContact() {
        const motion = this.config.motion;
        const u = this._uniforms;
        const active = motion.contact_enabled
            && this._contact.available
            && this._contact.readContact(this._contactState);
        u.uRoseContactEnabled.value = active ? 1 : 0;
        if (active) {
            // Как в False Earth: толчок — гладкая функция расстояния до героя;
            // позиция и сила сглаживаются по времени, чтобы розы не дёргались.
            const targetStrength = Math.max(0, Math.min(1, this._contactState.strength));
            if (!this._contactSmoothed) {
                this._contactSmoothPos.copy(this._contactState.position);
                this._contactSmoothStrength = targetStrength;
                this._contactSmoothed = true;
            } else {
                const k = 1 - Math.exp(-this._lastDt / 0.12);
                this._contactSmoothPos.lerp(this._contactState.position, k);
                this._contactSmoothStrength += (targetStrength - this._contactSmoothStrength) * k;
            }
            u.uRoseContactPos.value.copy(this._contactSmoothPos);
            u.uRoseContactRadius.value = Math.max(0.01, this._contactState.radius * motion.contact_radius_scale);
            u.uRoseContactStrength.value = this._contactSmoothStrength;
            this.runtimeState.contact_source = "active";
        } else {
            this.runtimeState.contact_source = !motion.contact_enabled
                ? "off"
                : this._contact.available ? "idle" : (this._contact.unavailableReason ?? "none");
        }
    }

    private _updateLight() {
        const color = this.config.color;
        const u = this._uniforms;
        let source = "manual";
        let hasWorld = false;
        if (color.light_source === "world" && this._light.available && this._light.getSunDirectionWorld(this._lightDir)
            && this._lightDir.lengthSq() > 1e-8) {
            hasWorld = true;
            source = "world";
        }
        if (!hasWorld) {
            const az = color.light_azimuth_deg * degToRad;
            const el = color.light_elevation_deg * degToRad;
            this._lightDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
            if (color.light_source === "world") {
                source = `manual · ${this._light.available ? "провайдер без направления" : (this._light.unavailableReason ?? "нет провайдера")}`;
            }
        }
        u.uRoseLightDir.value.copy(this._lightDir).normalize();
        if (hasWorld && this._light.getSunColor(this._lightColor)) {
            (u.uRoseLightColor.value as Color).copy(this._lightColor);
        } else {
            (u.uRoseLightColor.value as Color).set(color.light_color);
        }
        this.runtimeState.light_source = source;
    }

    private _updateRuntimeState() {
        const state = this.runtimeState;
        state.alive = this._aliveCount;
        state.ambient = this._ambientCount;
        state.capacity = this._capacity;
        state.world_source = this._world.available ? "world field" : (this._world.unavailableReason ?? "static plane");
        state.high_submitted = 0;
        state.low_submitted = 0;
        state.submitted_instances = 0;
        state.draw_calls = 0;
        state.candidate_triangles = 0;
        for (const entry of this._vatMeshes) {
            const instances = entry.mesh.visible ? entry.geometry.instanceCount : 0;
            if (instances <= 0) continue;
            const index = entry.lod.geometry.getIndex();
            if (entry.level === "high") state.high_submitted = instances;
            else state.low_submitted = instances;
            state.submitted_instances += instances;
            state.draw_calls++;
            if (index) state.candidate_triangles += (index.count / 3) * instances;
        }
    }
}
