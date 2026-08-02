import type { FieldControllerMode, HeroFlightControlMode } from "../Hero/HeroMotionTypes";
import { HERO_POSE_HEADING_MODE_CONTROL } from "../Hero/HeroMotionGuiMeta";
import type {
    CloudFieldColorResponse,
    CloudFieldVolumePalette,
} from "../CloudField/CloudFieldConfig";
import {
    CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS,
    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS,
} from "../CloudField/CloudFieldGuiMeta";
import { heroSpiritUsesStylizedFlow } from "../HeroSpirit/HeroSpiritConfig";
import type {
    HeroSpiritAmount,
    HeroSpiritMode,
    HeroSpiritMotionSyncMode,
    HeroSpiritTrajectoryMode,
    HeroSpiritTrailSolverMode,
} from "../HeroSpirit/HeroSpiritConfig";
import { HERO_SPIRIT_GUI } from "../HeroSpirit/HeroSpiritGuiMeta";
import type { IslandFieldIslandType } from "../IslandField/IslandFieldConfig";
import {
    ISLAND_FIELD_GENERATION_INFO,
    ISLAND_FIELD_ISLAND_TYPE_OPTIONS,
    ISLAND_FIELD_ROOT_INFO,
} from "../IslandField/IslandFieldGuiMeta";
import {
    GRASS_DENSITY_MAP_INFO,
    GRASS_GROUND_MASK_INFO,
    GRASS_ISLAND_SURFACE_INFO,
    GRASS_QUICK_FIELDS,
} from "../Grass/GrassGuiMeta";
import { WORLD_VISUAL_LAB_TREE_ISLAND_INFO } from "../WorldVisualLab/WorldVisualLabGuiMeta";
import type {
    MorphMeshQuickDisplayMode,
    MorphMeshQuickHeightMode,
    MorphMeshQuickMaterialMode,
} from "../MorphMesh/MorphMesh";
import {
    MORPH_MESH_TERRAIN_THEMES,
    type MorphMeshTerrainTheme,
} from "../MorphMesh/MorphMeshTerrainCatalog";
import type { DebugMapDockActive, DebugMapDockMode } from "../DebugMap/DebugMapDock";
import {
    DEBUG_MAP_ZOOM_MAX,
    DEBUG_MAP_ZOOM_MIN,
    type DebugMapFollowTarget,
} from "../DebugMap/DebugMapViewport";
import type {
    SkyBoxColorMode,
    SkyBoxInterval,
    SkyBoxRenderType,
    SkyBoxStarSource,
    SkyBoxStarVisualMode,
    SkyBoxTrailPathMode,
} from "../SkyBoxConfig";
import type { ChunkLayerId } from "../WorldField/ChunkLayerControl";
import { formatChunkWindow } from "../WorldField/ChunkWindowGui";
import type {
    WorldWindParticlePresentation,
    WorldWindParticleRenderStyle,
    WorldWindParticleShape,
    WorldWindParticleSizeSpace,
    WorldWindRegionId,
    WorldWindVisualizationQuality,
} from "../WorldWind/WorldWindConfig";
import { WORLD_WIND_CONTROL_LIMITS } from "../WorldWind/WorldWindGuiMeta";
import {
    CloudQuickMode,
    CloudQuickSkyTimeMode,
    SunFlyFeatureRegistry,
    SunFlyFeatureSnapshot,
    SunFlyQuickCameraMode,
} from "./SunFlyFeatureRegistry";
import {
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "./SunFlyQuickControlNavigation";
import GameHudRoot from "../../../../base/input/GameHudRoot";

import "./SunFlyQuickControls.scss";

export type QuickPanelId = "camera" | "map" | "physics" | "lights" | "spirit" | "sky" | "cloud" | "wind" | "morph" | "islands" | "grass" | "trees" | "chunks" | "effects" | "debug";
export type SunFlyQuickControlsOptions = {
    /** Ограничивает проекцию существующими панелями, не создавая второй Quick UI. */
    panels?: readonly QuickPanelId[];
};
type QuickMasterState = "off" | "mixed" | "on";

const QUICK_SECTION_STATE_KEY = "sunfly.quick-control.sections.v1";
const QUICK_SECTION_AUTO_OPEN_MAX = 9;
const QUICK_PANEL_LONG_PRESS_MS = 480;
const QUICK_PANEL_LONG_PRESS_MOVE_PX = 9;

/**
 * Активный режим камеры показываем цветом иконки/кода кнопки CAM. Код «CAM»
 * остаётся стабильным (§3 SUNFLY_QUICK_CONTROLS_RULES); состояние — цветом (§3.1).
 * Активное управление героем в development-view переопределяет цвет на magenta.
 */
const SUNFLY_CAMERA_MODE_COLOR: Record<SunFlyQuickCameraMode, string> = {
    game: "#36d66b",
    observe: "#55bfe8",
    off: "#9aa0a8",
};
const SUNFLY_CAMERA_HERO_CONTROL_COLOR = "#c34bff";
const SUNFLY_CAMERA_MODE_TITLE: Record<SunFlyQuickCameraMode, string> = {
    game: "Game — игровая камера, управляем героем",
    observe: "Observer — Development Camera следует за героем",
    off: "Off — свободная Development Camera",
};
type QuickToggleDefinition = {
    label: string;
    value: boolean;
    onChange: (value: boolean) => void;
    settingsTarget?: SunFlyQuickControlTargetId;
    disabled?: boolean;
    title?: string;
};

const stopSceneInput = (event: Event) => event.stopPropagation();
const infoDescription = (
    items: ReadonlyArray<{ name: string; desc?: string }>,
    name: string,
) => items.find(item => item.name === name)?.desc;

export class SunFlyQuickControls {
    private readonly _root: HTMLDivElement;
    private readonly _toolbar: HTMLDivElement;
    private readonly _panel: HTMLDivElement;
    private readonly _releaseMount: () => void;
    private readonly _releaseTouchObstacle: () => void;
    private readonly _unsubscribe: () => void;
    private readonly _visiblePanels: ReadonlySet<QuickPanelId> | null;
    private _activePanel: QuickPanelId | null = null;
    private _activeChunkLayer: ChunkLayerId = "grass";
    private _lastCloudMode: Exclude<CloudQuickMode, "off"> = "clouds";
    private readonly _sectionOpenState = new Map<string, boolean>();
    private _liveFrame = 0;
    private _pendingLiveApply: (() => void) | null = null;
    private readonly _onDocumentPointerDown = (event: PointerEvent) => {
        const activePanel = this._activePanel;
        if (activePanel == null) return;
        const target = event.target;
        if (target instanceof Node) {
            if (this._panel.contains(target)) return;
            const targetElement = target instanceof Element ? target : target.parentElement;
            const trigger = targetElement?.closest<HTMLElement>(".sunfly-quick-controls__item") ?? null;
            // Любой Quick-trigger остаётся смонтирован до своего click/contextmenu.
            // Активный считается внутренней областью, а другой сам переключит
            // открытую панель в `_bindToolbarButton`.
            if (trigger && this._toolbar.contains(trigger)) return;
        }
        // Keep the original pointer target mounted. Rebuilding the toolbar during
        // capture would cancel the following click/contextmenu/long-press on a
        // different trigger. Canvas and TwinPeek receive the same pointer event.
        this._closePanel();
    };

    constructor(
        private readonly _registry: SunFlyFeatureRegistry,
        hud: GameHudRoot,
        quickOptions: SunFlyQuickControlsOptions = {},
    ) {
        this._visiblePanels = quickOptions.panels?.length
            ? new Set(quickOptions.panels)
            : null;
        this._restoreSectionOpenState();
        this._root = document.createElement("div");
        this._root.className = "sunfly-quick-controls";
        this._root.setAttribute("aria-label", "SunFly quick controls");
        this._toolbar = document.createElement("div");
        this._toolbar.className = "sunfly-quick-controls__toolbar";
        this._panel = document.createElement("div");
        this._panel.className = "sunfly-quick-controls__panel";
        this._panel.id = "sunfly-quick-controls-panel";
        this._panel.setAttribute("role", "dialog");
        this._panel.hidden = true;
        this._root.append(this._panel, this._toolbar);
        for (const eventName of ["pointerdown", "mousedown", "click", "touchstart"]) {
            this._root.addEventListener(eventName, stopSceneInput, eventName === "touchstart" ? { passive: true } : undefined);
        }
        this._panel.addEventListener("wheel", stopSceneInput, { passive: true });
        this._releaseMount = hud.mount("quick-controls", this._root);
        this._releaseTouchObstacle = hud.trackTouchObstacle(this._root, {
            gap: 10,
            blocksInput: true,
        });
        document.addEventListener("pointerdown", this._onDocumentPointerDown, true);
        this._unsubscribe = this._registry.subscribe(() => this._render());
        this._render();
    }

    get element() {
        return this._root;
    }

    dispose() {
        document.removeEventListener("pointerdown", this._onDocumentPointerDown, true);
        this._unsubscribe();
        if (this._liveFrame) window.cancelAnimationFrame(this._liveFrame);
        this._releaseTouchObstacle();
        this._releaseMount();
    }

    private _render() {
        const state = this._registry.snapshot();
        if (state.cloudMode !== "off") this._lastCloudMode = state.cloudMode;
        this._renderToolbar(state);
        this._renderPanel(state);
    }

    private _renderToolbar(state: SunFlyFeatureSnapshot) {
        const buttons = [
            { id: "camera", icon: "◉", label: "CAM", title: "Hero Camera (Камера героя)" },
            { id: "map", icon: "⊞", label: "MAP", title: "World Map Editor (Режим карты мира: клик — карта⇄игра с перелётом камеры)" },
            { id: "physics", icon: "Φ", label: "PHY", title: "World Physics (Физика мира)" },
            { id: "lights", icon: "☀", label: "LGT", title: "Scene & Hero Lights (Свет сцены и героя)" },
            { id: "spirit", icon: "✦", label: "SPR", title: "The Spirit (Дух)" },
            { id: "sky", icon: "☆", label: "SKY", title: "SkyBox (Небо)" },
            { id: "cloud", icon: "☁", label: "CLD", title: "CloudField (Облачное поле)" },
            { id: "wind", icon: "≋", label: "WND", title: "World Wind (Объёмный ветер)" },
            { id: "morph", icon: "◇", label: "GEO", title: "MorphMesh (Поверхность мира)" },
            { id: "islands", icon: "◈", label: "ISL", title: "IslandField (Летающие острова)" },
            { id: "grass", icon: "⌇", label: "GRS", title: "Grass (Трава)" },
            { id: "trees", icon: "♣", label: "TRE", title: "Trees (Деревья)" },
            { id: "chunks", icon: "▦", label: "CHK", title: "Chunk Layers (Чанковые слои)" },
            { id: "effects", icon: "✧", label: "FX", title: "Post Effects (Постобработка)" },
            { id: "debug", icon: "⌖", label: "DBG", title: "Debug Maps (Отладочные карты)" },
        ] as const;

        this._toolbar.innerHTML = "";
        if (this._visiblePanels?.has("map") ?? true) {
            const placementGroup = document.createElement("div");
            placementGroup.className = "sunfly-quick-controls__item";
            placementGroup.dataset.quickAction = "hero-placement";
            placementGroup.classList.toggle("is-active", state.heroPlacement.active);
            placementGroup.classList.toggle("is-unavailable", !state.heroPlacement.available);
            const placementButton = document.createElement("button");
            placementButton.type = "button";
            placementButton.className = "sunfly-quick-controls__main";
            placementButton.disabled = !state.heroPlacement.available;
            placementButton.title = state.heroPlacement.available
                ? "Move Hero in World · XYZ scene / canonical XYZ Map"
                : "Move Hero in World is unavailable";
            placementButton.setAttribute("aria-label", placementButton.title);
            placementButton.setAttribute(
                "aria-pressed",
                state.heroPlacement.active ? "true" : "false",
            );
            const placementIcon = document.createElement("span");
            placementIcon.className = "sunfly-quick-controls__main-icon";
            placementIcon.setAttribute("aria-hidden", "true");
            placementIcon.textContent = "⌖";
            const placementCode = document.createElement("span");
            placementCode.className = "sunfly-quick-controls__main-code";
            placementCode.setAttribute("aria-hidden", "true");
            placementCode.textContent = "HERO";
            placementButton.append(placementIcon, placementCode);
            placementButton.addEventListener("click", () => {
                this._registry.setHeroPlacementEnabled(!state.heroPlacement.active);
            });
            placementGroup.appendChild(placementButton);
            this._toolbar.appendChild(placementGroup);
        }
        buttons
            .filter((item) => this._visiblePanels?.has(item.id) ?? true)
            .forEach((item) => {
                const masterState = this._getPanelMasterState(item.id, state);
                const group = document.createElement("div");
                group.className = "sunfly-quick-controls__item";
                group.dataset.panelId = item.id;
                group.classList.toggle("is-active", masterState === "on");
                group.classList.toggle("is-mixed", masterState === "mixed");
                group.classList.toggle("is-open", item.id === this._activePanel);

                const main = document.createElement("button");
                main.type = "button";
                main.className = "sunfly-quick-controls__main";
                const stateLabel = masterState === "off"
                    ? "Off (Выключено)"
                    : masterState === "mixed"
                        ? "Mixed (Частично включено)"
                        : "On (Включено)";
                main.title = `${item.title}\nClick: On/Off · Right click or hold: Settings`;
                main.setAttribute("aria-label", `${item.title}. ${stateLabel}. Click: On/Off. Right click, Shift+Enter or hold: Settings.`);
                main.setAttribute("aria-pressed", masterState === "mixed" ? "mixed" : masterState === "on" ? "true" : "false");
                main.setAttribute("aria-haspopup", "dialog");
                main.setAttribute("aria-controls", this._panel.id);
                main.setAttribute("aria-expanded", item.id === this._activePanel ? "true" : "false");
                const icon = document.createElement("span");
                icon.className = "sunfly-quick-controls__main-icon";
                icon.setAttribute("aria-hidden", "true");
                icon.textContent = item.icon;
                const code = document.createElement("span");
                code.className = "sunfly-quick-controls__main-code";
                code.setAttribute("aria-hidden", "true");
                code.textContent = item.label;
                if (item.id === "camera") {
                    // Код «CAM» стабилен; режим показываем цветом иконки+кода,
                    // а активное управление героем — акцентным magenta.
                    group.dataset.cameraMode = state.cameraMode;
                    const camColor = state.cameraHeroControl
                        ? SUNFLY_CAMERA_HERO_CONTROL_COLOR
                        : SUNFLY_CAMERA_MODE_COLOR[state.cameraMode];
                    const inputLabel = state.cameraActorInput.active ? "Character" : "Camera";
                    icon.style.color = camColor;
                    code.style.color = camColor;
                    group.dataset.cameraInput = state.cameraActorInput.active ? "character" : "camera";
                    group.classList.toggle("is-unavailable", !state.cameraAvailability.available);
                    main.setAttribute("aria-disabled", String(!state.cameraAvailability.available));
                    main.title = state.cameraAvailability.available
                        ? `${SUNFLY_CAMERA_MODE_TITLE[state.cameraMode]}\nInput: ${inputLabel} · ${state.cameraActorInput.hotkeyLabel}\nClick: On/Off · Right click or hold: все режимы`
                        : `${state.cameraAvailability.reason}\nRight click or hold: Camera status`;
                    main.setAttribute(
                        "aria-label",
                        state.cameraAvailability.available
                            ? `${SUNFLY_CAMERA_MODE_TITLE[state.cameraMode]}. Input: ${inputLabel}. Hotkey: ${state.cameraActorInput.hotkeyLabel}.`
                            : state.cameraAvailability.reason,
                    );
                }
                main.append(icon, code);
                this._bindToolbarButton(main, item.id, state);
                group.append(main);
                this._toolbar.appendChild(group);
            });
    }

    private _bindToolbarButton(
        button: HTMLButtonElement,
        panelId: QuickPanelId,
        state: SunFlyFeatureSnapshot,
    ) {
        let holdTimer = 0;
        let holdTriggered = false;
        let pointerId: number | null = null;
        let startX = 0;
        let startY = 0;

        const cancelHold = () => {
            if (holdTimer) window.clearTimeout(holdTimer);
            holdTimer = 0;
            pointerId = null;
        };

        button.addEventListener("pointerdown", (event) => {
            if (!event.isPrimary || event.button !== 0) return;
            cancelHold();
            holdTriggered = false;
            pointerId = event.pointerId;
            startX = event.clientX;
            startY = event.clientY;
            holdTimer = window.setTimeout(() => {
                holdTimer = 0;
                holdTriggered = true;
                this._openPanel(panelId);
            }, QUICK_PANEL_LONG_PRESS_MS);
        });
        button.addEventListener("pointermove", (event) => {
            if (event.pointerId !== pointerId) return;
            const distance = Math.hypot(event.clientX - startX, event.clientY - startY);
            if (distance > QUICK_PANEL_LONG_PRESS_MOVE_PX) cancelHold();
        });
        button.addEventListener("pointerup", cancelHold);
        button.addEventListener("pointercancel", cancelHold);
        button.addEventListener("pointerleave", cancelHold);
        button.addEventListener("click", (event) => {
            if (holdTriggered) {
                holdTriggered = false;
                event.preventDefault();
                return;
            }
            if (this._activePanel != null && this._activePanel !== panelId) {
                this._openPanel(panelId);
                return;
            }
            this._toggleSimple(panelId, state);
        });
        button.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            cancelHold();
            this._openPanel(panelId);
        });
        button.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" || !event.shiftKey) return;
            event.preventDefault();
            cancelHold();
            this._openPanel(panelId);
        });
    }

    private _openPanel(panelId: QuickPanelId) {
        if (this._activePanel === panelId) return;
        this._activePanel = panelId;
        this._toolbar.querySelectorAll<HTMLElement>(".sunfly-quick-controls__item").forEach((item) => {
            const isOpen = item.dataset.panelId === panelId;
            item.classList.toggle("is-open", isOpen);
            item.querySelector<HTMLButtonElement>(".sunfly-quick-controls__main")
                ?.setAttribute("aria-expanded", isOpen ? "true" : "false");
        });
        this._renderPanel(this._registry.snapshot());
    }

    private _closePanel() {
        if (this._activePanel == null) return;
        this._activePanel = null;
        this._panel.hidden = true;
        this._panel.innerHTML = "";
        this._toolbar.querySelectorAll<HTMLElement>(".sunfly-quick-controls__item").forEach((item) => {
            item.classList.remove("is-open");
            item.querySelector<HTMLButtonElement>(".sunfly-quick-controls__main")
                ?.setAttribute("aria-expanded", "false");
        });
    }

    private _toggleSimple(id: string, state: SunFlyFeatureSnapshot) {
        if (id === "camera" && state.cameraAvailability.available) {
            this._registry.setCameraMode(state.cameraMode === "off" ? "game" : "off");
        }
        if (id === "map") this._registry.setMapEditorEnabled(!state.mapEditor.enabled);
        if (id === "physics") this._registry.setWorldPhysicsEnabled(!state.physics.enabled);
        if (id === "lights") this._registry.setLights(!state.lights);
        if (id === "spirit") this._registry.setSpirit(!state.spirit);
        if (id === "sky") this._registry.setSkyBoxEnabled(!state.skyBox);
        if (id === "cloud") this._registry.setCloudMode(state.cloudMode === "off" ? this._lastCloudMode : "off");
        if (id === "wind") this._registry.setWindEnabled(!state.wind.enabled);
        if (id === "morph") this._registry.setMorphEnabled(!state.morphMesh);
        if (id === "islands") this._registry.setIslandEnabled(!state.islands.enabled);
        if (id === "grass") this._registry.setGrass(!state.grass);
        if (id === "trees") this._registry.setTrees({ enabled: !state.trees.enabled });
        if (id === "chunks") {
            const layer = state.chunks[this._activeChunkLayer];
            this._registry.setChunkLayerEnabled(this._activeChunkLayer, !layer.enabled);
        }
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
            camera: "Camera (Камера)",
            physics: "World Physics (Физика мира)",
            lights: "Lights (Свет)",
            spirit: "The Spirit (Дух)",
            sky: "SkyBox (Небо)",
            cloud: "CloudField (Облачное поле)",
            wind: "World Wind (Объёмный ветер)",
            morph: "MorphMesh (Поверхность мира)",
            islands: "IslandField (Летающие острова)",
            grass: "Grass (Трава)",
            trees: "Trees (Деревья)",
            chunks: "Chunk Layers (Чанковые слои)",
            effects: "Effects (Эффекты)",
            debug: "Debug Maps (Отладочные карты)",
        }[panelId];
        this._panel.setAttribute("aria-label", title.textContent ?? panelId);
        const masterState = this._getPanelMasterState(panelId, state);
        const master = document.createElement("button");
        master.type = "button";
        master.className = "sunfly-quick-controls__panel-master";
        master.classList.toggle("is-active", masterState === "on");
        master.classList.toggle("is-mixed", masterState === "mixed");
        master.textContent = "⏻";
        master.title = masterState === "off" ? "Enable (Включить)" : "Disable (Выключить)";
        if (panelId === "camera" && !state.cameraAvailability.available) {
            master.disabled = true;
            master.title = state.cameraAvailability.reason;
        }
        master.setAttribute("aria-label", `${master.title}: ${title.textContent}`);
        master.setAttribute("aria-pressed", masterState === "mixed" ? "mixed" : masterState === "on" ? "true" : "false");
        master.addEventListener("click", () => this._toggleSimple(panelId, state));
        const panelTarget = this._getPanelSettingsTarget(panelId);
        const close = document.createElement("button");
        close.type = "button";
        close.className = "sunfly-quick-controls__close";
        close.textContent = "×";
        close.title = "Close (Закрыть)";
        close.addEventListener("click", () => this._closePanel());
        header.append(title, master);
        const settings = panelTarget
            ? this._createSettingsButton(title.textContent ?? panelId, panelTarget)
            : document.createElement("span");
        settings.classList.add("sunfly-quick-controls__panel-settings");
        header.append(settings);
        header.append(close);
        this._panel.appendChild(header);

        if (panelId === "camera") {
            this._addSegments<SunFlyQuickCameraMode>("View", state.cameraMode, [
                ["game", "Game"], ["observe", "Observer"], ["off", "Off"],
            ], (value) => this._registry.setCameraMode(value), SUNFLY_QUICK_CONTROL_TARGETS.cameraPanel,
            !state.cameraAvailability.available, state.cameraAvailability.reason);
            this._addSegments<"camera" | "character">(
                `Input · ${state.cameraActorInput.hotkeyLabel}`,
                state.cameraActorInput.active ? "character" : "camera",
                [["camera", "Camera"], ["character", "Character"]],
                (value) => this._registry.setCameraActorInput(value === "character"),
                undefined,
                !state.cameraActorInput.available || state.cameraActorInput.locked,
                state.cameraActorInput.reason || "Runtime-only input owner; camera view and follow do not change",
            );
            this._addToggleRow("Debug Display", [
                {
                    label: "GPU Preview",
                    value: state.debugMaps.heroCamera,
                    onChange: (value) => this._registry.setDebugHeroCameraMap(value),
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cameraPreview,
                },
                {
                    label: "World",
                    value: state.cameraWorldDebug,
                    onChange: (value) => this._registry.setCameraWorldDebug(value),
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cameraWorldDebug,
                },
            ]);
            this._addSegments<HeroFlightControlMode>("Управление", state.flightControlMode, [
                ["CAMERA_LEVEL", "Level"], ["CAMERA_3D", "3D"], ["FREE_ORBIT", "Free"],
            ], (value) => this._registry.setFlightControlMode(value), SUNFLY_QUICK_CONTROL_TARGETS.flightControlMode);
            this._addToggle(
                HERO_POSE_HEADING_MODE_CONTROL.quickLabel,
                state.poseHeadingMode === "MOTION_SYNC",
                (enabled) => this._registry.setPoseHeadingMode(enabled ? "MOTION_SYNC" : "INTENT"),
                {
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.poseHeadingMode,
                    title: HERO_POSE_HEADING_MODE_CONTROL.title,
                },
            );
            this._addSectionLabel("Auto Motion");
            this._addToggleGrid([
                { label: "Автодвижение", value: state.autoMotion.enabled, onChange: (value) => this._registry.setAutoMotion({ enabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionEnabled },
                { label: "Вперёд", value: state.autoMotion.forward, onChange: (value) => this._registry.setAutoMotion({ forward: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionForward },
                { label: "Сценарий", value: state.autoMotion.sequence, onChange: (value) => this._registry.setAutoMotion({ sequence: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionSequence },
                { label: "Вертикаль", value: state.autoMotion.vertical, onChange: (value) => this._registry.setAutoMotion({ vertical: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionVertical },
                { label: "Прыжок", value: state.autoMotion.jump, onChange: (value) => this._registry.setAutoMotion({ jump: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionJump },
                { label: "Двойной", value: state.autoMotion.doubleJump, onChange: (value) => this._registry.setAutoMotion({ doubleJump: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionDoubleJump },
                { label: "Падение / Dive", value: state.autoMotion.dive, onChange: (value) => this._registry.setAutoMotion({ dive: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionDive },
                { label: "Горизонталь", value: state.autoMotion.horizontal, onChange: (value) => this._registry.setAutoMotion({ horizontal: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.autoMotionHorizontal },
            ]);
        }
        if (panelId === "map") {
            this._addSectionLabel("World Map Editor");
            this._addToggle(
                "Режим карты",
                state.mapEditor.enabled,
                (enabled) => this._registry.setMapEditorEnabled(enabled),
                {
                    disabled: !state.mapEditor.available,
                    title: "Вход — анимированный перелёт камеры в сохранённую позу карты; выход возвращает игровую камеру. Поза карты сохраняется между сессиями. Полные настройки: Visual World → Map.",
                },
            );
            this._addSectionLabel("Overlay Stack (Dock → 3D-карта)");
            const overlayTabs: Array<readonly [string, string]> = [
                ["off", "Off"],
                ...state.debugMaps.maps
                    .filter((map) => (
                        map.worldMapOverlayCompatible
                        && map.enabled
                        && map.available
                    ))
                    .map((map) => [map.id, map.shortTitle] as const),
            ];
            this._addSegments<string>(
                "Оверлей",
                state.mapEditor.overlayEnabled ? state.debugMaps.active : "off",
                overlayTabs,
                (value) => this._registry.setMapDockOverlay(
                    value === "off" ? null : (value as DebugMapDockActive),
                ),
                undefined,
                !state.mapEditor.available,
                "Проекция выбранной Debug-карты Dock полупрозрачным слоем на 3D-карту (работает в режиме карты).",
                true,
            );
        }
        if (panelId === "physics") {
            this._addSegments<FieldControllerMode>(
                "Отклик поля",
                state.physics.controller,
                [["ARCADE_FLOW", "Surface Arcade"], ["COLLIDER_ONLY", "Collider Only"]],
                (value) => {
                    if (value !== "NEAR_FIELD") this._registry.setFieldControllerMode(value);
                },
                SUNFLY_QUICK_CONTROL_TARGETS.fieldController,
            );
        }
        if (panelId === "lights") {
            this._addSectionLabel("Lights");
            this._addToggleGrid([
                { label: "Scene Spot", value: state.sceneLights, onChange: (value) => this._registry.setSceneLights(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.sceneLights },
                { label: "Ambient", value: state.ambientLight, onChange: (value) => this._registry.setAmbientLight(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.ambientLight },
                { label: "Hero Local Legacy", value: state.heroLocalLight, onChange: (value) => this._registry.setHeroLocalLight(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.heroLocalLight },
            ]);
        }
        if (panelId === "spirit") {
            const spirit = state.spiritSettings;
            this._addSegments<HeroSpiritMode>(
                HERO_SPIRIT_GUI.root.mode.label,
                spirit.mode,
                [["legacy", "Legacy"], ["surface_dissolve", "Surface"]],
                (value) => this._registry.setSpiritConfig({ mode: value }),
                SUNFLY_QUICK_CONTROL_TARGETS.spiritMode,
            );
            if (spirit.mode === "surface_dissolve") {
                this._addSectionLabel("Flow (Поток)");
                this._addSegments<HeroSpiritTrailSolverMode>(
                    HERO_SPIRIT_GUI.trailSolver.mode.label,
                    spirit.trailSolverMode,
                    [["legacy", "Legacy"], ["spirit", "Spirit"], ["volume_flow", "Volume"]],
                    (value) => this._registry.setSpiritConfig({ trail_solver_mode: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailSolverMode,
                );
                this._addSegments<HeroSpiritMotionSyncMode>(
                    HERO_SPIRIT_GUI.motionSync.mode.label,
                    spirit.motionSyncMode,
                    [["stylized", "Local"], ["stylized_world", "Style World"], ["world_locked", "Direct World"]],
                    (value) => this._registry.setSpiritConfig({ motion_sync_mode: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.spiritMotionSyncMode,
                );
                if (heroSpiritUsesStylizedFlow(spirit.motionSyncMode)) {
                    this._addSegments<HeroSpiritTrajectoryMode>(
                        HERO_SPIRIT_GUI.surfaceFlow.trajectory.label,
                        spirit.surfaceTrajectory,
                        [["soft", "Мягкая"], ["balanced", "Баланс"], ["physical", "Физика"]],
                        (value) => this._registry.setSpiritConfig({ surface_trajectory: value }),
                        SUNFLY_QUICK_CONTROL_TARGETS.spiritSurfaceTrajectory,
                    );
                }
            }

            this._addSectionLabel("Activation (Активация)");
            const speedRange = HERO_SPIRIT_GUI.activation.speedRange;
            this._addInterval(
                speedRange.label,
                spirit.activationSpeedRange,
                speedRange.min,
                speedRange.max,
                speedRange.step,
                (value) => this._registry.setSpiritConfig({
                    activation_mode: "flight_speed",
                    activation_speed_range: value,
                }),
                (value) => this._registry.setSpiritConfig({
                    activation_mode: "flight_speed",
                    activation_speed_range: value,
                }, false),
                (value) => value.toFixed(2),
                SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationSpeedRange,
            );

            this._addSectionLabel("Particles (Частицы)");
            this._addSelect<HeroSpiritAmount>(
                "Particle amount (GPU-пул)",
                spirit.simulatorAmount,
                [
                    ["4k", "4k"], ["8k", "8k"], ["16k", "16k"], ["32k", "32k"],
                    ["65k", "65k"], ["131k", "131k"], ["252k", "252k"], ["524k", "524k"],
                    ["1m", "1m"], ["2m", "2m"], ["4m", "4m"],
                ],
                (value) => this._registry.setSpiritConfig({ simulator_amount: value }),
                false,
                SUNFLY_QUICK_CONTROL_TARGETS.spiritSimulatorAmount,
            );
            const emissionRate = HERO_SPIRIT_GUI.generator.emissionRate;
            this._addRange(
                emissionRate.label,
                spirit.emissionRate,
                emissionRate.min,
                emissionRate.max,
                emissionRate.step,
                (value) => this._registry.setSpiritConfig({ emission_rate: value }),
                (value) => this._registry.setSpiritConfig({ emission_rate: value }, false),
                (value) => value.toFixed(2),
                SUNFLY_QUICK_CONTROL_TARGETS.spiritEmissionRate,
            );

            this._addSectionLabel("Post (Постобработка)");
            this._addToggleGrid([
                {
                    label: HERO_SPIRIT_GUI.post.fxaa.label,
                    value: spirit.postFxaa,
                    onChange: (value) => this._registry.setSpiritConfig({ post_fxaa: value }),
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.spiritPostFxaa,
                },
                {
                    label: HERO_SPIRIT_GUI.post.motionBlur.label,
                    value: spirit.postMotionBlur,
                    onChange: (value) => this._registry.setSpiritConfig({ post_motion_blur: value }),
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.spiritPostMotionBlur,
                },
            ]);
        }
        if (panelId === "sky") {
            this._addSegments<SkyBoxRenderType>("Рендер", state.skyBoxType, [
                ["original", "Original"], ["star_volume", "Volume"], ["star_morph", "Morph"],
            ], (value) => this._registry.setSkyBoxType(value), SUNFLY_QUICK_CONTROL_TARGETS.skyType);
            if (state.skyBoxType !== "original") {
                const morphMode = state.skyBoxType === "star_morph";
                this._addSectionLabel("Stars");
                this._addSegments<SkyBoxStarVisualMode>("Профиль", state.skyBoxStarVisualMode, [
                    ["classic", "Classic"], ["points_laser", "Laser"],
                ], (value) => this._registry.setSkyBoxStarVisualMode(value), SUNFLY_QUICK_CONTROL_TARGETS.skyStarProfile);
                if (morphMode) {
                    this._addSegments<SkyBoxStarSource>("Источник", state.skyBoxStarSource, [
                        ["night_grid", "Night"], ["random", "Random"],
                    ], (value) => this._registry.setSkyBoxStarSource(value), SUNFLY_QUICK_CONTROL_TARGETS.skyStarSource);
                }
                this._addSegments<SkyBoxColorMode>("Цвет", state.skyBoxColor, [
                    ["classic", "Classic"], ["mixed", "Mix"], ["spectrum", "Spectrum"],
                ], (value) => this._registry.setSkyBoxColor(value), SUNFLY_QUICK_CONTROL_TARGETS.skyColor);
                this._addRange(
                    "Количество",
                    state.skyBoxCount,
                    64,
                    16384,
                    1,
                    (value) => this._registry.setSkyBoxCount(value),
                    (value) => this._registry.setSkyBoxCount(value, false),
                    (value) => Math.round(value).toString(),
                    SUNFLY_QUICK_CONTROL_TARGETS.skyCount,
                );
                this._addRange(
                    "Движутся",
                    state.skyBoxWarpShare,
                    0,
                    1,
                    0.01,
                    (value) => this._registry.setSkyBoxWarpShare(value, true),
                    (value) => this._registry.setSkyBoxWarpShare(value, false),
                    (value) => `${Math.round(value * 100)}%`,
                    SUNFLY_QUICK_CONTROL_TARGETS.skyWarpShare,
                );

                this._addSectionLabel("Motion / Trail");
                this._addInterval(
                    "Активация",
                    state.skyBoxEffectSpeedRange,
                    0,
                    20,
                    0.001,
                    (value) => this._registry.setSkyBoxEffectSpeedRange(value, true),
                    (value) => this._registry.setSkyBoxEffectSpeedRange(value, false),
                    (value) => value.toFixed(2),
                    SUNFLY_QUICK_CONTROL_TARGETS.skyEffectSpeed,
                );
                if (morphMode) {
                    this._addSegments<SkyBoxTrailPathMode>("Траектория", state.skyBoxTrailPathMode, [
                        ["straight", "Straight"], ["history", "History"], ["flow", "Flow"],
                    ], (value) => this._registry.setSkyBoxTrailPathMode(value), SUNFLY_QUICK_CONTROL_TARGETS.skyTrailPath);
                }
                this._addRange(
                    "Длина max",
                    state.skyBoxTrailLengthMax,
                    0,
                    500,
                    1,
                    (value) => this._registry.setSkyBoxTrailLengthMax(value, true),
                    (value) => this._registry.setSkyBoxTrailLengthMax(value, false),
                    (value) => Math.round(value).toString(),
                    SUNFLY_QUICK_CONTROL_TARGETS.skyTrailLength,
                );
                this._addRange(
                    "Толщина",
                    state.skyBoxStreakWidth,
                    0.2,
                    5,
                    0.01,
                    (value) => this._registry.setSkyBoxStreakWidth(value, true),
                    (value) => this._registry.setSkyBoxStreakWidth(value, false),
                    (value) => value.toFixed(2),
                    SUNFLY_QUICK_CONTROL_TARGETS.skyStreakWidth,
                );
                this._addRange(
                    "Свечение звезды",
                    state.skyBoxGlow,
                    0,
                    4,
                    0.01,
                    (value) => this._registry.setSkyBoxGlow(value, true),
                    (value) => this._registry.setSkyBoxGlow(value, false),
                    (value) => value.toFixed(2),
                    SUNFLY_QUICK_CONTROL_TARGETS.skyGlow,
                );
            }
        }
        if (panelId === "cloud") {
            this._addSegments<CloudQuickMode>("Слой", state.cloudMode, [
                ["off", "Off"], ["sky", "Sky"], ["clouds", "Clouds"],
            ], (value) => this._registry.setCloudMode(value), SUNFLY_QUICK_CONTROL_TARGETS.cloudLayer);
            this._addSectionLabel("Cloud shape");
            this._addRange("Open Sky", state.cloudSettings.openSky, 0, 1, 0.001,
                (value) => this._registry.setCloudAppearance({ screen_open_sky: value }),
                (value) => this._registry.setCloudAppearance({ screen_open_sky: value }, false),
                (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.cloudOpenSky);
            this._addRange("Coverage", state.cloudSettings.coverage, 0, 1, 0.001,
                (value) => this._registry.setCloudAppearance({ coverage: value }),
                (value) => this._registry.setCloudAppearance({ coverage: value }, false),
                (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.cloudCoverage);
            const volumeGeometryControls = CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.world;
            this._addRange("Height", state.cloudSettings.height,
                volumeGeometryControls.height.min,
                volumeGeometryControls.height.max,
                volumeGeometryControls.height.step,
                (value) => this._registry.setCloudAppearance({ height: value }),
                (value) => this._registry.setCloudAppearance({ height: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.cloudHeight);
            this._addRange("Altitude", state.cloudSettings.altitude,
                volumeGeometryControls.altitude.min,
                volumeGeometryControls.altitude.max,
                volumeGeometryControls.altitude.step,
                (value) => this._registry.setCloudAppearance({ altitude: value }),
                (value) => this._registry.setCloudAppearance({ altitude: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.cloudAltitude);
            this._addRange("Haze", state.cloudSettings.haze,
                CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.haze.min,
                CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.haze.max,
                CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.haze.step,
                (value) => this._registry.setCloudAppearance({ screen_fog: value }),
                (value) => this._registry.setCloudAppearance({ screen_fog: value }, false),
                (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.cloudHaze);
            this._addSectionLabel("Cloud volume model");
            this._addToggle(
                "Experimental volume",
                state.cloudSettings.volumeAppearance.experimentalEnabled,
                (value) => this._registry.setCloudVolumeAppearance({ experimental_enabled: value }),
                {
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeAppearance,
                    title: "Experimental volume shader. OFF restores the stable screen-pass bounds and haze.",
                },
            );
            if (state.cloudSettings.volumeAppearance.experimentalEnabled) {
                const volumeAppearance = state.cloudSettings.volumeAppearance;
                this._addRange("Underside light", volumeAppearance.undersideLift,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideLift.min,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideLift.max,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideLift.step,
                    (value) => this._registry.setCloudVolumeAppearance({ underside_lift: value }),
                    (value) => this._registry.setCloudVolumeAppearance({ underside_lift: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideLift);
                this._addRange("Underside density", volumeAppearance.undersideDensity,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideDensity.min,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideDensity.max,
                    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideDensity.step,
                    (value) => this._registry.setCloudVolumeAppearance({ underside_density: value }),
                    (value) => this._registry.setCloudVolumeAppearance({ underside_density: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideDensity);
            }
            const volumeAppearance = state.cloudSettings.volumeAppearance;
            this._addSectionLabel("Cloud palette");
            this._addSegments<CloudFieldColorResponse>("Color response", volumeAppearance.colorResponse, [
                ["legacy_tint", "Legacy tint"], ["true_palette", "True palette"],
            ], (value) => this._registry.setCloudColorAppearance({ color_response: value }), SUNFLY_QUICK_CONTROL_TARGETS.cloudColorResponse);
            this._addCloudVolumePalette(
                "Day S / B / L", volumeAppearance.day,
                (key, value) => this._registry.setCloudColorAppearance({ day: { [key]: value } }),
                (key, value) => this._registry.setCloudColorAppearance({ day: { [key]: value } }, false),
                { shadow: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayShadow, body: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayBody, light: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayLight },
            );
            this._addCloudVolumePalette(
                "Night S / B / L", volumeAppearance.night,
                (key, value) => this._registry.setCloudColorAppearance({ night: { [key]: value } }),
                (key, value) => this._registry.setCloudColorAppearance({ night: { [key]: value } }, false),
                { shadow: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightShadow, body: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightBody, light: SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightLight },
            );
            this._addSectionLabel("Day / night");
            this._addSegments<CloudQuickSkyTimeMode>("Небо", state.cloudSettings.skyTimeMode, [
                ["day", "Day"], ["cycle", "Cycle"], ["night", "Night"],
            ], (value) => this._registry.setCloudSkyTimeMode(value), SUNFLY_QUICK_CONTROL_TARGETS.cloudSkyTimeMode);
            this._addRange("Cycle seconds", state.cloudSettings.cycleSeconds, 10, 1200, 1,
                (value) => this._registry.setCloudCycleSeconds(value),
                (value) => this._registry.setCloudCycleSeconds(value, false),
                (value) => `${Math.round(value)} s`, SUNFLY_QUICK_CONTROL_TARGETS.cloudCycleSeconds);
        }
        if (panelId === "wind") {
            this._addRange(
                "Direction (Направление)",
                state.wind.direction,
                -180,
                180,
                1,
                (value) => this._registry.setWindConfig({ direction: value }),
                (value) => this._registry.setWindConfig({ direction: value }, false),
                (value) => `${Math.round(value)}°`,
                SUNFLY_QUICK_CONTROL_TARGETS.windDirection,
            );
            this._addRange(
                "Speed (Скорость)",
                state.wind.speed,
                0,
                20,
                0.01,
                (value) => this._registry.setWindConfig({ speed: value }),
                (value) => this._registry.setWindConfig({ speed: value }, false),
                (value) => value.toFixed(2),
                SUNFLY_QUICK_CONTROL_TARGETS.windSpeed,
            );
            this._addRange(
                "Gust (Порывы)",
                state.wind.gustAmount,
                0,
                3,
                0.01,
                (value) => this._registry.setWindConfig({ gustAmount: value }),
                (value) => this._registry.setWindConfig({ gustAmount: value }, false),
                (value) => value.toFixed(2),
                SUNFLY_QUICK_CONTROL_TARGETS.windGustAmount,
            );
            this._addCollapsibleSection("wind-height-layers", "Height Layers (Высотные слои)", () => {
                this._addToggle(
                    "Ground / Air / Cloud (Земля / Воздух / Облака)",
                    state.wind.verticalProfilesEnabled,
                    (value) => this._registry.setWindConfig({ verticalProfilesEnabled: value }),
                    { settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windVerticalProfilesEnabled },
                );
                if (!state.wind.verticalProfilesEnabled) return;
                this._addRange(
                    "Ground speed (Скорость у земли)",
                    state.wind.verticalProfileSpeed.surface,
                    0,
                    4,
                    0.01,
                    (value) => this._registry.setWindConfig({ verticalSurfaceSpeed: value }),
                    (value) => this._registry.setWindConfig({ verticalSurfaceSpeed: value }, false),
                    (value) => `${value.toFixed(2)}×`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windVerticalSurfaceSpeed,
                );
                this._addRange(
                    "Air speed (Скорость воздуха)",
                    state.wind.verticalProfileSpeed.air,
                    0,
                    4,
                    0.01,
                    (value) => this._registry.setWindConfig({ verticalAirSpeed: value }),
                    (value) => this._registry.setWindConfig({ verticalAirSpeed: value }, false),
                    (value) => `${value.toFixed(2)}×`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windVerticalAirSpeed,
                );
                this._addRange(
                    "Cloud speed (Скорость в облаках)",
                    state.wind.verticalProfileSpeed.cloud,
                    0,
                    4,
                    0.01,
                    (value) => this._registry.setWindConfig({ verticalCloudSpeed: value }),
                    (value) => this._registry.setWindConfig({ verticalCloudSpeed: value }, false),
                    (value) => `${value.toFixed(2)}×`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windVerticalCloudSpeed,
                );
            });
            this._addCollapsibleSection("wind-region-grid", "Region Grid (Объёмные регионы)", () => {
                if (state.wind.visualLayoutMode !== "world_regions_v1") {
                    this._addRuntimeValue(
                        "Layout status (Статус)",
                        "Legacy Slab · Migration",
                        "Legacy layout в Quick доступен только для чтения; миграция выполняется в canonical World Wind settings.",
                    );
                    return;
                }

                this._addSegments<WorldWindRegionId>(
                    "Selected (Выбранный регион)",
                    state.wind.regionSelected,
                    [["ground", "Ground"], ["mid", "Mid"], ["sky", "Sky"]],
                    (value) => this._registry.setWindConfig({ regionSelected: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windRegionSelected,
                );
                this._addToggle(
                    "Show all regions (Показывать все)",
                    state.wind.regionShowAll,
                    (value) => this._registry.setWindConfig({ regionShowAll: value }),
                    { settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windRegionShowAll },
                );

                const residencyLimits = WORLD_WIND_CONTROL_LIMITS.region_grid.residency;
                this._addRange(
                    "Near window (Ближнее окно)",
                    state.wind.regionResidency.near,
                    residencyLimits.near_window.min,
                    residencyLimits.near_window.max,
                    residencyLimits.near_window.step,
                    (value) => this._registry.setWindConfig({ regionNearWindow: value }),
                    (value) => this._registry.setWindConfig({ regionNearWindow: value }, false),
                    (value) => `${Math.round(value)}³`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windRegionNearWindow,
                );
                this._addRange(
                    "Mid window (Среднее окно)",
                    state.wind.regionResidency.mid,
                    residencyLimits.mid_window.min,
                    residencyLimits.mid_window.max,
                    residencyLimits.mid_window.step,
                    (value) => this._registry.setWindConfig({ regionMidWindow: value }),
                    (value) => this._registry.setWindConfig({ regionMidWindow: value }, false),
                    (value) => `${Math.round(value)}³`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windRegionMidWindow,
                );
                this._addRange(
                    "Far window (Дальнее окно)",
                    state.wind.regionResidency.far,
                    residencyLimits.far_window.min,
                    residencyLimits.far_window.max,
                    residencyLimits.far_window.step,
                    (value) => this._registry.setWindConfig({ regionFarWindow: value }),
                    (value) => this._registry.setWindConfig({ regionFarWindow: value }, false),
                    (value) => `${Math.round(value)}³`,
                    SUNFLY_QUICK_CONTROL_TARGETS.windRegionFarWindow,
                );
            });
            this._addCollapsibleSection("wind-particles", "Wind Particles (Частицы ветра)", () => {
                this._addToggle(
                    "Wind Particles (Частицы ветра)",
                    state.wind.visualEnabled,
                    (value) => this._registry.setWindConfig({ visualizationEnabled: value }),
                    { settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windVisualEnabled },
                );
                this._addSegments<WorldWindParticlePresentation>(
                    "Presentation (Представление)",
                    state.wind.visualPresentation,
                    [["tracers", "Tracers"], ["density", "Density"], ["hybrid", "Hybrid"]],
                    (value) => this._registry.setWindConfig({ visualizationPresentation: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualPresentation,
                );
                this._addSegments<WorldWindParticleRenderStyle>(
                    "Render style (Стиль)",
                    state.wind.visualRenderStyle,
                    [["classic", "Classic"], ["lit_orbs", "Lit Orbs"]],
                    (value) => this._registry.setWindConfig({ visualizationRenderStyle: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualRenderStyle,
                );
                if (state.wind.visualPresentation === "tracers"
                    && state.wind.visualRenderStyle === "classic") {
                    this._addSegments<WorldWindParticleShape>(
                        "Shape (Форма)",
                        state.wind.visualShape,
                        [["points", "Points"], ["triangles", "Triangles"], ["streaks", "Streaks Legacy"]],
                        (value) => this._registry.setWindConfig({ visualizationShape: value }),
                        SUNFLY_QUICK_CONTROL_TARGETS.windVisualShape,
                    );
                }
                if (state.wind.visualPresentation === "hybrid"
                    || (state.wind.visualPresentation === "tracers"
                        && state.wind.visualRenderStyle === "classic"
                        && state.wind.visualShape === "streaks")) {
                    this._addRange("Streak length (Длина следа)", state.wind.visualStreakLength, 0, 20, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationStreakLength: value }),
                        (value) => this._registry.setWindConfig({ visualizationStreakLength: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualLength);
                }
                this._addSegments<WorldWindVisualizationQuality>(
                    "Quality (Качество)",
                    state.wind.visualQuality,
                    [["low", "Low"], ["balanced", "Balanced"], ["high", "High"], ["custom", "Custom"]],
                    (value) => this._registry.setWindConfig({ visualizationQuality: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualQuality,
                );
                this._addRange("Total pool cap (Общий лимит)", state.wind.visualCount, 16, 16384, 1,
                    (value) => this._registry.setWindConfig({ visualizationCount: value }), undefined,
                    (value) => `${Math.round(value)}`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualCount,
                    state.wind.visualQuality !== "custom");
                this._addRange("Particles / chunk (Частиц на чанк)", state.wind.visualParticlesPerChunk, 1, 512, 1,
                    (value) => this._registry.setWindConfig({ visualizationParticlesPerChunk: value }), undefined,
                    (value) => `${Math.round(value)}`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualParticlesPerChunk);
                this._addSegments<WorldWindParticleSizeSpace>(
                    "Size space (Пространство размера)",
                    state.wind.visualSizeSpace,
                    [["world", "World"], ["screen", "Screen Legacy"]],
                    (value) => this._registry.setWindConfig({ visualizationSizeSpace: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualSizeSpace,
                );
                if (state.wind.visualSizeSpace === "world") {
                    const worldSize = WORLD_WIND_CONTROL_LIMITS.visualization.world_size;
                    this._addRange("World size (Размер в мире)", state.wind.visualWorldSize, worldSize.min, worldSize.max, worldSize.step,
                        (value) => this._registry.setWindConfig({ visualizationWorldSize: value }),
                        (value) => this._registry.setWindConfig({ visualizationWorldSize: value }, false),
                        (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.windVisualWorldSize);
                } else {
                    this._addRange("Size, px (Размер)", state.wind.visualSize, 0.05, 20, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationSize: value }),
                        (value) => this._registry.setWindConfig({ visualizationSize: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualSize);
                }
                if (state.wind.visualPresentation === "tracers") {
                    this._addRange("Size variation (Разброс размера)", state.wind.visualSizeVariation, 0, 1, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationSizeVariation: value }),
                        (value) => this._registry.setWindConfig({ visualizationSizeVariation: value }, false),
                        (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualSizeVariation);
                }
                this._addRange("Density concentration (Концентрация)", state.wind.visualDensityResponse, 0, 4, 0.01,
                    (value) => this._registry.setWindConfig({ visualizationDensity: value }),
                    (value) => this._registry.setWindConfig({ visualizationDensity: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualDensity);
                this._addRange("Layer color mix (Цвет слоёв)", state.wind.visualLayerColorMix, 0, 1, 0.01,
                    (value) => this._registry.setWindConfig({ visualizationLayerColorMix: value }),
                    (value) => this._registry.setWindConfig({ visualizationLayerColorMix: value }, false),
                    (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualLayerColorMix);
                if (state.wind.visualRenderStyle === "lit_orbs") {
                    this._addRange("Orb light (Свет орбов)", state.wind.visualOrbLight, 0, 2, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationOrbLight: value }),
                        (value) => this._registry.setWindConfig({ visualizationOrbLight: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualOrbLight);
                    this._addRange("Orb rim (Контур орбов)", state.wind.visualOrbRim, 0, 1, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationOrbRim: value }),
                        (value) => this._registry.setWindConfig({ visualizationOrbRim: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualOrbRim);
                    this._addRange("Orb emission (Эмиссия)", state.wind.visualOrbEmission, 0, 3, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationOrbEmission: value }),
                        (value) => this._registry.setWindConfig({ visualizationOrbEmission: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualOrbEmission);
                }
                if (state.wind.visualPresentation === "hybrid") {
                    this._addRange("Indicator share (Доля индикаторов)", state.wind.visualIndicatorShare, 0, 1, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationIndicatorShare: value }),
                        (value) => this._registry.setWindConfig({ visualizationIndicatorShare: value }, false),
                        (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualIndicatorShare);
                    this._addRange("Indicator threshold (Порог индикаторов)", state.wind.visualIndicatorThreshold, 0, 0.99, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationIndicatorThreshold: value }),
                        (value) => this._registry.setWindConfig({ visualizationIndicatorThreshold: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualIndicatorThreshold);
                }
                if (state.wind.visualPresentation === "tracers") {
                    this._addRange("Lifetime min (Жизнь min)", state.wind.visualLifetime.min, 0.1, 30, 0.05,
                        (value) => this._registry.setWindConfig({ visualizationLifetimeRange: { min: Math.min(value, state.wind.visualLifetime.max), max: state.wind.visualLifetime.max } }),
                        (value) => this._registry.setWindConfig({ visualizationLifetimeRange: { min: Math.min(value, state.wind.visualLifetime.max), max: state.wind.visualLifetime.max } }, false),
                        (value) => `${value.toFixed(2)} s`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualLifetimeMin);
                    this._addRange("Lifetime max (Жизнь max)", state.wind.visualLifetime.max, 0.1, 30, 0.05,
                        (value) => this._registry.setWindConfig({ visualizationLifetimeRange: { min: state.wind.visualLifetime.min, max: Math.max(value, state.wind.visualLifetime.min) } }),
                        (value) => this._registry.setWindConfig({ visualizationLifetimeRange: { min: state.wind.visualLifetime.min, max: Math.max(value, state.wind.visualLifetime.min) } }, false),
                        (value) => `${value.toFixed(2)} s`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualLifetimeMax);
                    this._addRange("Spawn spread (Разнос рождения)", state.wind.visualSpawnSpread, 0, 1, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationSpawnSpread: value }),
                        (value) => this._registry.setWindConfig({ visualizationSpawnSpread: value }, false),
                        (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.windVisualSpawnSpread);
                    this._addRange("Motion scale (Ход по потоку)", state.wind.visualMotionScale, 0, 4, 0.01,
                        (value) => this._registry.setWindConfig({ visualizationMotionScale: value }),
                        (value) => this._registry.setWindConfig({ visualizationMotionScale: value }, false),
                        (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualMotionScale);
                }
                this._addRange("Opacity (Прозрачность)", state.wind.visualOpacity, 0, 1, 0.01,
                    (value) => this._registry.setWindConfig({ visualizationOpacity: value }),
                    (value) => this._registry.setWindConfig({ visualizationOpacity: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windVisualOpacity);
                // Focus Anchor (Hero/Camera) больше не управляет production Region Grid
                // residency (её выбирает canonical Production Focus от Hero) и убран из
                // Quick. Legacy-only anchor остаётся в Chunks · Wind → Legacy Slab.
                this._addColor("Low wind (Слабый ветер)", state.wind.visualColorLow,
                    (value) => this._registry.setWindConfig({ visualizationColorLow: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualColorLow,
                    (value) => this._registry.setWindConfig({ visualizationColorLow: value }, false));
                this._addColor("High wind (Сильный ветер)", state.wind.visualColorHigh,
                    (value) => this._registry.setWindConfig({ visualizationColorHigh: value }),
                    SUNFLY_QUICK_CONTROL_TARGETS.windVisualColorHigh,
                    (value) => this._registry.setWindConfig({ visualizationColorHigh: value }, false));
            });
            this._addCollapsibleSection("wind-debug", "Debug views", () => {
                this._addToggleGrid([
                    { label: "Scene vectors", value: state.wind.debugScene, onChange: (value) => this._registry.setWindDebugScene(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugScene },
                    { label: "Map density", value: state.wind.debugMapDensity, onChange: (value) => this._registry.setWindDebugMapDensity(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapDensity },
                    { label: "Map vectors", value: state.wind.debugMapVectors, onChange: (value) => this._registry.setWindDebugMapVectors(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapVectors },
                    { label: "Flow markers", value: state.wind.debugMapFlowEnabled, onChange: (value) => this._registry.setWindConfig({ debugMapFlowEnabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapFlowEnabled },
                ]);
                const flowSpeed = WORLD_WIND_CONTROL_LIMITS.debug.map_flow_speed;
                this._addRange("Flow marker speed", state.wind.debugMapFlowSpeed, flowSpeed.min, flowSpeed.max, flowSpeed.step,
                    (value) => this._registry.setWindConfig({ debugMapFlowSpeed: value }),
                    (value) => this._registry.setWindConfig({ debugMapFlowSpeed: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapFlowSpeed,
                    !state.wind.debugMapFlowEnabled);
                this._addRange("Density points", state.wind.debugDensityPoints, 1, 16, 1,
                    (value) => this._registry.setWindConfig({ debugDensityPoints: value }), undefined,
                    (value) => `${Math.round(value)}`, SUNFLY_QUICK_CONTROL_TARGETS.windDebugDensityPoints);
                this._addRange("Density size", state.wind.debugDensitySize, 0.02, 0.8, 0.01,
                    (value) => this._registry.setWindConfig({ debugDensitySize: value }),
                    (value) => this._registry.setWindConfig({ debugDensitySize: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windDebugDensitySize);
                this._addRange("Density opacity", state.wind.debugDensityOpacity, 0, 1, 0.01,
                    (value) => this._registry.setWindConfig({ debugDensityOpacity: value }),
                    (value) => this._registry.setWindConfig({ debugDensityOpacity: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.windDebugDensityOpacity);
            });
        }
        if (panelId === "morph") {
            this._addSegments<MorphMeshQuickDisplayMode>("Display", state.morphDisplay, [
                ["hidden", "Hidden"], ["wireframe", "Wire"], ["solid", "Solid"],
            ], (value) => this._registry.setMorphDisplay(value), SUNFLY_QUICK_CONTROL_TARGETS.morphDisplay);
            this._addSegments<MorphMeshQuickMaterialMode>("Material", state.morphMaterial, [
                ["legacy", "Legacy"], ["pbr", "PBR"],
            ], (value) => this._registry.setMorphMaterial(value), SUNFLY_QUICK_CONTROL_TARGETS.morphMaterial);
            this._addRange("Surface opacity", state.morphOpacity, 0, 1, 0.01,
                (value) => this._registry.setMorphOpacity(value), (value) => this._registry.setMorphOpacity(value, false), (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.morphOpacity);
            if (state.morphMaterial === "pbr") {
                this._addSegments<"blend" | "dither">("Opacity rendering", state.morphEnvironment.opacityComposite, [
                    ["blend", "Smooth"], ["dither", "Depth-safe"],
                ], (value) => this._registry.setMorphEnvironment({ opacityComposite: value }), SUNFLY_QUICK_CONTROL_TARGETS.morphOpacityComposite);
            }

            this._addToggle("Environment systems", state.morphEnvironment.enabled, (value) => this._registry.setMorphEnvironment({ enabled: value }, true), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphEnvironment,
                title: "Master gate для PBR, layered height и объектов; выбор PBR/Hybrid/Layered автоматически включает его.",
            });

            if (state.morphMaterial === "legacy") {
                this._addSectionLabel("Legacy material");
                this._addColor("Color", state.morphLegacyMaterial.color,
                    (value) => this._registry.setMorphLegacyMaterial({ diffuse: value }), SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyColor,
                    (value) => this._registry.setMorphLegacyMaterial({ diffuse: value }, false));
                this._addRange("Roughness", state.morphLegacyMaterial.roughness, 0, 1, 0.01,
                    (value) => this._registry.setMorphLegacyMaterial({ roughness: value }),
                    (value) => this._registry.setMorphLegacyMaterial({ roughness: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyRoughness);
                this._addRange("Metalness", state.morphLegacyMaterial.metalness, 0, 1, 0.01,
                    (value) => this._registry.setMorphLegacyMaterial({ metalness: value }),
                    (value) => this._registry.setMorphLegacyMaterial({ metalness: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphLegacyMetalness);
            } else {
                this._addSectionLabel("PBR material");
                this._addSelect<MorphMeshTerrainTheme>(
                    "Material theme",
                    state.morphEnvironment.theme,
                    Object.values(MORPH_MESH_TERRAIN_THEMES).map((theme) => [theme.id, theme.label] as const),
                    (value) => this._registry.setMorphEnvironment({ theme: value }, true),
                    false,
                    SUNFLY_QUICK_CONTROL_TARGETS.morphTheme,
                );
                this._addRange("Texture scale", state.morphEnvironment.textureScale, 0.05, 20, 0.05,
                    (value) => this._registry.setMorphEnvironment({ textureScale: value }), (value) => this._registry.setMorphEnvironment({ textureScale: value }, false, false), (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphTextureScale);
            }

            this._addSectionLabel("Height / shape");
            this._addSegments<MorphMeshQuickHeightMode>("Height layout", state.morphHeight, [
                ["legacy", "Legacy"], ["hybrid", "Hybrid"], ["layered", "Layered"],
            ], (value) => this._registry.setMorphHeight(value), SUNFLY_QUICK_CONTROL_TARGETS.morphHeightLayout);
            if (state.morphHeight === "hybrid") {
                this._addRange("Legacy / Layered", state.morphEnvironment.terrainBlend, 0, 1, 0.01,
                    (value) => this._registry.setMorphEnvironment({ terrainBlend: value }), (value) => this._registry.setMorphEnvironment({ terrainBlend: value }, false, false), (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.morphTerrainBlend);
            }
            this._addRange("Amplitude", state.morphBaseShape.amplitude, 0, 3, 0.01,
                (value) => this._registry.setMorphBaseShape({ amplitude: value }),
                (value) => this._registry.setMorphBaseShape({ amplitude: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphBaseAmplitude);
            this._addRange("Frequency", state.morphBaseShape.frequency, 0, 0.5, 0.001,
                (value) => this._registry.setMorphBaseShape({ frequency: value }),
                (value) => this._registry.setMorphBaseShape({ frequency: value }, false),
                (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.morphBaseFrequency);
            this._addRange("Flow X", state.morphBaseShape.speedX, 0, 2, 0.01,
                (value) => this._registry.setMorphBaseShape({ speedX: value }),
                (value) => this._registry.setMorphBaseShape({ speedX: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphBaseSpeed);
            this._addRange("Flow Z", state.morphBaseShape.speedZ, 0, 2, 0.01,
                (value) => this._registry.setMorphBaseShape({ speedZ: value }),
                (value) => this._registry.setMorphBaseShape({ speedZ: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphBaseSpeed);
            if (state.morphMaterial === "pbr") {
                const alphaDisabled = !state.morphEnvironment.alphaEnabled;
                this._addSectionLabel("Terrain alpha");
                // Совпадающее с секцией имя поднимает master в summary: активную
                // маску теперь видно, даже когда её параметры свёрнуты.
                this._addToggle("Terrain alpha", state.morphEnvironment.alphaEnabled, (value) => this._registry.setMorphEnvironment({ alphaEnabled: value }), {
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaEnabled,
                    title: "Отдельная маска материала. Cutout вырезает отверстия, Soft fade использует прозрачный render pass.",
                });
                this._addSegments<"masked" | "soft">("Alpha mode", state.morphEnvironment.alphaMode, [
                    ["masked", "Cutout"], ["soft", "Soft fade"],
                ], (value) => this._registry.setMorphEnvironment({ alphaMode: value }), SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaMode, alphaDisabled);
                this._addSegments<"ground" | "transition" | "rock" | "height">("Alpha source", state.morphEnvironment.alphaSource, [
                    ["height", "Height"], ["ground", "Ground"], ["transition", "Transition"], ["rock", "Rock"],
                ], (value) => this._registry.setMorphEnvironment({ alphaSource: value }), SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaSource, alphaDisabled);
                this._addToggle("Invert alpha", state.morphEnvironment.alphaInvert, (value) => this._registry.setMorphEnvironment({ alphaInvert: value }), {
                    disabled: alphaDisabled,
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaInvert,
                });
                this._addRange("Mask amount", state.morphEnvironment.alphaStrength, 0, 1, 0.01,
                    (value) => this._registry.setMorphEnvironment({ alphaStrength: value }), (value) => this._registry.setMorphEnvironment({ alphaStrength: value }, false, false), (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaStrength, alphaDisabled);
                this._addRange("Mask cutoff", state.morphEnvironment.alphaCutoff, 0, 1, 0.01,
                    (value) => this._registry.setMorphEnvironment({ alphaCutoff: value }), (value) => this._registry.setMorphEnvironment({ alphaCutoff: value }, false, false), (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaCutoff, alphaDisabled);
                this._addRange("Edge softness", state.morphEnvironment.alphaSoftness, 0.001, 0.5, 0.001,
                    (value) => this._registry.setMorphEnvironment({ alphaSoftness: value }), (value) => this._registry.setMorphEnvironment({ alphaSoftness: value }, false, false), (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaSoftness,
                    alphaDisabled || state.morphEnvironment.alphaMode !== "soft");
                this._addRange("Height min", state.morphEnvironment.alphaHeightMinM, -2, 2, 0.005,
                    (value) => this._registry.setMorphEnvironment({ alphaHeightMinM: value }), (value) => this._registry.setMorphEnvironment({ alphaHeightMinM: value }, false, false), (value) => `${value.toFixed(3)} m`, SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaHeightMin,
                    alphaDisabled || state.morphEnvironment.alphaSource !== "height");
                this._addRange("Height max", state.morphEnvironment.alphaHeightMaxM, -2, 2, 0.005,
                    (value) => this._registry.setMorphEnvironment({ alphaHeightMaxM: value }), (value) => this._registry.setMorphEnvironment({ alphaHeightMaxM: value }, false, false), (value) => `${value.toFixed(3)} m`, SUNFLY_QUICK_CONTROL_TARGETS.morphAlphaHeightMax,
                    alphaDisabled || state.morphEnvironment.alphaSource !== "height");
            }
            this._addSectionLabel("Objects");
            this._addToggleGrid([
                { label: "Surface objects", value: state.morphEnvironment.scatterEnabled, onChange: (value) => this._registry.setMorphEnvironment({ scatterEnabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphScatterEnabled },
                { label: "Rocks", value: state.morphEnvironment.rocks, onChange: (value) => this._registry.setMorphEnvironment({ rocks: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphScatterRocks },
                { label: "Shrubs", value: state.morphEnvironment.scrub, onChange: (value) => this._registry.setMorphEnvironment({ scrub: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphScatterScrub },
                { label: "Ground cover", value: state.morphEnvironment.groundCover, onChange: (value) => this._registry.setMorphEnvironment({ groundCover: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphScatterGroundCover },
            ]);
            this._addSegments<"off" | "replace">("Object map", state.morphEnvironment.scatterGroundMaskMode, [
                ["off", "Off"], ["replace", "Height"],
            ], (value) => this._registry.setMorphEnvironment({ scatterGroundMaskMode: value }), SUNFLY_QUICK_CONTROL_TARGETS.morphScatterGroundMask);
            this._addRange("Object scale", state.morphEnvironment.objectScale, 0.05, 20, 0.05,
                (value) => this._registry.setMorphEnvironment({ objectScale: value }), (value) => this._registry.setMorphEnvironment({ objectScale: value }, false, false), (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.morphScatterObjectScale);
        }
        if (panelId === "islands") {
            this._addToggle(
                "Island Layer",
                state.islands.enabled,
                (value) => this._registry.setIslandEnabled(value),
                {
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.islandEnabled,
                    title: infoDescription(ISLAND_FIELD_ROOT_INFO, "enabled"),
                },
            );
            const islandTypeOptions = Object.entries(ISLAND_FIELD_ISLAND_TYPE_OPTIONS)
                .map(([label, value]) => [value, label] as [IslandFieldIslandType, string]);
            this._addSegments<IslandFieldIslandType>(
                "Island Type",
                state.islands.islandType,
                islandTypeOptions,
                (value) => this._registry.setIslandType(value),
                SUNFLY_QUICK_CONTROL_TARGETS.islandType,
                false,
                infoDescription(ISLAND_FIELD_GENERATION_INFO, "island_type"),
            );
            this._addRange(
                "Density",
                state.islands.density,
                0,
                1,
                0.01,
                (value) => this._registry.setIslandGeneration({ density: value }),
                undefined,
                (value) => `${Math.round(value * 100)}%`,
                SUNFLY_QUICK_CONTROL_TARGETS.islandDensity,
                false,
                infoDescription(ISLAND_FIELD_GENERATION_INFO, "density"),
            );
            this._addRange(
                "Spacing, cells",
                state.islands.spacingCells,
                1,
                12,
                1,
                (value) => this._registry.setIslandGeneration({ spacingCells: Math.round(value) }),
                undefined,
                (value) => Math.round(value).toString(),
                SUNFLY_QUICK_CONTROL_TARGETS.islandSpacing,
                false,
                infoDescription(ISLAND_FIELD_GENERATION_INFO, "spacing_cells"),
            );
        }
		if (panelId === "grass") {
			this._addToggle(
				GRASS_QUICK_FIELDS.islandSurfaceEnabled.label,
				state.grassSettings.islandSurfaceEnabled,
				(value) => this._registry.setGrassIslandSurface(value),
				{
					settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassIslandSurfaceEnabled,
					title: infoDescription(GRASS_ISLAND_SURFACE_INFO, "island_grass_enabled"),
				},
			);
			this._addSegments<boolean>(GRASS_QUICK_FIELDS.distribution.label, state.grassDensityMap,
				GRASS_QUICK_FIELDS.distribution.options,
				(value) => this._registry.setGrassDensityMap(value), SUNFLY_QUICK_CONTROL_TARGETS.grassDensity, false,
				infoDescription(GRASS_DENSITY_MAP_INFO, "enabled"));
			this._addSegments<"off" | "replace" | "multiply">(GRASS_QUICK_FIELDS.groundMask.label, state.grassGroundMaskMode,
				GRASS_QUICK_FIELDS.groundMask.options,
				(value) => this._registry.setGrassGroundMaskMode(value), SUNFLY_QUICK_CONTROL_TARGETS.grassGroundMask, false,
				infoDescription(GRASS_GROUND_MASK_INFO, "mode"));
			this._addSegments<number>(GRASS_QUICK_FIELDS.densityQuality.label, state.grassSettings.densityQuality,
				GRASS_QUICK_FIELDS.densityQuality.options,
                (value) => this._registry.setGrassLayout({ densityQuality: value }),
                SUNFLY_QUICK_CONTROL_TARGETS.grassDensityQuality,
                false,
                infoDescription(GRASS_DENSITY_MAP_INFO, "quality"));
            this._addCollapsibleSection("grass-effects", GRASS_QUICK_FIELDS.effects.label, () => {
                const wind = state.grassSettings.wind;
                const pulseEnabled = state.grassSettings.pressurePulseEnabled;
                const islandEnabled = state.grassSettings.islandInfluenceEnabled;
                this._addToggleGrid([
                    { label: GRASS_QUICK_FIELDS.windEnabled.label, value: wind.enabled, onChange: (value) => this._registry.setGrassWind({ enabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassWindEnabled },
                    { label: GRASS_QUICK_FIELDS.pressurePulseEnabled.label, value: pulseEnabled, onChange: (value) => this._registry.setGrassInteraction({ pressurePulseEnabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassPressurePulseEnabled },
                    {
                        label: GRASS_QUICK_FIELDS.islandInfluenceEnabled.label,
                        value: state.grassSettings.islandInfluenceEnabled,
                        onChange: (value) => this._registry.setGrassInteraction({ islandInfluenceEnabled: value }),
                        settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceEnabled,
                    },
                    { label: GRASS_QUICK_FIELDS.windGlowEnabled.label, value: state.grassSettings.windGlowEnabled, onChange: (value) => this._registry.setGrassVisual({ windGlowEnabled: value }), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassWindGlowEnabled },
                ]);
                const localSpeed = GRASS_QUICK_FIELDS.windLocalSpeed;
                this._addRange(localSpeed.label, wind.localSpeed, localSpeed.min, localSpeed.max, localSpeed.step,
                    (value) => this._registry.setGrassWind({ local_speed: value }),
                    (value) => this._registry.setGrassWind({ local_speed: value }, false),
                    (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.grassWindLocalSpeed);
                const bendGain = GRASS_QUICK_FIELDS.windBendGain;
                this._addRange(bendGain.label, wind.bendGain, bendGain.min, bendGain.max, bendGain.step,
                    (value) => this._registry.setGrassWind({ bend_gain: value }),
                    (value) => this._registry.setGrassWind({ bend_gain: value }, false),
                    (value) => value.toFixed(3), SUNFLY_QUICK_CONTROL_TARGETS.grassWindBendGain);
                const pulseMix = GRASS_QUICK_FIELDS.pressurePulseMix;
                this._addRange(pulseMix.label, state.grassSettings.pressurePulseMix, pulseMix.min, pulseMix.max, pulseMix.step,
                    (value) => this._registry.setGrassInteraction({ pressurePulseMix: value }),
                    (value) => this._registry.setGrassInteraction({ pressurePulseMix: value }, false),
                    (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.grassPressurePulseMix);
                const islandRadius = GRASS_QUICK_FIELDS.islandInfluenceRadius;
                this._addRange(islandRadius.label, state.grassSettings.islandInfluenceRadius, islandRadius.min, islandRadius.max, islandRadius.step,
                    (value) => this._registry.setGrassInteraction({ islandInfluenceRadius: value }),
                    (value) => this._registry.setGrassInteraction({ islandInfluenceRadius: value }, false),
                    (value) => `${value.toFixed(2)} wu`, SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceRadius);
                const islandSpeed = GRASS_QUICK_FIELDS.islandInfluenceSpeed;
                this._addRange(islandSpeed.label, state.grassSettings.islandInfluenceSpeed, islandSpeed.min, islandSpeed.max, islandSpeed.step,
                    (value) => this._registry.setGrassInteraction({ islandInfluenceSpeed: value }),
                    (value) => this._registry.setGrassInteraction({ islandInfluenceSpeed: value }, false),
                    (value) => `${value.toFixed(2)} wu/s`, SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceSpeed);
                const islandMix = GRASS_QUICK_FIELDS.islandInfluenceMix;
                this._addRange(islandMix.label, state.grassSettings.islandInfluenceMix, islandMix.min, islandMix.max, islandMix.step,
                    (value) => this._registry.setGrassInteraction({ islandInfluenceMix: value }),
                    (value) => this._registry.setGrassInteraction({ islandInfluenceMix: value }, false),
                    (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceMix);
            });
        }
        if (panelId === "trees") {
            this._addToggle("Trees", state.trees.enabled, (value) => this._registry.setTrees({ enabled: value }), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.treesEnabled,
            });
            this._addToggle(
                "Trees on Islands",
                state.trees.islandSurfaceEnabled,
                (value) => this._registry.setIslandTrees({ enabled: value }),
                {
                    title: infoDescription(WORLD_VISUAL_LAB_TREE_ISLAND_INFO, "enable"),
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.treesIslandSurfaceEnabled,
                },
            );
            this._addSegments<"off" | "replace" | "multiply">("Ground mask", state.trees.groundMaskMode, [
                ["off", "Off"], ["replace", "Height"], ["multiply", "Height×Density"],
            ], (value) => this._registry.setTrees({ ground_mask_mode: value }), SUNFLY_QUICK_CONTROL_TARGETS.treesGroundMask);
            this._addRange("Count", state.trees.count, 0, 1000, 1,
                (value) => this._registry.setTrees({ count: Math.round(value) }), undefined,
                (value) => Math.round(value).toString(), SUNFLY_QUICK_CONTROL_TARGETS.treesCount);
            this._addRange("Scale", state.trees.scale, 0, 5, 0.01,
                (value) => this._registry.setTrees({ scale: value }),
                (value) => this._registry.setTrees({ scale: value }, false),
                (value) => value.toFixed(2), SUNFLY_QUICK_CONTROL_TARGETS.treesScale);
        }
        if (panelId === "chunks") {
            this._addSegments<ChunkLayerId>("Layer (Слой)", this._activeChunkLayer, [
                ["morph", "Morph"], ["grass", "Grass"], ["objects", "Objects"], ["trees", "Trees"], ["wind", "Wind"], ["islands", "Islands"],
            ], (value) => {
                this._activeChunkLayer = value;
                this._render();
            }, this._getChunkSettingsTarget(this._activeChunkLayer));

            const layer = state.chunks[this._activeChunkLayer];
            this._addRuntimeValue(
                "Distribution (Распределение)",
                layer.distributionSource,
                "Source is owned by the selected production layer (Источник принадлежит выбранному слою)",
            );
            this._addToggle("Layout Debug (Трассировка)", layer.debug, (value) => {
                this._registry.setChunkLayerDebug(this._activeChunkLayer, value);
            }, {
                settingsTarget: this._getChunkDebugSettingsTarget(this._activeChunkLayer),
                title: "Show chunk zones and traces without forcing production objects on (Показать зоны без включения объектов)",
            });

            const bandOrder: readonly string[] = this._activeChunkLayer === "wind"
                ? state.wind.visualLayoutMode === "world_regions_v1"
                    ? ["near", "mid", "far"]
                    : []
                : ["near", "mid", "far"];
            const visibleBands = bandOrder
                .filter((band) => typeof layer.windows[band] === "number");
            if (visibleBands.length > 0) {
                this._addSectionLabel("Window Bands (Зоны окна)");
                visibleBands.forEach((band) => {
                    const value = layer.windows[band];
                    const fallbackMax = this._activeChunkLayer === "morph" || this._activeChunkLayer === "grass" ? 31
                        : this._activeChunkLayer === "objects" ? 63
                            : this._activeChunkLayer === "wind" ? 31 : 81;
                    const bandMeta = layer.windowBands?.[band];
                    const label = band === "active"
                        ? "Active Window (Активное окно)"
                        : `${band[0].toUpperCase()}${band.slice(1)} Window (${band === "near" ? "Ближняя" : band === "mid" ? "Средняя" : "Дальняя"})`;
                    this._addRange(
                        label,
                        value,
                        bandMeta?.min ?? 1,
                        bandMeta?.max ?? fallbackMax,
                        bandMeta?.step ?? 2,
                        (next) => this._registry.setChunkLayerWindow(this._activeChunkLayer, band, next),
                        (next) => this._registry.setChunkLayerWindow(this._activeChunkLayer, band, next, false),
                        (next) => formatChunkWindow(
                            next,
                            bandMeta?.dimensions ?? layer.dimensions?.[band] ?? 2,
                        ),
                        this._getChunkWindowSettingsTarget(this._activeChunkLayer, band),
                    );
                });
            }

            const windLegacyFieldIds = [
                "layout_mode",
                "vertical_cells",
                "height_reference",
                "min_height",
                "max_height",
                "edge_fade",
            ];
            const windRegionFieldIds = ["selected_region", "show_all_regions"];
            const quickFields = this._activeChunkLayer === "wind"
                ? layer.quickFields.filter((field) => !windLegacyFieldIds.includes(field.id)
                    && (state.wind.visualLayoutMode === "world_regions_v1"
                        || !windRegionFieldIds.includes(field.id)))
                : layer.quickFields;
            if (quickFields.length > 0) {
                this._addSectionLabel("Layer Controls (Параметры слоя)");
                quickFields.forEach((field) => {
                    if (field.kind === "boolean" && typeof field.value === "boolean") {
                        this._addToggle(field.label, field.value, (next) => {
                            this._registry.setChunkLayerValue(this._activeChunkLayer, field.id, next);
                        }, {
                            disabled: field.disabled,
                            title: field.description,
                            settingsTarget: this._getChunkFieldSettingsTarget(
                                this._activeChunkLayer,
                                field.id,
                            ),
                        });
                        return;
                    }
                    if (field.kind === "select"
                        && typeof field.value === "string"
                        && field.options) {
                        const options = Object.entries(field.options)
                            .filter((entry): entry is [string, string] => typeof entry[1] === "string")
                            .map(([label, value]) => [value, label] as const);
                        this._addSelect(
                            field.label,
                            field.value,
                            options,
                            (next) => this._registry.setChunkLayerValue(
                                this._activeChunkLayer,
                                field.id,
                                next,
                            ),
                            field.disabled,
                            this._getChunkFieldSettingsTarget(this._activeChunkLayer, field.id),
                            field.description,
                        );
                        return;
                    }
                    if (typeof field.value !== "number") return;
                    this._addRange(
                        field.label,
                        field.value,
                        field.min ?? 0,
                        field.max ?? Math.max(1, field.value * 2),
                        field.step ?? 1,
                        (next) => this._registry.setChunkLayerValue(this._activeChunkLayer, field.id, next),
                        (next) => this._registry.setChunkLayerValue(this._activeChunkLayer, field.id, next, false),
                        (next) => field.step != null && field.step < 1 ? next.toFixed(2) : Math.round(next).toString(),
                        this._getChunkFieldSettingsTarget(this._activeChunkLayer, field.id),
                        field.disabled,
                        field.description,
                    );
                });
            }
        }
        if (panelId === "effects") {
            this._addSectionLabel("Bloom");
            this._addToggle("Bloom", state.effects.bloom, (value) => this._registry.setEffectEnabled("bloom", value), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectBloom,
            });
            this._addRange("Strength", state.effects.bloomStrength, 0, 4, 0.01, (value) => this._registry.setEffectValue("bloomStrength", value), (value) => this._registry.setEffectValue("bloomStrength", value, false), undefined, SUNFLY_QUICK_CONTROL_TARGETS.effectBloomStrength);
            this._addSectionLabel("Streak");
            this._addToggle("Streak", state.effects.streak, (value) => this._registry.setEffectEnabled("streak", value), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectStreak,
            });
            this._addRange("Intensity", state.effects.streakIntensity, 0, 2, 0.01, (value) => this._registry.setEffectValue("streakIntensity", value), (value) => this._registry.setEffectValue("streakIntensity", value, false), undefined, SUNFLY_QUICK_CONTROL_TARGETS.effectStreakIntensity);
            this._addSectionLabel("Recolor");
            this._addToggle("Recolor", state.effects.recolor, (value) => this._registry.setEffectEnabled("recolor", value), {
                settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectRecolor,
            });
            this._addRange("Fill opacity", state.effects.recolorOpacity, 0, 1, 0.01, (value) => this._registry.setEffectValue("recolorOpacity", value), (value) => this._registry.setEffectValue("recolorOpacity", value, false), undefined, SUNFLY_QUICK_CONTROL_TARGETS.effectRecolorOpacity);
            this._addSectionLabel("Aqua / Glitch");
            this._addToggleGrid([
                { label: "Aqua", value: state.effects.aqua, onChange: (value) => this._registry.setEffectEnabled("aqua", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectAqua },
                { label: "Glitch", value: state.effects.glitch, onChange: (value) => this._registry.setEffectEnabled("glitch", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectGlitch },
            ]);
            this._addSectionLabel("Tone / AA");
            this._addToggleGrid([
                { label: "Tone Mapping", value: state.effects.toneMapping, onChange: (value) => this._registry.setEffectEnabled("toneMapping", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectToneMapping },
                { label: "SMAA", value: state.effects.smaa, onChange: (value) => this._registry.setEffectEnabled("smaa", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.effectSmaa },
            ]);
        }
        if (panelId === "debug") {
            const debugMapState = (id: DebugMapDockActive) => state.debugMaps.maps.find(map => map.id === id);
            this._addSectionLabel("Владельцы данных");
            this._addCollapsibleSection("debug-morph", "MorphMesh", () => {
                this._addToggleGrid([
                    { label: "2D World", value: state.debugMaps.world, onChange: value => this._registry.setDebugWorldMap(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugWorld },
                    { label: "2D Height", value: state.debugMaps.ground, onChange: value => this._registry.setDebugGroundMap(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGround },
                    { label: "3D Chunks", value: state.chunks.morph.debug, onChange: value => this._registry.setChunkLayerDebug("morph", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksMorph },
                ]);
                this._addSelect("Material view", state.morphMaterialDebugView, [
                    ["final", "Final"], ["weights", "Weights"], ["ground", "Ground"],
                    ["transition", "Transition"], ["rock", "Rock"], ["alpha", "Alpha"],
                ], value => this._registry.setMorphMaterialDebugView(value), false, SUNFLY_QUICK_CONTROL_TARGETS.morphMaterialDebugView);
            });
            this._addCollapsibleSection("debug-surface-objects", "Surface Objects", () => {
                this._addToggleGrid([
                    { label: "2D Records", value: state.debugMaps.surfaceObjects, onChange: value => this._registry.setDebugSurfaceObjectsMap(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksObjects },
                    { label: "2D Wind", value: state.wind.debugMapSurface, onChange: value => this._registry.setWindConsumerDebugMap("surface", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapSurface },
                    { label: "3D Chunks", value: state.chunks.objects.debug, onChange: value => this._registry.setChunkLayerDebug("objects", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksObjects },
                ]);
            });
            this._addCollapsibleSection("debug-grass", "Grass", () => {
                this._addToggleGrid([
                    { label: "2D Density", value: state.debugMaps.grass, onChange: value => this._registry.setDebugGrassMap(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGrass },
                    { label: "2D LOD", value: state.debugMaps.grassLod, onChange: value => this._registry.setDebugGrassLodMap(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGrassLod },
                    {
                        label: "2D Contact",
                        value: state.debugMaps.grassContact,
                        onChange: value => this._registry.setDebugGrassContactMap(value),
                        disabled: debugMapState("grass-contact")?.available === false && !state.debugMaps.grassContact,
                        title: debugMapState("grass-contact")?.reason,
                        settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassPressurePulseDebugMap,
                    },
                    {
                        label: "2D Island",
                        value: state.debugMaps.grassPulse,
                        onChange: value => this._registry.setDebugGrassPulseMap(value),
                        disabled: debugMapState("grass-pulse")?.available === false && !state.debugMaps.grassPulse,
                        title: debugMapState("grass-pulse")?.reason,
                        settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceDebugMap,
                    },
                    { label: "2D Wind", value: state.wind.debugMapGrass, onChange: value => this._registry.setWindConsumerDebugMap("grass", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapGrass },
                    { label: "3D Chunks", value: state.chunks.grass.debug, onChange: value => this._registry.setChunkLayerDebug("grass", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksGrass },
                ]);
            });
            this._addCollapsibleSection("debug-trees", "Trees", () => {
                this._addToggleGrid([
                    { label: "2D Density", value: state.debugMaps.treeDensity, onChange: value => this._registry.setDebugTreeDensityMap(value), disabled: !state.trees.enabled, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugTreeDensity },
                    { label: "2D Records", value: state.debugMaps.treeLod, onChange: value => this._registry.setDebugTreeLodMap(value), disabled: !state.trees.enabled, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksTrees },
                    { label: "2D Wind", value: state.wind.debugMapTrees, onChange: value => this._registry.setWindConsumerDebugMap("trees", value), disabled: true, title: "Unavailable: tree renderer consumer is not connected (Недоступно: consumer деревьев не подключён)", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapTrees },
                    { label: "3D Chunks", value: state.chunks.trees.debug, onChange: value => this._registry.setChunkLayerDebug("trees", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksTrees },
                ]);
            });
            this._addCollapsibleSection("debug-world-wind", "World Wind", () => {
                this._addToggleGrid([
                    { label: "2D Density", value: state.wind.debugMapDensity, onChange: value => this._registry.setWindDebugMapDensity(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapDensity },
                    { label: "2D Vectors", value: state.wind.debugMapVectors, onChange: value => this._registry.setWindDebugMapVectors(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapVectors },
                    { label: "3D Vectors", value: state.wind.debugScene, onChange: value => this._registry.setWindDebugScene(value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugScene },
                    { label: "3D Chunks", value: state.chunks.wind.debug, onChange: value => this._registry.setChunkLayerDebug("wind", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.chunksWind },
                ]);
            });
            this._addCollapsibleSection("debug-cloud", "Cloud", () => {
                this._addToggleGrid([
                    {
                        label: "GPU State",
                        value: state.debugMaps.cloud,
                        onChange: value => this._registry.setDebugCloudMap(value),
                        disabled: !state.debugMaps.cloudAvailable,
                        title: debugMapState("cloud")?.reason,
                        settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cloudStateMap,
                    },
                    { label: "2D Wind", value: state.wind.debugMapCloud, onChange: value => this._registry.setWindConsumerDebugMap("cloud", value), settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapCloud },
                ]);
            });
            this._addCollapsibleSection("debug-camera", "Hero Camera", () => {
                this._addToggle("GPU Preview", state.debugMaps.heroCamera, value => this._registry.setDebugHeroCameraMap(value), {
                    disabled: debugMapState("camera")?.available === false && !state.debugMaps.heroCamera,
                    title: debugMapState("camera")?.reason,
                    settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cameraPreview,
                });
            });
            this._addSectionLabel("Композиция");
            this._addSegments<DebugMapDockMode>("Режим", state.debugMaps.mode, [
                ["overlay", "Overlay"], ["stack", "Stack"], ["tabs", "Tabs"],
            ], (value) => this._registry.setDebugMapMode(value), SUNFLY_QUICK_CONTROL_TARGETS.debugMode);
            if (state.debugMaps.mode === "overlay") {
                const bases: Array<readonly [DebugMapDockActive, string]> = state.debugMaps.maps
                    .filter(map => map.coordinateSpace === "world-xz" && map.enabled && map.available)
                    .map(map => [map.id, map.title] as const);
                if (bases.length > 0) {
                    const active = bases.some(([id]) => id === state.debugMaps.active)
                        ? state.debugMaps.active
                        : bases[0][0];
                    this._addSelect<DebugMapDockActive>("World base / focus", active, bases,
                        (value) => this._registry.setDebugMapActive(value), false, SUNFLY_QUICK_CONTROL_TARGETS.debugActive);
                }
                this._addRange("Default opacity", state.debugMaps.overlayOpacity, 0.05, 1, 0.01,
                    (value) => this._registry.setDebugMapOverlayOpacity(value), (value) => this._registry.setDebugMapOverlayOpacity(value, false), (value) => `${Math.round(value * 100)}%`, SUNFLY_QUICK_CONTROL_TARGETS.debugOverlayOpacity);
            }
            this._addSegments<DebugMapFollowTarget>("Центр карты", state.debugMaps.followTarget, [
                ["hero", "Hero"], ["camera", "Camera"], ["world", "World"], ["free", "Free"],
            ], (value) => this._registry.setDebugMapFollowTarget(value), SUNFLY_QUICK_CONTROL_TARGETS.debugFollowTarget);
            this._addRange(
                "Масштаб мира",
                state.debugMaps.worldZoom,
                DEBUG_MAP_ZOOM_MIN,
                DEBUG_MAP_ZOOM_MAX,
                0.05,
                (value) => this._registry.setDebugMapWorldZoom(value),
                (value) => this._registry.setDebugMapWorldZoom(value, false),
                (value) => `${value.toFixed(2)}x`,
                SUNFLY_QUICK_CONTROL_TARGETS.debugWorldZoom,
            );
            this._addSectionLabel("Обновление");
            this._addRange(
                "Размер",
                state.debugMaps.size,
                112,
                320,
                1,
                (value) => this._registry.setDebugMapSize(value),
                (value) => this._registry.setDebugMapSize(value, false),
                (value) => `${Math.round(value)} px`,
                SUNFLY_QUICK_CONTROL_TARGETS.debugSize,
            );
            this._addRange(
                "World map Hz",
                state.debugMaps.updateHz,
                1,
                20,
                1,
                (value) => this._registry.setDebugMapUpdateHz(value),
                (value) => this._registry.setDebugMapUpdateHz(value, false),
                (value) => `${Math.round(value)} Hz`,
                SUNFLY_QUICK_CONTROL_TARGETS.debugUpdateHz,
            );
        }
        this._collapseLabeledSections(panelId);
    }

    private _getPanelMasterState(panelId: QuickPanelId, state: SunFlyFeatureSnapshot): QuickMasterState {
        if (panelId === "lights") {
            const count = [state.sceneLights, state.ambientLight, state.heroLocalLight].filter(Boolean).length;
            return count === 0 ? "off" : count === 3 ? "on" : "mixed";
        }
        if (panelId === "effects") {
            return state.effects.state;
        }
        const enabled = {
            camera: state.cameraMode !== "off",
            map: state.mapEditor.enabled,
            physics: state.physics.enabled,
            spirit: state.spirit,
            sky: state.skyBox,
            cloud: state.cloudMode !== "off",
            wind: state.wind.enabled,
            morph: state.morphMesh,
            islands: state.islands.enabled,
            grass: state.grass,
            trees: state.trees.enabled,
            chunks: state.chunks[this._activeChunkLayer].enabled,
            debug: state.debugMaps.enabled,
        }[panelId];
        return enabled ? "on" : "off";
    }

    private _getPanelSettingsTarget(panelId: QuickPanelId): SunFlyQuickControlTargetId | null {
        return {
            camera: SUNFLY_QUICK_CONTROL_TARGETS.cameraPanel,
            map: null,
            physics: SUNFLY_QUICK_CONTROL_TARGETS.worldPhysicsEnabled,
            lights: null,
            spirit: SUNFLY_QUICK_CONTROL_TARGETS.spiritEnabled,
            sky: SUNFLY_QUICK_CONTROL_TARGETS.skyEnabled,
            cloud: SUNFLY_QUICK_CONTROL_TARGETS.cloudLayer,
            wind: SUNFLY_QUICK_CONTROL_TARGETS.windRoot,
            morph: SUNFLY_QUICK_CONTROL_TARGETS.morphEnabled,
            islands: SUNFLY_QUICK_CONTROL_TARGETS.islandRoot,
            grass: SUNFLY_QUICK_CONTROL_TARGETS.grassEnabled,
            trees: SUNFLY_QUICK_CONTROL_TARGETS.treesEnabled,
            chunks: this._getChunkSettingsTarget(this._activeChunkLayer),
            effects: SUNFLY_QUICK_CONTROL_TARGETS.effectsRoot,
            debug: SUNFLY_QUICK_CONTROL_TARGETS.debugDockEnabled,
        }[panelId];
    }

    private _getChunkSettingsTarget(id: ChunkLayerId): SunFlyQuickControlTargetId {
        return {
            morph: SUNFLY_QUICK_CONTROL_TARGETS.chunksMorph,
            grass: SUNFLY_QUICK_CONTROL_TARGETS.chunksGrass,
            objects: SUNFLY_QUICK_CONTROL_TARGETS.chunksObjects,
            trees: SUNFLY_QUICK_CONTROL_TARGETS.chunksTrees,
            wind: SUNFLY_QUICK_CONTROL_TARGETS.chunksWind,
            islands: SUNFLY_QUICK_CONTROL_TARGETS.chunksIslands,
        }[id];
    }

    private _getChunkDebugSettingsTarget(id: ChunkLayerId): SunFlyQuickControlTargetId {
        if (id === "islands") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandDebug;
        return this._getChunkSettingsTarget(id);
    }

    private _getChunkWindowSettingsTarget(
        id: ChunkLayerId,
        band: string,
    ): SunFlyQuickControlTargetId {
        if (id === "wind" && band === "active") {
            return SUNFLY_QUICK_CONTROL_TARGETS.windVisualWindow;
        }
        if (id === "wind" && band === "near") {
            return SUNFLY_QUICK_CONTROL_TARGETS.windRegionNearWindow;
        }
        if (id === "wind" && band === "mid") {
            return SUNFLY_QUICK_CONTROL_TARGETS.windRegionMidWindow;
        }
        if (id === "wind" && band === "far") {
            return SUNFLY_QUICK_CONTROL_TARGETS.windRegionFarWindow;
        }
        if (id === "wind" && band === "preload") {
            return SUNFLY_QUICK_CONTROL_TARGETS.windRegionPreloadWindow;
        }
        if (id === "islands" && band === "near") {
            return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandNearWindow;
        }
        if (id === "islands" && band === "mid") {
            return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandMidWindow;
        }
        if (id === "islands" && band === "far") {
            return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandFarWindow;
        }
        return this._getChunkSettingsTarget(id);
    }

    private _getChunkFieldSettingsTarget(
        id: ChunkLayerId,
        fieldId: string,
    ): SunFlyQuickControlTargetId {
        if (id === "wind") {
            if (fieldId === "layout_mode") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualLayoutMode;
            }
            if (fieldId === "selected_region") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windRegionSelected;
            }
            if (fieldId === "show_all_regions") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windRegionShowAll;
            }
            if (fieldId === "particles_per_chunk") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualParticlesPerChunk;
            }
            if (fieldId === "pool_cap") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualCount;
            }
            if (fieldId === "vertical_cells") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualVerticalCells;
            }
            // Legacy Slab anchor больше не проецируется на скрытый root binding: его
            // canonical дом — Chunks · Wind → Legacy Slab · Migration. Навигация
            // падает на wind owner root (default ниже), а не в hidden Visualization.
            if (fieldId === "height_reference") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualHeightReference;
            }
            if (fieldId === "min_height") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualMinHeight;
            }
            if (fieldId === "max_height") {
                return SUNFLY_QUICK_CONTROL_TARGETS.windVisualMaxHeight;
            }
        }
        if (id === "islands") {
            if (fieldId === "island_type") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandType;
            if (fieldId === "density") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandDensity;
            if (fieldId === "spacing_cells") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSpacing;
            if (fieldId === "max_records") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandRecordBudget;
            if (fieldId === "transition_enabled") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSmoothStreaming;
            if (fieldId === "physics_enabled") return SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSolid;
        }
        if (id === "grass") {
            if (fieldId === "island_grass_enabled") {
                return SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandEnabled;
            }
            if (fieldId === "island_density_scale") {
                return SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandDensity;
            }
            if (fieldId === "island_max_instances") {
                return SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandMaxInstances;
            }
        }
        return this._getChunkSettingsTarget(id);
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
        const row = document.createElement("div");
        row.className = "sunfly-quick-controls__toggle-item";
        row.classList.toggle("is-disabled", options.disabled === true);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sunfly-quick-controls__toggle";
        button.classList.toggle("is-active", value);
        button.textContent = label;
        button.setAttribute("aria-pressed", value ? "true" : "false");
        button.disabled = options.disabled === true;
        if (options.title) button.title = options.title;
        button.addEventListener("click", () => onChange(!value));
        row.append(button);
        if (options.settingsTarget) row.append(this._createSettingsButton(label, options.settingsTarget));
        this._panel.appendChild(row);
    }

    private _addToggleGrid(
        definitions: QuickToggleDefinition[],
        parent: HTMLElement = this._panel,
    ) {
        const grid = document.createElement("div");
        grid.className = "sunfly-quick-controls__toggle-grid";
        parent.appendChild(grid);
        definitions.forEach((definition) => {
            const item = document.createElement("div");
            item.className = "sunfly-quick-controls__toggle-item";
            item.classList.toggle("is-disabled", definition.disabled === true);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "sunfly-quick-controls__toggle";
            button.classList.toggle("is-active", definition.value);
            button.textContent = definition.label;
            button.disabled = definition.disabled === true;
            button.setAttribute("aria-pressed", definition.value ? "true" : "false");
            if (definition.title) button.title = definition.title;
            button.addEventListener("click", () => definition.onChange(!definition.value));
            item.appendChild(button);
            if (definition.settingsTarget) item.append(this._createSettingsButton(definition.label, definition.settingsTarget));
            grid.appendChild(item);
        });
    }

    private _addToggleRow(label: string, definitions: QuickToggleDefinition[]) {
        const row = this._makeRow(label);
        row.classList.add("sunfly-quick-controls__row--toggle-grid");
        this._addToggleGrid(definitions, row);
    }

    private _addSegments<T extends string | boolean | number>(
        label: string,
        value: T,
        options: ReadonlyArray<readonly [T, string]>,
        onChange: (value: T) => void,
        settingsTarget?: SunFlyQuickControlTargetId,
        disabled = false,
        title?: string,
        wrap = false,
    ) {
        const row = this._makeRow(label, settingsTarget);
        if (title) row.title = title;
        row.classList.toggle("is-disabled", disabled);
        const group = document.createElement("div");
        group.className = "sunfly-quick-controls__segments";
        group.classList.toggle("is-wrap", wrap);
        options.forEach(([option, optionLabel]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = optionLabel;
            button.classList.toggle("is-active", option === value);
            button.setAttribute("aria-pressed", option === value ? "true" : "false");
            button.disabled = disabled;
            button.addEventListener("click", () => onChange(option));
            group.appendChild(button);
        });
        row.appendChild(group);
    }

    private _addSelect<T extends string>(
        label: string,
        value: T,
        options: ReadonlyArray<readonly [T, string]>,
        onChange: (value: T) => void,
        disabled = false,
        settingsTarget?: SunFlyQuickControlTargetId,
        title?: string,
    ) {
        const row = this._makeRow(label, settingsTarget);
        if (title) row.title = title;
        row.classList.toggle("is-disabled", disabled);
        const select = document.createElement("select");
        select.className = "sunfly-quick-controls__select";
        select.disabled = disabled;
        options.forEach(([option, optionLabel]) => {
            const item = document.createElement("option");
            item.value = option;
            item.textContent = optionLabel;
            item.selected = option === value;
            select.appendChild(item);
        });
        select.addEventListener("change", () => onChange(select.value as T));
        row.appendChild(select);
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
        settingsTarget?: SunFlyQuickControlTargetId,
        disabled = false,
        title?: string,
    ) {
        const row = this._makeRow(label, settingsTarget);
        if (title) row.title = title;
        row.classList.toggle("is-disabled", disabled);
        const range = document.createElement("input");
        range.type = "range";
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        range.value = String(value);
        range.disabled = disabled;
        range.title = `${label}: ${format(value)}`;
        range.addEventListener("change", () => this._commitLive(() => onChange(Number(range.value))));
        const output = document.createElement("output");
        output.textContent = format(value);
        range.addEventListener("input", () => {
            const next = Number(range.value);
            output.textContent = format(next);
            range.title = `${label}: ${format(next)}`;
            if (onInput) this._queueLive(() => onInput(next));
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
        settingsTarget?: SunFlyQuickControlTargetId,
    ) {
        const row = this._makeRow(label, settingsTarget);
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
                if (commit) this._commitLive(() => onChange(next));
                else if (onInput) this._queueLive(() => onInput(next));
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

    private _addColor(
        label: string,
        value: string,
        onChange: (value: string) => void,
        settingsTarget?: SunFlyQuickControlTargetId,
        onInput?: (value: string) => void,
    ) {
        const row = this._makeRow(label, settingsTarget);
        const input = document.createElement("input");
        input.type = "color";
        input.className = "sunfly-quick-controls__color";
        input.value = value;
        input.addEventListener("change", () => this._commitLive(() => onChange(input.value)));
        const output = document.createElement("output");
        output.textContent = value.toUpperCase();
        input.addEventListener("input", () => {
            output.textContent = input.value.toUpperCase();
            if (onInput) this._queueLive(() => onInput(input.value));
        });
        row.append(input, output);
    }

    private _addCloudVolumePalette(
        label: string,
        value: CloudFieldVolumePalette,
        onChange: (key: keyof CloudFieldVolumePalette, value: string) => void,
        onInput: (key: keyof CloudFieldVolumePalette, value: string) => void,
        settingsTargets: Record<keyof CloudFieldVolumePalette, SunFlyQuickControlTargetId>,
    ) {
        const row = this._makeRow(label);
        row.classList.add("sunfly-quick-controls__row--palette");
        const palette = document.createElement("div");
        palette.className = "sunfly-quick-controls__palette";
        const labels: Record<keyof CloudFieldVolumePalette, string> = {
            shadow: "S",
            body: "B",
            light: "L",
        };
        (Object.keys(labels) as Array<keyof CloudFieldVolumePalette>).forEach((key) => {
            const cell = document.createElement("div");
            cell.className = "sunfly-quick-controls__palette-cell";
            const caption = document.createElement("span");
            caption.textContent = labels[key];
            caption.title = key;
            const input = document.createElement("input");
            input.type = "color";
            input.className = "sunfly-quick-controls__palette-color";
            input.value = value[key];
            input.title = `${key}: ${value[key].toUpperCase()}`;
            input.setAttribute("aria-label", `${label} ${key}`);
            input.addEventListener("input", () => {
                input.title = `${key}: ${input.value.toUpperCase()}`;
                this._queueLive(() => onInput(key, input.value));
            });
            input.addEventListener("change", () => {
                this._commitLive(() => onChange(key, input.value));
            });
            const settings = this._createSettingsButton(`${label} ${key}`, settingsTargets[key]);
            settings.classList.add("sunfly-quick-controls__palette-settings");
            cell.append(caption, input, settings);
            palette.appendChild(cell);
        });
        row.appendChild(palette);
    }

    private _addSectionLabel(label: string) {
        const section = document.createElement("div");
        section.className = "sunfly-quick-controls__section";
        section.textContent = label;
        this._panel.appendChild(section);
    }

    private _addRuntimeValue(label: string, value: string, runtimeOnlyReason: string) {
        const row = this._makeRow(label, undefined, runtimeOnlyReason);
        const output = document.createElement("output");
        output.textContent = value;
        row.appendChild(output);
    }

    private _addCollapsibleSection(id: string, label: string, render: () => void) {
        const details = document.createElement("details");
        details.className = "sunfly-quick-controls__group";
        const summary = document.createElement("summary");
        summary.textContent = label;
        const body = document.createElement("div");
        body.className = "sunfly-quick-controls__group-body";
        details.append(summary, body);
        this._panel.appendChild(details);
        render();
        while (details.nextSibling) body.appendChild(details.nextSibling);
        const controlCount = this._countSectionControls(body);
        if (controlCount <= 1) {
            details.replaceWith(...Array.from(body.childNodes));
            return;
        }
        this._promoteMatchingGroupToggle(details, summary, body, label);
        details.open = this._getSectionOpen(id, controlCount);
        details.addEventListener("toggle", () => {
            this._setSectionOpen(id, details.open);
        });
    }

    private _collapseLabeledSections(panelId: QuickPanelId) {
        const panelChildren = Array.from(this._panel.children);
        const markers = Array.from(this._panel.children).filter((child): child is HTMLElement => (
            child instanceof HTMLElement
            && child.classList.contains("sunfly-quick-controls__section")
        ));
        if (markers.length === 0) return;
        const firstMarkerIndex = panelChildren.indexOf(markers[0]);
        const hasBaseControls = panelChildren.slice(0, firstMarkerIndex).some((child) => (
            child instanceof HTMLElement
            && !child.classList.contains("sunfly-quick-controls__panel-header")
        ));
        const groups: Array<{ details: HTMLDetailsElement; controlCount: number }> = [];
        markers.forEach((marker) => {
            const label = marker.textContent?.trim() || "Group";
            const id = `${panelId}:${label}`;
            const details = document.createElement("details");
            details.className = "sunfly-quick-controls__group";
            const summary = document.createElement("summary");
            summary.textContent = label;
            const body = document.createElement("div");
            body.className = "sunfly-quick-controls__group-body";
            details.append(summary, body);
            marker.replaceWith(details);
            while (details.nextSibling) {
                const next = details.nextSibling;
                if (next instanceof HTMLElement
                    && next.classList.contains("sunfly-quick-controls__section")) break;
                body.appendChild(next);
            }
            const controlCount = this._countSectionControls(body);
            if (controlCount <= 1) {
                details.replaceWith(...Array.from(body.childNodes));
                return;
            }
            this._promoteMatchingGroupToggle(details, summary, body, label);
            details.open = this._getSectionOpen(id, controlCount);
            details.addEventListener("toggle", () => {
                this._setSectionOpen(id, details.open);
            });
            groups.push({ details, controlCount });
        });
        if (markers.length === 1 && groups.length === 1 && !hasBaseControls
            && groups[0].controlCount <= QUICK_SECTION_AUTO_OPEN_MAX) {
            const body = groups[0].details.querySelector<HTMLElement>(".sunfly-quick-controls__group-body");
            if (body) groups[0].details.replaceWith(...Array.from(body.childNodes));
        }
    }

    private _promoteMatchingGroupToggle(
        details: HTMLDetailsElement,
        summary: HTMLElement,
        body: HTMLElement,
        label: string,
    ) {
        const firstControl = body.firstElementChild;
        if (!(firstControl instanceof HTMLElement)
            || !firstControl.classList.contains("sunfly-quick-controls__toggle-item")) return;
        const toggle = firstControl.querySelector<HTMLButtonElement>(":scope > .sunfly-quick-controls__toggle");
        if (!toggle || this._normalizeSectionLabel(toggle.textContent) !== this._normalizeSectionLabel(label)) return;
        details.classList.add("sunfly-quick-controls__group--master");
        firstControl.classList.add("sunfly-quick-controls__group-master");
        summary.textContent = "";
        summary.appendChild(firstControl);
        summary.addEventListener("click", (event) => {
            if (!(event.target instanceof Element)
                || !event.target.closest(".sunfly-quick-controls__group-master")) return;
            event.preventDefault();
            event.stopPropagation();
        });
    }

    private _normalizeSectionLabel(value: string | null) {
        return (value ?? "").trim().toLocaleLowerCase();
    }

    private _countSectionControls(root: ParentNode) {
        return root.querySelectorAll(
            ".sunfly-quick-controls__row, .sunfly-quick-controls__toggle-item",
        ).length;
    }

    private _getSectionOpen(id: string, controlCount: number) {
        return this._sectionOpenState.get(id) ?? controlCount <= QUICK_SECTION_AUTO_OPEN_MAX;
    }

    private _setSectionOpen(id: string, open: boolean) {
        this._sectionOpenState.set(id, open);
        const stored: Record<string, boolean> = {};
        this._sectionOpenState.forEach((value, key) => {
            stored[key] = value;
        });
        try {
            window.sessionStorage.setItem(QUICK_SECTION_STATE_KEY, JSON.stringify(stored));
        } catch {
            // UI state remains valid for the current Quick Control instance.
        }
    }

    private _restoreSectionOpenState() {
        try {
            const raw = window.sessionStorage.getItem(QUICK_SECTION_STATE_KEY);
            if (!raw) return;
            const stored = JSON.parse(raw) as Record<string, unknown>;
            Object.entries(stored).forEach(([key, value]) => {
                if (typeof value === "boolean") this._sectionOpenState.set(key, value);
            });
        } catch {
            this._sectionOpenState.clear();
        }
    }

    private _makeRow(
        label: string,
        settingsTarget?: SunFlyQuickControlTargetId,
        runtimeOnlyReason?: string,
    ) {
        const row = document.createElement("div");
        row.className = "sunfly-quick-controls__row";
        if (runtimeOnlyReason) {
            row.dataset.runtimeOnlyReason = runtimeOnlyReason;
            row.title = runtimeOnlyReason;
        }
        const name = document.createElement("span");
        name.className = "sunfly-quick-controls__label";
        name.textContent = label;
        const labelWrap = document.createElement("span");
        labelWrap.className = "sunfly-quick-controls__label-wrap";
        labelWrap.appendChild(name);
        if (settingsTarget) labelWrap.append(this._createSettingsButton(label, settingsTarget));
        row.appendChild(labelWrap);
        this._panel.appendChild(row);
        return row;
    }

    private _createSettingsButton(label: string, settingsTarget: SunFlyQuickControlTargetId) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sunfly-quick-controls__settings-link";
        button.textContent = "↗";
        button.dataset.settingsTarget = settingsTarget;
        button.setAttribute("aria-label", `${label}: open in TwinPeek (открыть настройку)`);
        button.title = "Open setting (Открыть настройку). Right click: focus this group (Правый клик: оставить только эту группу).";
        const revealSettings = (mode: "reveal" | "focus") => {
            this._registry.revealQuickControlTarget(settingsTarget, mode);
            this._closePanel();
        };
        button.addEventListener("click", () => revealSettings("reveal"));
        button.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            event.stopPropagation();
            revealSettings("focus");
        });
        button.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            revealSettings(event.shiftKey ? "focus" : "reveal");
        });
        return button;
    }

    private _queueLive(apply: () => void) {
        this._pendingLiveApply = apply;
        if (this._liveFrame) return;
        this._liveFrame = window.requestAnimationFrame(() => {
            this._liveFrame = 0;
            const pending = this._pendingLiveApply;
            this._pendingLiveApply = null;
            pending?.();
        });
    }

    private _commitLive(apply: () => void) {
        if (this._liveFrame) window.cancelAnimationFrame(this._liveFrame);
        this._liveFrame = 0;
        this._pendingLiveApply = null;
        apply();
    }
}
