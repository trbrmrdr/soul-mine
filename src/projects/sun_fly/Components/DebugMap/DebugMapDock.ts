import { Camera, DataTexture, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import { windowModeToSize } from "../../config";
import options from "../../options";
import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import {
    WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS,
    WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS,
} from "../WorldVisualLab/WorldVisualLabDebugColors";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";
import { DEBUG_MAP_DOCK_INFO } from "./DebugMapDockGuiMeta";

const CONFIG_KEY = "debug_map_dock_config_v1";
const STYLE_ID = "sun-fly-debug-map-dock-style";

export type DebugMapDockMode = "stack" | "tabs" | "overlay";
export type DebugMapDockActive =
    | "world"
    | "ground"
    | "grass"
    | "tree-density"
    | "tree-lod"
    | "wind-density"
    | "wind-vectors"
    | "cloud"
    | "camera";

export type DebugMapDockConfig = {
    enabled: boolean;
    mode: DebugMapDockMode;
    active: DebugMapDockActive;
    world_enabled: boolean;
    ground_mask_enabled: boolean;
    grass_enabled: boolean;
    camera_enabled: boolean;
    size: number;
    overlay_opacity: number;
    legend: boolean;
    update_hz: number;
};

export type DebugMapRect = { x: number; bottom: number; size: number; visible: boolean };

export type DebugMapWorldOverlayContext = {
    ctx: CanvasRenderingContext2D;
    size: number;
    centerFieldX: number;
    centerFieldZ: number;
    worldSize: number;
    worldField: WorldField;
    channel?: DebugMapWorldOverlayChannel;
    fieldToMap: (fieldX: number, fieldZ: number, out: Vector2) => Vector2;
};

export type DebugMapWorldOverlayChannel = "all" | "density" | "vectors";

export type DebugMapAvailability = {
    available: boolean;
    reason?: string;
};

export type DebugMapWorldOverlayProvider = {
    id: string;
    title: string;
    order?: number;
    isEnabled: () => boolean;
    /** Только сохранённый флаг канала владельца; готовность источника описывает availability. */
    isChannelEnabled?: (channel: Exclude<DebugMapWorldOverlayChannel, "all">) => boolean;
    /** Runtime-готовность legacy-provider с единственным каналом карты. */
    availability?: () => DebugMapAvailability;
    /** Runtime-готовность источника, намеренно отделённая от сохранённого D-флага владельца. */
    getChannelAvailability?: (channel: Exclude<DebugMapWorldOverlayChannel, "all">) => DebugMapAvailability;
    draw: (context: DebugMapWorldOverlayContext) => void;
    legendLines?: () => readonly string[];
};

type DebugMapPanelKind = "cpu" | "gpu";

type DebugMapDefinition = {
    id: DebugMapDockActive;
    title: string;
    kind: DebugMapPanelKind;
    order: number;
    channel?: Exclude<DebugMapWorldOverlayChannel, "all">;
};

type DebugMapRuntimeState = {
    enabled: boolean;
    available: boolean;
    reason: string;
};

type DebugMapPanelRecord = {
    definition: DebugMapDefinition;
    panel: HTMLDivElement;
    header: HTMLDivElement;
    body: HTMLDivElement;
    tab: HTMLButtonElement;
    status: HTMLDivElement;
    canvas: HTMLCanvasElement | null;
    ctx: CanvasRenderingContext2D | null;
    pixels: ImageData | null;
};

const DEBUG_MAP_DEFINITIONS: readonly DebugMapDefinition[] = [
    { id: "world", title: "World / Morph", kind: "cpu", order: 10 },
    { id: "ground", title: "Ground Height", kind: "cpu", order: 20 },
    { id: "grass", title: "Grass Density", kind: "cpu", order: 30 },
    { id: "tree-density", title: "Tree Density", kind: "cpu", order: 40 },
    { id: "tree-lod", title: "Tree LOD", kind: "cpu", order: 50 },
    { id: "wind-density", title: "Wind Density", kind: "cpu", order: 60, channel: "density" },
    { id: "wind-vectors", title: "Wind Vectors", kind: "cpu", order: 70, channel: "vectors" },
    { id: "cloud", title: "Cloud State", kind: "gpu", order: 80 },
    { id: "camera", title: "Hero Camera", kind: "gpu", order: 90 },
];

const DEBUG_MAP_IDS = new Set<DebugMapDockActive>(DEBUG_MAP_DEFINITIONS.map(definition => definition.id));

function defaults(): DebugMapDockConfig {
    return {
        enabled: true,
        mode: "stack",
        active: "world",
        world_enabled: true,
        ground_mask_enabled: false,
        grass_enabled: false,
        camera_enabled: true,
        size: 184,
        overlay_opacity: 0.58,
        legend: false,
        update_hz: 5,
    };
}

function normalize(raw: Partial<DebugMapDockConfig> | null | undefined): DebugMapDockConfig {
    const base = defaults();
    const active = typeof raw?.active === "string" && DEBUG_MAP_IDS.has(raw.active as DebugMapDockActive)
        ? raw.active as DebugMapDockActive
        : "world";
    return {
        enabled: raw?.enabled !== false,
        mode: raw?.mode === "tabs" || raw?.mode === "overlay" ? raw.mode : "stack",
        active,
        world_enabled: raw?.world_enabled !== false,
        ground_mask_enabled: raw?.ground_mask_enabled === true,
        grass_enabled: raw?.grass_enabled === true,
        camera_enabled: raw?.camera_enabled !== false,
        size: Math.max(112, Math.min(320, Math.round(Number(raw?.size) || base.size))),
        overlay_opacity: Math.max(0.05, Math.min(1, Number(raw?.overlay_opacity) || base.overlay_opacity)),
        legend: raw?.legend === true,
        update_hz: Math.max(1, Math.min(20, Number(raw?.update_hz) || base.update_hz)),
    };
}

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.sun-fly-debug-map-dock { position:absolute; left:12px; bottom:76px; z-index:9; display:flex; flex-direction:column; align-items:flex-start; gap:5px; pointer-events:none; font:10px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; color:#e7f0ff; }
.sun-fly-debug-map-tabs { display:flex; max-width:min(96vw,760px); flex-wrap:wrap; gap:3px; pointer-events:auto; }
.sun-fly-debug-map-tabs button { border:1px solid rgba(180,205,235,.38); background:rgba(5,10,18,.72); color:inherit; padding:3px 7px; cursor:pointer; opacity:.68; }
.sun-fly-debug-map-tabs button.is-active { opacity:1; border-color:#7fd8ff; background:rgba(12,34,50,.9); }
.sun-fly-debug-map-tabs button.is-enabled:not(.is-active) { opacity:.86; border-color:rgba(116,214,166,.55); }
.sun-fly-debug-map-tabs button:disabled { cursor:not-allowed; opacity:.34; border-style:dashed; }
.sun-fly-debug-map-stack { display:flex; flex-direction:column-reverse; gap:7px; }
.sun-fly-debug-map-stack.is-stack { height:calc(100vh - 100px); flex-wrap:wrap; align-content:flex-start; }
.sun-fly-debug-map-stack.is-overlay { position:relative; display:block; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel { position:absolute; inset:0 auto auto 0; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-header { display:none; }
.sun-fly-debug-map-panel { pointer-events:none; }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-body { border-style:dashed; background:rgba(25,10,12,.74); }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-header { opacity:.62; }
.sun-fly-debug-map-header { display:flex; justify-content:space-between; align-items:center; min-height:18px; padding:0 5px; border:1px solid rgba(180,205,235,.34); border-bottom:0; background:rgba(5,10,18,.8); pointer-events:auto; cursor:pointer; }
.sun-fly-debug-map-body { position:relative; box-sizing:border-box; border:1px solid rgba(180,205,235,.42); background:rgba(3,8,15,.12); overflow:hidden; }
.sun-fly-debug-map-body canvas { display:block; width:100%; height:100%; image-rendering:pixelated; }
.sun-fly-debug-map-status { position:absolute; inset:0; display:none; align-items:center; justify-content:center; box-sizing:border-box; padding:12px; background:rgba(4,8,13,.82); color:#ffb5aa; text-align:center; white-space:normal; }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-status { display:flex; }
`;
    document.head.appendChild(style);
}

export class DebugMapDock {
    readonly config: DebugMapDockConfig;
    private readonly _listeners = new Set<() => void>();
    private _root: HTMLDivElement | null = null;
    private _tabs: HTMLDivElement | null = null;
    private _stack: HTMLDivElement | null = null;
    private readonly _panels = new Map<DebugMapDockActive, DebugMapPanelRecord>();
    private readonly _mapStates = new Map<DebugMapDockActive, DebugMapRuntimeState>();
    private _folder: FolderApi | null = null;
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    private _drawCooldown = 0;
    private readonly _worldOverlayProviders = new Map<string, DebugMapWorldOverlayProvider>();
    private readonly _worldOverlayContext: DebugMapWorldOverlayContext = {
        ctx: null as unknown as CanvasRenderingContext2D,
        size: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        worldSize: 1,
        worldField: null as unknown as WorldField,
        channel: "all",
        fieldToMap: (fieldX, fieldZ, out) => this._fieldToWorldMap(fieldX, fieldZ, out),
    };
    private readonly _heroField = new Vector2();
    private readonly _cameraField = new Vector2();
    private readonly _mapCenterField = new Vector2();
    private readonly _cameraWorld = new Vector3();
    private readonly _cameraForward = new Vector3();
    private readonly _sunDirection = new Vector3();

    constructor() {
        this.config = normalize(options.Read(CONFIG_KEY, defaults(), true));
        DEBUG_MAP_DEFINITIONS.forEach(definition => {
            this._mapStates.set(definition.id, {
                enabled: this._legacyConfigEnabled(definition.id),
                available: false,
                reason: "Источник ещё не подключён",
            });
        });
    }

    subscribeConfig(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    registerWorldOverlayProvider(provider: DebugMapWorldOverlayProvider) {
        this._worldOverlayProviders.set(provider.id, provider);
        this._drawCooldown = 0;
        return () => {
            if (this._worldOverlayProviders.get(provider.id) !== provider) return;
            this._worldOverlayProviders.delete(provider.id);
            this._drawCooldown = 0;
        };
    }

    attach(parent: HTMLElement | null | undefined) {
        if (!parent || this._root) return;
        ensureStyle();
        if (!parent.style.position) parent.style.position = "relative";
        const root = document.createElement("div");
        root.className = "sun-fly-debug-map-dock";
        const tabs = document.createElement("div");
        tabs.className = "sun-fly-debug-map-tabs";
        const stack = document.createElement("div");
        stack.className = "sun-fly-debug-map-stack";
        root.append(tabs, stack);
        parent.appendChild(root);
        this._root = root;
        this._tabs = tabs;
        this._stack = stack;

        DEBUG_MAP_DEFINITIONS
            .slice()
            .sort((a, b) => a.order - b.order)
            .forEach(definition => this._createPanel(definition));
        this._syncLayout();
    }

    private _createPanel(definition: DebugMapDefinition) {
        const panel = document.createElement("div");
        panel.className = "sun-fly-debug-map-panel";
        panel.dataset.mapId = definition.id;
        panel.dataset.mapKind = definition.kind;
        panel.style.zIndex = String(definition.kind === "gpu" ? 1 : 10 + definition.order);
        const header = document.createElement("div");
        header.className = "sun-fly-debug-map-header";
        header.textContent = definition.title;
        header.addEventListener("click", () => this._activateMap(definition.id));
        const body = document.createElement("div");
        body.className = "sun-fly-debug-map-body";
        if (definition.kind === "gpu") body.style.background = "transparent";
        let canvas: HTMLCanvasElement | null = null;
        let ctx: CanvasRenderingContext2D | null = null;
        if (definition.kind === "cpu") {
            canvas = document.createElement("canvas");
            ctx = canvas.getContext("2d");
            body.appendChild(canvas);
        }
        const status = document.createElement("div");
        status.className = "sun-fly-debug-map-status";
        status.textContent = "Источник недоступен";
        body.appendChild(status);
        panel.append(header, body);
        this._stack!.appendChild(panel);
        const tab = document.createElement("button");
        tab.type = "button";
        tab.textContent = definition.title;
        tab.dataset.mapId = definition.id;
        tab.addEventListener("click", () => this._activateMap(definition.id));
        this._tabs!.appendChild(tab);
        this._panels.set(definition.id, {
            definition,
            panel,
            header,
            body,
            tab,
            status,
            canvas,
            ctx,
            pixels: null,
        });
    }

    initGUI(
        cloudField: CloudField | null,
        parentFolder: FolderApi = options.gui as unknown as FolderApi,
        parentAncestors: FolderApi[] = [],
    ) {
        if (this._folder) return this._folder;
        const folder = this._folder = parentFolder.addFolder({ title: "Debug Maps", expanded: false });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: defaults,
            onReset: () => { this._save(); this._syncLayout(); this._emit(); },
            tooltip: "Reset debug map dock",
        });
        const onChange = () => { this._drawCooldown = 0; this._save(); this._syncLayout(); this._emit(); };
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "dock enabled" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: this.config as unknown as Record<string, any>, key: "enabled", onChange, tooltip: "Debug map dock" });
        const modeBinding = folder.addInput(this.config, "mode", { label: "layout", options: { Stack: "stack", Tabs: "tabs", Overlay: "overlay" } }).on("change", onChange);
        const activeBinding = folder.addInput(this.config, "active", {
            label: "active map / GPU base",
            options: {
                "World / Morph": "world",
                "Ground Height": "ground",
                "Grass Density": "grass",
                "Tree Density": "tree-density",
                "Tree LOD": "tree-lod",
                "Wind Density": "wind-density",
                "Wind Vectors": "wind-vectors",
                "Cloud State": "cloud",
                "Hero Camera": "camera",
            },
        }).on("change", onChange);
        const worldBinding = folder.addInput(this.config, "world_enabled", { label: "World / Morph" }).on("change", onChange);
        const groundBinding = folder.addInput(this.config, "ground_mask_enabled", { label: "Ground Height Mask" }).on("change", onChange);
        const grassBinding = folder.addInput(this.config, "grass_enabled", { label: "Grass density" }).on("change", onChange);
        const cameraBinding = folder.addInput(this.config, "camera_enabled", { label: "Hero camera panel" }).on("change", onChange);
        let cloudBinding: { element: HTMLElement } | null = null;
        if (cloudField) {
            cloudBinding = folder.addInput(cloudField.config.state_field, "debug_map_enabled", { label: "Cloud state" }).on("change", () => {
                if (cloudField.config.state_field.debug_map_enabled) cloudField.config.state_field.enabled = true;
                cloudField.saveConfig();
                this._drawCooldown = 0;
                this._syncLayout();
                this._emit();
            });
        }
        const sizeBinding = folder.addInput(this.config, "size", { label: "map size", min: 112, max: 320, step: 1 }).on("change", onChange);
        const opacityBinding = folder.addInput(this.config, "overlay_opacity", { label: "overlay opacity", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
        const updateHzBinding = folder.addInput(this.config, "update_hz", { label: "World map Hz", min: 1, max: 20, step: 1 }).on("change", onChange);
        addConfigDescriptionList({ folder, expanded: false, items: DEBUG_MAP_DOCK_INFO });
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        const registerTarget = (id: SunFlyQuickControlTargetId, target: { element: HTMLElement }) => {
            this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder],
                target,
            }));
        };
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugDockEnabled, enabledBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugMode, modeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugActive, activeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugWorld, worldBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugGround, groundBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugGrass, grassBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugCamera, cameraBinding);
        if (cloudBinding) registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugCloud, cloudBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugSize, sizeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugOverlayOpacity, opacityBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugUpdateHz, updateHzBinding);
        return folder;
    }

    applyConfig(patch: Partial<DebugMapDockConfig>, commit = true) {
        const previousSize = this.config.size;
        Object.assign(this.config, normalize({ ...this.config, ...patch }));
        if (this.config.size !== previousSize) {
            this._panels.forEach(panel => { panel.pixels = null; });
        }
        this._drawCooldown = 0;
        this._syncLayout();
        if (commit) {
            this._save();
            (this._folder as any)?.refresh?.();
            this._emit();
        }
    }

    private _save() {
        options.Set(CONFIG_KEY, this.config);
    }

    private _activateMap(id: DebugMapDockActive) {
        const state = this._mapStates.get(id);
        if (!state?.enabled || !state.available) return;
        this.config.active = id;
        this._drawCooldown = 0;
        this._save();
        (this._folder as any)?.refresh?.();
        this._syncLayout();
        this._emit();
    }

    private _legacyConfigEnabled(id: DebugMapDockActive) {
        if (id === "world") return this.config.world_enabled;
        if (id === "ground") return this.config.ground_mask_enabled;
        if (id === "grass") return this.config.grass_enabled;
        if (id === "camera") return this.config.camera_enabled;
        return false;
    }

    private _setMapState(id: DebugMapDockActive, state: DebugMapRuntimeState) {
        const previous = this._mapStates.get(id);
        if (previous
            && previous.enabled === state.enabled
            && previous.available === state.available
            && previous.reason === state.reason) return false;
        this._mapStates.set(id, state);
        return true;
    }

    private _updateMapStates(
        worldField: WorldField,
        grass: Grass | null,
        worldVisualLab: WorldVisualLab | null,
        cloudField: CloudField | null,
        heroCameraAvailable: boolean,
    ) {
        let changed = false;
        changed = this._setMapState("world", {
            enabled: this.config.world_enabled,
            available: true,
            reason: this.config.world_enabled ? "" : "Карта World / Morph выключена в Debug Maps",
        }) || changed;

        const groundAvailable = worldField.isGroundHeightMaskEnabled();
        changed = this._setMapState("ground", {
            enabled: this.config.ground_mask_enabled,
            available: groundAvailable,
            reason: !this.config.ground_mask_enabled
                ? "Ground Height выключена в Debug Maps"
                : groundAvailable ? "" : "Morph / Ground Height Mask выключена у владельца",
        }) || changed;

        const grassAvailable = grass?.isDensityMapEnabled() === true;
        const grassDebugEnabled = grass?.config.tree.camera_tiles.debug.enabled === true;
        const grassEnabled = this.config.grass_enabled && grassDebugEnabled;
        changed = this._setMapState("grass", {
            enabled: grassEnabled,
            available: grassAvailable,
            reason: !grass
                ? "Grass не создан"
                : !grassAvailable
                    ? "Grass Density Map выключена у владельца"
                    : !this.config.grass_enabled
                        ? "Grass Density выключена в Debug Maps"
                        : !grassDebugEnabled ? "Grass / Density Map D выключен" : "",
        }) || changed;

        const treeConfig = worldVisualLab?.config.trees;
        const treeDensityEnabled = treeConfig?.density_debug === true;
        const treeDensityAvailable = worldVisualLab !== null
            && treeConfig?.enabled === true
            && treeConfig.chunk_lod_enabled === true;
        changed = this._setMapState("tree-density", {
            enabled: treeDensityEnabled,
            available: treeDensityAvailable,
            reason: !worldVisualLab
                ? "World Visual Lab не создан"
                : !treeDensityEnabled
                    ? "Trees / Density Map D выключен"
                    : treeConfig?.enabled !== true
                        ? "Tree Layer выключен"
                        : treeConfig.chunk_lod_enabled !== true ? "Tree Chunk LOD выключен" : "",
        }) || changed;

        const treeLodEnabled = treeConfig?.lod_debug === true;
        const treeLodAvailable = worldVisualLab !== null && treeConfig?.chunk_lod_enabled === true;
        changed = this._setMapState("tree-lod", {
            enabled: treeLodEnabled,
            available: treeLodAvailable,
            reason: !worldVisualLab
                ? "World Visual Lab не создан"
                : !treeLodEnabled
                    ? "Trees / Chunk LOD D выключен"
                    : treeConfig?.chunk_lod_enabled !== true ? "Tree Chunk LOD выключен" : "",
        }) || changed;

        changed = this._setMapState("wind-density", this._getWindMapState("density")) || changed;
        changed = this._setMapState("wind-vectors", this._getWindMapState("vectors")) || changed;

        const cloudEnabled = cloudField?.config.state_field.debug_map_enabled === true;
        const cloudAvailable = cloudField?.config.enabled === true
            && cloudField.config.state_field.enabled === true;
        changed = this._setMapState("cloud", {
            enabled: cloudEnabled,
            available: cloudAvailable,
            reason: !cloudField
                ? "CloudField не создан"
                : !cloudEnabled
                    ? "Cloud State Map выключена у владельца"
                    : cloudField.config.enabled !== true
                        ? "CloudField выключен"
                        : cloudField.config.state_field.enabled !== true ? "Cloud State Field выключен" : "",
        }) || changed;

        changed = this._setMapState("camera", {
            enabled: this.config.camera_enabled,
            available: heroCameraAvailable,
            reason: !this.config.camera_enabled
                ? "Hero Camera выключена в Debug Maps"
                : heroCameraAvailable ? "" : "Hero Camera debug mode недоступен",
        }) || changed;
        return changed;
    }

    private _getWindMapState(channel: Exclude<DebugMapWorldOverlayChannel, "all">): DebugMapRuntimeState {
        const providers = Array.from(this._worldOverlayProviders.values());
        if (providers.length === 0) {
            return { enabled: false, available: false, reason: "World Wind provider не зарегистрирован" };
        }
        const entries = providers.map(provider => ({
            provider,
            enabled: provider.isChannelEnabled
                ? provider.isChannelEnabled(channel)
                : provider.isEnabled(),
            state: provider.getChannelAvailability?.(channel)
                ?? provider.availability?.()
                ?? { available: true },
        }));
        const enabled = entries.some(entry => entry.enabled);
        const available = entries.some(entry => entry.enabled && entry.state.available);
        const firstUnavailableReason = entries.find(entry => entry.enabled && !entry.state.available)?.state.reason;
        return {
            enabled,
            available,
            reason: !enabled
                ? `World Wind / ${channel === "density" ? "Map Density" : "Map Vectors"} D выключен`
                : available ? "" : firstUnavailableReason || "World Wind source недоступен",
        };
    }

    private _syncLayout() {
        if (!this._root) return;
        const tabsMode = this.config.mode === "tabs";
        const overlayMode = this.config.mode === "overlay";
        const selectable = DEBUG_MAP_DEFINITIONS.filter(definition => {
            const state = this._mapStates.get(definition.id);
            return state?.enabled === true && state.available === true;
        });
        const previousActive = this.config.active;
        const activeState = this._mapStates.get(this.config.active);
        if ((tabsMode || overlayMode) && (!activeState?.enabled || !activeState.available)) {
            const fallback = overlayMode
                ? selectable.find(definition => definition.kind === "gpu") ?? selectable[0]
                : selectable[0];
            if (fallback) this.config.active = fallback.id;
        }
        if (this.config.active !== previousActive) (this._folder as any)?.refresh?.();
        const activeDefinition = DEBUG_MAP_DEFINITIONS.find(definition => definition.id === this.config.active);
        const gpuBaseActive = overlayMode
            && activeDefinition?.kind === "gpu"
            && this._mapStates.get(activeDefinition.id)?.enabled === true
            && this._mapStates.get(activeDefinition.id)?.available === true;
        const hasStackPanel = DEBUG_MAP_DEFINITIONS.some(definition => this._mapStates.get(definition.id)?.enabled === true);
        this._root.style.display = this.config.enabled && (tabsMode || overlayMode || hasStackPanel) ? "flex" : "none";
        if (this._tabs) this._tabs.style.display = tabsMode || overlayMode ? "flex" : "none";
        if (this._stack) {
            this._stack.classList.toggle("is-overlay", overlayMode);
            this._stack.classList.toggle("is-stack", !tabsMode && !overlayMode);
            this._stack.classList.toggle("is-tabs", tabsMode);
            this._stack.style.width = overlayMode ? `${this.config.size}px` : "";
            this._stack.style.height = overlayMode ? `${this.config.size}px` : "";
        }
        this._panels.forEach(record => {
            const state = this._mapStates.get(record.definition.id) ?? {
                enabled: false,
                available: false,
                reason: "Источник не зарегистрирован",
            };
            const usable = state.enabled && state.available;
            const isActive = record.definition.id === this.config.active;
            const visible = !this.config.enabled
                ? false
                : tabsMode
                    ? usable && isActive
                    : overlayMode
                        ? record.definition.kind === "gpu"
                            ? usable && isActive
                            : usable
                        : state.enabled;
            record.panel.style.display = visible ? "block" : "none";
            record.panel.classList.toggle("is-unavailable", state.enabled && !state.available);
            record.panel.dataset.available = state.available ? "true" : "false";
            record.status.textContent = state.reason || "Источник недоступен";
            record.body.style.width = `${this.config.size}px`;
            record.body.style.height = `${this.config.size}px`;
            record.tab.style.display = "block";
            record.tab.disabled = !usable;
            record.tab.classList.toggle("is-active", usable && isActive);
            record.tab.classList.toggle("is-enabled", state.enabled);
            record.tab.title = usable
                ? `${record.definition.title}: доступно`
                : `${record.definition.title}: ${state.reason || (state.enabled ? "источник недоступен" : "выключено владельцем")}`;
            if (record.canvas) {
                record.canvas.style.opacity = gpuBaseActive ? String(this.config.overlay_opacity) : "1";
                record.canvas.style.mixBlendMode = overlayMode ? "screen" : "normal";
            }
        });
    }

    update(delta: number, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null, heroCameraAvailable = false) {
        if (this._updateMapStates(worldField, grass, worldVisualLab, cloudField, heroCameraAvailable)) {
            this._syncLayout();
            this._emit();
        }
        this._drawCooldown -= Math.max(0, delta);
        if (!this.config.enabled || this._drawCooldown > 0) return;
        const visibleCpuMaps = DEBUG_MAP_DEFINITIONS.filter(definition => {
            if (definition.kind !== "cpu") return false;
            const record = this._panels.get(definition.id);
            const state = this._mapStates.get(definition.id);
            return record?.panel.style.display !== "none" && state?.enabled === true && state.available === true;
        });
        if (visibleCpuMaps.length === 0) return;
        this._drawCooldown = 1 / this.config.update_hz;
        visibleCpuMaps.forEach(definition => {
            this._drawCpuMap(definition, worldField, morphMesh, grass, worldVisualLab, heroWorld, heroMotion, camera, cloudField);
        });
    }

    getCloudMapRect(renderCanvas: HTMLCanvasElement): DebugMapRect | null {
        return this._getGpuPanelRect(this._panels.get("cloud"), renderCanvas, true) as DebugMapRect | null;
    }

    getHeroCameraRect(renderCanvas: HTMLCanvasElement) {
        return this._getGpuPanelRect(this._panels.get("camera"), renderCanvas, false);
    }

    private _getGpuPanelRect(record: DebugMapPanelRecord | undefined, renderCanvas: HTMLCanvasElement, physicalPixels: boolean) {
        if (!record || record.panel.style.display === "none" || record.panel.dataset.available !== "true") return null;
        const map = record.body.getBoundingClientRect();
        const canvas = renderCanvas.getBoundingClientRect();
        if (map.width <= 0 || canvas.width <= 0) return null;
        const scaleX = physicalPixels ? renderCanvas.width / canvas.width : 1;
        const scaleY = physicalPixels ? renderCanvas.height / canvas.height : 1;
        return {
            x: (map.left - canvas.left) * scaleX,
            bottom: (canvas.bottom - map.bottom) * scaleY,
            width: map.width * scaleX,
            height: map.height * scaleY,
            size: Math.min(map.width * scaleX, map.height * scaleY),
            visible: true,
        };
    }

    private _drawCpuMap(definition: DebugMapDefinition, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null) {
        const record = this._panels.get(definition.id);
        const canvas = record?.canvas;
        const ctx = record?.ctx;
        if (!canvas || !ctx) return;
        const size = this.config.size;
        if (canvas.width !== size || canvas.height !== size) {
            canvas.width = size;
            canvas.height = size;
            record.pixels = null;
        }
        const texture = worldField.heightTexture;
        const image = texture instanceof DataTexture ? texture.image : null;
        const source = image?.data as Uint8Array | undefined;
        const sourceWidth = Number(image?.width) || 0;
        const textureWorldSize = Math.max(1, worldField.heightTextureSize || worldField.chunkConfig.chunkSize);
        const mapCenter = worldField.getHeightTextureCenterField(this._mapCenterField);
        const textureCenterX = mapCenter.x;
        const textureCenterZ = mapCenter.y;
        const cloudAligned = this.config.mode === "overlay"
            && this.config.active === "cloud"
            && (cloudField?.getStateMapWorldSize() ?? 0) > 0;
        if (cloudAligned) {
            camera.getWorldPosition(this._cameraWorld);
            worldField.worldToFieldPosition(this._cameraWorld, this._cameraField);
        }
        const centerX = cloudAligned ? this._cameraField.x : textureCenterX;
        const centerZ = cloudAligned ? this._cameraField.y : textureCenterZ;
        const worldSize = cloudAligned
            ? Math.max(1, cloudField?.getStateMapWorldSize() ?? 0)
            : textureWorldSize;
        const treeConfig = worldVisualLab?.config.trees;
        const pixelMap = definition.id === "world"
            || definition.id === "ground"
            || definition.id === "grass"
            || definition.id === "tree-density";
        if (pixelMap) {
            const pixels = record.pixels ??= ctx.createImageData(size, size);
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const fieldX = centerX - worldSize * 0.5 + (x + 0.5) / size * worldSize;
                    const fieldZ = centerZ + worldSize * 0.5 - (y + 0.5) / size * worldSize;
                    const i = (y * size + x) * 4;
                    let r = 0;
                    let g = 0;
                    let b = 0;
                    let a = 0;
                    if (definition.id === "world") {
                        const sourceU = (fieldX - (textureCenterX - textureWorldSize * 0.5)) / textureWorldSize;
                        const sourceV = (textureCenterZ + textureWorldSize * 0.5 - fieldZ) / textureWorldSize;
                        const insideTexture = sourceU >= 0 && sourceU <= 1 && sourceV >= 0 && sourceV <= 1;
                        const sx = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.max(0, Math.floor(sourceU * sourceWidth))) : 0;
                        const sy = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.max(0, Math.floor(sourceV * sourceWidth))) : 0;
                        const h = source && sourceWidth > 0 && insideTexture ? source[(sy * sourceWidth + sx) * 4] / 255 : 0.12;
                        const low = Math.max(0, Math.min(1, h * 1.65));
                        const high = Math.max(0, Math.min(1, (h - 0.46) * 2.4));
                        r = 28 + low * 78 + high * 72;
                        g = 45 + low * 104 - high * 18;
                        b = 34 + low * 48 + high * 66;
                        a = 255;
                    } else if (definition.id === "ground") {
                        const density = worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
                        r = 238;
                        g = 174;
                        b = 48;
                        a = 28 + density * 227;
                    } else if (definition.id === "grass" && grass) {
                        const density = grass.sampleDensityMapAtField(fieldX, fieldZ, worldField.chunkConfig.chunkSize);
                        r = 28;
                        g = 224;
                        b = 72;
                        a = 22 + density * 233;
                    } else if (definition.id === "tree-density" && worldVisualLab) {
                        const density = worldVisualLab.sampleTreeDensityAtField(fieldX, fieldZ);
                        const empty = WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.empty.rgb;
                        const full = WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.full.rgb;
                        r = empty[0] + (full[0] - empty[0]) * density;
                        g = empty[1] + (full[1] - empty[1]) * density;
                        b = empty[2] + (full[2] - empty[2]) * density;
                        a = 32 + density * 223;
                    }
                    pixels.data[i] = Math.round(r);
                    pixels.data[i + 1] = Math.round(g);
                    pixels.data[i + 2] = Math.round(b);
                    pixels.data[i + 3] = Math.round(a);
                }
            }
            ctx.putImageData(pixels, 0, 0);
        } else {
            ctx.clearRect(0, 0, size, size);
        }

        const toMap = (fieldX: number, fieldZ: number) => ({
            x: (fieldX - (centerX - worldSize * 0.5)) / worldSize * size,
            y: (centerZ + worldSize * 0.5 - fieldZ) / worldSize * size,
        });

        this._worldOverlayContext.ctx = ctx;
        this._worldOverlayContext.size = size;
        this._worldOverlayContext.centerFieldX = centerX;
        this._worldOverlayContext.centerFieldZ = centerZ;
        this._worldOverlayContext.worldSize = worldSize;
        this._worldOverlayContext.worldField = worldField;
        this._worldOverlayContext.channel = definition.channel ?? "all";
        if (definition.channel) {
            this._getActiveWorldOverlayProviders(definition.channel).forEach(provider => {
                provider.draw(this._worldOverlayContext);
            });
        }

        if (definition.id === "world") {
            const chunks = Math.max(1, Math.round(worldSize / worldField.chunkConfig.chunkSize));
            ctx.strokeStyle = "rgba(220,235,255,.20)";
            ctx.lineWidth = 1;
            for (let i = 0; i <= chunks; i++) {
                const p = i / chunks * size;
                ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
            }

            const drawLod = (windowMode: number, color: string, inset = 0) => {
                const width = windowModeToSize(windowMode) * worldField.chunkConfig.chunkSize / worldSize * size;
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.5;
                ctx.strokeRect((size - width) * 0.5 + inset, (size - width) * 0.5 + inset, width - inset * 2, width - inset * 2);
            };
            if (morphMesh.config.lod.enabled) {
                drawLod(morphMesh.config.lod.far_window, "rgba(255,92,92,.88)");
                drawLod(morphMesh.config.lod.mid_window, "rgba(255,216,76,.94)");
                drawLod(morphMesh.config.lod.near_window, "rgba(85,255,128,.96)");
            } else {
                drawLod(morphMesh.config.surface.ch_size, "rgba(255,92,92,.88)");
                drawLod(morphMesh.config.surface.ch_size_c, "rgba(85,255,128,.96)");
            }

            const scatter = morphMesh.config.environment.scatter;
            if (scatter.debug_enabled) {
                const drawScatterRadius = (radius: number, color: string, dashed = false) => {
                    const width = (radius * 2 + 1) * worldField.chunkConfig.chunkSize / worldSize * size;
                    ctx.save();
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 2;
                    ctx.setLineDash(dashed ? [4, 3] : []);
                    ctx.strokeRect((size - width) * 0.5, (size - width) * 0.5, width, width);
                    ctx.restore();
                };
                drawScatterRadius(scatter.near_chunks, "rgba(72,255,122,.96)");
                drawScatterRadius(scatter.mid_chunks, "rgba(255,207,74,.96)");
                drawScatterRadius(scatter.mid_chunks + scatter.preload_chunks, "rgba(154,114,255,.96)", true);
                morphMesh.getScatterDebugChunks().forEach(chunk => {
                    const point = toMap(chunk.centerX, chunk.centerZ);
                    ctx.fillStyle = chunk.band === "near" ? "#48ff7a" : chunk.band === "mid" ? "#ffcf4a" : "#9a72ff";
                    ctx.globalAlpha = chunk.band === "preload" ? 0.55 : Math.max(0.25, chunk.fade);
                    ctx.fillRect(point.x - 1.5, point.y - 1.5, 3, 3);
                });
                ctx.globalAlpha = 1;
            }
        }

        if (definition.id === "tree-lod" && treeConfig?.lod_debug) {
            const chunkSize = Math.max(1, worldField.chunkConfig.chunkSize);
            const centerField = treeConfig.chunk_lod_enabled
                ? this._heroField.set(worldField.chunkDebug.centerFieldX, worldField.chunkDebug.centerFieldZ)
                : worldField.worldToFieldPosition(morphMesh.position, this._heroField);
            const treeCenter = toMap(centerField.x, centerField.y);
            const drawTreeWindow = (widthWorld: number, color: string, dashed = false) => {
                const width = widthWorld / worldSize * size;
                ctx.save();
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.5;
                ctx.setLineDash(dashed ? [5, 3] : []);
                ctx.strokeRect(treeCenter.x - width * 0.5, treeCenter.y - width * 0.5, width, width);
                ctx.restore();
            };
            if (treeConfig.chunk_lod_enabled) {
                const widthForRadius = (radius: number) => (radius * 2 + 1) * chunkSize;
                drawTreeWindow(widthForRadius(treeConfig.far_chunks + treeConfig.preload_chunks), WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.preload.stroke, true);
                drawTreeWindow(widthForRadius(treeConfig.far_chunks), WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.far.stroke);
                drawTreeWindow(widthForRadius(treeConfig.mid_chunks), WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.mid.stroke);
                drawTreeWindow(widthForRadius(treeConfig.near_chunks), WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.near.stroke);
                if (treeConfig.clear_radius_ch > 0) {
                    drawTreeWindow(treeConfig.clear_radius_ch * 2 * chunkSize, WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.clear.stroke, true);
                }
                worldVisualLab?.getTreeLodDebugChunks().forEach(chunk => {
                    const point = toMap(chunk.centerX, chunk.centerZ);
                    ctx.fillStyle = chunk.readyInstances > 0
                        ? WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS[chunk.band].solid
                        : WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.waiting.solid;
                    ctx.globalAlpha = Math.max(0.12, chunk.fade * chunk.assetFade);
                    ctx.fillRect(point.x - 2, point.y - 2, 4, 4);
                });
                worldVisualLab?.forEachTreeLodDebugPoint((fieldX, fieldZ, band, fade, ready) => {
                    const point = toMap(fieldX, fieldZ);
                    if (point.x < 0 || point.x > size || point.y < 0 || point.y > size) return;
                    ctx.fillStyle = ready
                        ? WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS[band].solid
                        : WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS.waiting.solid;
                    ctx.globalAlpha = ready
                        ? Math.max(band === "preload" ? 0.16 : 0.1, fade)
                        : 0.42;
                    const radius = fade > 0.98 ? 1.25 : 1;
                    ctx.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
                });
                ctx.globalAlpha = 1;
            }
        }

        if (definition.id === "world") {
            const drawArrow = (x: number, y: number, dx: number, dy: number, color: string, label: string, length = 18) => {
                const n = Math.hypot(dx, dy) || 1;
                const ex = x + dx / n * length;
                const ey = y + dy / n * length;
                ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
                ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
                ctx.font = "9px ui-monospace,monospace"; ctx.fillText(label, x + 5, y - 5);
            };

            camera.getWorldPosition(this._cameraWorld);
            worldField.worldToFieldPosition(this._cameraWorld, this._cameraField);
            camera.getWorldDirection(this._cameraForward);
            const cameraPoint = toMap(this._cameraField.x, this._cameraField.y);
            drawArrow(cameraPoint.x, cameraPoint.y, this._cameraForward.x, -this._cameraForward.z, "#ffffff", "Cam", 22);

            if (heroWorld) {
                worldField.worldToFieldPosition(heroWorld, this._heroField);
                const heroPoint = toMap(this._heroField.x, this._heroField.y);
                const motion = heroMotion ?? this._cameraForward;
                drawArrow(heroPoint.x, heroPoint.y, motion.x, -motion.z, "#2ee8ff", "Hero", 20);
            }

            const wind = morphMesh.config.environment.wind;
            const windRad = wind.direction * Math.PI / 180;
            drawArrow(14, size - 15, Math.cos(windRad), -Math.sin(windRad), "#ffd34d", "Legacy", 18);
            const sunRuntime = cloudField?.getSunRuntime(this._sunDirection);
            const sunDirection = morphMesh.config.environment.sun.source === "cloud_timeline" && sunRuntime
                ? sunRuntime.direction
                : this._sunDirection.set(
                    Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180) * Math.cos(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
                    Math.sin(morphMesh.config.environment.sun.elevation * Math.PI / 180),
                    Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180) * Math.sin(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
                );
            drawArrow(size - 34, 16, sunDirection.x, -sunDirection.z, "#ffb45d", "Sun", 18);
        }
    }

    dispose() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        this._root?.remove();
        this._root = null;
        this._tabs = null;
        this._stack = null;
        this._panels.clear();
        this._folder = null;
        this._worldOverlayProviders.clear();
        this._listeners.clear();
    }

    private _emit() {
        this._listeners.forEach(listener => listener());
    }

    private _fieldToWorldMap(fieldX: number, fieldZ: number, out: Vector2) {
        const context = this._worldOverlayContext;
        return out.set(
            (fieldX - (context.centerFieldX - context.worldSize * 0.5)) / context.worldSize * context.size,
            (context.centerFieldZ + context.worldSize * 0.5 - fieldZ) / context.worldSize * context.size,
        );
    }

    private _getActiveWorldOverlayProviders(channel: Exclude<DebugMapWorldOverlayChannel, "all">) {
        return Array.from(this._worldOverlayProviders.values())
            .filter(provider => {
                const enabled = provider.isChannelEnabled
                    ? provider.isChannelEnabled(channel)
                    : provider.isEnabled();
                const availability = provider.getChannelAvailability?.(channel)
                    ?? provider.availability?.()
                    ?? { available: true };
                return enabled && availability.available;
            })
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
}
