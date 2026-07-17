import { Vector3 } from "three";

const EPSILON = 0.000001;
export const SURFACE_APPROACH_MAX_SAMPLES = 72;
const MIN_HORIZON = 1.25;
const MAX_HORIZON = 8;

export type SurfaceHeightSampler = {
    sampleHeightWorld(position: Vector3): number;
};

export type SurfaceApproachPlanInput = {
    forecastEnabled: boolean;
    guidanceEnabled: boolean;
    guidanceBlockReason: SurfaceApproachBlockReason;
    position: Vector3;
    selfHorizontalVelocity: Vector3;
    relativeHorizontalVelocity: Vector3;
    fallbackForward: Vector3;
    verticalVelocity: number;
    verticalBaseAcceleration: number;
    verticalDragK: number;
    clearance: number;
    curveStrength: number;
    sampleSpacing: number;
    allowClimb: boolean;
    delta: number;
    sampler: SurfaceHeightSampler;
};

export type SurfaceApproachActivationInput = {
    enabled: boolean;
    canGlide: boolean;
    landingAssistActive: boolean;
    grounded: boolean;
    hasFlightImpulse: boolean;
    airLiftActive: boolean;
    manualDiveHeld: boolean;
    diveHeld: boolean;
    verticalVelocity: number;
    speed: number;
    minSpeed: number;
};

export type SurfaceApproachBlockReason =
    | "none"
    | "disabled"
    | "capability"
    | "grounded"
    | "landing"
    | "flight_impulse"
    | "air_lift"
    | "auto_input"
    | "manual_dive"
    | "descent"
    | "speed"
    | "no_conflict"
    | "waiting"
    | "release";

export function getSurfaceApproachBlockReason(
    input: SurfaceApproachActivationInput,
): SurfaceApproachBlockReason {
    if (!input.enabled) return "disabled";
    if (!input.canGlide) return "capability";
    if (input.grounded) return "grounded";
    if (input.landingAssistActive) return "landing";
    if (input.hasFlightImpulse) return "flight_impulse";
    if (input.airLiftActive) return "air_lift";
    if (!input.manualDiveHeld) return input.diveHeld ? "auto_input" : "manual_dive";
    if (!input.diveHeld) return "manual_dive";
    if (input.verticalVelocity >= -EPSILON) return "descent";
    if (input.speed < Math.max(EPSILON, input.minSpeed)) return "speed";
    return "none";
}

export function shouldApplySurfaceApproach(input: SurfaceApproachActivationInput) {
    return getSurfaceApproachBlockReason(input) === "none";
}

export type SurfaceApproachPlanState = {
    forecastActive: boolean;
    guidanceEligible: boolean;
    active: boolean;
    blockReason: SurfaceApproachBlockReason;
    conflict: boolean;
    unavoidable: boolean;
    approachK: number;
    sampleCount: number;
    conflictIndex: number;
    pullStartIndex: number;
    speed: number;
    turnRadius: number;
    conflictTime: number;
    pullStartTime: number;
    horizonTime: number;
    sampleTimeStep: number;
    turnTime: number;
    leadTime: number;
    requiredCurveStrength: number;
    currentAngle: number;
    targetAngle: number;
    terrainAngle: number;
    minFreeClearance: number;
    minPlannedClearance: number;
    forward: Vector3;
    conflictPoint: Vector3;
    pullStartPoint: Vector3;
    turnCenter: Vector3;
    freePath: Vector3[];
    plannedPath: Vector3[];
    terrainPath: Vector3[];
    clearancePath: Vector3[];
};

const createPointBuffer = () => Array.from(
    { length: SURFACE_APPROACH_MAX_SAMPLES },
    () => new Vector3(),
);

export function createSurfaceApproachPlanState(): SurfaceApproachPlanState {
    return {
        forecastActive: false,
        guidanceEligible: false,
        active: false,
        blockReason: "disabled",
        conflict: false,
        unavoidable: false,
        approachK: 0,
        sampleCount: 0,
        conflictIndex: -1,
        pullStartIndex: -1,
        speed: 0,
        turnRadius: 0,
        conflictTime: Infinity,
        pullStartTime: Infinity,
        horizonTime: 0,
        sampleTimeStep: 0,
        turnTime: 0,
        leadTime: 0,
        requiredCurveStrength: 0,
        currentAngle: 0,
        targetAngle: 0,
        terrainAngle: 0,
        minFreeClearance: Infinity,
        minPlannedClearance: Infinity,
        forward: new Vector3(0, 0, 1),
        conflictPoint: new Vector3(),
        pullStartPoint: new Vector3(),
        turnCenter: new Vector3(),
        freePath: createPointBuffer(),
        plannedPath: createPointBuffer(),
        terrainPath: createPointBuffer(),
        clearancePath: createPointBuffer(),
    };
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep01 = (value: number) => {
    const t = clamp01(value);
    return t * t * (3 - 2 * t);
};

/**
 * Rotates the hero's own flight velocity towards a safe path angle. The
 * operation preserves speed magnitude; gravity, drag, Cruise and Boost remain
 * the only owners of scalar speed changes.
 */
export function rotateVelocityTowardSurfacePath(
    horizontalVelocity: Vector3,
    verticalVelocity: number,
    fallbackForward: Vector3,
    targetAngle: number,
    curveStrength: number,
    approachK: number,
    delta: number,
    out: Vector3,
) {
    const horizontalSpeed = Math.hypot(horizontalVelocity.x, horizontalVelocity.z);
    const speed = Math.hypot(horizontalSpeed, verticalVelocity);
    if (speed <= EPSILON || curveStrength <= EPSILON || approachK <= EPSILON || delta <= 0) {
        return out.set(horizontalVelocity.x, verticalVelocity, horizontalVelocity.z);
    }

    let forwardX = horizontalVelocity.x;
    let forwardZ = horizontalVelocity.z;
    let forwardLength = horizontalSpeed;
    if (forwardLength <= EPSILON) {
        forwardX = fallbackForward.x;
        forwardZ = fallbackForward.z;
        forwardLength = Math.hypot(forwardX, forwardZ);
    }
    if (forwardLength <= EPSILON) {
        forwardX = 0;
        forwardZ = 1;
        forwardLength = 1;
    }
    forwardX /= forwardLength;
    forwardZ /= forwardLength;

    const currentAngle = Math.atan2(verticalVelocity, horizontalSpeed);
    const safeTarget = Math.max(-Math.PI * 0.49, Math.min(Math.PI * 0.49, targetAngle));
    if (safeTarget <= currentAngle + EPSILON) {
        return out.set(horizontalVelocity.x, verticalVelocity, horizontalVelocity.z);
    }

    const maxAngleStep = Math.max(0, curveStrength) / speed
        * Math.max(0, delta)
        * clamp01(approachK);
    const nextAngle = Math.min(safeTarget, currentAngle + maxAngleStep);
    const nextHorizontalSpeed = Math.max(0, Math.cos(nextAngle) * speed);
    return out.set(
        forwardX * nextHorizontalSpeed,
        Math.sin(nextAngle) * speed,
        forwardZ * nextHorizontalSpeed,
    );
}

export class SurfaceApproachPlanner {
    readonly state = createSurfaceApproachPlanState();

    private readonly _selfVelocity = new Vector3();
    private readonly _rotatedVelocity = new Vector3();
    private readonly _externalHorizontalVelocity = new Vector3();

    reset() {
        const state = this.state;
        state.forecastActive = false;
        state.guidanceEligible = false;
        state.active = false;
        state.blockReason = "disabled";
        state.conflict = false;
        state.unavoidable = false;
        state.approachK = 0;
        state.sampleCount = 0;
        state.conflictIndex = -1;
        state.pullStartIndex = -1;
        state.speed = 0;
        state.turnRadius = 0;
        state.conflictTime = Infinity;
        state.pullStartTime = Infinity;
        state.horizonTime = 0;
        state.sampleTimeStep = 0;
        state.turnTime = 0;
        state.leadTime = 0;
        state.requiredCurveStrength = 0;
        state.currentAngle = 0;
        state.targetAngle = 0;
        state.terrainAngle = 0;
        state.minFreeClearance = Infinity;
        state.minPlannedClearance = Infinity;
    }

    update(input: SurfaceApproachPlanInput) {
        const state = this.state;
        if (!input.forecastEnabled) {
            this.reset();
            state.blockReason = input.guidanceBlockReason;
            return state;
        }

        state.forecastActive = true;
        state.guidanceEligible = input.guidanceEnabled;
        state.blockReason = input.guidanceBlockReason;
        const selfHorizontalSpeed = Math.hypot(
            input.selfHorizontalVelocity.x,
            input.selfHorizontalVelocity.z,
        );
        const relativeHorizontalSpeed = Math.hypot(
            input.relativeHorizontalVelocity.x,
            input.relativeHorizontalVelocity.z,
        );
        const speed = Math.hypot(selfHorizontalSpeed, input.verticalVelocity);
        const curveStrength = Math.max(0.001, Number(input.curveStrength) || 0);
        const clearance = Math.max(0, Number(input.clearance) || 0);
        const delta = Math.max(0, Number(input.delta) || 0);

        this._writeForward(input);
        state.speed = speed;
        state.currentAngle = Math.atan2(input.verticalVelocity, selfHorizontalSpeed);
        state.turnRadius = speed > EPSILON ? speed * speed / curveStrength : 0;

        if (speed <= EPSILON) {
            this._stopGuidance();
            state.sampleCount = 1;
            state.horizonTime = 0;
            state.sampleTimeStep = 0;
            state.freePath[0].copy(input.position);
            state.plannedPath[0].copy(input.position);
            const terrainHeight = input.sampler.sampleHeightWorld(input.position);
            state.terrainPath[0].set(input.position.x, terrainHeight, input.position.z);
            state.clearancePath[0].set(input.position.x, terrainHeight + clearance, input.position.z);
            state.minFreeClearance = input.position.y - terrainHeight - clearance;
            state.minPlannedClearance = state.minFreeClearance;
            if (state.blockReason === "none") state.blockReason = "speed";
            return state;
        }

        const turnHorizon = Math.PI * 0.55 * speed / curveStrength;
        const horizon = Math.max(MIN_HORIZON, Math.min(MAX_HORIZON, 1.1 + turnHorizon));
        const forecastHorizontalSpeed = Math.max(
            relativeHorizontalSpeed,
            selfHorizontalSpeed,
            Math.abs(input.verticalVelocity) * 0.35,
            0.05,
        );
        const spacing = Math.max(0.025, Number(input.sampleSpacing) || 0.1);
        const requestedSamples = Math.ceil(horizon * forecastHorizontalSpeed / spacing) + 1;
        const sampleCount = Math.max(16, Math.min(SURFACE_APPROACH_MAX_SAMPLES, requestedSamples));
        const stepTime = horizon / Math.max(1, sampleCount - 1);

        state.sampleCount = sampleCount;
        state.horizonTime = horizon;
        state.sampleTimeStep = stepTime;
        state.conflict = false;
        state.unavoidable = false;
        state.conflictIndex = -1;
        state.pullStartIndex = -1;
        state.conflictTime = Infinity;
        state.pullStartTime = Infinity;
        state.turnTime = 0;
        state.leadTime = 0;
        state.requiredCurveStrength = 0;
        state.targetAngle = state.currentAngle;
        state.terrainAngle = 0;
        state.minFreeClearance = Infinity;
        state.minPlannedClearance = Infinity;

        let freeY = input.position.y;
        let freeVerticalVelocity = input.verticalVelocity;
        for (let i = 0; i < sampleCount; i++) {
            const time = i * stepTime;
            if (i > 0) {
                const acceleration = input.verticalBaseAcceleration
                    - freeVerticalVelocity * Math.max(0, input.verticalDragK);
                freeVerticalVelocity += acceleration * stepTime;
                freeY += freeVerticalVelocity * stepTime;
            }

            const freePoint = state.freePath[i].set(
                input.position.x + input.relativeHorizontalVelocity.x * time,
                freeY,
                input.position.z + input.relativeHorizontalVelocity.z * time,
            );
            const terrainHeight = input.sampler.sampleHeightWorld(freePoint);
            state.terrainPath[i].set(freePoint.x, terrainHeight, freePoint.z);
            state.clearancePath[i].set(freePoint.x, terrainHeight + clearance, freePoint.z);
            const freeClearance = freePoint.y - terrainHeight - clearance;
            state.minFreeClearance = Math.min(state.minFreeClearance, freeClearance);
            if (i > 0 && state.conflictIndex < 0 && freeClearance <= 0) {
                state.conflict = true;
                state.conflictIndex = i;
                state.conflictTime = time;
                state.conflictPoint.copy(state.clearancePath[i]);
            }
        }

        if (!state.conflict) {
            if (input.guidanceEnabled) {
                this._releaseGuidance(delta);
                state.blockReason = state.active ? "release" : "no_conflict";
            } else {
                this._stopGuidance();
            }
            for (let i = 0; i < sampleCount; i++) {
                state.plannedPath[i].copy(state.freePath[i]);
            }
            state.minPlannedClearance = state.minFreeClearance;
            return state;
        }

        const conflictIndex = state.conflictIndex;
        const previousIndex = Math.max(0, conflictIndex - 1);
        const nextIndex = Math.min(sampleCount - 1, conflictIndex + 1);
        const previousSurface = state.clearancePath[previousIndex];
        const nextSurface = state.clearancePath[nextIndex];
        const tangentDistance = Math.max(
            EPSILON,
            Math.hypot(
                nextSurface.x - previousSurface.x,
                nextSurface.z - previousSurface.z,
            ),
        );
        const terrainAngle = Math.atan2(nextSurface.y - previousSurface.y, tangentDistance);
        const conflictSurface = state.clearancePath[conflictIndex];
        const conflictDistance = Math.max(
            EPSILON,
            Math.hypot(
                conflictSurface.x - input.position.x,
                conflictSurface.z - input.position.z,
            ),
        );
        const lineOfSightAngle = Math.atan2(
            conflictSurface.y - input.position.y,
            conflictDistance,
        );
        const climbLimit = input.allowClimb ? Math.PI * 0.36 : 0;
        state.terrainAngle = terrainAngle;
        state.targetAngle = Math.max(
            -Math.PI * 0.42,
            Math.min(climbLimit, Math.max(terrainAngle, lineOfSightAngle)),
        );

        const turnAngle = Math.max(0, state.targetAngle - state.currentAngle);
        const turnTime = turnAngle * speed / curveStrength;
        const leadTime = Math.max(
            0.12,
            Math.min(0.7, turnTime * 0.25 + clearance / Math.max(0.1, speed)),
        );
        state.turnTime = turnTime;
        state.leadTime = leadTime;
        state.requiredCurveStrength = state.conflictTime > EPSILON
            ? turnAngle * speed / state.conflictTime
            : curveStrength;
        const turnReserve = state.conflictTime - turnTime;
        state.pullStartTime = Math.max(0, turnReserve - leadTime);
        state.pullStartIndex = Math.max(
            0,
            Math.min(sampleCount - 1, Math.round(state.pullStartTime / stepTime)),
        );
        state.pullStartPoint.copy(state.freePath[state.pullStartIndex]);

        if (input.guidanceEnabled) {
            const rawApproachK = 1 - smoothstep01(turnReserve / leadTime);
            const responseTime = rawApproachK > state.approachK ? 0.055 : 0.22;
            const blend = 1 - Math.exp(-delta / Math.max(0.001, responseTime));
            state.approachK += (rawApproachK - state.approachK) * clamp01(blend);
            if (state.approachK < 0.0001 && rawApproachK <= 0) state.approachK = 0;
            state.active = state.approachK > 0.0001;
            state.blockReason = state.active ? "none" : "waiting";
        } else {
            this._stopGuidance();
        }

        this._writeTurnCenter(input.position);
        this._buildPlannedPath(input, stepTime, sampleCount);
        state.unavoidable = state.minPlannedClearance < -Math.max(0.01, clearance * 0.05);
        return state;
    }

    private _writeForward(input: SurfaceApproachPlanInput) {
        const state = this.state;
        state.forward.set(
            input.selfHorizontalVelocity.x,
            0,
            input.selfHorizontalVelocity.z,
        );
        if (state.forward.lengthSq() <= EPSILON) {
            state.forward.set(
                input.relativeHorizontalVelocity.x,
                0,
                input.relativeHorizontalVelocity.z,
            );
        }
        if (state.forward.lengthSq() <= EPSILON) {
            state.forward.set(input.fallbackForward.x, 0, input.fallbackForward.z);
        }
        if (state.forward.lengthSq() <= EPSILON) state.forward.set(0, 0, 1);
        state.forward.normalize();
    }

    private _writeTurnCenter(position: Vector3) {
        const state = this.state;
        if (!Number.isFinite(state.turnRadius) || state.turnRadius <= EPSILON) {
            state.turnCenter.copy(position);
            return;
        }
        const sin = Math.sin(state.currentAngle);
        const cos = Math.cos(state.currentAngle);
        state.turnCenter.set(
            position.x - state.forward.x * sin * state.turnRadius,
            position.y + cos * state.turnRadius,
            position.z - state.forward.z * sin * state.turnRadius,
        );
    }

    private _buildPlannedPath(
        input: SurfaceApproachPlanInput,
        stepTime: number,
        sampleCount: number,
    ) {
        const state = this.state;
        this._selfVelocity.set(
            input.selfHorizontalVelocity.x,
            input.verticalVelocity,
            input.selfHorizontalVelocity.z,
        );
        this._externalHorizontalVelocity.set(
            input.relativeHorizontalVelocity.x - input.selfHorizontalVelocity.x,
            0,
            input.relativeHorizontalVelocity.z - input.selfHorizontalVelocity.z,
        );
        state.plannedPath[0].copy(input.position);
        const firstTerrain = input.sampler.sampleHeightWorld(state.plannedPath[0]);
        state.minPlannedClearance = state.plannedPath[0].y - firstTerrain - Math.max(0, input.clearance);

        for (let i = 1; i < sampleCount; i++) {
            const timeBeforeStep = (i - 1) * stepTime;
            if (timeBeforeStep >= state.pullStartTime - EPSILON) {
                rotateVelocityTowardSurfacePath(
                    this._selfVelocity,
                    this._selfVelocity.y,
                    state.forward,
                    state.targetAngle,
                    input.curveStrength,
                    1,
                    stepTime,
                    this._rotatedVelocity,
                );
                this._selfVelocity.copy(this._rotatedVelocity);
            }

            this._selfVelocity.y += (
                input.verticalBaseAcceleration
                - this._selfVelocity.y * Math.max(0, input.verticalDragK)
            ) * stepTime;
            const point = state.plannedPath[i].copy(state.plannedPath[i - 1]);
            point.x += (this._selfVelocity.x + this._externalHorizontalVelocity.x) * stepTime;
            point.y += this._selfVelocity.y * stepTime;
            point.z += (this._selfVelocity.z + this._externalHorizontalVelocity.z) * stepTime;
            const terrainHeight = input.sampler.sampleHeightWorld(point);
            state.minPlannedClearance = Math.min(
                state.minPlannedClearance,
                point.y - terrainHeight - Math.max(0, input.clearance),
            );
        }
    }

    private _releaseGuidance(delta: number) {
        const state = this.state;
        const blend = 1 - Math.exp(-Math.max(0, delta) / 0.22);
        state.approachK += (0 - state.approachK) * clamp01(blend);
        if (state.approachK < 0.0001) state.approachK = 0;
        state.active = state.approachK > 0;
    }

    private _stopGuidance() {
        const state = this.state;
        state.approachK = 0;
        state.active = false;
    }
}
