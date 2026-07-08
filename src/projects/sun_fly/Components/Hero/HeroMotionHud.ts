import { HeroMotionHudState } from "./HeroMotionTypes";

type HeroMotionHudParams = {
    onToggleCameraFlight: () => void;
};

export class HeroMotionHud {
    private _root: HTMLDivElement | null = null;
    private _cameraButton: HTMLButtonElement | null = null;
    private _boostGauge: HTMLDivElement | null = null;
    private _boostFill: HTMLDivElement | null = null;
    private _boostSpeed: HTMLSpanElement | null = null;
    private _disposed = false;

    constructor(private readonly _params: HeroMotionHudParams) {
        if (typeof document === "undefined") return;

        const root = document.createElement("div");
        root.className = "sunfly-motion-hud";

        const cameraButton = document.createElement("button");
        cameraButton.type = "button";
        cameraButton.className = "sunfly-motion-hud__toggle";
        cameraButton.title = "Q - toggle camera flight control";
        cameraButton.innerHTML = `
            <span class="sunfly-motion-hud__key">Q</span>
            <span class="sunfly-motion-hud__label">Cam pitch</span>
            <span class="sunfly-motion-hud__state" aria-hidden="true"></span>
        `;
        cameraButton.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this._params.onToggleCameraFlight();
        });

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

        root.appendChild(cameraButton);
        root.appendChild(boostGauge);
        document.body.appendChild(root);

        this._root = root;
        this._cameraButton = cameraButton;
        this._boostGauge = boostGauge;
        this._boostFill = boostGauge.querySelector<HTMLDivElement>(".sunfly-motion-hud__boost-fill");
        this._boostSpeed = boostGauge.querySelector<HTMLSpanElement>(".sunfly-motion-hud__boost-speed");
    }

    update(state: HeroMotionHudState) {
        if (this._disposed) return;

        this._cameraButton?.classList.toggle("is-on", state.cameraFlightEnabled);
        this._cameraButton?.classList.toggle("is-partial", !state.cameraFlightEnabled && state.cameraVerticalEnabled);
        this._cameraButton?.setAttribute("aria-pressed", state.cameraFlightEnabled ? "true" : "false");
        if (this._cameraButton) {
            const flags = `vertical=${state.cameraVerticalEnabled ? "on" : "off"}, view=${state.cameraViewForwardEnabled ? "on" : "off"}, auto=${state.cameraAutoTakeoffEnabled ? "on" : "off"}`;
            this._cameraButton.title = state.cameraFlightEnabled
                ? `Q - camera flight on: ${flags}`
                : state.cameraVerticalEnabled
                    ? `Q - camera pitch partial: ${flags}`
                    : `Q - toggle camera flight control: ${flags}`;
        }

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
        this._root?.remove();
    }
}
