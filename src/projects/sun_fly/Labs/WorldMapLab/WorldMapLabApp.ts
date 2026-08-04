import * as THREE from "three";
import type { FolderApi } from "tweakpane";

import { BaseApp } from "../../../../base/BaseApp";
import {
    CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
    type CameraActorInputControl,
} from "../../../../base/camera/CameraActorInputControl";
import {
    DebugGizmoHost,
    type DebugGizmoOwnerProvider,
} from "../../../../base/debug/DebugGizmoHost";
import {
    addConfigDescriptionList,
    addConfigResetButton,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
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
import { ProductionFocus } from "../../Components/WorldField/ProductionFocus";
import { initChunkControlPanel } from "../../Components/WorldField/ChunkGuiCoordinator";
import { WorldLayerSnapshotRegistry } from "../../Components/WorldField/WorldLayerSnapshotRegistry";
import type { WorldLayerSnapshotProvider } from "../../Components/WorldField/WorldLayerSnapshot";
import { WorldMapRuntime } from "../../Components/WorldMap/WorldMapRuntime";
import {
    addWorldMapGuiFolder,
    type WorldMapOwnerNavigationTarget,
} from "../../Components/WorldMap/WorldMapGui";
import { WORLD_MAP_REPRESENTATION_LAYER_KEYS } from "../../Components/WorldMap/WorldMapConfig";
import { WORLD_MAP_MONITORS } from "../../Components/WorldMap/WorldMapGuiMeta";
import {
    createSunFlyWorldMapSchematicLayers,
    setSunFlyWorldMapSchematicHostAvailability,
} from "../../Components/WorldMap/SunFlyWorldMapSources";
import { SUN_FLY_WORLD_LANDMARKS } from "../../Components/WorldMap/WorldLandmark";
import { WorldVisualLab } from "../../Components/WorldVisualLab/WorldVisualLab";
import {
    captureWorldMapLabConfig,
    createWorldMapLabDefaults,
    normalizeWorldMapLabConfig,
    normalizeWorldMapLabConfigInPlace,
    type WorldMapLabConfig,
    type WorldMapLabInputOwner,
    type WorldMapLabViewCamera,
} from "./WorldMapLabConfig";
import {
    WORLD_MAP_LAB_HERO_INFO,
    WORLD_MAP_LAB_INFO,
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
    private readonly _productionFocus = new ProductionFocus();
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
    private _refreshMapGuiLive: (() => void) | null = null;
    private _releaseRuntimeConfigAdapter: (() => void) | null = null;
    private _heroViewActive = false;
    private _heroInputActive = false;
    private _resolvedViewCamera: WorldMapLabViewCamera = "development";
    private _resolvedInputOwner: WorldMapLabInputOwner | "none" = "inspect";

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
            this.editableTransformHost,
        );
        this.registerCameraActorInputControl(this._createCameraActorInputControl());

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

        const mapOwnerSources = {
            worldField: this._worldField,
            morph: this._morphMesh,
            grass: this._grass,
            trees: this._worldVisualLab,
            wind: null,
            islands: null,
            cloud: null,
        };
        this._map = new WorldMapRuntime({
            morphSurface: this._morphMesh.mapProjectionProvider,
            hero: this._hero,
            schematicLayers: createSunFlyWorldMapSchematicLayers(mapOwnerSources),
            landmarks: SUN_FLY_WORLD_LANDMARKS,
        }, this._config.map);
        // WorldMapRuntime owns normalization/apply; the lab config points to
        // that exact object instead of maintaining a mirror copy.
        this._config.map = this._map.config;
        this.mainGroup.add(this._map);
        setSunFlyWorldMapSchematicHostAvailability(mapOwnerSources, true);

        this._releaseRuntimeConfigAdapter = this.registerRuntimeConfigAdapter({
            id: "sunfly.world-map-lab",
            storageKey: CONFIG_KEY,
            target: this._config as unknown as Record<string, any>,
            capabilities: { "**": "discrete" },
            defaultCapability: "discrete",
            capture: () => captureWorldMapLabConfig(this._config),
            normalize: (value) => normalizeWorldMapLabConfig(
                value as Partial<WorldMapLabConfig> | null | undefined,
            ),
            serialize: () => captureWorldMapLabConfig(this._config),
            apply: () => this._applyConfig(false),
            rollback: () => this._applyConfig(false),
            refreshGui: () => (options.gui as any)?.refresh?.(),
        });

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
        this._refreshMapGuiLive = null;
        this._releaseRuntimeConfigAdapter?.();
        this._releaseRuntimeConfigAdapter = null;
        setSunFlyWorldMapSchematicHostAvailability({
            worldField: this._worldField,
            morph: this._morphMesh,
            grass: this._grass,
            trees: this._worldVisualLab,
            wind: null,
            islands: null,
            cloud: null,
        }, false, "World Map host disposed");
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
        // World Map Lab mounts the canonical Map owner GUI exactly once. The
        // shared builder owns Map Enable and all direct Section Blades; the lab
        // must not mirror camera, input, simulation or document controls.
        const mapGui = addWorldMapGuiFolder({
            parentFolder: root,
            config: this._config.map,
            monitors: this._map.monitors,
            representationLayers: this._map.getRepresentationLayerGuiEntries(),
            onChange: () => this._applyConfig(true),
            expanded: true,
        });
        this._refreshMapGuiLive = mapGui.refreshLive;
        root.addInput(this._config, "show_production_visuals", { label: "production visuals" })
            .on("change", () => this._applyConfig(true));

        addConfigSectionBlade({
            folder: root,
            title: "Hero Representation",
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
        mapGui.setOwnerNavigationTargets(this._mountProductionGui(root));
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
        this._applyCameraOwnership(false);
        const productionLive = this._config.map.editor.simulation === "live";
        const simulated = this._config.hero.representation === "simulated";
        if (productionLive) {
            this._elapsed += delta;
            this._morphMesh.prepareFieldState(this._elapsed, delta);
            const world = this._getHeroWorldContext();
            if (simulated) {
                this._hero.prepareFrame(world, camera, delta);
                this._hero.finishFrame(world, camera, delta);
                camera.updateMatrixWorld(true);
            }
        }

        // Фоновая генерация продолжает шагать в Paused, но её канонический
        // адрес задаёт текущий Hero, а не свободная камера наблюдателя.
        const heroVelocity = productionLive && simulated
            ? this._hero.getSkyMotionVelocity(this._heroVelocity)
            : this._heroVelocity.set(0, 0, 0);
        const productionFocus = this._productionFocus.sample(this._worldField, {
            worldPosition: this._hero.posHero,
            velocity: heroVelocity,
            travelRevision: this._worldField.travelRevision,
        });
        this._worldField.setProductionFocus(productionFocus);
        this._worldField.advanceBackgroundGeneration(this.webGLRenderer);
        productionFocus.setTravelRevision(this._worldField.travelRevision);

        // Рассылаем focus только после транзакции публикации WorldField, чтобы
        // все production-consumers получили один итоговый snapshot/revision.
        this._morphMesh.setProductionFocus(productionFocus);
        this._grass.setProductionFocus(productionFocus);
        this._map.setProductionFocus(productionFocus);

        if (productionLive) {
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
                productionFocus,
            );
        }
        this._syncProductionVisibility();
        this._map.update(this._elapsed);
        this._refreshMapGuiLive?.();
        this._debugHost.beginFrame();
        this._debugHost.prepareRender(camera);
        this._syncRuntimeInfo();
    }

    private _mountProductionGui(root: FolderApi): WorldMapOwnerNavigationTarget[] {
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
        const morphChunkFolder = this._morphMesh.localSurfaceLayoutGuiFolder;
        const surfaceObjectsFolder = this._morphMesh.surfaceObjectsGuiFolder;
        const surfaceObjectsChunkFolder = this._morphMesh.localSurfaceObjectLayoutGuiFolder;
        const treesFolder = this._worldVisualLab.treeGuiFolder;
        const treesChunkFolder = this._worldVisualLab.treeChunkGuiFolder;
        this._disposeChunkControlPanel?.();
        this._disposeChunkControlPanel = initChunkControlPanel({
            folder: chunks,
            morphMesh: this._morphMesh,
            morphFolder,
            morphChunkFolder,
            morphAncestors: [root, production, surface],
            grass: this._grass,
            grassFolder,
            grassChunkFolder: this._grass.localChunkLayoutGuiFolder,
            grassAncestors: [root, production, content],
            surfaceObjectsFolder,
            surfaceObjectsChunkFolder,
            surfaceObjectsAncestors: [root, production, content],
            worldVisualLab: this._worldVisualLab,
            treesFolder,
            treesChunkFolder,
            treesAncestors: [root, production, content],
        });
        return [
            ...(morphFolder ? [{
                key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph,
                target: morphFolder,
                ancestors: [root, production, surface],
                tooltip: "Open canonical Morph owner",
            }] : []),
            ...(surfaceObjectsFolder ? [{
                key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects,
                target: surfaceObjectsFolder,
                ancestors: [root, production, content],
                tooltip: "Open canonical Objects owner",
            }] : []),
            ...(grassFolder ? [{
                key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.grass,
                target: grassFolder,
                ancestors: [root, production, content],
                tooltip: "Open canonical Grass owner",
            }] : []),
            ...(treesFolder ? [{
                key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees,
                target: treesFolder,
                ancestors: [root, production, content],
                tooltip: "Open canonical Trees owner",
            }] : []),
        ];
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

    private _createCameraActorInputControl(): CameraActorInputControl {
        return {
            getSnapshot: () => {
                const simulated = this._config.hero.representation === "simulated";
                const live = this._config.map.editor.simulation === "live";
                const heroView = this._resolvedViewCamera === "hero";
                return {
                    available: simulated && live,
                    active: simulated && live && this._resolvedInputOwner === "hero",
                    locked: heroView,
                    reason: !simulated
                        ? "Character input requires Simulated Hero representation"
                        : !live
                            ? "Map simulation is paused"
                            : heroView
                                ? "Hero camera view always routes input to the character"
                                : "",
                    hotkeyLabel: CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
                };
            },
            setActive: (active) => {
                if (
                    this._config.hero.representation !== "simulated"
                    || this._config.map.editor.simulation !== "live"
                    || this._resolvedViewCamera === "hero"
                ) {
                    return false;
                }
                this._config.map.editor.input_owner = active ? "hero" : "inspect";
                this._applyConfig(true);
                return this._resolvedInputOwner === (active ? "hero" : "inspect");
            },
        };
    }

    private _applyCameraOwnership(saveBase: boolean) {
        const simulated = this._config.hero.representation === "simulated";
        const live = this._config.map.editor.simulation === "live";
        const requestedView = this._config.map.editor.view_camera;
        const requestedInput = this._config.map.editor.input_owner;
        const viewCamera: WorldMapLabViewCamera = requestedView === "hero" && simulated
            ? "hero"
            : "development";
        const inputOwner: WorldMapLabInputOwner | "none" = requestedInput === "hero" && simulated && live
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
        if (this._config.map.editor.view_camera === "hero" && this._resolvedViewCamera !== "hero") {
            reasons.push("Hero Camera requires simulated representation");
        }
        if (this._config.map.editor.input_owner === "hero" && this._resolvedInputOwner !== "hero") {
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
                `Authored: ${this._map.monitors.schematic_shown}/${this._map.monitors.schematic_available}`,
                this._runtime.reason,
            ].join(" · ");
        }
    }
}
