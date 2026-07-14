import AppInputRouter from "../../../base/input/AppInputRouter";
import GameHudRoot from "../../../base/input/GameHudRoot";
import inputExclusionRegistry from "../../../base/input/InputExclusionRegistry";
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

export type CornFlightTouchCorridorRuntimeState =
    | "planetCruise"
    | "planetAim"
    | "takeoff"
    | "tunnelCruise"
    | "spaceCruise"
    | "spaceAim"
    | "capture"
    | "miss";

export type CornFlightTouchCorridorAvailability = {
    aimBoost: boolean;
    routeEdit: boolean;
    aimBoostReason?: string;
    routeEditReason?: string;
};

export type CornFlightTouchCorridorState = {
    state: CornFlightTouchCorridorRuntimeState;
    routeEditActive: boolean;
    aimHeld: boolean;
    boostProgress: number;
    availability: CornFlightTouchCorridorAvailability;
};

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
            this._releaseObstacles.push(inputExclusionRegistry.register(options.paneRoot));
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
            this._releaseObstacles.push(inputExclusionRegistry.register(element));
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
            allowMouseSimulation: false,
            actions: [
                {
                    id: "primary",
                    slot: "PRIMARY",
                    label: "Action (Действие)",
                    icon: "↟",
                    holdAction: CORN_FLIGHT_ACTION_PRIMARY,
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
        const aiming = state.state === "planetAim" || state.state === "spaceAim";
        const aimBoostHint = state.availability.aimBoost
            ? aiming || state.aimHeld
                ? "Отпустите, чтобы подтвердить рассчитанный маршрут"
                : "Удерживайте для замедления, прицеливания и накопления boost"
            : state.availability.aimBoostReason ?? "Действие недоступно в текущем состоянии";
        const routeEditHint = state.availability.routeEdit
            ? state.routeEditActive
                ? "Выключить мягкое редактирование будущего маршрута"
                : "Включить мягкое редактирование будущего маршрута"
            : state.availability.routeEditReason ?? "Редактирование маршрута сейчас недоступно";
        this.controls.setActionStates({
            primary: {
                visible: true,
                enabled: state.availability.aimBoost,
                active: state.aimHeld,
                progress: state.boostProgress,
                label: state.aimHeld || aiming ? "Release (Старт)" : "Boost / Aim (Буст)",
                hint: aimBoostHint,
            },
            secondary: {
                visible: true,
                enabled: state.availability.routeEdit,
                active: state.routeEditActive,
                label: "Route edit (Маршрут)",
                hint: routeEditHint,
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
