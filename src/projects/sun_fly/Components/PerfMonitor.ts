import type { FolderApi } from "tweakpane";
import { addConfigDescriptionList } from "../../../base/tweakpane/TweakpaneTools";
import { PERF_MONITOR_INFO } from "./PerfMonitorGuiMeta";

// Phase 0 инструментация (VisualChunkRuntime plan).
// Лёгкий сборщик метрик кадра: секционные CPU-тайминги, счётчики rebuild'ов,
// gauge-значения (байты загрузок) и totals из renderer.info за весь кадр
// (включая все прогоны composer'а). Никакой логики рендера здесь нет —
// только замеры, чтобы фазы оптимизаций сравнивались против baseline.

type RendererInfoLike = {
    info: {
        autoReset: boolean;
        reset: () => void;
        render: { calls: number; triangles: number };
        memory?: { geometries: number; textures: number };
    };
};

type SectionState = {
    msThisFrame: number;
    smoothed: number;
};

const FRAME_RING_SIZE = 120;
const SMOOTH_K = 0.12;

class PerfMonitorImpl {
    enabled = true;

    // Плоская модель для tweakpane-мониторов: ключи фиксируются в initGUI.
    readonly view: Record<string, number> = {
        frame_ms: 0,
        frame_p95: 0,
        draw_calls: 0,
        triangles: 0,
    };

    private readonly _sections = new Map<string, SectionState>();
    private readonly _starts = new Map<string, number>();
    private readonly _counters = new Map<string, number>();
    private readonly _gauges = new Map<string, number>();
    private readonly _frameRing = new Float32Array(FRAME_RING_SIZE);
    private _frameRingIndex = 0;
    private _frameRingFilled = 0;
    private _p95Cooldown = 0;
    private _frameStart = 0;
    private _infoAutoResetPatched = false;

    frameBegin(renderer: RendererInfoLike | null = null) {
        if (!this.enabled) {
            this._restoreInfoAutoReset(renderer);
            return;
        }
        this._frameStart = performance.now();
        this._sections.forEach(section => { section.msThisFrame = 0; });

        // Composer рендерит несколько pass'ов за кадр; авто-сброс info оставил бы
        // только последний. Сбрасываем вручную в начале кадра и читаем totals в конце.
        if (renderer) {
            renderer.info.autoReset = false;
            renderer.info.reset();
            this._infoAutoResetPatched = true;
        }
    }

    begin(name: string) {
        if (!this.enabled) return;
        this._starts.set(name, performance.now());
    }

    end(name: string) {
        if (!this.enabled) return;
        const start = this._starts.get(name);
        if (start == null) return;
        this._starts.delete(name);
        this._ensureSection(name).msThisFrame += performance.now() - start;
    }

    time<T>(name: string, fn: () => T): T {
        this.begin(name);
        try {
            return fn();
        } finally {
            this.end(name);
        }
    }

    count(name: string, inc = 1) {
        if (!this.enabled) return;
        this._counters.set(name, (this._counters.get(name) ?? 0) + inc);
    }

    gauge(name: string, value: number) {
        if (!this.enabled) return;
        this._gauges.set(name, value);
    }

    frameEnd(renderer: RendererInfoLike | null = null) {
        if (!this.enabled) return;

        const frameMs = performance.now() - this._frameStart;
        this._frameRing[this._frameRingIndex] = frameMs;
        this._frameRingIndex = (this._frameRingIndex + 1) % FRAME_RING_SIZE;
        this._frameRingFilled = Math.min(FRAME_RING_SIZE, this._frameRingFilled + 1);

        this.view.frame_ms += (frameMs - this.view.frame_ms) * SMOOTH_K;
        if (--this._p95Cooldown <= 0) {
            this._p95Cooldown = 30;
            this.view.frame_p95 = this._computeP95();
        }

        if (renderer) {
            this.view.draw_calls = renderer.info.render.calls;
            this.view.triangles = renderer.info.render.triangles;
        }

        this._sections.forEach((section, name) => {
            section.smoothed += (section.msThisFrame - section.smoothed) * SMOOTH_K;
            this.view[`ms_${name}`] = section.smoothed;
        });
        this._counters.forEach((value, name) => { this.view[`n_${name}`] = value; });
        this._gauges.forEach((value, name) => { this.view[`g_${name}`] = value; });
    }

    // Ключи должны существовать в view до addMonitor, поэтому GUI получает
    // явный список секций/счётчиков/гейджей, которые пишет draw-цикл.
    initGUI(
        parent: { addFolder: (params: { title: string; expanded?: boolean }) => FolderApi },
        layout: { sections?: string[]; counters?: string[]; gauges?: string[] } = {},
    ) {
        const folder = parent.addFolder({ title: "Perf (phase 0)", expanded: false });

        // ⓘ: что значит каждая метрика и как по ней искать бутылочное горлышко.
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: PERF_MONITOR_INFO,
        });

        folder.addInput(this, "enabled", { label: "enabled" });
        folder.addMonitor(this.view, "frame_ms", { label: "frame ms", format: (v: number) => v.toFixed(2) });
        folder.addMonitor(this.view, "frame_p95", { label: "frame p95", format: (v: number) => v.toFixed(2) });
        folder.addMonitor(this.view, "draw_calls", { label: "draw calls", format: (v: number) => v.toFixed(0) });
        folder.addMonitor(this.view, "triangles", { label: "triangles", format: (v: number) => v.toFixed(0) });

        (layout.sections ?? []).forEach(name => {
            this._ensureSection(name);
            this.view[`ms_${name}`] = this.view[`ms_${name}`] ?? 0;
            folder.addMonitor(this.view, `ms_${name}`, { label: `${name} ms`, format: (v: number) => v.toFixed(2) });
        });
        (layout.counters ?? []).forEach(name => {
            this.view[`n_${name}`] = this.view[`n_${name}`] ?? 0;
            folder.addMonitor(this.view, `n_${name}`, { label: name, format: (v: number) => v.toFixed(0) });
        });
        (layout.gauges ?? []).forEach(name => {
            this.view[`g_${name}`] = this.view[`g_${name}`] ?? 0;
            folder.addMonitor(this.view, `g_${name}`, { label: name, format: (v: number) => v.toFixed(2) });
        });

        folder.addButton({ title: "log snapshot" }).on("click", () => {
            const snapshot = JSON.stringify(this.view, (_k, v) => typeof v === "number" ? Number(v.toFixed(3)) : v, 2);
            console.log("[PerfMonitor]", snapshot);
            navigator.clipboard?.writeText(snapshot);
        });

        return folder;
    }

    private _ensureSection(name: string) {
        let section = this._sections.get(name);
        if (!section) {
            section = { msThisFrame: 0, smoothed: 0 };
            this._sections.set(name, section);
        }
        return section;
    }

    private _computeP95() {
        if (!this._frameRingFilled) return 0;
        const sorted = Array.from(this._frameRing.subarray(0, this._frameRingFilled)).sort((a, b) => a - b);
        const index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
        return sorted[index];
    }

    private _restoreInfoAutoReset(renderer: RendererInfoLike | null) {
        if (!this._infoAutoResetPatched || !renderer) return;
        renderer.info.autoReset = true;
        this._infoAutoResetPatched = false;
    }
}

export const perfMonitor = new PerfMonitorImpl();
