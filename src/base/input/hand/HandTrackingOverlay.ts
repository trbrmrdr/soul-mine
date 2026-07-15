import {
    HAND_LANDMARK_CONNECTIONS,
    HandTrackingFrame,
    HandTrackingLandmark,
    TrackedHand,
} from "./HandTrackingTypes";
import { HandTrackingRuntime } from "./HandTrackingRuntime";
import { BASE_DEBUG_COLORS } from "../../BaseDebugColors";

import "./HandTrackingOverlay.scss";

export type HandTrackingOverlayViewMode = "FULL" | "PREVIEW";
export type HandTrackingOverlayFit = "CONTAIN" | "COVER";

export type HandTrackingOverlayConfig = {
    visible: boolean;
    showVideo: boolean;
    showLandmarks: boolean;
    showSkeleton: boolean;
    showLandmarkIds: boolean;
    showVectors: boolean;
    showDiagnostics: boolean;
    viewMode: HandTrackingOverlayViewMode;
    fit: HandTrackingOverlayFit;
    videoOpacity: number;
    previewWidth: number;
};

export type HandTrackingOverlayOptions = {
    mountTarget: HTMLElement;
    className?: string;
    config?: Partial<HandTrackingOverlayConfig>;
};

export type HandTrackingControlDebugState = Readonly<{
    active: boolean;
    outputEnabled: boolean;
    gateState: string;
    score: number;
    candidateProgress: number;
    guide: string;
    hasHand: boolean;
    centerX: number;
    centerY: number;
    neutralCenterX: number;
    neutralCenterY: number;
    moveRangeX: number;
    moveRangeY: number;
    moveDeadzone: number;
    moveX: number;
    moveZ: number;
    lookYawRate: number;
    lookPitchRate: number;
    rawLookYaw: number;
    rawLookPitch: number;
}>;

type DrawRect = {
    x: number;
    y: number;
    width: number;
    height: number;
    clipX: number;
    clipY: number;
    clipWidth: number;
    clipHeight: number;
};

const DEFAULT_CONFIG: Readonly<HandTrackingOverlayConfig> = Object.freeze({
    visible: false,
    showVideo: true,
    showLandmarks: true,
    showSkeleton: true,
    showLandmarkIds: false,
    showVectors: true,
    showDiagnostics: true,
    viewMode: "FULL",
    fit: "CONTAIN",
    videoOpacity: 0.22,
    previewWidth: 360,
});

const FINGER_VECTORS: ReadonlyArray<Readonly<[number, number]>> = Object.freeze([
    Object.freeze([1, 4]) as Readonly<[number, number]>,
    Object.freeze([5, 8]) as Readonly<[number, number]>,
    Object.freeze([9, 12]) as Readonly<[number, number]>,
    Object.freeze([13, 16]) as Readonly<[number, number]>,
    Object.freeze([17, 20]) as Readonly<[number, number]>,
]);

function finite(value: unknown, fallback: number) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
    return Math.min(max, Math.max(min, finite(value, fallback)));
}

function normalizeConfig(value: Partial<HandTrackingOverlayConfig>): HandTrackingOverlayConfig {
    return {
        visible: value.visible === true,
        showVideo: value.showVideo !== false,
        showLandmarks: value.showLandmarks !== false,
        showSkeleton: value.showSkeleton !== false,
        showLandmarkIds: value.showLandmarkIds === true,
        showVectors: value.showVectors !== false,
        showDiagnostics: value.showDiagnostics !== false,
        viewMode: value.viewMode === "PREVIEW" ? "PREVIEW" : "FULL",
        fit: value.fit === "COVER" ? "COVER" : "CONTAIN",
        videoOpacity: clamp(value.videoOpacity, 0, 1, DEFAULT_CONFIG.videoOpacity),
        previewWidth: clamp(value.previewWidth, 160, 960, DEFAULT_CONFIG.previewWidth),
    };
}

export class HandTrackingOverlay {
    readonly element: HTMLDivElement;
    readonly canvas: HTMLCanvasElement;

    private readonly _runtime: HandTrackingRuntime;
    private readonly _context: CanvasRenderingContext2D | null;
    private readonly _releaseRuntime: () => void;
    private readonly _resizeObserver: ResizeObserver | null;
    private _config: HandTrackingOverlayConfig;
    private _cssWidth = 1;
    private _cssHeight = 1;
    private _controlDebug: HandTrackingControlDebugState | null = null;
    private _disposed = false;

    private readonly _onWindowResize = () => {
        const rect = this.element.getBoundingClientRect();
        this._setSize(rect.width, rect.height);
    };

    constructor(runtime: HandTrackingRuntime, options: HandTrackingOverlayOptions) {
        this._runtime = runtime;
        this._config = normalizeConfig({ ...DEFAULT_CONFIG, ...options.config });

        const element = document.createElement("div");
        element.className = ["soulmine-hand-tracking-overlay", options.className ?? ""]
            .filter(Boolean)
            .join(" ");
        element.setAttribute("aria-hidden", "true");
        const canvas = document.createElement("canvas");
        canvas.className = "soulmine-hand-tracking-overlay__canvas";
        element.appendChild(canvas);
        options.mountTarget.appendChild(element);

        this.element = element;
        this.canvas = canvas;
        this._context = canvas.getContext("2d");
        this.element.hidden = !this._config.visible;

        if (typeof ResizeObserver !== "undefined") {
            this._resizeObserver = new ResizeObserver((entries) => {
                const rect = entries[0]?.contentRect;
                if (rect) this._setSize(rect.width, rect.height);
            });
            this._resizeObserver.observe(element);
        } else {
            this._resizeObserver = null;
            window.addEventListener("resize", this._onWindowResize);
        }
        const initialRect = element.getBoundingClientRect();
        this._setSize(initialRect.width, initialRect.height);
        this._releaseRuntime = runtime.subscribe(() => this.render());
    }

    get config(): Readonly<HandTrackingOverlayConfig> {
        return this._config;
    }

    applyConfig(patch: Partial<HandTrackingOverlayConfig>) {
        if (this._disposed) return;
        this._config = normalizeConfig({ ...this._config, ...patch });
        this.element.hidden = !this._config.visible;
        this.render();
    }

    setVisible(visible: boolean) {
        this.applyConfig({ visible });
    }

    setControlDebugState(state: HandTrackingControlDebugState | null) {
        if (this._disposed) return;
        this._controlDebug = state;
        this.render();
    }

    render() {
        if (this._disposed || !this._config.visible || !this._context) return;
        this._resizeBackingStore();

        const context = this._context;
        const width = this._cssWidth;
        const height = this._cssHeight;
        const pixelRatio = Math.min(2, Math.max(1, finite(window.devicePixelRatio, 1)));
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.clearRect(0, 0, width, height);

        const frame = this._runtime.latestFrame;
        let drawRect: DrawRect | null = null;
        if (frame) {
            const rect = this._getDrawRect(frame, width, height);
            drawRect = rect;
            this._drawFrameBackground(rect);
            if (this._config.showVideo) this._drawVideo(frame, rect);
            context.save();
            context.beginPath();
            context.rect(rect.clipX, rect.clipY, rect.clipWidth, rect.clipHeight);
            context.clip();
            frame.hands.forEach((hand, index) => this._drawHand(hand, index, rect));
            context.restore();
        }
        if (drawRect) this._drawControlDebug(drawRect);
        this._drawGuide();
        if (this._config.showDiagnostics) this._drawDiagnostics(frame);
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._releaseRuntime();
        this._resizeObserver?.disconnect();
        if (!this._resizeObserver) window.removeEventListener("resize", this._onWindowResize);
        this.element.remove();
    }

    private _setSize(width: number, height: number) {
        this._cssWidth = Math.max(1, Math.round(width));
        this._cssHeight = Math.max(1, Math.round(height));
        this.render();
    }

    private _resizeBackingStore() {
        const pixelRatio = Math.min(2, Math.max(1, finite(window.devicePixelRatio, 1)));
        const width = Math.max(1, Math.round(this._cssWidth * pixelRatio));
        const height = Math.max(1, Math.round(this._cssHeight * pixelRatio));
        if (this.canvas.width === width && this.canvas.height === height) return;
        this.canvas.width = width;
        this.canvas.height = height;
    }

    private _getDrawRect(frame: HandTrackingFrame, width: number, height: number): DrawRect {
        const sourceWidth = Math.max(1, frame.sourceWidth);
        const sourceHeight = Math.max(1, frame.sourceHeight);
        const aspect = sourceWidth / sourceHeight;
        if (this._config.viewMode === "PREVIEW") {
            const margin = 16;
            let drawWidth = Math.min(this._config.previewWidth, Math.max(1, width - margin * 2));
            let drawHeight = drawWidth / aspect;
            if (drawHeight > height - margin * 2) {
                drawHeight = Math.max(1, height - margin * 2);
                drawWidth = drawHeight * aspect;
            }
            // Tweakpane lives in the top-right corner; keep the hand preview on
            // the left so it cannot look "missing" underneath the panel.
            const x = margin;
            const y = margin;
            return {
                x,
                y,
                width: drawWidth,
                height: drawHeight,
                clipX: x,
                clipY: y,
                clipWidth: drawWidth,
                clipHeight: drawHeight,
            };
        }

        const scale = this._config.fit === "COVER"
            ? Math.max(width / sourceWidth, height / sourceHeight)
            : Math.min(width / sourceWidth, height / sourceHeight);
        const drawWidth = sourceWidth * scale;
        const drawHeight = sourceHeight * scale;
        return {
            x: (width - drawWidth) * 0.5,
            y: (height - drawHeight) * 0.5,
            width: drawWidth,
            height: drawHeight,
            clipX: 0,
            clipY: 0,
            clipWidth: width,
            clipHeight: height,
        };
    }

    private _drawFrameBackground(rect: DrawRect) {
        if (this._config.viewMode !== "PREVIEW" || !this._context) return;
        const context = this._context;
        context.save();
        context.fillStyle = "rgba(5, 12, 20, 0.72)";
        context.fillRect(rect.x - 2, rect.y - 2, rect.width + 4, rect.height + 4);
        context.strokeStyle = "rgba(120, 220, 255, 0.68)";
        context.lineWidth = 1;
        context.strokeRect(rect.x - 1.5, rect.y - 1.5, rect.width + 3, rect.height + 3);
        context.restore();
    }

    private _drawVideo(frame: HandTrackingFrame, rect: DrawRect) {
        const context = this._context;
        const video = this._runtime.video;
        if (!context || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
        context.save();
        context.beginPath();
        context.rect(rect.clipX, rect.clipY, rect.clipWidth, rect.clipHeight);
        context.clip();
        context.globalAlpha = this._config.videoOpacity;
        if (frame.mirrored) {
            context.translate(rect.x + rect.width, rect.y);
            context.scale(-1, 1);
            context.drawImage(video, 0, 0, rect.width, rect.height);
        } else {
            context.drawImage(video, rect.x, rect.y, rect.width, rect.height);
        }
        context.restore();
    }

    private _drawHand(hand: TrackedHand, handIndex: number, rect: DrawRect) {
        const landmarks = hand.landmarks;
        if (!this._context || landmarks.length < 21) return;
        const color = hand.handedness.label === "Left"
            ? BASE_DEBUG_COLORS.handLandmarks
            : BASE_DEBUG_COLORS.handSkeleton;
        const accent = BASE_DEBUG_COLORS.handVectors;

        if (this._config.showSkeleton) {
            const context = this._context;
            context.save();
            context.strokeStyle = color;
            context.lineWidth = this._config.viewMode === "PREVIEW" ? 1.5 : 2.5;
            context.shadowColor = "rgba(0, 0, 0, 0.65)";
            context.shadowBlur = 3;
            context.beginPath();
            HAND_LANDMARK_CONNECTIONS.forEach(([fromIndex, toIndex]) => {
                const from = this._point(landmarks[fromIndex], rect);
                const to = this._point(landmarks[toIndex], rect);
                context.moveTo(from.x, from.y);
                context.lineTo(to.x, to.y);
            });
            context.stroke();
            context.restore();
        }

        if (this._config.showVectors) this._drawVectors(landmarks, rect, accent);
        if (this._config.showLandmarks) this._drawLandmarks(landmarks, rect, color, handIndex);
    }

    private _drawVectors(landmarks: ReadonlyArray<HandTrackingLandmark>, rect: DrawRect, color: string) {
        const context = this._context;
        if (!context) return;
        context.save();
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = this._config.viewMode === "PREVIEW" ? 1 : 1.8;
        context.setLineDash([6, 4]);
        FINGER_VECTORS.forEach(([fromIndex, toIndex]) => {
            this._drawArrow(this._point(landmarks[fromIndex], rect), this._point(landmarks[toIndex], rect));
        });

        const palm = [5, 9, 13, 17].reduce((sum, index) => {
            const point = this._point(landmarks[index], rect);
            sum.x += point.x * 0.25;
            sum.y += point.y * 0.25;
            return sum;
        }, { x: 0, y: 0 });
        this._drawArrow(this._point(landmarks[0], rect), palm);
        context.restore();
    }

    private _drawArrow(from: { x: number; y: number }, to: { x: number; y: number }) {
        const context = this._context;
        if (!context) return;
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const head = this._config.viewMode === "PREVIEW" ? 5 : 8;
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.stroke();
        context.setLineDash([]);
        context.beginPath();
        context.moveTo(to.x, to.y);
        context.lineTo(to.x - Math.cos(angle - Math.PI / 6) * head, to.y - Math.sin(angle - Math.PI / 6) * head);
        context.lineTo(to.x - Math.cos(angle + Math.PI / 6) * head, to.y - Math.sin(angle + Math.PI / 6) * head);
        context.closePath();
        context.fill();
        context.setLineDash([6, 4]);
    }

    private _drawLandmarks(
        landmarks: ReadonlyArray<HandTrackingLandmark>,
        rect: DrawRect,
        color: string,
        handIndex: number,
    ) {
        const context = this._context;
        if (!context) return;
        context.save();
        context.font = `${this._config.viewMode === "PREVIEW" ? 9 : 11}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        context.textBaseline = "middle";
        landmarks.forEach((landmark, index) => {
            const point = this._point(landmark, rect);
            const radius = this._config.viewMode === "PREVIEW" ? 2.7 : 4.2;
            context.fillStyle = color;
            context.strokeStyle = "rgba(3, 8, 14, 0.9)";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(point.x, point.y, radius, 0, Math.PI * 2);
            context.fill();
            context.stroke();
            if (this._config.showLandmarkIds) {
                context.fillStyle = "rgba(255, 255, 255, 0.96)";
                context.strokeStyle = "rgba(0, 0, 0, 0.9)";
                context.lineWidth = 3;
                const label = `${handIndex}:${index}`;
                context.strokeText(label, point.x + radius + 2, point.y);
                context.fillText(label, point.x + radius + 2, point.y);
            }
        });
        context.restore();
    }

    private _point(landmark: HandTrackingLandmark, rect: DrawRect) {
        return {
            x: rect.x + landmark.x * rect.width,
            y: rect.y + landmark.y * rect.height,
        };
    }

    private _drawControlDebug(rect: DrawRect) {
        const context = this._context;
        const state = this._controlDebug;
        if (!context || !state) return;

        const currentX = rect.x + state.centerX * rect.width;
        const currentY = rect.y + state.centerY * rect.height;
        const neutralValid = state.neutralCenterX > 0 || state.neutralCenterY > 0;
        const neutralX = rect.x + state.neutralCenterX * rect.width;
        const neutralY = rect.y + state.neutralCenterY * rect.height;

        context.save();
        context.lineWidth = this._config.viewMode === "PREVIEW" ? 1.25 : 2;
        const controlColor = state.gateState === "lost"
            ? BASE_DEBUG_COLORS.handLost
            : state.active && state.outputEnabled
                ? BASE_DEBUG_COLORS.handOutput
                : state.active
                    ? BASE_DEBUG_COLORS.handLandmarks
                    : BASE_DEBUG_COLORS.handDiagnostics;
        context.strokeStyle = controlColor;
        context.fillStyle = controlColor;

        if (neutralValid) {
            const rangeX = Math.max(2, state.moveRangeX * rect.width);
            const rangeY = Math.max(2, state.moveRangeY * rect.height);
            context.setLineDash([7, 5]);
            context.beginPath();
            context.ellipse(neutralX, neutralY, rangeX, rangeY, 0, 0, Math.PI * 2);
            context.stroke();
            context.setLineDash([3, 4]);
            context.beginPath();
            context.ellipse(
                neutralX,
                neutralY,
                rangeX * state.moveDeadzone,
                rangeY * state.moveDeadzone,
                0,
                0,
                Math.PI * 2,
            );
            context.stroke();
            context.setLineDash([]);
            if (state.hasHand) {
                this._drawArrow({ x: neutralX, y: neutralY }, { x: currentX, y: currentY });
            }
        }

        if (state.hasHand) {
            const radius = this._config.viewMode === "PREVIEW" ? 6 : 9;
            context.beginPath();
            context.arc(currentX, currentY, radius, 0, Math.PI * 2);
            context.stroke();
            context.beginPath();
            context.moveTo(currentX - radius * 1.5, currentY);
            context.lineTo(currentX + radius * 1.5, currentY);
            context.moveTo(currentX, currentY - radius * 1.5);
            context.lineTo(currentX, currentY + radius * 1.5);
            context.stroke();

            if (state.gateState === "candidate") {
                context.lineWidth = this._config.viewMode === "PREVIEW" ? 2 : 3;
                context.beginPath();
                context.arc(
                    currentX,
                    currentY,
                    radius * 2.2,
                    -Math.PI * 0.5,
                    -Math.PI * 0.5 + Math.PI * 2 * state.candidateProgress,
                );
                context.stroke();
            }

            // Purple arrow is the actual normalized yaw/pitch input used by the
            // camera mapper, not a generic finger direction.
            const lookScale = this._config.viewMode === "PREVIEW" ? 34 : 64;
            const lookX = currentX + state.rawLookYaw * lookScale;
            const lookY = currentY + state.rawLookPitch * lookScale;
            if (Math.hypot(lookX - currentX, lookY - currentY) > 1) {
                context.strokeStyle = BASE_DEBUG_COLORS.handCameraLook;
                context.fillStyle = BASE_DEBUG_COLORS.handCameraLook;
                context.lineWidth = this._config.viewMode === "PREVIEW" ? 1.5 : 2.5;
                this._drawArrow({ x: currentX, y: currentY }, { x: lookX, y: lookY });
            }
        }
        context.restore();
    }

    private _drawGuide() {
        const context = this._context;
        const guide = this._controlDebug?.guide.trim();
        if (!context || !guide) return;
        const compact = guide.length > 112 ? `${guide.slice(0, 109)}...` : guide;
        context.save();
        context.font = "13px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
        context.textBaseline = "middle";
        const metrics = context.measureText(compact);
        const width = Math.min(this._cssWidth - 16, metrics.width + 24);
        const y = Math.max(8, this._cssHeight - 68);
        context.fillStyle = "rgba(4, 11, 18, 0.82)";
        context.fillRect(8, y, width, 27);
        context.strokeStyle = "rgba(250, 204, 21, 0.62)";
        context.strokeRect(8.5, y + 0.5, width - 1, 26);
        context.fillStyle = "rgba(255, 251, 235, 0.98)";
        context.fillText(compact, 20, y + 14);
        context.restore();
    }

    private _drawDiagnostics(frame: HandTrackingFrame | null) {
        const context = this._context;
        if (!context) return;
        const status = this._runtime.status;
        const error = this._runtime.error;
        const frameText = frame
            ? `рук ${frame.hands.length}  ${this._runtime.inferenceFps.toFixed(1)} Hz  ${frame.inferenceMs.toFixed(1)} ms  ${frame.sourceWidth}x${frame.sourceHeight}${frame.mirrored ? "  зеркало" : ""}`
            : status === "IDLE" || status === "STOPPED"
                ? "распознавание выключено — нажмите ⏻ в Camera / Hand Tracking"
                : status === "STARTING"
                    ? "запуск камеры и MediaPipe"
                    : "ожидание кадра — покажите ладонь";
        const control = this._controlDebug;
        const controlText = control
            ? `  ${control.outputEnabled ? "JOY" : "SIM"} ${control.gateState} ${Math.round(control.score * 100)}%  M ${control.moveX.toFixed(2)},${control.moveZ.toFixed(2)}  L ${control.lookYawRate.toFixed(2)},${control.lookPitchRate.toFixed(2)}`
            : "";
        const text = error ? `${status}  ${error}` : `${status}  ${frameText}${controlText}`;
        const compact = text.length > 150 ? `${text.slice(0, 147)}...` : text;
        context.save();
        context.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
        context.textBaseline = "middle";
        const metrics = context.measureText(compact);
        const width = Math.min(this._cssWidth - 16, metrics.width + 20);
        context.fillStyle = status === "ERROR" || status === "UNSUPPORTED"
            ? "rgba(105, 18, 25, 0.86)"
            : "rgba(4, 11, 18, 0.76)";
        context.fillRect(8, this._cssHeight - 34, width, 26);
        context.strokeStyle = status === "ERROR" || status === "UNSUPPORTED"
            ? "rgba(255, 105, 120, 0.9)"
            : "rgba(103, 232, 249, 0.62)";
        context.strokeRect(8.5, this._cssHeight - 33.5, width - 1, 25);
        context.fillStyle = "rgba(244, 250, 255, 0.96)";
        context.fillText(compact, 18, this._cssHeight - 21);
        context.restore();
    }
}
