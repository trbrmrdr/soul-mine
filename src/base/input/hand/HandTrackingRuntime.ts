import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

import {
    createHandTrackingConfig,
    HandTrackingConfig,
} from "./HandTrackingConfig";
import {
    HandTrackingFrame,
    HandTrackingLandmark,
    HandTrackingStatus,
    TrackedHand,
} from "./HandTrackingTypes";

export type HandTrackingRuntimeOptions = {
    /** Локальная папка с WASM-файлами MediaPipe Tasks Vision. */
    wasmRootUrl: string;
    /** Локальный URL hand_landmarker.task. */
    modelAssetUrl: string;
    delegate?: "CPU" | "GPU";
    config?: Partial<HandTrackingConfig>;
};

export type HandTrackingRuntimeListener = () => void;

function errorMessage(error: unknown) {
    if (error instanceof Error) return error.message;
    return String(error || "Unknown hand tracking error");
}

function stopMediaStream(stream: MediaStream | null) {
    stream?.getTracks().forEach((track) => track.stop());
}

function copyLandmark(source: any, mirror: boolean): HandTrackingLandmark {
    const landmark: {
        x: number;
        y: number;
        z: number;
        visibility?: number;
        presence?: number;
    } = {
        x: mirror ? 1 - Number(source?.x || 0) : Number(source?.x || 0),
        y: Number(source?.y || 0),
        z: Number(source?.z || 0),
    };
    if (Number.isFinite(source?.visibility)) landmark.visibility = Number(source.visibility);
    if (Number.isFinite(source?.presence)) landmark.presence = Number(source.presence);
    return Object.freeze(landmark);
}

function physicalHandednessLabel(source: unknown) {
    const label = String(source || "Unknown");
    // MediaPipe's handedness classifier assumes a horizontally mirrored input.
    // detectForVideo receives the raw browser video, so swap the classifier
    // label once here. Display mirroring must not change physical handedness.
    if (label.toLowerCase() === "left") return "Right";
    if (label.toLowerCase() === "right") return "Left";
    return label;
}

export class HandTrackingRuntime {
    readonly video: HTMLVideoElement;
    readonly config: HandTrackingConfig;

    private readonly _options: HandTrackingRuntimeOptions;
    private readonly _listeners = new Set<HandTrackingRuntimeListener>();
    private _landmarker: HandLandmarker | null = null;
    private _landmarkerPromise: Promise<HandLandmarker> | null = null;
    private _startPromise: Promise<void> | null = null;
    private _stream: MediaStream | null = null;
    private _status: HandTrackingStatus = "IDLE";
    private _error: string | null = null;
    private _latestFrame: HandTrackingFrame | null = null;
    private _animationFrame = 0;
    private _generation = 0;
    private _sequence = 0;
    private _inferenceInFlight = false;
    private _lastInferenceStartedAt = 0;
    private _lastPublishedAt = 0;
    private _lastVideoTime = -1;
    private _inferenceFps = 0;
    private _lastInferenceMs = 0;
    private _windowFocused = true;
    private _cancelVideoReady: (() => void) | null = null;
    private _detectorOptionsQueue: Promise<void> = Promise.resolve();
    private _disposed = false;

    private readonly _onVisibilityChange = () => {
        if (document.hidden) {
            this._pauseInference();
        } else if (this._windowFocused) {
            this._scheduleInference();
        }
    };

    private readonly _onWindowBlur = () => {
        this._windowFocused = false;
        this._pauseInference();
    };

    private readonly _onWindowFocus = () => {
        this._windowFocused = true;
        if (!document.hidden) this._scheduleInference();
    };

    private readonly _onPageHide = () => this.stop();

    private readonly _onAnimationFrame = (now: number) => {
        this._animationFrame = 0;
        if (!this._canInfer()) return;

        const intervalMs = 1000 / this.config.inferenceHz;
        if (now - this._lastInferenceStartedAt < intervalMs) {
            this._scheduleInference();
            return;
        }
        if (this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
            this._scheduleInference();
            return;
        }
        if (this.video.currentTime === this._lastVideoTime || this._inferenceInFlight) {
            this._scheduleInference();
            return;
        }

        this._lastInferenceStartedAt = now;
        this._lastVideoTime = this.video.currentTime;
        this._inferenceInFlight = true;
        const startedAt = performance.now();
        try {
            // detectForVideo синхронен. Ограниченный RAF-цикл не создаёт очередь
            // кадров и оставляет точку замены на Worker внутри одного runtime.
            const result = this._landmarker!.detectForVideo(this.video, now);
            const finishedAt = performance.now();
            this._lastInferenceMs = finishedAt - startedAt;
            this._publishFrame(result, finishedAt);
        } catch (error) {
            this._fail(error);
            return;
        } finally {
            this._inferenceInFlight = false;
        }
        this._scheduleInference();
    };

    constructor(options: HandTrackingRuntimeOptions) {
        if (typeof document === "undefined") {
            throw new Error("HandTrackingRuntime requires a DOM document");
        }
        if (!options.wasmRootUrl || !options.modelAssetUrl) {
            throw new Error("HandTrackingRuntime requires local wasmRootUrl and modelAssetUrl");
        }

        this._options = { ...options };
        this.config = createHandTrackingConfig(options.config);
        this.video = document.createElement("video");
        this.video.muted = true;
        this.video.autoplay = false;
        this.video.playsInline = true;
        this.video.setAttribute("aria-hidden", "true");

        document.addEventListener("visibilitychange", this._onVisibilityChange);
        window.addEventListener("blur", this._onWindowBlur);
        window.addEventListener("focus", this._onWindowFocus);
        window.addEventListener("pagehide", this._onPageHide);
    }

    get status() {
        return this._status;
    }

    get error() {
        return this._error;
    }

    get latestFrame() {
        return this._latestFrame;
    }

    get inferenceFps() {
        return this._inferenceFps;
    }

    get lastInferenceMs() {
        return this._lastInferenceMs;
    }

    get running() {
        return this._status === "RUNNING";
    }

    subscribe(listener: HandTrackingRuntimeListener) {
        if (this._disposed) return () => undefined;
        this._listeners.add(listener);
        listener();
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this._listeners.delete(listener);
        };
    }

    start(): Promise<void> {
        if (this._disposed) return Promise.reject(new Error("HandTrackingRuntime is disposed"));
        if (this._status === "RUNNING") return Promise.resolve();
        if (this._startPromise) return this._startPromise;

        const promise = this._startInternal();
        this._startPromise = promise;
        promise.then(
            () => {
                if (this._startPromise === promise) this._startPromise = null;
            },
            () => {
                if (this._startPromise === promise) this._startPromise = null;
            },
        );
        return promise;
    }

    stop() {
        this._generation += 1;
        this._startPromise = null;
        this._cancelVideoReady?.();
        this._cancelVideoReady = null;
        this._cancelInferenceFrame();
        this._inferenceInFlight = false;
        this._clearFrameTiming();
        this._latestFrame = null;
        this._stopStream();
        this._error = null;
        if (!this._disposed) this._status = "STOPPED";
        this._notify();
    }

    async applyConfig(patch: Partial<HandTrackingConfig>) {
        if (this._disposed) return;
        const previous = { ...this.config };
        const next = createHandTrackingConfig({ ...this.config, ...patch });
        Object.assign(this.config, next);

        const cameraChanged = previous.deviceId !== next.deviceId
            || previous.facingMode !== next.facingMode
            || previous.cameraWidth !== next.cameraWidth
            || previous.cameraHeight !== next.cameraHeight
            || previous.cameraFrameRate !== next.cameraFrameRate;
        const detectorChanged = previous.maxHands !== next.maxHands
            || previous.minHandDetectionConfidence !== next.minHandDetectionConfidence
            || previous.minHandPresenceConfidence !== next.minHandPresenceConfidence
            || previous.minTrackingConfidence !== next.minTrackingConfidence;

        if (detectorChanged && this._landmarker) {
            const landmarker = this._landmarker;
            const detectorOptions = this._getDetectorOptions();
            this._cancelInferenceFrame();
            const update = this._detectorOptionsQueue.then(() => landmarker.setOptions(detectorOptions));
            this._detectorOptionsQueue = update.then(() => undefined, () => undefined);
            try {
                await update;
            } finally {
                this._scheduleInference();
            }
        }
        if (cameraChanged && (this._status === "RUNNING" || this._status === "STARTING")) {
            this.stop();
            await this.start();
            return;
        }

        if (previous.mirror !== next.mirror && this._latestFrame) {
            this._latestFrame = this._mirrorExistingFrame(this._latestFrame, next.mirror);
        }
        this._notify();
    }

    dispose() {
        if (this._disposed) return;
        this.stop();
        this._disposed = true;
        this._status = "STOPPED";
        document.removeEventListener("visibilitychange", this._onVisibilityChange);
        window.removeEventListener("blur", this._onWindowBlur);
        window.removeEventListener("focus", this._onWindowFocus);
        window.removeEventListener("pagehide", this._onPageHide);
        this._landmarker?.close();
        this._landmarker = null;
        this._landmarkerPromise = null;
        this._listeners.clear();
    }

    private async _startInternal() {
        const generation = ++this._generation;
        this._status = "STARTING";
        this._error = null;
        this._latestFrame = null;
        this._notify();

        if (!navigator.mediaDevices?.getUserMedia) {
            const error = new Error("Camera API is unavailable. Use HTTPS or localhost and a supported browser.");
            this._status = "UNSUPPORTED";
            this._error = error.message;
            this._notify();
            throw error;
        }

        try {
            const landmarker = await this._ensureLandmarker();
            await this._detectorOptionsQueue;
            if (generation !== this._generation || this._disposed) return;

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: this._getVideoConstraints(),
            });
            if (generation !== this._generation || this._disposed) {
                stopMediaStream(stream);
                return;
            }

            this._landmarker = landmarker;
            this._stream = stream;
            this.video.srcObject = stream;
            await this._waitForVideoReady();
            if (generation !== this._generation || this._disposed) return;
            await this.video.play();
            if (generation !== this._generation || this._disposed) return;

            this._clearFrameTiming();
            this._status = "RUNNING";
            this._error = null;
            this._notify();
            this._scheduleInference();
        } catch (error) {
            if (generation !== this._generation || this._disposed) return;
            this._stopStream();
            this._status = "ERROR";
            this._error = errorMessage(error);
            this._notify();
            throw error;
        }
    }

    private _ensureLandmarker() {
        if (this._landmarker) return Promise.resolve(this._landmarker);
        if (this._landmarkerPromise) return this._landmarkerPromise;

        const promise = FilesetResolver.forVisionTasks(this._options.wasmRootUrl)
            .then(async (vision) => {
                const delegate = this._options.delegate ?? "GPU";
                const create = (nextDelegate: "CPU" | "GPU") => HandLandmarker.createFromOptions(vision, {
                    baseOptions: {
                        modelAssetPath: this._options.modelAssetUrl,
                        delegate: nextDelegate,
                    },
                    runningMode: "VIDEO",
                    ...this._getDetectorOptions(),
                });
                try {
                    return await create(delegate);
                } catch (error) {
                    if (delegate !== "GPU") throw error;
                    console.warn("[HandTracking] GPU delegate unavailable; retrying on CPU", error);
                    return create("CPU");
                }
            })
            .then((landmarker) => {
                if (this._disposed) {
                    landmarker.close();
                    throw new Error("HandTrackingRuntime is disposed");
                }
                this._landmarker = landmarker;
                return landmarker;
            });
        this._landmarkerPromise = promise;
        promise.then(
            () => undefined,
            () => {
                if (this._landmarkerPromise === promise) this._landmarkerPromise = null;
            },
        );
        return promise;
    }

    private _getDetectorOptions() {
        return {
            numHands: this.config.maxHands,
            minHandDetectionConfidence: this.config.minHandDetectionConfidence,
            minHandPresenceConfidence: this.config.minHandPresenceConfidence,
            minTrackingConfidence: this.config.minTrackingConfidence,
        };
    }

    private _getVideoConstraints(): MediaTrackConstraints {
        const config = this.config;
        const constraints: MediaTrackConstraints = {
            width: { ideal: config.cameraWidth },
            height: { ideal: config.cameraHeight },
            frameRate: { ideal: config.cameraFrameRate, max: config.cameraFrameRate },
        };
        if (config.deviceId) {
            constraints.deviceId = { exact: config.deviceId };
        } else {
            constraints.facingMode = { ideal: config.facingMode };
        }
        return constraints;
    }

    private _waitForVideoReady() {
        if (this.video.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();
        return new Promise<void>((resolve, reject) => {
            let settled = false;
            const cleanup = () => {
                this.video.removeEventListener("loadedmetadata", onReady);
                this.video.removeEventListener("error", onError);
                if (this._cancelVideoReady === cancel) this._cancelVideoReady = null;
            };
            const finish = (error?: Error) => {
                if (settled) return;
                settled = true;
                cleanup();
                if (error) reject(error);
                else resolve();
            };
            const onReady = () => finish();
            const onError = () => finish(new Error("Unable to start the selected camera stream"));
            const cancel = () => finish(new Error("Camera start was cancelled"));
            this._cancelVideoReady = cancel;
            this.video.addEventListener("loadedmetadata", onReady);
            this.video.addEventListener("error", onError);
        });
    }

    private _canInfer() {
        return this._status === "RUNNING"
            && !document.hidden
            && this._windowFocused
            && !this._disposed
            && !!this._landmarker
            && !!this._stream;
    }

    private _scheduleInference() {
        if (!this._canInfer() || this._animationFrame) return;
        this._animationFrame = requestAnimationFrame(this._onAnimationFrame);
    }

    private _cancelInferenceFrame() {
        if (!this._animationFrame) return;
        cancelAnimationFrame(this._animationFrame);
        this._animationFrame = 0;
    }

    private _pauseInference() {
        if (this._status !== "RUNNING") return;
        this._cancelInferenceFrame();
        this._latestFrame = null;
        this._clearFrameTiming();
        this._notify();
    }

    private _publishFrame(result: any, timestampMs: number) {
        const handedness = Array.isArray(result?.handedness) ? result.handedness : [];
        const imageLandmarks = Array.isArray(result?.landmarks) ? result.landmarks : [];
        const worldLandmarks = Array.isArray(result?.worldLandmarks) ? result.worldLandmarks : [];
        const hands: TrackedHand[] = imageLandmarks.map((landmarks: any[], index: number) => {
            const category = handedness[index]?.[0];
            return Object.freeze({
                landmarks: Object.freeze((landmarks || []).map((item) => copyLandmark(item, this.config.mirror))),
                worldLandmarks: Object.freeze((worldLandmarks[index] || []).map((item: any) => copyLandmark(item, false))),
                handedness: Object.freeze({
                    label: physicalHandednessLabel(category?.categoryName || category?.displayName),
                    score: Number(category?.score || 0),
                    index: Number.isFinite(category?.index) ? Number(category.index) : index,
                }),
            });
        });

        if (this._lastPublishedAt > 0) {
            const instantFps = 1000 / Math.max(1, timestampMs - this._lastPublishedAt);
            this._inferenceFps = this._inferenceFps > 0
                ? this._inferenceFps * 0.8 + instantFps * 0.2
                : instantFps;
        }
        this._lastPublishedAt = timestampMs;
        this._latestFrame = Object.freeze({
            sequence: ++this._sequence,
            timestampMs,
            mediaTimeSeconds: this.video.currentTime,
            sourceWidth: this.video.videoWidth,
            sourceHeight: this.video.videoHeight,
            mirrored: this.config.mirror,
            inferenceMs: this._lastInferenceMs,
            hands: Object.freeze(hands),
        });
        this._notify();
    }

    private _mirrorExistingFrame(frame: HandTrackingFrame, mirror: boolean): HandTrackingFrame {
        if (frame.mirrored === mirror) return frame;
        const hands = frame.hands.map((hand) => Object.freeze({
            ...hand,
            landmarks: Object.freeze(hand.landmarks.map((landmark) => Object.freeze({
                ...landmark,
                x: 1 - landmark.x,
            }))),
        }));
        return Object.freeze({
            ...frame,
            mirrored: mirror,
            hands: Object.freeze(hands),
        });
    }

    private _clearFrameTiming() {
        this._lastInferenceStartedAt = 0;
        this._lastPublishedAt = 0;
        this._lastVideoTime = -1;
        this._inferenceFps = 0;
        this._lastInferenceMs = 0;
    }

    private _stopStream() {
        this.video.pause();
        this.video.srcObject = null;
        stopMediaStream(this._stream);
        this._stream = null;
    }

    private _fail(error: unknown) {
        this._cancelInferenceFrame();
        this._latestFrame = null;
        this._stopStream();
        this._status = "ERROR";
        this._error = errorMessage(error);
        this._notify();
    }

    private _notify() {
        this._listeners.forEach((listener) => {
            try {
                listener();
            } catch (error) {
                console.error("HandTrackingRuntime listener failed", error);
            }
        });
    }
}
