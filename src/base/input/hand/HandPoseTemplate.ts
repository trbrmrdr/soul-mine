import type {
    HandTrackingLandmark as HandLandmark,
    TrackedHand,
} from "./HandTrackingTypes";

export const HAND_POSE_TEMPLATE_SCHEMA = "soulmine.hand-pose";
export const HAND_POSE_TEMPLATE_VERSION = 1;
export const HAND_POSE_LANDMARK_COUNT = 21;
export const HAND_POSE_DESCRIPTOR_LENGTH = (
    HAND_POSE_LANDMARK_COUNT * (HAND_POSE_LANDMARK_COUNT - 1)
) / 2;

export type HandPoseCoordinateSpace = "world" | "image";
export type HandPoseHandedness = "left" | "right" | "unknown";

export interface HandPoseDescriptor {
    coordinateSpace: HandPoseCoordinateSpace;
    handedness: HandPoseHandedness;
    values: number[];
}

export interface HandPoseTemplateV1 {
    schema: typeof HAND_POSE_TEMPLATE_SCHEMA;
    version: typeof HAND_POSE_TEMPLATE_VERSION;
    coordinateSpace: HandPoseCoordinateSpace;
    handedness: HandPoseHandedness;
    values: number[];
    deviations: number[];
    frameCount: number;
    capturedAtMs: number;
    stability: number;
}

export interface HandPoseCaptureConfig {
    minFrames: number;
    minDurationMs: number;
    maxDurationMs: number;
    minConfidence: number;
    maxMeanDeviation: number;
    preferWorldLandmarks: boolean;
}

export const DEFAULT_HAND_POSE_CAPTURE_CONFIG: HandPoseCaptureConfig = {
    minFrames: 12,
    minDurationMs: 450,
    maxDurationMs: 1600,
    minConfidence: 0.55,
    maxMeanDeviation: 0.055,
    preferWorldLandmarks: true,
};

export type HandPoseCaptureState = "idle" | "capturing" | "complete" | "failed";
export type HandPoseCaptureFailureReason =
    | "none"
    | "insufficient-frames"
    | "unstable";

export interface HandPoseCaptureSnapshot {
    state: HandPoseCaptureState;
    frameCount: number;
    durationMs: number;
    progress: number;
    stability: number;
    failureReason: HandPoseCaptureFailureReason;
    template: HandPoseTemplateV1 | null;
}

export interface HandPoseMatchConfig {
    minConfidence: number;
    zeroScoreDistance: number;
    deviationAllowance: number;
    requireSameHandedness: boolean;
}

export const DEFAULT_HAND_POSE_MATCH_CONFIG: HandPoseMatchConfig = {
    minConfidence: 0.45,
    zeroScoreDistance: 0.32,
    deviationAllowance: 2.5,
    requireSameHandedness: true,
};

export type HandPoseMatchFailureReason =
    | "none"
    | "invalid-template"
    | "missing-landmarks"
    | "low-confidence"
    | "handedness-mismatch";

export interface HandPoseMatchResult {
    valid: boolean;
    score: number;
    distance: number;
    handednessMatch: boolean;
    reason: HandPoseMatchFailureReason;
}

export interface HandPoseGateConfig {
    enterScore: number;
    exitScore: number;
    dwellMs: number;
    lossGraceMs: number;
    allowAnyHandWithoutTemplate: boolean;
    match: HandPoseMatchConfig;
}

export type HandPoseGateConfigInput = Omit<Partial<HandPoseGateConfig>, "match"> & {
    match?: Partial<HandPoseMatchConfig> | null;
};

export const DEFAULT_HAND_POSE_GATE_CONFIG: HandPoseGateConfig = {
    enterScore: 0.82,
    exitScore: 0.7,
    dwellMs: 220,
    lossGraceMs: 180,
    allowAnyHandWithoutTemplate: false,
    match: { ...DEFAULT_HAND_POSE_MATCH_CONFIG },
};

export type HandPoseGateState = "idle" | "candidate" | "armed" | "lost";

export interface HandPoseGateSnapshot {
    state: HandPoseGateState;
    score: number;
    distance: number;
    candidateProgress: number;
    hasUsableHand: boolean;
    newlyArmed: boolean;
    resumed: boolean;
    released: boolean;
    matchReason: HandPoseMatchFailureReason;
}

const EMPTY_MATCH: HandPoseMatchResult = {
    valid: false,
    score: 0,
    distance: 1,
    handednessMatch: false,
    reason: "missing-landmarks",
};

function clamp(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, value));
}

function finiteNumber(value: unknown, fallback: number) {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
}

function normalizePositive(value: unknown, fallback: number, minimum: number) {
    return Math.max(minimum, finiteNumber(value, fallback));
}

function normalizeTimestamp(value: unknown, fallback = 0) {
    return Math.max(0, finiteNumber(value, fallback));
}

function canonicalHandedness(value: unknown): HandPoseHandedness {
    const normalized = String(value ?? "").trim().toLowerCase();
    if (normalized.includes("left")) return "left";
    if (normalized.includes("right")) return "right";
    return "unknown";
}

function trackedHandedness(hand: TrackedHand) {
    return canonicalHandedness(hand.handedness?.label);
}

function trackedHandConfidence(hand: TrackedHand) {
    return finiteNumber(hand.handedness?.score, 0);
}

function isFiniteLandmark(value: HandLandmark | undefined): value is HandLandmark {
    return value != null
        && Number.isFinite(Number(value.x))
        && Number.isFinite(Number(value.y))
        && Number.isFinite(Number(value.z));
}

function isLandmarkSet(value: HandLandmark[] | readonly HandLandmark[] | undefined) {
    if (!value || value.length < HAND_POSE_LANDMARK_COUNT) return false;
    for (let index = 0; index < HAND_POSE_LANDMARK_COUNT; index += 1) {
        if (!isFiniteLandmark(value[index])) return false;
    }
    return true;
}

function landmarkDistance(a: HandLandmark, b: HandLandmark) {
    return Math.hypot(
        Number(a.x) - Number(b.x),
        Number(a.y) - Number(b.y),
        Number(a.z) - Number(b.z),
    );
}

function palmScale(landmarks: readonly HandLandmark[]) {
    // Только жёсткие опорные точки ладони: сгиб пальцев почти не меняет scale.
    const scale = (
        landmarkDistance(landmarks[5], landmarks[17])
        + landmarkDistance(landmarks[0], landmarks[9])
        + landmarkDistance(landmarks[0], landmarks[5])
        + landmarkDistance(landmarks[0], landmarks[17])
    ) / 4;
    return Number.isFinite(scale) && scale > 1e-7 ? scale : 0;
}

function resolveLandmarks(
    hand: TrackedHand,
    requestedSpace?: HandPoseCoordinateSpace,
): { landmarks: readonly HandLandmark[]; coordinateSpace: HandPoseCoordinateSpace } | null {
    if (requestedSpace === "world") {
        return isLandmarkSet(hand.worldLandmarks)
            ? { landmarks: hand.worldLandmarks, coordinateSpace: "world" }
            : null;
    }
    if (requestedSpace === "image") {
        return isLandmarkSet(hand.landmarks)
            ? { landmarks: hand.landmarks, coordinateSpace: "image" }
            : null;
    }
    if (isLandmarkSet(hand.worldLandmarks)) {
        return { landmarks: hand.worldLandmarks, coordinateSpace: "world" };
    }
    if (isLandmarkSet(hand.landmarks)) {
        return { landmarks: hand.landmarks, coordinateSpace: "image" };
    }
    return null;
}

function median(values: number[]) {
    if (values.length === 0) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) * 0.5
        : sorted[middle];
}

function descriptorMedian(frames: readonly number[][]) {
    const result = new Array<number>(HAND_POSE_DESCRIPTOR_LENGTH);
    const column = new Array<number>(frames.length);
    for (let component = 0; component < HAND_POSE_DESCRIPTOR_LENGTH; component += 1) {
        for (let frame = 0; frame < frames.length; frame += 1) {
            column[frame] = frames[frame][component];
        }
        result[component] = median(column);
    }
    return result;
}

function descriptorDeviations(frames: readonly number[][], center: readonly number[]) {
    const result = new Array<number>(HAND_POSE_DESCRIPTOR_LENGTH);
    const column = new Array<number>(frames.length);
    for (let component = 0; component < HAND_POSE_DESCRIPTOR_LENGTH; component += 1) {
        for (let frame = 0; frame < frames.length; frame += 1) {
            column[frame] = Math.abs(frames[frame][component] - center[component]);
        }
        result[component] = median(column);
    }
    return result;
}

function meanDescriptorDistance(frames: readonly number[][], center: readonly number[]) {
    if (frames.length === 0) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (const frame of frames) {
        let squared = 0;
        for (let component = 0; component < center.length; component += 1) {
            const delta = frame[component] - center[component];
            squared += delta * delta;
        }
        sum += Math.sqrt(squared / center.length);
    }
    return sum / frames.length;
}

export function normalizeHandPoseCaptureConfig(
    value?: Partial<HandPoseCaptureConfig> | null,
): HandPoseCaptureConfig {
    const source = value ?? {};
    const minDurationMs = normalizePositive(
        source.minDurationMs,
        DEFAULT_HAND_POSE_CAPTURE_CONFIG.minDurationMs,
        0,
    );
    return {
        minFrames: Math.max(1, Math.round(normalizePositive(
            source.minFrames,
            DEFAULT_HAND_POSE_CAPTURE_CONFIG.minFrames,
            1,
        ))),
        minDurationMs,
        maxDurationMs: Math.max(minDurationMs, normalizePositive(
            source.maxDurationMs,
            DEFAULT_HAND_POSE_CAPTURE_CONFIG.maxDurationMs,
            minDurationMs,
        )),
        minConfidence: clamp(finiteNumber(
            source.minConfidence,
            DEFAULT_HAND_POSE_CAPTURE_CONFIG.minConfidence,
        ), 0, 1),
        maxMeanDeviation: normalizePositive(
            source.maxMeanDeviation,
            DEFAULT_HAND_POSE_CAPTURE_CONFIG.maxMeanDeviation,
            1e-5,
        ),
        preferWorldLandmarks: source.preferWorldLandmarks !== false,
    };
}

export function normalizeHandPoseMatchConfig(
    value?: Partial<HandPoseMatchConfig> | null,
): HandPoseMatchConfig {
    const source = value ?? {};
    return {
        minConfidence: clamp(finiteNumber(
            source.minConfidence,
            DEFAULT_HAND_POSE_MATCH_CONFIG.minConfidence,
        ), 0, 1),
        zeroScoreDistance: normalizePositive(
            source.zeroScoreDistance,
            DEFAULT_HAND_POSE_MATCH_CONFIG.zeroScoreDistance,
            1e-5,
        ),
        deviationAllowance: Math.max(0, finiteNumber(
            source.deviationAllowance,
            DEFAULT_HAND_POSE_MATCH_CONFIG.deviationAllowance,
        )),
        requireSameHandedness: source.requireSameHandedness !== false,
    };
}

export function normalizeHandPoseGateConfig(
    value?: HandPoseGateConfigInput | null,
): HandPoseGateConfig {
    const source = value ?? {};
    const enterScore = clamp(finiteNumber(
        source.enterScore,
        DEFAULT_HAND_POSE_GATE_CONFIG.enterScore,
    ), 0, 1);
    return {
        enterScore,
        exitScore: clamp(finiteNumber(
            source.exitScore,
            DEFAULT_HAND_POSE_GATE_CONFIG.exitScore,
        ), 0, enterScore),
        dwellMs: normalizePositive(
            source.dwellMs,
            DEFAULT_HAND_POSE_GATE_CONFIG.dwellMs,
            0,
        ),
        lossGraceMs: normalizePositive(
            source.lossGraceMs,
            DEFAULT_HAND_POSE_GATE_CONFIG.lossGraceMs,
            0,
        ),
        allowAnyHandWithoutTemplate: source.allowAnyHandWithoutTemplate === true,
        match: normalizeHandPoseMatchConfig(source.match),
    };
}

export function normalizeHandPoseTemplate(value: unknown): HandPoseTemplateV1 | null {
    if (!value || typeof value !== "object") return null;
    const source = value as Partial<HandPoseTemplateV1>;
    if (source.schema !== HAND_POSE_TEMPLATE_SCHEMA
        || source.version !== HAND_POSE_TEMPLATE_VERSION
        || (source.coordinateSpace !== "world" && source.coordinateSpace !== "image")
        || !Array.isArray(source.values)
        || !Array.isArray(source.deviations)
        || source.values.length !== HAND_POSE_DESCRIPTOR_LENGTH
        || source.deviations.length !== HAND_POSE_DESCRIPTOR_LENGTH) {
        return null;
    }
    const values = source.values.map((component) => Number(component));
    const deviations = source.deviations.map((component) => Math.max(0, Number(component)));
    if (values.some((component) => !Number.isFinite(component))
        || deviations.some((component) => !Number.isFinite(component))) {
        return null;
    }
    return {
        schema: HAND_POSE_TEMPLATE_SCHEMA,
        version: HAND_POSE_TEMPLATE_VERSION,
        coordinateSpace: source.coordinateSpace,
        handedness: canonicalHandedness(source.handedness),
        values,
        deviations,
        frameCount: Math.max(1, Math.round(finiteNumber(source.frameCount, 1))),
        capturedAtMs: normalizeTimestamp(source.capturedAtMs),
        stability: clamp(finiteNumber(source.stability, 0), 0, 1),
    };
}

export function createHandPoseDescriptor(
    hand: TrackedHand,
    requestedSpace?: HandPoseCoordinateSpace,
): HandPoseDescriptor | null {
    const resolved = resolveLandmarks(hand, requestedSpace);
    if (!resolved) return null;
    const scale = palmScale(resolved.landmarks);
    if (scale <= 0) return null;

    const values = new Array<number>(HAND_POSE_DESCRIPTOR_LENGTH);
    let component = 0;
    for (let from = 0; from < HAND_POSE_LANDMARK_COUNT - 1; from += 1) {
        for (let to = from + 1; to < HAND_POSE_LANDMARK_COUNT; to += 1) {
            values[component] = landmarkDistance(
                resolved.landmarks[from],
                resolved.landmarks[to],
            ) / scale;
            component += 1;
        }
    }
    return {
        coordinateSpace: resolved.coordinateSpace,
        handedness: trackedHandedness(hand),
        values,
    };
}

export function matchHandPose(
    templateValue: HandPoseTemplateV1 | unknown,
    hand: TrackedHand | null,
    configValue?: Partial<HandPoseMatchConfig> | null,
): HandPoseMatchResult {
    const template = normalizeHandPoseTemplate(templateValue);
    if (!template) {
        return { ...EMPTY_MATCH, reason: "invalid-template" };
    }
    if (!hand) return { ...EMPTY_MATCH };

    const config = normalizeHandPoseMatchConfig(configValue);
    if (trackedHandConfidence(hand) < config.minConfidence) {
        return { ...EMPTY_MATCH, reason: "low-confidence" };
    }
    const descriptor = createHandPoseDescriptor(hand, template.coordinateSpace);
    if (!descriptor) return { ...EMPTY_MATCH };

    const handednessMatch = template.handedness === "unknown"
        || descriptor.handedness === "unknown"
        || template.handedness === descriptor.handedness;
    if (config.requireSameHandedness && !handednessMatch) {
        return {
            ...EMPTY_MATCH,
            handednessMatch: false,
            reason: "handedness-mismatch",
        };
    }

    let squared = 0;
    for (let component = 0; component < template.values.length; component += 1) {
        const rawError = Math.abs(descriptor.values[component] - template.values[component]);
        const residual = Math.max(
            0,
            rawError - template.deviations[component] * config.deviationAllowance,
        );
        squared += residual * residual;
    }
    const distance = Math.sqrt(squared / template.values.length);
    return {
        valid: true,
        score: clamp(1 - distance / config.zeroScoreDistance, 0, 1),
        distance,
        handednessMatch,
        reason: "none",
    };
}

export class HandPoseCapture {
    readonly snapshot: HandPoseCaptureSnapshot = {
        state: "idle",
        frameCount: 0,
        durationMs: 0,
        progress: 0,
        stability: 0,
        failureReason: "none",
        template: null,
    };

    private _config: HandPoseCaptureConfig;
    private _frames: number[][] = [];
    private _startMs = 0;
    private _lastMs = 0;
    private _coordinateSpace: HandPoseCoordinateSpace | null = null;
    private _handedness: HandPoseHandedness = "unknown";

    constructor(config?: Partial<HandPoseCaptureConfig> | null) {
        this._config = normalizeHandPoseCaptureConfig(config);
    }

    applyConfig(config?: Partial<HandPoseCaptureConfig> | null) {
        this._config = normalizeHandPoseCaptureConfig(config);
        if (this.snapshot.state === "capturing") this.cancel();
    }

    begin(timestampMs = 0) {
        this._frames = [];
        this._startMs = normalizeTimestamp(timestampMs);
        this._lastMs = this._startMs;
        this._coordinateSpace = null;
        this._handedness = "unknown";
        this.snapshot.state = "capturing";
        this.snapshot.frameCount = 0;
        this.snapshot.durationMs = 0;
        this.snapshot.progress = 0;
        this.snapshot.stability = 0;
        this.snapshot.failureReason = "none";
        this.snapshot.template = null;
        return this.snapshot;
    }

    cancel() {
        this._frames = [];
        this._coordinateSpace = null;
        this.snapshot.state = "idle";
        this.snapshot.frameCount = 0;
        this.snapshot.durationMs = 0;
        this.snapshot.progress = 0;
        this.snapshot.stability = 0;
        this.snapshot.failureReason = "none";
        this.snapshot.template = null;
        return this.snapshot;
    }

    addSample(hand: TrackedHand | null, timestampMs: number) {
        if (this.snapshot.state !== "capturing") return this.snapshot;
        const nowMs = Math.max(this._lastMs, normalizeTimestamp(timestampMs, this._lastMs));
        this._lastMs = nowMs;
        this.snapshot.durationMs = nowMs - this._startMs;

        if (hand && trackedHandConfidence(hand) >= this._config.minConfidence) {
            const requestedSpace = this._coordinateSpace
                ?? (this._config.preferWorldLandmarks ? undefined : "image");
            const descriptor = createHandPoseDescriptor(hand, requestedSpace);
            const handedness = trackedHandedness(hand);
            const handednessCompatible = this._handedness === "unknown"
                || handedness === "unknown"
                || this._handedness === handedness;
            if (descriptor && handednessCompatible) {
                if (!this._coordinateSpace) this._coordinateSpace = descriptor.coordinateSpace;
                if (this._handedness === "unknown" && handedness !== "unknown") {
                    this._handedness = handedness;
                }
                this._frames.push(descriptor.values);
            }
        }

        this.snapshot.frameCount = this._frames.length;
        const frameProgress = this._frames.length / this._config.minFrames;
        const timeProgress = this._config.minDurationMs <= 0
            ? 1
            : this.snapshot.durationMs / this._config.minDurationMs;
        this.snapshot.progress = clamp(Math.min(frameProgress, timeProgress), 0, 1);

        let center: number[] | null = null;
        let meanDeviation = Number.POSITIVE_INFINITY;
        if (this._frames.length >= 2) {
            center = descriptorMedian(this._frames);
            meanDeviation = meanDescriptorDistance(this._frames, center);
            this.snapshot.stability = clamp(
                1 - meanDeviation / this._config.maxMeanDeviation,
                0,
                1,
            );
        }

        const enoughSamples = this._frames.length >= this._config.minFrames
            && this.snapshot.durationMs >= this._config.minDurationMs;
        if (enoughSamples && center && meanDeviation <= this._config.maxMeanDeviation) {
            const deviations = descriptorDeviations(this._frames, center);
            this.snapshot.template = {
                schema: HAND_POSE_TEMPLATE_SCHEMA,
                version: HAND_POSE_TEMPLATE_VERSION,
                coordinateSpace: this._coordinateSpace ?? "image",
                handedness: this._handedness,
                values: center,
                deviations,
                frameCount: this._frames.length,
                capturedAtMs: nowMs,
                stability: this.snapshot.stability,
            };
            this.snapshot.state = "complete";
            this.snapshot.progress = 1;
            return this.snapshot;
        }

        if (this.snapshot.durationMs >= this._config.maxDurationMs) {
            this.snapshot.state = "failed";
            this.snapshot.failureReason = this._frames.length < this._config.minFrames
                ? "insufficient-frames"
                : "unstable";
        }
        return this.snapshot;
    }
}

export class HandPoseGate {
    readonly snapshot: HandPoseGateSnapshot = {
        state: "idle",
        score: 0,
        distance: 1,
        candidateProgress: 0,
        hasUsableHand: false,
        newlyArmed: false,
        resumed: false,
        released: false,
        matchReason: "missing-landmarks",
    };

    private _template: HandPoseTemplateV1 | null = null;
    private _config: HandPoseGateConfig;
    private _candidateSinceMs = 0;
    private _lostSinceMs = 0;
    private _lastMs = 0;

    constructor(
        template?: HandPoseTemplateV1 | null,
        config?: HandPoseGateConfigInput | null,
    ) {
        this._config = normalizeHandPoseGateConfig(config);
        this._template = template ? normalizeHandPoseTemplate(template) : null;
    }

    setTemplate(template: HandPoseTemplateV1 | null) {
        this._template = template ? normalizeHandPoseTemplate(template) : null;
        this.reset();
    }

    applyConfig(config?: HandPoseGateConfigInput | null) {
        this._config = normalizeHandPoseGateConfig(config);
        this.reset();
    }

    reset() {
        this._candidateSinceMs = 0;
        this._lostSinceMs = 0;
        this._lastMs = 0;
        this.snapshot.state = "idle";
        this.snapshot.score = 0;
        this.snapshot.distance = 1;
        this.snapshot.candidateProgress = 0;
        this.snapshot.hasUsableHand = false;
        this.snapshot.newlyArmed = false;
        this.snapshot.resumed = false;
        this.snapshot.released = false;
        this.snapshot.matchReason = "missing-landmarks";
        return this.snapshot;
    }

    update(hand: TrackedHand | null, timestampMs: number) {
        const nowMs = Math.max(this._lastMs, normalizeTimestamp(timestampMs, this._lastMs));
        this._lastMs = nowMs;
        const previousState = this.snapshot.state;
        this.snapshot.newlyArmed = false;
        this.snapshot.resumed = false;
        this.snapshot.released = false;

        if (!this._template && !this._config.allowAnyHandWithoutTemplate) {
            this.reset();
            this._lastMs = nowMs;
            return this.snapshot;
        }

        const match = this._template
            ? matchHandPose(this._template, hand, this._config.match)
            : this._matchAnyTrackedHand(hand);
        this.snapshot.score = match.score;
        this.snapshot.distance = match.distance;
        this.snapshot.hasUsableHand = match.valid;
        this.snapshot.matchReason = match.reason;
        const enters = match.valid && match.score >= this._config.enterScore;
        const remains = match.valid && match.score >= this._config.exitScore;

        switch (this.snapshot.state) {
            case "idle":
                if (enters) {
                    this._candidateSinceMs = nowMs;
                    if (this._config.dwellMs <= 0) {
                        this.snapshot.state = "armed";
                        this.snapshot.newlyArmed = true;
                    } else {
                        this.snapshot.state = "candidate";
                    }
                }
                break;
            case "candidate":
                if (!enters) {
                    this.snapshot.state = "idle";
                } else if (nowMs - this._candidateSinceMs >= this._config.dwellMs) {
                    this.snapshot.state = "armed";
                    this.snapshot.newlyArmed = true;
                }
                break;
            case "armed":
                if (!remains) {
                    this._lostSinceMs = nowMs;
                    this.snapshot.state = "lost";
                }
                break;
            case "lost":
                if (remains) {
                    this.snapshot.state = "armed";
                    this.snapshot.resumed = true;
                } else if (nowMs - this._lostSinceMs >= this._config.lossGraceMs) {
                    this.snapshot.state = "idle";
                    this.snapshot.released = true;
                }
                break;
            default:
                this.snapshot.state = "idle";
        }

        if (this.snapshot.state === "candidate") {
            this.snapshot.candidateProgress = this._config.dwellMs <= 0
                ? 1
                : clamp((nowMs - this._candidateSinceMs) / this._config.dwellMs, 0, 1);
        } else {
            this.snapshot.candidateProgress = this.snapshot.state === "armed" ? 1 : 0;
        }
        if (previousState === "armed" && this.snapshot.state === "idle") {
            this.snapshot.released = true;
        }
        return this.snapshot;
    }

    private _matchAnyTrackedHand(hand: TrackedHand | null): HandPoseMatchResult {
        if (!hand) return { ...EMPTY_MATCH };
        if (trackedHandConfidence(hand) < this._config.match.minConfidence) {
            return { ...EMPTY_MATCH, reason: "low-confidence" };
        }
        if (!createHandPoseDescriptor(hand)) return { ...EMPTY_MATCH };
        return {
            valid: true,
            score: 1,
            distance: 0,
            handednessMatch: true,
            reason: "none",
        };
    }
}
