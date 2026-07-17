import type AppInputRouter from "../../../../base/input/AppInputRouter";
import GameHudRoot from "../../../../base/input/GameHudRoot";
import inputExclusionRegistry from "../../../../base/input/InputExclusionRegistry";
import TouchControls from "../../../../base/input/TouchControls";
import type TouchControlsSettings from "../../../../base/input/TouchControlsConfig";
import {
    WORLD_FLOW_ACTION_AIM,
    WORLD_FLOW_ACTION_CYCLE_TARGET,
    WORLD_FLOW_ACTION_RESET,
} from "./WorldFlowMovementInput";

type WorldFlowMovementTouchOptions = {
    root: HTMLElement;
    interactionTarget: HTMLElement;
    router: AppInputRouter;
    settings: TouchControlsSettings;
    paneRoot?: HTMLElement | null;
};

/** Project-adapter общего dual-touch HUD; физики и route logic здесь нет. */
export class WorldFlowMovementTouchControls {
    readonly hud: GameHudRoot;
    readonly controls: TouchControls;

    private readonly _root: HTMLElement;
    private readonly _releases: Array<() => void> = [];
    private _disposed = false;

    constructor(options: WorldFlowMovementTouchOptions) {
        this._root = options.root;
        this.hud = new GameHudRoot({
            parent: options.root,
            className: "world-flow-movement-touch",
            ariaLabel: "World Flow controls (Управление маршрутом)",
        });
        if (options.paneRoot) {
            this._releases.push(inputExclusionRegistry.register(options.paneRoot));
            this._releases.push(this.hud.trackRightObstacle(options.paneRoot, {
                minViewportWidth: 680,
                maxViewportWidth: 1180,
                bottomBandHeight: 300,
                gap: 12,
            }));
        }
        this.controls = new TouchControls({
            hud: this.hud,
            router: options.router,
            interactionTarget: options.interactionTarget,
            settings: options.settings,
            sourceId: "world-flow-movement-touch",
            displayMode: "AUTO",
            allowMouseSimulation: false,
            actions: [
                {
                    id: "aim",
                    slot: "PRIMARY",
                    label: "Boost / Aim (Буст)",
                    icon: "↗",
                    holdAction: WORLD_FLOW_ACTION_AIM,
                },
                {
                    id: "target",
                    slot: "SECONDARY",
                    label: "Target (Цель)",
                    icon: "◎",
                    pressAction: WORLD_FLOW_ACTION_CYCLE_TARGET,
                },
                {
                    id: "reset",
                    slot: "UTILITY",
                    label: "Reset (Сброс)",
                    icon: "↺",
                    pressAction: WORLD_FLOW_ACTION_RESET,
                },
            ],
            onVisibilityChange: (visible) => {
                this._root.classList.toggle("world-flow-touch-visible", visible);
            },
        });
    }

    update(deltaSeconds: number, aiming: boolean, boost: number, targetLabel: string) {
        this.controls.update(deltaSeconds);
        this.controls.setActionStates({
            aim: {
                visible: true,
                enabled: true,
                active: aiming,
                progress: boost,
                label: aiming ? "Release (Старт)" : "Boost / Aim (Буст)",
                hint: aiming
                    ? "Двигайте joystick и отпустите, чтобы подтвердить маршрут"
                    : "Удерживайте, чтобы замедлить время и построить маршрут",
            },
            target: {
                visible: true,
                enabled: true,
                label: targetLabel || "Target (Цель)",
                hint: "Выбрать следующую планету или астероид",
            },
            reset: {
                visible: true,
                enabled: true,
                hint: "Вернуть героя на стартовую планету",
            },
        });
    }

    setInputEnabled(enabled: boolean) {
        this.controls.setInputEnabled(enabled);
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.controls.dispose();
        this._releases.reverse().forEach((release) => release());
        this._releases.length = 0;
        this.hud.dispose();
        this._root.classList.remove("world-flow-touch-visible");
    }
}

