export const MIN_TRANSITION_PHASE_DURATION_SECONDS = 0.000001;

export type TransitionPhase = "departure" | "cruise" | "arrival";
export type TransitionPhaseIndex = 0 | 1 | 2;

export type TransitionPhaseDurations = {
    departure: number;
    cruise: number;
    arrival: number;
};

export type MutableTransitionTimelineSample = {
    normalizedTime: number;
    elapsedSeconds: number;
    phase: TransitionPhase;
    phaseIndex: TransitionPhaseIndex;
    phaseNormalizedTime: number;
    phaseElapsedSeconds: number;
    phaseDurationSeconds: number;
    phaseStartNormalized: number;
    phaseEndNormalized: number;
};

function normalizePhaseDuration(durationSeconds: number) {
    if (!Number.isFinite(durationSeconds)) return MIN_TRANSITION_PHASE_DURATION_SECONDS;
    return Math.max(MIN_TRANSITION_PHASE_DURATION_SECONDS, durationSeconds);
}

function clamp01(value: number) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
}

/** Переводит нормализованный playhead редактора в физические фазы перехода. */
export class NormalizedTransitionTimeline {
    private _departureDurationSeconds = 1;
    private _cruiseDurationSeconds = 1;
    private _arrivalDurationSeconds = 1;
    private _totalDurationSeconds = 3;
    private _departureEndNormalized = 1 / 3;
    private _cruiseEndNormalized = 2 / 3;

    get departureDurationSeconds() { return this._departureDurationSeconds; }
    get cruiseDurationSeconds() { return this._cruiseDurationSeconds; }
    get arrivalDurationSeconds() { return this._arrivalDurationSeconds; }
    get totalDurationSeconds() { return this._totalDurationSeconds; }
    get departureEndNormalized() { return this._departureEndNormalized; }
    get cruiseEndNormalized() { return this._cruiseEndNormalized; }

    configure(durations: TransitionPhaseDurations) {
        this._departureDurationSeconds = normalizePhaseDuration(durations.departure);
        this._cruiseDurationSeconds = normalizePhaseDuration(durations.cruise);
        this._arrivalDurationSeconds = normalizePhaseDuration(durations.arrival);
        this._totalDurationSeconds = this._departureDurationSeconds
            + this._cruiseDurationSeconds
            + this._arrivalDurationSeconds;
        this._departureEndNormalized = this._departureDurationSeconds
            / this._totalDurationSeconds;
        this._cruiseEndNormalized = (
            this._departureDurationSeconds + this._cruiseDurationSeconds
        ) / this._totalDurationSeconds;
        return this;
    }

    sampleNormalized(normalizedTime: number, target: MutableTransitionTimelineSample) {
        const clampedTime = clamp01(normalizedTime);
        return this._sample(clampedTime, clampedTime * this._totalDurationSeconds, target);
    }

    sampleElapsed(elapsedSeconds: number, target: MutableTransitionTimelineSample) {
        let elapsed = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
        elapsed = Math.max(0, Math.min(this._totalDurationSeconds, elapsed));
        return this._sample(elapsed / this._totalDurationSeconds, elapsed, target);
    }

    private _sample(
        normalizedTime: number,
        elapsedSeconds: number,
        target: MutableTransitionTimelineSample,
    ) {
        target.normalizedTime = normalizedTime;
        target.elapsedSeconds = elapsedSeconds;

        if (elapsedSeconds <= this._departureDurationSeconds) {
            target.phase = "departure";
            target.phaseIndex = 0;
            target.phaseElapsedSeconds = elapsedSeconds;
            target.phaseDurationSeconds = this._departureDurationSeconds;
            target.phaseNormalizedTime = elapsedSeconds / this._departureDurationSeconds;
            target.phaseStartNormalized = 0;
            target.phaseEndNormalized = this._departureEndNormalized;
            return target;
        }

        const cruiseEndSeconds = this._departureDurationSeconds
            + this._cruiseDurationSeconds;
        if (elapsedSeconds <= cruiseEndSeconds) {
            target.phase = "cruise";
            target.phaseIndex = 1;
            target.phaseElapsedSeconds = elapsedSeconds - this._departureDurationSeconds;
            target.phaseDurationSeconds = this._cruiseDurationSeconds;
            target.phaseNormalizedTime = target.phaseElapsedSeconds
                / this._cruiseDurationSeconds;
            target.phaseStartNormalized = this._departureEndNormalized;
            target.phaseEndNormalized = this._cruiseEndNormalized;
            return target;
        }

        target.phase = "arrival";
        target.phaseIndex = 2;
        target.phaseElapsedSeconds = elapsedSeconds - cruiseEndSeconds;
        target.phaseDurationSeconds = this._arrivalDurationSeconds;
        target.phaseNormalizedTime = target.phaseElapsedSeconds
            / this._arrivalDurationSeconds;
        target.phaseStartNormalized = this._cruiseEndNormalized;
        target.phaseEndNormalized = 1;
        return target;
    }
}
