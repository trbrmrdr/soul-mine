import { clamp01, smootherstep01 } from "./WorldTransitionMath";
import type {
    WorldSceneMode,
    WorldTransitionDirection,
    WorldTransitionRuntimeState,
    WorldTransitionTimingConfig,
} from "./WorldTransitionTypes";

const setWeights = (state: WorldTransitionRuntimeState, upperWeight: number) => {
    state.upper_weight = clamp01(upperWeight);
    state.surface_weight = 1 - state.upper_weight;
};

export class WorldTransitionStateMachine {
    readonly runtime: WorldTransitionRuntimeState = {
        mode: "surface",
        direction: "none",
        progress: 0,
        upper_weight: 0,
        surface_weight: 1,
        transition_count: 0,
        last_request: "initial",
    };

    requestUpper(source = "manual") {
        return this._request("upper", source);
    }

    requestSurface(source = "manual") {
        return this._request("surface", source);
    }

    syncAutomatic(altitudeCells: number, config: WorldTransitionTimingConfig) {
        const altitude = Math.max(0, Number(altitudeCells) || 0);
        if (this.runtime.mode === "surface" && altitude >= config.enter_upper_cells) {
            return this.requestUpper("automatic_altitude");
        }
        if (this.runtime.mode === "upper" && altitude <= config.return_surface_cells) {
            return this.requestSurface("automatic_altitude");
        }
        return false;
    }

    update(delta: number, durationSeconds: number) {
        if (this.runtime.mode !== "transition") return this.runtime;
        const duration = Math.max(0.0001, Number(durationSeconds) || 0.0001);
        this.runtime.progress = clamp01(
            this.runtime.progress + Math.max(0, Number(delta) || 0) / duration,
        );
        const eased = smootherstep01(this.runtime.progress);
        setWeights(
            this.runtime,
            this.runtime.direction === "to_upper" ? eased : 1 - eased,
        );

        if (this.runtime.progress >= 1) {
            const reachedUpper = this.runtime.direction === "to_upper";
            this.runtime.mode = reachedUpper ? "upper" : "surface";
            this.runtime.direction = "none";
            setWeights(this.runtime, reachedUpper ? 1 : 0);
        }
        return this.runtime;
    }

    reset(source = "reset") {
        this.runtime.mode = "surface";
        this.runtime.direction = "none";
        this.runtime.progress = 0;
        this.runtime.last_request = source;
        setWeights(this.runtime, 0);
        return this.runtime;
    }

    private _request(target: Exclude<WorldSceneMode, "transition">, source: string) {
        const targetDirection: WorldTransitionDirection = target === "upper"
            ? "to_upper"
            : "to_surface";
        if (this.runtime.mode === target) return false;
        if (this.runtime.mode === "transition" && this.runtime.direction === targetDirection) {
            return false;
        }

        if (this.runtime.mode === "transition") {
            this.runtime.progress = 1 - this.runtime.progress;
        } else {
            this.runtime.progress = 0;
        }
        this.runtime.mode = "transition";
        this.runtime.direction = targetDirection;
        this.runtime.transition_count += 1;
        this.runtime.last_request = String(source || "manual");
        return true;
    }
}

export default WorldTransitionStateMachine;
