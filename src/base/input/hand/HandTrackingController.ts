import type { AppInputSourceHandle } from "../AppInputRouter";
import AppInputRouter from "../AppInputRouter";
import {
    HandJoystickMapper,
    HandJoystickSnapshot,
    normalizeHandJoystickConfig,
} from "./HandJoystickMapper";
import { HandPoseCapture } from "./HandPoseTemplate";
import {
    HandTrackingControlDebugState,
    HandTrackingOverlay,
} from "./HandTrackingOverlay";
import { HandTrackingRuntime } from "./HandTrackingRuntime";
import {
    HandTrackingPreferredHand,
    HandTrackingSystemConfig,
} from "./HandTrackingSettings";
import type { HandTrackingFrame, TrackedHand } from "./HandTrackingTypes";

export type HandTrackingControllerOptions = {
    canvas: HTMLElement;
    mountTarget?: HTMLElement | null;
    inputRouter: AppInputRouter;
    config: HandTrackingSystemConfig;
    wasmRootUrl?: string;
    modelAssetUrl?: string;
    onConfigChanged?: () => void;
};

export type HandTrackingControllerStatus = {
    runtime: string;
    error: string;
    hands: number;
    inferenceHz: number;
    inferenceMs: number;
    pose: string;
    poseProgress: number;
    poseStability: number;
    poseScore: number;
    joystick: string;
    moveX: number;
    moveZ: number;
    lookYaw: number;
    lookPitch: number;
    activationProgress: number;
    guide: string;
};

const INPUT_SOURCE_ID = "base-hand-tracking";
const DEFAULT_WASM_ROOT_URL = "/assets/mediapipe/wasm";
const DEFAULT_MODEL_ASSET_URL = "/assets/mediapipe/hand_landmarker.task";

function finite(value: unknown, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function nowMs() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export class HandTrackingController {
    readonly config: HandTrackingSystemConfig;
    readonly runtime: HandTrackingRuntime;
    readonly overlay: HandTrackingOverlay;
    readonly capture: HandPoseCapture;
    readonly mapper: HandJoystickMapper;
    readonly status: HandTrackingControllerStatus = {
        runtime: "IDLE",
        error: "",
        hands: 0,
        inferenceHz: 0,
        inferenceMs: 0,
        pose: "none",
        poseProgress: 0,
        poseStability: 0,
        poseScore: 0,
        joystick: "off",
        moveX: 0,
        moveZ: 0,
        lookYaw: 0,
        lookPitch: 0,
        activationProgress: 0,
        guide: "Включите распознавание рук в заголовке группы.",
    };

    private readonly _canvas: HTMLElement;
    private readonly _host: HTMLDivElement;
    private readonly _source: AppInputSourceHandle;
    private readonly _onConfigChanged: () => void;
    private readonly _releaseRuntime: () => void;
    private readonly _resizeObserver: ResizeObserver | null;
    private _lastFrameSequence = -1;
    private _lastBoundsSyncAt = -Infinity;
    private _sourceActive = false;
    private _disposed = false;

    private readonly _syncBoundsListener = () => this.syncBounds();
    private readonly _onPageShow = () => {
        if (this._disposed
            || !this.config.session.trackingEnabled
            || this.runtime.running
            || this.runtime.status === "STARTING") return;
        void this.runtime.start().catch((error) => {
            console.error("[HandTracking] Cannot resume camera after page restore", error);
        });
    };

    constructor(options: HandTrackingControllerOptions) {
        if (typeof document === "undefined") {
            throw new Error("HandTrackingController requires a DOM document");
        }
        this.config = options.config;
        this._canvas = options.canvas;
        this._onConfigChanged = options.onConfigChanged ?? (() => undefined);

        const host = document.createElement("div");
        host.className = "soulmine-hand-tracking-host";
        host.dataset.handTrackingHost = "base";
        host.setAttribute("aria-hidden", "true");
        (options.mountTarget ?? document.body).appendChild(host);
        this._host = host;

        this.runtime = new HandTrackingRuntime({
            wasmRootUrl: options.wasmRootUrl ?? DEFAULT_WASM_ROOT_URL,
            modelAssetUrl: options.modelAssetUrl ?? DEFAULT_MODEL_ASSET_URL,
            config: this.config.tracker,
            delegate: "GPU",
        });
        this.overlay = new HandTrackingOverlay(this.runtime, {
            mountTarget: host,
            config: {
                ...this.config.overlay,
                visible: false,
            },
        });
        this.capture = new HandPoseCapture(this.config.capture);
        this.mapper = new HandJoystickMapper(
            this._getEffectiveTemplate(),
            this._getEffectiveJoystickConfig(),
        );
        this._source = options.inputRouter.registerSource(INPUT_SOURCE_ID, {
            active: false,
            priority: 40,
            exclusiveWhenActive: false,
            releaseGraceMs: 60,
        });
        this._releaseRuntime = this.runtime.subscribe(() => this._syncRuntimeStatus());

        if (typeof ResizeObserver !== "undefined") {
            this._resizeObserver = new ResizeObserver(this._syncBoundsListener);
            this._resizeObserver.observe(this._canvas);
        } else {
            this._resizeObserver = null;
        }
        window.addEventListener("resize", this._syncBoundsListener);
        window.addEventListener("scroll", this._syncBoundsListener, true);
        window.visualViewport?.addEventListener("resize", this._syncBoundsListener);
        window.visualViewport?.addEventListener("scroll", this._syncBoundsListener);
        window.addEventListener("pageshow", this._onPageShow);
        this.syncBounds();
        this._syncRuntimeStatus();
    }

    async setTrackingEnabled(enabled: boolean) {
        if (this._disposed) return;
        const next = enabled === true;
        this.config.session.trackingEnabled = next;
        this._onConfigChanged();
        this._syncOverlayVisibility();
        if (!next) {
            this.runtime.stop();
            this.capture.cancel();
            this.mapper.reset();
            this._deactivateSource();
            this.overlay.setControlDebugState(null);
            this._syncControllerStatus(null);
            return;
        }

        try {
            await this.runtime.start();
        } catch (error) {
            // Runtime exposes the actionable browser/media error to GUI and overlay.
            console.error("[HandTracking] Cannot start camera", error);
        } finally {
            this._syncRuntimeStatus();
        }
    }

    setDebugOverlayEnabled(enabled: boolean) {
        if (this._disposed) return;
        this.config.session.debugOverlayEnabled = enabled === true;
        if (!enabled && !this.config.session.joystickEnabled) {
            this.mapper.reset();
            this.overlay.setControlDebugState(null);
            this._syncControllerStatus(null);
        }
        this._onConfigChanged();
        this._syncOverlayVisibility();
    }

    async setJoystickEnabled(enabled: boolean) {
        if (this._disposed) return;
        this.config.session.joystickEnabled = enabled === true;
        this._onConfigChanged();
        if (!enabled) {
            this._deactivateSource();
            if (!this.config.session.debugOverlayEnabled) {
                this.mapper.reset();
                this.overlay.setControlDebugState(null);
                this._syncControllerStatus(null);
            }
            return;
        }
        if (!this.config.session.trackingEnabled || !this.runtime.running) {
            await this.setTrackingEnabled(true);
        }
    }

    setRequirePose(enabled: boolean) {
        if (this._disposed) return;
        this.config.session.requirePose = enabled === true;
        this._applyMapperContract();
        this.overlay.setControlDebugState(null);
        this._syncControllerStatus(null);
        this._onConfigChanged();
    }

    setPreferredHand(value: HandTrackingPreferredHand) {
        if (this._disposed) return;
        this.config.session.preferredHand = value === "LEFT" || value === "RIGHT" ? value : "ANY";
        this.mapper.reset();
        this._deactivateSource();
        this.overlay.setControlDebugState(null);
        this._syncControllerStatus(null);
        this._onConfigChanged();
    }

    async applyTrackerConfig() {
        if (this._disposed) return;
        try {
            await this.runtime.applyConfig(this.config.tracker);
        } catch (error) {
            // Runtime already keeps the actionable media/detector status for GUI.
            console.error("[HandTracking] Cannot apply camera/detector settings", error);
        } finally {
            this.mapper.reset();
            this._deactivateSource();
            this._syncRuntimeStatus();
            this._onConfigChanged();
        }
    }

    applyOverlayConfig() {
        if (this._disposed) return;
        this.overlay.applyConfig({
            ...this.config.overlay,
            visible: this._shouldShowOverlay(),
        });
        this._onConfigChanged();
    }

    applyCaptureConfig() {
        if (this._disposed) return;
        this.capture.applyConfig(this.config.capture);
        this._onConfigChanged();
    }

    applyJoystickConfig() {
        if (this._disposed) return;
        // Tweakpane keeps references to both objects. Normalize in place so the
        // controls do not become stale after the first edit.
        const normalized = normalizeHandJoystickConfig(this.config.joystick);
        const gate = this.config.joystick.gate;
        Object.assign(gate, normalized.gate);
        Object.assign(this.config.joystick, normalized, { gate });
        this._applyMapperContract();
        this.overlay.setControlDebugState(null);
        this._syncControllerStatus(null);
        this._onConfigChanged();
    }

    /** Re-applies an in-place GUI reset to every live hand subsystem. */
    async synchronizeConfig() {
        if (this._disposed) return;
        this.capture.cancel();
        this.capture.applyConfig(this.config.capture);
        this._applyMapperContract();
        this._deactivateSource();
        this.overlay.setControlDebugState(null);

        if (!this.config.session.trackingEnabled) this.runtime.stop();
        try {
            await this.runtime.applyConfig(this.config.tracker);
            if (this.config.session.trackingEnabled && !this.runtime.running) {
                await this.runtime.start();
            }
        } catch (error) {
            console.error("[HandTracking] Cannot synchronize reset settings", error);
        }

        this.overlay.applyConfig({
            ...this.config.overlay,
            visible: this._shouldShowOverlay(),
        });
        this.status.pose = this.config.poseTemplate
            ? `saved ${this.config.poseTemplate.frameCount}f`
            : "none";
        this.status.poseProgress = 0;
        this.status.poseStability = this.config.poseTemplate?.stability ?? 0;
        this._syncControllerStatus(null);
        this._syncRuntimeStatus();
        this._onConfigChanged();
    }

    async capturePose() {
        if (this._disposed) return;
        if (!this.runtime.running) {
            await this.setTrackingEnabled(true);
        }
        if (!this.runtime.running) return;
        this.capture.applyConfig(this.config.capture);
        this.capture.begin(nowMs());
        this.status.pose = "capturing";
        this.status.poseProgress = 0;
        this.status.poseStability = 0;
    }

    clearPose() {
        if (this._disposed) return;
        this.capture.cancel();
        this.capture.applyConfig(this.config.capture);
        this.config.poseTemplate = null;
        this._applyMapperContract();
        this.status.pose = "none";
        this.status.poseProgress = 0;
        this.status.poseStability = 0;
        this._onConfigChanged();
    }

    recenter() {
        if (this._disposed) return false;
        const hand = this._selectHand(this._getFreshFrame(nowMs()));
        return hand ? this.mapper.recenter(hand) : false;
    }

    update(deltaSeconds: number) {
        if (this._disposed) return;
        const now = nowMs();
        if (now - this._lastBoundsSyncAt > 500) this.syncBounds();

        const frame = this._getFreshFrame(now);
        const hand = this._selectHand(frame);
        if (frame && frame.sequence !== this._lastFrameSequence) {
            this._lastFrameSequence = frame.sequence;
            this._updateCapture(hand, frame.timestampMs);
        }

        if (!this.config.session.trackingEnabled) {
            this._deactivateSource();
            this.overlay.setControlDebugState(null);
            this._syncControllerStatus(null);
            return;
        }

        // Debug is a real dry-run path: keep evaluating gate, neutral, movement
        // and camera vectors while router output is disabled.
        if (!this.config.session.joystickEnabled && !this.config.session.debugOverlayEnabled) {
            this._deactivateSource();
            this.overlay.setControlDebugState(null);
            this._syncControllerStatus(null);
            return;
        }

        const snapshot = this.mapper.update(
            hand,
            now,
            finite(deltaSeconds),
            frame?.mirrored === true,
        );
        this._syncControllerStatus(snapshot);
        if (this.config.session.debugOverlayEnabled) this._syncControlOverlay(snapshot);
        else this.overlay.setControlDebugState(null);
        if (!this.config.session.joystickEnabled || !snapshot.active) {
            this._deactivateSource();
            return;
        }

        this._source.setActive(true);
        this._sourceActive = true;
        this._source.setMove(snapshot.moveX, snapshot.moveZ);
        const delta = Math.max(0, Math.min(this.config.joystick.maxDeltaSeconds, finite(deltaSeconds)));
        this._source.addLookDelta(
            snapshot.lookYawRate * delta,
            snapshot.lookPitchRate * delta,
        );
    }

    syncBounds() {
        if (this._disposed) return;
        const rect = this._canvas.getBoundingClientRect();
        this._host.style.left = `${rect.left.toFixed(2)}px`;
        this._host.style.top = `${rect.top.toFixed(2)}px`;
        this._host.style.width = `${Math.max(1, rect.width).toFixed(2)}px`;
        this._host.style.height = `${Math.max(1, rect.height).toFixed(2)}px`;
        this._lastBoundsSyncAt = nowMs();
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._deactivateSource();
        this._source.dispose();
        this._releaseRuntime();
        this.overlay.dispose();
        this.runtime.dispose();
        this._resizeObserver?.disconnect();
        window.removeEventListener("resize", this._syncBoundsListener);
        window.removeEventListener("scroll", this._syncBoundsListener, true);
        window.visualViewport?.removeEventListener("resize", this._syncBoundsListener);
        window.visualViewport?.removeEventListener("scroll", this._syncBoundsListener);
        window.removeEventListener("pageshow", this._onPageShow);
        this._host.remove();
    }

    private _getEffectiveJoystickConfig() {
        return normalizeHandJoystickConfig({
            ...this.config.joystick,
            gate: {
                ...this.config.joystick.gate,
                allowAnyHandWithoutTemplate: !this.config.session.requirePose,
            },
        });
    }

    private _getEffectiveTemplate() {
        return this.config.session.requirePose ? this.config.poseTemplate : null;
    }

    private _applyMapperContract() {
        this.mapper.applyConfig(this._getEffectiveJoystickConfig());
        this.mapper.setTemplate(this._getEffectiveTemplate());
        this._deactivateSource();
    }

    private _getFreshFrame(now: number) {
        const frame = this.runtime.latestFrame;
        if (!frame) return null;
        const maxAgeMs = Math.max(220, 3000 / Math.max(1, this.config.tracker.inferenceHz));
        return now - frame.timestampMs <= maxAgeMs ? frame : null;
    }

    private _selectHand(frame: HandTrackingFrame | null): TrackedHand | null {
        if (!frame?.hands.length) return null;
        const preferred = this.config.session.preferredHand;
        let selected: TrackedHand | null = null;
        let selectedScore = -Infinity;
        frame.hands.forEach((hand) => {
            const label = String(hand.handedness.label || "").toUpperCase();
            if (preferred !== "ANY" && label !== preferred) return;
            const score = finite(hand.handedness.score);
            if (!selected || score > selectedScore) {
                selected = hand;
                selectedScore = score;
            }
        });
        return selected;
    }

    private _updateCapture(hand: TrackedHand | null, timestampMs: number) {
        if (this.capture.snapshot.state !== "capturing") return;
        const capture = this.capture.addSample(hand, timestampMs);
        this.status.pose = capture.state;
        this.status.poseProgress = capture.progress;
        this.status.poseStability = capture.stability;
        if (capture.state === "complete" && capture.template) {
            this.config.poseTemplate = capture.template;
            this._applyMapperContract();
            this._onConfigChanged();
        } else if (capture.state === "failed") {
            this.status.pose = `failed: ${capture.failureReason}`;
        }
    }

    private _syncRuntimeStatus() {
        const frame = this.runtime.latestFrame;
        this.status.runtime = this.runtime.status;
        this.status.error = this.runtime.error ?? "";
        this.status.hands = frame?.hands.length ?? 0;
        this.status.inferenceHz = this.runtime.inferenceFps;
        this.status.inferenceMs = this.runtime.lastInferenceMs;
        if (this.capture.snapshot.state !== "capturing" && this.config.poseTemplate) {
            this.status.pose = `saved ${this.config.poseTemplate.frameCount}f`;
            this.status.poseStability = this.config.poseTemplate.stability;
        }
        this._syncOverlayVisibility();
    }

    private _syncControllerStatus(snapshot: HandJoystickSnapshot | null) {
        if (!snapshot) {
            this.status.joystick = this.config.session.joystickEnabled ? "waiting" : "simulation";
            this.status.poseScore = 0;
            this.status.moveX = 0;
            this.status.moveZ = 0;
            this.status.lookYaw = 0;
            this.status.lookPitch = 0;
            this.status.activationProgress = 0;
            this.status.guide = this._getControlGuide(null);
            return;
        }
        this.status.joystick = `${this.config.session.joystickEnabled ? "JOY" : "SIM"} ${snapshot.gateState}`;
        this.status.poseScore = snapshot.score;
        this.status.moveX = snapshot.moveX;
        this.status.moveZ = snapshot.moveZ;
        this.status.lookYaw = snapshot.lookYawRate;
        this.status.lookPitch = snapshot.lookPitchRate;
        this.status.activationProgress = snapshot.candidateProgress;
        this.status.guide = this._getControlGuide(snapshot);
    }

    private _syncControlOverlay(snapshot: HandJoystickSnapshot) {
        const state: HandTrackingControlDebugState = {
            active: snapshot.active,
            outputEnabled: this.config.session.joystickEnabled,
            gateState: snapshot.gateState,
            score: snapshot.score,
            candidateProgress: snapshot.candidateProgress,
            guide: this.status.guide,
            hasHand: snapshot.hasHand,
            centerX: snapshot.centerX,
            centerY: snapshot.centerY,
            neutralCenterX: snapshot.neutralCenterX,
            neutralCenterY: snapshot.neutralCenterY,
            moveRangeX: this.config.joystick.moveRangeX,
            moveRangeY: this.config.joystick.moveRangeY,
            moveDeadzone: this.config.joystick.moveDeadzone,
            moveX: snapshot.moveX,
            moveZ: snapshot.moveZ,
            lookYawRate: snapshot.lookYawRate,
            lookPitchRate: snapshot.lookPitchRate,
            rawLookYaw: snapshot.rawLookYaw,
            rawLookPitch: snapshot.rawLookPitch,
        };
        this.overlay.setControlDebugState(state);
    }

    private _getControlGuide(snapshot: HandJoystickSnapshot | null) {
        if (!this.config.session.trackingEnabled) {
            return "Распознавание выключено — нажмите ⏻ в заголовке группы.";
        }
        if (this.runtime.status === "STARTING") return "Запускаю камеру и MediaPipe…";
        if (this.runtime.status === "ERROR" || this.runtime.status === "UNSUPPORTED") {
            return this.runtime.error || "Камера или распознавание недоступны.";
        }
        if (this.config.session.requirePose && !this.config.poseTemplate) {
            return "Сначала откройте «Сохранённый жест» и нажмите «Сохранить жест».";
        }
        if (!snapshot?.hasHand) {
            return this.config.session.requirePose
                ? "Покажите сохранённый жест в кадре."
                : "Покажите открытую ладонь и удерживайте её спокойно 0,22 с.";
        }
        if (snapshot.gateState === "candidate") {
            return `Не двигайте рукой: активация ${Math.round(snapshot.candidateProgress * 100)}%.`;
        }
        if (snapshot.gateState === "lost") return "Рука потеряна — верните её в кадр.";
        if (snapshot.gateState === "armed") {
            return this.config.session.joystickEnabled
                ? "Управление активно: двигайте ладонь, наклоняйте её для камеры."
                : "Debug-симуляция: оси видны, команды в игру не отправляются.";
        }
        return "Держите ладонь в кадре для фиксации нейтральной позиции.";
    }

    private _shouldShowOverlay() {
        return this.config.session.debugOverlayEnabled;
    }

    private _syncOverlayVisibility() {
        this.overlay.applyConfig({
            ...this.config.overlay,
            visible: this._shouldShowOverlay(),
        });
    }

    private _deactivateSource() {
        if (!this._sourceActive) return;
        this._source.reset();
        this._source.setActive(false);
        this._sourceActive = false;
    }
}

export default HandTrackingController;
