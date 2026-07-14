import * as THREE from "three";

export type FlightCorridorEditorScenario =
    | "live"
    | "surface"
    | "tunnel"
    | "openSpace"
    | "transfer";

export type FlightCorridorInspectAnchor =
    | "hero"
    | "previewHero"
    | "gameplayCamera"
    | "sourcePlanet"
    | "targetPlanet"
    | "routeSample"
    | "worldProbe";

export type FlightCorridorEditorCameraMode =
    | "auto"
    | "surface"
    | "tunnel"
    | "openSpace"
    | "transfer"
    | "aim"
    | "capture";

/** Структурно совместима с моделью общего TimelinePlayerUI. */
export class FlightCorridorEditorTimelineModel {
    enable = true;
    paused = false;
    current_t = 0;
    seek_t = 0;
    time_scale = 1;
    ui_enable = true;
    ui_seek_min = 0;
    ui_seek_max = 8;
    ui_scrub_step = 1 / 60;
}

export class FlightCorridorEditorState {
    enabled = false;
    scenario: FlightCorridorEditorScenario = "live";
    inspectAnchor: FlightCorridorInspectAnchor = "hero";
    cameraMode: FlightCorridorEditorCameraMode = "auto";
}

/** Стабильный двухчасовой frame: render/editor продолжаются при simDelta=0. */
export class FlightCorridorEditorFrame {
    realDelta = 0;
    simulationDelta = 0;
    previewTime = 0;
    previewProgress = 0;
    previewDirty = true;
    stepped = false;
    seekRevision = 0;
    stateRevision = 0;
}

/**
 * Runtime-only editor session. Она не сохраняется в project JSON и не владеет
 * настоящим hero state: seek меняет только previewTime/previewProgress.
 */
export class FlightCorridorEditorSession {
    readonly state = new FlightCorridorEditorState();
    readonly timeline = new FlightCorridorEditorTimelineModel();
    readonly frame = new FlightCorridorEditorFrame();

    private _duration = 8;
    private _pendingSteps = 0;
    private _fixedStep = 1 / 60;
    private _seekRevision = 0;
    private _stateRevision = 0;
    private _lastFrameSeekRevision = -1;
    private _lastFrameStateRevision = -1;

    beginFrame(realDeltaValue: number) {
        this._normalize();
        const realDelta = THREE.MathUtils.clamp(finite(realDeltaValue, 0), 0, 0.1);
        this.frame.realDelta = realDelta;
        this.frame.stepped = false;

        if (!this.state.enabled) {
            this.frame.simulationDelta = realDelta;
        } else if (this._pendingSteps > 0) {
            this._pendingSteps -= 1;
            this.frame.simulationDelta = this._fixedStep;
            this.frame.stepped = true;
            this.timeline.current_t = this._wrapOrClamp(
                this.timeline.current_t + this._fixedStep,
            );
            this.timeline.seek_t = this.timeline.current_t;
            this._seekRevision += 1;
        } else {
            this.frame.simulationDelta = this.timeline.paused
                ? 0
                : realDelta * this.timeline.time_scale;
        }

        if (this.timeline.enable && this.state.enabled && !this.timeline.paused) {
            this.timeline.current_t = this._wrapOrClamp(
                this.timeline.current_t + realDelta * this.timeline.time_scale,
            );
            this.timeline.seek_t = this.timeline.current_t;
        }

        this.frame.previewTime = this.timeline.current_t;
        this.frame.previewProgress = THREE.MathUtils.clamp(
            (this.timeline.current_t - this.timeline.ui_seek_min)
                / Math.max(0.001, this._duration),
            0,
            1,
        );
        this.frame.previewDirty = this.frame.simulationDelta > 0
            || this._lastFrameSeekRevision !== this._seekRevision
            || this._lastFrameStateRevision !== this._stateRevision;
        this.frame.seekRevision = this._seekRevision;
        this.frame.stateRevision = this._stateRevision;
        this._lastFrameSeekRevision = this._seekRevision;
        this._lastFrameStateRevision = this._stateRevision;
        return this.frame;
    }

    setEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this.state.enabled === next) return;
        this.state.enabled = next;
        this._stateRevision += 1;
    }

    setPaused(paused: boolean) {
        const next = paused === true;
        if (this.timeline.paused === next) return;
        this.timeline.paused = next;
        this._stateRevision += 1;
    }

    play() {
        this.setEnabled(true);
        this.setPaused(false);
    }

    pause() {
        this.setEnabled(true);
        this.setPaused(true);
    }

    togglePause() {
        this.setEnabled(true);
        this.setPaused(!this.timeline.paused);
    }

    requestStep(count = 1) {
        this.setEnabled(true);
        this.setPaused(true);
        this._pendingSteps = Math.min(120, this._pendingSteps + Math.max(1, Math.floor(count)));
    }

    setFixedStep(seconds: number) {
        this._fixedStep = THREE.MathUtils.clamp(finite(seconds, 1 / 60), 1 / 1000, 0.1);
        this.timeline.ui_scrub_step = this._fixedStep;
    }

    setTimeScale(scale: number) {
        this.timeline.time_scale = THREE.MathUtils.clamp(finite(scale, 1), 0, 4);
    }

    setTimelineDuration(seconds: number) {
        this._duration = Math.max(0.001, finite(seconds, 8));
        this.timeline.ui_seek_max = this.timeline.ui_seek_min + this._duration;
        this.timeline.current_t = this._wrapOrClamp(this.timeline.current_t);
        this.timeline.seek_t = this.timeline.current_t;
        this._seekRevision += 1;
    }

    seekSeconds(seconds: number) {
        const next = this._wrapOrClamp(finite(seconds, 0));
        this.timeline.current_t = next;
        this.timeline.seek_t = next;
        this._seekRevision += 1;
        this.setEnabled(true);
        this.setPaused(true);
    }

    seekNormalized(progress: number) {
        const normalized = THREE.MathUtils.clamp(finite(progress, 0), 0, 1);
        this.seekSeconds(this.timeline.ui_seek_min + normalized * this._duration);
    }

    setScenario(scenario: FlightCorridorEditorScenario) {
        if (this.state.scenario === scenario) return;
        this.state.scenario = scenario;
        this._stateRevision += 1;
    }

    setInspectAnchor(anchor: FlightCorridorInspectAnchor) {
        if (this.state.inspectAnchor === anchor) return;
        this.state.inspectAnchor = anchor;
        this._stateRevision += 1;
    }

    setCameraMode(mode: FlightCorridorEditorCameraMode) {
        if (this.state.cameraMode === mode) return;
        this.state.cameraMode = mode;
        this._stateRevision += 1;
    }

    resetRuntime() {
        this.state.enabled = false;
        this.state.scenario = "live";
        this.state.inspectAnchor = "hero";
        this.state.cameraMode = "auto";
        this.timeline.enable = true;
        this.timeline.paused = false;
        this.timeline.current_t = 0;
        this.timeline.seek_t = 0;
        this.timeline.time_scale = 1;
        this.timeline.ui_enable = true;
        this.timeline.ui_seek_min = 0;
        this.timeline.ui_seek_max = this._duration;
        this.timeline.ui_scrub_step = this._fixedStep;
        this._pendingSteps = 0;
        this._seekRevision += 1;
        this._stateRevision += 1;
    }

    private _wrapOrClamp(value: number) {
        return THREE.MathUtils.clamp(
            value,
            this.timeline.ui_seek_min,
            this.timeline.ui_seek_min + this._duration,
        );
    }

    private _normalize() {
        this.timeline.enable = this.timeline.enable !== false;
        this.timeline.paused = this.timeline.paused === true;
        this.timeline.time_scale = THREE.MathUtils.clamp(finite(this.timeline.time_scale, 1), 0, 4);
        this.timeline.ui_seek_min = Math.max(0, finite(this.timeline.ui_seek_min, 0));
        this.timeline.ui_seek_max = Math.max(
            this.timeline.ui_seek_min + 0.001,
            finite(this.timeline.ui_seek_max, this.timeline.ui_seek_min + this._duration),
        );
        this.timeline.ui_scrub_step = THREE.MathUtils.clamp(
            finite(this.timeline.ui_scrub_step, this._fixedStep),
            1 / 1000,
            1,
        );
        this.timeline.current_t = this._wrapOrClamp(finite(this.timeline.current_t, 0));
        this.timeline.seek_t = this.timeline.current_t;
    }
}

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
