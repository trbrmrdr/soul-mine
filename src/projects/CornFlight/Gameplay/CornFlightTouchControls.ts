import AppInputRouter from "../../../base/input/AppInputRouter";
import GameHudRoot from "../../../base/input/GameHudRoot";
import TouchControls from "../../../base/input/TouchControls";
import type TouchControlsSettings from "../../../base/input/TouchControlsConfig";

export const CORN_FLIGHT_ACTION_PRIMARY = "corn-flight-primary";
export const CORN_FLIGHT_ACTION_SECONDARY = "corn-flight-secondary";

export type CornFlightTouchPlanetaryState = {
    status: "ready" | "playing" | "gameover" | "waitingReplay";
    transferActive: boolean;
    flightMode: "arcade" | "chase";
    trajectoryPreview: boolean;
    orbitMode: boolean;
};

export type CornFlightTouchCorridorState =
    | "planetCruise"
    | "planetAim"
    | "takeoff"
    | "tunnelCruise"
    | "spaceCruise"
    | "spaceAim"
    | "capture"
    | "miss";

type CornFlightTouchControlsOptions = {
    root: HTMLElement;
    interactionTarget: HTMLElement;
    router: AppInputRouter;
    settings: TouchControlsSettings;
    paneRoot?: HTMLElement | null;
    legacyHud?: HTMLElement | null;
};

/**
 * Project-adapter CornFlight: общий TouchControls знает только move/look/actions,
 * а подписи и доступность действий определяются текущим игровым состоянием.
 */
export class CornFlightTouchControls {
    readonly hud: GameHudRoot;
    readonly controls: TouchControls;

    private readonly _root: HTMLElement;
    private readonly _releaseObstacles: Array<() => void> = [];
    private _disposed = false;

    constructor(options: CornFlightTouchControlsOptions) {
        this._root = options.root;
        this.hud = new GameHudRoot({
            className: "corn-flight-game-hud",
            ariaLabel: "CornFlight controls (Управление Полёт туда)",
        });

        if (options.paneRoot) {
            this._releaseObstacles.push(this.hud.trackRightObstacle(options.paneRoot, {
                minViewportWidth: 720,
                maxViewportWidth: 1100,
                bottomBandHeight: 280,
                gap: 12,
            }));
        }
        options.legacyHud?.querySelectorAll<HTMLElement>(
            ".corn-flight-dashboard, .corn-flight-intro, .corn-flight-help, .corn-flight-replay",
        ).forEach((element) => {
            this._releaseObstacles.push(this.hud.trackTouchObstacle(element, {
                gap: 10,
                blocksInput: false,
            }));
        });

        this.controls = new TouchControls({
            hud: this.hud,
            router: options.router,
            interactionTarget: options.interactionTarget,
            settings: options.settings,
            sourceId: "corn-flight-touch-controls",
            displayMode: "AUTO",
            actions: [
                {
                    id: "primary",
                    slot: "PRIMARY",
                    label: "Action (Действие)",
                    icon: "↟",
                    pressAction: CORN_FLIGHT_ACTION_PRIMARY,
                },
                {
                    id: "secondary",
                    slot: "SECONDARY",
                    label: "Mode (Режим)",
                    icon: "◎",
                    pressAction: CORN_FLIGHT_ACTION_SECONDARY,
                },
            ],
            onVisibilityChange: (visible) => {
                this._root.classList.toggle("corn-flight-shared-touch-visible", visible);
            },
        });
    }

    update(delta: number) {
        this.controls.update(delta);
    }

    setInputEnabled(enabled: boolean) {
        this.controls.setInputEnabled(enabled);
    }

    syncPlanetary(state: CornFlightTouchPlanetaryState) {
        const available = state.status === "playing" && !state.transferActive;
        const chase = state.flightMode === "chase";
        this.controls.setActionStates({
            primary: {
                visible: true,
                enabled: available,
                active: false,
                label: chase ? "Jump (Прыжок)" : "Transfer (Перелёт)",
                hint: chase ? "Запустить прыжок" : "Начать перелёт к следующей планете",
            },
            secondary: {
                visible: true,
                enabled: available,
                active: chase ? state.trajectoryPreview : state.orbitMode,
                label: chase ? "Aim (Траектория)" : "Orbit (Орбита)",
                hint: chase ? "Переключить прицеливание траектории" : "Переключить орбитальный полёт",
            },
        });
    }

    syncCorridor(state: CornFlightTouchCorridorState) {
        const aiming = state === "planetAim" || state === "spaceAim";
        const available = state === "planetCruise"
            || state === "tunnelCruise"
            || state === "spaceCruise"
            || aiming;
        this.controls.setActionStates({
            primary: {
                visible: true,
                enabled: available,
                active: false,
                label: aiming ? "Launch (Старт)" : "Quick route (Маршрут)",
                hint: aiming ? "Подтвердить маршрут" : "Построить и сразу запустить маршрут",
            },
            secondary: {
                visible: true,
                enabled: available,
                active: aiming,
                label: "Aim (Прицел)",
                hint: aiming ? "Подтвердить выбранный маршрут" : "Открыть настройку маршрута",
            },
        });
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.controls.dispose();
        this._releaseObstacles.reverse().forEach((release) => release());
        this._releaseObstacles.length = 0;
        this.hud.dispose();
        this._root.classList.remove("corn-flight-shared-touch-visible");
    }
}

export default CornFlightTouchControls;
