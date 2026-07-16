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

const SAMPLE_INTERVAL_MS = 250;
const HISTORY_SIZE = 96;
const FRAME_BUDGET_MS = 1000 / 60;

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

export class ProjectPerformanceOverlay {
    private readonly _root = document.createElement("div");
    private readonly _summary = document.createElement("div");
    private readonly _details = document.createElement("div");
    private readonly _canvas = document.createElement("canvas");
    private readonly _context: CanvasRenderingContext2D | null;
    private readonly _frameHistory: number[] = [];
    private readonly _memoryHistory: number[] = [];
    private readonly _storageKey: string;
    private _visible = false;
    private _lastSampleAt = 0;

    constructor(projectKey: string | null) {
        const safeProjectKey = String(projectKey || "project").trim() || "project";
        this._storageKey = `${safeProjectKey}:performance-overlay`;

        this._root.className = "project-performance-overlay";
        this._root.setAttribute("aria-hidden", "true");
        this._summary.className = "project-performance-overlay-summary";
        this._details.className = "project-performance-overlay-details";
        this._canvas.className = "project-performance-overlay-canvas";
        this._root.append(this._summary, this._details, this._canvas);
        document.body.appendChild(this._root);
        this._context = this._canvas.getContext("2d");
        this.setVisible(this._readStoredVisible(), false);
    }

    get visible() {
        return this._visible;
    }

    setVisible(visible: boolean, persist = true) {
        this._visible = visible === true;
        this._root.hidden = !this._visible;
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
        const heap = this._readHeap();
        const memoryRatio = heap && heap.limitMb > 0 ? heap.usedMb / heap.limitMb : 0;

        this._pushHistory(this._frameHistory, Math.min(1, frameMs / 50));
        this._pushHistory(this._memoryHistory, Math.min(1, Math.max(0, memoryRatio)));

        this._summary.textContent = `FPS ${fps.toFixed(0)}  ${frameMs.toFixed(1)} ms  Frame ${frameLoad.toFixed(0)}%`;
        const heapText = heap ? `JS ${heap.usedMb.toFixed(0)}/${heap.limitMb.toFixed(0)} MB` : "JS heap —";
        const rendererText = renderer
            ? `Draw ${formatCount(renderer.calls)}  Tri ${formatCount(renderer.triangles)}  Tex ${formatCount(renderer.textures)}  Geo ${formatCount(renderer.geometries)}`
            : "Renderer data —";
        const peakText = `Raw ${finite(frame.rawFrameMs, frameMs).toFixed(1)} ms  `
            + `Peak ${finite(frame.peakFrameMs, frameMs).toFixed(1)} ms`;
        this._details.textContent = `${peakText}  |  ${heapText}  |  ${rendererText}`;
        this._drawGraph();
    }

    dispose() {
        this._root.remove();
        this._frameHistory.length = 0;
        this._memoryHistory.length = 0;
    }

    private _readStoredVisible() {
        try {
            return window.localStorage.getItem(this._storageKey) === "1";
        } catch {
            return false;
        }
    }

    private _readHeap() {
        const memory = (performance as any).memory;
        if (!memory) return null;
        const bytesToMb = 1 / (1024 * 1024);
        const usedMb = Math.max(0, finite(memory.usedJSHeapSize) * bytesToMb);
        const limitMb = Math.max(0, finite(memory.jsHeapSizeLimit) * bytesToMb);
        return limitMb > 0 ? { usedMb, limitMb } : null;
    }

    private _pushHistory(history: number[], value: number) {
        history.push(value);
        if (history.length > HISTORY_SIZE) history.splice(0, history.length - HISTORY_SIZE);
    }

    private _drawGraph() {
        const context = this._context;
        if (!context) return;
        const cssWidth = 226;
        const cssHeight = 54;
        const pixelRatio = Math.min(2, Math.max(1, finite(window.devicePixelRatio, 1)));
        const width = Math.round(cssWidth * pixelRatio);
        const height = Math.round(cssHeight * pixelRatio);
        if (this._canvas.width !== width || this._canvas.height !== height) {
            this._canvas.width = width;
            this._canvas.height = height;
        }

        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.clearRect(0, 0, cssWidth, cssHeight);
        context.strokeStyle = "rgba(255,255,255,0.12)";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(0, cssHeight * (1 - FRAME_BUDGET_MS / 50));
        context.lineTo(cssWidth, cssHeight * (1 - FRAME_BUDGET_MS / 50));
        context.stroke();

        this._drawHistory(this._frameHistory, "#75e087", cssWidth, cssHeight);
        this._drawHistory(this._memoryHistory, "#62b8ff", cssWidth, cssHeight);
    }

    private _drawHistory(history: number[], color: string, width: number, height: number) {
        const context = this._context;
        if (!context || history.length < 2) return;
        const step = width / Math.max(1, HISTORY_SIZE - 1);
        const startX = width - step * (history.length - 1);
        context.strokeStyle = color;
        context.lineWidth = 1.5;
        context.beginPath();
        history.forEach((value, index) => {
            const x = startX + index * step;
            const y = height - Math.min(1, Math.max(0, value)) * (height - 2) - 1;
            if (index === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
        });
        context.stroke();
    }
}
