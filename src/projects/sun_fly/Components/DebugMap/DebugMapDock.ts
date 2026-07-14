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
export type DebugMapDockActive = "world" | "cloud" | "camera";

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
    fieldToMap: (fieldX: number, fieldZ: number, out: Vector2) => Vector2;
};

export type DebugMapWorldOverlayProvider = {
    id: string;
    title: string;
    order?: number;
    isEnabled: () => boolean;
    draw: (context: DebugMapWorldOverlayContext) => void;
    legendLines?: () => readonly string[];
};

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
    return {
        enabled: raw?.enabled !== false,
        mode: raw?.mode === "tabs" || raw?.mode === "overlay" ? raw.mode : "stack",
        active: raw?.active === "cloud" || raw?.active === "camera" ? raw.active : "world",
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
.sun-fly-debug-map-tabs { display:flex; gap:3px; pointer-events:auto; }
.sun-fly-debug-map-tabs button { border:1px solid rgba(180,205,235,.38); background:rgba(5,10,18,.72); color:inherit; padding:3px 7px; cursor:pointer; opacity:.68; }
.sun-fly-debug-map-tabs button.is-active { opacity:1; border-color:#7fd8ff; background:rgba(12,34,50,.9); }
.sun-fly-debug-map-stack { display:flex; flex-direction:column-reverse; gap:7px; }
.sun-fly-debug-map-stack.is-overlay { position:relative; display:block; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel { position:absolute; inset:0 auto auto 0; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-header { display:none; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel[data-map-id="world"] { z-index:2; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel[data-map-id="cloud"],
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel[data-map-id="camera"] { z-index:1; }
.sun-fly-debug-map-panel { pointer-events:none; }
.sun-fly-debug-map-header { display:flex; justify-content:space-between; align-items:center; min-height:18px; padding:0 5px; border:1px solid rgba(180,205,235,.34); border-bottom:0; background:rgba(5,10,18,.8); pointer-events:auto; cursor:pointer; }
.sun-fly-debug-map-body { position:relative; box-sizing:border-box; border:1px solid rgba(180,205,235,.42); background:rgba(3,8,15,.12); overflow:hidden; }
.sun-fly-debug-map-body canvas { display:block; width:100%; height:100%; image-rendering:pixelated; }
.sun-fly-debug-map-legend { position:absolute; left:5px; bottom:5px; padding:4px 5px; background:rgba(2,7,12,.76); white-space:pre; pointer-events:none; }
`;
    document.head.appendChild(style);
}

export class DebugMapDock {
    readonly config: DebugMapDockConfig;
    private _root: HTMLDivElement | null = null;
    private _tabs: HTMLDivElement | null = null;
    private _stack: HTMLDivElement | null = null;
    private _worldPanel: HTMLDivElement | null = null;
    private _worldHeader: HTMLDivElement | null = null;
    private _worldTab: HTMLButtonElement | null = null;
    private _worldBody: HTMLDivElement | null = null;
    private _worldCanvas: HTMLCanvasElement | null = null;
    private _worldCtx: CanvasRenderingContext2D | null = null;
    private _worldPixels: ImageData | null = null;
    private _cloudPanel: HTMLDivElement | null = null;
    private _cloudBody: HTMLDivElement | null = null;
    private _cameraPanel: HTMLDivElement | null = null;
    private _cameraBody: HTMLDivElement | null = null;
    private _legend: HTMLDivElement | null = null;
    private _folder: FolderApi | null = null;
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    private _drawCooldown = 0;
    private _cloudAvailable = false;
    private _cameraAvailable = false;
    private _treeOverlayAvailable = false;
    private _externalWorldOverlayAvailable = false;
    private _worldLayerLabel = "";
    private readonly _worldOverlayProviders = new Map<string, DebugMapWorldOverlayProvider>();
    private readonly _worldOverlayContext: DebugMapWorldOverlayContext = {
        ctx: null as unknown as CanvasRenderingContext2D,
        size: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        worldSize: 1,
        worldField: null as unknown as WorldField,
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

        const world = this._createPanel("world", "World / Morph / Grass", true);
        this._worldPanel = world.panel;
        this._worldHeader = world.header;
        this._worldTab = world.tab;
        this._worldBody = world.body;
        this._worldCanvas = document.createElement("canvas");
        this._worldCtx = this._worldCanvas.getContext("2d");
        world.body.appendChild(this._worldCanvas);
        const legend = document.createElement("div");
        legend.className = "sun-fly-debug-map-legend";
        legend.textContent = "N near  M mid  F far  P preload\nA ground alpha  G grass density\nTD tree density: dark 0 → green 1\nTL tree load zones / candidates\nH hero  C camera\nS sun   W surface legacy wind";
        world.body.appendChild(legend);
        this._legend = legend;

        const cloud = this._createPanel("cloud", "Cloud state", false);
        this._cloudPanel = cloud.panel;
        this._cloudBody = cloud.body;
        const camera = this._createPanel("camera", "Hero camera", false);
        this._cameraPanel = camera.panel;
        this._cameraBody = camera.body;
        this._syncLayout();
    }

    private _createPanel(id: "world" | "cloud" | "camera", title: string, hasCanvas: boolean) {
        const panel = document.createElement("div");
        panel.className = "sun-fly-debug-map-panel";
        panel.dataset.mapId = id;
        const header = document.createElement("div");
        header.className = "sun-fly-debug-map-header";
        header.textContent = title;
        header.addEventListener("click", () => {
            this.config.active = id;
            this._save();
            this._syncLayout();
        });
        const body = document.createElement("div");
        body.className = "sun-fly-debug-map-body";
        if (!hasCanvas) body.style.background = "transparent";
        panel.append(header, body);
        this._stack!.appendChild(panel);
        const tab = document.createElement("button");
        tab.type = "button";
        tab.textContent = title;
        tab.dataset.mapId = id;
        tab.addEventListener("click", () => {
            this.config.active = id;
            this._save();
            this._syncLayout();
        });
        this._tabs!.appendChild(tab);
        return { panel, header, body, tab };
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
            onReset: () => { this._save(); this._syncLayout(); },
            tooltip: "Reset debug map dock",
        });
        const onChange = () => { this._save(); this._syncLayout(); };
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "dock enabled" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: this.config as unknown as Record<string, any>, key: "enabled", onChange, tooltip: "Debug map dock" });
        const modeBinding = folder.addInput(this.config, "mode", { label: "layout", options: { Stack: "stack", Tabs: "tabs", Overlay: "overlay" } }).on("change", onChange);
        const activeBinding = folder.addInput(this.config, "active", { label: "GPU / base", options: { World: "world", Cloud: "cloud", Hero: "camera" } }).on("change", onChange);
        const worldBinding = folder.addInput(this.config, "world_enabled", { label: "World / Morph" }).on("change", onChange);
        folder.addInput(this.config, "ground_mask_enabled", { label: "Ground Height Mask" }).on("change", onChange);
        const grassBinding = folder.addInput(this.config, "grass_enabled", { label: "Grass density" }).on("change", onChange);
        const cameraBinding = folder.addInput(this.config, "camera_enabled", { label: "Hero camera panel" }).on("change", onChange);
        let cloudBinding: { element: HTMLElement } | null = null;
        if (cloudField) {
            cloudBinding = folder.addInput(cloudField.config.state_field, "debug_map_enabled", { label: "Cloud state" }).on("change", () => {
                if (cloudField.config.state_field.debug_map_enabled) cloudField.config.state_field.enabled = true;
                cloudField.saveConfig();
                this._syncLayout();
            });
        }
        const sizeBinding = folder.addInput(this.config, "size", { label: "map size", min: 112, max: 320, step: 1 }).on("change", onChange);
        const opacityBinding = folder.addInput(this.config, "overlay_opacity", { label: "overlay opacity", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this.config, "legend", { label: "legend" }).on("change", onChange);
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
        if (this.config.size !== previousSize) this._worldPixels = null;
        this._drawCooldown = 0;
        this._syncLayout();
        if (commit) {
            this._save();
            (this._folder as any)?.refresh?.();
        }
    }

    private _save() {
        options.Set(CONFIG_KEY, this.config);
    }

    private _syncLayout() {
        if (!this._root) return;
        const dockEnabled = this.config.enabled;
        const worldVisible = dockEnabled && (
            this.config.world_enabled
            || this.config.ground_mask_enabled
            || this.config.grass_enabled
            || this._treeOverlayAvailable
            || this._externalWorldOverlayAvailable
        );
        const cloudVisible = dockEnabled && this._cloudAvailable;
        const cameraVisible = dockEnabled && this._cameraAvailable && this.config.camera_enabled;
        const tabsMode = this.config.mode === "tabs";
        const overlayMode = this.config.mode === "overlay";
        const singleViewportMode = tabsMode || overlayMode;
        if (singleViewportMode && this.config.active === "cloud" && !cloudVisible) this.config.active = worldVisible ? "world" : "camera";
        if (singleViewportMode && this.config.active === "camera" && !cameraVisible) this.config.active = worldVisible ? "world" : "cloud";
        if (singleViewportMode && this.config.active === "world" && !worldVisible && cloudVisible) this.config.active = "cloud";
        if (singleViewportMode && this.config.active === "world" && !worldVisible && !cloudVisible && cameraVisible) this.config.active = "camera";
        this._root.style.display = dockEnabled && (worldVisible || cloudVisible || cameraVisible) ? "flex" : "none";
        if (this._tabs) this._tabs.style.display = singleViewportMode ? "flex" : "none";
        if (this._stack) {
            this._stack.classList.toggle("is-overlay", overlayMode);
            this._stack.style.width = overlayMode ? `${this.config.size}px` : "";
            this._stack.style.height = overlayMode ? `${this.config.size}px` : "";
        }
        const gpuBaseActive = overlayMode && this.config.active !== "world";
        if (this._worldPanel) this._worldPanel.style.display = worldVisible && (!tabsMode || this.config.active === "world") ? "block" : "none";
        if (overlayMode && this._worldPanel) this._worldPanel.style.display = worldVisible ? "block" : "none";
        if (this._cloudPanel) this._cloudPanel.style.display = cloudVisible && (!singleViewportMode || this.config.active === "cloud") ? "block" : "none";
        if (this._cameraPanel) this._cameraPanel.style.display = cameraVisible && (!singleViewportMode || this.config.active === "camera") ? "block" : "none";
        this._root.querySelectorAll<HTMLButtonElement>(".sun-fly-debug-map-tabs button").forEach(button => {
            const id = button.dataset.mapId;
            const available = id === "world" ? worldVisible : id === "cloud" ? cloudVisible : cameraVisible;
            button.style.display = available ? "block" : "none";
            button.classList.toggle("is-active", id === this.config.active);
        });
        [this._worldBody, this._cloudBody, this._cameraBody].forEach(body => {
            if (!body) return;
            body.style.width = `${this.config.size}px`;
            body.style.height = `${this.config.size}px`;
        });
        if (this._worldCanvas) {
            this._worldCanvas.style.opacity = gpuBaseActive ? String(this.config.overlay_opacity) : "1";
            this._worldCanvas.style.mixBlendMode = gpuBaseActive ? "screen" : "normal";
        }
        if (this._legend) this._legend.style.display = this.config.legend ? "block" : "none";
    }

    update(delta: number, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null, heroCameraAvailable = false) {
        const cloudAvailable = cloudField?.config.enabled === true
            && cloudField.config.state_field.enabled === true
            && cloudField.config.state_field.debug_map_enabled === true;
        const treeConfig = worldVisualLab?.config.trees;
        const treeOverlayAvailable = treeConfig?.lod_debug === true
            || (treeConfig?.enabled === true && treeConfig.density_debug === true);
        const activeWorldOverlayProviders = this._getActiveWorldOverlayProviders();
        const externalWorldOverlayAvailable = activeWorldOverlayProviders.length > 0;
        if (treeOverlayAvailable && !this._treeOverlayAvailable && this.config.mode === "tabs") {
            this.config.active = "world";
        }
        if (cloudAvailable !== this._cloudAvailable
            || heroCameraAvailable !== this._cameraAvailable
            || treeOverlayAvailable !== this._treeOverlayAvailable
            || externalWorldOverlayAvailable !== this._externalWorldOverlayAvailable) {
            this._cloudAvailable = cloudAvailable;
            this._cameraAvailable = heroCameraAvailable;
            this._treeOverlayAvailable = treeOverlayAvailable;
            this._externalWorldOverlayAvailable = externalWorldOverlayAvailable;
            this._syncLayout();
            // The final provider may have been disabled, so refresh the legend
            // even when the map exits before another canvas redraw.
            this._syncWorldOverlayLegend();
        }
        const worldLayers = [
            this.config.world_enabled ? "World" : "",
            this.config.ground_mask_enabled ? "Ground" : "",
            this.config.grass_enabled ? "Grass" : "",
            treeConfig?.density_debug ? "Tree Density" : "",
            treeConfig?.lod_debug ? "Tree LOD" : "",
            ...activeWorldOverlayProviders.map(provider => provider.title),
        ].filter(Boolean).join(" · ") || "World map";
        if (worldLayers !== this._worldLayerLabel) {
            this._worldLayerLabel = worldLayers;
            if (this._worldHeader) this._worldHeader.textContent = worldLayers;
            if (this._worldTab) this._worldTab.textContent = worldLayers;
        }
        this._drawCooldown -= Math.max(0, delta);
        const worldPanelVisible = this._worldPanel?.style.display !== "none";
        if (!this.config.enabled
            || (!this.config.world_enabled
                && !this.config.ground_mask_enabled
                && !this.config.grass_enabled
                && !this._treeOverlayAvailable
                && !this._externalWorldOverlayAvailable)
            || !worldPanelVisible
            || this._drawCooldown > 0) return;
        this._drawCooldown = 1 / this.config.update_hz;
        this._drawWorldMap(worldField, morphMesh, grass, worldVisualLab, heroWorld, heroMotion, camera, cloudField);
    }

    getCloudMapRect(renderCanvas: HTMLCanvasElement): DebugMapRect | null {
        return this._getGpuPanelRect(this._cloudBody, this._cloudPanel, renderCanvas, true) as DebugMapRect | null;
    }

    getHeroCameraRect(renderCanvas: HTMLCanvasElement) {
        return this._getGpuPanelRect(this._cameraBody, this._cameraPanel, renderCanvas, false);
    }

    private _getGpuPanelRect(body: HTMLDivElement | null, panel: HTMLDivElement | null, renderCanvas: HTMLCanvasElement, physicalPixels: boolean) {
        if (!body || panel?.style.display === "none") return null;
        const map = body.getBoundingClientRect();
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

    private _drawWorldMap(worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null) {
        const canvas = this._worldCanvas;
        const ctx = this._worldCtx;
        if (!canvas || !ctx) return;
        const size = this.config.size;
        if (canvas.width !== size || canvas.height !== size) {
            canvas.width = size;
            canvas.height = size;
            this._worldPixels = null;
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
        const worldVisible = this.config.world_enabled;
        const groundMaskVisible = this.config.ground_mask_enabled && worldField.isGroundHeightMaskEnabled();
        const grassDensityVisible = this.config.grass_enabled && grass?.isDensityMapDebugEnabled() === true;
        const treeConfig = worldVisualLab?.config.trees;
        const treeDensityVisible = treeConfig?.enabled === true
            && treeConfig.chunk_lod_enabled === true
            && treeConfig.density_debug === true;
        const pixels = this._worldPixels ??= ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const fieldX = centerX - worldSize * 0.5 + (x + 0.5) / size * worldSize;
                const fieldZ = centerZ + worldSize * 0.5 - (y + 0.5) / size * worldSize;
                const sourceU = (fieldX - (textureCenterX - textureWorldSize * 0.5)) / textureWorldSize;
                const sourceV = (textureCenterZ + textureWorldSize * 0.5 - fieldZ) / textureWorldSize;
                const insideTexture = sourceU >= 0 && sourceU <= 1 && sourceV >= 0 && sourceV <= 1;
                const sx = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.max(0, Math.floor(sourceU * sourceWidth))) : 0;
                const mappedSy = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.max(0, Math.floor(sourceV * sourceWidth))) : 0;
                const h = source && sourceWidth > 0 && insideTexture ? source[(mappedSy * sourceWidth + sx) * 4] / 255 : 0.12;
                const i = (y * size + x) * 4;
                const low = Math.max(0, Math.min(1, h * 1.65));
                const high = Math.max(0, Math.min(1, (h - 0.46) * 2.4));
                let r = worldVisible ? 28 + low * 78 + high * 72 : 10;
                let g = worldVisible ? 45 + low * 104 - high * 18 : 15;
                let b = worldVisible ? 34 + low * 48 + high * 66 : 20;
                if (groundMaskVisible) {
                    const mask = worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
                    const mix = mask * 0.72;
                    r += (238 - r) * mix;
                    g += (174 - g) * mix;
                    b += (48 - b) * mix;
                }
                if (grassDensityVisible && grass) {
                    const density = grass.sampleDensityMapAtField(
                        fieldX,
                        fieldZ,
                        worldField.chunkConfig.chunkSize,
                    );
                    const mix = density * 0.68;
                    r += (28 - r) * mix;
                    g += (224 - g) * mix;
                    b += (72 - b) * mix;
                }
                if (treeDensityVisible && worldVisualLab) {
                    const density = worldVisualLab.sampleTreeDensityAtField(fieldX, fieldZ);
                    const empty = WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.empty.rgb;
                    const full = WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS.full.rgb;
                    const targetR = empty[0] + (full[0] - empty[0]) * density;
                    const targetG = empty[1] + (full[1] - empty[1]) * density;
                    const targetB = empty[2] + (full[2] - empty[2]) * density;
                    const mix = 0.72;
                    r += (targetR - r) * mix;
                    g += (targetG - g) * mix;
                    b += (targetB - b) * mix;
                }
                pixels.data[i] = Math.round(r);
                pixels.data[i + 1] = Math.round(g);
                pixels.data[i + 2] = Math.round(b);
                pixels.data[i + 3] = 255;
            }
        }
        ctx.putImageData(pixels, 0, 0);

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
        this._getActiveWorldOverlayProviders().forEach(provider => {
            provider.draw(this._worldOverlayContext);
        });
        this._syncWorldOverlayLegend();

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

        if (treeConfig?.enabled || treeConfig?.lod_debug) {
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
            if (treeConfig.chunk_lod_enabled && treeConfig.lod_debug) {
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
            } else if (treeConfig.enabled && !treeConfig.chunk_lod_enabled) {
                const compact = Math.max(0.05, Math.min(1, treeConfig.spread));
                const innerWidth = windowModeToSize(treeConfig.ch_size) * chunkSize * compact;
                const outerWidth = (windowModeToSize(treeConfig.ch_size) + Math.max(0, treeConfig.fade_ch_size)) * chunkSize * compact;
                drawTreeWindow(outerWidth, "rgba(84,170,255,.88)", true);
                drawTreeWindow(innerWidth, "rgba(104,255,194,.94)");
                ctx.fillStyle = "rgba(145,255,202,.9)";
                worldVisualLab?.forEachTreeDebugPoint((x, z) => {
                    worldField.worldToFieldXZ(x, z, this._heroField);
                    const point = toMap(this._heroField.x, this._heroField.y);
                    if (point.x >= 0 && point.x <= size && point.y >= 0 && point.y <= size) {
                        ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
                    }
                });
            }
        }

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
        drawArrow(cameraPoint.x, cameraPoint.y, this._cameraForward.x, -this._cameraForward.z, "#ffffff", "C", 22);

        if (heroWorld) {
            worldField.worldToFieldPosition(heroWorld, this._heroField);
            const heroPoint = toMap(this._heroField.x, this._heroField.y);
            const motion = heroMotion ?? this._cameraForward;
            drawArrow(heroPoint.x, heroPoint.y, motion.x, -motion.z, "#2ee8ff", "H", 20);
        }

        const wind = morphMesh.config.environment.wind;
        const windRad = wind.direction * Math.PI / 180;
        drawArrow(14, size - 15, Math.cos(windRad), -Math.sin(windRad), "#ffd34d", "W", 18);
        const sunRuntime = cloudField?.getSunRuntime(this._sunDirection);
        const sunDirection = morphMesh.config.environment.sun.source === "cloud_timeline" && sunRuntime
            ? sunRuntime.direction
            : this._sunDirection.set(
                Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180) * Math.cos(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
                Math.sin(morphMesh.config.environment.sun.elevation * Math.PI / 180),
                Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180) * Math.sin(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
            );
        drawArrow(size - 28, 16, sunDirection.x, -sunDirection.z, "#ffb45d", "S", 18);
    }

    dispose() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        this._root?.remove();
        this._root = null;
        this._tabs = null;
        this._stack = null;
        this._worldPanel = null;
        this._worldBody = null;
        this._worldCanvas = null;
        this._worldCtx = null;
        this._worldPixels = null;
        this._cloudPanel = null;
        this._cloudBody = null;
        this._cameraPanel = null;
        this._cameraBody = null;
        this._legend = null;
        this._folder = null;
        this._cloudAvailable = false;
        this._cameraAvailable = false;
        this._worldOverlayProviders.clear();
        this._externalWorldOverlayAvailable = false;
    }

    private _fieldToWorldMap(fieldX: number, fieldZ: number, out: Vector2) {
        const context = this._worldOverlayContext;
        return out.set(
            (fieldX - (context.centerFieldX - context.worldSize * 0.5)) / context.worldSize * context.size,
            (context.centerFieldZ + context.worldSize * 0.5 - fieldZ) / context.worldSize * context.size,
        );
    }

    private _syncWorldOverlayLegend() {
        if (!this._legend) return;
        const externalLines: string[] = [];
        this._getActiveWorldOverlayProviders().forEach(provider => {
            provider.legendLines?.().forEach(line => externalLines.push(line));
        });
        this._legend.textContent = [
            "N near  M mid  F far  P preload",
            "A ground alpha  G grass density",
            "TD tree density: dark 0 → green 1",
            "TL tree load zones / candidates",
            "H hero  C camera",
            "S sun   W surface legacy wind",
            ...externalLines,
        ].join("\n");
    }

    private _getActiveWorldOverlayProviders() {
        return Array.from(this._worldOverlayProviders.values())
            .filter(provider => provider.isEnabled())
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
}
