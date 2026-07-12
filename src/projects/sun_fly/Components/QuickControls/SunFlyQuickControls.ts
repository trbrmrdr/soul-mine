import type { HeroCameraRuntimeMode } from "../Hero/HeroCamera";
import type { HeroFlightControlMode } from "../Hero/HeroMotionTypes";
import type { MorphMeshSurfaceDisplayMode } from "../MorphMesh/MorphMesh";
import type { SkyBoxColorMode, SkyBoxRenderType } from "../SkyBoxConfig";
import {
    CloudQuickMode,
    SunFlyFeatureRegistry,
    SunFlyFeatureSnapshot,
} from "./SunFlyFeatureRegistry";

import "./SunFlyQuickControls.scss";

type QuickPanelId = "camera" | "sky" | "cloud" | "morph" | "grass" | "effects";

const stopSceneInput = (event: Event) => event.stopPropagation();

export class SunFlyQuickControls {
    private readonly _root: HTMLDivElement;
    private readonly _toolbar: HTMLDivElement;
    private readonly _panel: HTMLDivElement;
    private readonly _unsubscribe: () => void;
    private _activePanel: QuickPanelId | null = null;
    private _lastCloudMode: Exclude<CloudQuickMode, "off"> = "clouds";

    constructor(private readonly _registry: SunFlyFeatureRegistry) {
        this._root = document.createElement("div");
        this._root.className = "sunfly-quick-controls";
        this._root.setAttribute("aria-label", "SunFly quick controls");
        this._toolbar = document.createElement("div");
        this._toolbar.className = "sunfly-quick-controls__toolbar";
        this._panel = document.createElement("div");
        this._panel.className = "sunfly-quick-controls__panel";
        this._panel.hidden = true;
        this._root.append(this._panel, this._toolbar);
        for (const eventName of ["pointerdown", "mousedown", "click", "touchstart"]) {
            this._root.addEventListener(eventName, stopSceneInput, eventName === "touchstart" ? { passive: true } : undefined);
        }
        document.body.appendChild(this._root);
        this._unsubscribe = this._registry.subscribe(() => this._render());
        this._render();
    }

    dispose() {
        this._unsubscribe();
        this._root.remove();
    }

    private _render() {
        const state = this._registry.snapshot();
        if (state.cloudMode !== "off") this._lastCloudMode = state.cloudMode;
        this._renderToolbar(state);
        this._renderPanel(state);
    }

    private _renderToolbar(state: SunFlyFeatureSnapshot) {
        const buttons = [
            { id: "camera", label: "CAM", title: "Камера героя", active: state.cameraMode !== "observer", panel: true },
            { id: "lights", label: "LGT", title: "Сценические Spot Lights", active: state.lights },
            { id: "spirit", label: "SPR", title: "The Spirit", active: state.spirit },
            { id: "sky", label: "SKY", title: "SkyBox", active: state.skyBox, panel: true },
            { id: "cloud", label: "CLD", title: "CloudField", active: state.cloudMode !== "off", panel: true },
            { id: "morph", label: "GEO", title: "MorphMesh", active: state.morphMesh, panel: true },
            { id: "grass", label: "GRS", title: "Grass", active: state.grass, panel: true },
            { id: "effects", label: "FX", title: "Post effects", active: state.effects.any, panel: true },
        ] as const;

        this._toolbar.innerHTML = "";
        buttons.forEach((item) => {
            const group = document.createElement("div");
            group.className = "sunfly-quick-controls__item";
            group.classList.toggle("is-active", item.active);
            group.classList.toggle("is-open", item.id === this._activePanel);

            const main = document.createElement("button");
            main.type = "button";
            main.className = "sunfly-quick-controls__main";
            main.textContent = item.label;
            main.title = item.title;
            main.addEventListener("click", () => {
                if ("panel" in item && item.panel) {
                    this._activePanel = this._activePanel === item.id ? null : item.id as QuickPanelId;
                    this._render();
                    return;
                }
                this._toggleSimple(item.id, state);
            });

            const power = document.createElement("button");
            power.type = "button";
            power.className = "sunfly-quick-controls__power";
            power.textContent = "⏻";
            power.title = `${item.active ? "Выключить" : "Включить"}: ${item.title}`;
            power.setAttribute("aria-pressed", item.active ? "true" : "false");
            power.addEventListener("click", () => this._toggleSimple(item.id, state));
            group.append(main, power);
            this._toolbar.appendChild(group);
        });
    }

    private _toggleSimple(id: string, state: SunFlyFeatureSnapshot) {
        if (id === "camera") this._registry.setCameraMode(state.cameraMode === "observer" ? "game" : "observer");
        if (id === "lights") this._registry.setLights(!state.lights);
        if (id === "spirit") this._registry.setSpirit(!state.spirit);
        if (id === "sky") this._registry.setSkyBoxEnabled(!state.skyBox);
        if (id === "cloud") this._registry.setCloudMode(state.cloudMode === "off" ? this._lastCloudMode : "off");
        if (id === "morph") this._registry.setMorphEnabled(!state.morphMesh);
        if (id === "grass") this._registry.setGrass(!state.grass);
        if (id === "effects") this._registry.setEffectsEnabled(!state.effects.any);
    }

    private _renderPanel(state: SunFlyFeatureSnapshot) {
        const panelId = this._activePanel;
        this._panel.hidden = panelId == null;
        this._panel.innerHTML = "";
        if (!panelId) return;

        const header = document.createElement("div");
        header.className = "sunfly-quick-controls__panel-header";
        const title = document.createElement("strong");
        title.textContent = {
            camera: "Камера",
            sky: "SkyBox",
            cloud: "CloudField",
            morph: "MorphMesh",
            grass: "Grass",
            effects: "Эффекты",
        }[panelId];
        const close = document.createElement("button");
        close.type = "button";
        close.className = "sunfly-quick-controls__close";
        close.textContent = "×";
        close.title = "Закрыть";
        close.addEventListener("click", () => {
            this._activePanel = null;
            this._render();
        });
        header.append(title, close);
        this._panel.appendChild(header);

        if (panelId === "camera") {
            this._addSegments<HeroCameraRuntimeMode>("Режим", state.cameraMode, [
                ["game", "Game"], ["debug", "Debug"], ["observer", "Off"],
            ], (value) => this._registry.setCameraMode(value));
            this._addSegments<HeroFlightControlMode>("Управление", state.flightControlMode, [
                ["CAMERA_LEVEL", "Level"], ["CAMERA_3D", "3D"], ["FREE_ORBIT", "Free"],
            ], (value) => this._registry.setFlightControlMode(value));
        }
        if (panelId === "sky") {
            this._addToggle("SkyBox", state.skyBox, (value) => this._registry.setSkyBoxEnabled(value));
            this._addSegments<SkyBoxRenderType>("Рендер", state.skyBoxType, [
                ["original", "Original"], ["star_volume", "Volume"], ["star_morph", "Morph"],
            ], (value) => this._registry.setSkyBoxType(value));
            this._addSegments<SkyBoxColorMode>("Цвет", state.skyBoxColor, [
                ["classic", "Classic"], ["mixed", "Mix"], ["spectrum", "Spectrum"],
            ], (value) => this._registry.setSkyBoxColor(value));
        }
        if (panelId === "cloud") {
            this._addSegments<CloudQuickMode>("Слой", state.cloudMode, [
                ["off", "Off"], ["sky", "Sky"], ["clouds", "Clouds"],
            ], (value) => this._registry.setCloudMode(value));
        }
        if (panelId === "morph") {
            this._addToggle("MorphMesh", state.morphMesh, (value) => this._registry.setMorphEnabled(value));
            this._addSegments<MorphMeshSurfaceDisplayMode>("Поверхность", state.morphDisplay, [
                ["hidden", "Hidden"], ["wireframe", "Wire"], ["flat", "PBR"],
            ], (value) => this._registry.setMorphDisplay(value));
        }
        if (panelId === "grass") {
            this._addToggle("Grass", state.grass, (value) => this._registry.setGrass(value));
            this._addSegments<boolean>("Распределение", state.grassDensityMap, [
                [false, "All"], [true, "Density"],
            ], (value) => this._registry.setGrassDensityMap(value));
        }
        if (panelId === "effects") {
            this._addEffectRow("Bloom", state.effects.bloom, (value) => this._registry.setEffectEnabled("bloom", value));
            this._addRange("Strength", state.effects.bloomStrength, 0, 4, 0.01, (value) => this._registry.setEffectValue("bloomStrength", value));
            this._addEffectRow("Aqua", state.effects.aqua, (value) => this._registry.setEffectEnabled("aqua", value));
            this._addEffectRow("Streak", state.effects.streak, (value) => this._registry.setEffectEnabled("streak", value));
            this._addRange("Intensity", state.effects.streakIntensity, 0, 2, 0.01, (value) => this._registry.setEffectValue("streakIntensity", value));
            this._addEffectRow("Recolor", state.effects.recolor, (value) => this._registry.setEffectEnabled("recolor", value));
            this._addRange("Fill opacity", state.effects.recolorOpacity, 0, 1, 0.01, (value) => this._registry.setEffectValue("recolorOpacity", value));
            this._addEffectRow("Glitch", state.effects.glitch, (value) => this._registry.setEffectEnabled("glitch", value));
        }
    }

    private _addToggle(label: string, value: boolean, onChange: (value: boolean) => void) {
        const row = this._makeRow(label);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sunfly-quick-controls__toggle";
        button.classList.toggle("is-active", value);
        button.textContent = value ? "ON" : "OFF";
        button.setAttribute("aria-pressed", value ? "true" : "false");
        button.addEventListener("click", () => onChange(!value));
        row.appendChild(button);
    }

    private _addEffectRow(label: string, value: boolean, onChange: (value: boolean) => void) {
        this._addToggle(label, value, onChange);
    }

    private _addSegments<T extends string | boolean>(
        label: string,
        value: T,
        options: ReadonlyArray<readonly [T, string]>,
        onChange: (value: T) => void,
    ) {
        const row = this._makeRow(label);
        const group = document.createElement("div");
        group.className = "sunfly-quick-controls__segments";
        options.forEach(([option, optionLabel]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = optionLabel;
            button.classList.toggle("is-active", option === value);
            button.setAttribute("aria-pressed", option === value ? "true" : "false");
            button.addEventListener("click", () => onChange(option));
            group.appendChild(button);
        });
        row.appendChild(group);
    }

    private _addRange(
        label: string,
        value: number,
        min: number,
        max: number,
        step: number,
        onChange: (value: number) => void,
    ) {
        const row = this._makeRow(label);
        const range = document.createElement("input");
        range.type = "range";
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        range.value = String(value);
        range.title = `${label}: ${value.toFixed(2)}`;
        range.addEventListener("change", () => onChange(Number(range.value)));
        const output = document.createElement("output");
        output.textContent = value.toFixed(2);
        range.addEventListener("input", () => { output.textContent = Number(range.value).toFixed(2); });
        row.append(range, output);
    }

    private _makeRow(label: string) {
        const row = document.createElement("div");
        row.className = "sunfly-quick-controls__row";
        const name = document.createElement("span");
        name.className = "sunfly-quick-controls__label";
        name.textContent = label;
        row.appendChild(name);
        this._panel.appendChild(row);
        return row;
    }
}
