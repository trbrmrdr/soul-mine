import { HeroMotionHudState } from "./HeroMotionTypes";
import GameHudRoot from "../../../../base/input/GameHudRoot";

export class HeroMotionHud {
    private _root: HTMLDivElement | null = null;
    private _boostGauge: HTMLDivElement | null = null;
    private _boostFill: HTMLDivElement | null = null;
    private _boostSpeed: HTMLSpanElement | null = null;
    private _releaseMount: (() => void) | null = null;
    private _releaseTouchObstacle: (() => void) | null = null;
    private _disposed = false;

    constructor(hud: GameHudRoot) {
        if (typeof document === "undefined") return;

        const root = document.createElement("div");
        root.className = "sunfly-motion-hud";

        const boostGauge = document.createElement("div");
        boostGauge.className = "sunfly-motion-hud__boost";
        boostGauge.title = "Boost readiness";
        boostGauge.innerHTML = `
            <div class="sunfly-motion-hud__boost-icon" aria-hidden="true">
                <div class="sunfly-motion-hud__boost-icon-fill"></div>
            </div>
            <div class="sunfly-motion-hud__boost-body">
                <div class="sunfly-motion-hud__boost-row">
                    <span class="sunfly-motion-hud__boost-label">BOOST</span>
                    <span class="sunfly-motion-hud__boost-speed">0.00</span>
                </div>
                <div class="sunfly-motion-hud__boost-track" aria-hidden="true">
                    <div class="sunfly-motion-hud__boost-fill"></div>
                </div>
            </div>
        `;

        const stopPointer = (event: Event) => {
            event.stopPropagation();
        };
        root.addEventListener("pointerdown", stopPointer);
        root.addEventListener("mousedown", stopPointer);
        root.addEventListener("touchstart", stopPointer, { passive: true });

        root.appendChild(boostGauge);
        this._releaseMount = hud.mount("motion-status", root);
        this._releaseTouchObstacle = hud.trackTouchObstacle(root, {
            gap: 8,
            blocksInput: true,
        });

        this._root = root;
        this._boostGauge = boostGauge;
        this._boostFill = boostGauge.querySelector<HTMLDivElement>(".sunfly-motion-hud__boost-fill");
        this._boostSpeed = boostGauge.querySelector<HTMLSpanElement>(".sunfly-motion-hud__boost-speed");
    }

    update(state: HeroMotionHudState) {
        if (this._disposed) return;

        const gauge = this._boostGauge;
        if (!gauge) return;

        const boostK = Math.max(0, Math.min(1, Number(state.boostReadyK) || 0));
        const alpha = state.boostActive
            ? 1
            : Math.max(0.28, Math.min(0.86, 0.28 + 0.58 * boostK));
        gauge.classList.toggle("is-visible", state.boostVisible || state.boostActive);
        gauge.classList.toggle("is-ready", state.boostReady);
        gauge.classList.toggle("is-active", state.boostActive);
        gauge.style.setProperty("--boost-k", boostK.toFixed(3));
        gauge.style.setProperty("--boost-alpha", alpha.toFixed(3));
        gauge.title = state.boostActive
            ? `Boost active x${Number(state.boostMultiplier || 1).toFixed(2)} / speed ${Number(state.boostSpeed || 0).toFixed(2)}`
            : state.boostReady
                ? `Boost ready / speed ${Number(state.boostSpeed || 0).toFixed(2)}`
                : `Boost ${Math.round(boostK * 100)}% / speed ${Number(state.boostSpeed || 0).toFixed(2)}`;
        this._boostFill?.style.setProperty("--boost-k", boostK.toFixed(3));
        if (this._boostSpeed) {
            this._boostSpeed.textContent = Number(state.boostSpeed || 0).toFixed(2);
        }
    }

    dispose() {
        this._disposed = true;
        this._releaseTouchObstacle?.();
        this._releaseTouchObstacle = null;
        this._releaseMount?.();
        this._releaseMount = null;
        this._root?.remove();
    }
}
