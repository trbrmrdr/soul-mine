import type {
    HandTrackingLandmark as HandLandmark,
    TrackedHand,
} from "./HandTrackingTypes";
import {
    DEFAULT_HAND_POSE_GATE_CONFIG,
    HandPoseGate,
    HandPoseGateConfig,
    HandPoseGateConfigInput,
    HandPoseGateState,
    HandPoseTemplateV1,
    normalizeHandPoseGateConfig,
} from "./HandPoseTemplate";

export interface HandJoystickConfig {
    gate: HandPoseGateConfig;
    mirrorX: boolean;
    moveRangeX: number;
    moveRangeY: number;
    moveDeadzone: number;
    moveExponent: number;
    moveResponse: number;
    lookYawRangeRadians: number;
    lookPitchRangeRadians: number;
    lookDeadzone: number;
    lookExponent: number;
    lookResponse: number;
    maxYawRate: number;
    maxPitchRate: number;
    invertMoveX: boolean;
    invertMoveZ: boolean;
    invertLookYaw: boolean;
    invertLookPitch: boolean;
    maxDeltaSeconds: number;
}

export type HandJoystickConfigInput = Omit<Partial<HandJoystickConfig>, "gate"> & {
    gate?: HandPoseGateConfigInput | null;
};

export const DEFAULT_HAND_JOYSTICK_CONFIG: HandJoystickConfig = {
    gate: normalizeHandPoseGateConfig(DEFAULT_HAND_POSE_GATE_CONFIG),
    // HandTrackingRuntime already mirrors image landmarks together with video.
    // Mapping therefore consumes display-space X without a second inversion.
    mirrorX: false,
    moveRangeX: 0.16,
    moveRangeY: 0.14,
    moveDeadzone: 0.14,
    moveExponent: 1.35,
    moveResponse: 12,
    lookYawRangeRadians: 0.55,
    lookPitchRangeRadians: 0.45,
    lookDeadzone: 0.12,
    lookExponent: 1.3,
    lookResponse: 14,
    maxYawRate: 1.65,
    maxPitchRate: 1.35,
    invertMoveX: false,
    invertMoveZ: false,
    invertLookYaw: false,
    invertLookPitch: false,
    maxDeltaSeconds: 0.05,
};

export interface HandPalmVector {
    x: number;
    y: number;
    z: number;
}

export interface HandPalmPose {
    centerX: number;
    centerY: number;
    right: HandPalmVector;
    up: HandPalmVector;
    normal: HandPalmVector;
}

export interface HandPalmLookAngles {
    yaw: number;
    pitch: number;
}

export interface HandJoystickSnapshot {
    active: boolean;
    gateState: HandPoseGateState;
    score: number;
    candidateProgress: number;
    hasHand: boolean;
    moveX: number;
    moveZ: number;
    lookYawRate: number;
    lookPitchRate: number;
    rawMoveX: number;
    rawMoveZ: number;
    rawLookYaw: number;
    rawLookPitch: number;
    centerX: number;
    centerY: number;
    neutralCenterX: number;
    neutralCenterY: number;
}

interface ShapedAxes {
    x: number;
    y: number;
}

function clamp(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, value));
}

function finiteNumber(value: unknown, fallback: number) {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
}

function positive(value: unknown, fallback: number, minimum: number) {
    return Math.max(minimum, finiteNumber(value, fallback));
}

function isFiniteLandmark(value: HandLandmark | undefined): value is HandLandmark {
    return value != null
        && Number.isFinite(Number(value.x))
        && Number.isFinite(Number(value.y))
        && Number.isFinite(Number(value.z));
}

function validLandmarks(value: readonly HandLandmark[] | undefined) {
    if (!value || value.length < 21) return false;
    for (let index = 0; index < 21; index += 1) {
        if (!isFiniteLandmark(value[index])) return false;
    }
    return true;
}

function subtract(a: HandLandmark, b: HandLandmark): HandPalmVector {
    return {
        x: Number(a.x) - Number(b.x),
        y: Number(a.y) - Number(b.y),
        z: Number(a.z) - Number(b.z),
    };
}

function dot(a: HandPalmVector, b: HandPalmVector) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: HandPalmVector, b: HandPalmVector): HandPalmVector {
    return {
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x,
    };
}

function normalize(value: HandPalmVector): HandPalmVector | null {
    const length = Math.hypot(value.x, value.y, value.z);
    if (!Number.isFinite(length) || length <= 1e-7) return null;
    return { x: value.x / length, y: value.y / length, z: value.z / length };
}

function clonePalmPose(value: HandPalmPose): HandPalmPose {
    return {
        centerX: value.centerX,
        centerY: value.centerY,
        right: { ...value.right },
        up: { ...value.up },
        normal: { ...value.normal },
    };
}

function smooth(current: number, target: number, response: number, deltaSeconds: number) {
    const alpha = response <= 0
        ? 1
        : 1 - Math.exp(-response * Math.max(0, deltaSeconds));
    return current + (target - current) * alpha;
}

export function shapeHandJoystickAxes(
    xValue: number,
    yValue: number,
    deadzoneValue: number,
    exponentValue: number,
): ShapedAxes {
    const x = finiteNumber(xValue, 0);
    const y = finiteNumber(yValue, 0);
    const length = Math.hypot(x, y);
    const deadzone = clamp(finiteNumber(deadzoneValue, 0), 0, 0.95);
    if (length <= deadzone || length <= 1e-7) return { x: 0, y: 0 };
    const normalizedLength = clamp((Math.min(1, length) - deadzone) / (1 - deadzone), 0, 1);
    const shapedLength = Math.pow(normalizedLength, positive(exponentValue, 1, 0.1));
    return {
        x: (x / length) * shapedLength,
        y: (y / length) * shapedLength,
    };
}

export function normalizeHandJoystickConfig(
    value?: HandJoystickConfigInput | null,
): HandJoystickConfig {
    const source = value ?? {};
    return {
        gate: normalizeHandPoseGateConfig(source.gate),
        mirrorX: source.mirrorX !== undefined
            ? source.mirrorX === true
            : DEFAULT_HAND_JOYSTICK_CONFIG.mirrorX,
        moveRangeX: positive(source.moveRangeX, DEFAULT_HAND_JOYSTICK_CONFIG.moveRangeX, 0.001),
        moveRangeY: positive(source.moveRangeY, DEFAULT_HAND_JOYSTICK_CONFIG.moveRangeY, 0.001),
        moveDeadzone: clamp(finiteNumber(
            source.moveDeadzone,
            DEFAULT_HAND_JOYSTICK_CONFIG.moveDeadzone,
        ), 0, 0.95),
        moveExponent: positive(source.moveExponent, DEFAULT_HAND_JOYSTICK_CONFIG.moveExponent, 0.1),
        moveResponse: Math.max(0, finiteNumber(
            source.moveResponse,
            DEFAULT_HAND_JOYSTICK_CONFIG.moveResponse,
        )),
        lookYawRangeRadians: positive(
            source.lookYawRangeRadians,
            DEFAULT_HAND_JOYSTICK_CONFIG.lookYawRangeRadians,
            0.001,
        ),
        lookPitchRangeRadians: positive(
            source.lookPitchRangeRadians,
            DEFAULT_HAND_JOYSTICK_CONFIG.lookPitchRangeRadians,
            0.001,
        ),
        lookDeadzone: clamp(finiteNumber(
            source.lookDeadzone,
            DEFAULT_HAND_JOYSTICK_CONFIG.lookDeadzone,
        ), 0, 0.95),
        lookExponent: positive(source.lookExponent, DEFAULT_HAND_JOYSTICK_CONFIG.lookExponent, 0.1),
        lookResponse: Math.max(0, finiteNumber(
            source.lookResponse,
            DEFAULT_HAND_JOYSTICK_CONFIG.lookResponse,
        )),
        maxYawRate: Math.max(0, finiteNumber(
            source.maxYawRate,
            DEFAULT_HAND_JOYSTICK_CONFIG.maxYawRate,
        )),
        maxPitchRate: Math.max(0, finiteNumber(
            source.maxPitchRate,
            DEFAULT_HAND_JOYSTICK_CONFIG.maxPitchRate,
        )),
        invertMoveX: source.invertMoveX === true,
        invertMoveZ: source.invertMoveZ === true,
        invertLookYaw: source.invertLookYaw === true,
        invertLookPitch: source.invertLookPitch === true,
        maxDeltaSeconds: positive(
            source.maxDeltaSeconds,
            DEFAULT_HAND_JOYSTICK_CONFIG.maxDeltaSeconds,
            0.001,
        ),
    };
}

export function createHandPalmPose(hand: TrackedHand): HandPalmPose | null {
    if (!validLandmarks(hand.landmarks)) return null;
    const orientation = validLandmarks(hand.worldLandmarks)
        ? hand.worldLandmarks
        : hand.landmarks;
    if (!orientation) return null;

    const right = normalize(subtract(orientation[5], orientation[17]));
    if (!right) return null;
    const rawUp = subtract(orientation[9], orientation[0]);
    const rightProjection = dot(rawUp, right);
    const up = normalize({
        x: rawUp.x - right.x * rightProjection,
        y: rawUp.y - right.y * rightProjection,
        z: rawUp.z - right.z * rightProjection,
    });
    if (!up) return null;
    const normal = normalize(cross(right, up));
    if (!normal) return null;

    const palmIndices = [0, 5, 9, 13, 17];
    let centerX = 0;
    let centerY = 0;
    for (const index of palmIndices) {
        centerX += Number(hand.landmarks[index].x);
        centerY += Number(hand.landmarks[index].y);
    }
    return {
        centerX: centerX / palmIndices.length,
        centerY: centerY / palmIndices.length,
        right,
        up,
        normal,
    };
}

export function calculateRelativePalmLook(
    current: HandPalmPose,
    neutral: HandPalmPose,
): HandPalmLookAngles {
    const rightComponent = dot(current.normal, neutral.right);
    const upComponent = dot(current.normal, neutral.up);
    const normalComponent = dot(current.normal, neutral.normal);
    return {
        yaw: Math.atan2(rightComponent, normalComponent),
        pitch: Math.atan2(
            -upComponent,
            Math.hypot(rightComponent, normalComponent),
        ),
    };
}

export class HandJoystickMapper {
    readonly gate: HandPoseGate;
    readonly snapshot: HandJoystickSnapshot = {
        active: false,
        gateState: "idle",
        score: 0,
        candidateProgress: 0,
        hasHand: false,
        moveX: 0,
        moveZ: 0,
        lookYawRate: 0,
        lookPitchRate: 0,
        rawMoveX: 0,
        rawMoveZ: 0,
        rawLookYaw: 0,
        rawLookPitch: 0,
        centerX: 0,
        centerY: 0,
        neutralCenterX: 0,
        neutralCenterY: 0,
    };

    private _config: HandJoystickConfig;
    private _neutral: HandPalmPose | null = null;

    constructor(
        template?: HandPoseTemplateV1 | null,
        config?: HandJoystickConfigInput | null,
    ) {
        this._config = normalizeHandJoystickConfig(config);
        this.gate = new HandPoseGate(template, this._config.gate);
    }

    setTemplate(template: HandPoseTemplateV1 | null) {
        this.gate.setTemplate(template);
        this._neutral = null;
        this._zeroOutput(true);
    }

    applyConfig(config?: HandJoystickConfigInput | null) {
        this._config = normalizeHandJoystickConfig(config);
        this.gate.applyConfig(this._config.gate);
        this._neutral = null;
        this._zeroOutput(true);
    }

    reset() {
        this.gate.reset();
        this._neutral = null;
        this._zeroOutput(true);
        this.snapshot.gateState = "idle";
        this.snapshot.score = 0;
        this.snapshot.candidateProgress = 0;
        this.snapshot.hasHand = false;
        return this.snapshot;
    }

    recenter(hand: TrackedHand) {
        const palm = createHandPalmPose(hand);
        if (!palm) return false;
        this._neutral = clonePalmPose(palm);
        this._syncNeutralSnapshot();
        this._zeroOutput(false);
        return true;
    }

    update(
        hand: TrackedHand | null,
        timestampMs: number,
        deltaSeconds: number,
        displayMirrored = false,
    ) {
        const gate = this.gate.update(hand, timestampMs);
        this.snapshot.gateState = gate.state;
        this.snapshot.score = gate.score;
        this.snapshot.candidateProgress = gate.candidateProgress;
        this.snapshot.hasHand = hand != null;

        const palm = hand ? createHandPalmPose(hand) : null;
        if (palm) {
            this.snapshot.centerX = palm.centerX;
            this.snapshot.centerY = palm.centerY;
        }
        if (gate.newlyArmed && palm) {
            this._neutral = clonePalmPose(palm);
            this._syncNeutralSnapshot();
            this._zeroOutput(false);
        }
        if (gate.state === "idle" && !gate.newlyArmed) {
            this._neutral = null;
        }

        // В lost/grace состояние может сохраниться, но последняя команда не удерживается.
        if (gate.state !== "armed" || !hand || !palm || !this._neutral) {
            this._zeroOutput(true);
            return this.snapshot;
        }

        // Image landmarks already arrive in display-space, while world
        // landmarks keep the detector's raw camera-space. Keep movement in
        // display-space and reflect only world-space yaw when the preview is
        // mirrored. mirrorX remains an explicit extra mapping inversion.
        const mappingMirrorSign = this._config.mirrorX ? -1 : 1;
        const worldToDisplayXSign = displayMirrored ? -1 : 1;
        const moveXSign = (this._config.invertMoveX ? -1 : 1) * mappingMirrorSign;
        const moveZSign = this._config.invertMoveZ ? -1 : 1;
        const lookYawSign = (this._config.invertLookYaw ? -1 : 1)
            * mappingMirrorSign
            * worldToDisplayXSign;
        const lookPitchSign = this._config.invertLookPitch ? -1 : 1;
        const rawMoveX = (
            (palm.centerX - this._neutral.centerX) / this._config.moveRangeX
        ) * moveXSign;
        const rawMoveZ = (
            (this._neutral.centerY - palm.centerY) / this._config.moveRangeY
        ) * moveZSign;
        const move = shapeHandJoystickAxes(
            rawMoveX,
            rawMoveZ,
            this._config.moveDeadzone,
            this._config.moveExponent,
        );

        const lookAngles = calculateRelativePalmLook(palm, this._neutral);
        const rawLookYaw = (
            lookAngles.yaw / this._config.lookYawRangeRadians
        ) * lookYawSign;
        const rawLookPitch = (
            lookAngles.pitch / this._config.lookPitchRangeRadians
        ) * lookPitchSign;
        const look = shapeHandJoystickAxes(
            rawLookYaw,
            rawLookPitch,
            this._config.lookDeadzone,
            this._config.lookExponent,
        );

        const delta = clamp(finiteNumber(deltaSeconds, 0), 0, this._config.maxDeltaSeconds);
        this.snapshot.rawMoveX = clamp(rawMoveX, -1, 1);
        this.snapshot.rawMoveZ = clamp(rawMoveZ, -1, 1);
        this.snapshot.rawLookYaw = clamp(rawLookYaw, -1, 1);
        this.snapshot.rawLookPitch = clamp(rawLookPitch, -1, 1);
        this.snapshot.moveX = clamp(smooth(
            this.snapshot.moveX,
            move.x,
            this._config.moveResponse,
            delta,
        ), -1, 1);
        this.snapshot.moveZ = clamp(smooth(
            this.snapshot.moveZ,
            move.y,
            this._config.moveResponse,
            delta,
        ), -1, 1);
        this.snapshot.lookYawRate = smooth(
            this.snapshot.lookYawRate,
            look.x * this._config.maxYawRate,
            this._config.lookResponse,
            delta,
        );
        this.snapshot.lookPitchRate = smooth(
            this.snapshot.lookPitchRate,
            look.y * this._config.maxPitchRate,
            this._config.lookResponse,
            delta,
        );
        this.snapshot.active = true;
        return this.snapshot;
    }

    private _syncNeutralSnapshot() {
        this.snapshot.neutralCenterX = this._neutral?.centerX ?? 0;
        this.snapshot.neutralCenterY = this._neutral?.centerY ?? 0;
    }

    private _zeroOutput(clearRaw: boolean) {
        this.snapshot.active = false;
        this.snapshot.moveX = 0;
        this.snapshot.moveZ = 0;
        this.snapshot.lookYawRate = 0;
        this.snapshot.lookPitchRate = 0;
        if (clearRaw) {
            this.snapshot.rawMoveX = 0;
            this.snapshot.rawMoveZ = 0;
            this.snapshot.rawLookYaw = 0;
            this.snapshot.rawLookPitch = 0;
        }
    }
}
