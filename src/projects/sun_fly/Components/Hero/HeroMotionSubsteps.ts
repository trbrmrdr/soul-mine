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

const DEFAULT_SAMPLE_SPACING = 0.625;
const DEFAULT_MAX_SUBSTEPS = 12;
const DEFAULT_MAX_STEP_DELTA = 1 / 60;
const DEBUG_TRAVEL_SPEED_MULTIPLIER = 8;
const DEBUG_TRAVEL_MIN_SPEED = 0.5;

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

export function resolveHeroDebugTravelStep(input: {
    pendingDistance: number;
    delta: number;
    cruiseSpeed: number;
    boostMultiplier: number;
    sampleSpacing: number;
    maxSubsteps?: number;
}) {
    const pendingDistance = finiteNonNegative(input.pendingDistance);
    if (pendingDistance <= 0) return 0;

    const delta = Math.min(WORLD_FIELD_MAX_FRAME_DELTA, finiteNonNegative(input.delta));
    if (delta <= 0) return 0;

    const sampleSpacing = Math.max(
        0.0001,
        finiteNonNegative(input.sampleSpacing, DEFAULT_SAMPLE_SPACING),
    );
    const maxSubsteps = Math.max(
        1,
        Math.floor(finiteNonNegative(input.maxSubsteps ?? DEFAULT_MAX_SUBSTEPS, DEFAULT_MAX_SUBSTEPS)),
    );
    const maxStepDistance = Math.min(0.35, Math.max(0.15, sampleSpacing * 0.5));
    const physicalBudget = maxStepDistance * maxSubsteps;
    const configuredSpeed = Math.max(
        DEBUG_TRAVEL_MIN_SPEED,
        finiteNonNegative(input.cruiseSpeed)
            * Math.max(1, finiteNonNegative(input.boostMultiplier, 1))
            * DEBUG_TRAVEL_SPEED_MULTIPLIER,
    );

    return Math.min(pendingDistance, configuredSpeed * delta, physicalBudget);
}
