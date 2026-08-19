import {
    Box3,
    BufferAttribute,
    Camera,
    DynamicDrawUsage,
    Frustum,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Matrix4,
    Vector2,
    Vector3,
} from "three";

import { evalCurve } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import {
    advanceChunkPresence,
    canReleaseChunkPresence,
    createChunkPresence,
    getChunkPresencePhase,
    raiseChunkPresence,
    retargetChunkPresence,
    type ChunkPresenceState,
} from "../WorldField/ChunkPresenceLifecycle";
import { WATER_RADIUS_TILES_MAX, type WaterStreamFadeConfig } from "./WaterConfig";
import type { WaterWorldContext } from "./WaterContext";

/**
 * Сетка тайлов воды: одна instanced-геометрия тайла (unit-квадрат XZ ∈ [0,1]²)
 * и одно плоское дальнее кольцо. Тайлы живут в canonical data-field XZ на
 * canonical решётке WorldField вокруг production focus. У каждого record
 * стабильный `(chunkX, chunkZ)` и reversible presence: incoming/outgoing чанки
 * сосуществуют в одном instance draw до завершения перехода. Каждый кадр
 * видимый набор компактуется в `iTile = (fieldX, fieldZ, size, kind)` и
 * `iPresence`.
 *
 * Отсечение (`Water.update`, единственная optimizationCamera кадра):
 *  1. coverage — CPU-кэш максимума `1 − Ground Height Mask`; без маски fallback
 *     использует минимум высоты рельефа относительно level + amplitude + margin;
 *  2. frustum — AABB тайла против шести плоскостей optimizationCamera.
 * Кэш покрытия — плотное кольцо M×M без аллокаций; выборки идут в бюджете
 * samples_per_frame от центра наружу, неизвестный тайл считается видимым.
 */

const CACHE_SIDE = WATER_RADIUS_TILES_MAX * 2 + 4;
const FAR_RINGS = [1, 1.5, 2.5, 4.5, 8, 14, 24, 40, 70, 120];
const MAX_WINDOW_SIDE = WATER_RADIUS_TILES_MAX * 2 + 1;
const MAX_STEADY_TILES = MAX_WINDOW_SIDE * MAX_WINDOW_SIDE;
const MAX_TRANSITION_TILES = MAX_WINDOW_SIDE * 2;
const MAX_TILE_INSTANCES = MAX_STEADY_TILES + MAX_TRANSITION_TILES;

type WaterTileEntry = {
    key: string;
    chunkX: number;
    chunkZ: number;
    retained: boolean;
    presence: ChunkPresenceState;
    fade: number;
    streamAge: number;
    streamStartRadius: number;
    streamDepthBaseK: number;
    streamTimeK: number;
    streamDepthK: number;
    retireOrder: number;
};

export type WaterCullStats = {
    total: number;
    visible: number;
    frustumCulled: number;
    coverageCulled: number;
    /** Тайлы без известной высоты (рисуются консервативно). */
    pending: number;
    /** Тайлы, скрытые coverage, но попадающие в frustum (для D). */
    culledInView: number;
    samplesThisFrame: number;
    triangles: number;
    entering: number;
    retiring: number;
    presenceMin: number;
};

export type WaterCullInput = {
    camera: Camera | null;
    coverage: boolean;
    /** Ground Height Mask включена: coverage следует из 1 - canonical ground mask. */
    groundMask: boolean;
    level: number;
    /** Запас по Y вверх/вниз (амплитуда волн + след), world units. */
    yPad: number;
    /** Горизонтальный дрейф Gerstner для расширения AABB, world units. */
    drift: number;
    coverageMargin: number;
    /** Собирать список coverage-culled-in-view тайлов (только при D). */
    collectDebug: boolean;
};

export class WaterTileGrid {
    readonly tileGeometry = new InstancedBufferGeometry();
    readonly farGeometry = new InstancedBufferGeometry();
    readonly stats: WaterCullStats = {
        total: 0,
        visible: 0,
        frustumCulled: 0,
        coverageCulled: 0,
        pending: 0,
        culledInView: 0,
        samplesThisFrame: 0,
        triangles: 0,
        entering: 0,
        retiring: 0,
        presenceMin: 1,
    };

    /** Снапнутый canonical focus cell и якорь в field units. */
    centerTx = 0;
    centerTz = 0;
    readonly anchorField = new Vector2();
    tileSize = 5;
    radiusTiles = 8;
    quads = 16;
    farEnabled = true;
    /** Внутренняя полуширина дальнего кольца = (radiusTiles + 0.5)·tileSize. */
    farInner = 40;

    /** Данные для D: origins coverage-culled тайлов в frustum (fieldX, fieldZ пары). */
    readonly debugCulledOrigins = new Float32Array(MAX_TILE_INSTANCES * 2);
    debugCulledCount = 0;

    private _tileAttribute: InstancedBufferAttribute;
    private _tileData: Float32Array;
    private _presenceAttribute: InstancedBufferAttribute;
    private _presenceData: Float32Array;
    private _farAttribute: InstancedBufferAttribute;
    private _farData: Float32Array;
    private _farPresenceAttribute: InstancedBufferAttribute;
    private _farPresenceData: Float32Array;
    private _tileGeometryKey = "";
    private _farGeometryKey = "";
    private _tileTriangles = 0;
    private _farTriangles = 0;
    private readonly _entries: WaterTileEntry[] = [];
    private readonly _entryByKey = new Map<string, WaterTileEntry>();
    private _layoutInitialized = false;
    private _retireSequence = 0;

    // Кэш покрытия: плотное кольцо CACHE_SIDE² по (tx mod M, tz mod M).
    private readonly _cacheTx = new Int32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheTz = new Int32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheMin = new Float32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheWaterMax = new Float32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheAt = new Float32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheKnown = new Uint8Array(CACHE_SIDE * CACHE_SIDE);
    private _cacheRevision: string | number = 0;
    private _cacheGeneration = 1;
    private readonly _cacheGen = new Uint32Array(CACHE_SIDE * CACHE_SIDE);

    // Порядок обхода от центра наружу (offsets по Чебышёву), для текущего радиуса.
    private _order = new Int16Array(0);
    private _orderRadius = -1;

    private readonly _frustum = new Frustum();
    private readonly _projScreen = new Matrix4();
    private readonly _box = new Box3();

    constructor() {
        this._tileData = new Float32Array(MAX_TILE_INSTANCES * 4);
        this._tileAttribute = new InstancedBufferAttribute(this._tileData, 4);
        this._tileAttribute.setUsage(DynamicDrawUsage);
        this._presenceData = new Float32Array(MAX_TILE_INSTANCES);
        this._presenceAttribute = new InstancedBufferAttribute(this._presenceData, 1);
        this._presenceAttribute.setUsage(DynamicDrawUsage);
        this._farData = new Float32Array(4);
        this._farAttribute = new InstancedBufferAttribute(this._farData, 4);
        this._farAttribute.setUsage(DynamicDrawUsage);
        this._farPresenceData = new Float32Array([1]);
        this._farPresenceAttribute = new InstancedBufferAttribute(this._farPresenceData, 1);
        this._farPresenceAttribute.setUsage(DynamicDrawUsage);
        this.tileGeometry.setAttribute("iTile", this._tileAttribute);
        this.tileGeometry.setAttribute("iPresence", this._presenceAttribute);
        this.tileGeometry.instanceCount = 0;
        this.farGeometry.setAttribute("iTile", this._farAttribute);
        this.farGeometry.setAttribute("iPresence", this._farPresenceAttribute);
        this.farGeometry.instanceCount = 0;
        this.rebuildTileGeometry(16);
        this.rebuildFarGeometry(48, 15);
    }

    dispose() {
        this.tileGeometry.dispose();
        this.farGeometry.dispose();
    }

    // ------------------------------------------------------------------
    // Geometry
    // ------------------------------------------------------------------

    /** Unit-квадрат XZ ∈ [0,1]² из quads² квадов; пересоздаётся только при смене quads. */
    rebuildTileGeometry(quads: number) {
        const q = Math.max(1, Math.round(quads));
        const key = String(q);
        if (key === this._tileGeometryKey) return;
        this._tileGeometryKey = key;
        this.quads = q;
        const side = q + 1;
        const positions = new Float32Array(side * side * 3);
        for (let z = 0; z < side; z++) {
            for (let x = 0; x < side; x++) {
                const o = (z * side + x) * 3;
                positions[o] = x / q;
                positions[o + 1] = 0;
                positions[o + 2] = z / q;
            }
        }
        const indices = new Uint32Array(q * q * 6);
        let n = 0;
        for (let z = 0; z < q; z++) {
            for (let x = 0; x < q; x++) {
                const a = z * side + x;
                const b = a + 1;
                const c = a + side;
                const d = c + 1;
                indices[n++] = a; indices[n++] = c; indices[n++] = b;
                indices[n++] = b; indices[n++] = c; indices[n++] = d;
            }
        }
        this.tileGeometry.deleteAttribute("position");
        this.tileGeometry.setAttribute("position", new BufferAttribute(positions, 3));
        this.tileGeometry.setIndex(new BufferAttribute(indices, 1));
        this._tileTriangles = q * q * 2;
    }

    /**
     * Дальнее квадратное кольцо: внутренний край ровно ±1 (совпадает с границей
     * сетки после умножения на farInner), кольца наружу с ростом шага до kOut.
     */
    rebuildFarGeometry(quadsPerSide: number, kOut: number) {
        const q = Math.max(1, Math.round(quadsPerSide));
        const outer = Math.max(1.05, kOut);
        const key = `${q}|${outer.toFixed(3)}`;
        if (key === this._farGeometryKey) return;
        this._farGeometryKey = key;
        const rings: number[] = [];
        for (const r of FAR_RINGS) {
            if (r >= outer) break;
            rings.push(r);
        }
        rings.push(outer);
        const perimeter = q * 4;
        const positions = new Float32Array(perimeter * rings.length * 3);
        // Точка периметра единичного квадрата по параметру t ∈ [0, perimeter).
        const edgePoint = (t: number, out: Vector2) => {
            const side = Math.floor(t / q);
            const f = (t - side * q) / q;
            if (side === 0) return out.set(-1 + 2 * f, -1);
            if (side === 1) return out.set(1, -1 + 2 * f);
            if (side === 2) return out.set(1 - 2 * f, 1);
            return out.set(-1, 1 - 2 * f);
        };
        const p = new Vector2();
        for (let r = 0; r < rings.length; r++) {
            for (let t = 0; t < perimeter; t++) {
                edgePoint(t, p);
                const o = (r * perimeter + t) * 3;
                positions[o] = p.x * rings[r];
                positions[o + 1] = 0;
                positions[o + 2] = p.y * rings[r];
            }
        }
        const indices = new Uint32Array((rings.length - 1) * perimeter * 6);
        let n = 0;
        for (let r = 0; r < rings.length - 1; r++) {
            for (let t = 0; t < perimeter; t++) {
                const t1 = (t + 1) % perimeter;
                const a = r * perimeter + t;
                const b = r * perimeter + t1;
                const c = (r + 1) * perimeter + t;
                const d = (r + 1) * perimeter + t1;
                indices[n++] = a; indices[n++] = c; indices[n++] = b;
                indices[n++] = b; indices[n++] = c; indices[n++] = d;
            }
        }
        this.farGeometry.deleteAttribute("position");
        this.farGeometry.setAttribute("position", new BufferAttribute(positions, 3));
        this.farGeometry.setIndex(new BufferAttribute(indices, 1));
        this._farTriangles = (rings.length - 1) * perimeter * 2;
    }

    // ------------------------------------------------------------------
    // Layout
    // ------------------------------------------------------------------

    /**
     * Обновляет canonical `(2R+1)²` окно. Обычный сдвиг на соседнюю focus cell
     * сохраняет пересечение и ретаргетит только входящий/уходящий периметр.
     * Смена topology или скачок дальше одной клетки выполняет immediate reset:
     * длинный телепорт не оставляет полосу временных records через весь мир.
     */
    setLayout(
        anchorField: Vector2,
        tileSize: number,
        radiusTiles: number,
        farEnabled: boolean,
        streamFade: WaterStreamFadeConfig,
        delta: number,
    ) {
        const size = Math.max(0.1, tileSize);
        const radius = Math.max(1, Math.min(WATER_RADIUS_TILES_MAX, Math.round(radiusTiles)));
        const nextCenterTx = Math.round(anchorField.x / size);
        const nextCenterTz = Math.round(anchorField.y / size);
        const topologyChanged = size !== this.tileSize || radius !== this.radiusTiles;
        const centerDx = nextCenterTx - this.centerTx;
        const centerDz = nextCenterTz - this.centerTz;
        const centerChanged = centerDx !== 0 || centerDz !== 0;
        const immediate = !this._layoutInitialized
            || topologyChanged
            || Math.abs(centerDx) > 1
            || Math.abs(centerDz) > 1;
        if (topologyChanged) {
            // Смена решётки делает адреса кэша несопоставимыми.
            this.invalidateCoverage();
        }
        this.tileSize = size;
        this.radiusTiles = radius;
        this.farEnabled = farEnabled;
        this.farInner = (radius + 0.5) * size;
        this.anchorField.copy(anchorField);
        this.centerTx = nextCenterTx;
        this.centerTz = nextCenterTz;
        this.stats.total = (radius * 2 + 1) ** 2;
        this._ensureOrder(radius);
        if (immediate) {
            this._resetEntries();
        } else if (centerChanged) {
            this._syncEntries(false);
        }
        this._layoutInitialized = true;
        this._updateTransitions(streamFade, Math.max(0, Math.min(0.1, delta)));
    }

    /** Ширина полосы затухания волн: end = R − size/2 (граница сетки), start = end − fade. */
    getWaveFadeRange(fadeWidth: number, out: Vector2) {
        const end = Math.max(0.01, this.farInner - this.tileSize * 0.5 - 0.01);
        const start = Math.max(0, end - Math.max(0, fadeWidth));
        return out.set(start, end);
    }

    private _resetEntries() {
        this._entries.length = 0;
        this._entryByKey.clear();
        this._syncEntries(true);
    }

    private _syncEntries(immediateNew: boolean) {
        for (const entry of this._entries) entry.retained = false;
        const radius = this.radiusTiles;
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const chunkX = this.centerTx + x;
                const chunkZ = this.centerTz + z;
                const key = `${chunkX}|${chunkZ}`;
                const existing = this._entryByKey.get(key);
                if (existing) {
                    existing.retained = true;
                    this._retargetEntry(existing, 1);
                    continue;
                }
                const initial = immediateNew ? 1 : 0;
                const centerX = this.anchorField.x / this.tileSize;
                const centerZ = this.anchorField.y / this.tileSize;
                const entry: WaterTileEntry = {
                    key,
                    chunkX,
                    chunkZ,
                    retained: true,
                    presence: createChunkPresence(initial),
                    fade: initial,
                    streamAge: immediateNew ? Number.POSITIVE_INFINITY : 0,
                    streamStartRadius: Math.max(Math.abs(chunkX - centerX), Math.abs(chunkZ - centerZ)),
                    streamDepthBaseK: initial,
                    streamTimeK: initial,
                    streamDepthK: initial,
                    retireOrder: 0,
                };
                this._entries.push(entry);
                this._entryByKey.set(key, entry);
            }
        }
        for (const entry of this._entries) {
            if (!entry.retained) this._retargetEntry(entry, 0);
        }
        this._enforceTransitionReserve();
    }

    private _retargetEntry(entry: WaterTileEntry, target: 0 | 1) {
        const previous = entry.presence.target;
        retargetChunkPresence(entry.presence, target);
        if (previous === target) return;
        if (target === 0) {
            entry.retireOrder = ++this._retireSequence;
            return;
        }
        const current = entry.presence.linearPresence;
        const centerX = this.anchorField.x / this.tileSize;
        const centerZ = this.anchorField.y / this.tileSize;
        entry.streamAge = 0;
        entry.streamTimeK = current;
        entry.streamDepthK = current;
        entry.streamDepthBaseK = current;
        entry.streamStartRadius = Math.max(Math.abs(entry.chunkX - centerX), Math.abs(entry.chunkZ - centerZ));
    }

    private _updateTransitions(config: WaterStreamFadeConfig, delta: number) {
        const duration = Math.max(0, Number(config.time) || 0);
        const depthChunks = Math.max(0, Number(config.depth_ch) || 0);
        const centerX = this.anchorField.x / this.tileSize;
        const centerZ = this.anchorField.y / this.tileSize;
        let entering = 0;
        let retiring = 0;
        let presenceMin = 1;
        for (let index = this._entries.length - 1; index >= 0; index--) {
            const entry = this._entries[index];
            if (entry.presence.target === 1 && entry.presence.linearPresence < 0.9999) {
                entry.streamAge += delta;
                entry.streamTimeK = duration <= 0
                    ? 1
                    : Math.min(1, Math.max(entry.streamTimeK, entry.presence.linearPresence) + delta / duration);
                const radius = Math.max(Math.abs(entry.chunkX - centerX), Math.abs(entry.chunkZ - centerZ));
                const travelledInward = Math.max(0, entry.streamStartRadius - radius);
                const depthK = depthChunks <= 0
                    ? 1
                    : Math.min(1, entry.streamDepthBaseK + travelledInward / depthChunks);
                entry.streamDepthK = Math.max(entry.streamDepthK, depthK);
                const linearK = config.mode === "time"
                    ? entry.streamTimeK
                    : config.mode === "depth"
                        ? entry.streamDepthK
                        : Math.max(entry.streamTimeK, entry.streamDepthK);
                raiseChunkPresence(entry.presence, linearK);
                entry.fade = evalCurve(config.curve, entry.presence.linearPresence);
            } else if (entry.presence.target === 0 && entry.presence.linearPresence > 0) {
                advanceChunkPresence(entry.presence, duration <= 0 ? 1 : delta / duration);
                entry.fade = evalCurve(config.curve, entry.presence.linearPresence);
            }
            if (canReleaseChunkPresence(entry.presence, entry.retained)) {
                this._removeEntry(index);
                continue;
            }
            const phase = getChunkPresencePhase(entry.presence);
            if (phase === "entering") entering++;
            if (phase === "retiring") retiring++;
            if (phase === "entering" || phase === "retiring") presenceMin = Math.min(presenceMin, entry.fade);
        }
        this.stats.entering = entering;
        this.stats.retiring = retiring;
        this.stats.presenceMin = entering + retiring > 0 ? presenceMin : 1;
        this.stats.total = this._entries.length;
    }

    private _enforceTransitionReserve() {
        const maxEntries = (this.radiusTiles * 2 + 1) ** 2 + (this.radiusTiles * 2 + 1) * 2;
        while (this._entries.length > maxEntries) {
            let victimIndex = -1;
            for (let index = 0; index < this._entries.length; index++) {
                const entry = this._entries[index];
                if (entry.retained) continue;
                if (victimIndex < 0) {
                    victimIndex = index;
                    continue;
                }
                const victim = this._entries[victimIndex];
                if (entry.presence.linearPresence < victim.presence.linearPresence
                    || (entry.presence.linearPresence === victim.presence.linearPresence
                        && entry.retireOrder < victim.retireOrder)) {
                    victimIndex = index;
                }
            }
            if (victimIndex < 0) break;
            this._removeEntry(victimIndex);
        }
    }

    private _removeEntry(index: number) {
        const entry = this._entries[index];
        if (!entry) return;
        this._entryByKey.delete(entry.key);
        const last = this._entries.pop();
        if (last && index < this._entries.length) this._entries[index] = last;
    }

    // ------------------------------------------------------------------
    // Coverage cache
    // ------------------------------------------------------------------

    invalidateCoverage() {
        this._cacheGeneration++;
        if (this._cacheGeneration > 0xfffffff0) {
            this._cacheGeneration = 1;
            this._cacheGen.fill(0);
        }
    }

    /** Сброс кэша при смене рельефа, travel или canonical Ground Height Mask. */
    syncCoverageRevision(revision: string | number) {
        if (revision === this._cacheRevision) return;
        this._cacheRevision = revision;
        this.invalidateCoverage();
    }

    private _cacheIndex(tx: number, tz: number) {
        const ix = ((tx % CACHE_SIDE) + CACHE_SIDE) % CACHE_SIDE;
        const iz = ((tz % CACHE_SIDE) + CACHE_SIDE) % CACHE_SIDE;
        return ix * CACHE_SIDE + iz;
    }

    private _cacheHit(index: number, tx: number, tz: number) {
        return this._cacheGen[index] === this._cacheGeneration
            && this._cacheKnown[index] === 1
            && this._cacheTx[index] === tx
            && this._cacheTz[index] === tz;
    }

    /**
     * Выборка минимальной высоты и максимального водного покрытия для
     * неизвестных/устаревших тайлов в бюджете `budgetSamples` за кадр.
     */
    sampleCoverage(
        world: WaterWorldContext,
        budgetSamples: number,
        samplesPerSide: number,
        refreshS: number,
        now: number,
    ) {
        this.stats.samplesThisFrame = 0;
        if (budgetSamples <= 0 || !world.available) return 0;
        const k = Math.max(2, Math.min(5, Math.round(samplesPerSide)));
        const perTile = k * k;
        let budget = budgetSamples;
        let used = 0;
        const size = this.tileSize;
        const order = this._order;
        const groundMask = world.hasGroundCoverageMask();
        // Первый проход — неизвестные тайлы, второй — устаревшие.
        for (let pass = 0; pass < 2 && budget >= perTile; pass++) {
            for (let o = 0; o < order.length && budget >= perTile; o += 2) {
                const tx = this.centerTx - this.radiusTiles + order[o];
                const tz = this.centerTz - this.radiusTiles + order[o + 1];
                const index = this._cacheIndex(tx, tz);
                const hit = this._cacheHit(index, tx, tz);
                if (pass === 0 ? hit : (!hit || refreshS <= 0 || now - this._cacheAt[index] < refreshS)) continue;
                let minH = Infinity;
                let maxWater = groundMask ? 0 : 1;
                const ox = (tx - 0.5) * size;
                const oz = (tz - 0.5) * size;
                for (let sz = 0; sz < k; sz++) {
                    const fz = oz + (size * sz) / (k - 1);
                    for (let sx = 0; sx < k; sx++) {
                        const fx = ox + (size * sx) / (k - 1);
                        if (groundMask) {
                            const ground = Math.max(0, Math.min(1, world.sampleGroundCoverageField(fx, fz)));
                            maxWater = Math.max(maxWater, 1 - ground);
                        } else {
                            const h = world.sampleHeightField(fx, fz);
                            if (h < minH) minH = h;
                        }
                    }
                }
                this._cacheGen[index] = this._cacheGeneration;
                this._cacheKnown[index] = 1;
                this._cacheTx[index] = tx;
                this._cacheTz[index] = tz;
                this._cacheMin[index] = Number.isFinite(minH) ? minH : -Infinity;
                this._cacheWaterMax[index] = maxWater;
                this._cacheAt[index] = now;
                budget -= perTile;
                used += perTile;
            }
        }
        this.stats.samplesThisFrame = used;
        return used;
    }

    // ------------------------------------------------------------------
    // Culling → instance buffer
    // ------------------------------------------------------------------

    /**
     * Компактует видимые тайлы в instance-атрибут. fieldOrigin — world-сдвиг
     * field→world (fieldToWorld(0,0,0)); AABB тайла считается в world.
     */
    cull(input: WaterCullInput, fieldOrigin: Vector3) {
        const stats = this.stats;
        stats.visible = 0;
        stats.frustumCulled = 0;
        stats.coverageCulled = 0;
        stats.pending = 0;
        stats.culledInView = 0;
        this.debugCulledCount = 0;

        const camera = input.camera;
        // Frustum — production invariant. При camera=null (изолированная lab)
        // консервативно оставляем все resident tiles.
        const useFrustum = camera != null;
        if (useFrustum && camera) {
            this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            this._frustum.setFromProjectionMatrix(this._projScreen);
        }
        const size = this.tileSize;
        const drift = Math.max(0, input.drift);
        const yMin = input.level - input.yPad;
        const yMax = input.level + input.yPad;
        const coverageLimit = input.level + input.yPad + Math.max(0, input.coverageMargin);
        const data = this._tileData;
        const presenceData = this._presenceData;
        let write = 0;
        for (let entryIndex = 0; entryIndex < this._entries.length; entryIndex++) {
            const entry = this._entries[entryIndex];
            if (entry.fade <= 0.0001) continue;
            const tx = entry.chunkX;
            const tz = entry.chunkZ;
            const ox = (tx - 0.5) * size;
            const oz = (tz - 0.5) * size;
            let inFrustum = true;
            if (useFrustum) {
                this._box.min.set(ox + fieldOrigin.x - drift, yMin, oz + fieldOrigin.z - drift);
                this._box.max.set(ox + size + fieldOrigin.x + drift, yMax, oz + size + fieldOrigin.z + drift);
                inFrustum = this._frustum.intersectsBox(this._box);
            }
            if (input.coverage) {
                const index = this._cacheIndex(tx, tz);
                if (this._cacheHit(index, tx, tz)) {
                    const dry = input.groundMask
                        ? this._cacheWaterMax[index] <= 0.001
                        : this._cacheMin[index] > coverageLimit;
                    if (dry) {
                        stats.coverageCulled++;
                        if (inFrustum) {
                            stats.culledInView++;
                            if (input.collectDebug && this.debugCulledCount * 2 + 1 < this.debugCulledOrigins.length) {
                                this.debugCulledOrigins[this.debugCulledCount * 2] = ox;
                                this.debugCulledOrigins[this.debugCulledCount * 2 + 1] = oz;
                                this.debugCulledCount++;
                            }
                        }
                        continue;
                    }
                } else {
                    stats.pending++;
                }
            }
            if (!inFrustum) {
                stats.frustumCulled++;
                continue;
            }
            if (write / 4 >= MAX_TILE_INSTANCES) continue;
            data[write] = ox;
            data[write + 1] = oz;
            data[write + 2] = size;
            data[write + 3] = 0;
            presenceData[write / 4] = entry.fade;
            write += 4;
            stats.visible++;
        }
        this.tileGeometry.instanceCount = stats.visible;
        this._markInstanceRange(this._tileAttribute, write);
        this._markInstanceRange(this._presenceAttribute, stats.visible);

        // Дальнее кольцо: одна инстанция вокруг снапнутого центра.
        if (this.farEnabled) {
            this._farData[0] = this.centerTx * size;
            this._farData[1] = this.centerTz * size;
            this._farData[2] = this.farInner;
            this._farData[3] = 1;
            this._farPresenceData[0] = 1;
            this.farGeometry.instanceCount = 1;
            this._markInstanceRange(this._farAttribute, 4);
            this._markInstanceRange(this._farPresenceAttribute, 1);
        } else {
            this.farGeometry.instanceCount = 0;
        }
        stats.triangles = stats.visible * this._tileTriangles + (this.farEnabled ? this._farTriangles : 0);
        return stats;
    }

    /** Все тайлы сетки без отсечения (для D-легенды/диагностики), field XZ origin. */
    forEachGridTile(visit: (fieldX: number, fieldZ: number, size: number) => void) {
        const size = this.tileSize;
        for (const entry of this._entries) {
            if (entry.fade <= 0.0001) continue;
            visit((entry.chunkX - 0.5) * size, (entry.chunkZ - 0.5) * size, size);
        }
    }

    /** Видимые (после отсечения) тайлы текущего кадра. */
    forEachVisibleTile(visit: (fieldX: number, fieldZ: number, size: number) => void) {
        const count = this.tileGeometry.instanceCount;
        const data = this._tileData;
        for (let i = 0; i < count; i++) {
            visit(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        }
    }

    private _markInstanceRange(attribute: InstancedBufferAttribute, floatCount: number) {
        const anyAttribute = attribute as any;
        if (typeof anyAttribute.clearUpdateRanges === "function" && typeof anyAttribute.addUpdateRange === "function") {
            anyAttribute.clearUpdateRanges();
            if (floatCount > 0) anyAttribute.addUpdateRange(0, floatCount);
        }
        attribute.needsUpdate = true;
    }

    private _ensureOrder(radius: number) {
        if (this._orderRadius === radius) return;
        this._orderRadius = radius;
        const side = radius * 2 + 1;
        const cells: Array<[number, number, number]> = [];
        for (let i = 0; i < side; i++) {
            for (let j = 0; j < side; j++) {
                const dx = i - radius;
                const dz = j - radius;
                cells.push([i, j, Math.max(Math.abs(dx), Math.abs(dz))]);
            }
        }
        cells.sort((a, b) => a[2] - b[2]);
        this._order = new Int16Array(cells.length * 2);
        for (let c = 0; c < cells.length; c++) {
            this._order[c * 2] = cells[c][0];
            this._order[c * 2 + 1] = cells[c][1];
        }
    }

    /** Служебное: world XZ снапнутого центра сетки. */
    getCenterWorld(fieldOrigin: Vector3, out: Vector3) {
        return out.set(this.centerTx * this.tileSize + fieldOrigin.x, 0, this.centerTz * this.tileSize + fieldOrigin.z);
    }
}
