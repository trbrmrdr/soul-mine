export const WORLD_FIELD_MAX_FRAME_DELTA = 0.1;

export type WorldFieldSamplingClock = {
    initialized: boolean;
    inputTime: number;
    samplingTime: number;
};

type WorldFieldPhaseSpeed = { x: number; y: number };
type WorldFieldSamplingVelocityTarget = { x: number; z: number };

/** Rate at which a fixed world point traverses the procedural XZ domain. */
export function setWorldFieldSamplingVelocity<T extends WorldFieldSamplingVelocityTarget>(
    speed: WorldFieldPhaseSpeed,
    out: T,
) {
    out.x = Number(speed?.x) || 0;
    // WorldField uses localZ - phase.y, unlike localX + phase.x.
    out.z = -(Number(speed?.y) || 0);
    return out;
}

export function computeWorldFieldSamplingTimeScale(
    startTime: number,
    endTime: number,
    simulatedDelta: number,
    continuous: boolean,
) {
    if (!continuous) return 0;
    const budget = Math.max(0, Math.min(
        WORLD_FIELD_MAX_FRAME_DELTA,
        Number.isFinite(simulatedDelta) ? simulatedDelta : 0,
    ));
    if (budget <= 0.000001) return 0;
    const frameSpan = Math.max(0, Math.min(
        budget,
        (Number.isFinite(endTime) ? endTime : 0) - (Number.isFinite(startTime) ? startTime : 0),
    ));
    return Math.max(0, Math.min(1, frameSpan / budget));
}

export function createWorldFieldSamplingClock(): WorldFieldSamplingClock {
    return {
        initialized: false,
        inputTime: 0,
        samplingTime: 0,
    };
}

/**
 * Keeps autonomous procedural time on the same hitch budget as Hero physics.
 * Excess wall-clock time is dropped, not caught up on later frames, so a tab
 * resume cannot teleport the height field or make it run faster afterwards.
 * Explicit dTime remains an exact user-controlled value.
 */
export function advanceWorldFieldSamplingTime(
    state: WorldFieldSamplingClock,
    inputTime: number,
    autonomous: boolean,
    frameBudget = WORLD_FIELD_MAX_FRAME_DELTA,
) {
    if (!Number.isFinite(inputTime)) return state.samplingTime;

    if (!autonomous) {
        state.initialized = false;
        state.inputTime = inputTime;
        state.samplingTime = inputTime;
        return state.samplingTime;
    }

    if (!state.initialized) {
        state.initialized = true;
        state.inputTime = inputTime;
        state.samplingTime = inputTime;
        return state.samplingTime;
    }

    const inputDelta = inputTime - state.inputTime;
    state.inputTime = inputTime;
    if (inputDelta < 0) {
        // Timer reset/scrub is an explicit discontinuity, not a frame hitch.
        state.samplingTime = inputTime;
    } else {
        const budget = Math.max(0, Math.min(
            WORLD_FIELD_MAX_FRAME_DELTA,
            Number.isFinite(frameBudget) ? frameBudget : WORLD_FIELD_MAX_FRAME_DELTA,
        ));
        state.samplingTime += Math.min(budget, inputDelta);
    }
    return state.samplingTime;
}
