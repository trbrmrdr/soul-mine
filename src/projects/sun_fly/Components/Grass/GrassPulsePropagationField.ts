import {
    ClampToEdgeWrapping,
    DataTexture,
    FloatType,
    NearestFilter,
    RGBAFormat,
    Texture,
} from "three";
import type { GrassPulseSeedBuffer } from "./GrassInteractionField";
import {
    evaluateGrassPressure,
    getGrassIslandBandWidthWorld,
    getGrassIslandFullReachWorld,
    getGrassIslandReachWorld,
} from "./GrassInteractionMath";
import type { GrassInteractionIslandSpreadConfig } from "./GrassTrailConfig";

export type GrassPulsePropagationUpdateInput = {
    elapsed: number;
    windowCenterX: number;
    windowCenterZ: number;
    windowSize: number;
    chunkSize: number;
    samplesPerChunk: number;
    maskKey: string;
    pulsePressureMin: number;
    pulsePressureMax: number;
    pulseTravelTime: number;
    pulseSoftness: number;
    seeds: GrassPulseSeedBuffer;
    config: GrassInteractionIslandSpreadConfig;
    sampleEffectiveDensity: (fieldX: number, fieldZ: number) => number;
};

export type GrassPulseSpreadCircleSnapshot = {
    fieldX: number;
    fieldZ: number;
    radius: number;
    reachWorld: number;
    fullReachWorld: number;
    // 1 — сессия только что началась, 0 — волна доживает последние кадры.
    lifeK: number;
};

export type GrassPulseSpreadDebugSnapshot = {
    centerFieldX: number;
    centerFieldZ: number;
    worldSize: number;
    resolution: number;
    hasSeed: boolean;
    seedFieldX: number;
    seedFieldZ: number;
    radius: number;
    // Фактическая дальность волны: min(radius, speed * life) в world units.
    reachWorld: number;
    // Граница полной силы; после неё начинается внешний spatial falloff.
    fullReachWorld: number;
    chunkSize: number;
    samplesPerChunk: number;
    // История кругов сессий контакта: круг живёт, пока его волна может быть
    // видима (последний seed + путь + travel + fade), и не зависит от окна.
    circles: GrassPulseSpreadCircleSnapshot[];
};

const EPS = 0.00001;
const UPDATE_HZ = 30;
const SOURCE_FRESH_TIME = 0.12;
const SOURCE_REARM_TIME = 0.16;
const MAX_RESOLUTION = 256;
const MAX_SESSION_CIRCLES = 8;
// Минимальная видимая насыщенность острова при слабом давлении: даже лёгкое
// касание красит траву, но менее насыщенно, чем сильное (1 = максимум).
const ISLAND_STRENGTH_FLOOR = 0.35;
// Быстрый re-arm (мерцающее касание, пауза < этого окна) наследует силу
// прежней сессии. Иначе соседние сессии с разной силой делят территорию по
// дизеренной границе равного arrival и заливка превращается в решётку
// «= + = +» по клеткам. Новое давление берётся после настоящей паузы.
const ISLAND_STRENGTH_HOLD_TIME = 0.9;
const SQRT_2 = Math.SQRT2;
const PROPAGATION_NEIGHBORS = [
    { dx: -1, dz: 0, cost: 1 },
    { dx: 1, dz: 0, cost: 1 },
    { dx: 0, dz: -1, cost: 1 },
    { dx: 0, dz: 1, cost: 1 },
    { dx: -1, dz: -1, cost: SQRT_2 },
    { dx: 1, dz: -1, cost: SQRT_2 },
    { dx: -1, dz: 1, cost: SQRT_2 },
    { dx: 1, dz: 1, cost: SQRT_2 },
] as const;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const makeEmptyTexture = () => {
    const texture = new DataTexture(
        new Float32Array([-1, 0, -1, 0]),
        1,
        1,
        RGBAFormat,
        FloatType,
    );
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.minFilter = NearestFilter;
    texture.magFilter = NearestFilter;
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    texture.name = "grass_pulse_spread_empty";
    return texture;
};

/**
 * Событийная волна цвета по связной production-маске травы.
 * Геометрию и trail-map не меняет; при выключении держит только 1x1 fallback.
 */
export class GrassPulsePropagationField {
    private readonly _emptyTexture = makeEmptyTexture();
    private _texture: Texture = this._emptyTexture;
    private _textureData = new Float32Array(0);

    private _mask = new Uint8Array(0);
    private _epoch = new Uint32Array(0);
    private _arrival = new Float32Array(0);
    private _distance = new Float32Array(0);
    private _strength = new Float32Array(0);
    private _queuedEpoch = new Uint32Array(0);
    // Абсолютные секунды прихода в ОЧЕРЕДИ ОБХОДА — только Float64: у f32
    // точность на ~300+ секундах игры (~2e-5) хуже EPS, запись округлялась
    // вниз и валидные события выбрасывались как протухшие — вечные
    // «надгробия» (queuedEpoch записан, клетка навсегда не заявлена).
    private _queuedArrival = new Float64Array(0);
    private _scratchQueuedArrival = new Float64Array(0);
    private _sourceMark = new Uint32Array(0);
    private _seedUntil: Float32Array | null = null;
    private _debugReachable: Uint8Array | null = null;
    private _debugDistance: Float32Array | null = null;
    private readonly _debugHeapIndex: number[] = [];
    private readonly _debugHeapDistance: number[] = [];
    private _debugHeapSize = 0;
    private _debugPoppedIndex = -1;
    private _debugPoppedDistance = Infinity;
    private readonly _debugSeedIndices: number[] = [];

    private _scratchMask = new Uint8Array(0);
    private _scratchEpoch = new Uint32Array(0);
    private _scratchArrival = new Float32Array(0);
    private _scratchDistance = new Float32Array(0);
    private _scratchStrength = new Float32Array(0);

    private readonly _heapIndex: number[] = [];
    private readonly _heapArrival: number[] = [];
    private readonly _heapDistance: number[] = [];
    private readonly _heapEpoch: number[] = [];
    private readonly _heapStrength: number[] = [];
    private _heapSize = 0;
    private _poppedIndex = 0;
    private _poppedArrival = 0;
    private _poppedDistance = 0;
    private _poppedEpoch = 0;
    private _poppedStrength = 0;

    private _resolution = 0;
    private _windowCenterX = 0;
    private _windowCenterZ = 0;
    private _windowSize = 1;
    private _cellSize = 1;
    private _maskSignature = "";
    private _propagationSignature = "";
    private _maskCoverage = 0;
    private _epochCounter = 0;
    private _sourceMarkTick = 0;
    private _sourceSessionActive = false;
    // Насыщенность текущей островной волны = давление её ПЕРВОГО касания, единая
    // для всех клеток сессии (иначе поле стало бы мозаикой per-frame силы).
    private _sessionStrength = 1;
    private _lastFreshSeedTime = -Infinity;
    private _nextUpdateTime = 0;
    private _lastElapsed = 0;
    private _lastTravelTime = 0.55;
    private _lastFadeInTime = 0.25;
    private _lastReleaseTime = 0.9;
    private _lastSpeed = 3;
    private _lastEndFalloffWidth = 3.6;
    private _lastReachWorld = 8;
    private _lastFullReachWorld = 4.4;
    private _lastRadius = 8;
    private _lastChunkSize = 1;
    private _lastSamplesPerChunk = 1;
    private _lastSeedFieldX = 0;
    private _lastSeedFieldZ = 0;
    private _hasSeed = false;
    private _collectMetrics = false;
    private _debugMapEnabled = false;
    // Круг = одна сессия контакта: центр в первом seed, dieAt продлевается
    // каждым свежим seed. Живёт независимо от окна и его сдвигов.
    private readonly _circles: Array<{
        x: number;
        z: number;
        start: number;
        dieAt: number;
        radius: number;
        reach: number;
        fullReach: number;
    }> = [];

    readonly debugState = {
        spread_enabled: 0,
        spread_circles: 0,
        spread_resolution: 0,
        spread_cell_world: 0,
        spread_radius: 0,
        spread_window_world: 0,
        spread_reach_world: 0,
        spread_full_reach_world: 0,
        spread_band_width_world: 0,
        spread_mask_coverage: 0,
        spread_seed_cells: 0,
        spread_reachable_cells: 0,
        spread_active_cells: 0,
        spread_frontier_cells: 0,
        spread_max_output: 0,
        spread_update_ms: 0,
    };

    get texture() {
        return this._texture;
    }

    get windowSize() {
        return this._windowSize;
    }

    get resolution() {
        return this._resolution;
    }

    get windowCenterX() {
        return this._windowCenterX;
    }

    get windowCenterZ() {
        return this._windowCenterZ;
    }

    get ready() {
        return this._resolution > 0 && this._texture !== this._emptyTexture;
    }

    /** Сторона клетки поля фронта, world units (0, пока поле не построено). */
    get cellSize() {
        return this._cellSize;
    }

    /**
     * Обход клеток, до которых фронт Island Influence дошёл в окне времени
     * (sinceElapsed, untilElapsed]: consumer (например, розы) видит волну
     * закраски по мере её прихода. Сила = запись фронта × edge-профиль по
     * дистанции (0..1). Возвращает число посещённых клеток.
     */
    forEachArrivedBetween(
        sinceElapsed: number,
        untilElapsed: number,
        visit: (fieldX: number, fieldZ: number, strength: number) => void,
    ) {
        if (!this.ready || untilElapsed <= sinceElapsed) return 0;
        const resolution = this._resolution;
        const cellSize = this._cellSize;
        const minX = this._windowCenterX - this._windowSize * 0.5;
        const minZ = this._windowCenterZ - this._windowSize * 0.5;
        const arrivalArray = this._arrival;
        let visited = 0;
        for (let index = 0; index < arrivalArray.length; index++) {
            const arrival = arrivalArray[index];
            if (arrival < 0 || arrival <= sinceElapsed || arrival > untilElapsed) continue;
            if (this._epoch[index] === 0) continue;
            const strength = this._strength[index] * this._edgeStrengthAtDistance(this._distance[index]);
            if (strength <= EPS) continue;
            const x = index % resolution;
            const z = (index - x) / resolution;
            visit(minX + (x + 0.5) * cellSize, minZ + (z + 0.5) * cellSize, strength);
            visited++;
        }
        return visited;
    }

    setMetricsEnabled(enabled: boolean) {
        this._collectMetrics = enabled === true;
        if (this._collectMetrics) return;
        this.debugState.spread_seed_cells = 0;
        this.debugState.spread_reachable_cells = 0;
        this.debugState.spread_active_cells = 0;
        this.debugState.spread_frontier_cells = 0;
        this.debugState.spread_max_output = 0;
        this.debugState.spread_update_ms = 0;
    }

    getDebugSnapshot(): GrassPulseSpreadDebugSnapshot | null {
        if (!this.ready || !this._debugMapEnabled) return null;
        return {
            centerFieldX: this._windowCenterX,
            centerFieldZ: this._windowCenterZ,
            worldSize: this._windowSize,
            resolution: this._resolution,
            hasSeed: this._hasSeed,
            seedFieldX: this._lastSeedFieldX,
            seedFieldZ: this._lastSeedFieldZ,
            radius: this._lastRadius,
            reachWorld: this.debugState.spread_reach_world,
            fullReachWorld: this.debugState.spread_full_reach_world,
            chunkSize: this._lastChunkSize,
            samplesPerChunk: this._lastSamplesPerChunk,
            circles: this._circles.map((circle) => ({
                fieldX: circle.x,
                fieldZ: circle.z,
                radius: circle.radius,
                reachWorld: circle.reach,
                fullReachWorld: circle.fullReach,
                lifeK: clamp01(
                    (circle.dieAt - this._lastElapsed)
                    / Math.max(EPS, circle.dieAt - circle.start),
                ),
            })),
        };
    }

    sampleDebugPacked(fieldX: number, fieldZ: number) {
        if (!this.ready || !this._debugMapEnabled) return 0;
        const index = this._fieldToIndex(fieldX, fieldZ);
        if (index < 0) return 0;
        const passable = this._mask[index] > 0 ? 1 : 0;
        if (!passable) return 0;
        const seed = this._seedUntil && this._seedUntil[index] > this._lastElapsed ? 1 : 0;
        const frontier = this._queuedEpoch[index] > 0
            && this._queuedArrival[index] > this._lastElapsed + EPS
            ? 1
            : 0;
        const reachable = this._debugReachable && this._debugReachable[index] > 0 ? 1 : 0;
        const output = this._cellOutput(index, this._lastElapsed);
        const activeByte = Math.max(0, Math.min(255, Math.round(output * 255)));
        return passable | (seed << 1) | (frontier << 2) | (reachable << 3) | (activeByte << 8);
    }

    update(input: GrassPulsePropagationUpdateInput) {
        const startedAt = this._collectMetrics && typeof performance !== "undefined"
            ? performance.now()
            : 0;
        this._lastElapsed = Math.max(0, Number(input.elapsed) || 0);
        this._lastTravelTime = Math.max(0.01, Number(input.pulseTravelTime) || 0.01);
        this._lastFadeInTime = Math.max(0, Number(input.config.fade_in_time) || 0);
        this._lastReleaseTime = Math.max(0, Number(input.config.release_time) || 0);
        this._lastSpeed = Math.max(0.1, Number(input.config.speed) || 0.1);
        this._lastEndFalloffWidth = Math.max(0, Number(input.config.end_falloff_width) || 0);
        this._lastRadius = Math.max(0.25, Number(input.config.radius) || 0.25);
        this._lastReachWorld = getGrassIslandReachWorld(input.config);
        this._lastFullReachWorld = getGrassIslandFullReachWorld(input.config);
        this._lastChunkSize = Math.max(0.25, Number(input.chunkSize) || 0.25);
        this._lastSamplesPerChunk = Math.max(1, Math.round(Number(input.samplesPerChunk) || 1));
        this._debugMapEnabled = input.config.debug_map_enabled === true;
        this.debugState.spread_enabled = 1;
        this.debugState.spread_radius = this._lastRadius;
        this.debugState.spread_reach_world = this._lastReachWorld;
        this.debugState.spread_full_reach_world = this._lastFullReachWorld;
        this.debugState.spread_band_width_world = getGrassIslandBandWidthWorld(
            input.config,
            this._lastTravelTime,
        );

        this._syncGrid(input);
        this.debugState.spread_window_world = this._windowSize;
        for (let i = this._circles.length - 1; i >= 0; i--) {
            if (this._circles[i].dieAt <= this._lastElapsed) this._circles.splice(i, 1);
        }
        this.debugState.spread_circles = this._circles.length;
        this._syncDebugSeedBuffer();
        if (!this.ready) return;

        // Seed принимается каждый render-frame, чтобы короткое первое касание
        // не потерялось между двумя 30 Hz propagation ticks.
        const seedCells = this._injectFreshSeeds(input);
        this.debugState.spread_circles = this._circles.length;
        if (this._debugMapEnabled && this._debugSeedIndices.length > 0) {
            this._rebuildDebugReachable(input.config);
        }

        if (this._lastElapsed + EPS < this._nextUpdateTime) {
            if (this._collectMetrics) {
                this.debugState.spread_seed_cells = seedCells;
                this._syncMetrics(startedAt);
            }
            return;
        }
        this._nextUpdateTime = this._lastElapsed + 1 / UPDATE_HZ;

        // «Волна держится, пока трогаешь»: при живой сессии контакта уже
        // видимые клетки удерживаются на пороге глобального фейда. Без этого
        // каждое поколение мерцающего контакта гасло целиком ПОД продолжающимся
        // касанием, а перезахват писал будущий arrival (тьма до прихода фронта)
        // — суперпозиция поколений давала муар из колец. Уход начинается
        // только после закрытия сессии (пауза свежих seed >= SOURCE_REARM_TIME).
        const held = this._sourceSessionActive ? this._holdVisibleCellsAtCrest() : false;
        const changed = this._scheduleReachableEvents(input.config);
        if ((held || changed) && this._texture instanceof DataTexture) {
            this._texture.needsUpdate = true;
        }

        if (this._collectMetrics) {
            this.debugState.spread_seed_cells = seedCells;
            this._syncMetrics(startedAt);
        }
    }

    reset() {
        if (this._resolution === 0 && this._texture === this._emptyTexture) {
            this._debugMapEnabled = false;
            this.debugState.spread_enabled = 0;
            return;
        }
        if (this._texture instanceof DataTexture && this._texture !== this._emptyTexture) {
            this._texture.dispose();
        }
        this._texture = this._emptyTexture;
        this._textureData = new Float32Array(0);
        this._mask = new Uint8Array(0);
        this._epoch = new Uint32Array(0);
        this._arrival = new Float32Array(0);
        this._distance = new Float32Array(0);
        this._strength = new Float32Array(0);
        this._queuedEpoch = new Uint32Array(0);
        this._queuedArrival = new Float64Array(0);
        this._scratchQueuedArrival = new Float64Array(0);
        this._sourceMark = new Uint32Array(0);
        this._seedUntil = null;
        this._debugReachable = null;
        this._debugDistance = null;
        this._clearDebugHeap();
        this._debugSeedIndices.length = 0;
        this._scratchMask = new Uint8Array(0);
        this._scratchEpoch = new Uint32Array(0);
        this._scratchArrival = new Float32Array(0);
        this._scratchDistance = new Float32Array(0);
        this._scratchStrength = new Float32Array(0);
        this._resolution = 0;
        this._windowSize = 1;
        this._cellSize = 1;
        this._maskSignature = "";
        this._propagationSignature = "";
        this._maskCoverage = 0;
        this._epochCounter = 0;
        this._sourceSessionActive = false;
        this._lastFreshSeedTime = -Infinity;
        this._circles.length = 0;
        this._hasSeed = false;
        this._lastSeedFieldX = 0;
        this._lastSeedFieldZ = 0;
        this._lastRadius = 8;
        this._lastChunkSize = 1;
        this._lastSamplesPerChunk = 1;
        this._nextUpdateTime = 0;
        this._debugMapEnabled = false;
        this._clearHeap();
        Object.assign(this.debugState, {
            spread_enabled: 0,
            spread_circles: 0,
            spread_resolution: 0,
            spread_cell_world: 0,
            spread_radius: 0,
            spread_window_world: 0,
            spread_reach_world: 0,
            spread_full_reach_world: 0,
            spread_band_width_world: 0,
            spread_mask_coverage: 0,
            spread_seed_cells: 0,
            spread_reachable_cells: 0,
            spread_active_cells: 0,
            spread_frontier_cells: 0,
            spread_max_output: 0,
            spread_update_ms: 0,
        });
    }

    dispose() {
        this.reset();
        this._emptyTexture.dispose();
    }

    private _syncGrid(input: GrassPulsePropagationUpdateInput) {
        const windowSize = Math.max(1, Number(input.windowSize) || 1);
        const chunkSize = Math.max(0.25, Number(input.chunkSize) || 0.25);
        const windowChunks = Math.max(1, Math.round(windowSize / chunkSize));
        const samplesPerChunk = Math.max(2, Math.min(16, Math.round(Number(input.samplesPerChunk) || 4)));
        // Разрешение обязано оставаться кратным числу чанков окна: центр окна
        // двигается чанковыми шагами, и только целое число клеток на чанк даёт
        // exactShift ниже. Прежний кламп до MAX_RESOLUTION ломал кратность, и
        // каждый перецентр окна стирал всю волну.
        let samplesEffective = Math.min(
            samplesPerChunk,
            Math.max(1, Math.floor(MAX_RESOLUTION / windowChunks)),
        );
        while (windowChunks * samplesEffective < 8) samplesEffective++;
        const resolution = Math.min(MAX_RESOLUTION, windowChunks * samplesEffective);
        const centerX = Number(input.windowCenterX) || 0;
        const centerZ = Number(input.windowCenterZ) || 0;
        const maskSignature = `${input.maskKey}|${clamp01(input.config.connect).toFixed(5)}|${resolution}`;
        const propagationSignature = `${Math.max(0.25, input.config.radius).toFixed(5)}|${Math.max(0.1, input.config.speed).toFixed(5)}|${Math.max(0.1, input.config.life).toFixed(5)}`;

        const layoutChanged = this._resolution !== resolution
            || Math.abs(this._windowSize - windowSize) > EPS;
        if (layoutChanged) {
            this._allocateGrid(resolution, windowSize, centerX, centerZ);
            this._maskSignature = maskSignature;
            this._propagationSignature = propagationSignature;
            this._fillMask(input.sampleEffectiveDensity, input.config.connect);
            return;
        }

        if (maskSignature !== this._maskSignature) {
            this._windowCenterX = centerX;
            this._windowCenterZ = centerZ;
            this._maskSignature = maskSignature;
            this._fillMask(input.sampleEffectiveDensity, input.config.connect);
            this._clearWaveState();
        } else {
            const shiftX = Math.round((centerX - this._windowCenterX) / this._cellSize);
            const shiftZ = Math.round((centerZ - this._windowCenterZ) / this._cellSize);
            const exactShift = Math.abs(centerX - this._windowCenterX - shiftX * this._cellSize) <= this._cellSize * 0.001
                && Math.abs(centerZ - this._windowCenterZ - shiftZ * this._cellSize) <= this._cellSize * 0.001;
            if (shiftX !== 0 || shiftZ !== 0) {
                if (exactShift && Math.abs(shiftX) < resolution && Math.abs(shiftZ) < resolution) {
                    this._shiftGrid(shiftX, shiftZ, centerX, centerZ, input);
                } else {
                    this._windowCenterX = centerX;
                    this._windowCenterZ = centerZ;
                    this._fillMask(input.sampleEffectiveDensity, input.config.connect);
                    this._clearWaveState();
                }
            }
        }

        if (propagationSignature !== this._propagationSignature) {
            // Изменение radius/speed/life не стирает уже залитый цвет: прежний
            // полный сброс выглядел как «настройка не работает». Пересобираем
            // только frontier с новыми параметрами: рост radius продолжает
            // волну от живых клеток, уменьшение лишь останавливает её.
            this._propagationSignature = propagationSignature;
            this._queuedEpoch.fill(0);
            this._queuedArrival.fill(Infinity);
            this._clearHeap();
            this._rebuildFrontier(input.config);
        }
    }

    private _allocateGrid(resolution: number, windowSize: number, centerX: number, centerZ: number) {
        if (this._texture instanceof DataTexture && this._texture !== this._emptyTexture) {
            this._texture.dispose();
        }
        const count = resolution * resolution;
        this._resolution = resolution;
        this._windowSize = windowSize;
        this._windowCenterX = centerX;
        this._windowCenterZ = centerZ;
        this._cellSize = windowSize / resolution;
        this._mask = new Uint8Array(count);
        this._epoch = new Uint32Array(count);
        this._arrival = new Float32Array(count);
        this._distance = new Float32Array(count);
        this._strength = new Float32Array(count);
        this._queuedEpoch = new Uint32Array(count);
        this._queuedArrival = new Float64Array(count);
        this._scratchQueuedArrival = new Float64Array(count);
        this._sourceMark = new Uint32Array(count);
        this._scratchMask = new Uint8Array(count);
        this._scratchEpoch = new Uint32Array(count);
        this._scratchArrival = new Float32Array(count);
        this._scratchDistance = new Float32Array(count);
        this._scratchStrength = new Float32Array(count);
        this._arrival.fill(-1);
        this._queuedArrival.fill(Infinity);
        this._scratchArrival.fill(-1);
        this._textureData = new Float32Array(count * 4);
        const texture = new DataTexture(this._textureData, resolution, resolution, RGBAFormat, FloatType);
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        // Линейная фильтрация arrival запрещена: смесь сентинела -1 с
        // абсолютными секундами даёт «время в прошлом», и клетка за фронтом
        // загоралась до прихода волны. Шейдер сам вычисляет выход в центрах
        // четырёх клеток и интерполирует уже готовое значение.
        texture.minFilter = NearestFilter;
        texture.magFilter = NearestFilter;
        texture.flipY = false;
        texture.generateMipmaps = false;
        texture.name = "grass_pulse_island_spread";
        this._texture = texture;
        this._clearWaveState();
        this.debugState.spread_resolution = resolution;
        this.debugState.spread_cell_world = this._cellSize;
    }

    private _fillMask(sampleEffectiveDensity: (fieldX: number, fieldZ: number) => number, threshold: number) {
        const minX = this._windowCenterX - this._windowSize * 0.5;
        const minZ = this._windowCenterZ - this._windowSize * 0.5;
        const connect = Math.max(EPS, clamp01(threshold));
        let passable = 0;
        for (let z = 0; z < this._resolution; z++) {
            const fieldZ = minZ + (z + 0.5) * this._cellSize;
            for (let x = 0; x < this._resolution; x++) {
                const fieldX = minX + (x + 0.5) * this._cellSize;
                const index = z * this._resolution + x;
                const allowed = sampleEffectiveDensity(fieldX, fieldZ) >= connect ? 1 : 0;
                this._mask[index] = allowed;
                passable += allowed;
            }
        }
        this._maskCoverage = passable / Math.max(1, this._mask.length);
        this._debugReachable?.fill(0);
        this.debugState.spread_mask_coverage = this._maskCoverage;
        this._rewriteTextureData();
    }

    private _shiftGrid(
        shiftX: number,
        shiftZ: number,
        centerX: number,
        centerZ: number,
        input: GrassPulsePropagationUpdateInput,
    ) {
        this._scratchMask.fill(0);
        this._scratchEpoch.fill(0);
        this._scratchArrival.fill(-1);
        this._scratchDistance.fill(0);
        this._scratchStrength.fill(0);
        const minX = centerX - this._windowSize * 0.5;
        const minZ = centerZ - this._windowSize * 0.5;
        const connect = Math.max(EPS, clamp01(input.config.connect));
        let passable = 0;

        for (let z = 0; z < this._resolution; z++) {
            const oldZ = z + shiftZ;
            const fieldZ = minZ + (z + 0.5) * this._cellSize;
            for (let x = 0; x < this._resolution; x++) {
                const oldX = x + shiftX;
                const nextIndex = z * this._resolution + x;
                if (oldX >= 0 && oldX < this._resolution && oldZ >= 0 && oldZ < this._resolution) {
                    const oldIndex = oldZ * this._resolution + oldX;
                    this._scratchMask[nextIndex] = this._mask[oldIndex];
                    this._scratchEpoch[nextIndex] = this._epoch[oldIndex];
                    this._scratchArrival[nextIndex] = this._arrival[oldIndex];
                    this._scratchDistance[nextIndex] = this._distance[oldIndex];
                    this._scratchStrength[nextIndex] = this._strength[oldIndex];
                } else {
                    const fieldX = minX + (x + 0.5) * this._cellSize;
                    this._scratchMask[nextIndex] = input.sampleEffectiveDensity(fieldX, fieldZ) >= connect ? 1 : 0;
                }
                passable += this._scratchMask[nextIndex];
            }
        }

        [this._mask, this._scratchMask] = [this._scratchMask, this._mask];
        [this._epoch, this._scratchEpoch] = [this._scratchEpoch, this._epoch];
        [this._arrival, this._scratchArrival] = [this._scratchArrival, this._arrival];
        [this._distance, this._scratchDistance] = [this._scratchDistance, this._distance];
        [this._strength, this._scratchStrength] = [this._scratchStrength, this._strength];
        this._shiftQueuedState(shiftX, shiftZ);
        this._remapHeapForGridShift(shiftX, shiftZ);
        this._windowCenterX = centerX;
        this._windowCenterZ = centerZ;
        this._maskCoverage = passable / Math.max(1, this._mask.length);
        this.debugState.spread_mask_coverage = this._maskCoverage;
        this._sourceMark.fill(0);
        if (this._seedUntil) this._seedUntil.fill(-Infinity);
        this._debugReachable?.fill(0);
        this._rewriteTextureData();
        this._rebuildFrontier(input.config);
        if (this._texture instanceof DataTexture) this._texture.needsUpdate = true;
    }

    private _shiftQueuedState(shiftX: number, shiftZ: number) {
        // Visible state has already swapped with these scratch buffers, so the
        // same allocations can carry traversal ownership without a second set.
        this._scratchEpoch.fill(0);
        this._scratchQueuedArrival.fill(Infinity);
        for (let z = 0; z < this._resolution; z++) {
            const oldZ = z + shiftZ;
            if (oldZ < 0 || oldZ >= this._resolution) continue;
            for (let x = 0; x < this._resolution; x++) {
                const oldX = x + shiftX;
                if (oldX < 0 || oldX >= this._resolution) continue;
                const nextIndex = z * this._resolution + x;
                const oldIndex = oldZ * this._resolution + oldX;
                this._scratchEpoch[nextIndex] = this._queuedEpoch[oldIndex];
                this._scratchQueuedArrival[nextIndex] = this._queuedArrival[oldIndex];
            }
        }
        [this._queuedEpoch, this._scratchEpoch] = [this._scratchEpoch, this._queuedEpoch];
        [this._queuedArrival, this._scratchQueuedArrival] = [this._scratchQueuedArrival, this._queuedArrival];
    }

    private _remapHeapForGridShift(shiftX: number, shiftZ: number) {
        let write = 0;
        for (let read = 0; read < this._heapSize; read++) {
            const oldIndex = this._heapIndex[read];
            const oldX = oldIndex % this._resolution;
            const oldZ = Math.floor(oldIndex / this._resolution);
            const x = oldX - shiftX;
            const z = oldZ - shiftZ;
            if (x < 0 || x >= this._resolution || z < 0 || z >= this._resolution) continue;
            const index = z * this._resolution + x;
            const epoch = this._heapEpoch[read];
            const arrival = this._heapArrival[read];
            if (this._mask[index] === 0
                || this._queuedEpoch[index] !== epoch
                || arrival > this._queuedArrival[index] + EPS) {
                continue;
            }
            this._heapIndex[write] = index;
            this._heapArrival[write] = arrival;
            this._heapDistance[write] = this._heapDistance[read];
            this._heapEpoch[write] = epoch;
            this._heapStrength[write] = this._heapStrength[read];
            write++;
        }
        this._heapSize = write;
        this._heapIndex.length = write;
        this._heapArrival.length = write;
        this._heapDistance.length = write;
        this._heapEpoch.length = write;
        this._heapStrength.length = write;
        this._heapify();
    }

    private _clearWaveState() {
        this._epoch.fill(0);
        this._arrival.fill(-1);
        this._distance.fill(0);
        this._strength.fill(0);
        this._queuedEpoch.fill(0);
        this._queuedArrival.fill(Infinity);
        this._sourceMark.fill(0);
        if (this._seedUntil) this._seedUntil.fill(-Infinity);
        this._debugReachable?.fill(0);
        this._epochCounter = 0;
        this._sourceSessionActive = false;
        this._lastFreshSeedTime = -Infinity;
        this._circles.length = 0;
        this._clearHeap();
        this._rewriteTextureData();
        if (this._texture instanceof DataTexture) this._texture.needsUpdate = true;
    }

    private _rewriteTextureData() {
        for (let index = 0; index < this._mask.length; index++) {
            const offset = index * 4;
            this._textureData[offset] = this._arrival[index];
            this._textureData[offset + 1] = this._strength[index];
            this._textureData[offset + 2] = this._distance[index];
            this._textureData[offset + 3] = this._mask[index];
        }
    }

    private _syncDebugSeedBuffer() {
        if (this._debugMapEnabled) {
            if (!this._seedUntil || this._seedUntil.length !== this._mask.length) {
                this._seedUntil = new Float32Array(this._mask.length);
                this._seedUntil.fill(-Infinity);
            }
            if (!this._debugReachable || this._debugReachable.length !== this._mask.length) {
                this._debugReachable = new Uint8Array(this._mask.length);
                this._debugDistance = new Float32Array(this._mask.length);
            }
            return;
        }
        this._seedUntil = null;
        this._debugReachable = null;
        this._debugDistance = null;
        this._clearDebugHeap();
        this._debugSeedIndices.length = 0;
        this.debugState.spread_reachable_cells = 0;
    }

    private _injectFreshSeeds(input: GrassPulsePropagationUpdateInput) {
        const values = input.seeds;
        let seedCells = 0;
        let hasFreshSeed = false;
        this._debugSeedIndices.length = 0;
        this._sourceMarkTick++;
        if (this._sourceMarkTick >= 0xffffffff) {
            this._sourceMark.fill(0);
            this._sourceMarkTick = 1;
        }

        for (let offset = 0; offset + 3 < values.length; offset += 4) {
            const age = Math.max(0, Number(values[offset + 3]) || 0);
            if (age > SOURCE_FRESH_TIME) continue;
            const index = this._resolveSeedIndex(Number(values[offset]) || 0, Number(values[offset + 1]) || 0);
            if (index < 0 || this._sourceMark[index] === this._sourceMarkTick) continue;
            const peak = clamp01(Number(values[offset + 2]) || 0);
            // pressure_range.min — только порог запуска острова: ниже него seed нет.
            const pressureK = evaluateGrassPressure(peak, {
                min: input.pulsePressureMin,
                max: input.pulsePressureMax,
            });
            if (pressureK <= 0) continue;
            this._sourceMark[index] = this._sourceMarkTick;
            hasFreshSeed = true;
            seedCells++;
            if (this._debugMapEnabled) this._debugSeedIndices.push(index);
            this._lastSeedFieldX = Number(values[offset]) || 0;
            this._lastSeedFieldZ = Number(values[offset + 1]) || 0;
            this._hasSeed = true;

            if (!this._sourceSessionActive) {
                const sincePreviousSeed = this._lastElapsed - this._lastFreshSeedTime;
                this._epochCounter++;
                this._sourceSessionActive = true;
                // Насыщенность = давление ПЕРВОГО касания сессии, единая по всей
                // волне (движущийся seed её больше не меняет → нет per-frame мозаики).
                // Пол ISLAND_STRENGTH_FLOOR держит слабый импульс видимым.
                // Быстрый re-arm наследует силу прежней сессии: мерцающее касание
                // красит одной силой, без решётки на дизеренной границе сессий.
                if (!(sincePreviousSeed < ISLAND_STRENGTH_HOLD_TIME) || this._sessionStrength <= EPS) {
                    this._sessionStrength = ISLAND_STRENGTH_FLOOR
                        + (1 - ISLAND_STRENGTH_FLOOR) * pressureK;
                }
                this._circles.push({
                    x: this._lastSeedFieldX,
                    z: this._lastSeedFieldZ,
                    start: this._lastElapsed,
                    dieAt: this._lastElapsed,
                    radius: this._lastRadius,
                    reach: this.debugState.spread_reach_world,
                    fullReach: this.debugState.spread_full_reach_world,
                });
                if (this._circles.length > MAX_SESSION_CIRCLES) this._circles.shift();
            }
            const sessionCircle = this._circles[this._circles.length - 1];
            if (sessionCircle) {
                sessionCircle.dieAt = this._lastElapsed
                    + this._getMaxPropagationDuration(input.config)
                    + Math.max(this._lastTravelTime, this._lastFadeInTime)
                    + this._lastReleaseTime;
                sessionCircle.radius = this._lastRadius;
                sessionCircle.reach = this.debugState.spread_reach_world;
                sessionCircle.fullReach = this.debugState.spread_full_reach_world;
            }
            this._lastFreshSeedTime = this._lastElapsed;
            this._queueEvent(
                index,
                this._lastElapsed,
                0,
                this._epochCounter,
                this._sessionStrength,
                this._lastReachWorld,
            );
            if (this._seedUntil) {
                this._seedUntil[index] = this._lastElapsed + 0.24;
            }
        }

        if (!hasFreshSeed
            && this._sourceSessionActive
            && this._lastElapsed - this._lastFreshSeedTime >= SOURCE_REARM_TIME) {
            this._sourceSessionActive = false;
        }
        return seedCells;
    }

    private _rebuildDebugReachable(config: GrassInteractionIslandSpreadConfig) {
        const reachable = this._debugReachable;
        const distance = this._debugDistance;
        if (!reachable || !distance) return;

        reachable.fill(0);
        distance.fill(Infinity);
        this._clearDebugHeap();
        for (let index = 0; index < this._debugSeedIndices.length; index++) {
            const seedIndex = this._debugSeedIndices[index];
            if (seedIndex < 0 || this._mask[seedIndex] === 0 || distance[seedIndex] <= 0) continue;
            distance[seedIndex] = 0;
            this._pushDebugHeap(seedIndex, 0);
        }

        const speed = Math.max(0.1, Number(config.speed) || 0.1);
        const maxPathWorld = this._getMaxPropagationDuration(config) * speed;
        let reachableCount = 0;
        while (this._debugHeapSize > 0) {
            this._popDebugHeap();
            const index = this._debugPoppedIndex;
            const currentDistance = this._debugPoppedDistance;
            if (index < 0 || currentDistance > distance[index] + EPS || currentDistance > maxPathWorld + EPS) continue;
            if (reachable[index] === 0) {
                reachable[index] = 1;
                reachableCount++;
            }
            const x = index % this._resolution;
            const z = Math.floor(index / this._resolution);
            for (let neighborIndex = 0; neighborIndex < PROPAGATION_NEIGHBORS.length; neighborIndex++) {
                const neighbor = PROPAGATION_NEIGHBORS[neighborIndex];
                const target = this._resolveTraversableNeighbor(x, z, neighbor.dx, neighbor.dz);
                if (target < 0) continue;
                const nextDistance = currentDistance + neighbor.cost * this._cellSize;
                if (nextDistance > maxPathWorld + EPS || nextDistance + EPS >= distance[target]) continue;
                distance[target] = nextDistance;
                this._pushDebugHeap(target, nextDistance);
            }
        }
        this.debugState.spread_reachable_cells = reachableCount;
    }

    private _resolveTraversableNeighbor(x: number, z: number, dx: number, dz: number) {
        const targetX = x + dx;
        const targetZ = z + dz;
        if (targetX < 0 || targetX >= this._resolution || targetZ < 0 || targetZ >= this._resolution) return -1;
        const target = targetZ * this._resolution + targetX;
        if (this._mask[target] === 0) return -1;
        if (dx !== 0 && dz !== 0) {
            const sideX = z * this._resolution + targetX;
            const sideZ = targetZ * this._resolution + x;
            if (this._mask[sideX] === 0 && this._mask[sideZ] === 0) return -1;
        }
        return target;
    }

    private _pushDebugHeap(index: number, distance: number) {
        let cursor = this._debugHeapSize++;
        while (cursor > 0) {
            const parent = (cursor - 1) >> 1;
            if (this._debugHeapDistance[parent] <= distance) break;
            this._debugHeapIndex[cursor] = this._debugHeapIndex[parent];
            this._debugHeapDistance[cursor] = this._debugHeapDistance[parent];
            cursor = parent;
        }
        this._debugHeapIndex[cursor] = index;
        this._debugHeapDistance[cursor] = distance;
    }

    private _popDebugHeap() {
        this._debugPoppedIndex = this._debugHeapIndex[0] ?? -1;
        this._debugPoppedDistance = this._debugHeapDistance[0] ?? Infinity;
        const last = --this._debugHeapSize;
        if (last <= 0) return;
        const lastIndex = this._debugHeapIndex[last];
        const lastDistance = this._debugHeapDistance[last];
        let cursor = 0;
        while (true) {
            const left = cursor * 2 + 1;
            if (left >= last) break;
            const right = left + 1;
            const child = right < last && this._debugHeapDistance[right] < this._debugHeapDistance[left]
                ? right
                : left;
            if (this._debugHeapDistance[child] >= lastDistance) break;
            this._debugHeapIndex[cursor] = this._debugHeapIndex[child];
            this._debugHeapDistance[cursor] = this._debugHeapDistance[child];
            cursor = child;
        }
        this._debugHeapIndex[cursor] = lastIndex;
        this._debugHeapDistance[cursor] = lastDistance;
    }

    private _clearDebugHeap() {
        this._debugHeapSize = 0;
        this._debugHeapIndex.length = 0;
        this._debugHeapDistance.length = 0;
        this._debugPoppedIndex = -1;
        this._debugPoppedDistance = Infinity;
    }

    private _resolveSeedIndex(fieldX: number, fieldZ: number) {
        const direct = this._fieldToIndex(fieldX, fieldZ);
        if (direct < 0) return -1;
        // A contact may start Island Influence only in the density cell it
        // actually touched. Snapping a seed to a nearby passable cell lights a
        // new island before the actor reaches it, especially at high speed.
        return this._mask[direct] > 0 ? direct : -1;
    }

    private _fieldToIndex(fieldX: number, fieldZ: number) {
        const minX = this._windowCenterX - this._windowSize * 0.5;
        const minZ = this._windowCenterZ - this._windowSize * 0.5;
        const x = Math.floor((fieldX - minX) / this._cellSize);
        const z = Math.floor((fieldZ - minZ) / this._cellSize);
        if (x < 0 || x >= this._resolution || z < 0 || z >= this._resolution) return -1;
        return z * this._resolution + x;
    }

    private _scheduleReachableEvents(config: GrassInteractionIslandSpreadConfig) {
        const speed = Math.max(0.1, Number(config.speed) || 0.1);
        const maxDistance = getGrassIslandReachWorld(config);
        const stepTime = this._cellSize / speed;
        const eventBudget = Math.max(2048, Math.min(32768, this._mask.length));
        let processed = 0;
        let changed = false;

        // Store future arrival times immediately. The GPU advances the wave from
        // elapsed time, so neighboring cells no longer pop in on 30 Hz CPU ticks.
        while (this._heapSize > 0 && processed < eventBudget) {
            this._popHeap();
            processed++;
            const index = this._poppedIndex;
            const arrival = this._poppedArrival;
            const distance = this._poppedDistance;
            const epoch = this._poppedEpoch;
            const strength = this._poppedStrength;
            if (this._mask[index] === 0 || distance > maxDistance + EPS) continue;
            // queued* owns traversal. A newer contact session may cross a cell
            // whose visible envelope still belongs to an older session.
            if (this._queuedEpoch[index] !== epoch
                || arrival > this._queuedArrival[index] + EPS) {
                continue;
            }

            if (this._shouldReplaceVisibleState(index, arrival)) {
                this._epoch[index] = epoch;
                this._arrival[index] = arrival;
                this._distance[index] = distance;
                this._strength[index] = strength;
                const textureOffset = index * 4;
                this._textureData[textureOffset] = arrival;
                this._textureData[textureOffset + 1] = strength;
                this._textureData[textureOffset + 2] = distance;
                this._textureData[textureOffset + 3] = 1;
                changed = true;
            }

            this._queuePropagationNeighbors(
                index,
                arrival,
                distance,
                epoch,
                strength,
                maxDistance,
                stepTime,
            );
        }
        return changed;
    }

    private _shouldReplaceVisibleState(index: number, arrival: number) {
        const currentArrival = this._arrival[index];
        if (this._epoch[index] === 0 || currentArrival < 0 || this._strength[index] <= EPS) {
            return true;
        }
        // «Клетка отпущена» определяется ТОЙ ЖЕ моделью видимости, что рендер
        // (общий сессионный фейд, waveBirth = arrival - distance/speed). Прежняя
        // per-cell формула недооценивала жизнь внутренних клеток на
        // (reach - distance)/speed, и вторая (слабая) сессия крала ещё
        // светящиеся клетки — тёмные/тусклые квадраты внутри уже залитой зоны
        // при повторном касании.
        if (this._islandGlobalFade(this._lastElapsed, currentArrival, this._distance[index]) <= EPS) {
            return true;
        }
        // const visibleUntil = currentArrival
        //     + Math.max(this._lastTravelTime, this._lastFadeInTime)
        //     + this._lastReleaseTime;
        // if (this._lastElapsed > visibleUntil + EPS) return true;

        // Before either front becomes visible, the earlier arrival may win.
        // Once the incumbent is active, changing arrival would restart fade and
        // create the dark flash seen when two contact sessions overlap.
        return currentArrival > this._lastElapsed + EPS
            && arrival + EPS < currentArrival;
    }

    private _rebuildFrontier(config: GrassInteractionIslandSpreadConfig) {
        const speed = Math.max(0.1, Number(config.speed) || 0.1);
        const maxDistance = getGrassIslandReachWorld(config);
        const stepTime = this._cellSize / speed;
        for (let index = 0; index < this._mask.length; index++) {
            const epoch = this._epoch[index];
            const arrival = this._arrival[index];
            const distance = this._distance[index];
            if (epoch === 0 || arrival < 0 || distance > maxDistance + EPS) continue;
            const strength = this._strength[index];
            this._queuePropagationNeighbors(
                index,
                arrival,
                distance,
                epoch,
                strength,
                maxDistance,
                stepTime,
            );
        }
    }

    private _queuePropagationNeighbors(
        index: number,
        arrival: number,
        distance: number,
        epoch: number,
        strength: number,
        maxDistance: number,
        stepTime: number,
    ) {
        const x = index % this._resolution;
        const z = Math.floor(index / this._resolution);
        for (let neighborIndex = 0; neighborIndex < PROPAGATION_NEIGHBORS.length; neighborIndex++) {
            const neighbor = PROPAGATION_NEIGHBORS[neighborIndex];
            const target = this._resolveTraversableNeighbor(x, z, neighbor.dx, neighbor.dz);
            if (target < 0) continue;
            const nextArrival = arrival + stepTime * neighbor.cost;
            const nextDistance = distance + this._cellSize * neighbor.cost;
            this._queueEvent(target, nextArrival, nextDistance, epoch, strength, maxDistance);
        }
    }

    private _getMaxPropagationDuration(config: GrassInteractionIslandSpreadConfig) {
        const speed = Math.max(0.1, Number(config.speed) || 0.1);
        return Math.max(EPS, getGrassIslandReachWorld(config) / speed);
    }

    private _queueEvent(
        index: number,
        arrival: number,
        distance: number,
        epoch: number,
        strength: number,
        maxDistance: number,
    ) {
        if (index < 0 || index >= this._mask.length || this._mask[index] === 0) return;
        if (distance > maxDistance + EPS) return;
        if (this._queuedEpoch[index] > epoch) return;
        if (this._queuedEpoch[index] === epoch && this._queuedArrival[index] <= arrival + EPS) return;
        this._queuedEpoch[index] = epoch;
        this._queuedArrival[index] = arrival;
        this._pushHeap(index, arrival, distance, epoch, strength);
    }

    private _pushHeap(index: number, arrival: number, distance: number, epoch: number, strength: number) {
        let cursor = this._heapSize++;
        while (cursor > 0) {
            const parent = (cursor - 1) >> 1;
            if (this._heapArrival[parent] <= arrival) break;
            this._copyHeapSlot(parent, cursor);
            cursor = parent;
        }
        this._heapIndex[cursor] = index;
        this._heapArrival[cursor] = arrival;
        this._heapDistance[cursor] = distance;
        this._heapEpoch[cursor] = epoch;
        this._heapStrength[cursor] = strength;
    }

    private _popHeap() {
        this._poppedIndex = this._heapIndex[0];
        this._poppedArrival = this._heapArrival[0];
        this._poppedDistance = this._heapDistance[0];
        this._poppedEpoch = this._heapEpoch[0];
        this._poppedStrength = this._heapStrength[0];
        const last = --this._heapSize;
        if (last <= 0) return;

        const lastIndex = this._heapIndex[last];
        const lastArrival = this._heapArrival[last];
        const lastDistance = this._heapDistance[last];
        const lastEpoch = this._heapEpoch[last];
        const lastStrength = this._heapStrength[last];
        let cursor = 0;
        while (true) {
            const left = cursor * 2 + 1;
            if (left >= last) break;
            const right = left + 1;
            const child = right < last && this._heapArrival[right] < this._heapArrival[left] ? right : left;
            if (this._heapArrival[child] >= lastArrival) break;
            this._copyHeapSlot(child, cursor);
            cursor = child;
        }
        this._heapIndex[cursor] = lastIndex;
        this._heapArrival[cursor] = lastArrival;
        this._heapDistance[cursor] = lastDistance;
        this._heapEpoch[cursor] = lastEpoch;
        this._heapStrength[cursor] = lastStrength;
    }

    private _copyHeapSlot(from: number, to: number) {
        this._heapIndex[to] = this._heapIndex[from];
        this._heapArrival[to] = this._heapArrival[from];
        this._heapDistance[to] = this._heapDistance[from];
        this._heapEpoch[to] = this._heapEpoch[from];
        this._heapStrength[to] = this._heapStrength[from];
    }

    private _heapify() {
        for (let cursor = (this._heapSize >> 1) - 1; cursor >= 0; cursor--) {
            this._siftHeapDown(cursor);
        }
    }

    private _siftHeapDown(cursor: number) {
        const index = this._heapIndex[cursor];
        const arrival = this._heapArrival[cursor];
        const distance = this._heapDistance[cursor];
        const epoch = this._heapEpoch[cursor];
        const strength = this._heapStrength[cursor];
        while (true) {
            const left = cursor * 2 + 1;
            if (left >= this._heapSize) break;
            const right = left + 1;
            const child = right < this._heapSize
                && this._heapArrival[right] < this._heapArrival[left]
                ? right
                : left;
            if (this._heapArrival[child] >= arrival) break;
            this._copyHeapSlot(child, cursor);
            cursor = child;
        }
        this._heapIndex[cursor] = index;
        this._heapArrival[cursor] = arrival;
        this._heapDistance[cursor] = distance;
        this._heapEpoch[cursor] = epoch;
        this._heapStrength[cursor] = strength;
    }

    private _clearHeap() {
        this._heapSize = 0;
        this._heapIndex.length = 0;
        this._heapArrival.length = 0;
        this._heapDistance.length = 0;
        this._heapEpoch.length = 0;
        this._heapStrength.length = 0;
    }

    // Top-down выход клетки (Debug Map + «покрытие»): равномерное тело волны.
    // Бегущий гребень verticalFill и per-cell fade-in убраны — вертикальный
    // reveal корень→кончик остаётся только в 3D-шейдере. Сила единая по сессии,
    // затухание общее (сессионное), а не из центра.
    private _cellOutput(index: number, elapsed: number) {
        const arrival = this._arrival[index];
        const strength = this._strength[index];
        if (arrival < 0 || strength <= EPS || elapsed + EPS < arrival) return 0;
        const distance = this._distance[index];
        const globalFade = this._islandGlobalFade(elapsed, arrival, distance);
        if (globalFade <= EPS) return 0;
        const edgeStrength = this._edgeStrengthAtDistance(distance);
        if (edgeStrength <= EPS) return 0;
        return strength * edgeStrength * globalFade;
    }

    // Общий фейд сессии: вся волна гаснет вместе, а не из центра. waveBirth
    // (= arrival - distance/speed) выводится из уже хранимых каналов, потому что
    // шаг волны stepTime = cellSize/speed даёт arrival = waveBirth + distance/speed.
    // Стационарное касание → единое время фейда; движущееся → мягкий трейлинг.
    private _islandGlobalFade(elapsed: number, arrival: number, distance: number) {
        const sessionAge = Math.max(0, elapsed - arrival) + distance / this._lastSpeed;
        const fadeStartAge = this._lastReachWorld / this._lastSpeed
            + Math.max(this._lastTravelTime, this._lastFadeInTime);
        if (sessionAge <= fadeStartAge) return 1;
        if (this._lastReleaseTime <= EPS) return 0;
        return clamp01(1 - (sessionAge - fadeStartAge) / this._lastReleaseTime);
    }

    // Удержание живой заливки: клетка, чей общий фейд подошёл к порогу release,
    // получает сдвиг arrival вперёд так, чтобы sessionAge остался на пороге.
    // activation (reveal) при этом не перезапускается: возраст остаётся не
    // меньше max(travel, fadeIn) - margin. Работает по 30 Гц тику только при
    // живой сессии; после закрытия сессии фейд идёт штатно от текущих arrival.
    // Держится ТОЛЬКО зона текущего касания — диск reach вокруг последнего
    // seed. Хвост позади полёта гаснет штатно: удержание всего окна копило
    // вечно живое поле при непрерывном автополёте (накопительная мозаика) и
    // сканировало все клетки окна каждый тик. Bbox диска ограничивает скан
    // ~ (2·reach/cell)^2 клеток.
    private _holdVisibleCellsAtCrest() {
        const speed = this._lastSpeed;
        const fadeStartAge = this._lastReachWorld / speed
            + Math.max(this._lastTravelTime, this._lastFadeInTime);
        const margin = 0.05;
        const minX = this._windowCenterX - this._windowSize * 0.5;
        const minZ = this._windowCenterZ - this._windowSize * 0.5;
        const radiusCells = Math.ceil(this._lastReachWorld / this._cellSize) + 1;
        const seedX = Math.floor((this._lastSeedFieldX - minX) / this._cellSize);
        const seedZ = Math.floor((this._lastSeedFieldZ - minZ) / this._cellSize);
        const x0 = Math.max(0, seedX - radiusCells);
        const x1 = Math.min(this._resolution - 1, seedX + radiusCells);
        const z0 = Math.max(0, seedZ - radiusCells);
        const z1 = Math.min(this._resolution - 1, seedZ + radiusCells);
        let changed = false;
        for (let z = z0; z <= z1; z++) {
            const rowOffset = z * this._resolution;
            for (let x = x0; x <= x1; x++) {
                const index = rowOffset + x;
                if (this._mask[index] === 0) continue;
                const arrival = this._arrival[index];
                if (arrival < 0 || this._strength[index] <= EPS) continue;
                if (this._lastElapsed + EPS < arrival) continue;
                const distance = this._distance[index];
                const sessionAge = (this._lastElapsed - arrival) + distance / speed;
                if (sessionAge <= fadeStartAge - margin) continue;
                // Catch-up окно: держим только клетки У ПОРОГА (дрейф между
                // тиками/паузами сессии <= ~0.25 c). Клетка глубже окна уже
                // гаснет или погасла — pin НЕ воскрешает её мгновенной полной
                // яркостью; перезажечь может только настоящий новый фронт.
                if (sessionAge > fadeStartAge + 0.35) continue;
                const pinnedArrival = this._lastElapsed - (fadeStartAge - margin - distance / speed);
                if (pinnedArrival <= arrival + EPS) continue;
                this._arrival[index] = pinnedArrival;
                this._textureData[index * 4] = pinnedArrival;
                changed = true;
            }
        }
        return changed;
    }

    private _edgeStrengthAtDistance(distance: number) {
        const path = Math.max(0, Number(distance) || 0);
        if (path > this._lastReachWorld + EPS) return 0;
        const falloff = Math.min(this._lastReachWorld, this._lastEndFalloffWidth);
        if (falloff <= EPS) return 1;
        return clamp01((this._lastReachWorld - path) / falloff);
    }

    private _syncMetrics(startedAt: number) {
        let activeCells = 0;
        let frontierCells = 0;
        let maxOutput = 0;
        for (let index = 0; index < this._mask.length; index++) {
            if (this._queuedEpoch[index] > 0
                && this._queuedArrival[index] > this._lastElapsed + EPS) {
                frontierCells++;
            }
            const output = this._cellOutput(index, this._lastElapsed);
            if (output <= EPS) continue;
            activeCells++;
            maxOutput = Math.max(maxOutput, output);
        }
        this.debugState.spread_resolution = this._resolution;
        this.debugState.spread_cell_world = this._cellSize;
        this.debugState.spread_radius = this._lastRadius;
        this.debugState.spread_mask_coverage = this._maskCoverage;
        this.debugState.spread_active_cells = activeCells;
        this.debugState.spread_frontier_cells = frontierCells;
        this.debugState.spread_max_output = maxOutput;
        this.debugState.spread_update_ms = startedAt > 0 && typeof performance !== "undefined"
            ? Math.max(0, performance.now() - startedAt)
            : 0;
    }
}
