import type { CornFlightGameRuntime } from "./Gameplay/CornFlightGame";

export type CornFlightNavigationRuntime = {
    orbitMode: boolean;
    orbitInclination: number;
    transferActive: boolean;
    transferProgress: number;
    transferPhase: string;
    currentPlanet: string;
    nextPlanet: string;
    flightMode: "arcade" | "chase";
    trajectoryPreview: boolean;
    chaseSpeed: number;
    chaseAltitude: number;
};

export type CornFlightHudVariant = "classic" | "planetary";

export class CornFlightHud {
    readonly root: HTMLElement;
    private readonly _level: HTMLElement;
    private readonly _distance: HTMLElement;
    private readonly _coins: HTMLElement;
    private readonly _energy: HTMLElement;
    private readonly _levelProgress: SVGCircleElement;
    private readonly _status: HTMLElement;
    private readonly _intro: HTMLElement;
    private readonly _start: HTMLButtonElement;
    private readonly _replay: HTMLButtonElement;
    private readonly _jump: HTMLButtonElement;
    private readonly _orbit: HTMLButtonElement;
    private readonly _route: HTMLElement;
    private readonly _transferProgress: HTMLElement;
    private readonly _helpPrimary: HTMLElement;
    private readonly _helpSecondary: HTMLElement;
    private _canStart = false;
    private readonly _onStartInteraction: (event: Event) => void;
    private readonly _onIntroPointerDown: (event: Event) => void;
    private readonly _onIntroKeyDown: (event: KeyboardEvent) => void;

    constructor(
        parent: HTMLElement,
        onStart: () => void,
        onReplay: () => void,
        onJump: () => void,
        onOrbit: () => void,
        variant: CornFlightHudVariant = "planetary",
    ) {
        this.root = document.createElement("div");
        this.root.className = `corn-flight-hud corn-flight-hud-${variant}`;
        const isClassic = variant === "classic";
        this.root.innerHTML = `
            <section class="corn-flight-dashboard" aria-label="Flight information">
                <div class="corn-flight-brand"><em>the</em><strong>${isClassic ? "Aviator" : "Полёт туда"}</strong></div>
                <div class="corn-flight-tagline">${isClassic ? "FLY IT TO THE END" : "ЛЕТИ К СЛЕДУЮЩЕМУ МИРУ"}</div>
                <div class="corn-flight-flight-status" data-cf-status>SCENE READY</div>
                <div class="corn-flight-route" data-cf-route>ПЕСЧАНАЯ → НОЧНАЯ</div>
                <span class="corn-flight-transfer-track"><i data-cf-transfer-progress></i></span>
                <div class="corn-flight-instruments">
                    <div class="corn-flight-metric corn-flight-level">
                        <small>LEVEL</small>
                        <span class="corn-flight-level-ring">
                            <svg viewBox="0 0 48 48" aria-hidden="true">
                                <circle class="corn-flight-level-track" cx="24" cy="24" r="19"></circle>
                                <circle class="corn-flight-level-progress" data-cf-level-progress cx="24" cy="24" r="19"></circle>
                            </svg>
                            <strong data-cf-level>1</strong>
                        </span>
                    </div>
                    <span class="corn-flight-divider" aria-hidden="true"></span>
                    <div class="corn-flight-metric corn-flight-distance">
                        <small>DISTANCE</small>
                        <strong data-cf-distance>000</strong>
                    </div>
                    <span class="corn-flight-divider" aria-hidden="true"></span>
                    <div class="corn-flight-metric corn-flight-energy">
                        <small>ENERGY</small>
                        <span class="corn-flight-energy-track"><i data-cf-energy></i></span>
                        <span class="corn-flight-rings">RINGS <b data-cf-coins>0</b></span>
                    </div>
                </div>
            </section>
            <div class="corn-flight-intro" data-cf-intro>
                <span>READY FOR TAKEOFF</span>
                <button type="button" class="corn-flight-start" data-cf-start>START FLIGHT</button>
            </div>
            <div class="corn-flight-help">
                <span data-cf-help-primary>${isClassic ? "GRAB THE BLUE RINGS" : "МЫШЬ · TOUCH · WASD / СТРЕЛКИ — УПРАВЛЕНИЕ"}</span>
                <b data-cf-help-secondary>${isClassic ? "AVOID THE RED ONES" : "SPACE / ДВОЙНОЙ ТАП — ПЕРЕЛЁТ · Z — ORBIT"}</b>
            </div>
            <div class="corn-flight-touch-controls">
                <button type="button" class="corn-flight-action" data-cf-orbit>ORBIT · Z</button>
                <button type="button" class="corn-flight-action" data-cf-jump>ПЕРЕЛЁТ · SPACE</button>
            </div>
            <button type="button" class="corn-flight-replay" data-cf-replay>CLICK TO REPLAY</button>
        `;
        parent.appendChild(this.root);
        this._level = this.root.querySelector("[data-cf-level]") as HTMLElement;
        this._distance = this.root.querySelector("[data-cf-distance]") as HTMLElement;
        this._coins = this.root.querySelector("[data-cf-coins]") as HTMLElement;
        this._energy = this.root.querySelector("[data-cf-energy]") as HTMLElement;
        this._levelProgress = this.root.querySelector("[data-cf-level-progress]") as SVGCircleElement;
        this._status = this.root.querySelector("[data-cf-status]") as HTMLElement;
        this._intro = this.root.querySelector("[data-cf-intro]") as HTMLElement;
        this._start = this.root.querySelector("[data-cf-start]") as HTMLButtonElement;
        this._replay = this.root.querySelector("[data-cf-replay]") as HTMLButtonElement;
        this._jump = this.root.querySelector("[data-cf-jump]") as HTMLButtonElement;
        this._orbit = this.root.querySelector("[data-cf-orbit]") as HTMLButtonElement;
        this._route = this.root.querySelector("[data-cf-route]") as HTMLElement;
        this._transferProgress = this.root.querySelector("[data-cf-transfer-progress]") as HTMLElement;
        this._helpPrimary = this.root.querySelector("[data-cf-help-primary]") as HTMLElement;
        this._helpSecondary = this.root.querySelector("[data-cf-help-secondary]") as HTMLElement;
        this._onStartInteraction = (event: Event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!this._canStart) return;
            this._canStart = false;
            onStart();
        };
        this._onIntroPointerDown = (event: Event) => {
            event.stopPropagation();
        };
        this._onIntroKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            this._onStartInteraction(event);
        };
        this._intro.addEventListener("pointerdown", this._onIntroPointerDown);
        this._intro.addEventListener("pointerup", this._onStartInteraction);
        this._intro.addEventListener("click", this._onStartInteraction);
        this._intro.addEventListener("keydown", this._onIntroKeyDown);
        this._replay.addEventListener("click", onReplay);
        this._jump.addEventListener("click", onJump);
        this._orbit.addEventListener("click", onOrbit);
    }

    update(runtime: CornFlightGameRuntime, navigation?: CornFlightNavigationRuntime) {
        this._level.textContent = String(runtime.level);
        this._distance.textContent = String(Math.floor(runtime.distance)).padStart(3, "0");
        this._coins.textContent = String(runtime.coins);
        const energy = Math.max(0, Math.min(1, runtime.energy / 100));
        const levelProgress = Math.max(0, Math.min(1, (runtime.distance % 1000) / 1000));
        this._energy.style.transform = `scaleX(${energy})`;
        this._levelProgress.style.strokeDashoffset = String(119.38 * (1 - levelProgress));
        const isReady = runtime.status === "ready";
        const isGameOver = runtime.status === "gameover";
        const isWaiting = runtime.status === "waitingReplay";
        this._canStart = isReady;
        this._status.textContent = navigation?.transferActive
            ? `ПЕРЕЛЁТ · ${navigation.transferPhase.toUpperCase()} · ${Math.round(navigation.transferProgress * 100)}%`
            : isReady
                ? "ГОТОВ К ВЗЛЁТУ"
                : isGameOver
                    ? "MAYDAY"
                    : isWaiting
                        ? "ПОЛЁТ ЗАВЕРШЁН"
                        : navigation?.flightMode === "chase" && navigation.trajectoryPreview
                            ? "ТРАЕКТОРИЯ · DOUBLE SPACE"
                            : navigation?.flightMode === "chase"
                                ? `CHASE · SPD ${navigation.chaseSpeed.toFixed(2)} · ALT ${Math.round(navigation.chaseAltitude)}`
                        : navigation?.orbitMode
                            ? `ORBIT · ${Math.round(THREE_RAD_TO_DEG * navigation.orbitInclination)}°`
                            : "ПОЛЁТ АКТИВЕН";
        if (navigation) {
            this._route.textContent = `${navigation.currentPlanet.toUpperCase()} → ${navigation.nextPlanet.toUpperCase()}`;
            this._transferProgress.style.transform = `scaleX(${navigation.transferActive ? navigation.transferProgress : 0})`;
            this._jump.disabled = runtime.status !== "playing" || navigation.transferActive;
            this._orbit.disabled = runtime.status !== "playing" || navigation.transferActive;
            this._orbit.classList.toggle("active", navigation.orbitMode);
            const chase = navigation.flightMode === "chase";
            this._helpPrimary.textContent = chase
                ? "W/S — СКОРОСТЬ · A/D — ПОВОРОТ · SPACE/SHIFT — ВЫСОТА"
                : "МЫШЬ · TOUCH · WASD / СТРЕЛКИ — УПРАВЛЕНИЕ";
            this._helpSecondary.textContent = chase
                ? "Q — ТРАЕКТОРИЯ · Q + ДВОЙНОЙ SPACE — ПРЫЖОК"
                : "SPACE / ДВОЙНОЙ ТАП — ПЕРЕЛЁТ · Z — ORBIT";
            this._jump.textContent = chase ? "ПРЫЖОК · ×2 SPACE" : "ПЕРЕЛЁТ · SPACE";
            this._orbit.textContent = chase ? "ТРАЕКТОРИЯ · Q" : "ORBIT · Z";
            this._orbit.classList.toggle("active", chase ? navigation.trajectoryPreview : navigation.orbitMode);
        }
        this._intro.classList.toggle("show", isReady);
        this.root.classList.toggle("is-low-energy", energy < 0.25);
        this._replay.classList.toggle("show", isWaiting);
    }

    dispose() {
        this._intro.removeEventListener("pointerdown", this._onIntroPointerDown);
        this._intro.removeEventListener("pointerup", this._onStartInteraction);
        this._intro.removeEventListener("click", this._onStartInteraction);
        this._intro.removeEventListener("keydown", this._onIntroKeyDown);
        this._jump.replaceWith(this._jump.cloneNode(true));
        this._orbit.replaceWith(this._orbit.cloneNode(true));
        this._replay.replaceWith(this._replay.cloneNode(true));
        this.root.remove();
    }
}

const THREE_RAD_TO_DEG = 180 / Math.PI;
