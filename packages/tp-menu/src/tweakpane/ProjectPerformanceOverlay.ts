import "./ProjectPerformanceOverlay.scss";

export type ProjectPerformanceFrameStats = {
    fps: number;
    frameMs: number;
    rawFrameMs?: number;
    peakFrameMs?: number;
};

export type ProjectRendererStats = {
    calls: number;
    triangles: number;
    textures: number;
    geometries: number;
};

type HeapStats = {
    usedMb: number;
    limitMb: number;
};

type MetricRow = {
    root: HTMLDivElement;
    value: HTMLSpanElement;
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D | null;
};

const SAMPLE_INTERVAL_MS = 250;
const HISTORY_SIZE = 96;
const FRAME_BUDGET_MS = 1000 / 60;
const GRAPH_COLORS = {
    fps: "#75e087",
    frame: "#ffd166",
    memory: "#62b8ff",
} as const;

function finite(value: unknown, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function formatCount(value: number) {
    const safe = Math.max(0, finite(value));
    if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}m`;
    if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}k`;
    return Math.round(safe).toString();
}

function nextGraphScale(value: number, scales: readonly number[]) {
    const safe = Math.max(0, finite(value));
    return scales.find((scale) => safe <= scale) ?? scales[scales.length - 1];
}

function createMetricRow(label: string, color: string): MetricRow {
    const root = document.createElement("div");
    root.className = "project-performance-overlay-metric";

    const header = document.createElement("div");
    header.className = "project-performance-overlay-metric-header";
    const name = document.createElement("span");
    name.className = "project-performance-overlay-metric-name";
    name.textContent = label;
    name.style.setProperty("--performance-metric-color", color);
    const value = document.createElement("span");
    value.className = "project-performance-overlay-metric-value";
    header.append(name, value);

    const canvas = document.createElement("canvas");
    canvas.className = "project-performance-overlay-graph";
    root.append(header, canvas);
    return { root, value, canvas, context: canvas.getContext("2d") };
}

export class ProjectPerformanceOverlay {
    private readonly _root = document.createElement("div");
    private readonly _compact = document.createElement("div");
    private readonly _compactFpsMetric = createMetricRow("FPS", GRAPH_COLORS.fps);
    private readonly _compactFrameMetric = createMetricRow("Кадр", GRAPH_COLORS.frame);
    private readonly _compactMemoryMetric = createMetricRow("Память", GRAPH_COLORS.memory);
    private readonly _expanded = document.createElement("div");
    private readonly _fpsMetric = createMetricRow("FPS", GRAPH_COLORS.fps);
    private readonly _frameMetric = createMetricRow("Время кадра", GRAPH_COLORS.frame);
    private readonly _memoryMetric = createMetricRow("JS память", GRAPH_COLORS.memory);
    private readonly _details = document.createElement("div");
    private readonly _rawPeakValue = document.createElement("span");
    private readonly _frameLoadValue = document.createElement("span");
    private readonly _drawValue = document.createElement("span");
    private readonly _trianglesValue = document.createElement("span");
    private readonly _resourcesValue = document.createElement("span");
    private readonly _fpsHistory: number[] = [];
    private readonly _frameHistory: number[] = [];
    private readonly _memoryHistory: number[] = [];
    private readonly _storageKey: string;
    private readonly _modeStorageKey: string;
    private _visible = false;
    private _collapsed = false;
    private _lastSampleAt = 0;

    constructor(projectKey: string | null) {
        const safeProjectKey = String(projectKey || "project").trim() || "project";
        this._storageKey = `${safeProjectKey}:performance-overlay`;
        this._modeStorageKey = `${this._storageKey}:compact`;

        this._root.className = "project-performance-overlay";
        this._root.setAttribute("aria-hidden", "true");
        this._root.setAttribute("role", "button");
        this._root.setAttribute("tabindex", "0");

        this._compact.className = "project-performance-overlay-compact";
        this._compact.append(
            this._compactFpsMetric.root,
            this._compactFrameMetric.root,
            this._compactMemoryMetric.root,
        );

        const title = document.createElement("div");
        title.className = "project-performance-overlay-title";
        title.textContent = "Производительность";
        this._expanded.className = "project-performance-overlay-expanded";
        this._expanded.append(
            title,
            this._fpsMetric.root,
            this._frameMetric.root,
            this._memoryMetric.root,
            this._details,
        );
        this._details.className = "project-performance-overlay-details";
        this._appendDetail("Кадр / пик", this._rawPeakValue);
        this._appendDetail("Бюджет 60 FPS", this._frameLoadValue);
        this._appendDetail("Draw calls", this._drawValue);
        this._appendDetail("Треугольники", this._trianglesValue);
        this._appendDetail("Ресурсы рендера", this._resourcesValue);

        this._root.append(this._compact, this._expanded);
        this._root.addEventListener("click", this._handleToggle);
        this._root.addEventListener("keydown", this._handleKeydown);
        document.body.appendChild(this._root);

        this._setCollapsed(this._readStoredCollapsed(), false);
        this.setVisible(this._readStoredVisible(), false);
    }

    get visible() {
        return this._visible;
    }

    setVisible(visible: boolean, persist = true) {
        this._visible = visible === true;
        this._root.hidden = !this._visible;
        this._root.setAttribute("aria-hidden", this._visible ? "false" : "true");
        if (persist) {
            try {
                window.localStorage.setItem(this._storageKey, this._visible ? "1" : "0");
            } catch {
                // Storage может быть запрещён в приватном режиме; HUD работает до перезагрузки.
            }
        }
        if (this._visible) this._lastSampleAt = 0;
    }

    update(frame: ProjectPerformanceFrameStats, renderer: ProjectRendererStats | null) {
        if (!this._visible) return;
        const now = performance.now();
        if (now - this._lastSampleAt < SAMPLE_INTERVAL_MS) return;
        this._lastSampleAt = now;

        const fps = Math.max(0, finite(frame.fps));
        const frameMs = Math.max(0, finite(frame.frameMs));
        const frameLoad = Math.min(999, (frameMs / FRAME_BUDGET_MS) * 100);
        const rawFrameMs = Math.max(0, finite(frame.rawFrameMs, frameMs));
        const peakFrameMs = Math.max(0, finite(frame.peakFrameMs, frameMs));
        const heap = this._readHeap();

        this._pushHistory(this._fpsHistory, fps);
        this._pushHistory(this._frameHistory, frameMs);
        if (heap) this._pushHistory(this._memoryHistory, heap.usedMb);

        const frameScale = this._resolveFrameScale();
        this._compactFpsMetric.value.textContent = fps.toFixed(0);
        this._compactFrameMetric.value.textContent = `${frameMs.toFixed(1)} / 33 ms`;
        this._compactMemoryMetric.value.textContent = heap
            ? `${heap.usedMb.toFixed(0)} / ${heap.limitMb.toFixed(0)} MB`
            : "—";
        this._fpsMetric.value.textContent = fps.toFixed(0);
        this._frameMetric.value.textContent = `${frameMs.toFixed(1)} ms · шкала ${frameScale} ms`;
        this._memoryMetric.value.textContent = this._formatHeap(heap);
        this._rawPeakValue.textContent = `${rawFrameMs.toFixed(1)} / ${peakFrameMs.toFixed(1)} ms`;
        this._frameLoadValue.textContent = `${frameLoad.toFixed(0)}%`;
        this._drawValue.textContent = renderer ? formatCount(renderer.calls) : "—";
        this._trianglesValue.textContent = renderer ? formatCount(renderer.triangles) : "—";
        this._resourcesValue.textContent = renderer
            ? `${formatCount(renderer.textures)} tex · ${formatCount(renderer.geometries)} geo`
            : "—";

        this._drawVisibleGraphs(heap, frameScale);
    }

    dispose() {
        this._root.removeEventListener("click", this._handleToggle);
        this._root.removeEventListener("keydown", this._handleKeydown);
        this._root.remove();
        this._fpsHistory.length = 0;
        this._frameHistory.length = 0;
        this._memoryHistory.length = 0;
    }

    private readonly _handleToggle = () => {
        this._setCollapsed(!this._collapsed);
    };

    private readonly _handleKeydown = (event: KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this._setCollapsed(!this._collapsed);
    };

    private _setCollapsed(collapsed: boolean, persist = true) {
        this._collapsed = collapsed === true;
        this._root.classList.toggle("is-compact", this._collapsed);
        this._root.setAttribute("aria-expanded", this._collapsed ? "false" : "true");
        this._root.setAttribute(
            "aria-label",
            this._collapsed ? "Развернуть монитор производительности" : "Свернуть монитор производительности",
        );
        this._root.title = this._collapsed
            ? "Развернуть монитор производительности"
            : "Свернуть монитор до графика FPS и времени кадра";
        if (persist) {
            try {
                window.localStorage.setItem(this._modeStorageKey, this._collapsed ? "1" : "0");
            } catch {
                // Режим останется активным до перезагрузки.
            }
        }
        if (this._visible) this._lastSampleAt = 0;
    }

    private _appendDetail(label: string, value: HTMLSpanElement) {
        const row = document.createElement("div");
        row.className = "project-performance-overlay-detail";
        const name = document.createElement("span");
        name.textContent = label;
        row.append(name, value);
        this._details.appendChild(row);
    }

    private _readStoredVisible() {
        try {
            return window.localStorage.getItem(this._storageKey) === "1";
        } catch {
            return false;
        }
    }

    private _readStoredCollapsed() {
        try {
            return window.localStorage.getItem(this._modeStorageKey) === "1";
        } catch {
            return false;
        }
    }

    private _readHeap(): HeapStats | null {
        const memory = (performance as Performance & {
            memory?: {
                usedJSHeapSize?: number;
                jsHeapSizeLimit?: number;
            };
        }).memory;
        if (!memory) return null;
        const bytesToMb = 1 / (1024 * 1024);
        const usedMb = Math.max(0, finite(memory.usedJSHeapSize) * bytesToMb);
        const limitMb = Math.max(0, finite(memory.jsHeapSizeLimit) * bytesToMb);
        return limitMb > 0 ? { usedMb, limitMb } : null;
    }

    private _formatHeap(heap: HeapStats | null) {
        if (!heap) return "недоступна в браузере";
        const scale = this._resolveMemoryScale(heap.usedMb);
        return `${heap.usedMb.toFixed(0)} / ${heap.limitMb.toFixed(0)} MB · шкала ${scale} MB`;
    }

    private _pushHistory(history: number[], value: number) {
        history.push(value);
        if (history.length > HISTORY_SIZE) history.splice(0, history.length - HISTORY_SIZE);
    }

    private _resolveFrameScale() {
        const observedMax = Math.max(FRAME_BUDGET_MS, ...this._frameHistory);
        return nextGraphScale(observedMax, [33, 50, 100, 250, 500, 1000]);
    }

    private _resolveMemoryScale(currentUsedMb = 0) {
        const observedMax = Math.max(currentUsedMb, ...this._memoryHistory);
        return nextGraphScale(observedMax, [32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384]);
    }

    private _drawVisibleGraphs(heap: HeapStats | null, frameScale: number) {
        if (this._collapsed) {
            this._drawGraph(
                this._compactFpsMetric.canvas,
                this._compactFpsMetric.context,
                this._fpsHistory,
                GRAPH_COLORS.fps,
                120,
                60,
            );
            this._drawGraph(
                this._compactFrameMetric.canvas,
                this._compactFrameMetric.context,
                this._frameHistory,
                GRAPH_COLORS.frame,
                33,
                FRAME_BUDGET_MS,
            );
            this._drawGraph(
                this._compactMemoryMetric.canvas,
                this._compactMemoryMetric.context,
                heap ? this._memoryHistory : [],
                GRAPH_COLORS.memory,
                this._resolveMemoryScale(heap?.usedMb),
            );
            return;
        }

        this._drawGraph(this._fpsMetric.canvas, this._fpsMetric.context, this._fpsHistory, GRAPH_COLORS.fps, 120, 60);
        this._drawGraph(
            this._frameMetric.canvas,
            this._frameMetric.context,
            this._frameHistory,
            GRAPH_COLORS.frame,
            frameScale,
            FRAME_BUDGET_MS,
        );
        this._drawGraph(
            this._memoryMetric.canvas,
            this._memoryMetric.context,
            heap ? this._memoryHistory : [],
            GRAPH_COLORS.memory,
            this._resolveMemoryScale(heap?.usedMb),
        );
    }

    private _drawGraph(
        canvas: HTMLCanvasElement,
        context: CanvasRenderingContext2D | null,
        history: number[],
        color: string,
        maximum: number,
        target?: number,
    ) {
        if (!context) return;
        const bounds = canvas.getBoundingClientRect();
        const cssWidth = Math.max(1, Math.round(bounds.width));
        const cssHeight = Math.max(1, Math.round(bounds.height));
        const pixelRatio = Math.min(2, Math.max(1, finite(window.devicePixelRatio, 1)));
        const width = Math.round(cssWidth * pixelRatio);
        const height = Math.round(cssHeight * pixelRatio);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }

        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.clearRect(0, 0, cssWidth, cssHeight);
        context.fillStyle = "rgba(255,255,255,0.025)";
        context.fillRect(0, 0, cssWidth, cssHeight);
        context.strokeStyle = "rgba(255,255,255,0.09)";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(0, cssHeight - 0.5);
        context.lineTo(cssWidth, cssHeight - 0.5);
        context.stroke();

        const safeMaximum = Math.max(0.001, finite(maximum, 1));
        if (target !== undefined && target > 0 && target < safeMaximum) {
            const targetY = cssHeight - (target / safeMaximum) * (cssHeight - 2) - 1;
            context.setLineDash([3, 3]);
            context.strokeStyle = "rgba(255,255,255,0.22)";
            context.beginPath();
            context.moveTo(0, targetY);
            context.lineTo(cssWidth, targetY);
            context.stroke();
            context.setLineDash([]);
        }

        if (history.length < 2) return;
        const step = cssWidth / Math.max(1, HISTORY_SIZE - 1);
        const startX = cssWidth - step * (history.length - 1);
        const points = history.map((value, index) => ({
            x: startX + index * step,
            y: cssHeight - Math.min(1, Math.max(0, value / safeMaximum)) * (cssHeight - 2) - 1,
        }));

        context.beginPath();
        points.forEach((point, index) => {
            if (index === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
        });
        context.lineTo(points[points.length - 1].x, cssHeight);
        context.lineTo(points[0].x, cssHeight);
        context.closePath();
        const fill = context.createLinearGradient(0, 0, 0, cssHeight);
        fill.addColorStop(0, `${color}42`);
        fill.addColorStop(1, `${color}05`);
        context.fillStyle = fill;
        context.fill();

        context.strokeStyle = color;
        context.lineWidth = 1.5;
        context.beginPath();
        points.forEach((point, index) => {
            if (index === 0) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
        });
        context.stroke();
    }
}
