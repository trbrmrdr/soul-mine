type TimelineModel = {
    enable: boolean;
    paused: boolean;
    current_t: number;
    seek_t: number;
    time_scale: number;
    ui_enable: boolean;
    ui_seek_min: number;
    ui_seek_max: number;
    ui_scrub_step: number;
};

type TimelineHandlers = {
    onSeek: (timeSeconds: number) => void;
    onSeekDelta: (deltaSeconds: number) => void;
    onTogglePause: () => void;
};

const STYLE_ID = "sim-timeline-player-style";

function ensureStyle() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.sim-timeline-player {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: 10px;
    z-index: 2147483647;
    box-sizing: border-box;
    display: none;
    border: 1px solid rgba(255,255,255,0.18);
    border-radius: 8px;
    background: rgba(0,0,0,0.62);
    backdrop-filter: blur(2px);
    color: #f2f6ff;
    padding: 8px 10px;
    font: 12px/1.25 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    pointer-events: auto;
}
.sim-timeline-player-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
}
.sim-timeline-player-row + .sim-timeline-player-row {
    margin-top: 6px;
}
.sim-timeline-player-btn {
    height: 24px;
    min-width: 26px;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 4px;
    background: rgba(255,255,255,0.08);
    color: #ffffff;
    cursor: pointer;
    padding: 0 8px;
}
.sim-timeline-player-btn:hover {
    background: rgba(255,255,255,0.16);
}
.sim-timeline-player-time {
    min-width: 104px;
    color: #d8e6ff;
    white-space: nowrap;
}
.sim-timeline-player-range {
    --sim-progress: 0%;
    flex: 1 1 auto;
    min-width: 0;
    height: 22px;
    margin: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent !important;
    appearance: none !important;
    -webkit-appearance: none !important;
    transform: none !important;
    rotate: 0deg !important;
    writing-mode: horizontal-tb !important;
}
.sim-timeline-player-range::-webkit-slider-runnable-track {
    height: 6px;
    border-radius: 999px;
    background:
      linear-gradient(90deg,
        rgba(65, 196, 255, 0.95) 0%,
        rgba(65, 196, 255, 0.95) var(--sim-progress),
        rgba(255,255,255,0.22) var(--sim-progress),
        rgba(255,255,255,0.22) 100%);
}
.sim-timeline-player-range::-webkit-slider-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid rgba(255,255,255,0.9);
    background: #141a26;
    margin-top: -4px;
    appearance: none !important;
    -webkit-appearance: none !important;
}
.sim-timeline-player-range::-moz-range-track {
    height: 6px;
    border-radius: 999px;
    background: rgba(255,255,255,0.22);
}
.sim-timeline-player-range::-moz-range-progress {
    height: 6px;
    border-radius: 999px;
    background: rgba(65, 196, 255, 0.95);
}
.sim-timeline-player-range::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid rgba(255,255,255,0.9);
    background: #141a26;
}
.sim-timeline-player-number {
    width: 100px;
    box-sizing: border-box;
    background: rgba(255,255,255,0.1);
    color: #ffffff;
    border: 1px solid rgba(255,255,255,0.25);
    border-radius: 4px;
    padding: 2px 6px;
}
.sim-timeline-player-meta {
    color: #b8c6de;
    white-space: nowrap;
}
`;
    document.head.appendChild(style);
}

function fmtTime(time: number) {
    const t = Math.max(0, Number(time) || 0);
    const minutes = Math.floor(t / 60);
    const seconds = Math.floor(t % 60);
    const ms = Math.floor((t - Math.floor(t)) * 1000);
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    const mmm = String(ms).padStart(3, "0");
    return `${mm}:${ss}.${mmm}`;
}

export class TimelinePlayerUI {
    private _root: HTMLDivElement | null = null;
    private _playBtn: HTMLButtonElement | null = null;
    private _timeLabel: HTMLSpanElement | null = null;
    private _range: HTMLInputElement | null = null;
    private _number: HTMLInputElement | null = null;
    private _meta: HTMLSpanElement | null = null;
    private _visible = false;
    private _isScrubbing = false;
    private _isEditingNumber = false;

    constructor(
        private readonly _model: TimelineModel,
        private readonly _handlers: TimelineHandlers,
    ) { }

    private _parseNumericInput(raw: string) {
        const normalized = String(raw ?? "").trim().replace(",", ".");
        const value = Number(normalized);
        return Number.isFinite(value) ? value : null;
    }

    private _clamp(value: number, min: number, max: number) {
        return Math.max(min, Math.min(max, value));
    }

    private _updateRangeVisual(value: number, min: number, max: number) {
        if (!this._range) return;
        const span = Math.max(0.000001, max - min);
        const progress = this._clamp(((value - min) / span) * 100, 0, 100);
        this._range.style.setProperty("--sim-progress", `${progress.toFixed(3)}%`);
    }

    attach(parent: HTMLElement) {
        if (typeof document === "undefined" || this._root) return;
        ensureStyle();

        const root = document.createElement("div");
        root.className = "sim-timeline-player";

        const row1 = document.createElement("div");
        row1.className = "sim-timeline-player-row";

        const backBtn = document.createElement("button");
        backBtn.className = "sim-timeline-player-btn";
        backBtn.textContent = "◀";
        backBtn.addEventListener("click", () => {
            const step = Math.max(0.01, Number(this._model.ui_scrub_step) || 1);
            this._handlers.onSeekDelta(-step);
        });
        row1.appendChild(backBtn);

        const playBtn = document.createElement("button");
        playBtn.className = "sim-timeline-player-btn";
        playBtn.textContent = "▶";
        playBtn.addEventListener("click", () => this._handlers.onTogglePause());
        row1.appendChild(playBtn);

        const forwardBtn = document.createElement("button");
        forwardBtn.className = "sim-timeline-player-btn";
        forwardBtn.textContent = "▶";
        forwardBtn.addEventListener("click", () => {
            const step = Math.max(0.01, Number(this._model.ui_scrub_step) || 1);
            this._handlers.onSeekDelta(step);
        });
        row1.appendChild(forwardBtn);

        const timeLabel = document.createElement("span");
        timeLabel.className = "sim-timeline-player-time";
        row1.appendChild(timeLabel);

        const range = document.createElement("input");
        range.className = "sim-timeline-player-range";
        range.type = "range";
        range.min = "0";
        range.max = "100";
        range.step = "0.001";
        range.value = "0";
        const applyRangeSeek = () => {
            const value = Number(range.value) || 0;
            this._handlers.onSeek(value);
        };
        const startScrub = () => {
            this._isScrubbing = true;
        };
        const finishScrub = () => {
            this._isScrubbing = false;
        };
        range.addEventListener("input", () => {
            applyRangeSeek();
        });
        range.addEventListener("change", () => {
            applyRangeSeek();
            finishScrub();
        });
        range.addEventListener("pointerdown", startScrub);
        range.addEventListener("pointerup", finishScrub);
        range.addEventListener("mousedown", startScrub);
        range.addEventListener("mouseup", finishScrub);
        range.addEventListener("touchstart", startScrub, { passive: true });
        range.addEventListener("touchend", finishScrub, { passive: true });
        range.addEventListener("blur", finishScrub);
        row1.appendChild(range);

        const number = document.createElement("input");
        number.className = "sim-timeline-player-number";
        number.type = "text";
        number.inputMode = "decimal";
        number.step = "0.01";
        number.value = "0";
        const applyNumberSeek = () => {
            const parsed = this._parseNumericInput(number.value);
            if (parsed == null) return;
            this._handlers.onSeek(parsed);
        };
        number.addEventListener("focus", () => {
            this._isEditingNumber = true;
        });
        number.addEventListener("blur", () => {
            this._isEditingNumber = false;
            applyNumberSeek();
        });
        number.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                applyNumberSeek();
                number.blur();
            }
        });
        number.addEventListener("change", applyNumberSeek);
        row1.appendChild(number);

        root.appendChild(row1);

        const row2 = document.createElement("div");
        row2.className = "sim-timeline-player-row";
        const meta = document.createElement("span");
        meta.className = "sim-timeline-player-meta";
        row2.appendChild(meta);
        root.appendChild(row2);

        this._root = root;
        this._playBtn = playBtn;
        this._timeLabel = timeLabel;
        this._range = range;
        this._number = number;
        this._meta = meta;

        const stopEvent = (event: Event) => {
            event.stopPropagation();
        };
        const stopPointer = (event: PointerEvent) => {
            event.stopPropagation();
        };
        const stopWheel = (event: WheelEvent) => {
            event.preventDefault();
            event.stopPropagation();
        };
        root.addEventListener("mousedown", stopEvent);
        root.addEventListener("mousemove", stopEvent);
        root.addEventListener("mouseup", stopEvent);
        root.addEventListener("pointerdown", stopPointer);
        root.addEventListener("pointermove", stopPointer);
        root.addEventListener("pointerup", stopPointer);
        root.addEventListener("pointercancel", stopPointer);
        root.addEventListener("touchstart", stopEvent, { passive: true });
        root.addEventListener("touchmove", stopEvent, { passive: true });
        root.addEventListener("touchend", stopEvent, { passive: true });
        root.addEventListener("click", stopEvent);
        root.addEventListener("dblclick", stopEvent);
        root.addEventListener("contextmenu", stopEvent);
        root.addEventListener("wheel", stopWheel, { passive: false });

        (document.body || parent).appendChild(root);
        this.sync();
        this.setVisible(false);
    }

    setVisible(visible: boolean) {
        if (!this._root) return;
        this._visible = visible;
        this._root.style.display = visible ? "block" : "none";
    }

    sync() {
        if (!this._root) return;
        if (!this._visible) return;

        const seekMin = Math.max(0, Number(this._model.ui_seek_min) || 0);
        const seekMaxConfig = Math.max(seekMin + 0.01, Number(this._model.ui_seek_max) || seekMin + 10);
        const current = Math.max(0, Number(this._model.current_t) || 0);
        const requested = Math.max(0, Number(this._model.seek_t) || 0);
        const seekMax = Math.max(seekMaxConfig, current, requested, seekMin + 0.01);
        const seekNow = this._clamp(this._model.paused ? requested : current, seekMin, seekMax);

        if (this._playBtn) {
            this._playBtn.textContent = this._model.paused ? "▶" : "⏸";
            this._playBtn.title = this._model.paused ? "play" : "pause";
        }

        if (this._timeLabel) {
            this._timeLabel.textContent = `${fmtTime(current)} / ${fmtTime(seekMax)}`;
        }

        if (this._range) {
            this._range.min = String(seekMin);
            this._range.max = String(seekMax);
            this._range.step = String(Math.max(0.001, Number(this._model.ui_scrub_step) || 0.01));
            if (!this._isScrubbing) {
                this._range.value = String(seekNow);
            }
        }

        if (this._number) {
            this._number.min = String(seekMin);
            this._number.max = String(seekMax);
            this._number.step = String(Math.max(0.001, Number(this._model.ui_scrub_step) || 0.01));
            if (!this._isEditingNumber) {
                this._number.value = seekNow.toFixed(3);
            }
        }

        const rangeVisualValue = this._range ? (Number(this._range.value) || seekNow) : seekNow;
        this._updateRangeVisual(rangeVisualValue, seekMin, seekMax);

        if (this._meta) {
            this._meta.textContent = `scale ${Number(this._model.time_scale || 0).toFixed(2)} · step ${Math.max(0.01, Number(this._model.ui_scrub_step) || 1).toFixed(2)}s`;
        }
    }

    dispose() {
        this._root?.remove();
        this._root = null;
        this._playBtn = null;
        this._timeLabel = null;
        this._range = null;
        this._number = null;
        this._meta = null;
    }
}
