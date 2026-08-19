import {
    Color,
    DynamicDrawUsage,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    Vector2,
    Vector3,
    type BufferGeometry,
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
import { createRoseGeometry } from "./RosesGeometry";
import { applyRosesStaticUniforms, applyRosesVatUniforms, createRosesMaterial, createRosesVatMaterial } from "./RosesMaterial";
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
    world_source: string;
    wind_source: string;
    contact_source: string;
    light_source: string;
    last_burst: number;
    triangles: number;
    /** Рост от касания травы: состояние порта травы и число burst-ов. */
    grass_source: string;
    contact_bursts: number;
    /** Источник геометрии: procedural / VAT False Earth (loading / ready / error). */
    source: string;
};

const ROSES_SURFACE_DEMAND_ID = "roses";
const WIND_SMOOTHING_S = 0.35;
const degToRad = Math.PI / 180;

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
 * Roses — owner роз среди травы. Один instanced draw на весь пул; lifecycle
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

    private readonly _baseGeometry: BufferGeometry;
    private readonly _material: RawShaderMaterial;
    private _geometry: InstancedBufferGeometry | null = null;
    private _mesh: Mesh | null = null;

    // VAT-розы False Earth: два LOD-меша делят instance-атрибуты пула.
    private _vatAssets: RosesVatAssets | null = null;
    private _vatLoading = false;
    private _vatError: string | null = null;
    private _vatMeshes: Array<{ mesh: Mesh; material: RawShaderMaterial; geometry: InstancedBufferGeometry; lod: RosesVatLodAssets }> = [];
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
    private _fieldAttribute: InstancedBufferAttribute | null = null;
    private _seedAttribute: InstancedBufferAttribute | null = null;
    private _timingAttribute: InstancedBufferAttribute | null = null;
    private _attributesDirty = false;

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
            world_source: "static plane",
            wind_source: "local",
            contact_source: "none",
            light_source: "manual",
            last_burst: 0,
            triangles: 0,
            grass_source: "нет порта",
            contact_bursts: 0,
            source: "procedural",
        };
        this._baseGeometry = createRoseGeometry();
        this._material = createRosesMaterial(this.config);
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
        applyRosesStaticUniforms(this._material, this.config);
        this.visible = this.config.enabled;
        this._syncSourceVisibility();
        for (const entry of this._vatMeshes) applyRosesVatUniforms(entry.material, this.config, this._vatAssets?.maxHeightUnits ?? 1);
        this._syncSurfaceDemand();
    }

    /** Какой источник рисуется: процедурный меш или VAT-меши (когда ассеты загружены). */
    private _syncSourceVisibility() {
        const enabled = this.config.enabled;
        const useVat = this.config.source === "false_earth_vat";
        if (useVat && enabled && !this._vatAssets && !this._vatLoading && !this._vatError) this._startVatLoad();
        const vatReady = useVat && this._vatMeshes.length > 0;
        if (this._mesh) this._mesh.visible = enabled && !vatReady;
        for (const entry of this._vatMeshes) entry.mesh.visible = enabled && useVat;
        this.runtimeState.source = !useVat
            ? "procedural"
            : this._vatError
                ? `VAT · ошибка: ${this._vatError}`
                : vatReady ? "VAT False Earth" : "VAT · загрузка…";
    }

    private _startVatLoad() {
        this._vatLoading = true;
        loadRosesVatAssets().then((assets) => {
            this._vatAssets = assets;
            this._vatLoading = false;
            this._buildVatMeshes();
            this._syncSourceVisibility();
        }).catch((error) => {
            this._vatLoading = false;
            this._vatError = error instanceof Error ? error.message : String(error);
            console.warn("[Roses] VAT assets load failed", error);
            this._syncSourceVisibility();
        });
    }

    /** Два LOD-меша поверх тех же instance-атрибутов пула (пересобираются с пулом). */
    private _buildVatMeshes() {
        this._disposeVatMeshes();
        const assets = this._vatAssets;
        if (!assets || !this._fieldAttribute || !this._seedAttribute || !this._timingAttribute) return;
        const lods: Array<[RosesVatLodAssets, string]> = [[assets.high, "high"], [assets.low, "low"]];
        for (const [lod, label] of lods) {
            const geometry = new InstancedBufferGeometry();
            geometry.setIndex(lod.geometry.getIndex());
            for (const name of Object.keys(lod.geometry.attributes)) {
                geometry.setAttribute(name, lod.geometry.getAttribute(name));
            }
            geometry.setAttribute("iField", this._fieldAttribute);
            geometry.setAttribute("iSeed", this._seedAttribute);
            geometry.setAttribute("iTiming", this._timingAttribute);
            geometry.instanceCount = this._capacity;
            const material = createRosesVatMaterial(this._material, {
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
            this._vatMeshes.push({ mesh, material, geometry, lod });
        }
    }

    private _disposeVatMeshes() {
        for (const entry of this._vatMeshes) {
            this.remove(entry.mesh);
            entry.geometry.dispose();
            entry.material.dispose();
        }
        this._vatMeshes = [];
    }

    /** LOD-полосы по дистанции до камеры (`vat.mesh` = auto/high/low). */
    private _syncVatLod() {
        if (this._vatMeshes.length < 2) return;
        const v = this.config.vat;
        const split = Math.max(0, v.lod_distance);
        const high = this._vatMeshes[0].material.uniforms.uVatLodBand.value as Vector2;
        const low = this._vatMeshes[1].material.uniforms.uVatLodBand.value as Vector2;
        if (v.mesh === "high") {
            high.set(0, 1e9);
            low.set(1e9, 1e9);
        } else if (v.mesh === "low") {
            high.set(1e9, 1e9);
            low.set(0, 1e9);
        } else {
            high.set(0, split);
            low.set(split, 1e9);
        }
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
        this._attributesDirty = true;
    }

    // ------------------------------------------------------------------
    // Frame update
    // ------------------------------------------------------------------

    /**
     * @param delta   секунды кадра;
     * @param elapsed непрерывные секунды приложения (общая шкала фаз роз).
     */
    update(delta: number, elapsed: number) {
        this._elapsed = elapsed;
        const enabled = this.config.enabled;
        this.visible = enabled;
        this._syncSourceVisibility();
        if (!enabled || !this._mesh) {
            this._updateRuntimeState();
            return;
        }
        this._syncVatLod();
        const dt = Math.max(0, Math.min(0.1, delta));
        this._lastDt = dt;
        const world = this._world;
        world.bindMaterialUniforms(this._material);
        world.fieldToWorldPosition(0, 0, 0, this._fieldOrigin);
        world.getAnchorPosition(this._anchorWorld);
        world.worldToFieldPosition(this._anchorWorld, this._anchorField);

        const u = this._material.uniforms;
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
            this._despawnFar(elapsed);
            if (this.config.spawn.ambient_enabled) this._spawnAmbient(elapsed);
        }
        if (this._attributesDirty) this._uploadAttributes();
        this._updateRuntimeState();
    }

    dispose() {
        this._syncSurfaceDemand(false);
        this._disposeVatMeshes();
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh = null;
        }
        this._geometry?.dispose();
        this._geometry = null;
        this._baseGeometry.dispose();
        this._material.dispose();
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
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh = null;
        }
        this._geometry?.dispose();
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

        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(this._baseGeometry.getIndex());
        for (const name of Object.keys(this._baseGeometry.attributes)) {
            geometry.setAttribute(name, this._baseGeometry.getAttribute(name));
        }
        this._fieldAttribute = new InstancedBufferAttribute(this._field, 2);
        this._seedAttribute = new InstancedBufferAttribute(this._seed, 1);
        this._timingAttribute = new InstancedBufferAttribute(this._timing, 4);
        this._fieldAttribute.setUsage(DynamicDrawUsage);
        this._seedAttribute.setUsage(DynamicDrawUsage);
        this._timingAttribute.setUsage(DynamicDrawUsage);
        geometry.setAttribute("iField", this._fieldAttribute);
        geometry.setAttribute("iSeed", this._seedAttribute);
        geometry.setAttribute("iTiming", this._timingAttribute);
        geometry.instanceCount = capacity;
        this._geometry = geometry;

        const mesh = new Mesh(geometry, this._material);
        mesh.name = "Roses:Pool";
        // Розы разбросаны вокруг якоря; один draw без per-instance culling.
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.visible = this.config.enabled;
        this.add(mesh);
        this._mesh = mesh;
        this._attributesDirty = true;
        this.runtimeState.capacity = capacity;
        if (this._vatAssets) this._buildVatMeshes();
        this._syncSourceVisibility();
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
        this._attributesDirty = true;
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
        this._attributesDirty = true;
    }

    private _freeDeadSlots(now: number) {
        for (let slot = 0; slot < this._capacity; slot++) {
            if (this._alive[slot] && now >= this._timing[slot * 4 + 3]) this._releaseSlot(slot);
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
                this._attributesDirty = true;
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

    private _uploadAttributes() {
        this._attributesDirty = false;
        if (this._fieldAttribute) this._fieldAttribute.needsUpdate = true;
        if (this._seedAttribute) this._seedAttribute.needsUpdate = true;
        if (this._timingAttribute) this._timingAttribute.needsUpdate = true;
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
        const u = this._material.uniforms;
        u.uRoseWindDir.value.set(Math.cos(this._windDirRad), Math.sin(this._windDirRad));
        u.uRoseWindLoad.value = this._windLoad;
        this.runtimeState.wind_source = source;
    }

    private _updateContact() {
        const motion = this.config.motion;
        const u = this._material.uniforms;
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
        const u = this._material.uniforms;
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
        const useVat = this.config.source === "false_earth_vat" && this._vatMeshes.length > 0;
        const index = useVat ? this._vatMeshes[0].lod.geometry.getIndex() : this._baseGeometry.getIndex();
        state.triangles = this.config.enabled && index ? (index.count / 3) * this._aliveCount : 0;
    }
}
