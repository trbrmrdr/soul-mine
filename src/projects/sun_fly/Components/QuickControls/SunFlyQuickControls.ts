import type { CurvePresetName } from "../../../../base/tweakpane/MotionCurve";
import type { HeroCameraRuntimeMode } from "../Hero/HeroCamera";
import type { HeroFlightControlMode } from "../Hero/HeroMotionTypes";
import type { MorphMeshSurfaceDisplayMode } from "../MorphMesh/MorphMesh";
import type {
    SkyBoxColorMode,
    SkyBoxInterval,
    SkyBoxRenderType,
    SkyBoxStarSource,
    SkyBoxTrailPathMode,
} from "../SkyBoxConfig";
import {
    CloudQuickMode,
    SunFlyFeatureRegistry,
    SunFlyFeatureSnapshot,
} from "./SunFlyFeatureRegistry";
import {
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "./SunFlyQuickControlNavigation";

import "./SunFlyQuickControls.scss";

type QuickPanelId = "camera" | "sky" | "cloud" | "morph" | "grass" | "effects" | "debug";

const stopSceneInput = (event: Event) => event.stopPropagation();

export class SunFlyQuickControls {
    private readonly _root: HTMLDivElement;
    private readonly _toolbar: HTMLDivElement;
    private readonly _panel: HTMLDivElement;
    private readonly _unsubscribe: () => void;
    private readonly _runtimeTimer: number;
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
        this._runtimeTimer = window.setInterval(() => this._refreshSkyRuntime(), 100);
        this._render();
    }

    dispose() {
        this._unsubscribe();
        window.clearInterval(this._runtimeTimer);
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
            { id: "debug", label: "DBG", title: "Debug maps", active: state.debugMaps.enabled, panel: true },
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
        if (id === "debug") this._registry.setDebugMapsEnabled(!state.debugMaps.enabled);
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
            debug: "Debug Maps",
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
            if (state.skyBoxType !== "original") {
                const morphMode = state.skyBoxType === "star_morph";
                this._addSectionLabel("Star field");
                if (morphMode) {
                    this._addSegments<SkyBoxStarSource>("Источник", state.skyBoxStarSource, [
                        ["night_grid", "Night"], ["random", "Random"],
                    ], (value) => this._registry.setSkyBoxStarSource(value));
                }
                this._addSegments<SkyBoxColorMode>("Цвет", state.skyBoxColor, [
                    ["classic", "Classic"], ["mixed", "Mix"], ["spectrum", "Spectrum"],
                ], (value) => this._registry.setSkyBoxColor(value));
                this._addRange(
                    "Количество",
                    state.skyBoxCount,
                    64,
                    16384,
                    1,
                    (value) => this._registry.setSkyBoxCount(value),
                    undefined,
                    (value) => Math.round(value).toString(),
                );
                if (morphMode) {
                    this._addRange(
                        "Движутся",
                        state.skyBoxWarpShare,
                        0,
                        1,
                        0.01,
                        (value) => this._registry.setSkyBoxWarpShare(value, true),
                        (value) => this._registry.setSkyBoxWarpShare(value, false),
                        (value) => `${Math.round(value * 100)}%`,
                    );
                }

                this._addSectionLabel("Speed -> Warp");
                this._addSkySpeedScale(state);
                const activationMax = Math.max(
                    2.5,
                    state.skyBoxEffectSpeedRange.max * 1.2,
                    state.skyBoxBoostSpeed * 1.5,
                );
                this._addInterval(
                    "Активация",
                    state.skyBoxEffectSpeedRange,
                    0,
                    activationMax,
                    0.001,
                    (value) => this._registry.setSkyBoxEffectSpeedRange(value, true),
                    (value) => this._registry.setSkyBoxEffectSpeedRange(value, false),
                );
                this._addRange(
                    "Разгон",
                    state.skyBoxEffectRiseTime,
                    0.01,
                    8,
                    0.01,
                    (value) => this._registry.setSkyBoxEffectRiseTime(value, true),
                    (value) => this._registry.setSkyBoxEffectRiseTime(value, false),
                );
                this._addRange(
                    "Остановка",
                    state.skyBoxEffectFallTime,
                    0.01,
                    8,
                    0.01,
                    (value) => this._registry.setSkyBoxEffectFallTime(value, true),
                    (value) => this._registry.setSkyBoxEffectFallTime(value, false),
                );
                this._addSegments<CurvePresetName>("Плавность", state.skyBoxEffectCurvePreset, [
                    ["ease_in_out", "Ease"], ["ease_out", "Out"], ["linear", "Linear"], ["custom", "Custom"],
                ], (value) => this._registry.setSkyBoxEffectCurvePreset(value));
                this._addAction("Пределы", "Fit Hero", () => this._registry.fitSkyBoxActivationToHero());

                this._addSectionLabel("Trail");
                if (morphMode) {
                    this._addSegments<SkyBoxTrailPathMode>("Траектория", state.skyBoxTrailPathMode, [
                        ["straight", "Straight"], ["history", "History"], ["flow", "Flow"],
                    ], (value) => this._registry.setSkyBoxTrailPathMode(value));
                }
                this._addRange(
                    "Длина max",
                    state.skyBoxTrailLengthMax,
                    0,
                    500,
                    1,
                    (value) => this._registry.setSkyBoxTrailLengthMax(value, true),
                    (value) => this._registry.setSkyBoxTrailLengthMax(value, false),
                );
                this._addRange(
                    "Толщина",
                    state.skyBoxStreakWidth,
                    0.2,
                    5,
                    0.01,
                    (value) => this._registry.setSkyBoxStreakWidth(value, true),
                    (value) => this._registry.setSkyBoxStreakWidth(value, false),
                );
                this._addRange(
                    "Свечение звезды",
                    state.skyBoxGlow,
                    0,
                    4,
                    0.01,
                    (value) => this._registry.setSkyBoxGlow(value, true),
                    (value) => this._registry.setSkyBoxGlow(value, false),
                );
                if (morphMode && state.skyBoxTrailPathMode !== "straight") {
                    this._addRange(
                        "Память пути",
                        state.skyBoxHistoryTime,
                        0.1,
                        4,
                        0.01,
                        (value) => this._registry.setSkyBoxHistoryTime(value, true),
                        (value) => this._registry.setSkyBoxHistoryTime(value, false),
                    );
                }
                if (morphMode && state.skyBoxTrailPathMode === "flow") {
                    this._addInterval(
                        "Wave amplitude",
                        state.skyBoxWaveAmplitudeRange,
                        0,
                        0.2,
                        0.001,
                        (value) => this._registry.setSkyBoxWaveAmplitudeRange(value, true),
                        (value) => this._registry.setSkyBoxWaveAmplitudeRange(value, false),
                        (value) => `${Math.round(value * 100)}%`,
                    );
                }

                this._addSectionLabel("Post FX");
                this._addEffectRow("Bloom", state.effects.bloom, (value) => this._registry.setEffectEnabled("bloom", value));
                this._addRange("Bloom strength", state.effects.bloomStrength, 0, 4, 0.01, (value) => this._registry.setEffectValue("bloomStrength", value));
            }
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
            this._addToggle("Grass", state.grass, (value) => this._registry.setGrass(value), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassEnabled,
            });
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
        if (panelId === "debug") {
            this._addToggle("Панель", state.debugMaps.enabled, (value) => this._registry.setDebugMapsEnabled(value));
            this._addSectionLabel("Карты");
            this._addToggle("World / Morph", state.debugMaps.world, (value) => this._registry.setDebugWorldMap(value));
            this._addToggle("Grass density", state.debugMaps.grass, (value) => this._registry.setDebugGrassMap(value));
            this._addToggle(
                "Cloud state",
                state.debugMaps.cloud,
                (value) => this._registry.setDebugCloudMap(value),
                {
                    disabled: !state.debugMaps.cloudAvailable,
                    title: state.debugMaps.cloudAvailable ? "" : "CloudField выключен",
                },
            );
            this._addToggle("Hero camera", state.debugMaps.heroCamera, (value) => this._registry.setDebugHeroCameraMap(value));
            this._addSectionLabel("Обновление");
            this._addRange(
                "Размер",
                state.debugMaps.size,
                112,
                320,
                1,
                (value) => this._registry.setDebugMapSize(value),
                undefined,
                (value) => `${Math.round(value)} px`,
            );
            this._addRange(
                "World map Hz",
                state.debugMaps.updateHz,
                1,
                20,
                1,
                (value) => this._registry.setDebugMapUpdateHz(value),
                undefined,
                (value) => `${Math.round(value)} Hz`,
            );
        }
    }

    private _addToggle(
        label: string,
        value: boolean,
        onChange: (value: boolean) => void,
        options: {
            disabled?: boolean;
            title?: string;
            settingsTarget?: SunFlyQuickControlTargetId;
        } = {},
    ) {
        const row = this._makeRow(label, options.settingsTarget);
        row.classList.toggle("is-disabled", options.disabled === true);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sunfly-quick-controls__toggle";
        button.classList.toggle("is-active", value);
        button.textContent = value ? "ON" : "OFF";
        button.setAttribute("aria-pressed", value ? "true" : "false");
        button.disabled = options.disabled === true;
        if (options.title) button.title = options.title;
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
        onInput?: (value: number) => void,
        format: (value: number) => string = (next) => next.toFixed(2),
    ) {
        const row = this._makeRow(label);
        const range = document.createElement("input");
        range.type = "range";
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        range.value = String(value);
        range.title = `${label}: ${format(value)}`;
        range.addEventListener("change", () => onChange(Number(range.value)));
        const output = document.createElement("output");
        output.textContent = format(value);
        range.addEventListener("input", () => {
            const next = Number(range.value);
            output.textContent = format(next);
            range.title = `${label}: ${format(next)}`;
            onInput?.(next);
        });
        row.append(range, output);
    }

    private _addInterval(
        label: string,
        value: SkyBoxInterval,
        min: number,
        max: number,
        step: number,
        onChange: (value: SkyBoxInterval) => void,
        onInput?: (value: SkyBoxInterval) => void,
        format: (value: number) => string = (next) => next.toFixed(2),
    ) {
        const row = this._makeRow(label);
        row.classList.add("sunfly-quick-controls__row--interval");
        const control = document.createElement("div");
        control.className = "sunfly-quick-controls__interval";
        const rail = document.createElement("span");
        rail.className = "sunfly-quick-controls__interval-rail";
        const fill = document.createElement("span");
        fill.className = "sunfly-quick-controls__interval-fill";
        rail.appendChild(fill);
        const low = document.createElement("input");
        const high = document.createElement("input");
        [low, high].forEach((input) => {
            input.type = "range";
            input.min = String(min);
            input.max = String(max);
            input.step = String(step);
        });
        low.className = "is-low";
        high.className = "is-high";
        low.value = String(value.min);
        high.value = String(value.max);
        const output = document.createElement("output");
        const sync = (source: "low" | "high", commit: boolean, notify = true) => {
            let nextMin = Number(low.value);
            let nextMax = Number(high.value);
            if (source === "low" && nextMin > nextMax) nextMin = nextMax;
            if (source === "high" && nextMax < nextMin) nextMax = nextMin;
            low.value = String(nextMin);
            high.value = String(nextMax);
            const span = Math.max(0.000001, max - min);
            const lowPercent = (nextMin - min) / span * 100;
            const highPercent = (nextMax - min) / span * 100;
            fill.style.left = `${lowPercent}%`;
            fill.style.width = `${Math.max(0, highPercent - lowPercent)}%`;
            output.textContent = `${format(nextMin)}–${format(nextMax)}`;
            const next = { min: nextMin, max: nextMax };
            if (notify) {
                if (commit) onChange(next);
                else onInput?.(next);
            }
        };
        low.addEventListener("input", () => sync("low", false));
        high.addEventListener("input", () => sync("high", false));
        low.addEventListener("change", () => sync("low", true));
        high.addEventListener("change", () => sync("high", true));
        control.append(rail, low, high);
        row.append(control, output);
        sync("low", false, false);
    }

    private _addSkySpeedScale(state: SunFlyFeatureSnapshot) {
        const row = this._makeRow("Скорость");
        row.classList.add("sunfly-quick-controls__row--speed");
        const scale = document.createElement("div");
        scale.className = "sunfly-quick-controls__speed-scale";
        scale.dataset.skySpeedScale = "true";
        const activation = document.createElement("span");
        activation.className = "sunfly-quick-controls__speed-activation";
        activation.dataset.role = "activation";
        const cruise = document.createElement("span");
        cruise.className = "sunfly-quick-controls__speed-marker is-cruise";
        cruise.dataset.role = "cruise";
        const boost = document.createElement("span");
        boost.className = "sunfly-quick-controls__speed-marker is-boost";
        boost.dataset.role = "boost";
        const current = document.createElement("span");
        current.className = "sunfly-quick-controls__speed-marker is-current";
        current.dataset.role = "current";
        scale.append(activation, cruise, boost, current);
        const output = document.createElement("output");
        output.dataset.role = "speed-output";
        row.append(scale, output);
        this._syncSkySpeedScale(row, state);
    }

    private _syncSkySpeedScale(root: Element, state: SunFlyFeatureSnapshot) {
        const max = Math.max(
            0.1,
            state.skyBoxEffectSpeedRange.max * 1.15,
            state.skyBoxBoostSpeed * 1.15,
            state.skyBoxCurrentSpeed * 1.15,
        );
        const percent = (value: number) => `${Math.max(0, Math.min(100, value / max * 100))}%`;
        const activation = root.querySelector<HTMLElement>("[data-role='activation']");
        const activationStart = state.skyBoxEffectSpeedRange.min / max * 100;
        const activationEnd = state.skyBoxEffectSpeedRange.max / max * 100;
        if (activation) {
            activation.style.left = `${activationStart}%`;
            activation.style.width = `${Math.max(0, activationEnd - activationStart)}%`;
        }
        const cruise = root.querySelector<HTMLElement>("[data-role='cruise']");
        const boost = root.querySelector<HTMLElement>("[data-role='boost']");
        const current = root.querySelector<HTMLElement>("[data-role='current']");
        if (cruise) cruise.style.left = percent(state.skyBoxCruiseSpeed);
        if (boost) boost.style.left = percent(state.skyBoxBoostSpeed);
        if (current) current.style.left = percent(state.skyBoxCurrentSpeed);
        const output = root.querySelector<HTMLOutputElement>("[data-role='speed-output']");
        if (output) {
            output.textContent = `v ${state.skyBoxCurrentSpeed.toFixed(2)} · c ${state.skyBoxCruiseSpeed.toFixed(2)} · b ${state.skyBoxBoostSpeed.toFixed(2)} · ${Math.round(state.skyBoxEffect * 100)}%`;
        }
    }

    private _refreshSkyRuntime() {
        if (this._activePanel !== "sky") return;
        const speedRow = this._panel.querySelector(".sunfly-quick-controls__row--speed");
        if (!speedRow) return;
        this._syncSkySpeedScale(speedRow, this._registry.snapshot());
    }

    private _addSectionLabel(label: string) {
        const section = document.createElement("div");
        section.className = "sunfly-quick-controls__section";
        section.textContent = label;
        this._panel.appendChild(section);
    }

    private _addAction(label: string, command: string, onClick: () => void) {
        const row = this._makeRow(label);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sunfly-quick-controls__action";
        button.textContent = command;
        button.addEventListener("click", onClick);
        row.appendChild(button);
    }

    private _makeRow(label: string, settingsTarget?: SunFlyQuickControlTargetId) {
        const row = document.createElement("div");
        row.className = "sunfly-quick-controls__row";
        const name = document.createElement("span");
        name.className = "sunfly-quick-controls__label";
        name.textContent = label;
        if (settingsTarget) {
            name.classList.add("is-settings-link");
            name.dataset.settingsTarget = settingsTarget;
            name.tabIndex = 0;
            name.setAttribute("role", "link");
            name.setAttribute("aria-label", `${label}: открыть настройку в TwinPeek`);
            name.title = "Клик: открыть настройку. Правый клик: свернуть остальные группы и открыть только эту.";
            name.addEventListener("click", (event) => {
                if (event.detail > 1) return;
                this._registry.revealQuickControlTarget(settingsTarget, "reveal");
            });
            name.addEventListener("contextmenu", (event) => {
                event.preventDefault();
                event.stopPropagation();
                this._registry.revealQuickControlTarget(settingsTarget, "focus");
            });
            name.addEventListener("keydown", (event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                this._registry.revealQuickControlTarget(
                    settingsTarget,
                    event.shiftKey ? "focus" : "reveal",
                );
            });
        }
        row.appendChild(name);
        this._panel.appendChild(row);
        return row;
    }
}
