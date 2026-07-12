import { Camera, DataTexture, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import { addConfigEnableBinding, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import { windowModeToSize } from "../../config";
import options from "../../options";
import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import type { WorldField } from "../WorldField/WorldField";

const CONFIG_KEY = "debug_map_dock_config_v1";
const STYLE_ID = "sun-fly-debug-map-dock-style";

type DebugMapDockMode = "stack" | "tabs";

export type DebugMapDockConfig = {
    enabled: boolean;
    mode: DebugMapDockMode;
    active: "world" | "cloud" | "camera";
    world_enabled: boolean;
    grass_enabled: boolean;
    camera_enabled: boolean;
    size: number;
    legend: boolean;
    update_hz: number;
};

export type DebugMapRect = { x: number; bottom: number; size: number; visible: boolean };

function defaults(): DebugMapDockConfig {
    return {
        enabled: true,
        mode: "stack",
        active: "world",
        world_enabled: true,
        grass_enabled: false,
        camera_enabled: true,
        size: 184,
        legend: false,
        update_hz: 5,
    };
}

function normalize(raw: Partial<DebugMapDockConfig> | null | undefined): DebugMapDockConfig {
    const base = defaults();
    return {
        enabled: raw?.enabled !== false,
        mode: raw?.mode === "tabs" ? "tabs" : "stack",
        active: raw?.active === "cloud" || raw?.active === "camera" ? raw.active : "world",
        world_enabled: raw?.world_enabled !== false,
        grass_enabled: raw?.grass_enabled === true,
        camera_enabled: raw?.camera_enabled !== false,
        size: Math.max(112, Math.min(320, Math.round(Number(raw?.size) || base.size))),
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
    private _drawCooldown = 0;
    private _cloudAvailable = false;
    private _cameraAvailable = false;
    private readonly _heroField = new Vector2();
    private readonly _cameraField = new Vector2();
    private readonly _mapCenterField = new Vector2();
    private readonly _cameraWorld = new Vector3();
    private readonly _cameraForward = new Vector3();
    private readonly _sunDirection = new Vector3();

    constructor() {
        this.config = normalize(options.Read(CONFIG_KEY, defaults(), true));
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
        this._worldBody = world.body;
        this._worldCanvas = document.createElement("canvas");
        this._worldCtx = this._worldCanvas.getContext("2d");
        world.body.appendChild(this._worldCanvas);
        const legend = document.createElement("div");
        legend.className = "sun-fly-debug-map-legend";
        legend.textContent = "N near  M mid  F far\nG grass density  P scatter preload\nH hero  C camera\nS sun   W wind";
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
        return { panel, body };
    }

    initGUI(cloudField: CloudField | null) {
        if (this._folder) return this._folder;
        const folder = this._folder = options.gui.addFolder({ title: "Debug Maps", expanded: false });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: defaults,
            onReset: () => { this._save(); this._syncLayout(); },
            tooltip: "Reset debug map dock",
        });
        const onChange = () => { this._save(); this._syncLayout(); };
        folder.addInput(this.config, "enabled", { label: "dock enabled" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: this.config as unknown as Record<string, any>, key: "enabled", onChange, tooltip: "Debug map dock" });
        folder.addInput(this.config, "mode", { label: "layout", options: { Stack: "stack", Tabs: "tabs" } }).on("change", onChange);
        folder.addInput(this.config, "world_enabled", { label: "World / Morph" }).on("change", onChange);
        folder.addInput(this.config, "grass_enabled", { label: "Grass density" }).on("change", onChange);
        folder.addInput(this.config, "camera_enabled", { label: "Hero camera panel" }).on("change", onChange);
        if (cloudField) {
            folder.addInput(cloudField.config.state_field, "debug_map_enabled", { label: "Cloud state" }).on("change", () => {
                if (cloudField.config.state_field.debug_map_enabled) cloudField.config.state_field.enabled = true;
                cloudField.saveConfig();
                this._syncLayout();
            });
        }
        folder.addInput(this.config, "size", { label: "map size", min: 112, max: 320, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "legend", { label: "legend" }).on("change", onChange);
        folder.addInput(this.config, "update_hz", { label: "World map Hz", min: 1, max: 20, step: 1 }).on("change", onChange);
        return folder;
    }

    applyConfig(patch: Partial<DebugMapDockConfig>) {
        const previousSize = this.config.size;
        Object.assign(this.config, normalize({ ...this.config, ...patch }));
        if (this.config.size !== previousSize) this._worldPixels = null;
        this._drawCooldown = 0;
        this._save();
        this._syncLayout();
        (this._folder as any)?.refresh?.();
    }

    private _save() {
        options.Set(CONFIG_KEY, this.config);
    }

    private _syncLayout() {
        if (!this._root) return;
        const dockEnabled = this.config.enabled;
        const worldVisible = dockEnabled && (this.config.world_enabled || this.config.grass_enabled);
        const cloudVisible = dockEnabled && this._cloudAvailable;
        const cameraVisible = dockEnabled && this._cameraAvailable && this.config.camera_enabled;
        const tabsMode = this.config.mode === "tabs";
        if (tabsMode && this.config.active === "cloud" && !cloudVisible) this.config.active = "world";
        if (tabsMode && this.config.active === "camera" && !cameraVisible) this.config.active = "world";
        if (tabsMode && this.config.active === "world" && !worldVisible && cloudVisible) this.config.active = "cloud";
        if (tabsMode && this.config.active === "world" && !worldVisible && !cloudVisible && cameraVisible) this.config.active = "camera";
        this._root.style.display = dockEnabled && (worldVisible || cloudVisible || cameraVisible) ? "flex" : "none";
        if (this._tabs) this._tabs.style.display = tabsMode ? "flex" : "none";
        if (this._worldPanel) this._worldPanel.style.display = worldVisible && (!tabsMode || this.config.active === "world") ? "block" : "none";
        if (this._cloudPanel) this._cloudPanel.style.display = cloudVisible && (!tabsMode || this.config.active === "cloud") ? "block" : "none";
        if (this._cameraPanel) this._cameraPanel.style.display = cameraVisible && (!tabsMode || this.config.active === "camera") ? "block" : "none";
        this._root.querySelectorAll<HTMLButtonElement>(".sun-fly-debug-map-tabs button").forEach(button => {
            const id = button.dataset.mapId;
            const available = id === "world" ? worldVisible : id === "cloud" ? cloudVisible : cameraVisible;
            button.style.display = available ? "block" : "none";
            button.classList.toggle("is-active", id === this.config.active);
        });
        [this._worldBody, this._cloudBody].forEach(body => {
            if (!body) return;
            body.style.width = `${this.config.size}px`;
            body.style.height = `${this.config.size}px`;
        });
        if (this._cameraBody) {
            this._cameraBody.style.width = `${this.config.size}px`;
            this._cameraBody.style.height = `${Math.round(this.config.size * 0.56)}px`;
        }
        if (this._legend) this._legend.style.display = this.config.legend ? "block" : "none";
    }

    update(delta: number, worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null, heroCameraAvailable = false) {
        const cloudAvailable = cloudField?.config.enabled === true
            && cloudField.config.state_field.enabled === true
            && cloudField.config.state_field.debug_map_enabled === true;
        if (cloudAvailable !== this._cloudAvailable || heroCameraAvailable !== this._cameraAvailable) {
            this._cloudAvailable = cloudAvailable;
            this._cameraAvailable = heroCameraAvailable;
            this._syncLayout();
        }
        this._drawCooldown -= Math.max(0, delta);
        const worldPanelVisible = this._worldPanel?.style.display !== "none";
        if (!this.config.enabled
            || (!this.config.world_enabled && !this.config.grass_enabled)
            || !worldPanelVisible
            || this._drawCooldown > 0) return;
        this._drawCooldown = 1 / this.config.update_hz;
        this._drawWorldMap(worldField, morphMesh, grass, heroWorld, heroMotion, camera, cloudField);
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

    private _drawWorldMap(worldField: WorldField, morphMesh: MorphMesh, grass: Grass | null, heroWorld: Vector3 | null, heroMotion: Vector3 | null, camera: Camera, cloudField: CloudField | null) {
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
        const worldSize = Math.max(1, worldField.heightTextureSize || worldField.chunkConfig.chunkSize);
        const mapCenter = worldField.getHeightTextureCenterField(this._mapCenterField);
        const centerX = mapCenter.x;
        const centerZ = mapCenter.y;
        const worldVisible = this.config.world_enabled;
        const grassDensityVisible = this.config.grass_enabled && grass?.isDensityMapEnabled() === true;
        const pixels = this._worldPixels ??= ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
            const sourceY = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.floor(y / size * sourceWidth)) : 0;
            const sy = sourceWidth > 0 ? sourceWidth - 1 - sourceY : 0;
            for (let x = 0; x < size; x++) {
                const sx = sourceWidth > 0 ? Math.min(sourceWidth - 1, Math.floor(x / size * sourceWidth)) : 0;
                const h = source && sourceWidth > 0 ? source[(sy * sourceWidth + sx) * 4] / 255 : 0.5;
                const i = (y * size + x) * 4;
                const low = Math.max(0, Math.min(1, h * 1.65));
                const high = Math.max(0, Math.min(1, (h - 0.46) * 2.4));
                let r = worldVisible ? 28 + low * 78 + high * 72 : 10;
                let g = worldVisible ? 45 + low * 104 - high * 18 : 15;
                let b = worldVisible ? 34 + low * 48 + high * 66 : 20;
                if (grassDensityVisible && grass) {
                    const fieldX = centerX - worldSize * 0.5 + (x + 0.5) / size * worldSize;
                    const fieldZ = centerZ + worldSize * 0.5 - (y + 0.5) / size * worldSize;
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
        if (scatter.enabled && scatter.debug_enabled) {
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
    }
}
