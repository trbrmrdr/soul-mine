import { WORLD_FIELD_MAX_FRAME_DELTA } from "../WorldField/WorldFieldSamplingTime";

export type HeroMotionSubstepPlanInput = {
    delta: number;
    relativeSpeed: number;
    sampleSpacing: number;
    maxSubsteps?: number;
    maxStepDelta?: number;
};

export type HeroMotionSubstepPlan = {
    steps: number;
    requestedSteps: number;
    timeSteps: number;
    spatialSteps: number;
    simulatedDelta: number;
    stepDelta: number;
    relativeTravel: number;
    stepTravel: number;
    maxStepDistance: number;
    saturated: boolean;
};

export type HeroStepSurfaceSupportInput = {
    previousGrounded: boolean;
    launchContactLocked: boolean;
    phi: number;
    fieldH: number;
    nearH: number;
    boundaryK: number;
    passThroughK: number;
    softDepth: number;
    restSpeed: number;
    verticalVelocity: number;
    surfaceVerticalSpeed: number;
    stepDelta: number;
};

export type ArcadeRideCorrectionInput = {
    ridePhi: number;
    correctionDepth: number;
    boundaryK: number;
    passThroughK: number;
    softDepth: number;
    fieldH: number;
};

const DEFAULT_SAMPLE_SPACING = 0.625;
const DEFAULT_MAX_SUBSTEPS = 12;
const DEFAULT_MAX_STEP_DELTA = 1 / 60;

function finiteNonNegative(value: number, fallback = 0) {
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function stableCeilRatio(value: number, step: number) {
    if (value <= 0) return 1;
    const ratio = value / Math.max(0.000001, step);
    // Exact boundaries often arrive as 2.0000000000000004 after frame-time
    // arithmetic. Do not create an extra physics step for that noise.
    return Math.max(1, Math.ceil(ratio - 1e-9));
}

/**
 * Plans equal adaptive slices without dropping time inside the accepted
 * simulation budget. Spatial precision is tied to the production WorldField
 * sample grid; the hard cap protects a slow frame from an unbounded CPU spike.
 */
export function planHeroMotionSubsteps(input: HeroMotionSubstepPlanInput): HeroMotionSubstepPlan {
    const delta = Math.min(WORLD_FIELD_MAX_FRAME_DELTA, finiteNonNegative(input.delta));
    const relativeSpeed = finiteNonNegative(input.relativeSpeed);
    const sampleSpacing = Math.max(
        0.0001,
        finiteNonNegative(input.sampleSpacing, DEFAULT_SAMPLE_SPACING),
    );
    const maxSubsteps = Math.max(
        1,
        Math.floor(finiteNonNegative(input.maxSubsteps ?? DEFAULT_MAX_SUBSTEPS, DEFAULT_MAX_SUBSTEPS)),
    );
    const maxStepDelta = Math.max(
        0.0001,
        finiteNonNegative(input.maxStepDelta ?? DEFAULT_MAX_STEP_DELTA, DEFAULT_MAX_STEP_DELTA),
    );
    const maxStepDistance = Math.min(0.35, Math.max(0.15, sampleSpacing * 0.5));
    const relativeTravel = relativeSpeed * delta;
    const timeSteps = stableCeilRatio(delta, maxStepDelta);
    const spatialSteps = stableCeilRatio(relativeTravel, maxStepDistance);
    const requestedSteps = Math.max(1, timeSteps, spatialSteps);
    const steps = Math.min(maxSubsteps, requestedSteps);

    return {
        steps,
        requestedSteps,
        timeSteps,
        spatialSteps,
        simulatedDelta: delta,
        stepDelta: delta / steps,
        relativeTravel,
        stepTravel: relativeTravel / steps,
        maxStepDistance,
        saturated: requestedSteps > steps,
    };
}

/** Fresh pre-integration support fact; final gameplay grounded stays in solver/latch. */
export function resolveHeroStepSurfaceSupport(input: HeroStepSurfaceSupportInput) {
    if (input.launchContactLocked) return false;
    const boundaryK = Math.min(1, finiteNonNegative(input.boundaryK))
        * (1 - Math.min(1, finiteNonNegative(input.passThroughK)));
    if (boundaryK <= 0.000001) return false;

    const fieldH = Math.max(0.0001, finiteNonNegative(input.fieldH, 0.0001));
    const nearH = Math.max(0.0001, finiteNonNegative(input.nearH, fieldH));
    const passThroughK = Math.min(1, finiteNonNegative(input.passThroughK));
    const dynamicSoftDepth = finiteNonNegative(input.softDepth) + passThroughK * fieldH;
    const groundedRestBand = Math.max(0.002, Math.min(nearH * 0.04, 0.016));
    const phi = Number.isFinite(input.phi) ? input.phi : Number.POSITIVE_INFINITY;
    const surfaceVerticalSpeed = Number.isFinite(input.surfaceVerticalSpeed)
        ? input.surfaceVerticalSpeed
        : 0;
    const stepDelta = finiteNonNegative(input.stepDelta);
    // The sample is taken after horizontal/world-scroll movement but before Y
    // carry. On a downhill slope raw phi is therefore positive by exactly the
    // surface displacement that this grounded step is about to apply.
    const supportPhi = input.previousGrounded
        ? phi + surfaceVerticalSpeed * stepDelta
        : phi;
    if (supportPhi > dynamicSoftDepth + groundedRestBand) return false;

    if (input.previousGrounded) return true;
    if (phi < -dynamicSoftDepth - groundedRestBand) return false;
    const relativeSurfaceVy = (Number.isFinite(input.verticalVelocity) ? input.verticalVelocity : 0)
        - surfaceVerticalSpeed;
    return Math.abs(relativeSurfaceVy) <= Math.max(0.0001, finiteNonNegative(input.restSpeed));
}

/** Prevents a corrected body from being pulled back to a captured layer inside the boundary. */
export function resolveArcadeRidePhiAfterCorrection(input: ArcadeRideCorrectionInput) {
    const ridePhi = Number.isFinite(input.ridePhi) ? input.ridePhi : 0;
    const passThroughK = Math.min(1, finiteNonNegative(input.passThroughK));
    const effectiveBoundaryK = Math.min(1, finiteNonNegative(input.boundaryK))
        * (1 - passThroughK);
    if (finiteNonNegative(input.correctionDepth) <= 0 || effectiveBoundaryK <= 0.000001) {
        return ridePhi;
    }

    const dynamicSoftDepth = finiteNonNegative(input.softDepth)
        + passThroughK * Math.max(0.0001, finiteNonNegative(input.fieldH, 0.0001));
    const correctedRidePhi = Math.max(ridePhi, -dynamicSoftDepth);
    return correctedRidePhi === 0 ? 0 : correctedRidePhi;
}
