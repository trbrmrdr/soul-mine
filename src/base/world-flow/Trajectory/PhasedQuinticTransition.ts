import {
    MutableQuinticScalarSample,
    MutableQuinticVector3Sample,
    QuinticHermiteScalarEvaluator,
    QuinticHermiteVector3Evaluator,
    QuinticScalarState,
    QuinticVector3State,
} from "./QuinticHermite";
import {
    MutableTransitionTimelineSample,
    NormalizedTransitionTimeline,
    TransitionPhaseDurations,
} from "./TransitionTimeline";

export type PhasedQuinticScalarStates = {
    start: QuinticScalarState;
    departureEnd: QuinticScalarState;
    cruiseEnd: QuinticScalarState;
    end: QuinticScalarState;
};

export type PhasedQuinticVector3States = {
    start: QuinticVector3State;
    departureEnd: QuinticVector3State;
    cruiseEnd: QuinticVector3State;
    end: QuinticVector3State;
};

function createTimelineSample(): MutableTransitionTimelineSample {
    return {
        normalizedTime: 0,
        elapsedSeconds: 0,
        phase: "departure",
        phaseIndex: 0,
        phaseNormalizedTime: 0,
        phaseElapsedSeconds: 0,
        phaseDurationSeconds: 1,
        phaseStartNormalized: 0,
        phaseEndNormalized: 1,
    };
}

/** Общие состояния узлов обеспечивают C2-стыки трёх scalar-сегментов. */
export class PhasedQuinticScalarTransition {
    readonly timeline = new NormalizedTransitionTimeline();

    private readonly _departure = new QuinticHermiteScalarEvaluator();
    private readonly _cruise = new QuinticHermiteScalarEvaluator();
    private readonly _arrival = new QuinticHermiteScalarEvaluator();
    private readonly _timelineSample = createTimelineSample();

    configure(states: PhasedQuinticScalarStates, durations: TransitionPhaseDurations) {
        this.timeline.configure(durations);
        this._departure.configure(
            states.start,
            states.departureEnd,
            this.timeline.departureDurationSeconds,
        );
        this._cruise.configure(
            states.departureEnd,
            states.cruiseEnd,
            this.timeline.cruiseDurationSeconds,
        );
        this._arrival.configure(
            states.cruiseEnd,
            states.end,
            this.timeline.arrivalDurationSeconds,
        );
        return this;
    }

    sampleNormalized(
        normalizedTime: number,
        target: MutableQuinticScalarSample,
        timelineTarget: MutableTransitionTimelineSample = this._timelineSample,
    ) {
        this.timeline.sampleNormalized(normalizedTime, timelineTarget);
        return this._samplePhase(timelineTarget, target);
    }

    sampleElapsed(
        elapsedSeconds: number,
        target: MutableQuinticScalarSample,
        timelineTarget: MutableTransitionTimelineSample = this._timelineSample,
    ) {
        this.timeline.sampleElapsed(elapsedSeconds, timelineTarget);
        return this._samplePhase(timelineTarget, target);
    }

    private _samplePhase(
        timelineSample: MutableTransitionTimelineSample,
        target: MutableQuinticScalarSample,
    ) {
        if (timelineSample.phaseIndex === 0) {
            return this._departure.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
        }
        if (timelineSample.phaseIndex === 1) {
            return this._cruise.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
        }
        return this._arrival.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
    }
}

/** Трёхфазный Vector3-переход для героя, позиции камеры или focus. */
export class PhasedQuinticVector3Transition {
    readonly timeline = new NormalizedTransitionTimeline();

    private readonly _departure = new QuinticHermiteVector3Evaluator();
    private readonly _cruise = new QuinticHermiteVector3Evaluator();
    private readonly _arrival = new QuinticHermiteVector3Evaluator();
    private readonly _timelineSample = createTimelineSample();

    configure(states: PhasedQuinticVector3States, durations: TransitionPhaseDurations) {
        this.timeline.configure(durations);
        this._departure.configure(
            states.start,
            states.departureEnd,
            this.timeline.departureDurationSeconds,
        );
        this._cruise.configure(
            states.departureEnd,
            states.cruiseEnd,
            this.timeline.cruiseDurationSeconds,
        );
        this._arrival.configure(
            states.cruiseEnd,
            states.end,
            this.timeline.arrivalDurationSeconds,
        );
        return this;
    }

    sampleNormalized(
        normalizedTime: number,
        target: MutableQuinticVector3Sample,
        timelineTarget: MutableTransitionTimelineSample = this._timelineSample,
    ) {
        this.timeline.sampleNormalized(normalizedTime, timelineTarget);
        return this._samplePhase(timelineTarget, target);
    }

    sampleElapsed(
        elapsedSeconds: number,
        target: MutableQuinticVector3Sample,
        timelineTarget: MutableTransitionTimelineSample = this._timelineSample,
    ) {
        this.timeline.sampleElapsed(elapsedSeconds, timelineTarget);
        return this._samplePhase(timelineTarget, target);
    }

    private _samplePhase(
        timelineSample: MutableTransitionTimelineSample,
        target: MutableQuinticVector3Sample,
    ) {
        if (timelineSample.phaseIndex === 0) {
            return this._departure.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
        }
        if (timelineSample.phaseIndex === 1) {
            return this._cruise.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
        }
        return this._arrival.sampleElapsed(timelineSample.phaseElapsedSeconds, target);
    }
}
