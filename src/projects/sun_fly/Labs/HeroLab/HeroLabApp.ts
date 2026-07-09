import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";
import { FolderApi } from "tweakpane";

import options from "../../options";
import AssetLoader_sf from "../../AssetLoader_sf";
import { addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import { HeroModel } from "../../Components/Hero/HeroModel";
import { LabRuntimeFooter } from "../LabRuntimeFooter";
import {
    HERO_LAB_ASSETS,
    HeroLabAssetProfile,
    HeroLabConfig,
    createHeroLabDefaults,
    getHeroLabAsset,
    normalizeHeroLabConfig,
} from "./HeroLabConfig";
import {
    HERO_LAB_ANIMATION_INFO,
    HERO_LAB_MATERIAL_INFO,
    HERO_LAB_SCENE_INFO,
} from "./HeroLabGuiMeta";
import {
    HERO_LAB_UV2_ALPHA_OPTIONS,
    HERO_LAB_UV2_MODE_OPTIONS,
    HERO_LAB_VISUAL_CONFIG_KEY,
    HERO_LAB_VISUAL_PRESET_OPTIONS,
    HeroLabVisualConfig,
    HeroLabVisualRuntime,
    applyHeroLabPerformancePreset,
    applyHeroLabVisualProfile,
    createHeroLabVisualDefaults,
    createHeroLabVisualRuntime,
    getHeroLabUv2DraftTexturePath,
    normalizeHeroLabVisualConfig,
} from "./HeroLabVisualProfiles";

const LAB_STORAGE_KEY = "Sun-Flye-HeroLab";
const LAB_VERSION = "hero lab 0.1";
const CONFIG_KEY = "hero_lab_config";
const VIEW_STATE_KEY = "hero_lab_view_state";
const FLOOR_BASE_RADIUS = 3.2;
const GRID_BASE_SIZE = 8;

type LabViewState = {
    cameraPosition: { x: number; y: number; z: number; };
    controlsTarget: { x: number; y: number; z: number; };
};

type MaterialSnapshot = {
    roughness?: number;
    metalness?: number;
    envMapIntensity?: number;
    emissiveIntensity?: number;
};

type LoadSelectedAssetOptions = {
    fitAfterLoad?: boolean;
};

export class HeroLabApp {
    private readonly _canvas: HTMLCanvasElement;
    private readonly _info: HTMLElement | null;
    private readonly _loading: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene = new THREE.Scene();
    private readonly _camera = new THREE.PerspectiveCamera(55, 1, 0.01, 500);
    private readonly _clock = new THREE.Clock(true);
    private readonly _controls: OrbitControls;
    private readonly _model = new HeroModel();
    private readonly _runtimeFooter = new LabRuntimeFooter(options);
    private readonly _grid = new THREE.GridHelper(8, 16, 0x39506a, 0x223140);
    private readonly _floor = new THREE.Mesh(
        new THREE.CircleGeometry(FLOOR_BASE_RADIUS, 96),
        new THREE.MeshStandardMaterial({
            color: "#17202c",
            roughness: 0.92,
            metalness: 0,
            side: THREE.DoubleSide,
        }),
    );
    private readonly _bounds = new THREE.Box3();
    private readonly _boundsSize = new THREE.Vector3();
    private readonly _boundsCenter = new THREE.Vector3();
    private readonly _boundsHelper = new THREE.Box3Helper(this._bounds, 0xffd047);
    private readonly _ambient = new THREE.AmbientLight(0xffffff, 0.46);
    private readonly _hemi = new THREE.HemisphereLight(0xd8ecff, 0x162033, 0.82);
    private readonly _key = new THREE.DirectionalLight(0xffffff, 2.2);
    private readonly _rim = new THREE.DirectionalLight(0x76bbff, 0.7);
    private readonly _config: HeroLabConfig;
    private _visualConfig: HeroLabVisualConfig;
    private _visualRuntime: HeroLabVisualRuntime = createHeroLabVisualRuntime();
    private readonly _runtime = {
        status: "idle",
        asset: "",
        kind: "",
        load_ms: 0,
        load_source: "",
        clip_count: 0,
        mesh_count: 0,
        material_count: 0,
        triangles: 0,
        uv0_meshes: 0,
        uv2_meshes: 0,
        uv2_generated: 0,
        uv2_targets: 0,
        visual_profile: "source",
        visual_patches: 0,
        uv2_status: "off",
        active_clip: "",
        clip_t: 0,
        clip_len: 0,
        bounds_w: 0,
        bounds_h: 0,
        bounds_d: 0,
        warning: "",
    };
    private readonly _materialSnapshots = new WeakMap<THREE.Material, MaterialSnapshot>();

    private _sourceScene: THREE.Object3D | null = null;
    private _sourceAnimations: THREE.AnimationClip[] = [];
    private _loadToken = 0;
    private _rafId: number | null = null;
    private _rootFolder: FolderApi | null = null;
    private _animationFolder: FolderApi | null = null;
    private _visualFolder: FolderApi | null = null;
    private _reloadTimer: number | null = null;
    private _animationRebuildTimer: number | null = null;
    private _visualRebuildTimer: number | null = null;
    private _loadingStartedAt = 0;
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";
    private _autoYaw = 0;
    private _fitAfterCurrentLoad = true;

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        this._canvas = canvas;
        this._info = info;
        this._loading = document.getElementById("hero-lab-loading");

        this._configureOptions();
        this._config = normalizeHeroLabConfig(
            options.Read(CONFIG_KEY, createHeroLabDefaults(), true),
        );
        options.Set(CONFIG_KEY, this._config);
        this._visualConfig = normalizeHeroLabVisualConfig(
            createHeroLabVisualDefaults(this._config.selectedAssetId),
            this._config.selectedAssetId,
        );

        this._renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: false,
        });
        this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this._renderer.outputColorSpace = THREE.SRGBColorSpace;
        this._renderer.toneMapping = THREE.ACESFilmicToneMapping;

        this._camera.position.set(0.8, 1.05, 3.2);
        this._camera.lookAt(0, 0.45, 0);
        this._controls = new OrbitControls(this._camera, canvas);
        this._controls.target.set(0, 0.45, 0);
        this._controls.enableDamping = true;
        this._controls.dampingFactor = 0.08;
        this._applyViewState(options.Read(VIEW_STATE_KEY, this._getDefaultViewState(), true));

        this._key.position.set(-2.8, 4.2, 3.6);
        this._rim.position.set(3.4, 2.4, -3.8);
        this._scene.add(this._ambient, this._hemi, this._key, this._rim);

        this._floor.rotation.x = -Math.PI * 0.5;
        this._floor.position.y = -0.01;
        this._grid.position.y = 0;
        this._boundsHelper.visible = false;
        this._scene.add(this._floor, this._grid, this._boundsHelper, this._model.root);

        this._initGui();
        this._applySceneConfig();
        this._onResize();
        window.addEventListener("resize", this._onResize);
        window.addEventListener("beforeunload", this._saveLabStateNow);
        window.addEventListener("pagehide", this._saveLabStateNow);

        this._loadSelectedAsset();
    }

    start() {
        if (this._rafId != null) return;
        this._tick();
    }

    dispose() {
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        if (this._reloadTimer != null) {
            window.clearTimeout(this._reloadTimer);
            this._reloadTimer = null;
        }
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
            this._animationRebuildTimer = null;
        }
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
            this._visualRebuildTimer = null;
        }
        this._loadToken++;
        window.removeEventListener("resize", this._onResize);
        window.removeEventListener("beforeunload", this._saveLabStateNow);
        window.removeEventListener("pagehide", this._saveLabStateNow);
        this._saveLabStateNow();
        this._controls.dispose();
        this._model.dispose();
        this._renderer.dispose();
        options.gui?.dispose?.();
    }

    private _configureOptions() {
        options.gui?.dispose?.();
        options.mainKey = LAB_STORAGE_KEY;
        options.name_versiones = LAB_VERSION;
        options.display_name_versiones = "Hero Lab";
        options.characterConfigId = null;
        options._inited = false;
        options.init();
        Object.assign(options.base, {
            hasOrthographicCamera: false,
            backColor: "#10151f",
            enablePencill: false,
            mainEffect: false,
            scaleResolution: 0.75,
            bloomEffect: {
                enable: false,
                strength: 0,
                radius: 0,
                threshold: 0,
            },
            acvaEffect: {
                enable: false,
                acvaEffectSampl: 1,
            },
        });
        options.Set("base", options.base);
        options.setDebugMode(true, true);
        options.gui.expanded = true;
    }

    private _initGui() {
        this._rootFolder = options.gui.addFolder({
            title: "Hero Lab",
            expanded: true,
        });
        const onConfigChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        this._rootFolder.addInput(this._config, "selectedAssetId", {
            label: "character",
            options: this._makeAssetOptions(),
        }).on("change", () => {
            this._saveConfig();
            this._loadSelectedAsset({ fitAfterLoad: this._config.fitOnLoad });
        });
        this._rootFolder.addInput(this._config, "fitOnLoad", { label: "fit_on_load" }).on("change", onConfigChange);
        this._rootFolder.addInput(this._config, "autoRotate", { label: "auto_rotate" }).on("change", onConfigChange);
        this._rootFolder.addInput(this._config, "autoRotateSpeed", {
            label: "rotate_speed",
            min: -2,
            max: 2,
            step: 0.01,
        }).on("change", onConfigChange);
        this._rootFolder.addButton({ title: "fit camera" }).on("click", () => this._fitCameraToModel());
        this._rootFolder.addButton({ title: "copy profile patch" }).on("click", () => this._copyProfilePatch());
        addConfigDescriptionList({
            folder: this._rootFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "status", label: "status" },
                { key: "asset", label: "asset" },
                { key: "kind", label: "kind" },
                { key: "load_source", label: "source" },
                { key: "load_ms", label: "load_ms", format: (v: number) => `${Math.round(Number(v || 0))}` },
                { key: "clip_count", label: "clips" },
                { key: "mesh_count", label: "meshes" },
                { key: "material_count", label: "materials" },
                { key: "triangles", label: "triangles" },
                { key: "visual_profile", label: "visual" },
                { key: "uv2_status", label: "uv2" },
                { key: "warning", label: "warning" },
            ],
            items: HERO_LAB_SCENE_INFO,
        });

        this._model.initGUI(this._rootFolder, {
            onMountChange: () => {
                this._model.refresh(true);
                this._syncBounds(true);
                this._saveConfig();
            },
        });

        this._rebuildAnimationGui();
        this._initDisplayGui();
        this._initMaterialGui();
        this._rebuildVisualGui();
        this._initLightGui();
        this._runtimeFooter.initGui({
            title: "Lab Runtime",
            expanded: false,
            copyPayloads: [
                {
                    title: "copy profile patch",
                    getValue: () => this._makeProfilePatch(),
                },
            ],
        });
    }

    private _initDisplayGui() {
        if (!this._rootFolder) return;
        const folder = this._rootFolder.addFolder({
            title: "Display",
            expanded: false,
        });
        const onChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        folder.addInput(this._config, "background", { label: "back" }).on("change", onChange);
        folder.addInput(this._config, "floorColor", { label: "floor" }).on("change", onChange);
        folder.addInput(this._config, "exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorMode", {
            label: "floor_mode",
            options: {
                "below model": "below_model",
                "zero": "manual_zero",
                "manual y": "manual",
            },
        }).on("change", onChange);
        folder.addInput(this._config, "floorY", { label: "floor_y", min: -20, max: 20, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorOffset", { label: "floor_gap", min: -2, max: 2, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config, "floorRadius", { label: "floor_size", min: 0.2, max: 80, step: 0.1 }).on("change", onChange);
        folder.addInput(this._config, "gridSize", { label: "grid_size", min: 0.2, max: 120, step: 0.1 }).on("change", onChange);
        folder.addInput(this._config, "showGrid", { label: "grid" }).on("change", onChange);
        folder.addInput(this._config, "showFloor", { label: "floor" }).on("change", onChange);
        folder.addInput(this._config, "showBounds", { label: "bounds" }).on("change", onChange);
        folder.addInput(this._config, "showSkeleton", { label: "model_debug" }).on("change", onChange);
    }

    private _initMaterialGui() {
        if (!this._rootFolder) return;
        const folder = this._rootFolder.addFolder({
            title: "Material Preview",
            expanded: false,
        });
        const onChange = () => {
            this._saveConfig();
            this._applyMaterialSettings();
        };
        folder.addInput(this._config.material, "doubleSide", { label: "double_side" }).on("change", onChange);
        folder.addInput(this._config.material, "wireframe", { label: "wireframe" }).on("change", onChange);
        folder.addInput(this._config.material, "envIntensity", { label: "env", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "roughnessMul", { label: "rough_mul", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "metalnessAdd", { label: "metal_add", min: -1, max: 1, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.material, "emissiveIntensity", { label: "emissive", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: HERO_LAB_MATERIAL_INFO,
        });
    }

    private _rebuildVisualGui() {
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
            this._visualRebuildTimer = null;
        }
        this._visualFolder?.dispose?.();
        if (!this._rootFolder) return;
        const uv2Texture = getHeroLabUv2DraftTexturePath(this._visualConfig.assetId);

        const folder = this._visualFolder = this._rootFolder.addFolder({
            title: "Performance Profile",
            expanded: false,
        });
        const applyVisualLive = () => {
            this._saveVisualConfig();
            this._applyVisualProfile();
            this._applyMaterialSettings();
            this._collectSceneStats(this._sourceScene);
            this._syncBounds(true);
            this._syncInfo();
        };
        const onVisualChange = () => {
            if (this._visualConfig.performance.enabled) {
                this._visualConfig.performance.preset = "custom";
            }
            applyVisualLive();
        };
        const onTopologyChange = () => {
            this._saveVisualConfig();
            this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
        };
        const onPerformanceToggleChange = () => {
            this._saveVisualConfig();
            if (!this._visualConfig.enabled || !this._visualConfig.performance.enabled || this._visualConfig.performance.preset === "source") {
                this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
            } else {
                applyVisualLive();
            }
        };
        const onPresetChange = () => {
            applyHeroLabPerformancePreset(this._visualConfig, this._visualConfig.performance.preset);
            this._saveVisualConfig();
            if (!this._visualConfig.enabled || !this._visualConfig.performance.enabled || this._visualConfig.performance.preset === "source") {
                this._scheduleLoadSelectedAsset({ fitAfterLoad: false });
            } else {
                applyVisualLive();
            }
            this._scheduleRebuildVisualGui();
        };

        folder.addInput(this._visualConfig, "enabled", { label: "enabled" }).on("change", onPerformanceToggleChange);

        const perf = folder.addFolder({
            title: "Material Performance",
            expanded: true,
        });
        perf.addInput(this._visualConfig.performance, "enabled", { label: "enabled" }).on("change", onPerformanceToggleChange);
        perf.addInput(this._visualConfig.performance, "preset", {
            label: "preset",
            options: HERO_LAB_VISUAL_PRESET_OPTIONS,
        }).on("change", onPresetChange);
        perf.addInput(this._visualConfig.performance, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "alphaTest", { label: "alpha_test", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "depthWrite", { label: "depth_write" }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "roughness", { label: "roughness", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "specularIntensity", { label: "specular", min: 0, max: 3, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "emissiveIntensity", { label: "emissive", min: 0, max: 5, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "transmission", { label: "transmission", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "thickness", { label: "thickness", min: 0, max: 2, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "bumpScale", { label: "bump", min: 0, max: 0.35, step: 0.001 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "edgeGlow", { label: "edge_glow", min: 0, max: 3, step: 0.01 }).on("change", onVisualChange);
        perf.addInput(this._visualConfig.performance, "sparkle", { label: "sparkle", min: 0, max: 3, step: 0.01 }).on("change", onVisualChange);

        if (uv2Texture) {
            const uv2 = folder.addFolder({
                title: "UV2 / Fur Draft",
                expanded: true,
            });
            uv2.addInput(this._visualConfig.uv2Draft, "enabled", { label: "enabled" }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "target", { label: "target" }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "mode", {
                label: "mode",
                options: HERO_LAB_UV2_MODE_OPTIONS,
            }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "overwrite", { label: "overwrite" }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureRepeatX", { label: "repeat_x", min: 0.05, max: 64, step: 0.05 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureRepeatY", { label: "repeat_y", min: 0.05, max: 64, step: 0.05 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureRotation", { label: "rotation", min: -180, max: 180, step: 1 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureOffsetX", { label: "offset_x", min: -10, max: 10, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "textureOffsetY", { label: "offset_y", min: -10, max: 10, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "alphaSource", {
                label: "alpha",
                options: HERO_LAB_UV2_ALPHA_OPTIONS,
            }).on("change", onTopologyChange);
            uv2.addInput(this._visualConfig.uv2Draft, "invert", { label: "invert" }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "alphaTest", { label: "alpha_test", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "strength", { label: "detail", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "alphaStrength", { label: "alpha_mix", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "darken", { label: "darken", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addInput(this._visualConfig.uv2Draft, "brighten", { label: "brighten", min: 0, max: 1, step: 0.01 }).on("change", onVisualChange);
            uv2.addButton({ title: "reload draft" }).on("click", () => this._scheduleLoadSelectedAsset({ fitAfterLoad: false }));
            uv2.addButton({ title: "copy uv2 brief" }).on("click", () => this._copyUv2Brief());
        } else {
            this._visualConfig.uv2Draft.enabled = false;
        }

        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "visual_profile", label: "profile" },
                { key: "visual_patches", label: "patches" },
                { key: "uv0_meshes", label: "uv0 meshes" },
                { key: "uv2_meshes", label: "uv2 meshes" },
                { key: "uv2_generated", label: "uv2 generated" },
                { key: "uv2_targets", label: "uv2 targets" },
                { key: "uv2_status", label: "uv2 status" },
            ],
            items: [
                {
                    name: "source / balanced / quality / custom",
                    desc: "source возвращает authored glTF через reload без движения камеры; balanced даёт спокойный материал; quality усиливает стекло, блик, rim/sparkle; custom включается при ручной настройке чисел.",
                },
                {
                    name: "opacity / alpha_test / depth_write",
                    desc: "Главные ручки для прозрачных медуз. Для shell обычно нужен depth_write off, для плотных частей whale/eyes - on. Слишком высокий alpha_test режет края текстур.",
                },
                {
                    name: "roughness / specular / bump",
                    desc: "Читаемость поверхности под светом: roughness гасит блик, specular усиливает мокрый отблеск, bump берёт authored normal/bump/roughness map как лёгкий рельеф.",
                },
                {
                    name: "edge_glow / sparkle",
                    desc: "Лабораторный shader-pass для медуз: Fresnel-свечение по краю и мелкие блики на кончиках/краях без пересборки геометрии.",
                },
                {
                    name: "material performance",
                    desc: "Лабораторный профиль качества для текущего asset: стекло/светимость для медуз, плотная alpha-логика для whale, мягкая настройка глаз/шерсти/перьев для животных.",
                },
                {
                    name: "uv2 draft",
                    desc: uv2Texture
                        ? "Временный экспериментальный слой для моделей без authored TEXCOORD_1. copy uv0 копирует существующую UV0 в uv2, quad cards направляет каждые 6 вершин как одну карточку шерсти."
                        : "Для выбранных production-моделей этот блок скрыт: bird/whale/jellyfish сейчас не используют лабораторный UV2 fur draft.",
                },
                {
                    name: "texture",
                    desc: uv2Texture || "У текущего asset нет draft-текстуры для UV2.",
                },
            ],
        });
    }

    private _initLightGui() {
        if (!this._rootFolder) return;
        const folder = this._rootFolder.addFolder({
            title: "Lights",
            expanded: false,
        });
        const onChange = () => {
            this._saveConfig();
            this._applySceneConfig();
        };
        folder.addInput(this._config.lights, "ambient", { label: "ambient", min: 0, max: 4, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.lights, "hemi", { label: "hemi", min: 0, max: 4, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.lights, "key", { label: "key", min: 0, max: 8, step: 0.01 }).on("change", onChange);
        folder.addInput(this._config.lights, "rim", { label: "rim", min: 0, max: 8, step: 0.01 }).on("change", onChange);
    }

    private _rebuildAnimationGui() {
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
            this._animationRebuildTimer = null;
        }
        this._animationFolder?.dispose();
        if (!this._rootFolder) return;
        const asset = getHeroLabAsset(this._config.selectedAssetId);

        const folder = this._animationFolder = this._rootFolder.addFolder({
            title: "Animation",
            expanded: true,
        });
        const onConfigChange = () => {
            this._saveConfig();
            this._playCurrentClip(false);
        };
        if (asset.profile) {
            folder.addInput(this._config, "role", {
                label: "role",
                options: this._makeRoleOptions(),
            }).on("change", () => {
                const clip = this._resolveClipForRole(this._config.role);
                if (clip) this._config.clip = clip;
                this._saveConfig();
                this._playCurrentClip(true);
                this._scheduleRebuildAnimationGui();
            });
        } else {
            this._config.role = "raw";
        }
        folder.addInput(this._config, "clip", {
            label: "clip",
            options: this._makeClipOptions(),
        }).on("change", () => {
            if (asset.profile) {
                this._config.role = this._resolveRoleForClip(asset, this._config.clip);
            }
            this._saveConfig();
            this._playCurrentClip(true);
            if (asset.profile) this._scheduleRebuildAnimationGui();
        });
        folder.addInput(this._config, "loop", { label: "loop" }).on("change", onConfigChange);
        folder.addInput(this._config, "resetOnPlay", { label: "reset" }).on("change", onConfigChange);
        folder.addInput(this._config, "paused", { label: "paused" }).on("change", () => {
            this._saveConfig();
            if (this._config.paused) this._seekClip(this._config.scrub01);
        });
        folder.addInput(this._config, "fade", { label: "fade", min: 0.01, max: 3, step: 0.01 }).on("change", onConfigChange);
        folder.addInput(this._config, "timeScale", { label: "time_scale", min: 0.01, max: 4, step: 0.01 }).on("change", () => {
            this._model.setActionTimeScale(this._config.timeScale);
            this._saveConfig();
        });
        folder.addInput(this._config, "scrub01", { label: "scrub", min: 0, max: 1, step: 0.001 }).on("change", () => {
            this._config.paused = true;
            this._seekClip(this._config.scrub01);
            this._saveConfig();
        });
        folder.addButton({ title: "play" }).on("click", () => {
            this._config.paused = false;
            this._playCurrentClip(true);
            this._saveConfig();
        });
        folder.addButton({ title: "restart" }).on("click", () => {
            this._config.scrub01 = 0;
            this._config.paused = false;
            this._playCurrentClip(true);
            this._saveConfig();
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "active_clip", label: "clip" },
                { key: "clip_t", label: "clip_t", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "clip_len", label: "clip_len", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
            items: HERO_LAB_ANIMATION_INFO,
        });
    }

    private _loadSelectedAsset(loadOptions: LoadSelectedAssetOptions = {}) {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const token = ++this._loadToken;
        const cached = !!(AssetLoader_sf.assets as any)[asset.assetName];
        this._fitAfterCurrentLoad = loadOptions.fitAfterLoad ?? this._config.fitOnLoad;
        this._loadingStartedAt = performance.now();
        this._sourceScene = null;
        this._sourceAnimations = [];
        this._runtime.status = `loading ${asset.id}`;
        this._runtime.asset = asset.id;
        this._runtime.kind = asset.kind;
        this._runtime.load_ms = 0;
        this._runtime.load_source = cached ? "cached" : "network";
        this._runtime.clip_count = 0;
        this._runtime.mesh_count = 0;
        this._runtime.material_count = 0;
        this._runtime.triangles = 0;
        this._runtime.active_clip = "";
        this._runtime.clip_t = 0;
        this._runtime.clip_len = 0;
        this._runtime.bounds_w = 0;
        this._runtime.bounds_h = 0;
        this._runtime.bounds_d = 0;
        this._runtime.warning = "";
        this._bounds.makeEmpty();
        this._boundsHelper.visible = false;
        this._model.root.visible = false;
        this._setLoadingOverlay(true);
        this._syncInfo();

        options.useCharacterConfig(asset.id, asset.configSeed ?? {});
        this._loadVisualConfig(asset);
        this._rebuildVisualGui();
        this._model.loadConfigFromOptions();

        const promise = asset.kind === "creature"
            ? AssetLoader_sf.loadCreatureModel(asset.assetName)
            : AssetLoader_sf.loadCharacter(asset.id);

        promise
            .then((gltf: any) => {
                if (token !== this._loadToken) return;
                this._runtime.load_ms = performance.now() - this._loadingStartedAt;
                this._attachLoadedAsset(asset, gltf);
            })
            .catch((error) => {
                if (token !== this._loadToken) return;
                this._runtime.status = "load failed";
                this._runtime.warning = `${error?.message ?? error}`;
                this._model.root.visible = false;
                this._setLoadingOverlay(false);
                console.error(`[HeroLab] failed to load ${asset.id}`, error);
                this._syncInfo();
            });
    }

    private _scheduleLoadSelectedAsset(loadOptions: LoadSelectedAssetOptions = {}) {
        if (this._reloadTimer != null) {
            window.clearTimeout(this._reloadTimer);
        }
        this._reloadTimer = window.setTimeout(() => {
            this._reloadTimer = null;
            this._loadSelectedAsset(loadOptions);
        }, 0);
    }

    private _scheduleRebuildAnimationGui() {
        if (this._animationRebuildTimer != null) {
            window.clearTimeout(this._animationRebuildTimer);
        }
        this._animationRebuildTimer = window.setTimeout(() => {
            this._animationRebuildTimer = null;
            this._rebuildAnimationGui();
        }, 0);
    }

    private _scheduleRebuildVisualGui() {
        if (this._visualRebuildTimer != null) {
            window.clearTimeout(this._visualRebuildTimer);
        }
        this._visualRebuildTimer = window.setTimeout(() => {
            this._visualRebuildTimer = null;
            this._rebuildVisualGui();
        }, 0);
    }

    private _attachLoadedAsset(asset: HeroLabAssetProfile, gltf: any) {
        const scene = gltf?.scene;
        if (!scene) {
            this._runtime.status = "missing scene";
            this._runtime.warning = "gltf.scene is empty";
            return;
        }

        const clonedScene = this._cloneScene(scene);
        this._sourceScene = clonedScene;
        this._sourceAnimations = Array.isArray(gltf?.animations) ? gltf.animations : [];
        this._applyVisualProfile(asset);
        this._collectSceneStats(clonedScene);

        const modelObject = {
            ...gltf,
            scene: clonedScene,
            animations: this._sourceAnimations,
            userData: gltf.userData,
        };
        this._model.load(modelObject);
        this._model.root.visible = true;
        this._model.setDebugVisible(this._config.showSkeleton);
        this._applyMaterialSettings();

        const clip = this._resolveClipForCurrentState(asset);
        this._config.clip = clip;
        this._config.role = this._resolveRoleForClip(asset, clip);
        this._runtime.status = "ready";
        this._runtime.clip_count = this._sourceAnimations.length;
        this._setLoadingOverlay(false);
        this._saveConfig();
        this._rebuildAnimationGui();
        this._playCurrentClip(true);
        this._syncBounds(true);
        if (this._fitAfterCurrentLoad) {
            window.setTimeout(() => this._fitCameraToModel(), 0);
        }
        this._syncInfo();
    }

    private _cloneScene(source: THREE.Object3D) {
        try {
            const cloned = cloneSkeleton(source);
            this._cloneSceneResources(cloned);
            return cloned;
        } catch (error) {
            console.warn("[HeroLab] SkeletonUtils.clone failed, fallback to Object3D.clone", error);
            this._runtime.warning = "Skeleton clone fallback";
            const cloned = source.clone(true);
            this._cloneSceneResources(cloned);
            return cloned;
        }
    }

    private _cloneSceneResources(root: THREE.Object3D) {
        root.traverse((child: any) => {
            if (child.geometry?.clone) {
                child.geometry = child.geometry.clone();
                child.geometry.userData = {
                    ...(child.geometry.userData || {}),
                    heroLabCloned: true,
                };
            }
            if (Array.isArray(child.material)) {
                child.material = child.material.map((material: THREE.Material) => material?.clone ? material.clone() : material);
            } else if (child.material?.clone) {
                child.material = child.material.clone();
            }
        });
    }

    private _loadVisualConfig(asset: HeroLabAssetProfile) {
        this._visualConfig = normalizeHeroLabVisualConfig(
            options.Read(HERO_LAB_VISUAL_CONFIG_KEY, createHeroLabVisualDefaults(asset.id), true),
            asset.id,
        );
        options.Set(HERO_LAB_VISUAL_CONFIG_KEY, this._visualConfig);
    }

    private _saveVisualConfig() {
        this._visualConfig = normalizeHeroLabVisualConfig(this._visualConfig, this._visualConfig.assetId);
        options.Set(HERO_LAB_VISUAL_CONFIG_KEY, this._visualConfig);
    }

    private _applyVisualProfile(asset = getHeroLabAsset(this._config.selectedAssetId)) {
        if (!this._sourceScene) {
            this._visualRuntime = createHeroLabVisualRuntime();
        } else {
            this._visualRuntime = applyHeroLabVisualProfile(asset, this._sourceScene, this._visualConfig);
        }
        this._runtime.visual_profile = this._visualRuntime.profile;
        this._runtime.visual_patches = this._visualRuntime.material_patches;
        this._runtime.uv0_meshes = this._visualRuntime.uv0_meshes;
        this._runtime.uv2_meshes = this._visualRuntime.uv2_meshes;
        this._runtime.uv2_generated = this._visualRuntime.uv2_generated;
        this._runtime.uv2_targets = this._visualRuntime.uv2_targets;
        this._runtime.uv2_status = this._visualRuntime.uv2_status;
    }

    private _playCurrentClip(reset: boolean) {
        const clip = this._config.clip || this._sourceAnimations[0]?.name || "";
        this._config.clip = clip;
        if (!clip) return;
        this._model.setAction(clip, this._config.fade, reset || this._config.resetOnPlay, this._config.loop);
        this._model.setActionTimeScale(this._config.timeScale);
        if (this._config.paused) {
            this._seekClip(this._config.scrub01);
        }
        this._syncActionRuntime();
    }

    private _seekClip(t01: number) {
        const state = this._model.getActionState();
        if (!state || !this._model.mixer) return;
        this._model.mixer.setTime(Math.max(0, Math.min(1, t01)) * Math.max(0.0001, state.duration));
        this._syncActionRuntime();
    }

    private _applySceneConfig() {
        normalizeHeroLabConfig(this._config);
        this._scene.background = new THREE.Color(this._config.background);
        (this._floor.material as THREE.MeshStandardMaterial).color.set(this._config.floorColor);
        this._floor.visible = this._config.showFloor;
        this._grid.visible = this._config.showGrid;
        this._floor.scale.setScalar(this._config.floorRadius / FLOOR_BASE_RADIUS);
        this._grid.scale.setScalar(this._config.gridSize / GRID_BASE_SIZE);
        this._syncLabFloorPlacement();
        this._boundsHelper.visible = this._config.showBounds && !this._bounds.isEmpty();
        this._model.setDebugVisible(this._config.showSkeleton);
        this._renderer.toneMappingExposure = this._config.exposure;
        this._ambient.intensity = this._config.lights.ambient;
        this._hemi.intensity = this._config.lights.hemi;
        this._key.intensity = this._config.lights.key;
        this._rim.intensity = this._config.lights.rim;
        this._syncInfo();
    }

    private _applyMaterialSettings() {
        const root = this._sourceScene;
        if (!root) return;
        const conf = this._config.material;
        root.traverse((child: any) => {
            if (!child?.material) return;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((material: THREE.Material) => {
                if (!this._materialSnapshots.has(material)) {
                    const m = material as any;
                    this._materialSnapshots.set(material, {
                        roughness: m.roughness,
                        metalness: m.metalness,
                        envMapIntensity: m.envMapIntensity,
                        emissiveIntensity: m.emissiveIntensity,
                    });
                }
                const snapshot = this._materialSnapshots.get(material) ?? {};
                const m = material as any;
                if ((material as any).userData?.heroLabPreserveSide) {
                    material.side = (material as any).userData.heroLabProfileSide ?? material.side;
                } else {
                    material.side = conf.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
                }
                if ("wireframe" in m) m.wireframe = conf.wireframe;
                if (typeof snapshot.roughness === "number") {
                    m.roughness = Math.max(0, Math.min(1, snapshot.roughness * conf.roughnessMul));
                }
                if (typeof snapshot.metalness === "number") {
                    m.metalness = Math.max(0, Math.min(1, snapshot.metalness + conf.metalnessAdd));
                }
                if (typeof snapshot.envMapIntensity === "number") {
                    m.envMapIntensity = snapshot.envMapIntensity * conf.envIntensity;
                } else if ("envMapIntensity" in m) {
                    m.envMapIntensity = conf.envIntensity;
                }
                if (typeof snapshot.emissiveIntensity === "number") {
                    m.emissiveIntensity = snapshot.emissiveIntensity * conf.emissiveIntensity;
                }
                material.needsUpdate = true;
            });
        });
    }

    private _collectSceneStats(scene: THREE.Object3D | null) {
        const materials = new Set<THREE.Material>();
        let meshes = 0;
        let triangles = 0;
        scene?.traverse((child: any) => {
            if (child?.isMesh || child?.isSkinnedMesh) {
                meshes++;
                const geometry = child.geometry as THREE.BufferGeometry | undefined;
                if (geometry?.index) {
                    triangles += Math.floor(geometry.index.count / 3);
                } else if (geometry?.attributes?.position) {
                    triangles += Math.floor(geometry.attributes.position.count / 3);
                }
            }
            if (child?.material) {
                const list = Array.isArray(child.material) ? child.material : [child.material];
                list.forEach((material: THREE.Material) => materials.add(material));
            }
        });
        this._runtime.mesh_count = meshes;
        this._runtime.material_count = materials.size;
        this._runtime.triangles = triangles;
    }

    private _syncBounds(force = false) {
        const ok = this._model.getMountedWorldBounds(this._bounds);
        if (!ok) {
            this._boundsHelper.visible = false;
            return;
        }
        this._bounds.getSize(this._boundsSize);
        this._runtime.bounds_w = this._boundsSize.x;
        this._runtime.bounds_h = this._boundsSize.y;
        this._runtime.bounds_d = this._boundsSize.z;
        this._syncLabFloorPlacement();
        this._boundsHelper.visible = this._config.showBounds;
        if (force) {
            this._boundsHelper.updateMatrixWorld(true);
        }
    }

    private _syncLabFloorPlacement() {
        let y = this._config.floorY;
        if (this._config.floorMode === "manual_zero") {
            y = 0;
        } else if (this._config.floorMode === "below_model" && !this._bounds.isEmpty()) {
            y = this._bounds.min.y - this._config.floorOffset;
        }
        this._floor.position.y = y;
        this._grid.position.y = y;
    }

    private _fitCameraToModel() {
        this._syncBounds(true);
        if (this._bounds.isEmpty()) return;

        this._bounds.getSize(this._boundsSize);
        this._bounds.getCenter(this._boundsCenter);
        const radius = Math.max(0.25, this._boundsSize.length() * 0.5);
        const distance = radius / Math.sin(THREE.MathUtils.degToRad(this._camera.fov * 0.5));
        const dir = new THREE.Vector3(0.35, 0.22, 1).normalize();
        this._camera.position.copy(this._boundsCenter).addScaledVector(dir, distance * 1.18);
        this._camera.near = Math.max(0.001, distance / 200);
        this._camera.far = Math.max(50, distance * 8);
        this._camera.updateProjectionMatrix();
        this._controls.target.copy(this._boundsCenter);
        this._controls.update();
        this._saveLabStateNow();
    }

    private _makeAssetOptions() {
        const options: Record<string, string> = {};
        Object.values(HERO_LAB_ASSETS).forEach((asset) => {
            const prefix = asset.kind === "creature" ? "creature" : "hero";
            options[`${prefix}: ${asset.label}`] = asset.id;
        });
        return options;
    }

    private _makeRoleOptions() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const roles = asset.profile ? Object.keys(asset.profile.animations.roleMap) : [];
        const out: Record<string, string> = {};
        if (roles.length) {
            roles.forEach((role) => {
                out[role] = role;
            });
        } else {
            out.raw = "raw";
        }
        return out;
    }

    private _makeClipOptions() {
        const out: Record<string, string> = {};
        this._sourceAnimations.forEach((clip) => {
            out[`${clip.name} · ${clip.duration.toFixed(2)}s`] = clip.name;
        });
        if (!Object.keys(out).length) {
            out["no clips"] = "";
        }
        return out;
    }

    private _resolveClipForCurrentState(asset: HeroLabAssetProfile) {
        if (this._config.clip && this._sourceAnimations.some((clip) => clip.name === this._config.clip)) {
            return this._config.clip;
        }
        const byRole = this._resolveClipForRole(this._config.role || asset.profile?.animations.defaultRole || "idle");
        if (byRole) return byRole;
        return this._sourceAnimations[0]?.name ?? "";
    }

    private _resolveClipForRole(role: string) {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const roleMap = asset.profile?.animations.roleMap as Record<string, string[] | undefined> | undefined;
        const byRole = roleMap?.[role]?.find((name) => this._sourceAnimations.some((clip) => clip.name === name));
        if (byRole) return byRole;
        const defaultRole = asset.profile?.animations.defaultRole;
        const byDefault = defaultRole
            ? roleMap?.[defaultRole]?.find((name) => this._sourceAnimations.some((clip) => clip.name === name))
            : "";
        if (byDefault) return byDefault;
        return this._sourceAnimations[0]?.name ?? "";
    }

    private _resolveRoleForClip(asset: HeroLabAssetProfile, clipName: string) {
        const roleMap = asset.profile?.animations.roleMap as Record<string, string[] | undefined> | undefined;
        if (!roleMap) return "raw";
        const found = Object.entries(roleMap).find(([, clips]) => clips?.includes(clipName));
        return found?.[0] ?? asset.profile?.animations.defaultRole ?? "raw";
    }

    private _syncActionRuntime() {
        const state = this._model.getActionState();
        this._runtime.active_clip = state?.name ?? "";
        this._runtime.clip_t = state?.time ?? 0;
        this._runtime.clip_len = state?.duration ?? 0;
        if (state?.duration) {
            this._config.scrub01 = Math.max(0, Math.min(1, state.time / state.duration));
        }
    }

    private _makeProfilePatch() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        const mount = this._model.conf.mount;
        return {
            id: asset.id,
            label: asset.label,
            assetName: asset.assetName,
            assetSrc: asset.assetSrc,
            hero_confModel: {
                mount: {
                    position: vectorToPlain(mount.position),
                    rotation: vectorToPlain(mount.rotation),
                    scale: mount.scale,
                },
            },
            animations: this._sourceAnimations.map((clip) => ({
                name: clip.name,
                duration: Number(clip.duration.toFixed(4)),
            })),
            visual: this._makeUv2Brief(),
        };
    }

    private _copyProfilePatch() {
        const patch = this._makeProfilePatch();
        const text = JSON.stringify(patch, null, 2);
        console.log("[HeroLab] profile patch", text);
        navigator.clipboard?.writeText(text);
    }

    private _makeUv2Brief() {
        const asset = getHeroLabAsset(this._config.selectedAssetId);
        return {
            assetId: asset.id,
            assetName: asset.assetName,
            assetSrc: asset.assetSrc,
            texture: getHeroLabUv2DraftTexturePath(asset.id),
            uv: {
                uv0_meshes: this._runtime.uv0_meshes,
                uv2_meshes: this._runtime.uv2_meshes,
                uv2_generated: this._runtime.uv2_generated,
                uv2_targets: this._runtime.uv2_targets,
                status: this._runtime.uv2_status,
            },
            draft: this._visualConfig.uv2Draft,
            note: "quad_cards maps each 6 vertices as one directed fur card; copy_uv0 duplicates source uv into uv2. This is a lab preview, not a saved GLTF export.",
        };
    }

    private _copyUv2Brief() {
        const brief = this._makeUv2Brief();
        const text = JSON.stringify(brief, null, 2);
        console.log("[HeroLab] uv2 brief", text);
        navigator.clipboard?.writeText(text);
    }

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);
        const delta = Math.min(0.1, this._clock.getDelta());
        this._runtimeFooter.beginFrame(delta);

        if (this._config.autoRotate) {
            this._autoYaw += delta * this._config.autoRotateSpeed;
            this._model.setMotionYaw(this._autoYaw);
        }

        if (!this._config.paused) {
            this._model.update(delta);
        }
        if (this._runtime.status.startsWith("loading")) {
            this._runtime.load_ms = performance.now() - this._loadingStartedAt;
            this._setLoadingOverlay(true);
        }
        this._controls.update();
        this._syncBounds();
        this._syncActionRuntime();
        this._syncInfo();
        this._renderer.render(this._scene, this._camera);
        this._runtimeFooter.endFrame();
        this._saveViewStateThrottled();
    };

    private _syncInfo() {
        if (!this._info) return;
        const loading = this._runtime.status.startsWith("loading");
        const state = loading ? null : this._model.getActionState();
        this._info.textContent = [
            `Hero Lab · ${this._runtime.status}`,
            `${this._runtime.asset} · ${this._runtime.kind}`,
            loading ? `${this._runtime.load_source} · ${(this._runtime.load_ms / 1000).toFixed(1)}s` : "",
            `clip: ${state?.name ?? "none"} ${state ? `${state.time.toFixed(2)}/${state.duration.toFixed(2)}s` : ""}`,
            `mesh ${this._runtime.mesh_count} · materials ${this._runtime.material_count} · tris ${this._runtime.triangles}`,
            `visual ${this._runtime.visual_profile} · ${this._runtime.uv2_status}`,
            this._runtime.warning ? `warning: ${this._runtime.warning}` : "",
        ].filter(Boolean).join("\n");
    }

    private _setLoadingOverlay(visible: boolean) {
        if (!this._loading) return;
        if (!visible) {
            this._loading.hidden = true;
            this._loading.textContent = "";
            return;
        }
        this._loading.hidden = false;
        this._loading.textContent = [
            `Loading ${this._runtime.asset}`,
            `${this._runtime.load_source || "asset"} · ${(this._runtime.load_ms / 1000).toFixed(1)}s`,
            "model hidden until the selected asset is ready",
        ].join("\n");
    }

    private _getDefaultViewState(): LabViewState {
        return {
            cameraPosition: { x: 0.8, y: 1.05, z: 3.2 },
            controlsTarget: { x: 0, y: 0.45, z: 0 },
        };
    }

    private _applyViewState(state: Partial<LabViewState> = {}) {
        copyVectorLike(this._camera.position, state.cameraPosition, this._camera.position);
        copyVectorLike(this._controls.target, state.controlsTarget, this._controls.target);
        this._camera.lookAt(this._controls.target);
        this._controls.update();
    }

    private _getViewState(): LabViewState {
        return {
            cameraPosition: vectorToPlain(this._camera.position),
            controlsTarget: vectorToPlain(this._controls.target),
        };
    }

    private _saveViewStateThrottled() {
        const now = performance.now();
        if (now - this._lastStateSaveAt < 800) return;
        this._lastStateSaveAt = now;
        const key = JSON.stringify(this._getViewState());
        if (key === this._lastSavedStateKey) return;
        this._lastSavedStateKey = key;
        options.Set(VIEW_STATE_KEY, this._getViewState());
    }

    private _saveLabStateNow = () => {
        options.Set(VIEW_STATE_KEY, this._getViewState());
        this._saveConfig();
    };

    private _saveConfig() {
        normalizeHeroLabConfig(this._config);
        options.Set(CONFIG_KEY, this._config);
    }

    private _onResize = () => {
        const width = Math.max(1, this._canvas.clientWidth || window.innerWidth);
        const height = Math.max(1, this._canvas.clientHeight || window.innerHeight);
        this._renderer.setSize(width, height, false);
        this._camera.aspect = width / height;
        this._camera.updateProjectionMatrix();
    };
}

function vectorToPlain(v: THREE.Vector3) {
    return {
        x: Number(v.x.toFixed(6)),
        y: Number(v.y.toFixed(6)),
        z: Number(v.z.toFixed(6)),
    };
}

function copyVectorLike(target: THREE.Vector3, source: any, fallback: THREE.Vector3) {
    target.set(
        numberOr(source?.x, fallback.x),
        numberOr(source?.y, fallback.y),
        numberOr(source?.z, fallback.z),
    );
}

function numberOr(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
