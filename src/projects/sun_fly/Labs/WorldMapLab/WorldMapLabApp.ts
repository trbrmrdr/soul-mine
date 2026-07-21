import * as THREE from "three";
import type { FolderApi } from "tweakpane";

import { BaseApp } from "../../../../base/BaseApp";
import {
    DebugGizmoHost,
    type DebugGizmoOwnerProvider,
} from "../../../../base/debug/DebugGizmoHost";
import {
    addConfigDescriptionList,
    addConfigDebugToggle,
    addConfigEnableToggle,
    addConfigResetButton,
} from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import AssetLoader_sf from "../../AssetLoader_sf";
import { getChunkMainSize } from "../../config";
import { createHeroByCharacter } from "../../Components/Characters/CharacterRegistry";
import { Hero } from "../../Components/Hero/Hero";
import { HERO_STATIC_WORLD_CONTEXT, type HeroWorldMotionContext } from "../../Components/Hero/HeroWorldContext";
import Grass from "../../Components/Grass/Grass";
import { MorphMesh } from "../../Components/MorphMesh/MorphMesh";
import { createMorphMeshHeroWorldContext } from "../../Components/MorphMesh/MorphMeshHeroWorldAdapter";
import { createMorphMeshGrassWorldContext } from "../../Components/MorphMesh/MorphMeshGrassWorldAdapter";
import { createMorphMeshTreesWorldContext } from "../../Components/MorphMesh/MorphMeshTreesWorldAdapter";
import type { GrassWorldContext } from "../../Components/Grass/GrassWorldContext";
import { WorldField } from "../../Components/WorldField/WorldField";
import { initChunkControlPanel } from "../../Components/WorldField/ChunkGuiCoordinator";
import { WorldLayerSnapshotRegistry } from "../../Components/WorldField/WorldLayerSnapshotRegistry";
import type { WorldLayerSnapshotProvider } from "../../Components/WorldField/WorldLayerSnapshot";
import { WorldMapRuntime } from "../../Components/WorldMap/WorldMapRuntime";
import {
    WORLD_MAP_INFO,
    WORLD_MAP_LEGEND,
    WORLD_MAP_MONITORS,
} from "../../Components/WorldMap/WorldMapGuiMeta";
import { WorldVisualLab } from "../../Components/WorldVisualLab/WorldVisualLab";
import {
    createWorldMapLabDefaults,
    normalizeWorldMapLabConfig,
    normalizeWorldMapLabConfigInPlace,
    type WorldMapLabConfig,
    type WorldMapLabInputOwner,
    type WorldMapLabViewCamera,
} from "./WorldMapLabConfig";
import {
    WORLD_MAP_LAB_ACCENT,
    WORLD_MAP_LAB_HERO_INFO,
    WORLD_MAP_LAB_INFO,
    WORLD_MAP_LAB_MAP_INFO,
    WORLD_MAP_LAB_RUNTIME_MONITORS,
} from "./WorldMapLabGuiMeta";
import WorldMapLabOptions from "./WorldMapLabOptions";
import { options } from "./WorldMapLabOptions";

const CONFIG_KEY = "world_map_lab_config";

type HeroRendererBoundary = Hero & {
    setRenderer?: (renderer: THREE.WebGLRenderer | null) => void;
};

export class WorldMapLabApp extends BaseApp {
    private readonly _info: HTMLElement | null;
    private readonly _config: WorldMapLabConfig;
    private readonly _worldField: WorldField;
    private readonly _morphMesh: MorphMesh;
    private readonly _morphHeroWorld: HeroWorldMotionContext;
    private readonly _grassWorld: GrassWorldContext;
    private readonly _grass: Grass;
    private readonly _worldVisualLab: WorldVisualLab;
    private readonly _hero: Hero;
    private readonly _registry = new WorldLayerSnapshotRegistry();
    private readonly _providerDisposers: Array<() => void> = [];
    private readonly _debugHost: DebugGizmoHost;
    private readonly _debugProviderDisposers: Array<() => void> = [];
    private readonly _map: WorldMapRuntime;
    private readonly _heroVelocity = new THREE.Vector3();
    private readonly _runtime = {
        representation: "proxy",
        viewCamera: "development",
        inputOwner: "inspect",
        worldSource: "morph",
        heroAsset: "not requested",
        surfaceAvailable: "yes",
        reason: "",
    };
    private _elapsed = 0;
    private _labDisposed = false;
    private _heroAssetPromise: Promise<unknown> | null = null;
    private _heroAssetReady = false;
    private _disposeChunkControlPanel: (() => void) | null = null;
    private _heroViewActive = false;
    private _heroInputActive = false;
    private _resolvedViewCamera: WorldMapLabViewCamera = "development";
    private _resolvedInputOwner: WorldMapLabInputOwner = "inspect";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        super({
            canvas,
            div_click: canvas.parentElement ?? canvas,
            options: WorldMapLabOptions.init(),
            processLoader: () => undefined,
            antialias: true,
            alpha: false,
        });

        this._info = info;
        this._config = normalizeWorldMapLabConfig(
            options.Read(CONFIG_KEY, createWorldMapLabDefaults(), true),
        );

        this.scene.background = new THREE.Color(options.base.backColor);
        this.webGLRenderer.setClearColor(options.base.backColor, 1);
        this.webGLRenderer.outputColorSpace = THREE.SRGBColorSpace;

        this._worldField = new WorldField();
        this._morphMesh = new MorphMesh(this._worldField);
        this._morphHeroWorld = createMorphMeshHeroWorldContext(this._morphMesh);
        this._grassWorld = createMorphMeshGrassWorldContext(this._morphMesh);
        this._grass = new Grass();
        this._worldVisualLab = new WorldVisualLab(createMorphMeshTreesWorldContext(this._morphMesh));
        this._hero = createHeroByCharacter();
        (this._hero as HeroRendererBoundary).setRenderer?.(this.webGLRenderer);
        this._hero.init(
            this.mainGroup,
            canvas,
            this.perspectCamera,
            this.inputRouter,
            this.keyboard,
            null,
            null,
            "disabled",
        );

        this.mainGroup.add(
            this._morphMesh,
            this._grass.initWeed(getChunkMainSize()),
            this._worldVisualLab,
            this._hero,
        );
        this._addLabLights();

        this._debugHost = new DebugGizmoHost(this.scene, {
            getDebugDrawStyle: () => options.base.debugDraw,
        });
        this._registerDebugProvider(
            this._hero.getMotionDebugGizmoProvider(),
            attached => this._hero.setMotionDebugGizmoHostAttached(attached),
        );
        this._registerDebugProvider(
            this._grass.debugGizmoProvider,
            attached => this._grass.setDebugGizmoHostAttached(attached),
        );

        this._registerProviders(this._morphMesh.worldLayerSnapshotProviders);
        this._registerProviders(this._grass.worldLayerSnapshotProviders);
        this._registerProviders(this._worldVisualLab.worldLayerSnapshotProviders);

        this._map = new WorldMapRuntime({
            registry: this._registry,
            morphSurface: this._morphMesh.mapProjectionProvider,
            hero: this._hero,
        }, this._config.map);
        // WorldMapRuntime owns normalization/apply; the lab config points to
        // that exact object instead of maintaining a mirror copy.
        this._config.map = this._map.config;
        this.mainGroup.add(this._map);
        this._morphMesh.setSurfaceObjectSchematicHostAvailability(
            false,
            "World Map generic schematic-point consumer is not connected",
        );
        this._grass.setGrassSchematicHostAvailability(
            false,
            "World Map generic schematic-point consumer is not connected",
        );
        this._worldVisualLab.setTreeSchematicHostAvailability(
            false,
            "World Map generic schematic-point consumer is not connected",
        );

        this._applyConfig(false);
        options.Set(CONFIG_KEY, this._config);
    }

    start() {
        this.startDraw();
    }

    override dispose() {
        if (this._labDisposed) return;
        this._labDisposed = true;
        this._providerDisposers.splice(0).forEach(dispose => dispose());
        this._debugProviderDisposers.splice(0).forEach(dispose => dispose());
        this._disposeChunkControlPanel?.();
        this._disposeChunkControlPanel = null;
        this._morphMesh.setSurfaceObjectSchematicHostAvailability(false, "World Map host disposed");
        this._grass.setGrassSchematicHostAvailability(
            false,
            "World Map host disposed",
        );
        this._worldVisualLab.setTreeSchematicHostAvailability(false, "World Map host disposed");
        this._registry.clear();
        this._debugHost.dispose();
        this._map.dispose();
        this._hero.dispose();
        this._grass.dispose();
        this._worldVisualLab.dispose();
        this._morphMesh.dispose();
        this._worldField.dispose();
        Hero.guiFolder = null;
        Grass.guiFolder = null;
        WorldVisualLab.guiFolder = null;
        WorldField.guiFolder = null;
        super.dispose();
    }

    override initGUI() {
        Hero.guiFolder = null;
        Grass.guiFolder = null;
        WorldVisualLab.guiFolder = null;
        WorldField.guiFolder = null;

        const root = options.gui.addFolder({ title: "World Map Lab", expanded: true });
        addConfigDescriptionList({
            folder: root,
            expanded: false,
            items: WORLD_MAP_LAB_INFO,
            model: this._runtime,
            monitors: WORLD_MAP_LAB_RUNTIME_MONITORS,
        });
        addConfigResetButton({
            folder: root,
            target: this._config as unknown as Record<string, any>,
            getDefaults: () => createWorldMapLabDefaults() as unknown as Record<string, any>,
            tooltip: "Reset World Map Lab",
            onReset: () => this._applyConfig(true),
        });
        addConfigDebugToggle({
            folder: root,
            model: this._config.map as unknown as Record<string, any>,
            key: "show_zones",
            title: "D",
            tooltip: "World Map zone debug",
            legend: WORLD_MAP_LEGEND.filter(item => item.id !== "map-hero"),
            onChange: () => this._applyConfig(true),
        });

        addConfigSectionBlade({
            folder: root,
            title: "Map projection",
            accent: WORLD_MAP_LAB_ACCENT,
            info: {
                items: [...WORLD_MAP_INFO, ...WORLD_MAP_LAB_MAP_INFO],
                model: this._map.monitors,
                monitors: WORLD_MAP_MONITORS,
            },
            reset: {
                target: this._config.map as unknown as Record<string, any>,
                getDefaults: () => createWorldMapLabDefaults().map as unknown as Record<string, any>,
                tooltip: "Reset map projection",
                onReset: () => this._applyConfig(true),
            },
        });
        const mapEnabledBinding = root.addInput(this._config.map, "enabled", { label: "map enabled" })
            .on("change", () => this._applyConfig(true));
        addConfigEnableToggle({
            folder: root,
            getEnabled: () => this._config.map.enabled,
            setEnabled: (enabled) => {
                this._config.map.enabled = enabled;
                this._applyConfig(true);
            },
            sourceBinding: mapEnabledBinding,
            tooltip: "Включает read-only World Map",
        });
        root.addInput(this._config.map, "selected_layer", {
            label: "selected layer",
            options: this._map.getLayerOwnerOptions(),
        }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_surface", { label: "surface proxy" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_records", { label: "record proxies" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_hero", { label: "hero proxy" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_grid", { label: "map grid" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_origin", { label: "map origin" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "show_disabled_layers", { label: "disabled layers" }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "surface_resolution", { label: "surface resolution", min: 3, max: 65, step: 2 }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "surface_opacity", { label: "surface opacity", min: 0, max: 1, step: 0.01 }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "height_exaggeration", { label: "height scale", min: 0, max: 8, step: 0.05 }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "record_limit", { label: "proxy limit", min: 0, max: 8192, step: 32 }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.map, "refresh_interval_s", { label: "refresh, sec", min: 0.05, max: 2, step: 0.05 }).on("change", () => this._applyConfig(true));
        root.addInput(this._config, "show_production_visuals", { label: "production visuals" })
            .on("change", () => this._applyConfig(true));

        addConfigSectionBlade({
            folder: root,
            title: "Hero representation & ownership",
            accent: "#fff27a",
            info: { items: WORLD_MAP_LAB_HERO_INFO },
            reset: {
                target: this._config.hero as unknown as Record<string, any>,
                getDefaults: () => createWorldMapLabDefaults().hero as unknown as Record<string, any>,
                tooltip: "Reset Hero map integration",
                onReset: () => this._applyConfig(true),
            },
        });
        root.addInput(this._config.hero, "representation", {
            label: "representation",
            options: {
                Proxy: "proxy",
                "Full model · static": "full_model_static",
                Simulated: "simulated",
            },
        }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.hero, "world_source", {
            label: "world source",
            options: {
                "Morph adapter": "morph",
                "Neutral context": "neutral",
            },
        }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.hero, "view_camera", {
            label: "view camera",
            options: {
                Development: "development",
                Hero: "hero",
            },
        }).on("change", () => this._applyConfig(true));
        root.addInput(this._config.hero, "input_owner", {
            label: "input owner",
            options: {
                Inspect: "inspect",
                Hero: "hero",
                None: "none",
            },
        }).on("change", () => this._applyConfig(true));

        this._mountProductionGui(root);
    }

    protected override getProjectRuntimeToolsExtensions() {
        return {
            copyPayloads: [
                { title: "copy World Map Lab config", getValue: () => this._config },
                { title: "copy World Map config", getValue: () => this._config.map },
            ],
            monitors: [
                ...WORLD_MAP_LAB_RUNTIME_MONITORS.map(item => ({ ...item, model: this._runtime })),
                ...WORLD_MAP_MONITORS.map(item => ({ ...item, model: this._map.monitors })),
            ],
        };
    }

    protected override getDevelopmentCameraAnchor(out: THREE.Vector3) {
        out.copy(this._hero.posHero);
        return true;
    }

    protected override getDevelopmentCameraUp(out: THREE.Vector3) {
        out.set(0, 1, 0);
        return true;
    }

    protected override getDevelopmentCameraResetDistance() {
        return Math.max(20, this._worldField.chunkDebug.windowWorldSize * 0.8);
    }

    protected override onDevelopmentCameraInputCaptureChange(_captured: boolean) {
        this._applyCameraOwnership(false);
    }

    protected override handoffDevelopmentCameraToGameplay(
        camera: THREE.Camera,
        orbitTarget: THREE.Vector3 | null,
    ) {
        if (this._resolvedViewCamera !== "hero") return false;
        return this._hero.cameraOwnershipCapability.handoffFromDevelopment(camera, orbitTarget);
    }

    protected override beforeMainSceneRender(camera: THREE.Camera) {
        const delta = Math.min(0.1, Math.max(0, Number(this.delta) || 0));
        this._elapsed += delta;
        this._applyCameraOwnership(false);

        this._morphMesh.prepareFieldState(this._elapsed, delta);
        const simulated = this._config.hero.representation === "simulated";
        const world = this._getHeroWorldContext();
        if (simulated) {
            this._hero.prepareFrame(world, camera, delta);
            this._hero.finishFrame(world, camera, delta);
            camera.updateMatrixWorld(true);
        }

        this._morphMesh.draw(this.webGLRenderer, this._elapsed, this._hero, camera);
        const grassInteraction = simulated
            ? this._hero.getGrassInteractionState(this._worldField)
            : null;
        // Лаборатория без WorldWind: wind-порт остаётся заглушкой «без ветра».
        this._grass.update(
            this.webGLRenderer,
            delta,
            this._elapsed,
            this._grassWorld,
            grassInteraction,
            camera,
            null,
            null,
        );
        const heroVelocity = simulated
            ? this._hero.getSkyMotionVelocity(this._heroVelocity)
            : this._heroVelocity.set(0, 0, 0);
        this._worldVisualLab.update(
            delta,
            this._elapsed,
            this._hero.posHero,
            heroVelocity,
            camera,
            null,
            null,
        );
        this._syncProductionVisibility();
        this._map.update(this._elapsed);
        this._debugHost.beginFrame();
        this._debugHost.prepareRender(camera);
        this._syncRuntimeInfo();
    }

    private _mountProductionGui(root: FolderApi) {
        const production = root.addFolder({ title: "Production owners", expanded: false });
        const worldScale = production.addFolder({ title: "World Scale", expanded: false });
        const surface = production.addFolder({ title: "Surface", expanded: false });
        const content = production.addFolder({ title: "Content", expanded: false });
        const legacy = production.addFolder({ title: "Legacy", expanded: false });
        const spaceField = production.addFolder({ title: "Space Field", expanded: false });
        const travelMode = production.addFolder({ title: "Travel Mode", expanded: false });

        const morphFolder = this._morphMesh.initGUI({
            title: "MorphMesh",
            parentFolder: surface,
            ancestors: [root, production, surface],
            surfaceContentFolder: content,
            surfaceContentAncestors: [root, production, content],
            surfaceObjectTitle: "Surface Objects",
            worldSystemsFolder: production,
            worldSystemsAncestors: [root, production],
            worldScaleFolder: worldScale,
        });
        const grassFolder = this._grass.initGUI(content, [root, production, content]);
        this._worldVisualLab.initGUI(
            legacy,
            [root, production, legacy],
            content,
            [root, production, content],
            { treeTitle: "Trees", lodRecordsMapConnected: false },
        );
        this._hero.initGUI({
            spaceFieldFolder: spaceField,
            travelModeFolder: travelMode,
            onResetTravel: () => this._hero.resetToSpawn(),
        });

        const chunks = options.gui.addFolder({ title: "Chunks", expanded: false });
        this._worldField.initGUI(chunks);
        const morphChunkFolder = this._morphMesh.localSurfaceLayoutGuiFolder
            ?? this._morphMesh.surfaceLayoutGuiFolder
            ?? morphFolder;
        const surfaceObjectsFolder = this._morphMesh.surfaceObjectsGuiFolder;
        const surfaceObjectsInlineChunkFolder = this._morphMesh.localSurfaceObjectLayoutGuiFolder;
        const treesFolder = this._worldVisualLab.treeGuiFolder;
        const treesInlineChunkFolder = this._worldVisualLab.treeChunkGuiFolder;
        this._disposeChunkControlPanel?.();
        this._disposeChunkControlPanel = initChunkControlPanel({
            folder: chunks,
            morphMesh: this._morphMesh,
            morphFolder: morphChunkFolder,
            morphAncestors: morphChunkFolder !== morphFolder
                ? [root, production, surface, morphFolder]
                : [root, production, surface],
            grass: this._grass,
            grassFolder,
            grassAncestors: [root, production, content],
            surfaceObjectsFolder,
            surfaceObjectsInlineChunkFolder,
            surfaceObjectsAncestors: [root, production, content],
            worldVisualLab: this._worldVisualLab,
            treesFolder,
            treesInlineChunkFolder,
            treesAncestors: [root, production, content],
        });
    }

    private _registerProviders(providers: readonly WorldLayerSnapshotProvider[]) {
        providers.forEach(provider => {
            this._providerDisposers.push(this._registry.register(provider));
        });
    }

    private _registerDebugProvider(
        provider: DebugGizmoOwnerProvider | null | undefined,
        setAttached: (attached: boolean) => void,
    ) {
        if (!provider) return;
        const ownerId = provider.setMeta.ownerId;
        this._debugHost.registerProvider(provider);
        setAttached(true);
        this._debugProviderDisposers.push(() => {
            this._debugHost.unregisterProvider(ownerId);
            setAttached(false);
        });
    }

    private _getHeroWorldContext() {
        return this._config.hero.world_source === "neutral"
            ? HERO_STATIC_WORLD_CONTEXT
            : this._morphHeroWorld;
    }

    private _applyConfig(save: boolean) {
        normalizeWorldMapLabConfigInPlace(this._config);
        this._map.applyConfig(this._config.map);
        this._hero.setRepresentationMode(this._config.hero.representation);
        this._syncProductionVisibility();
        this._ensureHeroAsset();
        this._applyCameraOwnership(save);
        if (save) {
            options.Set(CONFIG_KEY, this._config);
            options.gui?.refresh?.();
        }
    }

    private _applyCameraOwnership(saveBase: boolean) {
        const simulated = this._config.hero.representation === "simulated";
        const requestedView = this._config.hero.view_camera;
        const requestedInput = this._config.hero.input_owner;
        const viewCamera: WorldMapLabViewCamera = requestedView === "hero" && simulated
            ? "hero"
            : "development";
        const inputOwner: WorldMapLabInputOwner = requestedInput === "hero" && simulated
            ? "hero"
            : requestedInput === "inspect" && viewCamera === "development"
                ? "inspect"
                : "none";

        const development = this.getDevelopmentCameraConfig();
        development.enabled = viewCamera === "development";
        development.captureInput = inputOwner === "inspect";
        this._resolvedViewCamera = viewCamera;
        this._resolvedInputOwner = inputOwner;

        const heroViewActive = viewCamera === "hero";
        if (heroViewActive !== this._heroViewActive) {
            this._heroViewActive = heroViewActive;
            this._hero.cameraOwnershipCapability.setViewActive(heroViewActive);
        }
        const heroInputActive = inputOwner === "hero";
        if (heroInputActive !== this._heroInputActive) {
            this._heroInputActive = heroInputActive;
            this._hero.cameraOwnershipCapability.setInputActive(heroInputActive);
        }
        if (saveBase) options.saveBase();
    }

    private _ensureHeroAsset() {
        if (this._config.hero.representation === "proxy") {
            this._runtime.heroAsset = this._heroAssetReady ? "ready · hidden" : "not requested";
            return;
        }
        if (this._heroAssetReady || this._heroAssetPromise) return;

        const characterId = options.getCharacterConfigId("bird");
        const assetName = this._hero.getCharacterAssetName();
        this._runtime.heroAsset = `loading ${assetName}`;
        this._heroAssetPromise = AssetLoader_sf.loadCharacter(characterId)
            .then(asset => {
                if (this._labDisposed) return;
                const resolved = asset ?? AssetLoader_sf.assets[assetName];
                if (!resolved) throw new Error(`Hero asset is unavailable: ${assetName}`);
                this._hero.loadModel(resolved);
                this._heroAssetReady = true;
                this._runtime.heroAsset = "ready";
            })
            .catch(error => {
                if (this._labDisposed) return;
                this._runtime.heroAsset = `error: ${String(error)}`;
            })
            .finally(() => {
                this._heroAssetPromise = null;
            });
    }

    private _addLabLights() {
        const ambient = new THREE.HemisphereLight(0xd7ebff, 0x172033, 1.1);
        const key = new THREE.DirectionalLight(0xfff2d1, 1.5);
        key.position.set(-80, 140, 90);
        this.mainGroup.add(ambient, key);
    }

    private _syncProductionVisibility() {
        const visible = this._config.show_production_visuals;
        this._morphMesh.visible = visible;
        this._grass.visible = visible;
        this._worldVisualLab.visible = visible;
    }

    private _syncRuntimeInfo() {
        const world = this._getHeroWorldContext();
        const reasons: string[] = [];
        if (this._config.hero.view_camera === "hero" && this._resolvedViewCamera !== "hero") {
            reasons.push("Hero Camera requires simulated representation");
        }
        if (this._config.hero.input_owner === "hero" && this._resolvedInputOwner !== "hero") {
            reasons.push("Hero input requires simulated representation");
        }
        if (!world.surface.available) {
            reasons.push(world.surface.unavailableReason ?? "surface unavailable");
        }
        this._runtime.representation = this._config.hero.representation;
        this._runtime.viewCamera = this._resolvedViewCamera;
        this._runtime.inputOwner = this._resolvedInputOwner;
        this._runtime.worldSource = this._config.hero.world_source;
        this._runtime.surfaceAvailable = world.surface.available ? "yes" : "no";
        this._runtime.reason = reasons.join("; ") || "ready";
        if (this._info) {
            this._info.textContent = [
                `Map: ${this._config.map.enabled ? "on" : "off"}`,
                `Hero: ${this._runtime.representation}`,
                `View/Input: ${this._runtime.viewCamera} / ${this._runtime.inputOwner}`,
                `Providers: ${this._map.monitors.available_layers}/${this._map.monitors.providers}`,
                this._runtime.reason,
            ].join(" · ");
        }
    }
}
