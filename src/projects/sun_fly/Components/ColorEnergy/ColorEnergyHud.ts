import type GameHudRoot from "../../../../base/input/GameHudRoot";
import type { ColorEnergySnapshot } from "./ColorEnergyTypes";

import "./ColorEnergyHud.scss";

const PIP_COUNT = 10;

export class ColorEnergyHud {
    private _root: HTMLDivElement | null = null;
    private _state: HTMLSpanElement | null = null;
    private _value: HTMLSpanElement | null = null;
    private readonly _pips: HTMLSpanElement[] = [];
    private _releaseMount: (() => void) | null = null;
    private _releaseTouchObstacle: (() => void) | null = null;
    private _lastVisible: boolean | null = null;
    private _lastState = "";
    private _lastEnergy = -1;
    private _lastCapacity = -1;
    private _lastChargeMille = -1;
    private _lastColorR = -1;
    private _lastColorG = -1;
    private _lastColorB = -1;
    private _lastFilled = -1;
    private _lastBoostGateEnabled: boolean | null = null;
    private _lastBoostReady: boolean | null = null;

    constructor(hud: GameHudRoot) {
        if (typeof document === "undefined") return;
        const root = document.createElement("div");
        root.className = "sunfly-color-energy-hud";
        root.setAttribute("role", "status");
        root.setAttribute("aria-label", "Color energy (Энергия цвета)");
        root.innerHTML = `
            <div class="sunfly-color-energy-hud__row">
                <span class="sunfly-color-energy-hud__state">AMBIENT</span>
                <span class="sunfly-color-energy-hud__value">0 / 100</span>
            </div>
            <div class="sunfly-color-energy-hud__track" aria-hidden="true">
                <div class="sunfly-color-energy-hud__fill"></div>
            </div>
            <div class="sunfly-color-energy-hud__pips" aria-hidden="true"></div>
        `;
        const pipsRoot = root.querySelector<HTMLDivElement>(".sunfly-color-energy-hud__pips");
        for (let i = 0; i < PIP_COUNT; i++) {
            const pip = document.createElement("span");
            pip.className = "sunfly-color-energy-hud__pip";
            pipsRoot?.appendChild(pip);
            this._pips.push(pip);
        }
        this._state = root.querySelector<HTMLSpanElement>(".sunfly-color-energy-hud__state");
        this._value = root.querySelector<HTMLSpanElement>(".sunfly-color-energy-hud__value");
        this._releaseMount = hud.mount("energy-status", root);
        this._releaseTouchObstacle = hud.trackTouchObstacle(root, { gap: 8, blocksInput: true });
        this._root = root;
    }

    update(snapshot: ColorEnergySnapshot, visible: boolean) {
        const root = this._root;
        if (!root) return;
        if (visible !== this._lastVisible) {
            this._lastVisible = visible;
            root.hidden = !visible;
        }
        if (!visible) return;

        const k = Math.max(0, Math.min(1, snapshot.chargeK));
        const chargeMille = Math.round(k * 1000);
        const energy = Math.round(snapshot.energy);
        const capacity = Math.round(snapshot.capacity);
        const colorR = Math.round(Math.max(0, Math.min(1, snapshot.colorR)) * 255);
        const colorG = Math.round(Math.max(0, Math.min(1, snapshot.colorG)) * 255);
        const colorB = Math.round(Math.max(0, Math.min(1, snapshot.colorB)) * 255);
        const filled = Math.round(chargeMille * PIP_COUNT / 1000);
        const chargeChanged = chargeMille !== this._lastChargeMille;
        const colorChanged = colorR !== this._lastColorR
            || colorG !== this._lastColorG
            || colorB !== this._lastColorB;
        const boostGateChanged = snapshot.boostGateEnabled !== this._lastBoostGateEnabled;
        const boostReadyChanged = snapshot.boostReady !== this._lastBoostReady;
        const stateChanged = snapshot.state !== this._lastState
            || boostGateChanged
            || boostReadyChanged;

        if (chargeChanged) {
            this._lastChargeMille = chargeMille;
            root.style.setProperty("--energy-k", String(chargeMille / 1000));
            root.classList.toggle("is-full", chargeMille >= 999);
        }
        if (colorChanged) {
            this._lastColorR = colorR;
            this._lastColorG = colorG;
            this._lastColorB = colorB;
            root.style.setProperty("--energy-color", `rgb(${colorR}, ${colorG}, ${colorB})`);
        }
        if (stateChanged) {
            this._lastState = snapshot.state;
            this._lastBoostGateEnabled = snapshot.boostGateEnabled;
            this._lastBoostReady = snapshot.boostReady;
            if (this._state) {
                const state = snapshot.state === "running" ? "COLLECTING" : snapshot.state.toUpperCase();
                this._state.textContent = snapshot.boostGateEnabled && snapshot.boostReady
                    ? `${state} · BOOST READY`
                    : state;
            }
        }
        if ((energy !== this._lastEnergy || capacity !== this._lastCapacity) && this._value) {
            this._lastEnergy = energy;
            this._lastCapacity = capacity;
            this._value.textContent = `${energy} / ${capacity}`;
        }
        if (filled !== this._lastFilled) {
            this._lastFilled = filled;
            for (let i = 0; i < this._pips.length; i++) {
                this._pips[i].classList.toggle("is-filled", i < filled);
            }
        }
        if (chargeChanged || boostGateChanged) {
            const percent = Math.round(chargeMille / 10);
            root.title = snapshot.boostGateEnabled
                ? `Color Energy ${percent}% · Boost costs stored energy`
                : `Color Energy ${percent}% · Boost gate is off`;
        }
    }

    dispose() {
        this._releaseTouchObstacle?.();
        this._releaseTouchObstacle = null;
        this._releaseMount?.();
        this._releaseMount = null;
        this._root?.remove();
        this._root = null;
        this._state = null;
        this._value = null;
        this._pips.length = 0;
    }
}
