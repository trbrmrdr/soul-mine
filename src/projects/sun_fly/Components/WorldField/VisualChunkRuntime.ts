import { Box3, Camera, Frustum, Matrix4, Vector3 } from "three";
import { FolderApi } from "tweakpane";
import options from "../../options";
import { normalizeChSize } from "../../config";
import { WorldField } from "./WorldField";
import { perfMonitor } from "../PerfMonitor";

// Phase 1 (VisualChunkRuntime plan): read-only слой видимости/LOD/fade/seed
// поверх WorldField. WorldField остаётся camera-independent data core;
// камера попадает в визуальные слои ТОЛЬКО отсюда. Прототип ничего не рендерит
// и не переключает потребителей — он считает visible set и публикует мониторы.

export type VisualLodBand = "near" | "mid" | "far";

// 'field-chunk' — слой привязан к идентичности чанка (Grass, wake-текстуры).
// 'lattice-slot' — слой живёт на статичной решётке (MorphMesh): runtime даёт
// только visibility/LOD по мировой позиции, без стабильного chunk identity.
export type VisualChunkBinding = "field-chunk" | "lattice-slot";

export interface VisualChunkInfo {
    key: string;
    chunkX: number;
    chunkZ: number;
    revision: number;
    centerWorld: Vector3;
    bounds: Box3;
    distanceCh: number;
    lod: VisualLodBand;
    fade: number;
    seed: number;
    seed01: number;
    inFrustum: boolean;
    visible: boolean;
}

export interface VisualChunkDensityConfig {
    perChunk: number;
    lodScaleMid?: number;
    lodScaleFar?: number;
}

export interface VisualChunkDomainSummary {
    centerChunkX: number;
    centerChunkZ: number;
    chunkSize: number;
    windowChunks: number;
    innerChunks: number;
    fadeChunks: number;
    farWorld: number;
    fieldShift: Vector3;
}

type VisualChunkRuntimeConfig = {
    enabled: boolean;
    debug_draw: boolean;
    inner_ch: number;
    fade_ch: number;
    near_ch: number;
    mid_ch: number;
    hysteresis_ch: number;
    bounds_pad: number;
};

let visual_chunk_runtime_config: VisualChunkRuntimeConfig = {
    enabled: true,
    debug_draw: false,
    inner_ch: 5,
    fade_ch: 2,
    near_ch: 1,
    mid_ch: 3,
    hysteresis_ch: 0.5,
    bounds_pad: 0.25,
};

const smoothstep01 = (t: number) => {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
};

export class VisualChunkRuntime {
    static guiFolder: FolderApi | null = null;

    readonly worldField: WorldField;
    readonly config: VisualChunkRuntimeConfig;

    // Мониторы (плоский объект — для tweakpane addMonitor).
    readonly monitors = {
        active: 0,
        visible: 0,
        culled: 0,
        near: 0,
        mid: 0,
        far: 0,
        cpu_ms: 0,
    };

    private readonly _chunkPool = new Map<string, VisualChunkInfo>();
    private readonly _visibleChunks: VisualChunkInfo[] = [];
    private readonly _allChunks: VisualChunkInfo[] = [];
    private readonly _heightRangeCache = new Map<string, { revision: number; min: number; max: number }>();
    private readonly _frustum = new Frustum();
    private readonly _projScreenMatrix = new Matrix4();
    private readonly _cameraWorldInverse = new Matrix4();
    private readonly _fieldShift = new Vector3();
    private readonly _tmpBox = new Box3();
    private readonly _domainSummary: VisualChunkDomainSummary = {
        centerChunkX: 0,
        centerChunkZ: 0,
        chunkSize: 1,
        windowChunks: 1,
        innerChunks: 1,
        fadeChunks: 0,
        farWorld: 0,
        fieldShift: new Vector3(),
    };
    private _frameActive = false;
    private _revisionStamp = 0;

    constructor(worldField: WorldField) {
        this.worldField = worldField;
        this.config = options.Read("-visual_chunk_runtime", visual_chunk_runtime_config, true);
        this._normalizeConfig();
    }

    // Детерминированный per-chunk seed — закрывает дыру CHUNK_SYSTEM.md
    // («отдельного seed ещё нет»). Любой слой обязан скаттерить от него,
    // а не от Math.random, иначе чанк «пересыпается» при повторном входе.
    static hashChunkSeed(chunkX: number, chunkZ: number, layerSalt = 0) {
        // Ненулевой стартовый констант: иначе чанк (0,0) с salt 0 получает seed 0.
        let h = 0x6A09E667
            ^ Math.imul(chunkX | 0, 0x9E3779B1)
            ^ Math.imul(chunkZ | 0, 0x85EBCA77)
            ^ Math.imul(layerSalt | 0, 0xC2B2AE3D);
        h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
        h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
        h ^= h >>> 15;
        return h >>> 0;
    }

    getChunkSeed(chunkX: number, chunkZ: number, layerSalt = 0) {
        return VisualChunkRuntime.hashChunkSeed(chunkX, chunkZ, layerSalt);
    }

    beginFrame(camera: Camera | null, _focusWorld: Vector3 | null = null, _delta = 0) {
        const start = performance.now();
        this._frameActive = false;
        this._visibleChunks.length = 0;
        this._allChunks.length = 0;

        const worldField = this.worldField;
        if (!this.config.enabled || !camera || !worldField.chunkConfig.enabled || worldField.activeChunks.size === 0) {
            this._chunkPool.clear();
            this._syncMonitors(start);
            return;
        }

        this._frameActive = true;
        this._revisionStamp++;

        // matrixWorldInverse камеры может быть несвежей в середине кадра
        // (hero двигает камеру до рендера) — считаем inverse сами.
        camera.updateMatrixWorld();
        this._cameraWorldInverse.copy(camera.matrixWorld).invert();
        this._projScreenMatrix.multiplyMatrices(camera.projectionMatrix, this._cameraWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

        worldField.getFieldShiftWorld(1, this._fieldShift);

        const chunkSize = Math.max(1, worldField.chunkConfig.chunkSize);
        const centerChunkX = worldField.chunkDebug.centerChunkX;
        const centerChunkZ = worldField.chunkDebug.centerChunkZ;
        const worldChSize = normalizeChSize(worldField.chunkConfig.ch_size, 1);
        const innerCh = Math.min(normalizeChSize(this.config.inner_ch, 1), worldChSize);
        const innerRadius = Math.floor(innerCh * 0.5);
        const fadeCh = Math.max(0, this.config.fade_ch);
        const nearCh = Math.max(0, this.config.near_ch);
        const midCh = Math.max(nearCh, this.config.mid_ch);
        const hysteresisWorld = Math.max(0, this.config.hysteresis_ch) * chunkSize;
        const boundsPad = Math.max(0, this.config.bounds_pad);
        const origin = worldField.origin;

        let near = 0, mid = 0, far = 0, culled = 0;

        worldField.activeChunks.forEach(chunk => {
            let info = this._chunkPool.get(chunk.key);
            if (!info) {
                info = {
                    key: chunk.key,
                    chunkX: chunk.chunkX,
                    chunkZ: chunk.chunkZ,
                    revision: -1,
                    centerWorld: new Vector3(),
                    bounds: new Box3(),
                    distanceCh: 0,
                    lod: "far",
                    fade: 0,
                    seed: 0,
                    seed01: 0,
                    inFrustum: false,
                    visible: false,
                };
                this._chunkPool.set(chunk.key, info);
            }
            (info as VisualChunkInfo & { _stamp?: number })._stamp = this._revisionStamp;

            const range = this._getHeightRange(chunk.key, chunk.revision, chunk.heights);
            const half = chunk.size * 0.5;
            const worldCenterX = origin.x + chunk.centerX + this._fieldShift.x;
            const worldCenterZ = origin.z + chunk.centerZ + this._fieldShift.z;
            const minY = origin.y + range.min - boundsPad;
            const maxY = origin.y + range.max + boundsPad;

            if (info.revision !== chunk.revision) {
                info.revision = chunk.revision;
                info.seed = VisualChunkRuntime.hashChunkSeed(chunk.chunkX, chunk.chunkZ);
                info.seed01 = info.seed / 0x100000000;
            }
            info.chunkX = chunk.chunkX;
            info.chunkZ = chunk.chunkZ;
            info.centerWorld.set(worldCenterX, (minY + maxY) * 0.5, worldCenterZ);
            info.bounds.min.set(worldCenterX - half - boundsPad, minY, worldCenterZ - half - boundsPad);
            info.bounds.max.set(worldCenterX + half + boundsPad, maxY, worldCenterZ + half + boundsPad);

            info.distanceCh = Math.max(
                Math.abs(chunk.chunkX - centerChunkX),
                Math.abs(chunk.chunkZ - centerChunkZ),
            );

            // Пространственный fade по образцу WorldVisualLab._getWindowFade
            // (Chebyshev + smoothstep по fade band).
            if (info.distanceCh <= innerRadius) {
                info.fade = 1;
            } else if (fadeCh <= 0 || info.distanceCh >= innerRadius + fadeCh) {
                info.fade = 0;
            } else {
                info.fade = smoothstep01(1 - (info.distanceCh - innerRadius) / fadeCh);
            }

            info.lod = info.distanceCh <= nearCh ? "near" : info.distanceCh <= midCh ? "mid" : "far";

            // Двухпороговый hysteresis против мигания на границе фрустума:
            // видимый чанк тестируется расширенным box'ом и выключается позже,
            // чем включается невидимый.
            const wasVisible = info.inFrustum;
            if (wasVisible && hysteresisWorld > 0) {
                this._tmpBox.copy(info.bounds).expandByScalar(hysteresisWorld);
                info.inFrustum = this._frustum.intersectsBox(this._tmpBox);
            } else {
                info.inFrustum = this._frustum.intersectsBox(info.bounds);
            }

            info.visible = info.inFrustum && info.fade > 0;

            this._allChunks.push(info);
            if (info.visible) {
                this._visibleChunks.push(info);
                if (info.lod === "near") near++;
                else if (info.lod === "mid") mid++;
                else far++;
            } else {
                culled++;
            }
        });

        // Чанки, ушедшие из активного окна, освобождаем из пула.
        this._chunkPool.forEach((info, key) => {
            if ((info as VisualChunkInfo & { _stamp?: number })._stamp !== this._revisionStamp) {
                this._chunkPool.delete(key);
                this._heightRangeCache.delete(key);
            }
        });

        this._visibleChunks.sort((a, b) => a.distanceCh - b.distanceCh);

        this._domainSummary.centerChunkX = centerChunkX;
        this._domainSummary.centerChunkZ = centerChunkZ;
        this._domainSummary.chunkSize = chunkSize;
        this._domainSummary.windowChunks = worldChSize;
        this._domainSummary.innerChunks = innerCh;
        this._domainSummary.fadeChunks = fadeCh;
        this._domainSummary.farWorld = (innerRadius + fadeCh + 0.5) * chunkSize;
        this._domainSummary.fieldShift.copy(this._fieldShift);

        this.monitors.near = near;
        this.monitors.mid = mid;
        this.monitors.far = far;
        this.monitors.culled = culled;
        this._syncMonitors(start);
    }

    // Отсортировано по distanceCh (ближние — первыми).
    getVisibleChunks(): readonly VisualChunkInfo[] {
        return this._visibleChunks;
    }

    getAllChunks(): readonly VisualChunkInfo[] {
        return this._allChunks;
    }

    getChunkFade(chunk: VisualChunkInfo) {
        return chunk.fade;
    }

    getLodBand(chunk: VisualChunkInfo): VisualLodBand {
        return chunk.lod;
    }

    getChunkBudget(chunk: VisualChunkInfo, density: VisualChunkDensityConfig) {
        const lodScale = chunk.lod === "near"
            ? 1
            : chunk.lod === "mid"
                ? (density.lodScaleMid ?? 0.6)
                : (density.lodScaleFar ?? 0.3);
        return Math.max(0, Math.round(density.perChunk * chunk.fade * lodScale));
    }

    // Для screen-space потребителей (CloudScreenPass): не список чанков,
    // а сводка домена — окно/fade в чанках, дальняя граница, field shift.
    getDomainSummary(): Readonly<VisualChunkDomainSummary> {
        return this._domainSummary;
    }

    get frameActive() {
        return this._frameActive;
    }

    initGUI() {
        if (VisualChunkRuntime.guiFolder) return VisualChunkRuntime.guiFolder;

        const folder = VisualChunkRuntime.guiFolder = options.gui.addFolder({
            title: "Visual runtime (proto)",
            expanded: false,
        });

        const _save = () => {
            this._normalizeConfig();
            visual_chunk_runtime_config = options.Set("-visual_chunk_runtime", this.config);
        };

        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", _save);
        folder.addInput(this.config, "debug_draw", { label: "debug draw" }).on("change", _save);
        folder.addInput(this.config, "inner_ch", { label: "inner_ch", min: 1, max: 31, step: 2 }).on("change", _save);
        folder.addInput(this.config, "fade_ch", { label: "fade_ch", min: 0, max: 8, step: 1 }).on("change", _save);
        folder.addInput(this.config, "near_ch", { label: "near_ch", min: 0, max: 8, step: 1 }).on("change", _save);
        folder.addInput(this.config, "mid_ch", { label: "mid_ch", min: 0, max: 15, step: 1 }).on("change", _save);
        folder.addInput(this.config, "hysteresis_ch", { label: "hysteresis", min: 0, max: 4, step: 0.25 }).on("change", _save);

        folder.addMonitor(this.monitors, "active", { label: "active", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "visible", { label: "visible", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "culled", { label: "culled", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "near", { label: "near", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "mid", { label: "mid", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "far", { label: "far", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.monitors, "cpu_ms", { label: "cpu ms", format: (v: number) => v.toFixed(3) });

        return folder;
    }

    dispose() {
        this._chunkPool.clear();
        this._heightRangeCache.clear();
        this._visibleChunks.length = 0;
        this._allChunks.length = 0;
        this._frameActive = false;
    }

    private _normalizeConfig() {
        this.config.inner_ch = normalizeChSize(this.config.inner_ch, visual_chunk_runtime_config.inner_ch);
        this.config.fade_ch = Math.max(0, Math.min(8, Math.round(Number(this.config.fade_ch) || 0)));
        this.config.near_ch = Math.max(0, Math.min(8, Math.round(Number(this.config.near_ch) || 0)));
        this.config.mid_ch = Math.max(this.config.near_ch, Math.min(15, Math.round(Number(this.config.mid_ch) || 0)));
        this.config.hysteresis_ch = Math.max(0, Math.min(4, Number(this.config.hysteresis_ch) || 0));
        this.config.bounds_pad = Math.max(0, Number(this.config.bounds_pad) || 0);
    }

    // Y-границы чанка из реальных высот (кэш по revision) — bounds честные,
    // в отличие от плоских bounds секторных мешей MorphMesh.
    private _getHeightRange(key: string, revision: number, heights: Float32Array) {
        let range = this._heightRangeCache.get(key);
        if (range && range.revision === revision) return range;

        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        for (let i = 0; i < heights.length; i++) {
            const h = heights[i];
            if (h < min) min = h;
            if (h > max) max = h;
        }
        if (!Number.isFinite(min) || !Number.isFinite(max)) {
            min = 0;
            max = 0;
        }

        range = { revision, min, max };
        this._heightRangeCache.set(key, range);
        return range;
    }

    private _syncMonitors(startMs: number) {
        this.monitors.active = this._allChunks.length;
        this.monitors.visible = this._visibleChunks.length;
        if (!this._frameActive) {
            this.monitors.culled = 0;
            this.monitors.near = 0;
            this.monitors.mid = 0;
            this.monitors.far = 0;
        }
        const cpuMs = performance.now() - startMs;
        this.monitors.cpu_ms += (cpuMs - this.monitors.cpu_ms) * 0.12;
        perfMonitor.gauge("vcr_cpu_ms", this.monitors.cpu_ms);
    }
}
