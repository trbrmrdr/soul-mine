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

import { WATER_RADIUS_TILES_MAX } from "./WaterConfig";
import type { WaterWorldContext } from "./WaterContext";

/**
 * Сетка тайлов воды: одна instanced-геометрия тайла (unit-квадрат XZ ∈ [0,1]²)
 * и одно плоское дальнее кольцо. Тайлы живут в canonical data-field XZ на
 * решётке кратной tile_size вокруг снапнутого якоря; каждый кадр набор видимых
 * тайлов компактуется в instance-атрибут `iTile = (fieldX, fieldZ, size, kind)`.
 *
 * Отсечение (Water.onBeforeRender, фактическая render-камера):
 *  1. coverage — CPU-кэш минимальной высоты рельефа по тайлу: тайл целиком выше
 *     уровня воды + амплитуды + margin не рисуется вообще;
 *  2. frustum — AABB тайла против шести плоскостей камеры.
 * Кэш покрытия — плотное кольцо M×M без аллокаций; выборки высоты идут в
 * бюджете samples_per_frame от центра наружу, неизвестный тайл считается видимым.
 */

const CACHE_SIDE = WATER_RADIUS_TILES_MAX * 2 + 4;
const FAR_RINGS = [1, 1.5, 2.5, 4.5, 8, 14, 24, 40, 70, 120];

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
};

export type WaterCullInput = {
    camera: Camera | null;
    frustum: boolean;
    coverage: boolean;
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
    };

    /** Снапнутый центр сетки в тайлах и в field units. */
    centerTx = 0;
    centerTz = 0;
    readonly anchorField = new Vector2();
    tileSize = 5;
    radiusTiles = 8;
    quads = 16;
    farEnabled = true;
    /** Внутренняя полуширина дальнего кольца = radiusTiles·tileSize (обновляется в setLayout). */
    farInner = 40;

    /** Данные для D: origins coverage-culled тайлов в frustum (fieldX, fieldZ пары). */
    readonly debugCulledOrigins = new Float32Array(WATER_RADIUS_TILES_MAX * WATER_RADIUS_TILES_MAX * 4 * 2);
    debugCulledCount = 0;

    private _tileAttribute: InstancedBufferAttribute;
    private _tileData: Float32Array;
    private _farAttribute: InstancedBufferAttribute;
    private _farData: Float32Array;
    private _tileGeometryKey = "";
    private _farGeometryKey = "";
    private _tileTriangles = 0;
    private _farTriangles = 0;

    // Кэш покрытия: плотное кольцо CACHE_SIDE² по (tx mod M, tz mod M).
    private readonly _cacheTx = new Int32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheTz = new Int32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheMin = new Float32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheAt = new Float32Array(CACHE_SIDE * CACHE_SIDE);
    private readonly _cacheKnown = new Uint8Array(CACHE_SIDE * CACHE_SIDE);
    private _cacheRevision = 0;
    private _cacheGeneration = 1;
    private readonly _cacheGen = new Uint32Array(CACHE_SIDE * CACHE_SIDE);

    // Порядок обхода от центра наружу (offsets по Чебышёву), для текущего радиуса.
    private _order = new Int16Array(0);
    private _orderRadius = -1;

    private readonly _frustum = new Frustum();
    private readonly _projScreen = new Matrix4();
    private readonly _box = new Box3();

    constructor() {
        const maxTiles = WATER_RADIUS_TILES_MAX * 2 * WATER_RADIUS_TILES_MAX * 2;
        this._tileData = new Float32Array(maxTiles * 4);
        this._tileAttribute = new InstancedBufferAttribute(this._tileData, 4);
        this._tileAttribute.setUsage(DynamicDrawUsage);
        this._farData = new Float32Array(4);
        this._farAttribute = new InstancedBufferAttribute(this._farData, 4);
        this._farAttribute.setUsage(DynamicDrawUsage);
        this.tileGeometry.setAttribute("iTile", this._tileAttribute);
        this.tileGeometry.instanceCount = 0;
        this.farGeometry.setAttribute("iTile", this._farAttribute);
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
     * Обновляет якорь/радиус/размер тайла. Центр сетки снапается к решётке
     * (round), поэтому расстояние от якоря до любой границы ≥ R − size/2.
     */
    setLayout(anchorField: Vector2, tileSize: number, radiusTiles: number, farEnabled: boolean) {
        const size = Math.max(0.1, tileSize);
        const radius = Math.max(1, Math.min(WATER_RADIUS_TILES_MAX, Math.round(radiusTiles)));
        if (size !== this.tileSize || radius !== this.radiusTiles) {
            // Смена решётки делает адреса кэша несопоставимыми.
            this.invalidateCoverage();
        }
        this.tileSize = size;
        this.radiusTiles = radius;
        this.farEnabled = farEnabled;
        this.farInner = radius * size;
        this.anchorField.copy(anchorField);
        this.centerTx = Math.round(anchorField.x / size);
        this.centerTz = Math.round(anchorField.y / size);
        this.stats.total = radius * 2 * radius * 2;
        this._ensureOrder(radius);
    }

    /** Ширина полосы затухания волн: end = R − size/2 (граница сетки), start = end − fade. */
    getWaveFadeRange(fadeWidth: number, out: Vector2) {
        const end = Math.max(0.01, this.farInner - this.tileSize * 0.5 - 0.01);
        const start = Math.max(0, end - Math.max(0, fadeWidth));
        return out.set(start, end);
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

    /** Сброс кэша при смене ревизии рельефа (телепорт/rebase). */
    syncTerrainRevision(revision: number) {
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
     * Выборка минимальной высоты рельефа для неизвестных/устаревших тайлов в
     * бюджете `budgetSamples` за кадр, от центра наружу. Возвращает число выборок.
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
        const radius = this.radiusTiles;
        // Первый проход — неизвестные тайлы, второй — устаревшие.
        for (let pass = 0; pass < 2 && budget >= perTile; pass++) {
            for (let o = 0; o < order.length && budget >= perTile; o += 2) {
                const tx = this.centerTx - radius + order[o];
                const tz = this.centerTz - radius + order[o + 1];
                const index = this._cacheIndex(tx, tz);
                const hit = this._cacheHit(index, tx, tz);
                if (pass === 0 ? hit : (!hit || refreshS <= 0 || now - this._cacheAt[index] < refreshS)) continue;
                let minH = Infinity;
                const ox = tx * size;
                const oz = tz * size;
                for (let sz = 0; sz < k; sz++) {
                    const fz = oz + (size * sz) / (k - 1);
                    for (let sx = 0; sx < k; sx++) {
                        const fx = ox + (size * sx) / (k - 1);
                        const h = world.sampleHeightField(fx, fz);
                        if (h < minH) minH = h;
                    }
                }
                this._cacheGen[index] = this._cacheGeneration;
                this._cacheKnown[index] = 1;
                this._cacheTx[index] = tx;
                this._cacheTz[index] = tz;
                this._cacheMin[index] = Number.isFinite(minH) ? minH : -Infinity;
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
        const useFrustum = input.frustum && camera != null;
        if (useFrustum && camera) {
            this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            this._frustum.setFromProjectionMatrix(this._projScreen);
        }
        const size = this.tileSize;
        const radius = this.radiusTiles;
        const drift = Math.max(0, input.drift);
        const yMin = input.level - input.yPad;
        const yMax = input.level + input.yPad;
        const coverageLimit = input.level + input.yPad + Math.max(0, input.coverageMargin);
        const data = this._tileData;
        let write = 0;
        for (let i = 0; i < radius * 2; i++) {
            const tx = this.centerTx - radius + i;
            const ox = tx * size;
            for (let j = 0; j < radius * 2; j++) {
                const tz = this.centerTz - radius + j;
                const oz = tz * size;
                let inFrustum = true;
                if (useFrustum) {
                    this._box.min.set(ox + fieldOrigin.x - drift, yMin, oz + fieldOrigin.z - drift);
                    this._box.max.set(ox + size + fieldOrigin.x + drift, yMax, oz + size + fieldOrigin.z + drift);
                    inFrustum = this._frustum.intersectsBox(this._box);
                }
                if (input.coverage) {
                    const index = this._cacheIndex(tx, tz);
                    if (this._cacheHit(index, tx, tz)) {
                        if (this._cacheMin[index] > coverageLimit) {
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
                data[write] = ox;
                data[write + 1] = oz;
                data[write + 2] = size;
                data[write + 3] = 0;
                write += 4;
                stats.visible++;
            }
        }
        this.tileGeometry.instanceCount = stats.visible;
        this._markInstanceRange(this._tileAttribute, write);

        // Дальнее кольцо: одна инстанция вокруг снапнутого центра.
        if (this.farEnabled) {
            this._farData[0] = this.centerTx * size;
            this._farData[1] = this.centerTz * size;
            this._farData[2] = this.farInner;
            this._farData[3] = 1;
            this.farGeometry.instanceCount = 1;
            this._markInstanceRange(this._farAttribute, 4);
        } else {
            this.farGeometry.instanceCount = 0;
        }
        stats.triangles = stats.visible * this._tileTriangles + (this.farEnabled ? this._farTriangles : 0);
        return stats;
    }

    /** Все тайлы сетки без отсечения (для D-легенды/диагностики), field XZ origin. */
    forEachGridTile(visit: (fieldX: number, fieldZ: number, size: number) => void) {
        const size = this.tileSize;
        const radius = this.radiusTiles;
        for (let i = 0; i < radius * 2; i++) {
            const ox = (this.centerTx - radius + i) * size;
            for (let j = 0; j < radius * 2; j++) {
                visit(ox, (this.centerTz - radius + j) * size, size);
            }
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
        const side = radius * 2;
        const cells: Array<[number, number, number]> = [];
        for (let i = 0; i < side; i++) {
            for (let j = 0; j < side; j++) {
                const dx = i - radius + 0.5;
                const dz = j - radius + 0.5;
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
