import type { WebGLRenderer } from "three";

/**
 * Профилировщик воды: GPU-время draw'ов воды через EXT_disjoint_timer_query_webgl2
 * (begin/end вокруг каждого draw в onBeforeRender/onAfterRender), CPU-время
 * update/cull, p50/p95 времени кадра по кольцу из 120 кадров и A/B-замер
 * «вода скрыта → вода видна» без записи в config. Всё выключено, пока
 * `debug.profiler` = false: ни query, ни performance.now() в кадре.
 */

export type WaterAbPhase = "idle" | "warmup_off" | "off" | "warmup_on" | "on" | "done";

export type WaterProfilerState = {
    gpu_available: string;
    gpu_ms: number;
    gpu_last_ms: number;
    cpu_update_ms: number;
    cpu_cull_ms: number;
    frame_p50_ms: number;
    frame_p95_ms: number;
    ab_phase: WaterAbPhase;
    ab_off_p50: number;
    ab_off_p95: number;
    ab_on_p50: number;
    ab_on_p95: number;
    ab_delta_p50: number;
    ab_delta_p95: number;
};

const FRAME_RING = 120;
// Результаты query приходят с задержкой в несколько кадров (в скрытой вкладке —
// пачками); пул ограничивает число одновременно висящих query.
const QUERY_POOL = 32;
const AB_WARMUP_S = 0.6;

type PendingQuery = { query: WebGLQuery; frame: number };

const now = () => (typeof performance !== "undefined" ? performance.now() : 0);

function percentile(sorted: Float64Array, count: number, p: number) {
    if (count <= 0) return 0;
    const index = Math.min(count - 1, Math.max(0, Math.round((count - 1) * p)));
    return sorted[index];
}

export class WaterProfiler {
    enabled = false;
    readonly state: WaterProfilerState = {
        gpu_available: "выкл",
        gpu_ms: 0,
        gpu_last_ms: 0,
        cpu_update_ms: 0,
        cpu_cull_ms: 0,
        frame_p50_ms: 0,
        frame_p95_ms: 0,
        ab_phase: "idle",
        ab_off_p50: 0,
        ab_off_p95: 0,
        ab_on_p50: 0,
        ab_on_p95: 0,
        ab_delta_p50: 0,
        ab_delta_p95: 0,
    };

    private _gl: WebGL2RenderingContext | null = null;
    private _ext: any = null;
    private _extChecked = false;
    private _pool: WebGLQuery[] = [];
    private _pending: PendingQuery[] = [];
    private _active: WebGLQuery | null = null;
    private _frame = 0;
    private _frameIssued = 0;
    private _frameResolved = 0;
    private _frameResolvedIndex = -1;
    private _frameMs = 0;
    private readonly _issuedByFrame = new Map<number, number>();

    private readonly _frameRing = new Float64Array(FRAME_RING);
    private readonly _sortScratch = new Float64Array(FRAME_RING);
    private _frameRingCount = 0;
    private _frameRingHead = 0;
    private _frameSinceStats = 0;

    private _abDurationS = 3;
    private _abElapsed = 0;
    private readonly _abSamples: number[] = [];
    private _abHide = false;

    // ------------------------------------------------------------------
    // Frame lifecycle (вызывается из Water.update)
    // ------------------------------------------------------------------

    /** Начало кадра воды: закрывает учёт прошлого кадра, двигает A/B. */
    beginFrame(deltaS: number) {
        this._frame++;
        if (this.enabled) this._pushFrameDelta(deltaS);
        // Уже выданные query добираем и после выключения, чтобы не копить их.
        if (this._pending.length > 0) this._poll();
        this._advanceAb(deltaS);
    }

    setCpuUpdateMs(ms: number) {
        this.state.cpu_update_ms += (ms - this.state.cpu_update_ms) * 0.15;
    }

    setCpuCullMs(ms: number) {
        this.state.cpu_cull_ms += (ms - this.state.cpu_cull_ms) * 0.15;
    }

    /** performance.now() только при включённом профилировщике. */
    stamp() {
        return this.enabled ? now() : 0;
    }

    // ------------------------------------------------------------------
    // GPU timer around a draw
    // ------------------------------------------------------------------

    beginGpu(renderer: WebGLRenderer) {
        if (!this.enabled || this._active) return;
        const ext = this._ensureExtension(renderer);
        if (!ext || !this._gl) return;
        const gl = this._gl;
        let query = this._pool.pop() ?? null;
        if (!query) {
            if (this._pending.length >= QUERY_POOL) return;
            query = gl.createQuery();
            if (!query) return;
        }
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        this._active = query;
    }

    endGpu() {
        if (!this._active || !this._gl || !this._ext) return;
        this._gl.endQuery(this._ext.TIME_ELAPSED_EXT);
        this._gl.flush();
        this._pending.push({ query: this._active, frame: this._frame });
        this._issuedByFrame.set(this._frame, (this._issuedByFrame.get(this._frame) ?? 0) + 1);
        this._active = null;
    }

    // ------------------------------------------------------------------
    // A/B: вода скрыта → вода видна, p50/p95 каждой фазы
    // ------------------------------------------------------------------

    startAb(durationS = 3) {
        this._abDurationS = Math.max(0.5, durationS);
        this._abElapsed = 0;
        this._abSamples.length = 0;
        this.state.ab_phase = "warmup_off";
        this._abHide = true;
    }

    /** true — на время A/B меши воды нужно скрыть (config не трогается). */
    get abHideWater() {
        return this._abHide;
    }

    dispose() {
        const gl = this._gl;
        if (gl) {
            for (const q of this._pool) gl.deleteQuery(q);
            for (const p of this._pending) gl.deleteQuery(p.query);
        }
        this._pool = [];
        this._pending = [];
        this._active = null;
        this._issuedByFrame.clear();
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private _ensureExtension(renderer: WebGLRenderer) {
        if (this._extChecked) return this._ext;
        this._extChecked = true;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        this._gl = gl;
        const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        this._ext = ext;
        this.state.gpu_available = ext ? "да" : "нет (браузер без EXT_disjoint_timer_query_webgl2 — только A/B кадра)";
        return ext;
    }

    private _poll() {
        const gl = this._gl;
        const ext = this._ext;
        if (!gl || !ext || this._pending.length === 0) return;
        // getQueryParameter — синхронный round-trip в GPU-процесс: опрашиваем только
        // самые старые query и останавливаемся на первой неготовой (младшие тоже не
        // готовы). Иначе десятки sync-вызовов за кадр блокируют main thread.
        let disjointChecked = false;
        let disjoint = false;
        let resolved = 0;
        while (this._pending.length > 0 && resolved < 6) {
            const item = this._pending[0];
            const available = gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE);
            if (!available) break;
            if (!disjointChecked) {
                disjointChecked = true;
                disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT);
            }
            const ns = disjoint ? 0 : Number(gl.getQueryParameter(item.query, gl.QUERY_RESULT));
            this._accumulate(item.frame, ns / 1e6, !disjoint);
            this._pool.push(item.query);
            this._pending.shift();
            resolved++;
        }
        // Забытые кадры (например, потеря контекста): не копим карту бесконечно.
        if (this._issuedByFrame.size > QUERY_POOL * 2) {
            const oldest = this._frame - QUERY_POOL * 2;
            this._issuedByFrame.forEach((_value, key) => {
                if (key < oldest) this._issuedByFrame.delete(key);
            });
        }
    }

    private _accumulate(frame: number, ms: number, valid: boolean) {
        if (frame !== this._frameResolvedIndex) {
            this._frameResolvedIndex = frame;
            this._frameResolved = 0;
            this._frameMs = 0;
        }
        this._frameResolved++;
        this._frameMs += ms;
        const issued = this._issuedByFrame.get(frame) ?? 0;
        if (this._frameResolved >= issued) {
            this._issuedByFrame.delete(frame);
            if (valid) {
                this.state.gpu_last_ms = this._frameMs;
                this.state.gpu_ms += (this._frameMs - this.state.gpu_ms) * 0.1;
            }
        }
    }

    private _pushFrameDelta(deltaS: number) {
        const ms = Math.max(0, deltaS) * 1000;
        if (ms <= 0) return;
        this._frameRing[this._frameRingHead] = ms;
        this._frameRingHead = (this._frameRingHead + 1) % FRAME_RING;
        this._frameRingCount = Math.min(FRAME_RING, this._frameRingCount + 1);
        this._frameSinceStats++;
        if (this._frameSinceStats >= 20) {
            this._frameSinceStats = 0;
            const count = this._frameRingCount;
            for (let i = 0; i < count; i++) this._sortScratch[i] = this._frameRing[i];
            const view = this._sortScratch.subarray(0, count);
            view.sort();
            this.state.frame_p50_ms = percentile(view, count, 0.5);
            this.state.frame_p95_ms = percentile(view, count, 0.95);
        }
    }

    private _advanceAb(deltaS: number) {
        const phase = this.state.ab_phase;
        if (phase === "idle" || phase === "done") {
            this._abHide = false;
            return;
        }
        this._abElapsed += Math.max(0, deltaS);
        const ms = Math.max(0, deltaS) * 1000;
        if (phase === "warmup_off") {
            this._abHide = true;
            if (this._abElapsed >= AB_WARMUP_S) {
                this._abElapsed = 0;
                this._abSamples.length = 0;
                this.state.ab_phase = "off";
            }
            return;
        }
        if (phase === "off") {
            this._abHide = true;
            if (ms > 0) this._abSamples.push(ms);
            if (this._abElapsed >= this._abDurationS) {
                const sorted = Float64Array.from(this._abSamples).sort();
                this.state.ab_off_p50 = percentile(sorted, sorted.length, 0.5);
                this.state.ab_off_p95 = percentile(sorted, sorted.length, 0.95);
                this._abElapsed = 0;
                this._abSamples.length = 0;
                this.state.ab_phase = "warmup_on";
            }
            return;
        }
        if (phase === "warmup_on") {
            this._abHide = false;
            if (this._abElapsed >= AB_WARMUP_S) {
                this._abElapsed = 0;
                this._abSamples.length = 0;
                this.state.ab_phase = "on";
            }
            return;
        }
        // on
        this._abHide = false;
        if (ms > 0) this._abSamples.push(ms);
        if (this._abElapsed >= this._abDurationS) {
            const sorted = Float64Array.from(this._abSamples).sort();
            this.state.ab_on_p50 = percentile(sorted, sorted.length, 0.5);
            this.state.ab_on_p95 = percentile(sorted, sorted.length, 0.95);
            this.state.ab_delta_p50 = this.state.ab_on_p50 - this.state.ab_off_p50;
            this.state.ab_delta_p95 = this.state.ab_on_p95 - this.state.ab_off_p95;
            this._abSamples.length = 0;
            this.state.ab_phase = "done";
        }
    }
}
