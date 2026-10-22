import { Camera, DataTexture, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addTweakpaneCompactNavigationButton,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { windowModeToSize } from "../../config";
import options from "../../options";
import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import { GRASS_CAMERA_TILES_DEBUG_COLORS, GRASS_PULSE_CONTACT_DEBUG_COLORS, GRASS_PULSE_SPREAD_DEBUG_COLORS } from "../Grass/GrassGuiMeta";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import {
    WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS,
    WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS,
} from "../WorldVisualLab/WorldVisualLabDebugColors";
import {
    registerSunFlyQuickControlTarget,
    revealSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";
import {
    DEBUG_MAP_DEFINITIONS,
    DEBUG_MAP_IDS,
    DEBUG_MAP_OWNER_COLORS,
    DEBUG_MAP_OWNER_TITLES,
    isDebugMapWorldMapOverlayCompatible,
    type DebugMapDefinition,
    type DebugMapDockActive,
    type DebugMapWorldOverlayChannel,
} from "./DebugMapCatalog";
import { DEBUG_MAP_DOCK_INFO } from "./DebugMapDockGuiMeta";
import {
    DebugMapInteractionController,
    type DebugMapInteractionTool,
} from "./DebugMapInteractionController";
import {
    advanceDebugMapCenter,
    clampDebugMapZoom,
    DEBUG_MAP_CACHE_OVERSCAN,
    DEBUG_MAP_ZOOM_MAX,
    DEBUG_MAP_ZOOM_MIN,
    DEBUG_MAP_ZOOM_STEP_FACTOR,
    debugMapSliderToZoom,
    debugMapZoomToSlider,
    isDebugMapViewportInsideCache,
    resolveDebugMapViewportCrop,
    resolveDebugMapWorldSize,
    type DebugMapFollowTarget,
    type DebugMapViewportSnapshot,
} from "./DebugMapViewport";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const DEBUG_MAP_DOCK_CONFIG_KEY = SUN_FLY_STORAGE_KEYS.debugMapDock;
const CONFIG_KEY = DEBUG_MAP_DOCK_CONFIG_KEY;
const STYLE_ID = "sun-fly-debug-map-dock-style";
const parseHexRgb = (value: string) => {
    const packed = Number.parseInt(value.replace("#", ""), 16);
    return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255] as const;
};
const GRASS_LOD_MAP_RGB = {
    near: parseHexRgb(GRASS_CAMERA_TILES_DEBUG_COLORS.near),
    mid: parseHexRgb(GRASS_CAMERA_TILES_DEBUG_COLORS.mid),
    far: parseHexRgb(GRASS_CAMERA_TILES_DEBUG_COLORS.far),
} as const;

export type DebugMapDockMode = "stack" | "tabs" | "overlay";
export type DebugMapDockAttachOptions = {
    /** Camera/owner labs can reuse the dock without mounting unrelated map rows. */
    maps?: readonly DebugMapDockActive[];
};
export type DebugMapTravelMode = "HERO_MOVE" | "WORLD_SCROLL";
export type DebugMapHeroPlacementControl = {
    isActive: () => boolean;
    setActive: (active: boolean) => void;
    isAvailable?: () => boolean;
    subscribe?: (sync: () => void) => () => void;
};
export type { DebugMapDockActive, DebugMapWorldOverlayChannel } from "./DebugMapCatalog";

export type DebugMapDockConfig = {
    enabled: boolean;
    mode: DebugMapDockMode;
    active: DebugMapDockActive;
    world_enabled: boolean;
    ground_mask_enabled: boolean;
    grass_enabled: boolean;
    grass_lod_enabled: boolean;
    size: number;
    world_zoom: number;
    follow_target: DebugMapFollowTarget;
    interaction_tool: DebugMapInteractionTool;
    manual_center_x: number;
    manual_center_z: number;
    overlay_opacity: number;
    layer_opacity: Partial<Record<DebugMapDockActive, number>>;
    update_hz: number;
};

export type DebugMapRect = {
    x: number;
    bottom: number;
    size: number;
    visible: boolean;
    centerFieldX?: number;
    centerFieldZ?: number;
    worldSize?: number;
};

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
    /** Одинаковый ключ означает, что в Overlay достаточно нарисовать один из каналов. */
    getChannelCompositeKey?: (channel: Exclude<DebugMapWorldOverlayChannel, "all">) => string | null;
    draw: (context: DebugMapWorldOverlayContext) => void;
    legendLines?: () => readonly string[];
};

export type DebugMapRuntimeState = {
    enabled: boolean;
    available: boolean;
    reason: string;
    compositeKey?: string | null;
};

export type DebugMapTravelFrame = {
    delta: Vector2;
    active: boolean;
    cancelRequested: boolean;
    resetRequested: boolean;
    modeRequested: DebugMapTravelMode | null;
};

type DebugMapPanelRecord = {
    definition: DebugMapDefinition;
    panel: HTMLDivElement;
    header: HTMLDivElement;
    body: HTMLDivElement;
    tabRow: HTMLDivElement;
    tab: HTMLButtonElement;
    opacity: HTMLInputElement;
    decoration: HTMLCanvasElement;
    decorationCtx: CanvasRenderingContext2D | null;
    status: HTMLDivElement;
    canvas: HTMLCanvasElement | null;
    ctx: CanvasRenderingContext2D | null;
    cacheCanvas: HTMLCanvasElement | null;
    cacheCtx: CanvasRenderingContext2D | null;
    cachePixels: ImageData | null;
    cacheViewport: DebugMapViewportSnapshot | null;
};

function defaults(): DebugMapDockConfig {
    return {
        enabled: true,
        mode: "stack",
        active: "world",
        world_enabled: true,
        ground_mask_enabled: false,
        grass_enabled: false,
        grass_lod_enabled: false,
        size: 184,
        world_zoom: 1,
        follow_target: "hero",
        interaction_tool: "map",
        manual_center_x: 0,
        manual_center_z: 0,
        overlay_opacity: 0.58,
        layer_opacity: {},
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
        grass_lod_enabled: raw?.grass_lod_enabled === true,
        size: Math.max(112, Math.min(320, Math.round(Number(raw?.size) || base.size))),
        world_zoom: clampDebugMapZoom(raw?.world_zoom ?? base.world_zoom),
        follow_target: raw?.follow_target === "camera" || raw?.follow_target === "world" || raw?.follow_target === "free"
            ? raw.follow_target
            : "hero",
        interaction_tool: raw?.interaction_tool === "travel" ? "travel" : "map",
        manual_center_x: Number.isFinite(Number(raw?.manual_center_x)) ? Number(raw?.manual_center_x) : 0,
        manual_center_z: Number.isFinite(Number(raw?.manual_center_z)) ? Number(raw?.manual_center_z) : 0,
        overlay_opacity: Math.max(0.05, Math.min(1, Number(raw?.overlay_opacity) || base.overlay_opacity)),
        layer_opacity: Object.fromEntries(
            Object.entries(raw?.layer_opacity ?? {})
                .filter(([id]) => DEBUG_MAP_IDS.has(id as DebugMapDockActive))
                .map(([id, value]) => [id, Math.max(0.05, Math.min(1, Number(value) || base.overlay_opacity))]),
        ) as Partial<Record<DebugMapDockActive, number>>,
        update_hz: Math.max(1, Math.min(20, Number(raw?.update_hz) || base.update_hz)),
    };
}

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.sun-fly-debug-map-dock { position:absolute; left:12px; bottom:76px; z-index:9; display:flex; flex-direction:row; align-items:flex-end; gap:5px; pointer-events:none; font:10px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; color:#e7f0ff; }
.sun-fly-debug-map-content { display:flex; min-width:0; flex-direction:column; gap:4px; }
.sun-fly-debug-map-view { display:flex; min-width:0; align-items:flex-end; gap:4px; }
.sun-fly-debug-map-tabs { display:flex; width:132px; max-height:min(72vh,520px); flex-direction:column; gap:2px; overflow:auto; pointer-events:auto; scrollbar-width:thin; }
.sun-fly-debug-map-tab-row { display:grid; grid-template-columns:minmax(0,1fr); gap:2px; padding:2px; border-left:2px solid var(--debug-owner-color, rgba(180,205,235,.38)); background:rgba(4,9,16,.72); }
.sun-fly-debug-map-tab-row[data-owner-label]::before { content:attr(data-owner-label); display:block; overflow:hidden; color:rgba(222,234,247,.58); font-size:8px; line-height:10px; text-transform:uppercase; white-space:nowrap; text-overflow:ellipsis; }
.sun-fly-debug-map-tabs button { width:100%; overflow:hidden; border:1px solid rgba(180,205,235,.38); background:rgba(5,10,18,.72); color:inherit; padding:3px 6px; cursor:pointer; opacity:.68; text-align:left; white-space:nowrap; text-overflow:ellipsis; }
.sun-fly-debug-map-tabs button.is-active { opacity:1; border-color:#7fd8ff; background:rgba(12,34,50,.9); }
.sun-fly-debug-map-tabs button.is-enabled:not(.is-active) { opacity:.86; border-color:rgba(116,214,166,.55); }
.sun-fly-debug-map-tab-row.is-linked { opacity:.58; }
.sun-fly-debug-map-tab-row.is-linked button { border-style:dotted; }
.sun-fly-debug-map-tabs button:disabled { cursor:not-allowed; opacity:.34; border-style:dashed; }
.sun-fly-debug-map-opacity { display:none; width:100%; height:10px; margin:0; accent-color:#7fd8ff; cursor:ew-resize; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-opacity { display:block; }
.sun-fly-debug-map-opacity:disabled { opacity:.25; cursor:not-allowed; }
.sun-fly-debug-map-dock.is-overlay { flex-direction:column; align-items:flex-start; gap:4px; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tabs { width:max-content; max-width:min(720px,calc(100vw - 24px)); max-height:none; flex-direction:row; gap:3px; overflow-x:auto; overflow-y:hidden; padding-bottom:2px; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tab-row { flex:0 0 auto; grid-template-columns:minmax(44px,auto) 58px; align-items:center; gap:4px; padding:2px; border-top:2px solid var(--debug-owner-color, rgba(180,205,235,.38)); border-left:0; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tab-row[data-owner-label]::before { display:none; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tabs button { width:auto; min-width:44px; max-width:96px; padding:2px 5px; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-opacity { width:58px; height:12px; }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tab-row[data-map-kind="gpu"] { grid-template-columns:minmax(44px,auto); }
.sun-fly-debug-map-dock.is-overlay .sun-fly-debug-map-tab-row[data-map-kind="gpu"] .sun-fly-debug-map-opacity { display:none; }
.sun-fly-debug-map-stack { display:flex; flex-direction:column-reverse; gap:7px; }
.sun-fly-debug-map-stack.is-stack { height:calc(100vh - 100px); flex-wrap:wrap; align-content:flex-start; }
.sun-fly-debug-map-stack.is-overlay { position:relative; display:block; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-panel { position:absolute; inset:0 auto auto 0; }
.sun-fly-debug-map-stack.is-overlay .sun-fly-debug-map-header { display:none; }
.sun-fly-debug-map-panel { pointer-events:none; }
.sun-fly-debug-map-panel[data-coordinate-space="world-xz"] .sun-fly-debug-map-body { pointer-events:auto; touch-action:none; cursor:grab; }
.sun-fly-debug-map-dock.is-travel-tool .sun-fly-debug-map-panel[data-coordinate-space="world-xz"] .sun-fly-debug-map-body { cursor:crosshair; }
.sun-fly-debug-map-panel[data-coordinate-space="world-xz"] .sun-fly-debug-map-body:active { cursor:grabbing; }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-body { border-style:dashed; background:rgba(25,10,12,.74); }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-header { opacity:.62; }
.sun-fly-debug-map-header { display:flex; justify-content:space-between; align-items:center; min-height:18px; padding:0 5px; border:1px solid rgba(180,205,235,.34); border-bottom:0; background:rgba(5,10,18,.8); pointer-events:auto; cursor:pointer; }
.sun-fly-debug-map-body { position:relative; box-sizing:border-box; border:1px solid rgba(180,205,235,.42); background:rgba(3,8,15,.12); overflow:hidden; }
.sun-fly-debug-map-body canvas { display:block; width:100%; height:100%; image-rendering:pixelated; }
.sun-fly-debug-map-body .sun-fly-debug-map-decoration { position:absolute; inset:0; z-index:2; pointer-events:none; image-rendering:auto; }
.sun-fly-debug-map-status { position:absolute; inset:0; display:none; align-items:center; justify-content:center; box-sizing:border-box; padding:12px; background:rgba(4,8,13,.82); color:#ffb5aa; text-align:center; white-space:normal; }
.sun-fly-debug-map-panel.is-unavailable .sun-fly-debug-map-status { display:flex; }
.sun-fly-debug-map-travel-rail { display:flex; width:52px; flex:0 0 52px; flex-direction:column; gap:3px; padding:3px; box-sizing:border-box; border:1px solid rgba(180,205,235,.34); background:rgba(5,10,18,.82); pointer-events:auto; }
.sun-fly-debug-map-travel-rail button { width:100%; min-height:34px; box-sizing:border-box; border:1px solid rgba(180,205,235,.38); border-radius:2px; background:rgba(9,18,29,.94); color:inherit; font:9px/1 ui-monospace,SFMono-Regular,Menlo,monospace; cursor:pointer; touch-action:manipulation; }
.sun-fly-debug-map-travel-rail button:hover { border-color:#7fd8ff; }
.sun-fly-debug-map-travel-rail button.is-active { border-color:#7fd8ff; background:rgba(13,52,74,.96); color:#fff; }
.sun-fly-debug-map-travel-rail button.is-map-active { border-color:#44e59a; background:rgba(12,70,48,.96); color:#effff7; box-shadow:inset 3px 0 0 #44e59a; }
.sun-fly-debug-map-travel-rail .is-reset { margin-top:3px; border-color:rgba(255,190,115,.5); }
.sun-fly-debug-map-legacy-travel { width:100%; border:1px solid rgba(180,205,235,.22); box-sizing:border-box; }
.sun-fly-debug-map-legacy-travel summary { padding:4px 2px; color:rgba(222,234,247,.58); cursor:pointer; font-size:8px; text-align:center; user-select:none; }
.sun-fly-debug-map-legacy-travel[open] { display:flex; flex-direction:column; gap:3px; padding:0 2px 2px; }
.sun-fly-debug-map-viewport-controls { display:grid; grid-template-columns:28px minmax(56px,1fr) 28px; align-items:center; gap:3px; box-sizing:border-box; min-height:74px; margin-left:56px; padding:3px; border:1px solid rgba(180,205,235,.34); background:rgba(5,10,18,.82); pointer-events:auto; }
.sun-fly-debug-map-viewport-controls button { width:100%; height:28px; min-width:0; box-sizing:border-box; border:1px solid rgba(180,205,235,.38); border-radius:2px; background:rgba(9,18,29,.94); color:inherit; font:9px/1 ui-monospace,SFMono-Regular,Menlo,monospace; cursor:pointer; touch-action:manipulation; }
.sun-fly-debug-map-viewport-controls button:hover { border-color:#7fd8ff; }
.sun-fly-debug-map-viewport-controls button.is-active { border-color:#7fd8ff; background:rgba(13,52,74,.96); color:#fff; }
.sun-fly-debug-map-viewport-controls button:disabled { cursor:not-allowed; opacity:.34; }
.sun-fly-debug-map-viewport-controls input[type="range"] { width:100%; min-width:0; margin:0; accent-color:#7fd8ff; cursor:ew-resize; }
.sun-fly-debug-map-center { grid-column:1 / -1; display:grid; grid-template-columns:18px repeat(4,minmax(0,1fr)); gap:2px; min-width:0; }
.sun-fly-debug-map-center-label { display:flex; align-items:center; justify-content:center; color:rgba(230,242,255,.58); font-weight:700; }
.sun-fly-debug-map-center button { height:24px; padding:0 3px; font-size:8px; }
.sun-fly-debug-map-center button[data-follow-target="free"].is-active { border-color:#44e59a; background:rgba(12,70,48,.96); color:#effff7; }
.sun-fly-debug-map-viewport-controls.is-compact { grid-template-columns:24px minmax(28px,1fr) 24px; }
.sun-fly-debug-map-viewport-controls.is-compact .sun-fly-debug-map-center { grid-template-columns:16px repeat(2,minmax(0,1fr)); }
.sun-fly-debug-map-viewport-controls.is-compact .sun-fly-debug-map-center-label { grid-row:1 / span 2; }
.sun-fly-debug-map-viewport-controls.is-compact .sun-fly-debug-map-center button { padding:0 1px; font-size:7px; }
.sun-fly-debug-map-viewport-label { grid-column:1 / -1; min-width:0; color:rgba(230,242,255,.78); text-align:center; white-space:nowrap; }
`;
    document.head.appendChild(style);
}

export class DebugMapDock {
    readonly config: DebugMapDockConfig;
    private readonly _listeners = new Set<() => void>();
    private _root: HTMLDivElement | null = null;
    private _tabs: HTMLDivElement | null = null;
    private _content: HTMLDivElement | null = null;
    private _stack: HTMLDivElement | null = null;
    private _travelRail: HTMLDivElement | null = null;
    private _viewportControls: HTMLDivElement | null = null;
    private _zoomInput: HTMLInputElement | null = null;
    private _zoomOutButton: HTMLButtonElement | null = null;
    private _zoomInButton: HTMLButtonElement | null = null;
    private readonly _followButtons = new Map<DebugMapFollowTarget, HTMLButtonElement>();
    private _viewportLabel: HTMLSpanElement | null = null;
    private _mapToolButton: HTMLButtonElement | null = null;
    private _heroTravelButton: HTMLButtonElement | null = null;
    private _rawHeroTravelButton: HTMLButtonElement | null = null;
    private _worldTravelButton: HTMLButtonElement | null = null;
    private _heroPlacementControl: DebugMapHeroPlacementControl | null = null;
    private _releaseHeroPlacementControl: (() => void) | null = null;
    private _interactionController: DebugMapInteractionController | null = null;
    private readonly _panels = new Map<DebugMapDockActive, DebugMapPanelRecord>();
    private readonly _mapStates = new Map<DebugMapDockActive, DebugMapRuntimeState>();
    private _folder: FolderApi | null = null;
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    private _drawCooldown = 0;
    private _lastUpdateWallAt = 0;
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
    private readonly _viewportCenterField = new Vector2();
    private readonly _viewportTargetField = new Vector2();
    private _viewportWorldSize = 1;
    private _viewportChunkSize = 1;
    private _minimumWorldSize = 0;
    private _viewportInitialized = false;
    private _runtimeFollowTarget: DebugMapFollowTarget = "hero";
    private _followBeforeFree: Exclude<DebugMapFollowTarget, "free"> = "hero";
    private _travelMode: DebugMapTravelMode = "WORLD_SCROLL";
    private readonly _pendingTravelDelta = new Vector2();
    private _travelPointerActive = false;
    private _travelCancelRequested = false;
    private _travelResetRequested = false;
    private _travelModeRequested: DebugMapTravelMode | null = null;
    private readonly _travelFrame: DebugMapTravelFrame = {
        delta: new Vector2(),
        active: false,
        cancelRequested: false,
        resetRequested: false,
        modeRequested: null,
    };
    private readonly _cameraWorld = new Vector3();
    private readonly _cameraForward = new Vector3();
    private readonly _sunDirection = new Vector3();
    private _visibleMapIds: ReadonlySet<DebugMapDockActive> | null = null;

    constructor() {
        this.config = normalize(options.Read(CONFIG_KEY, defaults(), true));
        this._runtimeFollowTarget = this.config.follow_target;
        if (this.config.follow_target !== "free") this._followBeforeFree = this.config.follow_target;
        DEBUG_MAP_DEFINITIONS.forEach(definition => {
            this._mapStates.set(definition.id, {
                enabled: this._legacyConfigEnabled(definition.id),
                available: false,
                reason: "Источник ещё не подключён",
            });
        });
    }

    get element() {
        return this._root;
    }

    subscribeConfig(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    /** Main Hero command projects the app's one shared placement owner. */
    setHeroPlacementControl(control: DebugMapHeroPlacementControl | null) {
        this._releaseHeroPlacementControl?.();
        this._releaseHeroPlacementControl = null;
        this._heroPlacementControl = control;
        if (control?.subscribe) {
            this._releaseHeroPlacementControl = control.subscribe(
                () => this._syncViewportControls(),
            );
        }
        this._syncViewportControls();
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

    attach(parent: HTMLElement | null | undefined, attachOptions: DebugMapDockAttachOptions = {}) {
        if (!parent || this._root) return;
        this._visibleMapIds = attachOptions.maps?.length
            ? new Set(attachOptions.maps)
            : null;
        ensureStyle();
        if (!parent.style.position) parent.style.position = "relative";
        const root = document.createElement("div");
        root.className = "sun-fly-debug-map-dock";
        const tabs = document.createElement("div");
        tabs.className = "sun-fly-debug-map-tabs";
        const content = document.createElement("div");
        content.className = "sun-fly-debug-map-content";
        const stack = document.createElement("div");
        stack.className = "sun-fly-debug-map-stack";
        const view = document.createElement("div");
        view.className = "sun-fly-debug-map-view";
        const travelRail = this._createTravelRail();
        const viewportControls = this._createViewportControls();
        view.append(travelRail, stack);
        content.append(view, viewportControls);
        root.append(tabs, content);
        parent.appendChild(root);
        this._root = root;
        this._tabs = tabs;
        this._content = content;
        this._stack = stack;
        this._travelRail = travelRail;
        this._viewportControls = viewportControls;

        DEBUG_MAP_DEFINITIONS
            .slice()
            .filter((definition) => this._visibleMapIds?.has(definition.id) ?? true)
            .sort((a, b) => a.order - b.order)
            .forEach(definition => this._createPanel(definition));
        this._interactionController = new DebugMapInteractionController({
            element: stack,
            getTool: () => this.config.interaction_tool,
            getWorldSize: () => this._viewportWorldSize,
            getZoom: () => this.config.world_zoom,
            setZoom: (zoom, commit) => this._setWorldZoom(zoom, commit),
            panMap: (fieldX, fieldZ) => this._panViewport(fieldX, fieldZ),
            queueTravel: (fieldX, fieldZ) => {
                this._pendingTravelDelta.x += fieldX;
                this._pendingTravelDelta.y += fieldZ;
            },
            setTravelActive: (active) => this._setTravelPointerActive(active),
            cancelTravelPending: () => this._requestTravelCancel(),
            commitView: () => this._commitViewport(),
        });
        this._syncLayout();
    }

    private _bindControlButton(button: HTMLButtonElement, action: () => void) {
        button.addEventListener("pointerdown", (event) => event.stopPropagation());
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            action();
        });
    }

    private _createTravelRail() {
        const rail = document.createElement("div");
        rail.className = "sun-fly-debug-map-travel-rail";
        rail.setAttribute("aria-label", "Debug Map tools (Инструменты карты)");

        const createModeButton = (
            label: string,
            mode: "map" | "hero" | "raw-hero" | "world",
            title: string,
            parent: HTMLElement = rail,
        ) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.title = title;
            button.setAttribute("aria-label", title);
            button.dataset.debugMapMode = mode;
            this._bindControlButton(button, () => this._setNavigationMode(mode));
            parent.appendChild(button);
            return button;
        };

        const mapTool = createModeButton("Map", "map", "Move map viewport (Двигать только карту)");
        const heroTravel = createModeButton(
            "⌖ HERO",
            "hero",
            "Move Hero in World · render XYZ in Scene and Map",
        );

        const resetView = document.createElement("button");
        resetView.type = "button";
        resetView.textContent = "1:1";
        resetView.title = "Reset map scale and follow Hero (Сбросить масштаб и центр карты)";
        resetView.setAttribute("aria-label", resetView.title);
        resetView.dataset.debugMapAction = "reset-view";
        this._bindControlButton(resetView, () => this._resetViewport());

        const legacyTravel = document.createElement("details");
        legacyTravel.className = "sun-fly-debug-map-legacy-travel";
        const legacySummary = document.createElement("summary");
        legacySummary.textContent = "Legacy Travel Modes";
        legacySummary.title = "Legacy Travel Modes";
        legacyTravel.appendChild(legacySummary);
        const rawHeroTravel = createModeButton(
            "Raw H",
            "raw-hero",
            "Legacy raw HERO_MOVE drag",
            legacyTravel,
        );
        const worldTravel = createModeButton(
            "World",
            "world",
            "Legacy WORLD_SCROLL drag",
            legacyTravel,
        );
        const resetTravel = document.createElement("button");
        resetTravel.type = "button";
        resetTravel.className = "is-reset";
        resetTravel.textContent = "↺";
        resetTravel.title = "Reset Hero and world travel (Сбросить персонажа и перемещение мира)";
        resetTravel.setAttribute("aria-label", resetTravel.title);
        resetTravel.dataset.debugMapAction = "reset-travel";
        this._bindControlButton(resetTravel, () => this.requestTravelReset());
        legacyTravel.appendChild(resetTravel);

        rail.append(resetView, legacyTravel);
        this._mapToolButton = mapTool;
        this._heroTravelButton = heroTravel;
        this._rawHeroTravelButton = rawHeroTravel;
        this._worldTravelButton = worldTravel;
        return rail;
    }

    private _createViewportControls() {
        const controls = document.createElement("div");
        controls.className = "sun-fly-debug-map-viewport-controls";

        const zoomOut = document.createElement("button");
        zoomOut.type = "button";
        zoomOut.textContent = "−";
        zoomOut.title = "Zoom out (Уменьшить масштаб)";
        zoomOut.setAttribute("aria-label", zoomOut.title);
        zoomOut.dataset.debugMapZoom = "out";

        const zoomInput = document.createElement("input");
        zoomInput.type = "range";
        zoomInput.min = "0";
        zoomInput.max = "1";
        zoomInput.step = "0.001";
        zoomInput.value = String(debugMapZoomToSlider(this.config.world_zoom));
        zoomInput.title = "Proportional world zoom (Пропорциональный масштаб мира)";
        zoomInput.setAttribute("aria-label", zoomInput.title);

        const zoomIn = document.createElement("button");
        zoomIn.type = "button";
        zoomIn.textContent = "+";
        zoomIn.title = "Zoom in (Увеличить масштаб)";
        zoomIn.setAttribute("aria-label", zoomIn.title);
        zoomIn.dataset.debugMapZoom = "in";

        const center = document.createElement("div");
        center.className = "sun-fly-debug-map-center";
        center.setAttribute("role", "group");
        center.setAttribute("aria-label", "Center map (Центр карты)");
        const centerLabel = document.createElement("span");
        centerLabel.className = "sun-fly-debug-map-center-label";
        centerLabel.textContent = "C";
        centerLabel.title = "Center map (Центр карты)";
        center.appendChild(centerLabel);
        (["hero", "camera", "world", "free"] as DebugMapFollowTarget[]).forEach((value) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = value[0].toUpperCase() + value.slice(1);
            button.dataset.followTarget = value;
            button.title = `Center · ${button.textContent}`;
            button.setAttribute("aria-label", button.title);
            this._bindControlButton(button, () => this._setFollowTarget(value, true));
            center.appendChild(button);
            this._followButtons.set(value, button);
        });

        const label = document.createElement("span");
        label.className = "sun-fly-debug-map-viewport-label";

        this._bindControlButton(zoomOut, () => this._setWorldZoom(
            this.config.world_zoom / DEBUG_MAP_ZOOM_STEP_FACTOR,
            true,
        ));
        this._bindControlButton(zoomIn, () => this._setWorldZoom(
            this.config.world_zoom * DEBUG_MAP_ZOOM_STEP_FACTOR,
            true,
        ));
        zoomInput.addEventListener("pointerdown", (event) => event.stopPropagation());
        zoomInput.addEventListener("input", () => this._setWorldZoom(debugMapSliderToZoom(Number(zoomInput.value)), false));
        zoomInput.addEventListener("change", () => this._setWorldZoom(debugMapSliderToZoom(Number(zoomInput.value)), true));
        controls.append(zoomOut, zoomInput, zoomIn, center, label);
        this._zoomInput = zoomInput;
        this._zoomOutButton = zoomOut;
        this._zoomInButton = zoomIn;
        this._viewportLabel = label;
        return controls;
    }

    private _createPanel(definition: DebugMapDefinition) {
        const panel = document.createElement("div");
        panel.className = "sun-fly-debug-map-panel";
        panel.dataset.mapId = definition.id;
        panel.dataset.mapKind = definition.kind;
        panel.dataset.coordinateSpace = definition.coordinateSpace;
        panel.style.zIndex = String(definition.kind === "gpu" ? 1 : 10 + definition.order);
        const header = document.createElement("div");
        header.className = "sun-fly-debug-map-header";
        header.textContent = definition.title;
        header.addEventListener("click", () => this.activateMap(definition.id));
        const body = document.createElement("div");
        body.className = "sun-fly-debug-map-body";
        if (definition.kind === "gpu") body.style.background = "transparent";
        let canvas: HTMLCanvasElement | null = null;
        let ctx: CanvasRenderingContext2D | null = null;
        let cacheCanvas: HTMLCanvasElement | null = null;
        let cacheCtx: CanvasRenderingContext2D | null = null;
        if (definition.kind === "cpu") {
            canvas = document.createElement("canvas");
            ctx = canvas.getContext("2d");
            cacheCanvas = document.createElement("canvas");
            cacheCtx = cacheCanvas.getContext("2d");
            body.appendChild(canvas);
        }
        const decoration = document.createElement("canvas");
        decoration.className = "sun-fly-debug-map-decoration";
        const decorationCtx = decoration.getContext("2d");
        body.appendChild(decoration);
        const status = document.createElement("div");
        status.className = "sun-fly-debug-map-status";
        status.textContent = "Источник недоступен";
        body.appendChild(status);
        panel.append(header, body);
        this._stack!.appendChild(panel);
        const tabRow = document.createElement("div");
        tabRow.className = "sun-fly-debug-map-tab-row";
        tabRow.dataset.owner = definition.owner;
        tabRow.dataset.mapKind = definition.kind;
        tabRow.style.setProperty("--debug-owner-color", DEBUG_MAP_OWNER_COLORS[definition.owner]);
        const previousOwner = (this._tabs?.lastElementChild as HTMLElement | null)?.dataset.owner;
        if (previousOwner !== definition.owner) {
            tabRow.dataset.ownerLabel = DEBUG_MAP_OWNER_TITLES[definition.owner];
        }
        const tab = document.createElement("button");
        tab.type = "button";
        tab.textContent = definition.shortTitle;
        tab.dataset.mapId = definition.id;
        tab.addEventListener("click", () => this.activateMap(definition.id));
        const opacity = document.createElement("input");
        opacity.className = "sun-fly-debug-map-opacity";
        opacity.type = "range";
        opacity.min = "0.05";
        opacity.max = "1";
        opacity.step = "0.01";
        opacity.value = String(this._getLayerOpacity(definition.id));
        opacity.title = `${definition.title}: прозрачность слоя`;
        opacity.disabled = definition.kind === "gpu";
        opacity.addEventListener("input", (event) => {
            event.stopPropagation();
            this._setLayerOpacity(definition.id, Number(opacity.value), false);
        });
        opacity.addEventListener("change", (event) => {
            event.stopPropagation();
            this._setLayerOpacity(definition.id, Number(opacity.value), true);
        });
        tabRow.append(tab, opacity);
        this._tabs!.appendChild(tabRow);
        this._panels.set(definition.id, {
            definition,
            panel,
            header,
            body,
            tabRow,
            tab,
            opacity,
            decoration,
            decorationCtx,
            status,
            canvas,
            ctx,
            cacheCanvas,
            cacheCtx,
            cachePixels: null,
            cacheViewport: null,
        });
    }

    initGUI(
        _cloudField: CloudField | null,
        parentFolder: FolderApi = options.gui as unknown as FolderApi,
        parentAncestors: FolderApi[] = [],
    ) {
        if (this._folder) return this._folder;
        const folder = this._folder = parentFolder.addFolder({ title: "Debug Maps", expanded: false });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: defaults,
            onReset: () => {
                this._interactionController?.cancel();
                this._pendingTravelDelta.set(0, 0);
                this._travelPointerActive = false;
                this._runtimeFollowTarget = this.config.follow_target;
                this._followBeforeFree = "hero";
                this._viewportInitialized = false;
                this._save();
                this._syncLayout();
                this._emit();
            },
            tooltip: "Reset debug map dock",
        });
        const onChange = () => { this._drawCooldown = 0; this._save(); this._syncLayout(); this._emit(); };
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "dock enabled" }).on("change", onChange);
		addConfigEnableBinding({
			folder,
			model: this.config as unknown as Record<string, any>,
			key: "enabled",
			onChange,
			tooltip: "Показывает или скрывает общий dock диагностических карт",
			sourceBinding: enabledBinding,
		});
        const modeBinding = folder.addInput(this.config, "mode", { label: "layout", options: { Stack: "stack", Tabs: "tabs", Overlay: "overlay" } }).on("change", onChange);
        const activeBinding = folder.addInput(this.config, "active", {
            label: "active map / GPU base",
            options: Object.fromEntries(DEBUG_MAP_DEFINITIONS.map(definition => [definition.title, definition.id])),
        }).on("change", onChange);
        const worldBinding = folder.addInput(this.config, "world_enabled", { label: "World / Morph" }).on("change", onChange);
        const groundBinding = folder.addInput(this.config, "ground_mask_enabled", { label: "Ground Height Mask" }).on("change", onChange);
        const grassBinding = folder.addInput(this.config, "grass_enabled", { label: "Grass density" }).on("change", onChange);
        const grassLodBinding = folder.addInput(this.config, "grass_lod_enabled", { label: "Grass LOD transition" }).on("change", onChange);
        const sizeBinding = folder.addInput(this.config, "size", { label: "map size", min: 112, max: 320, step: 1 }).on("change", onChange);
        const zoomBinding = folder.addInput(this.config, "world_zoom", {
            label: "world zoom",
            min: DEBUG_MAP_ZOOM_MIN,
            max: DEBUG_MAP_ZOOM_MAX,
            step: 0.05,
        }).on("change", onChange);
        const followBinding = folder.addInput(this.config, "follow_target", {
            label: "viewport center",
            options: { "Center · Hero": "hero", "Center · Camera": "camera", "Center · World": "world", "Center · Free": "free" },
        }).on("change", () => {
            this._setFollowTarget(this.config.follow_target, false);
            onChange();
        });
        const legacyTravelFolder = folder.addFolder({
            title: "Legacy Travel Modes",
            expanded: false,
        });
        legacyTravelFolder.addInput(this.config, "interaction_tool", {
            label: "dock gesture",
            options: {
                "Map viewport (primary)": "map",
                "Raw travel drag (legacy)": "travel",
            },
        }).on("change", onChange);
        const opacityBinding = folder.addInput(this.config, "overlay_opacity", { label: "default opacity", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
        const updateHzBinding = folder.addInput(this.config, "update_hz", { label: "World map Hz", min: 1, max: 20, step: 1 }).on("change", onChange);
        const ownerLinksFolder = folder.addFolder({ title: "Owner Links (Источники)", expanded: false });
        DEBUG_MAP_DEFINITIONS.forEach((definition) => {
            addTweakpaneCompactNavigationButton({
                folder: ownerLinksFolder,
                title: `↗ ${DEBUG_MAP_OWNER_TITLES[definition.owner]} · ${definition.shortTitle}`,
                onActivate: () => revealSunFlyQuickControlTarget(definition.settingsTarget, "focus"),
            });
        });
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
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugGrassLod, grassLodBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugSize, sizeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugWorldZoom, zoomBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugFollowTarget, followBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugOverlayOpacity, opacityBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.debugUpdateHz, updateHzBinding);
        return folder;
    }

    private _setWorldZoom(value: number, commit: boolean) {
        this.config.world_zoom = clampDebugMapZoom(value);
        this._drawCooldown = 0;
        this._syncViewportControls();
        if (commit) this._commitViewport();
    }

    private _setFollowTarget(target: DebugMapFollowTarget, commit: boolean) {
        const previous = this._runtimeFollowTarget;
        if (target === "free") {
            if (previous !== "free") {
                this._followBeforeFree = previous;
                this.config.manual_center_x = this._viewportCenterField.x;
                this.config.manual_center_z = this._viewportCenterField.y;
            }
            this._viewportCenterField.set(this.config.manual_center_x, this.config.manual_center_z);
            this._viewportTargetField.copy(this._viewportCenterField);
            this._viewportInitialized = true;
        } else {
            this._followBeforeFree = target;
            this._viewportInitialized = false;
        }
        this.config.follow_target = target;
        this._runtimeFollowTarget = target;
        this._drawCooldown = 0;
        this._syncViewportControls();
        if (commit) this._commitViewport();
    }

    private _setInteractionTool(tool: DebugMapInteractionTool) {
        this._interactionController?.cancel();
        if (this.config.interaction_tool === tool) {
            this._syncViewportControls();
            return;
        }
        this.config.interaction_tool = tool;
        this._syncLayout();
        this._commitViewport();
    }

    private _setNavigationMode(mode: "map" | "hero" | "raw-hero" | "world") {
        if (mode === "map") {
            this._setInteractionTool("map");
            return;
        }
        if (mode === "hero") {
            const placement = this._heroPlacementControl;
            if (!placement || placement.isAvailable?.() === false) {
                this._syncViewportControls();
                return;
            }
            this._interactionController?.cancel();
            if (this.config.interaction_tool !== "map") {
                this.config.interaction_tool = "map";
                this._commitViewport();
            }
            placement.setActive(!placement.isActive());
            this._syncLayout();
            this._syncViewportControls();
            return;
        }

        const travelMode: DebugMapTravelMode = mode === "raw-hero" ? "HERO_MOVE" : "WORLD_SCROLL";
        this._interactionController?.cancel();
        this._travelMode = travelMode;
        this._travelModeRequested = travelMode;
        this.config.interaction_tool = "travel";
        this._syncLayout();
        this._commitViewport();
    }

    private _resetViewport() {
        this._interactionController?.cancel();
        this.config.world_zoom = 1;
        this._setFollowTarget("hero", false);
        this._drawCooldown = 0;
        this._syncLayout();
        this._commitViewport();
    }

    requestTravelReset() {
        this._interactionController?.cancel();
        this._pendingTravelDelta.set(0, 0);
        this._travelPointerActive = false;
        this._travelCancelRequested = true;
        this._travelResetRequested = true;
        this.config.interaction_tool = "map";
        this._drawCooldown = 0;
        this._syncLayout();
        this._commitViewport();
    }

    private _panViewport(fieldX: number, fieldZ: number) {
        if (this.config.follow_target !== "free") {
            this._setFollowTarget("free", false);
        }
        this._viewportCenterField.x += fieldX;
        this._viewportCenterField.y += fieldZ;
        this._viewportTargetField.copy(this._viewportCenterField);
        this.config.manual_center_x = this._viewportCenterField.x;
        this.config.manual_center_z = this._viewportCenterField.y;
        this._viewportInitialized = true;
        this._drawCooldown = 0;
        this._syncViewportControls();
    }

    private _commitViewport() {
        if (this.config.follow_target === "free") {
            this.config.manual_center_x = this._viewportCenterField.x;
            this.config.manual_center_z = this._viewportCenterField.y;
        }
        this._save();
        (this._folder as any)?.refresh?.();
        this._emit();
    }

    syncTravelMode(mode: DebugMapTravelMode) {
        const next = mode === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL";
        if (next === this._travelMode) return;
        this._travelMode = next;
        this._syncViewportControls();
    }

    cancelPendingTravel() {
        this._interactionController?.cancel();
        this._requestTravelCancel();
    }

    flushPendingTravel(out: Vector2) {
        out.copy(this._pendingTravelDelta);
        const hadPending = out.lengthSq() > 0;
        this._interactionController?.cancel();
        this._pendingTravelDelta.set(0, 0);
        this._travelPointerActive = false;
        this._travelCancelRequested = false;
        return hadPending;
    }

    consumeTravelFrame(): DebugMapTravelFrame {
        this._travelFrame.delta.copy(this._pendingTravelDelta);
        this._travelFrame.active = this._travelPointerActive;
        this._travelFrame.cancelRequested = this._travelCancelRequested;
        this._travelFrame.resetRequested = this._travelResetRequested;
        this._travelFrame.modeRequested = this._travelModeRequested;
        this._pendingTravelDelta.set(0, 0);
        this._travelCancelRequested = false;
        this._travelResetRequested = false;
        this._travelModeRequested = null;
        return this._travelFrame;
    }

    private _setTravelPointerActive(active: boolean) {
        if (!active && this._travelPointerActive) {
            // Release/cancel owns the unconsumed pointer command. The Hero
            // queue receives an explicit cancellation in the same app frame.
            this._requestTravelCancel();
            return;
        }
        this._travelPointerActive = active;
    }

    private _requestTravelCancel() {
        this._pendingTravelDelta.set(0, 0);
        this._travelPointerActive = false;
        this._travelCancelRequested = true;
    }

    applyConfig(patch: Partial<DebugMapDockConfig>, commit = true) {
        const previousSize = this.config.size;
        const previousFollowTarget = this._runtimeFollowTarget;
        const previousInteractionTool = this.config.interaction_tool;
        Object.assign(this.config, normalize({ ...this.config, ...patch }));
        if (this.config.interaction_tool !== previousInteractionTool) {
            this._interactionController?.cancel();
        }
        if (this.config.size !== previousSize) {
            this._panels.forEach(panel => {
                panel.cachePixels = null;
                panel.cacheViewport = null;
            });
        }
        if (this.config.follow_target !== previousFollowTarget) {
            if (this.config.follow_target === "free") {
                if (previousFollowTarget !== "free") this._followBeforeFree = previousFollowTarget;
                this._viewportCenterField.set(this.config.manual_center_x, this.config.manual_center_z);
                this._viewportTargetField.copy(this._viewportCenterField);
                this._viewportInitialized = true;
            } else {
                this._followBeforeFree = this.config.follow_target;
                this._viewportInitialized = false;
            }
        }
        this._runtimeFollowTarget = this.config.follow_target;
        this._drawCooldown = 0;
        this._syncLayout();
        if (commit) {
            this._save();
            (this._folder as any)?.refresh?.();
            this._emit();
        }
    }

    private _getLayerOpacity(id: DebugMapDockActive) {
        const value = this.config.layer_opacity[id];
        return Math.max(0.05, Math.min(1, Number(value) || this.config.overlay_opacity));
    }

    private _setLayerOpacity(id: DebugMapDockActive, value: number, commit: boolean) {
        this.config.layer_opacity[id] = Math.max(0.05, Math.min(1, Number(value) || 1));
        const record = this._panels.get(id);
        if (record?.canvas) record.canvas.style.opacity = String(this._getLayerOpacity(id));
        if (!commit) return;
        this._save();
        this._emit();
    }

    private _save() {
        options.Set(CONFIG_KEY, this.config);
    }

    activateMap(id: DebugMapDockActive) {
        if (this._visibleMapIds && !this._visibleMapIds.has(id)) return;
        const state = this._mapStates.get(id);
        if (!state?.enabled || !state.available) return false;
        if (this.config.mode === "overlay") {
            const definition = DEBUG_MAP_DEFINITIONS.find(candidate => candidate.id === id);
            if (definition?.coordinateSpace !== "world-xz") return false;
        }
        this.config.active = id;
        this._drawCooldown = 0;
        this._save();
        (this._folder as any)?.refresh?.();
        this._syncLayout();
        this._emit();
        return true;
    }

    /**
     * Выбирает карту именно для CanvasTexture-проекции World Map. Общий Dock
     * по-прежнему может активировать GPU и screen-preview через activateMap().
     */
    activateWorldMapOverlay(id: DebugMapDockActive) {
        const record = this._panels.get(id);
        if (!record || !isDebugMapWorldMapOverlayCompatible(record.definition)) return false;
        return this.activateMap(id) === true;
    }

    getMapRuntimeStates() {
        return DEBUG_MAP_DEFINITIONS.map((definition) => ({
            definition,
            state: { ...(this._mapStates.get(definition.id) ?? {
                enabled: false,
                available: false,
                reason: "Источник не зарегистрирован",
            }) },
        }));
    }

    /**
     * Снимок активной карты для 3D-оверлея на карте мира: живой канвас и
     * field-квадрат покрытия вьюпорта (центр + мировой размер). Read-only:
     * dock ничего не знает о 3D-карте, проекцию делает host.
     */
    getActiveMapOverlaySnapshot() {
        const record = this._panels.get(this.config.active);
        const state = this._mapStates.get(this.config.active);
        if (!record
            || !isDebugMapWorldMapOverlayCompatible(record.definition)
            || state?.enabled !== true
            || state.available !== true
            || !record.canvas
            || !record.ctx
        ) return null;
        return {
            id: this.config.active,
            title: record.definition.title,
            canvas: record.canvas,
            centerFieldX: this._viewportCenterField.x,
            centerFieldZ: this._viewportCenterField.y,
            worldSize: this._viewportWorldSize,
        };
    }

    private _legacyConfigEnabled(id: DebugMapDockActive) {
        if (id === "world") return this.config.world_enabled;
        if (id === "ground") return this.config.ground_mask_enabled;
        if (id === "grass") return this.config.grass_enabled;
        if (id === "grass-lod") return this.config.grass_lod_enabled;
        return false;
    }

    private _setMapState(id: DebugMapDockActive, state: DebugMapRuntimeState) {
        const previous = this._mapStates.get(id);
        if (previous
            && previous.enabled === state.enabled
            && previous.available === state.available
            && previous.reason === state.reason
            && previous.compositeKey === state.compositeKey) return false;
        this._mapStates.set(id, state);
        return true;
    }

    private _updateMapStates(
        worldField: WorldField,
        morphMesh: MorphMesh,
        grass: Grass | null,
        worldVisualLab: WorldVisualLab | null,
        cloudField: CloudField | null,
        heroCameraEnabled: boolean,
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

        const environment = morphMesh.config.environment;
        const scatter = environment.scatter;
        const surfaceObjectsAvailable = morphMesh.config.enable === true
            && environment.enabled === true
            && scatter.enabled === true;
        changed = this._setMapState("surface-objects", {
            enabled: scatter.map_debug_enabled === true,
            available: surfaceObjectsAvailable,
            reason: scatter.map_debug_enabled !== true
                ? "Surface Objects / Debug Map D выключен"
                : morphMesh.config.enable !== true
                    ? "MorphMesh выключен"
                    : environment.enabled !== true
                        ? "Morph Environment выключен"
                        : scatter.enabled === true ? "" : "Surface Objects выключены",
        }) || changed;

        const grassAvailable = grass?.isDensityMapEnabled() === true;
        const grassEnabled = this.config.grass_enabled;
        changed = this._setMapState("grass", {
            enabled: grassEnabled,
            available: grassAvailable,
            reason: !grass
                ? "Grass не создан"
                : !grassAvailable
                    ? "Grass Density Map выключена у владельца"
                    : !this.config.grass_enabled
                        ? "Grass Density выключена в Debug Maps" : "",
        }) || changed;

        const grassLodAvailable = grass?.isLodTransitionMapAvailable() === true;
        changed = this._setMapState("grass-lod", {
            enabled: this.config.grass_lod_enabled,
            available: grassLodAvailable,
            reason: !grass
                ? "Grass не создан"
                : !this.config.grass_lod_enabled
                    ? "Grass LOD Transition выключена в Debug Maps"
                    : grassLodAvailable
                        ? ""
                        : "Grass Camera Tiles / N-M-F renderer не активен",
        }) || changed;

        const grassPulseEnabled = grass?.isPulseSpreadDebugMapEnabled() === true;
        const grassPulseAvailable = grass?.isPulseSpreadMapAvailable() === true;
        const grassContactEnabled = grass?.isPulseContactDebugMapEnabled() === true;
        const grassContactAvailable = grass?.isPulseContactMapAvailable() === true;
        changed = this._setMapState("grass-contact", {
            enabled: grassContactEnabled,
            available: grassContactAvailable,
            reason: !grass
                ? "Grass не создан"
                : !grassContactEnabled
                    ? "Grass / Interaction / Pressure Pulse / Contact Map D выключен"
                    : grassContactAvailable
                        ? ""
                        : "Grass Interaction выключен либо production trail ещё не готов",
        }) || changed;
        changed = this._setMapState("grass-pulse", {
            enabled: grassPulseEnabled,
            available: grassPulseAvailable,
            reason: !grass
                ? "Grass не создан"
                : !grassPulseEnabled
                    ? "Grass / Interaction / Island Influence / D выключен"
                    : grassPulseAvailable
                        ? ""
                        : "Island Influence выключен либо production-поле ещё не готово",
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

        const treeLodEnabled = treeConfig?.lod_map_debug === true;
        const treeLodAvailable = worldVisualLab !== null
            && treeConfig?.enabled === true
            && treeConfig.chunk_lod_enabled === true;
        changed = this._setMapState("tree-lod", {
            enabled: treeLodEnabled,
            available: treeLodAvailable,
            reason: !worldVisualLab
                ? "World Visual Lab не создан"
                : !treeLodEnabled
                    ? "Trees / retained records Debug Map D выключен"
                    : treeConfig?.enabled !== true
                        ? "Tree Layer выключен"
                        : treeConfig.chunk_lod_enabled !== true ? "Tree Chunk LOD выключен" : "",
        }) || changed;

        changed = this._setMapState("wind-density", this._getWindMapState("density")) || changed;
        changed = this._setMapState("wind-vectors", this._getWindMapState("vectors")) || changed;
        changed = this._setMapState("wind-surface", this._getWindMapState("surface")) || changed;
        changed = this._setMapState("wind-grass", this._getWindMapState("grass")) || changed;
        changed = this._setMapState("wind-cloud", this._getWindMapState("cloud")) || changed;
        changed = this._setMapState("wind-trees", this._getWindMapState("trees")) || changed;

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
            enabled: heroCameraEnabled,
            available: heroCameraAvailable,
            reason: !heroCameraEnabled
                ? "Hero Camera / debug preview выключен у владельца"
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
        const activeEntries = entries
            .filter(entry => entry.enabled && entry.state.available)
            .sort((a, b) => a.provider.id.localeCompare(b.provider.id));
        const compositeParts = activeEntries.map(entry => {
            const key = entry.provider.getChannelCompositeKey?.(channel);
            return key ? `${entry.provider.id}:${key}` : null;
        });
        const compositeKey = activeEntries.length > 0 && compositeParts.every((part): part is string => part !== null)
            ? compositeParts.join("|")
            : null;
        const channelTitle = DEBUG_MAP_DEFINITIONS.find(definition => definition.channel === channel)?.title ?? channel;
        return {
            enabled,
            available,
            compositeKey,
            reason: !enabled
                ? `${channelTitle} D выключен`
                : available ? "" : firstUnavailableReason || "World Wind source недоступен",
        };
    }

    private _resolveOverlayAliases() {
        const aliases = new Map<DebugMapDockActive, DebugMapDockActive>();
        if (this.config.mode !== "overlay") return aliases;
        const groups = new Map<string, DebugMapDefinition[]>();
        DEBUG_MAP_DEFINITIONS.forEach((definition) => {
            if (definition.kind !== "cpu" || !definition.channel) return;
            const state = this._mapStates.get(definition.id);
            if (!state?.enabled || !state.available || !state.compositeKey) return;
            const group = groups.get(state.compositeKey) ?? [];
            group.push(definition);
            groups.set(state.compositeKey, group);
        });
        groups.forEach((definitions) => {
            if (definitions.length < 2) return;
            definitions.sort((a, b) => a.order - b.order);
            const representative = definitions.find(definition => definition.id === "wind-vectors")
                ?? definitions[0];
            definitions.forEach((definition) => {
                if (definition.id !== representative.id) aliases.set(definition.id, representative.id);
            });
        });
        return aliases;
    }

    private _syncLayout() {
        if (!this._root) return;
        const tabsMode = this.config.mode === "tabs";
        const overlayMode = this.config.mode === "overlay";
        const overlayAliases = this._resolveOverlayAliases();
        const selectable = DEBUG_MAP_DEFINITIONS.filter(definition => {
            if (!this._panels.has(definition.id)) return false;
            const state = this._mapStates.get(definition.id);
            return state?.enabled === true
                && state.available === true
                && (!overlayMode || definition.coordinateSpace === "world-xz")
                && (!overlayMode || !overlayAliases.has(definition.id));
        });
        const previousActive = this.config.active;
        const activeRepresentative = overlayAliases.get(this.config.active);
        if (overlayMode && activeRepresentative) this.config.active = activeRepresentative;
        const activeState = this._mapStates.get(this.config.active);
        const activeDefinition = DEBUG_MAP_DEFINITIONS.find(definition => definition.id === this.config.active);
        const activeSpaceInvalid = overlayMode && activeDefinition?.coordinateSpace !== "world-xz";
        if ((tabsMode || overlayMode) && (!activeState?.enabled || !activeState.available || activeSpaceInvalid)) {
            const fallback = overlayMode
                ? selectable.find(definition => definition.kind === "gpu") ?? selectable[0]
                : selectable[0];
            if (fallback) this.config.active = fallback.id;
        }
        if (this.config.active !== previousActive) {
            this._save();
            (this._folder as any)?.refresh?.();
        }
        const hasStackPanel = DEBUG_MAP_DEFINITIONS.some(definition => (
            this._panels.has(definition.id)
            && this._mapStates.get(definition.id)?.enabled === true
        ));
        this._root.style.display = this.config.enabled && (tabsMode || overlayMode || hasStackPanel) ? "flex" : "none";
        this._root.classList.toggle("is-overlay", overlayMode);
        this._root.classList.toggle("is-tabs", tabsMode);
        this._root.classList.toggle("is-travel-tool", this.config.interaction_tool === "travel");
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
            const linkedTo = overlayMode ? overlayAliases.get(record.definition.id) : undefined;
            const linkedTitle = linkedTo
                ? DEBUG_MAP_DEFINITIONS.find(definition => definition.id === linkedTo)?.title
                : undefined;
            const isActive = record.definition.id === this.config.active;
            const visible = !this.config.enabled
                ? false
                : tabsMode
                    ? usable && isActive
                    : overlayMode
                        ? record.definition.coordinateSpace !== "world-xz"
                            ? false
                            : record.definition.kind === "gpu"
                            ? usable && isActive
                            : usable && !linkedTo
                        : state.enabled;
            record.panel.style.display = visible ? "block" : "none";
            record.panel.classList.toggle("is-unavailable", state.enabled && !state.available);
            record.tabRow.classList.toggle("is-linked", linkedTo != null);
            record.panel.dataset.available = state.available ? "true" : "false";
            record.status.textContent = state.reason || "Источник недоступен";
            record.body.style.width = `${this.config.size}px`;
            record.body.style.height = `${this.config.size}px`;
            record.tabRow.style.display = tabsMode
                || (overlayMode && state.enabled && record.definition.coordinateSpace === "world-xz")
                ? ""
                : "none";
            record.tab.disabled = !usable || linkedTo != null;
            record.tab.classList.toggle("is-active", usable && isActive);
            record.tab.classList.toggle("is-enabled", state.enabled);
            record.tab.title = linkedTo
                ? `${record.definition.title}: совпадает с ${linkedTitle ?? linkedTo}; отдельный слой Overlay не рисуется`
                : usable
                ? `${record.definition.title}: доступно`
                : `${record.definition.title}: ${state.reason || (state.enabled ? "источник недоступен" : "выключено владельцем")}`;
            record.opacity.value = String(this._getLayerOpacity(record.definition.id));
            record.opacity.disabled = record.definition.kind === "gpu" || !usable || linkedTo != null;
            if (record.canvas) {
                record.canvas.style.opacity = overlayMode ? String(this._getLayerOpacity(record.definition.id)) : "1";
                record.canvas.style.mixBlendMode = overlayMode ? "screen" : "normal";
            }
        });
        let hasVisibleWorldMap = false;
        if (this._viewportControls) {
            hasVisibleWorldMap = DEBUG_MAP_DEFINITIONS.some((definition) => {
                if (definition.coordinateSpace !== "world-xz") return false;
                const record = this._panels.get(definition.id);
                return record?.panel.style.display !== "none";
            });
            this._viewportControls.style.width = `${this.config.size}px`;
            this._viewportControls.classList.toggle("is-compact", this.config.size < 216);
            this._viewportControls.style.display = this.config.enabled && hasVisibleWorldMap ? "grid" : "none";
        }
        if (this._travelRail) {
            this._travelRail.style.display = this.config.enabled && hasVisibleWorldMap ? "flex" : "none";
        }
        this._interactionController?.setEnabled(this.config.enabled && hasVisibleWorldMap);
        this._syncViewportControls();
    }

    private _updateViewport(delta: number, worldField: WorldField, heroWorld: Vector3 | null, camera: Camera) {
        const textureWorldSize = Math.max(1, worldField.heightTextureSize || worldField.chunkConfig.chunkSize);
        this._viewportChunkSize = Math.max(0.0001, worldField.chunkConfig.chunkSize);
        this._viewportWorldSize = resolveDebugMapWorldSize(
            textureWorldSize,
            this.config.world_zoom,
            worldField.chunkConfig.chunkSize,
            this._minimumWorldSize > 0 ? this._minimumWorldSize : undefined,
        );
        const mapCenter = worldField.getHeightTextureCenterField(this._mapCenterField);
        camera.getWorldPosition(this._cameraWorld);
        worldField.worldToFieldPosition(this._cameraWorld, this._cameraField);
        if (this.config.follow_target === "free") {
            if (!this._viewportInitialized) {
                this._viewportCenterField.set(this.config.manual_center_x, this.config.manual_center_z);
                this._viewportInitialized = true;
            }
            this._viewportTargetField.copy(this._viewportCenterField);
        } else if (this.config.follow_target === "world") {
            this._viewportTargetField.copy(mapCenter);
        } else if (this.config.follow_target === "camera" || !heroWorld) {
            this._viewportTargetField.copy(this._cameraField);
        } else {
            worldField.worldToFieldPosition(heroWorld, this._viewportTargetField);
        }
        if (this.config.follow_target !== "free") {
            const center = advanceDebugMapCenter({
                current: { x: this._viewportCenterField.x, z: this._viewportCenterField.y },
                target: { x: this._viewportTargetField.x, z: this._viewportTargetField.y },
                worldSize: this._viewportWorldSize,
                delta,
                initialized: this._viewportInitialized,
            });
            this._viewportCenterField.set(center.x, center.z);
            this._viewportInitialized = true;
        }
        this._syncViewportControls();
    }

    private _syncViewportControls() {
        if (this._zoomInput) this._zoomInput.value = String(debugMapZoomToSlider(this.config.world_zoom));
        if (this._zoomOutButton) this._zoomOutButton.disabled = this.config.world_zoom <= DEBUG_MAP_ZOOM_MIN + 0.000001;
        if (this._zoomInButton) this._zoomInButton.disabled = this.config.world_zoom >= DEBUG_MAP_ZOOM_MAX - 0.000001;
        this._followButtons.forEach((button, target) => {
            const active = target === this.config.follow_target;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", active ? "true" : "false");
        });
        const mapActive = this.config.interaction_tool === "map";
        const placementAvailable = this._heroPlacementControl != null
            && this._heroPlacementControl.isAvailable?.() !== false;
        const heroActive = placementAvailable
            && this._heroPlacementControl?.isActive() === true;
        const rawHeroActive = this.config.interaction_tool === "travel"
            && this._travelMode === "HERO_MOVE";
        const worldActive = this.config.interaction_tool === "travel" && this._travelMode === "WORLD_SCROLL";
        this._mapToolButton?.classList.toggle("is-active", mapActive);
        this._mapToolButton?.classList.toggle("is-map-active", mapActive);
        this._heroTravelButton?.classList.toggle("is-active", heroActive);
        this._rawHeroTravelButton?.classList.toggle("is-active", rawHeroActive);
        this._worldTravelButton?.classList.toggle("is-active", worldActive);
        this._mapToolButton?.setAttribute("aria-pressed", mapActive ? "true" : "false");
        this._heroTravelButton?.setAttribute("aria-pressed", heroActive ? "true" : "false");
        this._heroTravelButton && (this._heroTravelButton.disabled = !placementAvailable);
        this._rawHeroTravelButton?.setAttribute("aria-pressed", rawHeroActive ? "true" : "false");
        this._worldTravelButton?.setAttribute("aria-pressed", worldActive ? "true" : "false");
        if (!this._viewportLabel) return;
        const safeChunkSize = this._viewportChunkSize;
        const chunks = this._viewportWorldSize / safeChunkSize;
        this._viewportLabel.textContent = `${this.config.world_zoom.toFixed(2)}× · ${chunks.toFixed(chunks < 10 ? 1 : 0)} ch · ${this._viewportWorldSize.toFixed(1)} wu`;
        this._viewportLabel.title = `World span: ${this._viewportWorldSize.toFixed(2)} units / ${chunks.toFixed(2)} chunks`;
    }

    update(delta: number, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null, heroCameraEnabled = false, heroCameraAvailable = false, minimumWorldSize = 0) {
        if (!this.config.enabled) return;
        this._minimumWorldSize = Math.max(0, Number(minimumWorldSize) || 0);
        this._updateViewport(delta, worldField, heroWorld, camera);
        // Частота карт — UI-cadence, а не simulation time: в Map Editor
        // `paused` приходит delta 0, и карты вместе с их доступностью
        // переставали обновляться до ближайшего сброса cooldown.
        const nowMs = performance.now();
        const wallDelta = this._lastUpdateWallAt > 0
            ? Math.min(1, Math.max(0, (nowMs - this._lastUpdateWallAt) / 1000))
            : 0;
        this._lastUpdateWallAt = nowMs;
        this._drawCooldown -= Math.max(0, delta, wallDelta);
        const redraw = this._drawCooldown <= 0;
        if (redraw) {
            this._drawCooldown = 1 / this.config.update_hz;
            if (this._updateMapStates(worldField, morphMesh, grass, worldVisualLab, cloudField, heroCameraEnabled, heroCameraAvailable)) {
                this._syncLayout();
                this._emit();
            }
        }
        const visibleRecords = DEBUG_MAP_DEFINITIONS
            .map(definition => this._panels.get(definition.id))
            .filter((record): record is DebugMapPanelRecord => {
                if (!record || record.panel.style.display === "none") return false;
                const state = this._mapStates.get(record.definition.id);
                return state?.enabled === true && state.available === true;
            });
        const visibleCpuMaps = DEBUG_MAP_DEFINITIONS.filter(definition => {
            if (definition.kind !== "cpu") return false;
            const record = this._panels.get(definition.id);
            const state = this._mapStates.get(definition.id);
            return record?.panel.style.display !== "none" && state?.enabled === true && state.available === true;
        });
        if (visibleRecords.length === 0) return;
        if (redraw) {
            visibleCpuMaps.forEach(definition => {
                this._drawCpuMap(definition, worldField, morphMesh, grass, worldVisualLab);
            });
        }
        visibleCpuMaps.forEach(definition => this._presentCpuMap(definition));
        this._panels.forEach(record => this._clearDecoration(record));
        const decorationRecords = this.config.mode === "stack"
            ? visibleRecords
            : [visibleRecords.find(record => record.definition.id === this.config.active) ?? visibleRecords[visibleRecords.length - 1]];
        decorationRecords.forEach(record => this._drawPanelDecoration(
            record,
            worldField,
            morphMesh,
            cloudField,
            heroWorld,
            heroMotion,
            camera,
        ));
    }

    getCloudMapRect(renderCanvas: HTMLCanvasElement): DebugMapRect | null {
        const rect = this._getGpuPanelRect(this._panels.get("cloud"), renderCanvas, true);
        if (!rect) return null;
        return {
            ...rect,
            centerFieldX: this._viewportCenterField.x,
            centerFieldZ: this._viewportCenterField.y,
            worldSize: this._viewportWorldSize,
        };
    }

    getHeroCameraRect(renderCanvas: HTMLCanvasElement) {
        return this._getGpuPanelRect(this._panels.get("camera"), renderCanvas, false);
    }

    /** Лёгкий camera-only frame sync: не требует fake WorldField/MorphMesh. */
    syncHeroCameraPreview(enabled: boolean, available: boolean, reason = "") {
        const changed = this._setMapState("camera", {
            enabled,
            available,
            reason: !enabled
                ? "Hero Camera / debug preview выключен у владельца"
                : available ? "" : reason || "Hero Camera debug mode недоступен",
        });
        if (changed) this._syncLayout();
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

    private _drawCpuMap(definition: DebugMapDefinition, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, worldVisualLab: WorldVisualLab | null) {
        const record = this._panels.get(definition.id);
        const canvas = record?.cacheCanvas;
        const ctx = record?.cacheCtx;
        if (!canvas || !ctx) return;
        const size = Math.max(1, Math.ceil(this.config.size * DEBUG_MAP_CACHE_OVERSCAN));
        if (canvas.width !== size || canvas.height !== size) {
            canvas.width = size;
            canvas.height = size;
            record.cachePixels = null;
        }
        const texture = worldField.heightTexture;
        const image = texture instanceof DataTexture ? texture.image : null;
        const source = image?.data as Uint8Array | undefined;
        const sourceWidth = Number(image?.width) || 0;
        const grassPulseSnapshot = definition.id === "grass-pulse"
            ? grass?.getPulseSpreadDebugSnapshot() ?? null
            : null;
        const grassContactSnapshot = definition.id === "grass-contact"
            ? grass?.getPulseContactDebugSnapshot() ?? null
            : null;
        const centerX = this._viewportCenterField.x;
        const centerZ = this._viewportCenterField.y;
        const worldSize = this._viewportWorldSize * DEBUG_MAP_CACHE_OVERSCAN;
        const treeConfig = worldVisualLab?.config.trees;
        const grassLodSnapshot = definition.id === "grass-lod"
            ? grass?.getLodTransitionMapSnapshot() ?? null
            : null;
        const grassLodTiles = grassLodSnapshot
            ? new Map(grassLodSnapshot.tiles.map(tile => [`${tile.relativeChunkX}|${tile.relativeChunkZ}`, tile] as const))
            : null;
        const sampleGrassLodCurve = (value: number) => {
            const samples = grassLodSnapshot?.lodCurveSamples;
            if (!samples || samples.length < 8) return Math.max(0, Math.min(1, value));
            const sampleCount = samples.length / 4;
            const position = Math.max(0, Math.min(1, value)) * (sampleCount - 1);
            const low = Math.floor(position);
            const high = Math.min(sampleCount - 1, low + 1);
            const mix = position - low;
            const a = samples[low * 4] / 255;
            const b = samples[high * 4] / 255;
            return a + (b - a) * mix;
        };
        const pixelMap = definition.id === "world"
            || definition.id === "ground"
            || definition.id === "grass"
            || definition.id === "grass-lod"
            || definition.id === "grass-contact"
            || definition.id === "grass-pulse"
            || definition.id === "tree-density";
        if (pixelMap) {
            const pixels = record.cachePixels ??= ctx.createImageData(size, size);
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
                        // Height atlas — tiled ring (slot = chunk mod (window+1)),
                        // поэтому линейное чтение image.data давало сдвиг тайлов
                        // после пересечения чанка и масштаб (n+1)/n. Декодирует
                        // владелец тем же путём, что displace_text.glsl.
                        const sampled = source && sourceWidth > 0
                            ? worldField.sampleSurfaceTextureNormalizedAtField(fieldX, fieldZ)
                            : null;
                        const h = sampled ?? 0.12;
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
                    } else if (definition.id === "grass-lod" && grassLodSnapshot && grassLodTiles) {
                        let localX = fieldX - grassLodSnapshot.fieldCenterX;
                        let localZ = fieldZ - grassLodSnapshot.fieldCenterZ;
                        const period = grassLodSnapshot.fieldPeriod;
                        if (period > 0.0001) {
                            localX -= Math.round(localX / period) * period;
                            localZ -= Math.round(localZ / period) * period;
                        }
                        const relativeChunkX = Math.round(
                            (localX - grassLodSnapshot.gridOriginLocalX) / grassLodSnapshot.tileSize,
                        );
                        const relativeChunkZ = Math.round(
                            (localZ - grassLodSnapshot.gridOriginLocalZ) / grassLodSnapshot.tileSize,
                        );
                        const tile = grassLodTiles.get(`${relativeChunkX}|${relativeChunkZ}`);
                        if (tile) {
                            const nearCount = Math.max(0, grassLodSnapshot.nearPerChunk);
                            const midCount = Math.max(0, grassLodSnapshot.midPerChunk);
                            const farCount = Math.max(0, grassLodSnapshot.farPerChunk);
                            const sourceCount = Math.max(0.0001, tile.sourceCount);
                            const rootRadius = Math.max(Math.abs(localX), Math.abs(localZ));
                            const centerHalf = grassLodSnapshot.centerTiles * grassLodSnapshot.tileSize * 0.5;
                            const midHalf = grassLodSnapshot.midTiles * grassLodSnapshot.tileSize * 0.5;
                            const blend = Math.max(0, grassLodSnapshot.transitionBlendWorld);
                            let targetCount = tile.band === "near" ? nearCount : tile.band === "mid" ? midCount : farCount;
                            if (blend > 0.0001) {
                                if (tile.band === "near" && nearCount > midCount) {
                                    const k = sampleGrassLodCurve((centerHalf - rootRadius) / blend);
                                    targetCount = midCount + (nearCount - midCount) * k;
                                } else if (tile.band === "mid") {
                                    if (midCount > nearCount) {
                                        const k = sampleGrassLodCurve((rootRadius - centerHalf) / blend);
                                        targetCount = Math.min(targetCount, nearCount + (midCount - nearCount) * k);
                                    }
                                    if (midCount > farCount && midHalf > centerHalf + 0.0001) {
                                        const k = sampleGrassLodCurve((midHalf - rootRadius) / blend);
                                        targetCount = Math.min(targetCount, farCount + (midCount - farCount) * k);
                                    }
                                } else if (tile.band === "far" && farCount > midCount && midHalf > centerHalf + 0.0001) {
                                    const k = sampleGrassLodCurve((rootRadius - midHalf) / blend);
                                    targetCount = midCount + (farCount - midCount) * k;
                                }
                            }
                            const visibleK = Math.max(0, Math.min(1, targetCount / sourceCount));
                            const streamK = Math.max(0, Math.min(1, tile.streamK));
                            const brightness = (0.22 + visibleK * 0.78) * (0.2 + streamK * 0.8);
                            const color = GRASS_LOD_MAP_RGB[tile.band];
                            r = color[0] * brightness;
                            g = color[1] * brightness;
                            b = color[2] * brightness;
                            a = 44 + streamK * 211;
                        }
                    } else if (definition.id === "grass-contact" && grass && grassContactSnapshot) {
                        const packed = grass.samplePulseContactDebugAtField(fieldX, fieldZ);
                        const trail = (packed & 1) !== 0;
                        const fresh = (packed & 2) !== 0;
                        const pressure = ((packed >>> 8) & 255) / 255;
                        const output = ((packed >>> 16) & 255) / 255;
                        const applied = ((packed >>> 24) & 255) / 255;
                        const channels = grass.getPulseContactDebugChannels();
                        let visible = false;
                        if (channels.trail && trail) {
                            const color = GRASS_PULSE_CONTACT_DEBUG_COLORS.trail;
                            const strength = 0.22 + applied * 0.78;
                            r = color[0] * strength;
                            g = color[1] * strength;
                            b = color[2] * strength;
                            a = 36 + applied * 184;
                            visible = true;
                        }
                        if (channels.pressure && pressure > 0.001) {
                            const color = GRASS_PULSE_CONTACT_DEBUG_COLORS.pressure;
                            const mix = pressure * 0.82;
                            r += (color[0] - r) * mix;
                            g += (color[1] - g) * mix;
                            b += (color[2] - b) * mix;
                            a = Math.max(a, 45 + pressure * 190);
                            visible = true;
                        }
                        if (channels.output && output > 0.001) {
                            const color = GRASS_PULSE_CONTACT_DEBUG_COLORS.output;
                            r += (color[0] - r) * output;
                            g += (color[1] - g) * output;
                            b += (color[2] - b) * output;
                            a = Math.max(a, 64 + output * 191);
                            visible = true;
                        }
                        if (channels.fresh && fresh) {
                            const color = GRASS_PULSE_CONTACT_DEBUG_COLORS.fresh;
                            r = color[0];
                            g = color[1];
                            b = color[2];
                            a = 255;
                            visible = true;
                        }
                        if (!visible) a = 0;
                    } else if (definition.id === "grass-pulse" && grass) {
                        const packed = grass.samplePulseSpreadDebugAtField(fieldX, fieldZ);
                        const passable = (packed & 1) !== 0;
                        const seed = (packed & 2) !== 0;
                        const frontier = (packed & 4) !== 0;
                        const reachable = (packed & 8) !== 0;
                        const active = ((packed >>> 8) & 255) / 255;
                        const channels = grass.getPulseSpreadDebugChannels();
                        let color: readonly [number, number, number] = GRASS_PULSE_SPREAD_DEBUG_COLORS.gap;
                        let visible = channels.passable;
                        if (passable && channels.passable) color = GRASS_PULSE_SPREAD_DEBUG_COLORS.passable;
                        if (reachable && channels.reachable) {
                            color = GRASS_PULSE_SPREAD_DEBUG_COLORS.reachable;
                            visible = true;
                        }
                        if (frontier && channels.frontier) {
                            color = GRASS_PULSE_SPREAD_DEBUG_COLORS.frontier;
                            visible = true;
                        }
                        if (seed && channels.seed) {
                            color = GRASS_PULSE_SPREAD_DEBUG_COLORS.seed;
                            visible = true;
                        }
                        const activeMix = channels.active ? active : 0;
                        const activeColor = GRASS_PULSE_SPREAD_DEBUG_COLORS.active;
                        r = color[0] + (activeColor[0] - color[0]) * activeMix;
                        g = color[1] + (activeColor[1] - color[1]) * activeMix;
                        b = color[2] + (activeColor[2] - color[2]) * activeMix;
                        a = visible || activeMix > 0.001 ? 255 : 0;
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

        const interactionGrid = definition.id === "grass-contact"
            ? grassContactSnapshot
            : definition.id === "grass-pulse"
                ? grassPulseSnapshot
                : null;
        if (interactionGrid && interactionGrid.chunkSize > 0) {
            const chunkSize = interactionGrid.chunkSize;
            const left = interactionGrid.centerFieldX - interactionGrid.worldSize * 0.5;
            const right = interactionGrid.centerFieldX + interactionGrid.worldSize * 0.5;
            const bottom = interactionGrid.centerFieldZ - interactionGrid.worldSize * 0.5;
            const top = interactionGrid.centerFieldZ + interactionGrid.worldSize * 0.5;
            ctx.save();
            ctx.strokeStyle = definition.id === "grass-contact"
                ? "rgba(109,232,255,.42)"
                : "rgba(202,72,255,.34)";
            ctx.lineWidth = 1;
            for (let fieldX = left; fieldX <= right + chunkSize * 0.25; fieldX += chunkSize) {
                const start = toMap(fieldX, bottom);
                const end = toMap(fieldX, top);
                ctx.beginPath();
                ctx.moveTo(start.x, start.y);
                ctx.lineTo(end.x, end.y);
                ctx.stroke();
            }
            for (let fieldZ = bottom; fieldZ <= top + chunkSize * 0.25; fieldZ += chunkSize) {
                const start = toMap(left, fieldZ);
                const end = toMap(right, fieldZ);
                ctx.beginPath();
                ctx.moveTo(start.x, start.y);
                ctx.lineTo(end.x, end.y);
                ctx.stroke();
            }
            const windowMin = toMap(left, top);
            const windowMax = toMap(right, bottom);
            ctx.strokeStyle = definition.id === "grass-contact"
                ? "rgba(109,232,255,.9)"
                : "rgba(202,72,255,.78)";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(
                windowMin.x,
                windowMin.y,
                windowMax.x - windowMin.x,
                windowMax.y - windowMin.y,
            );
            ctx.restore();
        }

        if (definition.id === "grass-contact" && grassContactSnapshot?.contactActive) {
            const contact = toMap(grassContactSnapshot.contactFieldX, grassContactSnapshot.contactFieldZ);
            const radiusPx = grassContactSnapshot.contactRadius / Math.max(0.0001, worldSize) * size;
            ctx.save();
            ctx.strokeStyle = "rgba(255,255,255,.92)";
            ctx.fillStyle = "rgba(255,255,255,.94)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(contact.x, contact.y, radiusPx, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(contact.x, contact.y, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        if (
            definition.id === "grass-pulse"
            && grassPulseSnapshot
            && grassPulseSnapshot.circles.length > 0
            && grass?.getPulseSpreadDebugChannels().seed !== false
        ) {
            const color = GRASS_PULSE_SPREAD_DEBUG_COLORS.active;
            const seedColor = GRASS_PULSE_SPREAD_DEBUG_COLORS.seed;
            ctx.save();
            // Каждый круг — одна сессия контакта; прозрачность гаснет вместе
            // с остатком жизни волны. Пунктир — конфигурный radius; сплошной —
            // фактическая дальность min(radius, speed × life). Внутреннее
            // кольцо показывает конец полной силы, полоса до внешнего кольца —
            // настраиваемый spatial falloff.
            for (let i = 0; i < grassPulseSnapshot.circles.length; i++) {
                const circle = grassPulseSnapshot.circles[i];
                const center = toMap(circle.fieldX, circle.fieldZ);
                const radiusPx = circle.radius / Math.max(0.0001, worldSize) * size;
                const reachPx = circle.reachWorld / Math.max(0.0001, worldSize) * size;
                const fullReachPx = circle.fullReachWorld / Math.max(0.0001, worldSize) * size;
                const lifeK = Math.max(0, Math.min(1, circle.lifeK));
                const fade = 0.2 + 0.8 * lifeK;
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = `rgba(${color[0]},${color[1]},${color[2]},${(0.55 * fade).toFixed(3)})`;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                if (reachPx > 0.5) {
                    if (reachPx > fullReachPx + 0.5) {
                        const gradient = ctx.createRadialGradient(
                            center.x,
                            center.y,
                            Math.max(0, fullReachPx),
                            center.x,
                            center.y,
                            reachPx,
                        );
                        gradient.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${(0.16 * fade).toFixed(3)})`);
                        gradient.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
                        ctx.fillStyle = gradient;
                        ctx.beginPath();
                        ctx.arc(center.x, center.y, reachPx, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    if (fullReachPx > 0.5) {
                        ctx.strokeStyle = `rgba(${color[0]},${color[1]},${color[2]},${(0.9 * fade).toFixed(3)})`;
                        ctx.beginPath();
                        ctx.arc(center.x, center.y, fullReachPx, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                    ctx.strokeStyle = `rgba(${seedColor[0]},${seedColor[1]},${seedColor[2]},${(0.95 * fade).toFixed(3)})`;
                    ctx.beginPath();
                    ctx.arc(center.x, center.y, reachPx, 0, Math.PI * 2);
                    ctx.stroke();
                }
                ctx.fillStyle = `rgba(${seedColor[0]},${seedColor[1]},${seedColor[2]},${fade.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(center.x, center.y, i === grassPulseSnapshot.circles.length - 1 ? 3 : 2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        if (definition.id === "world") {
            const chunkSize = Math.max(0.0001, worldField.chunkConfig.chunkSize);
            const left = centerX - worldSize * 0.5;
            const right = centerX + worldSize * 0.5;
            const bottom = centerZ - worldSize * 0.5;
            const top = centerZ + worldSize * 0.5;
            ctx.strokeStyle = "rgba(220,235,255,.20)";
            ctx.lineWidth = 1;
            for (let x = Math.floor(left / chunkSize) * chunkSize; x <= right; x += chunkSize) {
                const p = (x - left) / worldSize * size;
                ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
            }
            for (let z = Math.floor(bottom / chunkSize) * chunkSize; z <= top; z += chunkSize) {
                const p = (top - z) / worldSize * size;
                ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
            }

            const lodCenter = toMap(
                worldField.chunkDebug.centerFieldX,
                worldField.chunkDebug.centerFieldZ,
            );
            const drawLod = (windowMode: number, color: string, inset = 0) => {
                const width = windowModeToSize(windowMode) * chunkSize / worldSize * size;
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.5;
                ctx.strokeRect(
                    lodCenter.x - width * 0.5 + inset,
                    lodCenter.y - width * 0.5 + inset,
                    width - inset * 2,
                    width - inset * 2,
                );
            };
            drawLod(morphMesh.config.lod.far_window, "rgba(255,92,92,.88)");
            drawLod(morphMesh.config.lod.mid_window, "rgba(255,216,76,.94)");
            drawLod(morphMesh.config.lod.near_window, "rgba(85,255,128,.96)");

        }

        if (definition.id === "surface-objects") {
            morphMesh.getScatterDebugChunks().forEach(chunk => {
                const center = toMap(chunk.centerX, chunk.centerZ);
                const width = chunk.size / worldSize * size;
                ctx.save();
                ctx.strokeStyle = chunk.band === "near" ? "#48ff7a"
                    : chunk.band === "mid" ? "#ffcf4a" : "#9a72ff";
                ctx.globalAlpha = chunk.band === "preload" ? 0.38 : Math.max(0.2, chunk.fade * 0.68);
                ctx.setLineDash(chunk.band === "preload" ? [4, 3] : []);
                ctx.strokeRect(center.x - width * 0.5, center.y - width * 0.5, width, width);
                ctx.restore();
            });
            morphMesh.forEachScatterDebugPoint((fieldX, fieldZ, band, fade) => {
                const point = toMap(fieldX, fieldZ);
                if (point.x < 0 || point.x > size || point.y < 0 || point.y > size) return;
                ctx.fillStyle = band === "near" ? "#48ff7a" : band === "mid" ? "#ffcf4a" : "#9a72ff";
                ctx.globalAlpha = Math.max(0.16, fade);
                ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
            });
            ctx.globalAlpha = 1;
        }

        if (definition.id === "tree-lod" && treeConfig?.lod_map_debug) {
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

        record.cacheViewport = { centerFieldX: centerX, centerFieldZ: centerZ, worldSize };
    }

    private _presentCpuMap(definition: DebugMapDefinition) {
        const record = this._panels.get(definition.id);
        const canvas = record?.canvas;
        const ctx = record?.ctx;
        const cache = record?.cacheCanvas;
        const cacheViewport = record?.cacheViewport;
        if (!record || !canvas || !ctx || !cache || !cacheViewport) return;
        const size = this.config.size;
        if (canvas.width !== size || canvas.height !== size) {
            canvas.width = size;
            canvas.height = size;
        }
        const viewport = {
            centerFieldX: this._viewportCenterField.x,
            centerFieldZ: this._viewportCenterField.y,
            worldSize: this._viewportWorldSize,
        };
        if (!isDebugMapViewportInsideCache(cacheViewport, viewport)) {
            this._drawCooldown = 0;
        }
        const crop = resolveDebugMapViewportCrop(cacheViewport, viewport, cache.width);
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(
            cache,
            crop.sx,
            crop.sy,
            crop.sourceSize,
            crop.sourceSize,
            0,
            0,
            size,
            size,
        );
    }

    private _clearDecoration(record: DebugMapPanelRecord) {
        const ctx = record.decorationCtx;
        if (!ctx) return;
        const size = this.config.size;
        if (record.decoration.width !== size || record.decoration.height !== size) {
            record.decoration.width = size;
            record.decoration.height = size;
        }
        ctx.clearRect(0, 0, size, size);
    }

    private _drawPanelDecoration(
        record: DebugMapPanelRecord,
        worldField: WorldField,
        morphMesh: MorphMesh,
        cloudField: CloudField | null,
        heroWorld: Vector3 | null,
        heroMotion: Vector3 | null,
        camera: Camera,
    ) {
        const ctx = record.decorationCtx;
        if (!ctx) return;
        const size = this.config.size;
        this._clearDecoration(record);
        if (record.definition.coordinateSpace !== "world-xz") return;
        ctx.save();
        ctx.font = "bold 9px ui-monospace,monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(230,242,255,.88)";
        ctx.fillText("N", size * 0.5, 9);
        ctx.fillText("S", size * 0.5, size - 9);
        ctx.fillStyle = "rgba(230,242,255,.58)";
        ctx.fillText("W", 9, size * 0.5);
        ctx.fillText("E", size - 9, size * 0.5);

        const toMap = (fieldX: number, fieldZ: number) => ({
            x: (fieldX - (this._viewportCenterField.x - this._viewportWorldSize * 0.5)) / this._viewportWorldSize * size,
            y: (this._viewportCenterField.y + this._viewportWorldSize * 0.5 - fieldZ) / this._viewportWorldSize * size,
        });
        const drawArrow = (x: number, y: number, dx: number, dy: number, color: string, label: string, length: number) => {
            if (x < -length || x > size + length || y < -length || y > size + length) return;
            const magnitude = Math.hypot(dx, dy) || 1;
            const endX = x + dx / magnitude * length;
            const endY = y + dy / magnitude * length;
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(endX, endY);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = "9px ui-monospace,monospace";
            ctx.textAlign = "left";
            ctx.fillText(label, x + 5, y - 5);
        };
        camera.getWorldPosition(this._cameraWorld);
        worldField.worldToFieldPosition(this._cameraWorld, this._cameraField);
        camera.getWorldDirection(this._cameraForward);
        const cameraPoint = toMap(this._cameraField.x, this._cameraField.y);
        drawArrow(cameraPoint.x, cameraPoint.y, this._cameraForward.x, -this._cameraForward.z, "#ffffff", "Cam", 22);
        if (heroWorld) {
            worldField.worldToFieldPosition(heroWorld, this._heroField);
            const heroPoint = toMap(this._heroField.x, this._heroField.y);
            const motion = heroMotion && heroMotion.lengthSq() > 0.000001 ? heroMotion : this._cameraForward;
            drawArrow(heroPoint.x, heroPoint.y, motion.x, -motion.z, "#2ee8ff", "Hero", 20);
        }

        const sunRuntime = cloudField?.getSunRuntime(this._sunDirection);
        // CloudField — единственный runtime-owner направления солнца. Старый
        // Morph azimuth/elevation остаётся только standalone fallback, когда
        // CloudField отсутствует целиком.
        const sunDirection = sunRuntime?.direction ?? this._sunDirection.set(
            Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180)
                * Math.cos(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
            Math.sin(morphMesh.config.environment.sun.elevation * Math.PI / 180),
            Math.cos(morphMesh.config.environment.sun.elevation * Math.PI / 180)
                * Math.sin(morphMesh.config.environment.sun.azimuth * Math.PI / 180),
        );
        const horizontal = Math.hypot(sunDirection.x, sunDirection.z) || 1;
        const startX = size - 26;
        const startY = 17;
        const endX = startX + sunDirection.x / horizontal * 13;
        const endY = startY - sunDirection.z / horizontal * 13;
        ctx.strokeStyle = "#ffb45d";
        ctx.fillStyle = "#ffb45d";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(startX, startY, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        ctx.font = "8px ui-monospace,monospace";
        ctx.textAlign = "right";
        ctx.fillText("Sun", size - 4, 30);
        ctx.restore();
    }

    dispose() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        this._releaseHeroPlacementControl?.();
        this._releaseHeroPlacementControl = null;
        this._heroPlacementControl = null;
        this._interactionController?.dispose();
        this._interactionController = null;
        this._root?.remove();
        this._root = null;
        this._tabs = null;
        this._content = null;
        this._stack = null;
        this._travelRail = null;
        this._viewportControls = null;
        this._zoomInput = null;
        this._zoomOutButton = null;
        this._zoomInButton = null;
        this._followButtons.clear();
        this._viewportLabel = null;
        this._mapToolButton = null;
        this._heroTravelButton = null;
        this._rawHeroTravelButton = null;
        this._worldTravelButton = null;
        this._panels.clear();
        this._visibleMapIds = null;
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
