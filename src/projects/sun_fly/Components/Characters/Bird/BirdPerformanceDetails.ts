import {
    Color,
    DoubleSide,
    EquirectangularReflectionMapping,
    Material,
    Mesh,
    NoColorSpace,
    Object3D,
    PMREMGenerator,
    SRGBColorSpace,
    Texture,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader";
import { FolderApi } from "tweakpane";

import { addTexture } from "../../../../../base/TextureLoader";
import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addMonitorList } from "../../../../../base/tweakpane/TweakpaneTools";
import { options } from "../../../options";

type BirdDetailLayer = "eye" | "lens" | "eyelid" | "feather" | "body" | "beak" | "legs" | "tongue";
type BirdDetailPreset = "source" | "balanced" | "quality" | "custom";
type BirdFeatherDebugMap = "off" | "normal" | "gloss" | "alpha" | "env" | "bump" | "subsur";
type BirdHardPartDebugMap = "off" | "gloss" | "env" | "bump";

export type BirdPerformanceDetailsConfig = {
    enabled: boolean;
    preset: BirdDetailPreset;
    environment: {
        enabled: boolean;
        path: string;
        intensity: number;
    };
    eyes: {
        enabled: boolean;
        lens: boolean;
        eyelids: boolean;
        eyeRoughness: number;
        eyeSpecular: number;
        eyeEnv: number;
        lensOpacity: number;
        lensRoughness: number;
        lensEnv: number;
        renderOrder: number;
    };
    feathers: {
        enabled: boolean;
        saturation: number;
        contrast: number;
        brightness: number;
        roughness: number;
        specularIntensity: number;
        normalScale: number;
        normalUv: number;
        alphaUv: number;
        specGlossUv: number;
        glossBoost: number;
        roughnessMin: number;
        roughnessMax: number;
        alphaTest: number;
        env: number;
        reflection: number;
        sheen: number;
        relief: number;
        debugMap: BirdFeatherDebugMap;
    };
    detailMaps: {
        enabled: boolean;
        bump: boolean;
        subsur: boolean;
        bodyBumpScale: number;
        hardBumpScale: number;
        featherBumpStrength: number;
        subsurStrength: number;
        subsurContrast: number;
    };
    hardParts: {
        enabled: boolean;
        beak: boolean;
        legs: boolean;
        tongue: boolean;
        beakRoughness: number;
        beakSpecular: number;
        beakEnv: number;
        beakClearcoat: number;
        legRoughness: number;
        legSpecular: number;
        legEnv: number;
        tongueRoughness: number;
        tongueSpecular: number;
        tongueEnv: number;
        debugMap: BirdHardPartDebugMap;
    };
};

type BirdDetailTarget = {
    mesh: Mesh;
    layer: BirdDetailLayer;
    originalMaterial: Material | Material[];
    originalVisible: boolean;
    originalRenderOrder: number;
};

const STORAGE_KEY = "bird_performance_details_config";
const LEGACY_ENVIRONMENT_PATH = "assets/sun_fly/bird/environment/mossy_forest_1k.hdr";
const DEFAULT_ENVIRONMENT_PATH = "assets/sun_fly/bird/environment/sunset_forest_1k.hdr";
const BIRD_TEXTURE_DIR = "assets/sun_fly/bird/glb_common_kingfisher_runtime/textures";
const DETAIL_BUMP_PATH = `${BIRD_TEXTURE_DIR}/Kingfiaher_uv1_bump.png`;
const DETAIL_SUBSUR_PATH = `${BIRD_TEXTURE_DIR}/Kingfiaher_feather_subsur.png`;

const DEFAULT_CONFIG: BirdPerformanceDetailsConfig = {
    enabled: true,
    preset: "quality",
    environment: {
        enabled: true,
        path: DEFAULT_ENVIRONMENT_PATH,
        intensity: 1.15,
    },
    eyes: {
        enabled: true,
        lens: true,
        eyelids: true,
        eyeRoughness: 0.12,
        eyeSpecular: 1.0,
        eyeEnv: 1.45,
        lensOpacity: 0.24,
        lensRoughness: 0.015,
        lensEnv: 1.75,
        renderOrder: 3,
    },
    feathers: {
        enabled: true,
        saturation: 1.18,
        contrast: 1.08,
        brightness: 1.04,
        roughness: 0.52,
        specularIntensity: 0.72,
        normalScale: 1.75,
        normalUv: 1,
        alphaUv: 1,
        specGlossUv: 0,
        glossBoost: 1.75,
        roughnessMin: 0.22,
        roughnessMax: 0.78,
        alphaTest: 0.34,
        env: 0.95,
        reflection: 0.62,
        sheen: 0.5,
        relief: 0.34,
        debugMap: "off",
    },
    detailMaps: {
        enabled: true,
        bump: true,
        subsur: true,
        bodyBumpScale: 0.055,
        hardBumpScale: 0.04,
        featherBumpStrength: 0.18,
        subsurStrength: 0.16,
        subsurContrast: 1.25,
    },
    hardParts: {
        enabled: true,
        beak: true,
        legs: true,
        tongue: true,
        beakRoughness: 0.34,
        beakSpecular: 0.9,
        beakEnv: 0.72,
        beakClearcoat: 0.18,
        legRoughness: 0.92,
        legSpecular: 0.08,
        legEnv: 0.02,
        tongueRoughness: 0.68,
        tongueSpecular: 0.32,
        tongueEnv: 0.1,
        debugMap: "off",
    },
};

export class BirdPerformanceDetails {
    readonly config: BirdPerformanceDetailsConfig;
    readonly debug = {
        attached: false,
        mode: "source",
        env_state: "off",
        env_map: "off",
        eyes: 0,
        lens: 0,
        eyelids: 0,
        feathers: 0,
        body: 0,
        beak: 0,
        legs: 0,
        tongue: 0,
        materials: 0,
        normal_maps: 0,
        gloss_maps: 0,
        alpha_maps: 0,
        bump_maps: 0,
        subsur_maps: 0,
    };

    private _targets: BirdDetailTarget[] = [];
    private _runtimeMaterials = new Set<Material>();
    private _runtimeTextures = new Set<Texture>();
    private _renderer: WebGLRenderer | null = null;
    private _environmentSourceTexture: Texture | null = null;
    private _environmentRenderTarget: WebGLRenderTarget | null = null;
    private _environmentTexture: Texture | null = null;
    private _environmentPath = "";
    private _environmentState: "off" | "idle" | "loading" | "ready" | "error" = "idle";
    private _environmentRequestId = 0;
    private _detailBumpTexture: Texture | null = null;
    private _detailSubsurTexture: Texture | null = null;
    private _folder: FolderApi | null = null;
    private _disposed = false;

    constructor() {
        this.config = this._normalizeConfig(
            options.Read(STORAGE_KEY, DEFAULT_CONFIG, true),
        );
    }

    setRenderer(renderer: WebGLRenderer | null) {
        if (this._renderer === renderer) return;
        this._renderer = renderer;
        this._rebuildEnvironmentTexture();
        this.refresh(false);
    }

    initGUI(parentFolder: FolderApi) {
        this._folder?.dispose?.();
        const folder = this._folder = parentFolder.addFolder({
            title: "Material",
            expanded: false,
        });

        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this.debug,
            monitors: [
                { key: "attached", label: "attached" },
                { key: "mode", label: "mode" },
                { key: "env_state", label: "env" },
                { key: "env_map", label: "env map" },
                { key: "materials", label: "materials" },
            ],
            items: [
                {
                    name: "source / balanced / quality",
                    desc: "source возвращает материалы модели; balanced и quality включают отдельный runtime-профиль глаз, перьев и лесного отражения.",
                },
                {
                    name: "environment",
                    desc: "Статичная CC0 HDRI-карта леса для отражений. Без cube-camera и без рендера текущего мира.",
                },
                {
                    name: "detail maps",
                    desc: "Дополнительные карты из активной папки textures: UV1 bump для тела/клюва/лап и UV2 subsur для прожилок перьев.",
                },
            ],
        });

        const applyPreset = (ev: any) => {
            this._applyPreset(`${ev?.value || this.config.preset}` as BirdDetailPreset);
            this.refresh(true);
            options.gui?.refresh?.();
        };
        const saveAndRefresh = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const resetGroupAndRefresh = () => {
            this.config.preset = "custom";
            this.refresh(true);
            options.gui?.refresh?.();
        };
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig(),
            tooltip: "Reset Material",
            onReset: () => {
                this.refresh(true);
                options.gui?.refresh?.();
            },
        });

        folder.addInput(this.config, "preset", {
            label: "preset",
            options: {
                quality: "quality",
                balanced: "balanced",
                custom: "custom",
                source: "source",
            },
        }).on("change", applyPreset);
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает расширенную настройку материалов птицы",
            sourceBinding: enabledBinding,
        });

        const environmentFolder = folder.addFolder({
            title: "Environment",
            expanded: true,
        });
        addConfigResetButton({
            folder: environmentFolder,
            target: this.config.environment as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig().environment,
            tooltip: "Reset Environment defaults",
            onReset: resetGroupAndRefresh,
        });
        const environmentEnabledBinding = environmentFolder.addInput(this.config.environment, "enabled", { label: "env" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder: environmentFolder,
            model: this.config.environment as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает отражение и освещение окружения в материалах птицы",
            sourceBinding: environmentEnabledBinding,
        });
        environmentFolder.addInput(this.config.environment, "intensity", {
            label: "intensity",
            min: 0,
            max: 2.5,
            step: 0.01,
        }).on("change", saveAndRefresh);

        const eyesFolder = folder.addFolder({
            title: "Eyes",
            expanded: true,
        });
        addConfigResetButton({
            folder: eyesFolder,
            target: this.config.eyes as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig().eyes,
            tooltip: "Reset Eyes defaults",
            onReset: resetGroupAndRefresh,
        });
        const eyesEnabledBinding = eyesFolder.addInput(this.config.eyes, "enabled", { label: "eyes" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder: eyesFolder,
            model: this.config.eyes as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает специальные материалы глаз, линз и век птицы",
            sourceBinding: eyesEnabledBinding,
        });
        eyesFolder.addInput(this.config.eyes, "lens", { label: "lens" }).on("change", saveAndRefresh);
        eyesFolder.addInput(this.config.eyes, "eyelids", { label: "eyelids" }).on("change", saveAndRefresh);
        eyesFolder.addInput(this.config.eyes, "lensOpacity", {
            label: "lens opacity",
            min: 0,
            max: 0.6,
            step: 0.01,
        }).on("change", saveAndRefresh);
        eyesFolder.addInput(this.config.eyes, "lensEnv", {
            label: "lens env",
            min: 0,
            max: 3,
            step: 0.01,
        }).on("change", saveAndRefresh);
        eyesFolder.addInput(this.config.eyes, "eyeEnv", {
            label: "eye env",
            min: 0,
            max: 3,
            step: 0.01,
        }).on("change", saveAndRefresh);
        eyesFolder.addInput(this.config.eyes, "renderOrder", {
            label: "order",
            min: -20,
            max: 20,
            step: 1,
        }).on("change", saveAndRefresh);
        addMonitorList({
            folder: eyesFolder,
            model: this.debug,
            items: [
                { key: "eyes", label: "eyes" },
                { key: "lens", label: "lens" },
                { key: "eyelids", label: "eyelids" },
            ],
        });

        const feathersFolder = folder.addFolder({
            title: "Feathers",
            expanded: true,
        });
        addConfigResetButton({
            folder: feathersFolder,
            target: this.config.feathers as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig().feathers,
            tooltip: "Reset Feathers defaults",
            onReset: resetGroupAndRefresh,
        });
        const feathersEnabledBinding = feathersFolder.addInput(this.config.feathers, "enabled", { label: "feathers" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder: feathersFolder,
            model: this.config.feathers as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает расширенный шейдинг и карты перьев птицы",
            sourceBinding: feathersEnabledBinding,
        });
        feathersFolder.addInput(this.config.feathers, "alphaTest", {
            label: "cutout",
            min: 0.05,
            max: 0.7,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "normalScale", {
            label: "normal",
            min: 0,
            max: 3,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "relief", {
            label: "relief",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "normalUv", {
            label: "normal uv",
            min: 0,
            max: 2,
            step: 1,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "alphaUv", {
            label: "alpha uv",
            min: 0,
            max: 2,
            step: 1,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "specGlossUv", {
            label: "gloss uv",
            min: 0,
            max: 2,
            step: 1,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "glossBoost", {
            label: "gloss",
            min: 0.25,
            max: 3,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "roughnessMin", {
            label: "rough min",
            min: 0,
            max: 0.8,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "roughnessMax", {
            label: "rough max",
            min: 0.2,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "saturation", {
            label: "sat",
            min: 0.6,
            max: 1.8,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "contrast", {
            label: "contrast",
            min: 0.75,
            max: 1.5,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "env", {
            label: "env",
            min: 0,
            max: 1.5,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "reflection", {
            label: "reflect",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", saveAndRefresh);
        feathersFolder.addInput(this.config.feathers, "debugMap", {
            label: "debug",
            options: {
                off: "off",
                normal: "normal",
                gloss: "gloss",
                alpha: "alpha",
                env: "env",
                bump: "bump",
                subsur: "subsur",
            },
        }).on("change", saveAndRefresh);
        addMonitorList({
            folder: feathersFolder,
            model: this.debug,
            items: [
                { key: "feathers", label: "meshes" },
                { key: "normal_maps", label: "normal maps" },
                { key: "gloss_maps", label: "gloss maps" },
                { key: "alpha_maps", label: "alpha maps" },
                { key: "subsur_maps", label: "subsur maps" },
            ],
        });

        const detailMapsFolder = folder.addFolder({
            title: "Detail Maps",
            expanded: true,
        });
        addConfigResetButton({
            folder: detailMapsFolder,
            target: this.config.detailMaps as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig().detailMaps,
            tooltip: "Reset Detail Maps defaults",
            onReset: resetGroupAndRefresh,
        });
        const detailMapsEnabledBinding = detailMapsFolder.addInput(this.config.detailMaps, "enabled", { label: "enabled" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder: detailMapsFolder,
            model: this.config.detailMaps as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает дополнительные bump и subsurface-карты птицы",
            sourceBinding: detailMapsEnabledBinding,
        });
        detailMapsFolder.addInput(this.config.detailMaps, "bump", { label: "uv1 bump" }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "subsur", { label: "uv2 subsur" }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "bodyBumpScale", {
            label: "body bump",
            min: 0,
            max: 0.18,
            step: 0.001,
        }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "hardBumpScale", {
            label: "hard bump",
            min: 0,
            max: 0.18,
            step: 0.001,
        }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "featherBumpStrength", {
            label: "feather bump",
            min: 0,
            max: 0.6,
            step: 0.01,
        }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "subsurStrength", {
            label: "subsur",
            min: 0,
            max: 0.6,
            step: 0.01,
        }).on("change", saveAndRefresh);
        detailMapsFolder.addInput(this.config.detailMaps, "subsurContrast", {
            label: "subsur contrast",
            min: 0.4,
            max: 3,
            step: 0.01,
        }).on("change", saveAndRefresh);
        addMonitorList({
            folder: detailMapsFolder,
            model: this.debug,
            items: [
                { key: "body", label: "body meshes" },
                { key: "bump_maps", label: "bump maps" },
                { key: "subsur_maps", label: "subsur maps" },
            ],
        });

        const hardPartsFolder = folder.addFolder({
            title: "Beak / Legs",
            expanded: true,
        });
        addConfigResetButton({
            folder: hardPartsFolder,
            target: this.config.hardParts as unknown as Record<string, any>,
            getDefaults: () => this._copyDefaultConfig().hardParts,
            tooltip: "Reset Beak / Legs defaults",
            onReset: resetGroupAndRefresh,
        });
        const hardPartsEnabledBinding = hardPartsFolder.addInput(this.config.hardParts, "enabled", { label: "enabled" }).on("change", saveAndRefresh);
        addConfigEnableBinding({
            folder: hardPartsFolder,
            model: this.config.hardParts as unknown as Record<string, any>,
            key: "enabled",
            onChange: saveAndRefresh,
            tooltip: "Включает отдельную настройку материалов клюва и лап птицы",
            sourceBinding: hardPartsEnabledBinding,
        });
        hardPartsFolder.addInput(this.config.hardParts, "debugMap", {
            label: "debug",
            options: {
                off: "off",
                gloss: "gloss",
                env: "env",
                bump: "bump",
            },
        }).on("change", saveAndRefresh);

        const beakFolder = hardPartsFolder.addFolder({
            title: "Beak",
            expanded: true,
        });
        addConfigResetButton({
            folder: beakFolder,
            target: this.config.hardParts as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = this._copyDefaultConfig().hardParts;
                return {
                    beak: defaults.beak,
                    beakRoughness: defaults.beakRoughness,
                    beakSpecular: defaults.beakSpecular,
                    beakEnv: defaults.beakEnv,
                    beakClearcoat: defaults.beakClearcoat,
                };
            },
            tooltip: "Reset Beak defaults",
            onReset: resetGroupAndRefresh,
        });
        beakFolder.addInput(this.config.hardParts, "beak", { label: "beak" }).on("change", saveAndRefresh);
        beakFolder.addInput(this.config.hardParts, "beakRoughness", {
            label: "rough",
            min: 0.08,
            max: 0.9,
            step: 0.01,
        }).on("change", saveAndRefresh);
        beakFolder.addInput(this.config.hardParts, "beakSpecular", {
            label: "spec",
            min: 0,
            max: 1.5,
            step: 0.01,
        }).on("change", saveAndRefresh);
        beakFolder.addInput(this.config.hardParts, "beakEnv", {
            label: "env",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", saveAndRefresh);
        beakFolder.addInput(this.config.hardParts, "beakClearcoat", {
            label: "coat",
            min: 0,
            max: 0.6,
            step: 0.01,
        }).on("change", saveAndRefresh);

        const legsFolder = hardPartsFolder.addFolder({
            title: "Legs",
            expanded: true,
        });
        addConfigResetButton({
            folder: legsFolder,
            target: this.config.hardParts as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = this._copyDefaultConfig().hardParts;
                return {
                    legs: defaults.legs,
                    legRoughness: defaults.legRoughness,
                    legSpecular: defaults.legSpecular,
                    legEnv: defaults.legEnv,
                };
            },
            tooltip: "Reset Legs defaults",
            onReset: resetGroupAndRefresh,
        });
        legsFolder.addInput(this.config.hardParts, "legs", { label: "legs" }).on("change", saveAndRefresh);
        legsFolder.addInput(this.config.hardParts, "legRoughness", {
            label: "rough",
            min: 0.35,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        legsFolder.addInput(this.config.hardParts, "legSpecular", {
            label: "spec",
            min: 0,
            max: 0.8,
            step: 0.01,
        }).on("change", saveAndRefresh);
        legsFolder.addInput(this.config.hardParts, "legEnv", {
            label: "env",
            min: 0,
            max: 0.7,
            step: 0.01,
        }).on("change", saveAndRefresh);

        const tongueFolder = hardPartsFolder.addFolder({
            title: "Tongue",
            expanded: false,
        });
        addConfigResetButton({
            folder: tongueFolder,
            target: this.config.hardParts as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = this._copyDefaultConfig().hardParts;
                return {
                    tongue: defaults.tongue,
                    tongueRoughness: defaults.tongueRoughness,
                    tongueSpecular: defaults.tongueSpecular,
                    tongueEnv: defaults.tongueEnv,
                };
            },
            tooltip: "Reset Tongue defaults",
            onReset: resetGroupAndRefresh,
        });
        tongueFolder.addInput(this.config.hardParts, "tongue", { label: "tongue" }).on("change", saveAndRefresh);
        tongueFolder.addInput(this.config.hardParts, "tongueRoughness", {
            label: "rough",
            min: 0.2,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        tongueFolder.addInput(this.config.hardParts, "tongueSpecular", {
            label: "spec",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        tongueFolder.addInput(this.config.hardParts, "tongueEnv", {
            label: "env",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveAndRefresh);
        addMonitorList({
            folder: hardPartsFolder,
            model: this.debug,
            items: [
                { key: "beak", label: "beak meshes" },
                { key: "legs", label: "leg meshes" },
                { key: "tongue", label: "tongue meshes" },
            ],
        });
    }

    attach(object: any) {
        this.detach();

        const scene = (object?.scene ?? object) as Object3D | null;
        if (!scene) {
            this._syncDebug("missing");
            return;
        }

        scene.traverse((child: any) => {
            if (!child?.isMesh || !child.material) return;
            const layer = this._resolveLayer(child);
            if (!layer) return;

            this._targets.push({
                mesh: child as Mesh,
                layer,
                originalMaterial: child.material,
                originalVisible: child.visible,
                originalRenderOrder: child.renderOrder,
            });
        });

        this.refresh(false);
    }

    detach() {
        this._restoreTargets();
        this._targets = [];
        this._disposeRuntimeMaterials();
        this._syncDebug("detached");
    }

    dispose() {
        this._disposed = true;
        this.detach();
        this._disposeEnvironmentTexture();
        this._folder?.dispose?.();
        this._folder = null;
    }

    loadConfigFromOptions() {
        this._copyConfig(
            this.config,
            this._normalizeConfig(options.Read(STORAGE_KEY, DEFAULT_CONFIG, true)),
        );
        this.refresh(false);
    }

    save() {
        this._normalizeConfigInPlace(this.config);
        options.Set(STORAGE_KEY, this.config);
    }

    refresh(save = true) {
        this._normalizeConfigInPlace(this.config);
        this._restoreTargets();
        this._disposeRuntimeMaterials();

        if (!this._targets.length) {
            this._disposeEnvironmentTexture();
            this._syncDebug("missing");
            if (save) this.save();
            return;
        }

        if (!this.config.enabled) {
            this._disposeEnvironmentTexture();
            this._syncDebug("source");
            if (save) this.save();
            return;
        }

        this._ensureEnvironmentTexture();

        this._targets.forEach((target) => {
            if (target.layer === "eye" && this.config.eyes.enabled) {
                this._applyRuntimeMaterial(target, (material) => this._tuneEyeMaterial(material));
            } else if (target.layer === "lens" && this.config.eyes.enabled) {
                if (this.config.eyes.lens) {
                    this._applyRuntimeMaterial(target, (material) => this._tuneLensMaterial(material));
                    target.mesh.renderOrder = this.config.eyes.renderOrder;
                } else {
                    target.mesh.visible = false;
                }
            } else if (target.layer === "eyelid" && this.config.eyes.enabled && this.config.eyes.eyelids) {
                this._applyRuntimeMaterial(target, (material) => this._tuneEyelidMaterial(material));
            } else if (target.layer === "feather" && this.config.feathers.enabled) {
                this._applyRuntimeMaterial(target, (material) => this._tuneFeatherMaterial(material, target.mesh));
            } else if (target.layer === "body" && this.config.detailMaps.enabled) {
                this._applyRuntimeMaterial(target, (material) => this._tuneBodyMaterial(material));
            } else if (target.layer === "beak" && this.config.hardParts.enabled && this.config.hardParts.beak) {
                this._applyRuntimeMaterial(target, (material) => this._tuneBeakMaterial(material));
            } else if (target.layer === "legs" && this.config.hardParts.enabled && this.config.hardParts.legs) {
                this._applyRuntimeMaterial(target, (material) => this._tuneLegMaterial(material));
            } else if (target.layer === "tongue" && this.config.hardParts.enabled && this.config.hardParts.tongue) {
                this._applyRuntimeMaterial(target, (material) => this._tuneTongueMaterial(material));
            }
        });

        this._syncDebug(this.config.preset === "custom" ? "custom" : this.config.preset);
        if (save) this.save();
    }

    private _resolveLayer(mesh: Mesh): BirdDetailLayer | null {
        const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const searchName = [
            mesh.name,
            mesh.userData?.name,
            (mesh.geometry as any)?.name,
            material?.name,
        ].join(" ").toLowerCase();

        if (/eyelens|object_10/.test(searchName)) return "lens";
        if (/eyelid|object_11/.test(searchName)) return "eyelid";
        if (/kingf.*_eyes|comkf_eyes_kingfiaher_eyes|object_9/.test(searchName)) return "eye";
        if (/kingfiaher_peck|kingfisher_peck|comkf_body_kingfiaher_peck|peck|beak/.test(searchName)) return "beak";
        if (/kingfiaher_leg|kingfisher_leg|comkf_body_kingfiaher_leg|\bleg\b|legs/.test(searchName)) return "legs";
        if (/kingfiaher_tongue|kingfisher_tongue|comkf_body_kingfiaher_tongue|tongue/.test(searchName)) return "tongue";
        if (/kingfiaher_body|kingfisher_body|comkf_body_kingfiaher_body|\bbody\b/.test(searchName)) return "body";
        if (/main_feather|tail_wing|kingfiaher_feather|comkf_feather|comkf_wings/.test(searchName)) return "feather";

        return null;
    }

    private _applyRuntimeMaterial(target: BirdDetailTarget, tune: (material: any) => void) {
        const original = target.originalMaterial;
        const materials = Array.isArray(original) ? original : [original];
        const runtimeMaterials = materials.map((material) => {
            const runtime = this._cloneMaterial(material);
            tune(runtime);
            this._runtimeMaterials.add(runtime);
            return runtime;
        });
        target.mesh.material = Array.isArray(original) ? runtimeMaterials : runtimeMaterials[0];
        target.mesh.visible = target.originalVisible;
    }

    private _cloneMaterial(material: Material): Material {
        const clone = material.clone();
        clone.name = material.name ? `runtime_${material.name}` : "runtime_kingfisher_material";
        clone.onBeforeCompile = material.onBeforeCompile;
        clone.customProgramCacheKey = material.customProgramCacheKey;
        clone.userData = {
            ...(material.userData || {}),
            birdRuntimeMaterial: true,
        };
        return clone;
    }

    private _tuneEyeMaterial(material: any) {
        if (material.color?.isColor) {
            material.color.copy(new Color(0.09, 0.085, 0.07));
        }
        material.side = DoubleSide;
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.roughness = this.config.eyes.eyeRoughness;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = this.config.eyes.eyeSpecular;
        if ("specularColor" in material) material.specularColor = new Color(1, 1, 1);
        if ("clearcoat" in material) material.clearcoat = 0.72;
        if ("clearcoatRoughness" in material) material.clearcoatRoughness = 0.045;
        this._applyEnvironment(material, this.config.eyes.eyeEnv);
        material.needsUpdate = true;
    }

    private _tuneLensMaterial(material: any) {
        if (material.color?.isColor) {
            material.color.copy(new Color(1, 1, 1));
        }
        material.map = null;
        material.alphaMap = null;
        material.side = DoubleSide;
        material.transparent = true;
        material.opacity = this.config.eyes.lensOpacity;
        material.alphaTest = 0;
        material.depthWrite = false;
        material.depthTest = true;
        material.roughness = this.config.eyes.lensRoughness;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = 1.0;
        if ("specularColor" in material) material.specularColor = new Color(1, 1, 1);
        if ("clearcoat" in material) material.clearcoat = 1.0;
        if ("clearcoatRoughness" in material) material.clearcoatRoughness = 0.012;
        if ("ior" in material) material.ior = 1.45;
        if ("transmission" in material) material.transmission = 0;
        if ("forceSinglePass" in material) material.forceSinglePass = true;
        this._applyEnvironment(material, this.config.eyes.lensEnv);
        material.needsUpdate = true;
    }

    private _tuneEyelidMaterial(material: any) {
        material.side = DoubleSide;
        material.transparent = true;
        material.opacity = 0.72;
        material.alphaTest = 0.02;
        material.depthWrite = false;
        material.roughness = 0.72;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = 0.16;
        if ("forceSinglePass" in material) material.forceSinglePass = true;
        material.needsUpdate = true;
    }

    private _tuneFeatherMaterial(material: any, mesh: Mesh) {
        material.side = DoubleSide;
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = this.config.feathers.alphaTest;
        material.depthWrite = true;
        material.roughness = this.config.feathers.roughness;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = this.config.feathers.specularIntensity;
        if ("sheen" in material) material.sheen = this.config.feathers.sheen;
        if ("sheenRoughness" in material) material.sheenRoughness = 0.7;
        if (material.map) {
            material.map.colorSpace = SRGBColorSpace;
            this._setTextureChannel(material, "map", 0);
            this._markTextureNeedsUpdate(material.map);
        }
        this._ensureAlphaMap(material);
        this._setTextureChannel(material, "alphaMap", this.config.feathers.alphaUv, true, NoColorSpace);
        this._setTextureChannel(material, "normalMap", this.config.feathers.normalUv);
        this._setSharedTextureChannel(material, ["roughnessMap", "specularColorMap"], this.config.feathers.specGlossUv, NoColorSpace);
        if (material.normalScale?.setScalar) {
            material.normalScale.setScalar(this.config.feathers.normalScale);
        }
        this._ensureNormalMapUv(material, mesh);
        this._applyEnvironment(material, this.config.feathers.env);
        this._applyFeatherShaderPatch(material);
        material.needsUpdate = true;
    }

    private _tuneBodyMaterial(material: any) {
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.metalness = 0;
        if (material.map) {
            material.map.colorSpace = SRGBColorSpace;
            this._markTextureNeedsUpdate(material.map);
        }
        this._applyDetailBumpMap(material, this.config.detailMaps.bodyBumpScale);
        this._applyHardPartDebugShader(material, "body");
        material.needsUpdate = true;
    }

    private _tuneBeakMaterial(material: any) {
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.roughness = this.config.hardParts.beakRoughness;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = this.config.hardParts.beakSpecular;
        if ("specularColor" in material) material.specularColor = new Color(1, 1, 1);
        if ("clearcoat" in material) material.clearcoat = this.config.hardParts.beakClearcoat;
        if ("clearcoatRoughness" in material) material.clearcoatRoughness = 0.18;
        if (material.map) {
            material.map.colorSpace = SRGBColorSpace;
            this._markTextureNeedsUpdate(material.map);
        }
        this._setSharedTextureChannel(material, ["roughnessMap", "specularColorMap"], 0, NoColorSpace);
        this._applyDetailBumpMap(material, this.config.detailMaps.hardBumpScale);
        this._applyEnvironment(material, this.config.hardParts.beakEnv);
        this._applyHardPartDebugShader(material, "beak");
        material.needsUpdate = true;
    }

    private _tuneLegMaterial(material: any) {
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.roughness = this.config.hardParts.legRoughness;
        material.metalness = 0;
        material.roughnessMap = null;
        material.specularColorMap = null;
        if ("specularIntensity" in material) material.specularIntensity = this.config.hardParts.legSpecular;
        if ("specularColor" in material) material.specularColor = new Color(0.12, 0.1, 0.085);
        if ("clearcoat" in material) material.clearcoat = 0;
        if ("clearcoatRoughness" in material) material.clearcoatRoughness = 1;
        if (material.map) {
            material.map.colorSpace = SRGBColorSpace;
            this._markTextureNeedsUpdate(material.map);
        }
        this._applyDetailBumpMap(material, this.config.detailMaps.hardBumpScale);
        this._applyEnvironment(material, this.config.hardParts.legEnv);
        this._applyHardPartDebugShader(material, "legs");
        material.needsUpdate = true;
    }

    private _tuneTongueMaterial(material: any) {
        material.transparent = false;
        material.opacity = 1;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.roughness = this.config.hardParts.tongueRoughness;
        material.metalness = 0;
        if ("specularIntensity" in material) material.specularIntensity = this.config.hardParts.tongueSpecular;
        if ("specularColor" in material) material.specularColor = new Color(0.8, 0.72, 0.66);
        if ("clearcoat" in material) material.clearcoat = 0.04;
        if ("clearcoatRoughness" in material) material.clearcoatRoughness = 0.42;
        if (material.map) {
            material.map.colorSpace = SRGBColorSpace;
            this._markTextureNeedsUpdate(material.map);
        }
        this._setSharedTextureChannel(material, ["roughnessMap", "specularColorMap"], 0, NoColorSpace);
        this._applyDetailBumpMap(material, this.config.detailMaps.hardBumpScale);
        this._applyEnvironment(material, this.config.hardParts.tongueEnv);
        this._applyHardPartDebugShader(material, "tongue");
        material.needsUpdate = true;
    }

    private _ensureAlphaMap(material: any) {
        if (material.alphaMap || !material.map) return;
        material.alphaMap = this._textureWithChannel(material.map, this.config.feathers.alphaUv, true);
        material.alphaMap.colorSpace = NoColorSpace;
        this._markTextureNeedsUpdate(material.alphaMap);
    }

    private _ensureNormalMapUv(material: any, mesh: Mesh) {
        if (!material.normalMap) return;
        const targetUv = this._hasUvChannel(mesh, this.config.feathers.normalUv)
            ? this.config.feathers.normalUv
            : 0;
        this._setTextureChannel(material, "normalMap", targetUv);
    }

    private _applyDetailBumpMap(material: any, scale: number) {
        if (!this.config.detailMaps.enabled || !this.config.detailMaps.bump || scale <= 0) return;

        const texture = this._getDetailBumpTexture();
        if (!texture) return;

        material.bumpMap = this._textureWithChannel(texture, 0);
        material.bumpMap.colorSpace = NoColorSpace;
        material.bumpScale = scale;
        this._markTextureNeedsUpdate(material.bumpMap);
    }

    private _getDetailBumpTexture() {
        if (!this._detailBumpTexture) {
            this._detailBumpTexture = addTexture("bird_kingfisher_uv1_bump", DETAIL_BUMP_PATH);
            if (this._detailBumpTexture) {
                this._detailBumpTexture.flipY = false;
                this._detailBumpTexture.colorSpace = NoColorSpace;
                this._markTextureNeedsUpdate(this._detailBumpTexture);
            }
        }
        return this._detailBumpTexture;
    }

    private _getDetailSubsurTexture() {
        if (!this._detailSubsurTexture) {
            this._detailSubsurTexture = addTexture("bird_kingfisher_feather_subsur", DETAIL_SUBSUR_PATH);
            if (this._detailSubsurTexture) {
                this._detailSubsurTexture.flipY = false;
                this._detailSubsurTexture.colorSpace = NoColorSpace;
                this._markTextureNeedsUpdate(this._detailSubsurTexture);
            }
        }
        return this._detailSubsurTexture;
    }

    private _setSharedTextureChannel(material: any, keys: string[], channel: number, colorSpace?: any) {
        const keyWithTexture = keys.find((key) => material[key]);
        if (!keyWithTexture) return;

        const texture = this._textureWithChannel(material[keyWithTexture], channel);
        if (colorSpace !== undefined) {
            texture.colorSpace = colorSpace;
            this._markTextureNeedsUpdate(texture);
        }
        keys.forEach((key) => {
            if (material[key]) material[key] = texture;
        });
    }

    private _setTextureChannel(material: any, key: string, channel: number, forceClone = false, colorSpace?: any) {
        if (!material?.[key]) return;
        material[key] = this._textureWithChannel(material[key], channel, forceClone);
        if (colorSpace !== undefined) {
            material[key].colorSpace = colorSpace;
            this._markTextureNeedsUpdate(material[key]);
        }
    }

    private _textureWithChannel(texture: Texture, channel: number, forceClone = false) {
        const targetChannel = Math.max(0, Math.min(3, Math.round(channel)));
        const currentChannel = typeof (texture as any).channel === "number" ? (texture as any).channel : 0;
        if (!forceClone && currentChannel === targetChannel && texture.flipY === false) return texture;

        const clone = texture.clone();
        clone.flipY = false;
        (clone as any).channel = targetChannel;
        this._markTextureNeedsUpdate(clone);
        this._runtimeTextures.add(clone);
        return clone;
    }

    private _hasUvChannel(mesh: Mesh, channel: number) {
        if (channel <= 0) return !!(mesh.geometry as any)?.attributes?.uv;
        return !!(mesh.geometry as any)?.attributes?.[`uv${channel}`];
    }

    private _applyFeatherShaderPatch(material: any) {
        const saturation = this.config.feathers.saturation;
        const contrast = this.config.feathers.contrast;
        const brightness = this.config.feathers.brightness;
        const glossBoost = this.config.feathers.glossBoost;
        const relief = this.config.feathers.relief;
        const reflection = this.config.feathers.reflection;
        const debugMap = this.config.feathers.debugMap;
        const detailBumpTexture = this.config.detailMaps.enabled && this.config.detailMaps.bump
            ? this._getDetailBumpTexture()
            : null;
        const detailSubsurTexture = this.config.detailMaps.enabled && this.config.detailMaps.subsur
            ? this._getDetailSubsurTexture()
            : null;
        const useDetailBump = !!detailBumpTexture && this.config.detailMaps.featherBumpStrength > 0;
        const useDetailSubsur = !!detailSubsurTexture && this.config.detailMaps.subsurStrength > 0;
        const featherBumpStrength = useDetailBump ? this.config.detailMaps.featherBumpStrength : 0;
        const subsurStrength = useDetailSubsur ? this.config.detailMaps.subsurStrength : 0;
        const subsurContrast = this.config.detailMaps.subsurContrast;
        const roughnessMin = Math.min(this.config.feathers.roughnessMin, this.config.feathers.roughnessMax);
        const roughnessMax = Math.max(this.config.feathers.roughnessMin, this.config.feathers.roughnessMax);
        const patchKey = [
            "bird-feather",
            saturation.toFixed(3),
            contrast.toFixed(3),
            brightness.toFixed(3),
            glossBoost.toFixed(3),
            roughnessMin.toFixed(3),
            roughnessMax.toFixed(3),
            relief.toFixed(3),
            reflection.toFixed(3),
            featherBumpStrength.toFixed(3),
            subsurStrength.toFixed(3),
            subsurContrast.toFixed(3),
            useDetailBump ? "bump" : "no-bump",
            useDetailSubsur ? "subsur" : "no-subsur",
            debugMap,
        ].join(":");
        const previousOnBeforeCompile = material.onBeforeCompile;
        const previousCacheKey = material.customProgramCacheKey;

        material.onBeforeCompile = (shader, renderer) => {
            if (typeof previousOnBeforeCompile === "function") {
                previousOnBeforeCompile(shader, renderer);
            }

            shader.uniforms.birdFeatherSaturation = { value: saturation };
            shader.uniforms.birdFeatherContrast = { value: contrast };
            shader.uniforms.birdFeatherBrightness = { value: brightness };
            shader.uniforms.birdFeatherGlossBoost = { value: glossBoost };
            shader.uniforms.birdFeatherRoughnessMin = { value: roughnessMin };
            shader.uniforms.birdFeatherRoughnessMax = { value: roughnessMax };
            shader.uniforms.birdFeatherRelief = { value: relief };
            shader.uniforms.birdFeatherReflection = { value: reflection };
            shader.uniforms.birdFeatherBumpStrength = { value: featherBumpStrength };
            shader.uniforms.birdFeatherSubsurStrength = { value: subsurStrength };
            shader.uniforms.birdFeatherSubsurContrast = { value: subsurContrast };
            if (useDetailBump) {
                shader.uniforms.birdFeatherBumpMap = { value: detailBumpTexture };
            }
            if (useDetailSubsur) {
                shader.uniforms.birdFeatherSubsurMap = { value: detailSubsurTexture };
            }
            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <map_pars_fragment>`,
                `
                #include <map_pars_fragment>
                ${useDetailBump ? "uniform sampler2D birdFeatherBumpMap;" : ""}
                ${useDetailSubsur ? "uniform sampler2D birdFeatherSubsurMap;" : ""}
                uniform float birdFeatherSaturation;
                uniform float birdFeatherContrast;
                uniform float birdFeatherBrightness;
                uniform float birdFeatherGlossBoost;
                uniform float birdFeatherRoughnessMin;
                uniform float birdFeatherRoughnessMax;
                uniform float birdFeatherRelief;
                uniform float birdFeatherReflection;
                uniform float birdFeatherBumpStrength;
                uniform float birdFeatherSubsurStrength;
                uniform float birdFeatherSubsurContrast;
                `,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                `roughnessFactor = 1.0 - ( texelRoughness.a * glossinessFactor );`,
                `roughnessFactor = clamp(1.0 - (texelRoughness.a * glossinessFactor * birdFeatherGlossBoost), birdFeatherRoughnessMin, birdFeatherRoughnessMax);`,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <alphamap_fragment>`,
                `
                #ifdef USE_ALPHAMAP
                  diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;
                #endif
                `,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <map_fragment>`,
                `
                #include <map_fragment>
                #ifdef USE_ALPHAMAP
                  diffuseColor.a = opacity;
                #endif
                #ifdef USE_MAP
                  float birdFeatherLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
                  diffuseColor.rgb = mix(vec3(birdFeatherLuma), diffuseColor.rgb, birdFeatherSaturation);
                  diffuseColor.rgb = (diffuseColor.rgb - 0.5) * birdFeatherContrast + 0.5;
                  diffuseColor.rgb = clamp(diffuseColor.rgb * birdFeatherBrightness, 0.0, 1.0);
                #endif
                ${useDetailBump ? `
                  float birdFeatherBumpDetail = texture2D(birdFeatherBumpMap, vMapUv).r;
                  diffuseColor.rgb *= clamp(1.0 + (birdFeatherBumpDetail - 0.5) * 2.0 * birdFeatherBumpStrength, 0.52, 1.58);
                ` : ""}
                ${useDetailSubsur ? `
                  float birdFeatherSubsur = texture2D(birdFeatherSubsurMap, vNormalMapUv).r;
                  birdFeatherSubsur = pow(clamp(birdFeatherSubsur, 0.0, 1.0), birdFeatherSubsurContrast);
                  diffuseColor.rgb *= clamp(1.0 - (1.0 - birdFeatherSubsur) * birdFeatherSubsurStrength, 0.48, 1.0);
                ` : ""}
                `,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <normal_fragment_maps>`,
                `
                #include <normal_fragment_maps>
                float birdFeatherReliefLight = dot(normalize(normal), normalize(vec3(-0.32, 0.46, 0.83)));
                birdFeatherReliefLight = smoothstep(-0.18, 0.92, birdFeatherReliefLight);
                diffuseColor.rgb *= clamp(1.0 + (birdFeatherReliefLight - 0.5) * birdFeatherRelief, 0.42, 1.68);
                `,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <lights_fragment_end>`,
                `
                #include <lights_fragment_end>
                #if defined( USE_ENVMAP )
                  reflectedLight.indirectSpecular *= 1.0 + birdFeatherReflection;
                  if (birdFeatherReflection > 0.0) {
                    float birdFeatherFacing = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
                    float birdFeatherFresnel = birdFeatherFacing * birdFeatherFacing;
                    vec3 birdFeatherEnvLobe = getIBLRadiance(
                      geometryViewDir,
                      geometryNormal,
                      max(material.roughness * 0.42, 0.035)
                    );
                    reflectedLight.indirectSpecular += birdFeatherEnvLobe * material.specularColor * birdFeatherReflection * (0.12 + birdFeatherFresnel * 0.42);
                  }
                #endif
                `,
            );
            if (debugMap !== "off") {
                shader.fragmentShader = shader.fragmentShader.replace(
                    `#include <opaque_fragment>`,
                    `
                    ${this._makeFeatherDebugShader(debugMap, useDetailBump, useDetailSubsur)}
                    #include <opaque_fragment>
                    `,
                );
            }
        };

        material.customProgramCacheKey = () => {
            const base = typeof previousCacheKey === "function" ? previousCacheKey.call(material) : "";
            return `${base}|${patchKey}`;
        };
    }

    private _makeFeatherDebugShader(mode: BirdFeatherDebugMap, useDetailBump = false, useDetailSubsur = false) {
        if (mode === "normal") {
            return `
            #ifdef USE_NORMALMAP
              outgoingLight = texture2D( normalMap, vNormalMapUv ).rgb;
            #else
              outgoingLight = vec3(0.0, 0.0, 0.0);
            #endif
            `;
        }

        if (mode === "gloss") {
            return `
            #ifdef USE_ROUGHNESSMAP
              outgoingLight = vec3(texture2D( roughnessMap, vRoughnessMapUv ).a);
            #else
              outgoingLight = vec3(0.0, 0.0, 0.0);
            #endif
            `;
        }

        if (mode === "alpha") {
            return `
            #ifdef USE_ALPHAMAP
              outgoingLight = vec3(texture2D( alphaMap, vAlphaMapUv ).a);
            #elif defined( USE_MAP )
              outgoingLight = vec3(texture2D( map, vMapUv ).a);
            #else
              outgoingLight = vec3(1.0, 1.0, 1.0);
            #endif
            `;
        }

        if (mode === "bump") {
            return useDetailBump
                ? `
                outgoingLight = vec3(texture2D( birdFeatherBumpMap, vMapUv ).r);
                `
                : `
                outgoingLight = vec3(0.0, 0.0, 0.0);
                `;
        }

        if (mode === "subsur") {
            return useDetailSubsur
                ? `
                outgoingLight = vec3(texture2D( birdFeatherSubsurMap, vNormalMapUv ).r);
                `
                : `
                outgoingLight = vec3(0.0, 0.0, 0.0);
                `;
        }

        if (mode === "env") {
            return `
            #if defined( USE_ENVMAP )
              outgoingLight = getIBLRadiance(
                geometryViewDir,
                geometryNormal,
                max(material.roughness * 0.35, 0.02)
              ) * (1.0 + birdFeatherReflection) * 2.4;
            #else
              outgoingLight = vec3(0.0, 0.0, 0.0);
            #endif
            `;
        }

        return "";
    }

    private _applyHardPartDebugShader(material: any, layer: "body" | "beak" | "legs" | "tongue") {
        const debugMap = this.config.hardParts.debugMap;
        if (debugMap === "off") return;

        const previousOnBeforeCompile = material.onBeforeCompile;
        const previousCacheKey = material.customProgramCacheKey;

        material.onBeforeCompile = (shader, renderer) => {
            if (typeof previousOnBeforeCompile === "function") {
                previousOnBeforeCompile(shader, renderer);
            }

            shader.fragmentShader = shader.fragmentShader.replace(
                `#include <opaque_fragment>`,
                `
                ${this._makeHardPartDebugShader(debugMap)}
                #include <opaque_fragment>
                `,
            );
        };

        material.customProgramCacheKey = () => {
            const base = typeof previousCacheKey === "function" ? previousCacheKey.call(material) : "";
            return `${base}|bird-hard-part:${layer}:${debugMap}`;
        };
    }

    private _makeHardPartDebugShader(mode: BirdHardPartDebugMap) {
        if (mode === "gloss") {
            return `
            #ifdef USE_ROUGHNESSMAP
              outgoingLight = vec3(texture2D( roughnessMap, vRoughnessMapUv ).a);
            #else
              outgoingLight = vec3(1.0 - material.roughness);
            #endif
            `;
        }

        if (mode === "env") {
            return `
            #if defined( USE_ENVMAP )
              outgoingLight = getIBLRadiance(
                geometryViewDir,
                geometryNormal,
                max(material.roughness * 0.35, 0.025)
              ) * 2.2;
            #else
              outgoingLight = vec3(0.0, 0.0, 0.0);
            #endif
            `;
        }

        if (mode === "bump") {
            return `
            #ifdef USE_BUMPMAP
              outgoingLight = vec3(texture2D( bumpMap, vBumpMapUv ).r);
            #else
              outgoingLight = vec3(0.0, 0.0, 0.0);
            #endif
            `;
        }

        return "";
    }

    private _applyEnvironment(material: any, multiplier: number) {
        if (!this.config.environment.enabled || !this._environmentTexture) return;

        material.envMap = this._environmentTexture;
        if ("envMapIntensity" in material) {
            material.envMapIntensity = this.config.environment.intensity * multiplier;
        }
    }

    private _ensureEnvironmentTexture() {
        if (!this.config.environment.enabled || !this.config.environment.path) {
            this._disposeEnvironmentTexture();
            this._environmentState = "off";
            return;
        }

        const path = this.config.environment.path;
        if (this._environmentSourceTexture && this._environmentPath === path) {
            if (!this._environmentTexture || (this._renderer && !this._environmentRenderTarget)) {
                this._rebuildEnvironmentTexture();
            }
            this._environmentState = "ready";
            return;
        }

        if (this._environmentState === "loading" && this._environmentPath === path) return;

        this._environmentRequestId++;
        const requestId = this._environmentRequestId;
        this._environmentPath = path;
        this._environmentState = "loading";

        new RGBELoader().load(
            path,
            (texture) => {
                if (this._disposed || requestId !== this._environmentRequestId) {
                    texture.dispose();
                    return;
                }

                this._disposeEnvironmentTexture();
                this._environmentSourceTexture = texture;
                texture.mapping = EquirectangularReflectionMapping;
                this._markTextureNeedsUpdate(texture);
                this._environmentPath = path;
                this._rebuildEnvironmentTexture();
                this._environmentState = "ready";
                this.refresh(false);
            },
            undefined,
            () => {
                if (requestId !== this._environmentRequestId) return;
                this._environmentState = "error";
                this._syncDebug(this.debug.mode);
            },
        );
    }

    private _rebuildEnvironmentTexture() {
        this._environmentRenderTarget?.dispose();
        this._environmentRenderTarget = null;

        if (!this._environmentSourceTexture) {
            this._environmentTexture = null;
            return;
        }

        if (!this._renderer) {
            this._environmentTexture = this._environmentSourceTexture;
            return;
        }

        const pmrem = new PMREMGenerator(this._renderer);
        this._environmentRenderTarget = pmrem.fromEquirectangular(this._environmentSourceTexture);
        pmrem.dispose();
        this._environmentTexture = this._environmentRenderTarget.texture;
    }

    private _restoreTargets() {
        this._targets.forEach((target) => {
            target.mesh.material = target.originalMaterial;
            target.mesh.visible = target.originalVisible;
            target.mesh.renderOrder = target.originalRenderOrder;
        });
    }

    private _disposeRuntimeMaterials() {
        this._runtimeMaterials.forEach((material) => material.dispose());
        this._runtimeMaterials.clear();
        this._runtimeTextures.forEach((texture) => texture.dispose());
        this._runtimeTextures.clear();
    }

    private _disposeEnvironmentTexture() {
        this._environmentRequestId++;
        this._environmentRenderTarget?.dispose();
        this._environmentRenderTarget = null;
        this._environmentSourceTexture?.dispose();
        this._environmentSourceTexture = null;
        this._environmentTexture = null;
        this._environmentPath = "";
    }

    private _markTextureNeedsUpdate(texture: Texture) {
        const image: any = (texture as any).image;
        if (!image) return;
        if (image.data || image.width || image.videoWidth || image.complete) {
            texture.needsUpdate = true;
        }
    }

    private _syncDebug(mode: string) {
        this.debug.attached = this._targets.length > 0;
        this.debug.mode = mode;
        this.debug.env_state = this.config.environment.enabled ? this._environmentState : "off";
        this.debug.env_map = this.config.environment.enabled
            ? this.config.environment.path.split("/").pop() || "custom"
            : "off";
        this.debug.eyes = this._targets.filter((target) => target.layer === "eye").length;
        this.debug.lens = this._targets.filter((target) => target.layer === "lens").length;
        this.debug.eyelids = this._targets.filter((target) => target.layer === "eyelid").length;
        this.debug.feathers = this._targets.filter((target) => target.layer === "feather").length;
        this.debug.body = this._targets.filter((target) => target.layer === "body").length;
        this.debug.beak = this._targets.filter((target) => target.layer === "beak").length;
        this.debug.legs = this._targets.filter((target) => target.layer === "legs").length;
        this.debug.tongue = this._targets.filter((target) => target.layer === "tongue").length;
        this.debug.materials = this._runtimeMaterials.size;
        this.debug.normal_maps = this._countRuntimeFeatherMaps("normalMap");
        this.debug.gloss_maps = this._countRuntimeFeatherMaps("roughnessMap");
        this.debug.alpha_maps = this._countRuntimeFeatherMaps("alphaMap");
        this.debug.bump_maps = this._countRuntimeMaps("bumpMap");
        this.debug.subsur_maps = this._countFeatherSubsurMaps();
    }

    private _countRuntimeFeatherMaps(key: string) {
        let count = 0;
        this._targets.forEach((target) => {
            if (target.layer !== "feather") return;
            const materials = Array.isArray(target.mesh.material) ? target.mesh.material : [target.mesh.material];
            materials.forEach((material: any) => {
                if (material?.[key]) count++;
            });
        });
        return count;
    }

    private _countRuntimeMaps(key: string) {
        let count = 0;
        this._targets.forEach((target) => {
            const materials = Array.isArray(target.mesh.material) ? target.mesh.material : [target.mesh.material];
            materials.forEach((material: any) => {
                if (material?.[key]) count++;
            });
        });
        return count;
    }

    private _countFeatherSubsurMaps() {
        if (!this.config.detailMaps.enabled || !this.config.detailMaps.subsur || !this._detailSubsurTexture) return 0;
        return this._targets.filter((target) => target.layer === "feather").length;
    }

    private _applyPreset(preset: BirdDetailPreset) {
        const nextPreset: BirdDetailPreset = preset === "source" || preset === "balanced" || preset === "quality"
            ? preset
            : "custom";
        this.config.preset = nextPreset;

        if (nextPreset === "source") {
            this.config.enabled = false;
            this.config.environment.enabled = false;
            this.config.eyes.enabled = false;
            this.config.feathers.enabled = false;
            this.config.detailMaps.enabled = false;
            this.config.hardParts.enabled = false;
            return;
        }

        this.config.enabled = true;
        this.config.environment.enabled = true;
        this.config.eyes.enabled = true;
        this.config.eyes.lens = true;
        this.config.eyes.eyelids = true;
        this.config.feathers.enabled = true;
        this.config.detailMaps.enabled = true;
        this.config.detailMaps.bump = true;
        this.config.detailMaps.subsur = true;
        this.config.hardParts.enabled = true;
        this.config.hardParts.beak = true;
        this.config.hardParts.legs = true;
        this.config.hardParts.tongue = true;

        if (nextPreset === "balanced") {
            this.config.environment.intensity = 0.9;
            this.config.eyes.eyeEnv = 1.1;
            this.config.eyes.lensOpacity = 0.2;
            this.config.eyes.lensEnv = 1.25;
            this.config.feathers.saturation = 1.1;
            this.config.feathers.contrast = 1.04;
            this.config.feathers.brightness = 1.02;
            this.config.feathers.normalScale = 1.08;
            this.config.feathers.normalUv = 1;
            this.config.feathers.alphaUv = 1;
            this.config.feathers.specGlossUv = 0;
            this.config.feathers.glossBoost = 1.25;
            this.config.feathers.roughnessMin = 0.32;
            this.config.feathers.roughnessMax = 0.86;
            this.config.feathers.alphaTest = 0.42;
            this.config.feathers.env = 0.25;
            this.config.feathers.reflection = 0.18;
            this.config.feathers.sheen = 0.18;
            this.config.feathers.relief = 0.18;
            this.config.feathers.debugMap = "off";
            this.config.detailMaps.bodyBumpScale = 0.035;
            this.config.detailMaps.hardBumpScale = 0.025;
            this.config.detailMaps.featherBumpStrength = 0.1;
            this.config.detailMaps.subsurStrength = 0.08;
            this.config.detailMaps.subsurContrast = 1.1;
            this.config.hardParts.beakRoughness = 0.42;
            this.config.hardParts.beakSpecular = 0.72;
            this.config.hardParts.beakEnv = 0.45;
            this.config.hardParts.beakClearcoat = 0.1;
            this.config.hardParts.legRoughness = 0.95;
            this.config.hardParts.legSpecular = 0.06;
            this.config.hardParts.legEnv = 0;
            this.config.hardParts.tongueRoughness = 0.76;
            this.config.hardParts.tongueSpecular = 0.22;
            this.config.hardParts.tongueEnv = 0.04;
            this.config.hardParts.debugMap = "off";
            return;
        }

        if (nextPreset === "quality") {
            this.config.environment.intensity = DEFAULT_CONFIG.environment.intensity;
            this.config.eyes.eyeEnv = DEFAULT_CONFIG.eyes.eyeEnv;
            this.config.eyes.lensOpacity = DEFAULT_CONFIG.eyes.lensOpacity;
            this.config.eyes.lensEnv = DEFAULT_CONFIG.eyes.lensEnv;
            this.config.feathers.saturation = DEFAULT_CONFIG.feathers.saturation;
            this.config.feathers.contrast = DEFAULT_CONFIG.feathers.contrast;
            this.config.feathers.brightness = DEFAULT_CONFIG.feathers.brightness;
            this.config.feathers.normalScale = DEFAULT_CONFIG.feathers.normalScale;
            this.config.feathers.normalUv = DEFAULT_CONFIG.feathers.normalUv;
            this.config.feathers.alphaUv = DEFAULT_CONFIG.feathers.alphaUv;
            this.config.feathers.specGlossUv = DEFAULT_CONFIG.feathers.specGlossUv;
            this.config.feathers.glossBoost = DEFAULT_CONFIG.feathers.glossBoost;
            this.config.feathers.roughnessMin = DEFAULT_CONFIG.feathers.roughnessMin;
            this.config.feathers.roughnessMax = DEFAULT_CONFIG.feathers.roughnessMax;
            this.config.feathers.alphaTest = DEFAULT_CONFIG.feathers.alphaTest;
            this.config.feathers.env = DEFAULT_CONFIG.feathers.env;
            this.config.feathers.reflection = DEFAULT_CONFIG.feathers.reflection;
            this.config.feathers.sheen = DEFAULT_CONFIG.feathers.sheen;
            this.config.feathers.relief = DEFAULT_CONFIG.feathers.relief;
            this.config.feathers.debugMap = DEFAULT_CONFIG.feathers.debugMap;
            this.config.detailMaps.bodyBumpScale = DEFAULT_CONFIG.detailMaps.bodyBumpScale;
            this.config.detailMaps.hardBumpScale = DEFAULT_CONFIG.detailMaps.hardBumpScale;
            this.config.detailMaps.featherBumpStrength = DEFAULT_CONFIG.detailMaps.featherBumpStrength;
            this.config.detailMaps.subsurStrength = DEFAULT_CONFIG.detailMaps.subsurStrength;
            this.config.detailMaps.subsurContrast = DEFAULT_CONFIG.detailMaps.subsurContrast;
            this.config.hardParts.beakRoughness = DEFAULT_CONFIG.hardParts.beakRoughness;
            this.config.hardParts.beakSpecular = DEFAULT_CONFIG.hardParts.beakSpecular;
            this.config.hardParts.beakEnv = DEFAULT_CONFIG.hardParts.beakEnv;
            this.config.hardParts.beakClearcoat = DEFAULT_CONFIG.hardParts.beakClearcoat;
            this.config.hardParts.legRoughness = DEFAULT_CONFIG.hardParts.legRoughness;
            this.config.hardParts.legSpecular = DEFAULT_CONFIG.hardParts.legSpecular;
            this.config.hardParts.legEnv = DEFAULT_CONFIG.hardParts.legEnv;
            this.config.hardParts.tongueRoughness = DEFAULT_CONFIG.hardParts.tongueRoughness;
            this.config.hardParts.tongueSpecular = DEFAULT_CONFIG.hardParts.tongueSpecular;
            this.config.hardParts.tongueEnv = DEFAULT_CONFIG.hardParts.tongueEnv;
            this.config.hardParts.debugMap = DEFAULT_CONFIG.hardParts.debugMap;
        }
    }

    private _normalizeConfig(source: any): BirdPerformanceDetailsConfig {
        const config = this._copyDefaultConfig();
        this._copyConfig(config, source);
        this._normalizeConfigInPlace(config);
        return config;
    }

    private _normalizeConfigInPlace(config: BirdPerformanceDetailsConfig) {
        config.enabled = config.enabled !== false;
        config.preset = this._normalizePreset(config.preset);

        config.environment = config.environment || this._copyDefaultConfig().environment;
        config.environment.enabled = config.environment.enabled !== false;
        config.environment.path = typeof config.environment.path === "string" && config.environment.path
            ? config.environment.path
            : DEFAULT_ENVIRONMENT_PATH;
        if (config.environment.path === LEGACY_ENVIRONMENT_PATH) {
            config.environment.path = DEFAULT_ENVIRONMENT_PATH;
        }
        config.environment.intensity = this._clampNumber(config.environment.intensity, DEFAULT_CONFIG.environment.intensity, 0, 2.5);

        config.eyes = config.eyes || this._copyDefaultConfig().eyes;
        config.eyes.enabled = config.eyes.enabled !== false;
        config.eyes.lens = config.eyes.lens !== false;
        config.eyes.eyelids = config.eyes.eyelids !== false;
        config.eyes.eyeRoughness = this._clampNumber(config.eyes.eyeRoughness, DEFAULT_CONFIG.eyes.eyeRoughness, 0, 1);
        config.eyes.eyeSpecular = this._clampNumber(config.eyes.eyeSpecular, DEFAULT_CONFIG.eyes.eyeSpecular, 0, 2);
        config.eyes.eyeEnv = this._clampNumber(config.eyes.eyeEnv, DEFAULT_CONFIG.eyes.eyeEnv, 0, 3);
        config.eyes.lensOpacity = this._clampNumber(config.eyes.lensOpacity, DEFAULT_CONFIG.eyes.lensOpacity, 0, 0.6);
        config.eyes.lensRoughness = this._clampNumber(config.eyes.lensRoughness, DEFAULT_CONFIG.eyes.lensRoughness, 0, 1);
        config.eyes.lensEnv = this._clampNumber(config.eyes.lensEnv, DEFAULT_CONFIG.eyes.lensEnv, 0, 3);
        config.eyes.renderOrder = Math.round(this._clampNumber(config.eyes.renderOrder, DEFAULT_CONFIG.eyes.renderOrder, -20, 20));

        config.feathers = config.feathers || this._copyDefaultConfig().feathers;
        config.feathers.enabled = config.feathers.enabled !== false;
        config.feathers.saturation = this._clampNumber(config.feathers.saturation, DEFAULT_CONFIG.feathers.saturation, 0.6, 1.8);
        config.feathers.contrast = this._clampNumber(config.feathers.contrast, DEFAULT_CONFIG.feathers.contrast, 0.75, 1.5);
        config.feathers.brightness = this._clampNumber(config.feathers.brightness, DEFAULT_CONFIG.feathers.brightness, 0.75, 1.35);
        config.feathers.roughness = this._clampNumber(config.feathers.roughness, DEFAULT_CONFIG.feathers.roughness, 0, 1);
        config.feathers.specularIntensity = this._clampNumber(config.feathers.specularIntensity, DEFAULT_CONFIG.feathers.specularIntensity, 0, 1.5);
        config.feathers.normalScale = this._clampNumber(config.feathers.normalScale, DEFAULT_CONFIG.feathers.normalScale, 0, 3);
        config.feathers.normalUv = Math.round(this._clampNumber(config.feathers.normalUv, DEFAULT_CONFIG.feathers.normalUv, 0, 2));
        config.feathers.alphaUv = Math.round(this._clampNumber(config.feathers.alphaUv, DEFAULT_CONFIG.feathers.alphaUv, 0, 2));
        config.feathers.specGlossUv = Math.round(this._clampNumber(config.feathers.specGlossUv, DEFAULT_CONFIG.feathers.specGlossUv, 0, 2));
        config.feathers.glossBoost = this._clampNumber(config.feathers.glossBoost, DEFAULT_CONFIG.feathers.glossBoost, 0.25, 3);
        config.feathers.roughnessMin = this._clampNumber(config.feathers.roughnessMin, DEFAULT_CONFIG.feathers.roughnessMin, 0, 0.8);
        config.feathers.roughnessMax = this._clampNumber(config.feathers.roughnessMax, DEFAULT_CONFIG.feathers.roughnessMax, 0.2, 1);
        config.feathers.alphaTest = this._clampNumber(config.feathers.alphaTest, DEFAULT_CONFIG.feathers.alphaTest, 0.05, 0.7);
        config.feathers.env = this._clampNumber(config.feathers.env, DEFAULT_CONFIG.feathers.env, 0, 1.5);
        config.feathers.reflection = this._clampNumber(config.feathers.reflection, DEFAULT_CONFIG.feathers.reflection, 0, 2);
        config.feathers.sheen = this._clampNumber(config.feathers.sheen, DEFAULT_CONFIG.feathers.sheen, 0, 1);
        config.feathers.relief = this._clampNumber(config.feathers.relief, DEFAULT_CONFIG.feathers.relief, 0, 1);
        config.feathers.debugMap = this._normalizeFeatherDebugMap(config.feathers.debugMap);

        config.detailMaps = config.detailMaps || this._copyDefaultConfig().detailMaps;
        config.detailMaps.enabled = config.detailMaps.enabled !== false;
        config.detailMaps.bump = config.detailMaps.bump !== false;
        config.detailMaps.subsur = config.detailMaps.subsur !== false;
        config.detailMaps.bodyBumpScale = this._clampNumber(config.detailMaps.bodyBumpScale, DEFAULT_CONFIG.detailMaps.bodyBumpScale, 0, 0.18);
        config.detailMaps.hardBumpScale = this._clampNumber(config.detailMaps.hardBumpScale, DEFAULT_CONFIG.detailMaps.hardBumpScale, 0, 0.18);
        config.detailMaps.featherBumpStrength = this._clampNumber(config.detailMaps.featherBumpStrength, DEFAULT_CONFIG.detailMaps.featherBumpStrength, 0, 0.6);
        config.detailMaps.subsurStrength = this._clampNumber(config.detailMaps.subsurStrength, DEFAULT_CONFIG.detailMaps.subsurStrength, 0, 0.6);
        config.detailMaps.subsurContrast = this._clampNumber(config.detailMaps.subsurContrast, DEFAULT_CONFIG.detailMaps.subsurContrast, 0.4, 3);

        config.hardParts = config.hardParts || this._copyDefaultConfig().hardParts;
        config.hardParts.enabled = config.hardParts.enabled !== false;
        config.hardParts.beak = config.hardParts.beak !== false;
        config.hardParts.legs = config.hardParts.legs !== false;
        config.hardParts.tongue = config.hardParts.tongue !== false;
        config.hardParts.beakRoughness = this._clampNumber(config.hardParts.beakRoughness, DEFAULT_CONFIG.hardParts.beakRoughness, 0.08, 0.9);
        config.hardParts.beakSpecular = this._clampNumber(config.hardParts.beakSpecular, DEFAULT_CONFIG.hardParts.beakSpecular, 0, 1.5);
        config.hardParts.beakEnv = this._clampNumber(config.hardParts.beakEnv, DEFAULT_CONFIG.hardParts.beakEnv, 0, 2);
        config.hardParts.beakClearcoat = this._clampNumber(config.hardParts.beakClearcoat, DEFAULT_CONFIG.hardParts.beakClearcoat, 0, 0.6);
        config.hardParts.legRoughness = this._clampNumber(config.hardParts.legRoughness, DEFAULT_CONFIG.hardParts.legRoughness, 0.35, 1);
        config.hardParts.legSpecular = this._clampNumber(config.hardParts.legSpecular, DEFAULT_CONFIG.hardParts.legSpecular, 0, 0.8);
        config.hardParts.legEnv = this._clampNumber(config.hardParts.legEnv, DEFAULT_CONFIG.hardParts.legEnv, 0, 0.7);
        config.hardParts.tongueRoughness = this._clampNumber(config.hardParts.tongueRoughness, DEFAULT_CONFIG.hardParts.tongueRoughness, 0.2, 1);
        config.hardParts.tongueSpecular = this._clampNumber(config.hardParts.tongueSpecular, DEFAULT_CONFIG.hardParts.tongueSpecular, 0, 1);
        config.hardParts.tongueEnv = this._clampNumber(config.hardParts.tongueEnv, DEFAULT_CONFIG.hardParts.tongueEnv, 0, 1);
        config.hardParts.debugMap = this._normalizeHardPartDebugMap(config.hardParts.debugMap);
    }

    private _normalizePreset(value: unknown): BirdDetailPreset {
        return value === "source" || value === "balanced" || value === "quality" || value === "custom"
            ? value
            : DEFAULT_CONFIG.preset;
    }

    private _normalizeFeatherDebugMap(value: unknown): BirdFeatherDebugMap {
        return value === "normal" || value === "gloss" || value === "alpha" || value === "env" || value === "bump" || value === "subsur" || value === "off"
            ? value
            : DEFAULT_CONFIG.feathers.debugMap;
    }

    private _normalizeHardPartDebugMap(value: unknown): BirdHardPartDebugMap {
        return value === "gloss" || value === "env" || value === "bump" || value === "off"
            ? value
            : DEFAULT_CONFIG.hardParts.debugMap;
    }

    private _copyDefaultConfig(): BirdPerformanceDetailsConfig {
        return {
            enabled: DEFAULT_CONFIG.enabled,
            preset: DEFAULT_CONFIG.preset,
            environment: { ...DEFAULT_CONFIG.environment },
            eyes: { ...DEFAULT_CONFIG.eyes },
            feathers: { ...DEFAULT_CONFIG.feathers },
            detailMaps: { ...DEFAULT_CONFIG.detailMaps },
            hardParts: { ...DEFAULT_CONFIG.hardParts },
        };
    }

    private _copyConfig(target: BirdPerformanceDetailsConfig, source: any) {
        if (!source || typeof source !== "object") return;
        if ("enabled" in source) target.enabled = source.enabled;
        if ("preset" in source) target.preset = source.preset;

        if (source.environment && typeof source.environment === "object") {
            Object.assign(target.environment, source.environment);
        }
        if (source.eyes && typeof source.eyes === "object") {
            Object.assign(target.eyes, source.eyes);
            if (!("eyeEnv" in source.eyes) && "intensity" in source.eyes) target.eyes.eyeEnv = source.eyes.intensity;
            if (!("lensEnv" in source.eyes) && "intensity" in source.eyes) target.eyes.lensEnv = source.eyes.intensity;
        }
        if (source.feathers && typeof source.feathers === "object") {
            Object.assign(target.feathers, source.feathers);
        }
        if (source.detailMaps && typeof source.detailMaps === "object") {
            Object.assign(target.detailMaps, source.detailMaps);
        }
        if (source.hardParts && typeof source.hardParts === "object") {
            Object.assign(target.hardParts, source.hardParts);
        }
    }

    private _clampNumber(value: unknown, fallback: number, min: number, max: number) {
        const next = Number(value);
        if (!Number.isFinite(next)) return fallback;
        return Math.max(min, Math.min(max, next));
    }
}
