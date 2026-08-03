import * as THREE from "three";
import { FolderApi } from "tweakpane";

import options from "../../options";
import { BirdPerformanceDetails } from "../../Components/Characters/Bird/BirdPerformanceDetails";
import { HeroLabAssetProfile } from "./HeroLabConfig";
import {
    getJellyfishRuntimeMaterialDetailsConfig,
    getWhaleRuntimeMaterialDetailsConfig,
} from "../../Components/AssetProfiles/RuntimeAssetDefaults";
import { getSunFlyCharacterStorageKey } from "../../RuntimeConfig/SunFlyStorageKeys";
import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, registerTweakpaneProjectSaveOwner } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { HeroLabCheetahMaterialDetails } from "./HeroLabCheetahMaterialDetails";

type DetailPreset = "source" | "balanced" | "quality" | "custom";
type JellyfishLookPreset = "asset" | "moon_blue" | "purple_blue" | "sea_nettle_warm" | "custom";
type JellyfishLookDebugMode = "production" | "rim" | "ridge" | "sparkle" | "overdrive";

export type HeroLabMaterialDetailsRuntime = {
    profile: string;
    mode: string;
    targets: number;
    materials: number;
    maps: number;
    uv0_meshes: number;
    uv1_meshes: number;
    uv2_meshes: number;
    shader_key: string;
    overlays: number;
    warning: string;
};

export interface HeroLabMaterialDetails {
    readonly runtime: HeroLabMaterialDetailsRuntime;
    setRenderer?(renderer: THREE.WebGLRenderer | null): void;
    setAfterRefresh?(callback: (() => void) | null): void;
    initGUI(parentFolder: FolderApi): void;
    attach(asset: HeroLabAssetProfile, object: any): void;
    detach(): void;
    dispose(): void;
    refresh(save?: boolean): void;
    update?(delta: number, elapsed: number): void;
    makePatch(): unknown;
}

type MaterialTarget<Layer extends string> = {
    mesh: THREE.Mesh;
    layer: Layer;
    originalMaterial: THREE.Material | THREE.Material[];
    originalRenderOrder: number;
    originalVisible: boolean;
    overlay?: THREE.Object3D | null;
};

type WhaleLayer = "body" | "eyes" | "tongue" | "baleen";
type JellyfishLayer = "skin_in" | "skin_out" | "heart" | "appendage" | "shell";
type JellyfishShaderMotionConfig = {
    enabled: boolean;
    speed: number;
    glowMin: number;
    glowMax: number;
    ridgeMin: number;
    ridgeMax: number;
    sparkleMin: number;
    sparkleMax: number;
    chromaticMin: number;
    chromaticMax: number;
};

export function createHeroLabMaterialDetails(asset: HeroLabAssetProfile): HeroLabMaterialDetails {
    if (asset.id === "bird") return new BirdHeroLabMaterialDetails();
    if (asset.id === "whale") return new WhaleHeroLabMaterialDetails();
    if (asset.id === "cheetah") return new HeroLabCheetahMaterialDetails();
    if (/jellyfish/.test(asset.id)) return new JellyfishHeroLabMaterialDetails();
    return new SourceHeroLabMaterialDetails();
}

export function createHeroLabMaterialDetailsRuntime(): HeroLabMaterialDetailsRuntime {
    return {
        profile: "source",
        mode: "source",
        targets: 0,
        materials: 0,
        maps: 0,
        uv0_meshes: 0,
        uv1_meshes: 0,
        uv2_meshes: 0,
        shader_key: "",
        overlays: 0,
        warning: "",
    };
}

class SourceHeroLabMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime = createHeroLabMaterialDetailsRuntime();

    initGUI(parentFolder: FolderApi) {
        const folder = parentFolder.addFolder({
            title: "Source Materials",
            expanded: false,
        });
        addConfigDescriptionList({
            folder,
            expanded: true,
            model: this.runtime,
            monitors: materialRuntimeMonitors(),
            items: [
                {
                    name: "source",
                    desc: "У выбранного asset нет отдельного production material-details профиля; лаборатория показывает authored glTF без runtime-патча.",
                },
            ],
        });
    }

    attach(_asset: HeroLabAssetProfile, object: any) {
        const scene = (object?.scene ?? object) as THREE.Object3D | null;
        syncUvRuntime(scene, this.runtime);
        this.runtime.profile = "source";
        this.runtime.mode = "source";
    }

    detach() {
        this.runtime.profile = "source";
        this.runtime.mode = "source";
    }

    dispose() {
        this.detach();
    }

    refresh() {
        // Source profile has no runtime materials.
    }

    makePatch() {
        return {
            profile: "source",
        };
    }
}

class BirdHeroLabMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime = createHeroLabMaterialDetailsRuntime();
    private readonly _details = new BirdPerformanceDetails();
    private _object: any = null;
    private _afterRefresh: (() => void) | null = null;

    setRenderer(renderer: THREE.WebGLRenderer | null) {
        this._details.setRenderer(renderer);
    }

    setAfterRefresh(callback: (() => void) | null) {
        this._afterRefresh = callback;
    }

    initGUI(parentFolder: FolderApi) {
        const folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: () => getSunFlyCharacterStorageKey(
                options.getCharacterConfigId("bird"),
                "bird_performance_details_config",
            ),
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this.runtime,
            monitors: materialRuntimeMonitors(),
            items: [
                {
                    name: "bird production",
                    desc: "Птица использует тот же Bird Performance Details, что и Sunfly: HDR, глаза, перья, UV1 bump, UV2 subsurface и hard parts.",
                },
                {
                    name: "UV channels",
                    desc: "UV-переключатели остаются внутри Feathers/Detail Maps; это не лабораторный draft, а authored UV1/UV2 птицы.",
                },
            ],
        });
        this._details.initGUI(folder);
    }

    attach(_asset: HeroLabAssetProfile, object: any) {
        this.detach();
        this._object = object;
        this._details.loadConfigFromOptions();
        this._details.attach(object);
        this._syncRuntime(object);
    }

    detach() {
        this._details.detach();
        this._object = null;
        this.runtime.profile = "bird";
        this.runtime.mode = "detached";
    }

    dispose() {
        this._details.dispose();
        this._object = null;
    }

    refresh(save = true) {
        this._details.refresh(save);
        this._syncRuntime(this._object);
        this._afterRefresh?.();
    }

    makePatch() {
        return {
            profile: "bird",
            productionDetails: this._details.config,
        };
    }

    private _syncRuntime(object: any) {
        const scene = (object?.scene ?? object) as THREE.Object3D | null;
        syncUvRuntime(scene, this.runtime);
        this.runtime.profile = "bird";
        this.runtime.mode = this._details.debug.mode;
        this.runtime.targets = Number(this._details.debug.materials || 0);
        this.runtime.materials = Number(this._details.debug.materials || 0);
        this.runtime.maps = Number(this._details.debug.normal_maps || 0)
            + Number(this._details.debug.gloss_maps || 0)
            + Number(this._details.debug.alpha_maps || 0)
            + Number(this._details.debug.bump_maps || 0)
            + Number(this._details.debug.subsur_maps || 0);
        this.runtime.warning = this._details.debug.attached ? "" : "bird details not attached";
    }
}

type WhaleMaterialDetailsConfig = {
    enabled: boolean;
    preset: DetailPreset;
    body: {
        enabled: boolean;
        roughness: number;
        specular: number;
        env: number;
        normalScale: number;
    };
    eyes: {
        enabled: boolean;
        tint: boolean;
        roughness: number;
        specular: number;
        env: number;
        clearcoat: number;
        clearcoatRoughness: number;
        color: string;
    };
    mouth: {
        enabled: boolean;
        tongue: boolean;
        baleen: boolean;
        tongueTint: boolean;
        baleenTint: boolean;
        tongueColor: string;
        baleenColor: string;
        tongueRoughness: number;
        tongueSpecular: number;
        tongueEnv: number;
        baleenRoughness: number;
        baleenSpecular: number;
        baleenEnv: number;
        baleenAlphaTest: number;
        baleenDoubleSide: boolean;
    };
};

const WHALE_STORAGE_KEY = "hero_lab_whale_material_details_config";
const WHALE_DEFAULT_CONFIG = getWhaleRuntimeMaterialDetailsConfig() as WhaleMaterialDetailsConfig;

class WhaleHeroLabMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime = createHeroLabMaterialDetailsRuntime();
    readonly config: WhaleMaterialDetailsConfig;
    private _folder: FolderApi | null = null;
    private _object: any = null;
    private _targets: MaterialTarget<WhaleLayer>[] = [];
    private readonly _runtimeMaterials = new Set<THREE.Material>();
    private _afterRefresh: (() => void) | null = null;

    constructor() {
        this.config = normalizeWhaleConfig(options.Read(WHALE_STORAGE_KEY, cloneConfig(WHALE_DEFAULT_CONFIG), true));
    }

    setAfterRefresh(callback: (() => void) | null) {
        this._afterRefresh = callback;
    }

    initGUI(parentFolder: FolderApi) {
        this._folder?.dispose?.();
        const folder = this._folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: () => getSunFlyCharacterStorageKey(
                options.getCharacterConfigId("whale"),
                WHALE_STORAGE_KEY,
            ),
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => cloneConfig(WHALE_DEFAULT_CONFIG) as unknown as Record<string, any>,
            tooltip: "Reset whale Character Materials to defaults",
            onReset: () => {
                this.refresh(true);
                refreshTweakpaneFolder(this._folder);
            },
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this.runtime,
            monitors: materialRuntimeMonitors(),
            items: [
                {
                    name: "whale targets",
                    desc: "Профиль разделяет whale_body, whale_eyeballs, whale_tongue и whale_baleen. UV2-блок киту не нужен: у модели только authored UV0.",
                },
                {
                    name: "eyes / mouth",
                    desc: "Глаза получают отдельный clearcoat/specular, язык и baleen настраиваются отдельно от тела, без глобального depth-write патча.",
                },
            ],
        });

        const onPreset = (ev: any) => {
            this._applyPreset(`${ev?.value || this.config.preset}` as DetailPreset);
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };
        const onChange = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const resetGroup = () => {
            this.config.preset = "custom";
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };

        folder.addInput(this.config, "preset", {
            label: "preset",
            options: detailPresetOptions(),
        }).on("change", onPreset);
        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", onChange);
        addConfigEnableBinding({ folder, model: this.config as unknown as Record<string, any>, key: "enabled", onChange, tooltip: "Material Details" });

        const body = folder.addFolder({ title: "Body", expanded: true });
        addConfigResetButton({
            folder: body,
            target: this.config.body,
            getDefaults: () => cloneConfig(WHALE_DEFAULT_CONFIG.body),
            tooltip: "Reset whale body defaults",
            onReset: resetGroup,
        });
        addConfigDescriptionList({
            folder: body,
            expanded: false,
            items: [
                {
                    name: "enabled",
                    desc: "Если выключить Body, лаборатория вернет authored material из glTF без runtime-патча.",
                },
                {
                    name: "normal",
                    desc: "Множитель существующей normal map тела. Текстура тела сохраняется, меняется только реакция на свет.",
                },
            ],
        });
        body.addInput(this.config.body, "enabled", { label: "body" }).on("change", onChange);
        addConfigEnableBinding({ folder: body, model: this.config.body, key: "enabled", onChange, tooltip: "Whale Body" });
        body.addInput(this.config.body, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "env", { label: "env", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "normalScale", { label: "normal", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);

        const eyes = folder.addFolder({ title: "Eyes", expanded: true });
        addConfigResetButton({
            folder: eyes,
            target: this.config.eyes,
            getDefaults: () => cloneConfig(WHALE_DEFAULT_CONFIG.eyes),
            tooltip: "Reset whale eyes defaults",
            onReset: resetGroup,
        });
        addConfigDescriptionList({
            folder: eyes,
            expanded: false,
            items: [
                {
                    name: "eyes",
                    desc: "Выключено = полностью authored eye material из модели. Включено = сохраняет iris texture и добавляет clearcoat/specular.",
                },
                {
                    name: "tint",
                    desc: "Tint специально отдельный: по умолчанию выключен, чтобы цвет не забивал радужку и source texture.",
                },
            ],
        });
        eyes.addInput(this.config.eyes, "enabled", { label: "eyes" }).on("change", onChange);
        addConfigEnableBinding({ folder: eyes, model: this.config.eyes, key: "enabled", onChange, tooltip: "Whale Eyes" });
        eyes.addInput(this.config.eyes, "tint", { label: "tint" }).on("change", onChange);
        eyes.addInput(this.config.eyes, "color", { label: "color" }).on("change", onChange);
        eyes.addInput(this.config.eyes, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        eyes.addInput(this.config.eyes, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        eyes.addInput(this.config.eyes, "env", { label: "env", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
        eyes.addInput(this.config.eyes, "clearcoat", { label: "coat", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        eyes.addInput(this.config.eyes, "clearcoatRoughness", { label: "coat rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);

        const mouth = folder.addFolder({ title: "Mouth / Baleen", expanded: true });
        addConfigResetButton({
            folder: mouth,
            target: this.config.mouth,
            getDefaults: () => cloneConfig(WHALE_DEFAULT_CONFIG.mouth),
            tooltip: "Reset whale mouth defaults",
            onReset: resetGroup,
        });
        addConfigDescriptionList({
            folder: mouth,
            expanded: false,
            items: [
                {
                    name: "mouth",
                    desc: "Главный выключатель для внутренних материалов рта. Если выключить, язык/mouth/baleen возвращаются к authored glTF.",
                },
                {
                    name: "baleen / ballen",
                    desc: "Baleen/BallenSide - тонкие пластины во рту кита, похожие на зубчатую бахрому. Double side нужен, чтобы тонкие cards были видны с обеих сторон.",
                },
                {
                    name: "tint",
                    desc: "Цвет языка и baleen применяется только при включенном tint, иначе сохраняется source texture/color.",
                },
            ],
        });
        mouth.addInput(this.config.mouth, "enabled", { label: "mouth" }).on("change", onChange);
        addConfigEnableBinding({ folder: mouth, model: this.config.mouth, key: "enabled", onChange, tooltip: "Whale Mouth" });
        mouth.addInput(this.config.mouth, "tongue", { label: "tongue" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleen", { label: "baleen" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "tongueTint", { label: "tongue tint" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "tongueColor", { label: "tongue color" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "tongueRoughness", { label: "tongue rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "tongueSpecular", { label: "tongue spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "tongueEnv", { label: "tongue env", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenTint", { label: "baleen tint" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenColor", { label: "baleen color" }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenRoughness", { label: "baleen rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenSpecular", { label: "baleen spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenEnv", { label: "baleen env", min: 0, max: 2.5, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenAlphaTest", { label: "baleen cutout", min: 0, max: 0.8, step: 0.01 }).on("change", onChange);
        mouth.addInput(this.config.mouth, "baleenDoubleSide", { label: "baleen side" }).on("change", onChange);
    }

    attach(_asset: HeroLabAssetProfile, object: any) {
        this.detach();
        this._object = object;
        const scene = (object?.scene ?? object) as THREE.Object3D | null;
        scene?.traverse((child: any) => {
            if (!child?.isMesh || !child.material) return;
            const layer = resolveWhaleLayer(child);
            this._targets.push({
                mesh: child as THREE.Mesh,
                layer,
                originalMaterial: child.material,
                originalRenderOrder: child.renderOrder,
                originalVisible: child.visible,
            });
        });
        this.refresh(false);
    }

    detach() {
        this._restoreTargets();
        this._targets = [];
        this._disposeRuntimeMaterials();
        this._object = null;
        this._syncRuntime("detached");
    }

    dispose() {
        this.detach();
        this._folder?.dispose?.();
        this._folder = null;
    }

    refresh(save = true) {
        normalizeWhaleConfig(this.config);
        this._restoreTargets();
        this._disposeRuntimeMaterials();

        if (!this._targets.length || !this.config.enabled || this.config.preset === "source") {
            this._syncRuntime(!this._targets.length ? "missing" : "source");
            if (save) this._save();
            return;
        }

        this._targets.forEach((target) => {
            if (!this._shouldPatchLayer(target.layer)) return;
            const originalList = materialList(target.originalMaterial);
            const runtimeList = originalList.map((material) => this._createMaterial(material, target.layer));
            target.mesh.material = Array.isArray(target.originalMaterial) ? runtimeList : runtimeList[0];
            target.mesh.renderOrder = target.layer === "eyes" ? 4 : target.originalRenderOrder;
            runtimeList.forEach((material) => this._runtimeMaterials.add(material));
        });

        this._syncRuntime(this.config.preset);
        if (save) this._save();
        this._afterRefresh?.();
    }

    makePatch() {
        return {
            profile: "whale",
            details: this.config,
            targets: this.runtime.targets,
        };
    }

    private _shouldPatchLayer(layer: WhaleLayer) {
        if (layer === "body") return this.config.body.enabled;
        if (layer === "eyes") return this.config.eyes.enabled;
        if (layer === "tongue") return this.config.mouth.enabled && this.config.mouth.tongue;
        if (layer === "baleen") return this.config.mouth.enabled && this.config.mouth.baleen;
        return true;
    }

    private _createMaterial(source: THREE.Material, layer: WhaleLayer) {
        const src = source as any;
        const material = clonePhysicalMaterial(source, {
            name: source.name || `whale_${layer}`,
            side: layer === "baleen" && this.config.mouth.baleenDoubleSide ? THREE.DoubleSide : source.side ?? THREE.FrontSide,
            transparent: false,
            opacity: 1,
            alphaTest: layer === "baleen" ? this.config.mouth.baleenAlphaTest : 0,
            depthWrite: true,
        });
        const mat = material as any;
        mat.metalness = 0;
        mat.normalScale = src.normalScale?.clone?.() ?? new THREE.Vector2(1, 1);

        if (layer === "eyes") {
            if (this.config.eyes.tint) material.color.set(this.config.eyes.color);
            mat.roughness = this.config.eyes.roughness;
            mat.specularIntensity = this.config.eyes.specular;
            mat.envMapIntensity = this.config.eyes.env;
            mat.clearcoat = this.config.eyes.clearcoat;
            mat.clearcoatRoughness = this.config.eyes.clearcoatRoughness;
            mat.transparent = false;
            mat.opacity = 1;
            mat.alphaTest = 0;
            mat.depthWrite = true;
        } else if (layer === "tongue") {
            if (this.config.mouth.tongueTint) material.color.set(this.config.mouth.tongueColor);
            mat.roughness = this.config.mouth.tongueRoughness;
            mat.specularIntensity = this.config.mouth.tongueSpecular;
            mat.envMapIntensity = this.config.mouth.tongueEnv;
            mat.clearcoat = 0.28;
            mat.clearcoatRoughness = 0.16;
        } else if (layer === "baleen") {
            if (this.config.mouth.baleenTint) material.color.set(this.config.mouth.baleenColor);
            mat.roughness = this.config.mouth.baleenRoughness;
            mat.specularIntensity = this.config.mouth.baleenSpecular;
            mat.envMapIntensity = this.config.mouth.baleenEnv;
            mat.clearcoat = 0.14;
            mat.clearcoatRoughness = 0.24;
        } else {
            mat.roughness = this.config.body.roughness;
            mat.specularIntensity = this.config.body.specular;
            mat.envMapIntensity = this.config.body.env;
            if (mat.normalScale?.setScalar) mat.normalScale.setScalar(this.config.body.normalScale);
            mat.clearcoat = 0.18;
            mat.clearcoatRoughness = 0.22;
        }

        markProfileMaterial(material);
        return material;
    }

    private _applyPreset(preset: DetailPreset) {
        this.config.preset = preset;
        if (preset === "source" || preset === "custom") return;
        const next = cloneConfig(WHALE_DEFAULT_CONFIG);
        next.enabled = this.config.enabled;
        next.preset = preset;
        if (preset === "balanced") {
            next.body.roughness = 0.58;
            next.body.specular = 0.5;
            next.body.env = 0.55;
            next.body.normalScale = 0.72;
            next.eyes.specular = 1.0;
            next.eyes.env = 1.1;
            next.mouth.tongueSpecular = 0.55;
            next.mouth.baleenAlphaTest = 0.28;
        }
        assignConfigInPlace(this.config, next);
    }

    private _restoreTargets() {
        this._targets.forEach((target) => {
            target.mesh.material = target.originalMaterial;
            target.mesh.renderOrder = target.originalRenderOrder;
            target.mesh.visible = target.originalVisible;
        });
    }

    private _disposeRuntimeMaterials() {
        this._runtimeMaterials.forEach((material) => material.dispose());
        this._runtimeMaterials.clear();
    }

    private _syncRuntime(mode: string) {
        syncUvRuntime((this._object?.scene ?? this._object) as THREE.Object3D | null, this.runtime);
        this.runtime.profile = "whale";
        this.runtime.mode = mode;
        this.runtime.targets = this._targets.length;
        this.runtime.materials = countTargetMaterials(this._targets);
        this.runtime.maps = countTextureMaps(this._targets);
        this.runtime.warning = this._targets.length ? "" : "whale targets missing";
    }

    private _save() {
        options.Set(WHALE_STORAGE_KEY, this.config);
    }
}

type JellyfishMaterialDetailsConfig = {
    enabled: boolean;
    preset: DetailPreset;
    look: {
        preset: JellyfishLookPreset;
        rimColor: string;
        innerColor: string;
        sparkleColor: string;
        effectStrength: number;
        innerGlow: number;
        ridgeGlow: number;
        chromatic: number;
        alphaEdge: number;
        lightResponse: number;
        rimSharpness: number;
        iridescence: number;
        debugMode: JellyfishLookDebugMode;
    };
    motion: JellyfishShaderMotionConfig;
    glass: {
        enabled: boolean;
        opacity: number;
        alphaTest: number;
        depthWrite: boolean;
        transmission: number;
        thickness: number;
        ior: number;
        roughness: number;
        specular: number;
        clearcoat: number;
        normalScale: number;
        emissive: number;
        rim: number;
        sparkle: number;
    };
    shell: {
        insideOpacity: number;
        outsideOpacity: number;
        insideBackSide: boolean;
        outsideFrontSide: boolean;
    };
    heart: {
        opacity: number;
        roughness: number;
        specular: number;
        emissive: number;
    };
    appendage: {
        opacity: number;
        roughness: number;
        specular: number;
        forceSinglePass: boolean;
    };
    sorting: {
        enabled: boolean;
        baseOrder: number;
    };
};

type JellyfishShaderPatchConfig = {
    layer: JellyfishLayer;
    rim: number;
    sparkle: number;
    specular: number;
    fakeTransmission: number;
    rimWidth: number;
    wetEdge: number;
    rimColor: string;
    innerColor: string;
    sparkleColor: string;
    effectStrength: number;
    innerGlow: number;
    ridgeGlow: number;
    chromatic: number;
    alphaEdge: number;
    lightResponse: number;
    rimSharpness: number;
    iridescence: number;
    debugMode: JellyfishLookDebugMode;
    motion: JellyfishShaderMotionConfig;
};

const JELLYFISH_STORAGE_KEY = "hero_lab_jellyfish_material_details_config";
const JELLYFISH_DEFAULT_CONFIG = getJellyfishRuntimeMaterialDetailsConfig("moon_jellyfish") as JellyfishMaterialDetailsConfig;

const JELLYFISH_BUMP_TEXTURES: Record<string, string> = {
    purple_jellyfish: "assets/sun_fly/06- Purple.Striped.Jellyfish/12158ab34d1c4a03ab04fcebec3a2be2_A_Purple_Striped_Jellyfish_bump.png",
    moon_jellyfish: "assets/sun_fly/07- Moon.Jellyfish/942bae4eca2f45a396f41af96e8329e4_A_Moon_Jellyfish_bump.png",
};

const JELLYFISH_REFERENCE_PRESETS: Record<Exclude<JellyfishLookPreset, "asset" | "custom">, any> = {
    moon_blue: {
        look: {
            preset: "moon_blue",
            rimColor: "#c7f4ff",
            innerColor: "#126adf",
            sparkleColor: "#ffffff",
            effectStrength: 3.2,
            innerGlow: 1.55,
            ridgeGlow: 2.25,
            chromatic: 0.34,
            alphaEdge: 0.28,
            lightResponse: 1.85,
            rimSharpness: 0.58,
            iridescence: 0.88,
            debugMode: "production",
        },
        glass: {
            opacity: 0.68,
            alphaTest: 0,
            depthWrite: false,
            transmission: 0.7,
            thickness: 0.58,
            roughness: 0.24,
            specular: 1.05,
            clearcoat: 0.82,
            normalScale: 0.08,
            emissive: 1.35,
            rim: 3.2,
            sparkle: 1.15,
        },
        shell: {
            insideOpacity: 0.48,
            outsideOpacity: 0.72,
        },
        heart: {
            opacity: 0.72,
            emissive: 0.12,
        },
        appendage: {
            opacity: 0.42,
            specular: 0.7,
        },
    },
    purple_blue: {
        look: {
            preset: "purple_blue",
            rimColor: "#8bddff",
            innerColor: "#253fc4",
            sparkleColor: "#e7f7ff",
            effectStrength: 2.35,
            innerGlow: 1.1,
            ridgeGlow: 1.45,
            chromatic: 0.18,
            alphaEdge: 0.2,
            lightResponse: 1.3,
            rimSharpness: 0.72,
            iridescence: 0.62,
            debugMode: "production",
        },
        glass: {
            opacity: 0.64,
            alphaTest: 0,
            depthWrite: false,
            transmission: 0.52,
            thickness: 0.38,
            roughness: 0.34,
            specular: 0.82,
            clearcoat: 0.64,
            normalScale: 0.095,
            emissive: 0.82,
            rim: 2.15,
            sparkle: 0.72,
        },
        shell: {
            insideOpacity: 0.46,
            outsideOpacity: 0.66,
        },
        heart: {
            opacity: 0.86,
            emissive: 0.16,
        },
        appendage: {
            opacity: 0.5,
            specular: 0.62,
        },
    },
    sea_nettle_warm: {
        look: {
            preset: "sea_nettle_warm",
            rimColor: "#ffe3a6",
            innerColor: "#ff8f2c",
            sparkleColor: "#fff8de",
            effectStrength: 2.7,
            innerGlow: 1.35,
            ridgeGlow: 1.8,
            chromatic: 0.12,
            alphaEdge: 0.22,
            lightResponse: 1.55,
            rimSharpness: 0.64,
            iridescence: 0.48,
            debugMode: "production",
        },
        glass: {
            opacity: 0.62,
            alphaTest: 0,
            depthWrite: false,
            transmission: 0.46,
            thickness: 0.42,
            roughness: 0.3,
            specular: 0.88,
            clearcoat: 0.7,
            normalScale: 0.075,
            emissive: 1.05,
            rim: 2.65,
            sparkle: 0.86,
        },
        shell: {
            insideOpacity: 0.46,
            outsideOpacity: 0.68,
        },
        heart: {
            opacity: 0.78,
            emissive: 0.22,
        },
        appendage: {
            opacity: 0.44,
            specular: 0.68,
        },
    },
};

class JellyfishHeroLabMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime = createHeroLabMaterialDetailsRuntime();
    readonly config: JellyfishMaterialDetailsConfig;
    private _folder: FolderApi | null = null;
    private _object: any = null;
    private _assetId = "";
    private _targets: MaterialTarget<JellyfishLayer>[] = [];
    private readonly _runtimeMaterials = new Set<THREE.Material>();
    private readonly _runtimeTextures = new Set<THREE.Texture>();
    private _bumpTexture: THREE.Texture | null = null;
    private _renderer: THREE.WebGLRenderer | null = null;
    private _afterRefresh: (() => void) | null = null;

    constructor() {
        this.config = normalizeJellyfishConfig(options.Read(JELLYFISH_STORAGE_KEY, cloneConfig(JELLYFISH_DEFAULT_CONFIG), true));
    }

    private _defaultConfigForAsset(assetId = this._assetId) {
        return normalizeJellyfishConfig(getJellyfishRuntimeMaterialDetailsConfig(assetId) as JellyfishMaterialDetailsConfig);
    }

    setRenderer(renderer: THREE.WebGLRenderer | null) {
        this._renderer = renderer;
    }

    setAfterRefresh(callback: (() => void) | null) {
        this._afterRefresh = callback;
    }

    initGUI(parentFolder: FolderApi) {
        this._folder?.dispose?.();
        const folder = this._folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: () => getSunFlyCharacterStorageKey(
                this._assetId || options.getCharacterConfigId("purple_jellyfish"),
                JELLYFISH_STORAGE_KEY,
            ),
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => this._defaultConfigForAsset() as unknown as Record<string, any>,
            tooltip: "Reset jellyfish Character Materials to saved asset defaults",
            onReset: () => {
                this.refresh(true);
                refreshTweakpaneFolder(this._folder);
            },
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this.runtime,
            monitors: materialRuntimeMonitors(),
            items: [
                {
                    name: "jellyfish targets",
                    desc: "Медузы разделяются на skin_in, skin_out, heart и arms/tentacles. Прозрачность, side и renderOrder задаются по слоям, а не одной глобальной галкой.",
                },
                {
                    name: "glass / rim",
                    desc: "Glass-профиль легкий: authored diffuse/emissive/normal или отдельная bump-карта, плюс fake refraction/rim/sparkle shader pass без MeshPhysicalMaterial.",
                },
                {
                    name: "reference look",
                    desc: "Look presets меняют художественный слой: цвет края, внутреннее свечение, ridge glow и chromatic edge. Это дешевые uniforms, не физическое преломление.",
                },
                {
                    name: "debug mode",
                    desc: "debug=production показывает игровой слой. rim/ridge/sparkle/overdrive намеренно грубые: они нужны, чтобы сразу проверить, что shader patch реально применился к материалам.",
                },
            ],
        });

        const onPreset = (ev: any) => {
            this._applyPreset(`${ev?.value || this.config.preset}` as DetailPreset);
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };
        const onLookPreset = (ev: any) => {
            this._applyReferencePreset(`${ev?.value || this.config.look.preset}` as JellyfishLookPreset, true);
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };
        const onChange = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const onLookChange = () => {
            this.config.preset = "custom";
            this.config.look.preset = "custom";
            this._commitLiveConfig(true);
        };
        const onDebugModeChange = () => {
            this.config.preset = "custom";
            this.config.look.preset = "custom";
            this.refresh(true);
        };
        const onMotionChange = () => {
            this.config.preset = "custom";
            this.config.look.preset = "custom";
            this._commitLiveConfig(true);
        };
        const bindInput = (
            folderApi: FolderApi,
            target: Record<string, any>,
            key: string,
            params: Record<string, any>,
            afterChange: () => void,
        ) => {
            return folderApi.addInput(target, key, params).on("change", (ev: any) => {
                target[key] = readTweakpaneChangeValue(ev, target[key]);
                afterChange();
            });
        };
        const resetGroup = () => {
            this.config.preset = "custom";
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };
        const resetLookGroup = () => {
            this.config.preset = "custom";
            this.refresh(true);
            refreshTweakpaneFolder(this._folder);
        };
        folder.addInput(this.config, "preset", {
            label: "preset",
            options: detailPresetOptions(),
        }).on("change", onPreset);
        bindInput(folder, this.config as unknown as Record<string, any>, "enabled", { label: "enabled" }, onChange);

        const look = folder.addFolder({ title: "Reference Look", expanded: true });
        addConfigResetButton({
            folder: look,
            target: this.config.look,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().look),
            tooltip: "Reset jellyfish look to saved asset defaults",
            onReset: resetLookGroup,
        });
        look.addInput(this.config.look, "preset", {
            label: "look",
            options: jellyfishLookPresetOptions(),
        }).on("change", onLookPreset);
        bindInput(look, this.config.look, "rimColor", { label: "rim color" }, onLookChange);
        bindInput(look, this.config.look, "innerColor", { label: "inner color" }, onLookChange);
        bindInput(look, this.config.look, "sparkleColor", { label: "sparkle color" }, onLookChange);
        bindInput(look, this.config.look, "effectStrength", { label: "effect", min: 0, max: 10, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "innerGlow", { label: "inner glow", min: 0, max: 8, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "ridgeGlow", { label: "ridge glow", min: 0, max: 8, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "lightResponse", { label: "light resp", min: 0, max: 6, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "rimSharpness", { label: "rim sharp", min: 0.1, max: 4, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "iridescence", { label: "iridescence", min: 0, max: 3, step: 0.01 }, onLookChange);
        bindInput(look, this.config.look, "chromatic", { label: "chromatic", min: 0, max: 2, step: 0.005 }, onLookChange);
        bindInput(look, this.config.look, "alphaEdge", { label: "edge alpha", min: 0, max: 1, step: 0.005 }, onLookChange);
        addJellyfishDebugModeSelect(look, this.config, onDebugModeChange);

        const motion = look.addFolder({ title: "Shader Motion", expanded: false });
        addConfigResetButton({
            folder: motion,
            target: this.config.motion as unknown as Record<string, any>,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().motion) as unknown as Record<string, any>,
            tooltip: "Reset jellyfish shader motion ranges",
            onReset: () => {
                this.config.preset = "custom";
                this.config.look.preset = "custom";
                this._commitLiveConfig(true);
                refreshTweakpaneFolder(this._folder);
            },
        });
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "enabled", { label: "enabled" }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "speed", { label: "speed", min: 0, max: 5, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "glowMin", { label: "glow from", min: 0, max: 3, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "glowMax", { label: "glow to", min: 0, max: 3, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "ridgeMin", { label: "ridge from", min: 0, max: 3, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "ridgeMax", { label: "ridge to", min: 0, max: 3, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "sparkleMin", { label: "sparkle from", min: 0, max: 4, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "sparkleMax", { label: "sparkle to", min: 0, max: 4, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "chromaticMin", { label: "chroma from", min: 0, max: 3, step: 0.01 }, onMotionChange);
        bindInput(motion, this.config.motion as unknown as Record<string, any>, "chromaticMax", { label: "chroma to", min: 0, max: 3, step: 0.01 }, onMotionChange);

        const glass = folder.addFolder({ title: "Glass / Wet Rim", expanded: true });
        addConfigResetButton({
            folder: glass,
            target: this.config.glass,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().glass),
            tooltip: "Reset jellyfish glass defaults",
            onReset: resetGroup,
        });
        bindInput(glass, this.config.glass, "enabled", { label: "glass" }, onChange);
        bindInput(glass, this.config.glass, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "alphaTest", { label: "alpha_test", min: 0, max: 0.5, step: 0.005 }, onChange);
        bindInput(glass, this.config.glass, "depthWrite", { label: "depth_write" }, onChange);
        bindInput(glass, this.config.glass, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "clearcoat", { label: "coat", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "normalScale", { label: "bump", min: 0, max: 0.25, step: 0.001 }, onChange);
        bindInput(glass, this.config.glass, "emissive", { label: "emissive", min: 0, max: 6, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "rim", { label: "rim", min: 0, max: 8, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "sparkle", { label: "sparkle", min: 0, max: 8, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "transmission", { label: "fake trans", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(glass, this.config.glass, "thickness", { label: "rim width", min: 0, max: 1.5, step: 0.01 }, onChange);

        const shell = folder.addFolder({ title: "Shell Layers", expanded: false });
        addConfigResetButton({
            folder: shell,
            target: this.config.shell,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().shell),
            tooltip: "Reset jellyfish shell defaults",
            onReset: resetGroup,
        });
        bindInput(shell, this.config.shell, "insideOpacity", { label: "inside op", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(shell, this.config.shell, "outsideOpacity", { label: "outside op", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(shell, this.config.shell, "insideBackSide", { label: "inside back" }, onChange);
        bindInput(shell, this.config.shell, "outsideFrontSide", { label: "outside front" }, onChange);

        const heart = folder.addFolder({ title: "Heart", expanded: false });
        addConfigResetButton({
            folder: heart,
            target: this.config.heart,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().heart),
            tooltip: "Reset jellyfish heart defaults",
            onReset: resetGroup,
        });
        bindInput(heart, this.config.heart, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(heart, this.config.heart, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(heart, this.config.heart, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }, onChange);
        bindInput(heart, this.config.heart, "emissive", { label: "emissive", min: 0, max: 1, step: 0.01 }, onChange);

        const appendage = folder.addFolder({ title: "Arms / Tentacles", expanded: false });
        addConfigResetButton({
            folder: appendage,
            target: this.config.appendage,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().appendage),
            tooltip: "Reset jellyfish appendage defaults",
            onReset: resetGroup,
        });
        bindInput(appendage, this.config.appendage, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(appendage, this.config.appendage, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }, onChange);
        bindInput(appendage, this.config.appendage, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }, onChange);
        bindInput(appendage, this.config.appendage, "forceSinglePass", { label: "single" }, onChange);

        const sorting = folder.addFolder({ title: "Sorting / Depth", expanded: false });
        addConfigResetButton({
            folder: sorting,
            target: this.config.sorting,
            getDefaults: () => cloneConfig(this._defaultConfigForAsset().sorting),
            tooltip: "Reset jellyfish sorting defaults",
            onReset: resetGroup,
        });
        bindInput(sorting, this.config.sorting, "enabled", { label: "order" }, onChange);
        bindInput(sorting, this.config.sorting, "baseOrder", { label: "base", min: 0, max: 100, step: 1 }, onChange);
    }

    attach(asset: HeroLabAssetProfile, object: any) {
        this.detach();
        this._assetId = asset.id;
        this._object = object;
        const scene = (object?.scene ?? object) as THREE.Object3D | null;
        scene?.traverse((child: any) => {
            if (!child?.isMesh || !child.material) return;
            const layer = resolveJellyfishLayer(child);
            this._targets.push({
                mesh: child as THREE.Mesh,
                layer,
                originalMaterial: child.material,
                originalRenderOrder: child.renderOrder,
                originalVisible: child.visible,
            });
        });
        this._ensureBumpTexture();
        if (this.config.look.preset === "asset") {
            this._applyReferencePreset("asset", true);
        }
        this.refresh(false);
    }

    detach() {
        this._restoreTargets();
        this._targets = [];
        this._disposeRuntimeMaterials();
        this._disposeRuntimeTextures();
        this._bumpTexture = null;
        this._object = null;
        this._assetId = "";
        this._syncRuntime("detached");
    }

    dispose() {
        this.detach();
        this._folder?.dispose?.();
        this._folder = null;
    }

    refresh(save = true) {
        normalizeJellyfishConfig(this.config);
        this._restoreTargets();
        this._disposeRuntimeMaterials();

        if (!this._targets.length || !this.config.enabled || this.config.preset === "source") {
            this._syncRuntime(!this._targets.length ? "missing" : "source");
            if (save) this._save();
            this._afterRefresh?.();
            return;
        }

        this._ensureBumpTexture();
        this._targets.forEach((target) => {
            const originalList = materialList(target.originalMaterial);
            const runtimeList = originalList.map((material) => this._createMaterial(material, target.layer));
            target.mesh.material = Array.isArray(target.originalMaterial) ? runtimeList : runtimeList[0];
            if (this.config.sorting.enabled) {
                target.mesh.renderOrder = this.config.sorting.baseOrder + jellyfishLayerOrder(target.layer);
            }
            runtimeList.forEach((material) => this._runtimeMaterials.add(material));
            this._attachDebugOverlay(target);
        });

        this._syncRuntime(this.config.preset);
        if (save) this._save();
        this._afterRefresh?.();
    }

    update(_delta: number, elapsed: number) {
        this._syncOverlaysToTargets();
        this._runtimeMaterials.forEach((material) => {
            const userData = (material as any).userData;
            userData?.heroLabJellyUpdateUniforms?.(elapsed, this.config);
            if (userData?.heroLabJellyProductionOverlay) {
                updateJellyfishProductionOverlayMaterial(material, elapsed, this.config, userData.heroLabJellyOverlayLayer);
            } else if (userData?.heroLabReferenceOverlay) {
                updateJellyfishOverlayMaterial(material, elapsed, this.config);
            }
        });
    }

    makePatch() {
        return {
            profile: "jellyfish",
            assetId: this._assetId,
            details: this.config,
            targets: this.runtime.targets,
        };
    }

    private _createMaterial(source: THREE.Material, layer: JellyfishLayer) {
        const src = source as any;
        const opacity = this._opacityForLayer(layer);
        const side = this._sideForLayer(layer);
        const material = this.config.glass.enabled
            ? cloneStandardMaterial(source, {
                name: source.name || `jellyfish_${layer}`,
                side,
                transparent: true,
                opacity,
                alphaTest: this._alphaTestForLayer(layer),
                depthWrite: layer === "appendage" ? false : this.config.glass.depthWrite,
            })
            : (source.clone?.() ?? source) as THREE.Material;
        const mat = material as any;

        mat.transparent = true;
        mat.opacity = opacity;
        mat.alphaTest = this._alphaTestForLayer(layer);
        mat.depthWrite = layer === "appendage" ? false : this.config.glass.depthWrite;
        mat.depthTest = true;
        mat.side = side;
        mat.premultipliedAlpha = false;
        mat.dithering = true;
        mat.blending = THREE.NormalBlending;
        mat.forceSinglePass = layer === "appendage" ? this.config.appendage.forceSinglePass : false;
        const offset = jellyfishLayerPolygonOffset(layer);
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = offset.factor;
        mat.polygonOffsetUnits = offset.units;

        if (this.config.glass.enabled) {
            mat.roughness = layer === "heart" ? this.config.heart.roughness : layer === "appendage" ? this.config.appendage.roughness : this.config.glass.roughness;
            mat.metalness = 0;
            mat.specularIntensity = layer === "heart" ? this.config.heart.specular : layer === "appendage" ? this.config.appendage.specular : this.config.glass.specular;
            mat.envMapIntensity = layer === "heart" ? this.config.heart.specular * 0.35 : layer === "appendage" ? this.config.appendage.specular * 0.45 : this.config.glass.specular * 0.72;
            mat.emissive = src.emissive?.clone?.() ?? new THREE.Color(0x172844);
            mat.emissiveMap = src.emissiveMap ?? null;
            mat.emissiveIntensity = layer === "heart" ? this.config.heart.emissive : this.config.glass.emissive;
        }

        const fallbackBumpTexture = hasTextureImageData(this._bumpTexture) ? this._bumpTexture : null;
        const normalTexture = src.normalMap ?? src.bumpMap ?? fallbackBumpTexture;
        if (normalTexture && layer !== "heart") {
            mat.normalMap = src.normalMap ?? null;
            mat.bumpMap = src.normalMap ? null : normalTexture;
            mat.bumpScale = this.config.glass.normalScale;
            mat.normalScale = src.normalScale?.clone?.() ?? new THREE.Vector2(this.config.glass.normalScale, this.config.glass.normalScale);
            if (mat.normalScale?.setScalar) mat.normalScale.setScalar(this.config.glass.normalScale);
        }

        markProfileMaterial(material);
        patchJellyfishSurface(material, resolveJellyfishShaderPatchConfig(this.config, layer));
        material.needsUpdate = true;
        return material;
    }

    private _commitLiveConfig(save = true) {
        normalizeJellyfishConfig(this.config);
        this._syncRuntime(this.config.preset);
        if (save) this._save();
        this._afterRefresh?.();
    }

    private _applyPreset(preset: DetailPreset) {
        this.config.preset = preset;
        if (preset === "source" || preset === "custom") return;
        const next = this._defaultConfigForAsset();
        next.enabled = this.config.enabled;
        next.preset = preset;
        if (next.look.preset === "asset") {
            assignConfigInPlace(next, this._referencePresetConfig("asset"));
        }
        next.enabled = this.config.enabled;
        next.preset = preset;
        if (preset === "balanced") {
            next.look.effectStrength = 1.05;
            next.look.innerGlow *= 0.55;
            next.look.ridgeGlow *= 0.5;
            next.look.chromatic *= 0.35;
            next.look.alphaEdge *= 0.55;
            next.look.lightResponse *= 0.45;
            next.look.iridescence *= 0.35;
            next.glass.opacity = 0.66;
            next.glass.roughness = 0.42;
            next.glass.specular = 0.62;
            next.glass.emissive = 0.34;
            next.glass.rim = 0.36;
            next.glass.sparkle = 0.18;
            next.glass.transmission = 0.32;
            next.glass.thickness = 0.2;
            next.shell.insideOpacity = 0.55;
            next.shell.outsideOpacity = 0.68;
            next.appendage.opacity = 0.52;
        }
        assignConfigInPlace(this.config, next);
    }

    private _applyReferencePreset(preset: JellyfishLookPreset, includeMaterial: boolean) {
        if (preset === "custom") {
            this.config.preset = "custom";
            this.config.look.preset = "custom";
            return;
        }
        const next = this._referencePresetConfig(preset);
        if (!includeMaterial) {
            assignConfigInPlace(this.config.look, next.look);
            return;
        }
        assignConfigInPlace(this.config, next);
        this.config.look.preset = preset;
    }

    private _referencePresetConfig(preset: JellyfishLookPreset) {
        const resolvedPreset: Exclude<JellyfishLookPreset, "asset" | "custom"> =
            preset === "asset" || preset === "custom" ? jellyfishLookPresetForAsset(this._assetId) : preset;
        const base = this._defaultConfigForAsset();
        const bundle = JELLYFISH_REFERENCE_PRESETS[resolvedPreset];
        assignConfigInPlace(base, bundle || {});
        base.look.preset = preset;
        return base;
    }

    private _ensureBumpTexture() {
        if (this._bumpTexture || !this._assetId) return;
        const path = JELLYFISH_BUMP_TEXTURES[this._assetId];
        if (!path) return;
        const configure = (texture: THREE.Texture) => {
            texture.name = `hero_lab_${this._assetId}_bump`;
            texture.colorSpace = THREE.NoColorSpace;
            texture.flipY = false;
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = Math.max(1, Math.min(8, this._renderer?.capabilities?.getMaxAnisotropy?.() ?? 1));
        };
        const texture = new THREE.TextureLoader().load(path, (loadedTexture) => {
            configure(loadedTexture);
            if (hasTextureImageData(loadedTexture)) loadedTexture.needsUpdate = true;
            if (this._object) this.refresh(false);
        });
        configure(texture);
        this._bumpTexture = texture;
        this._runtimeTextures.add(texture);
    }

    private _opacityForLayer(layer: JellyfishLayer) {
        if (layer === "skin_in") return this.config.shell.insideOpacity;
        if (layer === "skin_out" || layer === "shell") return this.config.shell.outsideOpacity;
        if (layer === "heart") return this.config.heart.opacity;
        if (layer === "appendage") return this.config.appendage.opacity;
        return this.config.glass.opacity;
    }

    private _sideForLayer(layer: JellyfishLayer) {
        if (layer === "skin_in") return this.config.shell.insideBackSide ? THREE.BackSide : THREE.DoubleSide;
        if (layer === "skin_out") return this.config.shell.outsideFrontSide ? THREE.FrontSide : THREE.DoubleSide;
        if (layer === "appendage") return THREE.DoubleSide;
        return THREE.FrontSide;
    }

    private _alphaTestForLayer(layer: JellyfishLayer) {
        if (layer === "heart" || layer === "appendage") return 0;
        return this.config.glass.alphaTest * 0.5;
    }

    private _restoreTargets() {
        this._targets.forEach((target) => {
            this._removeDebugOverlay(target);
            target.mesh.material = target.originalMaterial;
            target.mesh.renderOrder = target.originalRenderOrder;
            target.mesh.visible = target.originalVisible;
        });
    }

    private _disposeRuntimeMaterials() {
        this._runtimeMaterials.forEach((material) => material.dispose());
        this._runtimeMaterials.clear();
    }

    private _disposeRuntimeTextures() {
        this._runtimeTextures.forEach((texture) => texture.dispose());
        this._runtimeTextures.clear();
    }

    private _syncRuntime(mode: string) {
        syncUvRuntime((this._object?.scene ?? this._object) as THREE.Object3D | null, this.runtime);
        this.runtime.profile = "jellyfish";
        this.runtime.mode = mode;
        this.runtime.targets = this._targets.length;
        this.runtime.materials = countTargetMaterials(this._targets);
        this.runtime.maps = countTextureMaps(this._targets) + (this._bumpTexture ? 1 : 0);
        this.runtime.shader_key = this._makeShaderKey();
        this.runtime.overlays = this._targets.reduce((count, target) => count + (target.overlay ? 1 : 0), 0);
        this.runtime.warning = this._targets.length ? "" : "jellyfish targets missing";
    }

    private _attachDebugOverlay(target: MaterialTarget<JellyfishLayer>) {
        this._removeDebugOverlay(target);
        if (target.layer === "heart") return;

        const sourceMesh = target.mesh as any;
        const material = this.config.look.debugMode === "production"
            ? createJellyfishProductionOverlayMaterial(this.config, target.layer, materialList(target.mesh.material)[0])
            : createJellyfishOverlayMaterial(this.config.look.debugMode, this.config, target.layer);
        const overlay = sourceMesh.isSkinnedMesh
            ? new THREE.SkinnedMesh(sourceMesh.geometry, material)
            : new THREE.Mesh(sourceMesh.geometry, material);

        overlay.name = `${target.mesh.name || "jellyfish"}_reference_overlay`;
        overlay.position.copy(target.mesh.position);
        overlay.quaternion.copy(target.mesh.quaternion);
        overlay.scale.copy(target.mesh.scale);
        overlay.renderOrder = target.mesh.renderOrder + 20;
        overlay.frustumCulled = target.mesh.frustumCulled;
        overlay.matrixAutoUpdate = target.mesh.matrixAutoUpdate;
        overlay.matrix.copy(target.mesh.matrix);
        overlay.visible = target.mesh.visible;
        (overlay as any).bindMode = sourceMesh.bindMode;
        if (sourceMesh.isSkinnedMesh && typeof (overlay as any).bind === "function") {
            (overlay as any).bind(sourceMesh.skeleton, sourceMesh.bindMatrix);
            (overlay as any).bindMatrixInverse?.copy?.(sourceMesh.bindMatrixInverse);
        }
        target.mesh.parent?.add(overlay);
        target.overlay = overlay;
        if (sourceMesh.morphTargetInfluences && (overlay as any).morphTargetInfluences) {
            (overlay as any).morphTargetInfluences = sourceMesh.morphTargetInfluences;
            (overlay as any).morphTargetDictionary = sourceMesh.morphTargetDictionary;
        }
        this._runtimeMaterials.add(material);
    }

    private _removeDebugOverlay(target: MaterialTarget<JellyfishLayer>) {
        if (!target.overlay) return;
        target.overlay.parent?.remove(target.overlay);
        target.overlay = null;
    }

    private _syncOverlaysToTargets() {
        this._targets.forEach((target) => {
            const overlay = target.overlay as any;
            if (!overlay) return;
            const source = target.mesh as any;
            overlay.position.copy(source.position);
            overlay.quaternion.copy(source.quaternion);
            overlay.scale.copy(source.scale);
            overlay.visible = source.visible;
            overlay.frustumCulled = source.frustumCulled;
            overlay.renderOrder = source.renderOrder + 20;
            overlay.matrixAutoUpdate = source.matrixAutoUpdate;
            if (!source.matrixAutoUpdate) {
                overlay.matrix.copy(source.matrix);
            } else {
                overlay.updateMatrix();
            }
            if (source.morphTargetInfluences && overlay.morphTargetInfluences !== source.morphTargetInfluences) {
                overlay.morphTargetInfluences = source.morphTargetInfluences;
                overlay.morphTargetDictionary = source.morphTargetDictionary;
            }
            if (source.isSkinnedMesh && overlay.isSkinnedMesh) {
                overlay.skeleton = source.skeleton;
                overlay.bindMode = source.bindMode;
                overlay.bindMatrix.copy(source.bindMatrix);
                overlay.bindMatrixInverse.copy(source.bindMatrixInverse);
            }
        });
    }

    private _makeShaderKey() {
        const look = this.config.look;
        const glass = this.config.glass;
        const motion = this.config.motion;
        return [
            look.debugMode,
            motion.enabled ? "motion" : "still",
            roundKey(motion.speed),
            look.rimColor,
            look.innerColor,
            look.sparkleColor,
            roundKey(look.effectStrength),
            roundKey(look.innerGlow),
            roundKey(look.ridgeGlow),
            roundKey(look.chromatic),
            roundKey(look.alphaEdge),
            roundKey(look.lightResponse),
            roundKey(look.rimSharpness),
            roundKey(look.iridescence),
            roundKey(glass.rim),
            roundKey(glass.sparkle),
            roundKey(glass.specular),
            roundKey(glass.transmission),
            roundKey(glass.thickness),
            roundKey(glass.clearcoat),
            roundKey(motion.glowMin),
            roundKey(motion.glowMax),
            roundKey(motion.ridgeMin),
            roundKey(motion.ridgeMax),
            roundKey(motion.sparkleMin),
            roundKey(motion.sparkleMax),
        ].join("|");
    }

    private _save() {
        options.Set(JELLYFISH_STORAGE_KEY, this.config);
    }
}

function resolveWhaleLayer(mesh: any): WhaleLayer {
    const name = `${mesh?.name || ""} ${mesh?.material?.name || ""}`.toLowerCase();
    if (name.includes("eyeball") || name.includes("eye")) return "eyes";
    if (name.includes("baleen") || name.includes("ballen") || name.includes("teeth") || name.includes("tooth")) return "baleen";
    if (name.includes("tongue") || name.includes("mouth") || name.includes("gum")) return "tongue";
    return "body";
}

function resolveJellyfishLayer(mesh: any): JellyfishLayer {
    const name = `${mesh?.name || ""} ${mesh?.material?.name || ""}`.toLowerCase();
    if (name.includes("skin_in")) return "skin_in";
    if (name.includes("skin_out")) return "skin_out";
    if (name.includes("heart")) return "heart";
    if (name.includes("arms") || name.includes("tentacle")) return "appendage";
    return "shell";
}

function jellyfishLayerOrder(layer: JellyfishLayer) {
    if (layer === "skin_in") return 0;
    if (layer === "heart") return 1;
    if (layer === "appendage") return 2;
    if (layer === "skin_out") return 3;
    return 2;
}

function jellyfishLayerPolygonOffset(layer: JellyfishLayer) {
    if (layer === "skin_in") return { factor: 1.5, units: 1.5 };
    if (layer === "heart") return { factor: 0.25, units: 0.25 };
    if (layer === "appendage") return { factor: -0.35, units: -0.35 };
    if (layer === "skin_out") return { factor: -1.5, units: -1.5 };
    return { factor: 0, units: 0 };
}

function resolveJellyfishShaderPatchConfig(
    config: JellyfishMaterialDetailsConfig,
    layer: JellyfishLayer,
): JellyfishShaderPatchConfig {
    const heart = layer === "heart";
    const appendage = layer === "appendage";
    const innerShell = layer === "skin_in";
    return {
        layer,
        rim: heart ? config.glass.rim * 0.25 : config.glass.rim,
        sparkle: heart || appendage
            ? config.glass.sparkle * 0.16
            : innerShell
                ? config.glass.sparkle * 0.55
                : config.glass.sparkle,
        specular: appendage ? config.appendage.specular : config.glass.specular,
        fakeTransmission: heart ? 0 : config.glass.transmission,
        rimWidth: config.glass.thickness,
        wetEdge: heart ? config.glass.clearcoat * 0.2 : config.glass.clearcoat,
        rimColor: config.look.rimColor,
        innerColor: config.look.innerColor,
        sparkleColor: config.look.sparkleColor,
        effectStrength: config.look.effectStrength,
        innerGlow: heart ? config.look.innerGlow * 0.18 : appendage ? config.look.innerGlow * 0.32 : innerShell ? config.look.innerGlow * 0.48 : config.look.innerGlow,
        ridgeGlow: heart ? config.look.ridgeGlow * 0.18 : appendage ? config.look.ridgeGlow * 0.42 : innerShell ? config.look.ridgeGlow * 0.62 : config.look.ridgeGlow,
        chromatic: appendage ? config.look.chromatic * 0.4 : config.look.chromatic,
        alphaEdge: heart ? 0 : innerShell ? config.look.alphaEdge * 0.55 : config.look.alphaEdge,
        lightResponse: heart ? config.look.lightResponse * 0.18 : appendage ? config.look.lightResponse * 0.55 : innerShell ? config.look.lightResponse * 0.65 : config.look.lightResponse,
        rimSharpness: config.look.rimSharpness,
        iridescence: heart ? config.look.iridescence * 0.15 : config.look.iridescence,
        debugMode: heart ? "production" : config.look.debugMode,
        motion: normalizeJellyfishMotionConfig(config.motion),
    };
}

function createJellyfishProductionOverlayMaterial(
    config: JellyfishMaterialDetailsConfig,
    layer: JellyfishLayer,
    sourceMaterial?: THREE.Material,
) {
    const source = sourceMaterial as any;
    const map = source?.map ?? null;
    const material = new THREE.ShaderMaterial({
        name: `jellyfish_production_overlay_${layer}`,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: layer === "appendage" ? THREE.DoubleSide : THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: {
            uTime: { value: 0 },
            uMap: { value: map },
            uHasMap: { value: map ? 1 : 0 },
            uRimColor: { value: new THREE.Color() },
            uInnerColor: { value: new THREE.Color() },
            uSparkleColor: { value: new THREE.Color() },
            uEffectStrength: { value: 1 },
            uInnerGlow: { value: 1 },
            uRidgeGlow: { value: 1 },
            uChromatic: { value: 0 },
            uAlphaEdge: { value: 0 },
            uRim: { value: 1 },
            uSparkle: { value: 1 },
            uSpecular: { value: 1 },
            uTransmission: { value: 1 },
            uLightResponse: { value: 1 },
            uRimSharpness: { value: 1 },
            uIridescence: { value: 1 },
            uMotionEnabled: { value: 1 },
            uMotionSpeed: { value: 1 },
            uGlowMin: { value: 1 },
            uGlowMax: { value: 1 },
            uRidgeMin: { value: 1 },
            uRidgeMax: { value: 1 },
            uSparkleMin: { value: 1 },
            uSparkleMax: { value: 1 },
            uChromaticMin: { value: 1 },
            uChromaticMax: { value: 1 },
            uLayerK: { value: layer === "appendage" ? 0.38 : layer === "skin_in" ? 0.54 : 1 },
        },
        vertexShader: `
            #include <common>
            #include <morphtarget_pars_vertex>
            #include <skinning_pars_vertex>

            varying vec2 vHeroLabUv;
            varying vec3 vHeroLabNormal;
            varying vec3 vHeroLabViewDir;

            void main() {
                vHeroLabUv = uv;

                #include <beginnormal_vertex>
                #include <morphnormal_vertex>
                #include <skinbase_vertex>
                #include <skinnormal_vertex>
                #include <defaultnormal_vertex>

                #include <begin_vertex>
                #include <morphtarget_vertex>
                #include <skinning_vertex>

                vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
                vHeroLabNormal = normalize(transformedNormal);
                vHeroLabViewDir = normalize(-mvPosition.xyz);
                gl_Position = projectionMatrix * mvPosition;
            }
        `,
        fragmentShader: `
            varying vec2 vHeroLabUv;
            varying vec3 vHeroLabNormal;
            varying vec3 vHeroLabViewDir;

            uniform float uTime;
            uniform sampler2D uMap;
            uniform float uHasMap;
            uniform vec3 uRimColor;
            uniform vec3 uInnerColor;
            uniform vec3 uSparkleColor;
            uniform float uEffectStrength;
            uniform float uInnerGlow;
            uniform float uRidgeGlow;
            uniform float uChromatic;
            uniform float uAlphaEdge;
            uniform float uRim;
            uniform float uSparkle;
            uniform float uSpecular;
            uniform float uTransmission;
            uniform float uLightResponse;
            uniform float uRimSharpness;
            uniform float uIridescence;
            uniform float uMotionEnabled;
            uniform float uMotionSpeed;
            uniform float uGlowMin;
            uniform float uGlowMax;
            uniform float uRidgeMin;
            uniform float uRidgeMax;
            uniform float uSparkleMin;
            uniform float uSparkleMax;
            uniform float uChromaticMin;
            uniform float uChromaticMax;
            uniform float uLayerK;

            float hash12(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }

            void main() {
                vec3 normalDir = normalize(vHeroLabNormal);
                vec3 viewDir = normalize(vHeroLabViewDir);
                float facing = abs(dot(normalDir, viewDir));
                float edge = pow(1.0 - clamp(facing, 0.0, 1.0), max(0.18, uRimSharpness * 1.65));
                float hardEdge = smoothstep(0.08, 0.82, edge);
                float softInner = smoothstep(0.0, 0.94, 1.0 - edge);
                float wave = 0.5 + 0.5 * sin(uTime * uMotionSpeed * 2.6 + vHeroLabUv.x * 8.0 + vHeroLabUv.y * 3.0);
                float ridgeWave = 0.5 + 0.5 * sin(uTime * uMotionSpeed * 1.8 + vHeroLabUv.y * 18.0);
                float sparkleWave = 0.5 + 0.5 * sin(uTime * uMotionSpeed * 9.0 + vHeroLabUv.x * 31.0);
                float motion = step(0.5, uMotionEnabled);
                float glowK = mix(1.0, mix(uGlowMin, uGlowMax, wave), motion);
                float ridgeK = mix(1.0, mix(uRidgeMin, uRidgeMax, ridgeWave), motion);
                float sparkleK = mix(1.0, mix(uSparkleMin, uSparkleMax, sparkleWave), motion);
                float chromaK = mix(1.0, mix(uChromaticMin, uChromaticMax, wave), motion);

                vec3 tex = vec3(0.55);
                if (uHasMap > 0.5) {
                    tex = texture2D(uMap, vHeroLabUv).rgb;
                }
                float lum = dot(tex, vec3(0.299, 0.587, 0.114));
                float ridge = smoothstep(0.22, 0.76, lum) * (0.2 + hardEdge * 1.45) * ridgeK;
                float lineA = sin(vHeroLabUv.x * 64.0 + vHeroLabUv.y * 13.0 + uTime * uMotionSpeed * 0.8);
                float lineB = sin(vHeroLabUv.y * 42.0 - vHeroLabUv.x * 11.0 + uTime * uMotionSpeed * 1.3);
                float filament = smoothstep(0.84, 1.0, lineA * lineB * 0.5 + 0.5);
                float cell = hash12(floor(vHeroLabUv * 170.0 + uTime * uMotionSpeed * 3.0));
                float spark = (smoothstep(0.975, 0.999, cell) * (0.25 + hardEdge * 1.7) + filament * 0.42 + ridge * 0.34) * sparkleK;
                float iri = 0.5 + 0.5 * sin((1.0 - facing) * 18.0 + lum * 10.0 + uTime * uMotionSpeed * 0.85 * motion);
                vec3 iriColor = mix(uRimColor, uInnerColor, iri);
                vec3 chroma = vec3(
                    hardEdge * uChromatic * chromaK * 0.34,
                    ridge * uChromatic * chromaK * 0.12,
                    hardEdge * uChromatic * chromaK * 0.58
                );

                float effect = clamp(uEffectStrength, 0.0, 10.0);
                vec3 color = vec3(0.0);
                color += uInnerColor * softInner * uInnerGlow * glowK * uTransmission * 0.38;
                color += mix(uRimColor, iriColor, uIridescence) * hardEdge * (uRim + 0.8) * (0.55 + uLightResponse * 0.25);
                color += uSparkleColor * spark * (uSparkle + uSpecular) * 0.86;
                color += uSparkleColor * ridge * uRidgeGlow * 0.42;
                color += chroma;
                color *= (0.28 + effect * 0.18) * uLayerK;

                float alpha = (hardEdge * (0.28 + uAlphaEdge * 0.8) + ridge * 0.16 + spark * 0.2 + softInner * uTransmission * 0.08);
                alpha *= clamp(0.22 + effect * 0.12, 0.0, 1.15) * uLayerK;
                if (alpha < 0.006) discard;
                gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
            }
        `,
    });
    material.polygonOffset = true;
    material.polygonOffsetFactor = -6;
    material.polygonOffsetUnits = -6;
    material.userData.heroLabJellyProductionOverlay = true;
    material.userData.heroLabJellyOverlayLayer = layer;
    updateJellyfishProductionOverlayMaterial(material, 0, config, layer);
    return material;
}

function updateJellyfishProductionOverlayMaterial(
    material: THREE.Material,
    elapsed: number,
    config: JellyfishMaterialDetailsConfig,
    layer: JellyfishLayer = "shell",
) {
    const mat = material as THREE.ShaderMaterial;
    const uniforms = mat.uniforms;
    if (!uniforms) return;
    const source = resolveJellyfishShaderPatchConfig(config, layer);
    const motion = normalizeJellyfishMotionConfig(source.motion);
    uniforms.uTime.value = elapsed;
    uniforms.uRimColor.value.set(normalizeHex(source.rimColor, JELLYFISH_DEFAULT_CONFIG.look.rimColor));
    uniforms.uInnerColor.value.set(normalizeHex(source.innerColor, JELLYFISH_DEFAULT_CONFIG.look.innerColor));
    uniforms.uSparkleColor.value.set(normalizeHex(source.sparkleColor, JELLYFISH_DEFAULT_CONFIG.look.sparkleColor));
    uniforms.uEffectStrength.value = source.effectStrength;
    uniforms.uInnerGlow.value = source.innerGlow;
    uniforms.uRidgeGlow.value = source.ridgeGlow;
    uniforms.uChromatic.value = source.chromatic;
    uniforms.uAlphaEdge.value = source.alphaEdge;
    uniforms.uRim.value = source.rim;
    uniforms.uSparkle.value = source.sparkle;
    uniforms.uSpecular.value = source.specular;
    uniforms.uTransmission.value = source.fakeTransmission;
    uniforms.uLightResponse.value = source.lightResponse;
    uniforms.uRimSharpness.value = source.rimSharpness;
    uniforms.uIridescence.value = source.iridescence;
    uniforms.uMotionEnabled.value = motion.enabled ? 1 : 0;
    uniforms.uMotionSpeed.value = motion.speed;
    uniforms.uGlowMin.value = motion.glowMin;
    uniforms.uGlowMax.value = motion.glowMax;
    uniforms.uRidgeMin.value = motion.ridgeMin;
    uniforms.uRidgeMax.value = motion.ridgeMax;
    uniforms.uSparkleMin.value = motion.sparkleMin;
    uniforms.uSparkleMax.value = motion.sparkleMax;
    uniforms.uChromaticMin.value = motion.chromaticMin;
    uniforms.uChromaticMax.value = motion.chromaticMax;
    uniforms.uLayerK.value = layer === "appendage" ? 0.38 : layer === "skin_in" ? 0.54 : 1;
}

function createJellyfishOverlayMaterial(
    mode: JellyfishLookDebugMode,
    config: JellyfishMaterialDetailsConfig,
    layer: JellyfishLayer,
) {
    const color = new THREE.Color(
        normalizeHex(
            mode === "sparkle" ? config.look.sparkleColor : mode === "ridge" ? config.look.innerColor : config.look.rimColor,
            JELLYFISH_DEFAULT_CONFIG.look.rimColor,
        ),
    );
    const baseOpacity =
        mode === "rim" ? 0.34 :
            mode === "ridge" ? 0.26 :
                mode === "sparkle" ? 0.32 :
                    0.42;
    const layerK = layer === "appendage" ? 0.4 : layer === "skin_in" ? 0.52 : 1;
    const opacity = Math.max(0.04, Math.min(0.85, baseOpacity * layerK * (0.65 + config.look.effectStrength * 0.08)));
    const material = new THREE.MeshBasicMaterial({
        name: `jellyfish_reference_${mode}_${layer}`,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: false,
        side: layer === "appendage" ? THREE.DoubleSide : THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
    });
    material.polygonOffset = true;
    material.polygonOffsetFactor = -4;
    material.polygonOffsetUnits = -4;
    material.userData.heroLabReferenceOverlay = mode;
    material.userData.heroLabReferenceBaseOpacity = opacity;
    material.userData.heroLabReferenceLayer = layer;
    return material;
}

function updateJellyfishOverlayMaterial(
    material: THREE.Material,
    elapsed: number,
    config: JellyfishMaterialDetailsConfig,
) {
    const mat = material as THREE.MeshBasicMaterial;
    const userData = mat.userData || {};
    const mode = userData.heroLabReferenceOverlay as JellyfishLookDebugMode | undefined;
    if (!mode) return;

    const motion = normalizeJellyfishMotionConfig(config.motion);
    const speed = motion.enabled ? motion.speed : 0;
    const pulse = speed > 0
        ? 0.5 + 0.5 * Math.sin(elapsed * speed * 2.7)
        : 1;
    const sparklePulse = speed > 0
        ? 0.5 + 0.5 * Math.sin(elapsed * speed * 8.5 + 1.7)
        : 1;
    const opacityK =
        mode === "sparkle" ? lerp(motion.sparkleMin, motion.sparkleMax, sparklePulse) :
            mode === "ridge" ? lerp(motion.ridgeMin, motion.ridgeMax, pulse) :
                lerp(motion.glowMin, motion.glowMax, pulse);
    const baseOpacity = Number(userData.heroLabReferenceBaseOpacity ?? mat.opacity ?? 0.2);
    mat.opacity = Math.max(0.02, Math.min(0.95, baseOpacity * opacityK));
    const color = mode === "sparkle"
        ? config.look.sparkleColor
        : mode === "ridge"
            ? config.look.innerColor
            : config.look.rimColor;
    mat.color.set(normalizeHex(color, JELLYFISH_DEFAULT_CONFIG.look.rimColor));
}

function clonePhysicalMaterial(source: THREE.Material, overrides: {
    name: string;
    side: THREE.Side;
    transparent: boolean;
    opacity: number;
    alphaTest: number;
    depthWrite: boolean;
}) {
    const src = source as any;
    const material = new THREE.MeshPhysicalMaterial({
        name: overrides.name,
        color: src.color?.clone?.() ?? new THREE.Color(0xffffff),
        map: src.map ?? null,
        alphaMap: src.alphaMap ?? null,
        normalMap: src.normalMap ?? null,
        roughnessMap: src.roughnessMap ?? null,
        metalnessMap: src.metalnessMap ?? null,
        emissiveMap: src.emissiveMap ?? null,
        aoMap: src.aoMap ?? null,
        emissive: src.emissive?.clone?.() ?? new THREE.Color(0x000000),
        emissiveIntensity: Number(src.emissiveIntensity ?? 0),
        roughness: Number(src.roughness ?? 0.5),
        metalness: Math.max(0, Math.min(1, Number(src.metalness ?? 0))),
        transparent: overrides.transparent,
        opacity: overrides.opacity,
        alphaTest: overrides.alphaTest,
        depthWrite: overrides.depthWrite,
        depthTest: true,
        side: overrides.side,
        vertexColors: src.vertexColors === true,
    } as any);
    const mat = material as any;
    [
        "bumpMap",
        "displacementMap",
        "lightMap",
        "clearcoatMap",
        "clearcoatNormalMap",
        "clearcoatRoughnessMap",
        "sheenColorMap",
        "sheenRoughnessMap",
        "specularColorMap",
        "specularIntensityMap",
        "transmissionMap",
        "thicknessMap",
    ].forEach((key) => {
        if (src[key]) mat[key] = src[key];
    });
    if (typeof src.bumpScale === "number") mat.bumpScale = src.bumpScale;
    if (typeof src.displacementScale === "number") mat.displacementScale = src.displacementScale;
    if (typeof src.displacementBias === "number") mat.displacementBias = src.displacementBias;
    if (typeof src.envMapIntensity === "number") mat.envMapIntensity = src.envMapIntensity;
    if (typeof src.specularIntensity === "number") mat.specularIntensity = src.specularIntensity;
    if (typeof src.clearcoat === "number") mat.clearcoat = src.clearcoat;
    if (typeof src.clearcoatRoughness === "number") mat.clearcoatRoughness = src.clearcoatRoughness;
    if (typeof src.transmission === "number") mat.transmission = src.transmission;
    if (typeof src.thickness === "number") mat.thickness = src.thickness;
    if (typeof src.ior === "number") mat.ior = src.ior;
    if (src.envMap) mat.envMap = src.envMap;
    if (src.normalScale?.clone) {
        mat.normalScale = src.normalScale.clone();
    }
    return material;
}

function cloneStandardMaterial(source: THREE.Material, overrides: {
    name: string;
    side: THREE.Side;
    transparent: boolean;
    opacity: number;
    alphaTest: number;
    depthWrite: boolean;
}) {
    const src = source as any;
    const material = new THREE.MeshStandardMaterial({
        name: overrides.name,
        color: src.color?.clone?.() ?? new THREE.Color(0xffffff),
        map: src.map ?? null,
        alphaMap: src.alphaMap ?? null,
        normalMap: src.normalMap ?? null,
        bumpMap: src.bumpMap ?? null,
        roughnessMap: src.roughnessMap ?? null,
        metalnessMap: src.metalnessMap ?? null,
        emissiveMap: src.emissiveMap ?? null,
        aoMap: src.aoMap ?? null,
        emissive: src.emissive?.clone?.() ?? new THREE.Color(0x000000),
        emissiveIntensity: Number(src.emissiveIntensity ?? 0),
        roughness: Number(src.roughness ?? 0.5),
        metalness: Math.max(0, Math.min(1, Number(src.metalness ?? 0))),
        transparent: overrides.transparent,
        opacity: overrides.opacity,
        alphaTest: overrides.alphaTest,
        depthWrite: overrides.depthWrite,
        depthTest: true,
        side: overrides.side,
        vertexColors: src.vertexColors === true,
    } as any);
    const mat = material as any;
    [
        "displacementMap",
        "lightMap",
        "specularColorMap",
        "specularIntensityMap",
    ].forEach((key) => {
        if (src[key]) mat[key] = src[key];
    });
    if (typeof src.bumpScale === "number") mat.bumpScale = src.bumpScale;
    if (typeof src.displacementScale === "number") mat.displacementScale = src.displacementScale;
    if (typeof src.displacementBias === "number") mat.displacementBias = src.displacementBias;
    if (typeof src.envMapIntensity === "number") mat.envMapIntensity = src.envMapIntensity;
    if (typeof src.specularIntensity === "number") mat.specularIntensity = src.specularIntensity;
    if (src.envMap) mat.envMap = src.envMap;
    if (src.normalScale?.clone) {
        mat.normalScale = src.normalScale.clone();
    }
    return material;
}

function patchJellyfishSurface(material: THREE.Material, config: JellyfishShaderPatchConfig) {
    const mat = material as any;
    const baseCompile = mat.userData?.heroLabJellyBaseOnBeforeCompile || material.onBeforeCompile;
    const baseKey = mat.userData?.heroLabJellyBaseProgramKey || material.customProgramCacheKey;
    mat.userData = mat.userData || {};
    mat.userData.heroLabJellyBaseOnBeforeCompile = baseCompile;
    mat.userData.heroLabJellyBaseProgramKey = baseKey;

    const patchKey = `jelly:${config.layer}:${config.debugMode}`;
    mat.userData.heroLabJellyPatchKey = patchKey;
    mat.userData.heroLabJellyLayer = config.layer;

    const syncUniforms = (
        uniforms: Record<string, any>,
        elapsed = 0,
        liveConfig?: JellyfishMaterialDetailsConfig,
    ) => {
        const source = liveConfig
            ? resolveJellyfishShaderPatchConfig(liveConfig, config.layer)
            : config;
        const motion = normalizeJellyfishMotionConfig(source.motion);
        uniforms.heroLabJellyRim.value = source.rim;
        uniforms.heroLabJellySparkle.value = source.sparkle;
        uniforms.heroLabJellySpecular.value = source.specular;
        uniforms.heroLabJellyFakeTransmission.value = source.fakeTransmission;
        uniforms.heroLabJellyRimWidth.value = source.rimWidth;
        uniforms.heroLabJellyWetEdge.value = source.wetEdge;
        uniforms.heroLabJellyRimColor.value.set(normalizeHex(source.rimColor, JELLYFISH_DEFAULT_CONFIG.look.rimColor));
        uniforms.heroLabJellyInnerColor.value.set(normalizeHex(source.innerColor, JELLYFISH_DEFAULT_CONFIG.look.innerColor));
        uniforms.heroLabJellySparkleColor.value.set(normalizeHex(source.sparkleColor, JELLYFISH_DEFAULT_CONFIG.look.sparkleColor));
        uniforms.heroLabJellyEffectStrength.value = source.effectStrength;
        uniforms.heroLabJellyInnerGlow.value = source.innerGlow;
        uniforms.heroLabJellyRidgeGlow.value = source.ridgeGlow;
        uniforms.heroLabJellyChromatic.value = source.chromatic;
        uniforms.heroLabJellyAlphaEdge.value = source.alphaEdge;
        uniforms.heroLabJellyLightResponse.value = source.lightResponse;
        uniforms.heroLabJellyRimSharpness.value = source.rimSharpness;
        uniforms.heroLabJellyIridescence.value = source.iridescence;
        uniforms.heroLabJellyDebugMode.value = jellyfishDebugModeValue(source.debugMode);
        uniforms.heroLabJellyTime.value = elapsed;
        uniforms.heroLabJellyMotionEnabled.value = motion.enabled ? 1 : 0;
        uniforms.heroLabJellyMotionSpeed.value = motion.speed;
        uniforms.heroLabJellyGlowMin.value = motion.glowMin;
        uniforms.heroLabJellyGlowMax.value = motion.glowMax;
        uniforms.heroLabJellyRidgeMin.value = motion.ridgeMin;
        uniforms.heroLabJellyRidgeMax.value = motion.ridgeMax;
        uniforms.heroLabJellySparkleMin.value = motion.sparkleMin;
        uniforms.heroLabJellySparkleMax.value = motion.sparkleMax;
        uniforms.heroLabJellyChromaticMin.value = motion.chromaticMin;
        uniforms.heroLabJellyChromaticMax.value = motion.chromaticMax;
    };

    material.onBeforeCompile = (shader, renderer) => {
        shader.uniforms.heroLabJellyRim = { value: 0 };
        shader.uniforms.heroLabJellySparkle = { value: 0 };
        shader.uniforms.heroLabJellySpecular = { value: 0 };
        shader.uniforms.heroLabJellyFakeTransmission = { value: 0 };
        shader.uniforms.heroLabJellyRimWidth = { value: 0 };
        shader.uniforms.heroLabJellyWetEdge = { value: 0 };
        shader.uniforms.heroLabJellyRimColor = { value: new THREE.Color() };
        shader.uniforms.heroLabJellyInnerColor = { value: new THREE.Color() };
        shader.uniforms.heroLabJellySparkleColor = { value: new THREE.Color() };
        shader.uniforms.heroLabJellyEffectStrength = { value: 0 };
        shader.uniforms.heroLabJellyInnerGlow = { value: 0 };
        shader.uniforms.heroLabJellyRidgeGlow = { value: 0 };
        shader.uniforms.heroLabJellyChromatic = { value: 0 };
        shader.uniforms.heroLabJellyAlphaEdge = { value: 0 };
        shader.uniforms.heroLabJellyLightResponse = { value: 0 };
        shader.uniforms.heroLabJellyRimSharpness = { value: 1 };
        shader.uniforms.heroLabJellyIridescence = { value: 0 };
        shader.uniforms.heroLabJellyDebugMode = { value: 0 };
        shader.uniforms.heroLabJellyTime = { value: 0 };
        shader.uniforms.heroLabJellyMotionEnabled = { value: 0 };
        shader.uniforms.heroLabJellyMotionSpeed = { value: 0 };
        shader.uniforms.heroLabJellyGlowMin = { value: 1 };
        shader.uniforms.heroLabJellyGlowMax = { value: 1 };
        shader.uniforms.heroLabJellyRidgeMin = { value: 1 };
        shader.uniforms.heroLabJellyRidgeMax = { value: 1 };
        shader.uniforms.heroLabJellySparkleMin = { value: 1 };
        shader.uniforms.heroLabJellySparkleMax = { value: 1 };
        shader.uniforms.heroLabJellyChromaticMin = { value: 1 };
        shader.uniforms.heroLabJellyChromaticMax = { value: 1 };
        syncUniforms(shader.uniforms);
        mat.userData.heroLabJellyUpdateUniforms = (elapsed: number, liveConfig?: JellyfishMaterialDetailsConfig) => {
            syncUniforms(shader.uniforms, elapsed, liveConfig);
        };
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_pars_fragment>",
            `
            #include <map_pars_fragment>
            uniform float heroLabJellyRim;
            uniform float heroLabJellySparkle;
            uniform float heroLabJellySpecular;
            uniform float heroLabJellyFakeTransmission;
            uniform float heroLabJellyRimWidth;
            uniform float heroLabJellyWetEdge;
            uniform vec3 heroLabJellyRimColor;
            uniform vec3 heroLabJellyInnerColor;
            uniform vec3 heroLabJellySparkleColor;
            uniform float heroLabJellyEffectStrength;
            uniform float heroLabJellyInnerGlow;
            uniform float heroLabJellyRidgeGlow;
            uniform float heroLabJellyChromatic;
            uniform float heroLabJellyAlphaEdge;
            uniform float heroLabJellyLightResponse;
            uniform float heroLabJellyRimSharpness;
            uniform float heroLabJellyIridescence;
            uniform float heroLabJellyDebugMode;
            uniform float heroLabJellyTime;
            uniform float heroLabJellyMotionEnabled;
            uniform float heroLabJellyMotionSpeed;
            uniform float heroLabJellyGlowMin;
            uniform float heroLabJellyGlowMax;
            uniform float heroLabJellyRidgeMin;
            uniform float heroLabJellyRidgeMax;
            uniform float heroLabJellySparkleMin;
            uniform float heroLabJellySparkleMax;
            uniform float heroLabJellyChromaticMin;
            uniform float heroLabJellyChromaticMax;
            `,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <output_fragment>",
            `
            float heroLabFacing = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
            float heroLabRimPower = max(0.1, heroLabJellyRimSharpness * mix(2.8, 0.82, clamp(heroLabJellyRimWidth / 1.5, 0.0, 1.0)));
            float heroLabEdge = pow(1.0 - heroLabFacing, heroLabRimPower);
            float heroLabHardEdge = smoothstep(0.18, 0.94, heroLabEdge);
            float heroLabSoftInner = smoothstep(0.0, 0.95, 1.0 - heroLabEdge);
            float heroLabSpark = 0.0;
            float heroLabRidge = 0.0;
            float heroLabMapLum = 0.0;
            float heroLabUvSpark = 0.0;
            float heroLabMotionWave = 0.5 + 0.5 * sin(heroLabJellyTime * heroLabJellyMotionSpeed * 2.7 + heroLabFacing * 5.0);
            float heroLabMotionRidge = 0.5 + 0.5 * sin(heroLabJellyTime * heroLabJellyMotionSpeed * 1.65 + heroLabFacing * 8.0 + 1.4);
            float heroLabMotionSparkle = 0.5 + 0.5 * sin(heroLabJellyTime * heroLabJellyMotionSpeed * 8.5 + heroLabFacing * 3.0 + 2.1);
            float heroLabMotionEnabled = step(0.5, heroLabJellyMotionEnabled);
            float heroLabGlowK = mix(1.0, mix(heroLabJellyGlowMin, heroLabJellyGlowMax, heroLabMotionWave), heroLabMotionEnabled);
            float heroLabRidgeK = mix(1.0, mix(heroLabJellyRidgeMin, heroLabJellyRidgeMax, heroLabMotionRidge), heroLabMotionEnabled);
            float heroLabSparkleK = mix(1.0, mix(heroLabJellySparkleMin, heroLabJellySparkleMax, heroLabMotionSparkle), heroLabMotionEnabled);
            float heroLabChromaticK = mix(1.0, mix(heroLabJellyChromaticMin, heroLabJellyChromaticMax, heroLabMotionWave), heroLabMotionEnabled);
            #ifdef USE_MAP
                vec2 heroLabUv = vMapUv;
                vec3 heroLabMapColor = texture2D(map, heroLabUv).rgb;
                heroLabMapLum = dot(heroLabMapColor, vec3(0.299, 0.587, 0.114));
                float heroLabWaveA = sin(heroLabUv.x * 46.0 + heroLabUv.y * 11.0);
                float heroLabWaveB = sin(heroLabUv.y * 39.0 - heroLabUv.x * 8.0 + heroLabJellyTime * heroLabJellyMotionSpeed * 0.95 * heroLabMotionEnabled);
                float heroLabWaveC = sin(dot(heroLabUv, vec2(31.0, 43.0)) + heroLabJellyTime * heroLabJellyMotionSpeed * 2.15 * heroLabMotionEnabled);
                float heroLabCellHash = fract(sin(dot(floor(heroLabUv * 160.0), vec2(12.9898, 78.233))) * 43758.5453);
                float heroLabFilament = smoothstep(0.9, 1.0, heroLabWaveA * heroLabWaveB * 0.5 + 0.5);
                float heroLabFine = smoothstep(0.975, 1.0, heroLabWaveC * 0.5 + 0.5);
                heroLabUvSpark = smoothstep(0.955, 0.998, heroLabCellHash) * (0.25 + heroLabHardEdge * 1.5);
                heroLabRidge = smoothstep(0.22, 0.72, heroLabMapLum) * (0.35 + heroLabHardEdge * 1.4) * heroLabRidgeK;
                heroLabSpark = (heroLabFilament * 0.56 + heroLabFine * 0.26 + heroLabUvSpark * 1.15 + heroLabRidge * 0.72) * smoothstep(0.06, 1.0, heroLabEdge + 0.24) * heroLabSparkleK;
            #endif
            float heroLabScreenSpark = smoothstep(0.986, 0.999, fract(sin(dot(floor(gl_FragCoord.xy * 0.55 + heroLabJellyTime * heroLabJellyMotionSpeed * 8.0 * heroLabMotionEnabled), vec2(27.17, 43.31))) * 17321.123)) * heroLabHardEdge;
            heroLabSpark += heroLabScreenSpark;
            vec3 heroLabDirectLight = reflectedLight.directDiffuse + reflectedLight.directSpecular;
            float heroLabDirectLum = dot(heroLabDirectLight, vec3(0.299, 0.587, 0.114));
            float heroLabSpecLum = dot(reflectedLight.directSpecular, vec3(0.299, 0.587, 0.114));
            float heroLabLightBoost = 1.0 + clamp(heroLabDirectLum * 2.2 + heroLabSpecLum * 4.0, 0.0, 8.0) * heroLabJellyLightResponse;
            float heroLabIriBand = 0.5 + 0.5 * sin((1.0 - heroLabFacing) * 16.0 + heroLabMapLum * 9.0);
            vec3 heroLabIriColor = mix(heroLabJellyRimColor, heroLabJellyInnerColor, heroLabIriBand);
            vec3 heroLabChromaticTint = vec3(
                heroLabHardEdge * heroLabJellyChromatic * heroLabChromaticK * 0.42,
                heroLabRidge * heroLabJellyChromatic * heroLabChromaticK * 0.12,
                heroLabHardEdge * heroLabJellyChromatic * heroLabChromaticK * 0.68
            );
            vec3 heroLabLookLight = vec3(0.0);
            heroLabLookLight += heroLabJellyInnerColor * heroLabSoftInner * heroLabJellyFakeTransmission * heroLabJellyInnerGlow * heroLabGlowK * 0.62;
            heroLabLookLight += mix(heroLabJellyRimColor, heroLabIriColor, heroLabJellyIridescence) * heroLabHardEdge * heroLabLightBoost * (heroLabJellyRim + heroLabJellyWetEdge * 1.15);
            heroLabLookLight += heroLabJellySparkleColor * (heroLabSpark * heroLabJellySparkle * heroLabJellySpecular + heroLabRidge * heroLabJellyRidgeGlow * heroLabRidgeK * 0.34) * heroLabLightBoost;
            heroLabLookLight += heroLabChromaticTint * heroLabLightBoost;
            float heroLabEffect = clamp(heroLabJellyEffectStrength, 0.0, 10.0);
            vec3 heroLabDebugColor = vec3(0.0);
            if (heroLabJellyDebugMode > 0.5 && heroLabJellyDebugMode < 1.5) {
                heroLabDebugColor = heroLabJellyRimColor * (heroLabHardEdge * (1.2 + heroLabJellyRim));
            } else if (heroLabJellyDebugMode > 1.5 && heroLabJellyDebugMode < 2.5) {
                heroLabDebugColor = mix(heroLabJellyInnerColor, heroLabJellySparkleColor, clamp(heroLabRidge, 0.0, 1.0)) * (0.15 + heroLabRidge * (1.8 + heroLabJellyRidgeGlow));
            } else if (heroLabJellyDebugMode > 2.5 && heroLabJellyDebugMode < 3.5) {
                heroLabDebugColor = heroLabJellySparkleColor * (heroLabSpark * (2.0 + heroLabJellySparkle * 2.6));
            } else if (heroLabJellyDebugMode > 3.5) {
                heroLabDebugColor = heroLabLookLight * (0.85 + heroLabEffect * 0.24) + heroLabIriColor * heroLabHardEdge * (0.65 + heroLabJellyIridescence);
            }
            outgoingLight += heroLabLookLight * heroLabEffect * 0.18;
            diffuseColor.rgb += heroLabIriColor * heroLabHardEdge * heroLabJellyIridescence * heroLabEffect * 0.18;
            diffuseColor.a = clamp(diffuseColor.a + heroLabHardEdge * heroLabJellyFakeTransmission * heroLabJellyAlphaEdge, 0.0, 1.0);
            #include <output_fragment>
            gl_FragColor.rgb += heroLabJellyInnerColor * heroLabSoftInner * heroLabJellyInnerGlow * heroLabGlowK * heroLabJellyFakeTransmission * (0.08 + heroLabEffect * 0.055);
            gl_FragColor.rgb += mix(heroLabJellyRimColor, heroLabIriColor, heroLabJellyIridescence) * heroLabHardEdge * (heroLabJellyRim + heroLabJellyWetEdge) * (0.16 + heroLabEffect * 0.18);
            gl_FragColor.rgb += heroLabLookLight * (0.16 + heroLabEffect * 0.3);
            gl_FragColor.rgb += heroLabJellySparkleColor * heroLabSpark * heroLabJellySparkle * (0.35 + heroLabEffect * 0.55);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, heroLabDebugColor), step(0.5, heroLabJellyDebugMode));
            gl_FragColor.rgb += heroLabDebugColor * step(3.5, heroLabJellyDebugMode) * 0.55;
            gl_FragColor.a = clamp(gl_FragColor.a + heroLabHardEdge * heroLabJellyAlphaEdge * heroLabJellyFakeTransmission * 0.7, 0.0, 1.0);
            `,
        );
        if (typeof baseCompile === "function") {
            baseCompile.call(material, shader, renderer);
        }
    };
    material.customProgramCacheKey = () => {
        const base = typeof baseKey === "function" ? baseKey.call(material) : "";
        return `${base}|${patchKey}`;
    };
}

function markProfileMaterial(material: THREE.Material) {
    material.userData = material.userData || {};
    material.userData.heroLabPreserveSide = true;
    material.userData.heroLabProfileSide = material.side;
    material.userData.heroLabCharacterDetails = true;
    material.needsUpdate = true;
}

function syncUvRuntime(scene: THREE.Object3D | null, runtime: HeroLabMaterialDetailsRuntime) {
    runtime.uv0_meshes = 0;
    runtime.uv1_meshes = 0;
    runtime.uv2_meshes = 0;
    scene?.traverse((child: any) => {
        if (!child?.isMesh || !child.geometry?.attributes) return;
        if (child.geometry.attributes.uv) runtime.uv0_meshes++;
        if (child.geometry.attributes.uv1) runtime.uv1_meshes++;
        if (child.geometry.attributes.uv2) runtime.uv2_meshes++;
    });
}

function materialRuntimeMonitors() {
    return [
        { key: "profile", label: "profile" },
        { key: "mode", label: "mode" },
        { key: "targets", label: "targets" },
        { key: "materials", label: "materials" },
        { key: "maps", label: "maps" },
        { key: "uv0_meshes", label: "uv0" },
        { key: "uv1_meshes", label: "uv1" },
        { key: "uv2_meshes", label: "uv2" },
        { key: "shader_key", label: "shader" },
        { key: "overlays", label: "overlays" },
        { key: "warning", label: "warning" },
    ];
}


function countTargetMaterials(targets: MaterialTarget<string>[]) {
    let count = 0;
    targets.forEach((target) => {
        count += materialList(target.originalMaterial).length;
    });
    return count;
}

function countTextureMaps(targets: MaterialTarget<string>[]) {
    const textures = new Set<THREE.Texture>();
    targets.forEach((target) => {
        materialList(target.mesh.material).forEach((material) => {
            const mat = material as any;
            [
                mat.map,
                mat.alphaMap,
                mat.normalMap,
                mat.bumpMap,
                mat.roughnessMap,
                mat.metalnessMap,
                mat.emissiveMap,
                mat.aoMap,
                mat.specularColorMap,
                mat.specularIntensityMap,
            ].forEach((texture) => {
                if (texture) textures.add(texture);
            });
        });
    });
    return textures.size;
}

function hasTextureImageData(texture: THREE.Texture | null | undefined) {
    const image: any = texture?.image;
    return !!(image && (image.data || image.width || image.videoWidth || image.complete));
}

function materialList(material: THREE.Material | THREE.Material[]) {
    return Array.isArray(material) ? material.filter(Boolean) : material ? [material] : [];
}

function detailPresetOptions() {
    return {
        quality: "quality",
        balanced: "balanced",
        custom: "custom",
        source: "source",
    };
}

function jellyfishLookPresetOptions() {
    return {
        asset: "asset",
        moon_blue: "moon blue",
        purple_blue: "purple blue",
        sea_nettle_warm: "sea nettle",
        custom: "custom",
    };
}

function jellyfishLookDebugModeOptions() {
    return {
        production: "production",
        rim: "rim debug",
        ridge: "ridge debug",
        sparkle: "sparkle debug",
        overdrive: "overdrive debug",
    };
}

function addJellyfishDebugModeSelect(
    folder: FolderApi,
    config: JellyfishMaterialDetailsConfig,
    onChange: () => void,
) {
    const blade = folder.addBlade({
        view: "text",
        label: "debug",
        value: "",
        parse: (value: any) => String(value ?? ""),
    } as any);
    const rootEl = (blade as any)?.element as HTMLElement | undefined;
    const valueHost = rootEl?.querySelector?.(".tp-lblv_v") as HTMLElement | null;
    if (!valueHost || typeof document === "undefined") return blade;

    valueHost.innerHTML = "";
    const select = document.createElement("select");
    select.style.width = "100%";
    select.style.height = "var(--bld-us, 20px)";
    select.style.border = "0";
    select.style.borderRadius = "var(--elm-br, 2px)";
    select.style.background = "var(--in-bg, rgba(0,0,0,0.25))";
    select.style.color = "var(--in-fg, #fff)";
    select.style.padding = "0 4px";

    const modes = jellyfishLookDebugModeOptions();
    Object.keys(modes).forEach((mode) => {
        const option = document.createElement("option");
        option.value = mode;
        option.textContent = modes[mode as JellyfishLookDebugMode];
        select.appendChild(option);
    });
    select.value = normalizeJellyfishDebugMode(config.look.debugMode, "production");
    select.addEventListener("change", () => {
        config.look.debugMode = normalizeJellyfishDebugMode(select.value, config.look.debugMode);
        select.value = config.look.debugMode;
        onChange();
    });
    valueHost.appendChild(select);
    return blade;
}

function jellyfishDebugModeValue(mode: JellyfishLookDebugMode) {
    if (mode === "rim") return 1;
    if (mode === "ridge") return 2;
    if (mode === "sparkle") return 3;
    if (mode === "overdrive") return 4;
    return 0;
}

function roundKey(value: number) {
    return Number(Number(value).toFixed(3));
}

function lerp(a: number, b: number, t: number) {
    return a + (b - a) * Math.max(0, Math.min(1, t));
}

function readTweakpaneChangeValue(ev: any, currentValue: any) {
    const value = ev && "value" in ev ? ev.value : undefined;
    if (value !== undefined) return value;

    const target = ev?.target;
    if (target) {
        if (typeof currentValue === "boolean" && "checked" in target) {
            return target.checked === true;
        }
        if ("value" in target) {
            if (typeof currentValue === "number") {
                const n = Number(target.value);
                return Number.isFinite(n) ? n : currentValue;
            }
            return target.value;
        }
    }

    return currentValue;
}

function refreshTweakpaneFolder(folder: FolderApi | null) {
    (folder as any)?.refresh?.();
}

function jellyfishLookPresetForAsset(assetId: string): Exclude<JellyfishLookPreset, "asset" | "custom"> {
    if (assetId === "moon_jellyfish") return "moon_blue";
    if (assetId === "purple_jellyfish") return "purple_blue";
    return "moon_blue";
}

function normalizeWhaleConfig(config: WhaleMaterialDetailsConfig) {
    const def = cloneConfig(WHALE_DEFAULT_CONFIG);
    const next = deepMerge(def, config);
    next.enabled = next.enabled !== false;
    next.preset = normalizePreset(next.preset, "quality");
    next.body.enabled = next.body.enabled !== false;
    next.body.roughness = clamp(next.body.roughness, WHALE_DEFAULT_CONFIG.body.roughness, 0, 1);
    next.body.specular = clamp(next.body.specular, WHALE_DEFAULT_CONFIG.body.specular, 0, 2);
    next.body.env = clamp(next.body.env, WHALE_DEFAULT_CONFIG.body.env, 0, 2.5);
    next.body.normalScale = clamp(next.body.normalScale, WHALE_DEFAULT_CONFIG.body.normalScale, 0, 2.5);
    next.eyes.enabled = next.eyes.enabled !== false;
    next.eyes.tint = next.eyes.tint === true;
    next.eyes.roughness = clamp(next.eyes.roughness, WHALE_DEFAULT_CONFIG.eyes.roughness, 0, 1);
    next.eyes.specular = clamp(next.eyes.specular, WHALE_DEFAULT_CONFIG.eyes.specular, 0, 2);
    next.eyes.env = clamp(next.eyes.env, WHALE_DEFAULT_CONFIG.eyes.env, 0, 2.5);
    next.eyes.clearcoat = clamp(next.eyes.clearcoat, WHALE_DEFAULT_CONFIG.eyes.clearcoat, 0, 1);
    next.eyes.clearcoatRoughness = clamp(next.eyes.clearcoatRoughness, WHALE_DEFAULT_CONFIG.eyes.clearcoatRoughness, 0, 1);
    next.eyes.color = normalizeHex(next.eyes.color, WHALE_DEFAULT_CONFIG.eyes.color);
    next.mouth.enabled = next.mouth.enabled !== false;
    next.mouth.tongue = next.mouth.tongue !== false;
    next.mouth.baleen = next.mouth.baleen !== false;
    next.mouth.tongueTint = next.mouth.tongueTint === true;
    next.mouth.baleenTint = next.mouth.baleenTint === true;
    next.mouth.tongueColor = normalizeHex(next.mouth.tongueColor, WHALE_DEFAULT_CONFIG.mouth.tongueColor);
    next.mouth.baleenColor = normalizeHex(next.mouth.baleenColor, WHALE_DEFAULT_CONFIG.mouth.baleenColor);
    next.mouth.tongueRoughness = clamp(next.mouth.tongueRoughness, WHALE_DEFAULT_CONFIG.mouth.tongueRoughness, 0, 1);
    next.mouth.tongueSpecular = clamp(next.mouth.tongueSpecular, WHALE_DEFAULT_CONFIG.mouth.tongueSpecular, 0, 2);
    next.mouth.tongueEnv = clamp(next.mouth.tongueEnv, WHALE_DEFAULT_CONFIG.mouth.tongueEnv, 0, 2.5);
    next.mouth.baleenRoughness = clamp(next.mouth.baleenRoughness, WHALE_DEFAULT_CONFIG.mouth.baleenRoughness, 0, 1);
    next.mouth.baleenSpecular = clamp(next.mouth.baleenSpecular, WHALE_DEFAULT_CONFIG.mouth.baleenSpecular, 0, 2);
    next.mouth.baleenEnv = clamp(next.mouth.baleenEnv, WHALE_DEFAULT_CONFIG.mouth.baleenEnv, 0, 2.5);
    next.mouth.baleenAlphaTest = clamp(next.mouth.baleenAlphaTest, WHALE_DEFAULT_CONFIG.mouth.baleenAlphaTest, 0, 0.8);
    next.mouth.baleenDoubleSide = next.mouth.baleenDoubleSide !== false;
    assignConfigInPlace(config, next);
    return config;
}

function normalizeJellyfishConfig(config: JellyfishMaterialDetailsConfig) {
    const def = cloneConfig(JELLYFISH_DEFAULT_CONFIG);
    const next = deepMerge(def, config);
    next.enabled = next.enabled !== false;
    next.preset = normalizePreset(next.preset, "quality");
    next.look.preset = normalizeJellyfishLookPreset(next.look.preset, "asset");
    next.look.rimColor = normalizeHex(next.look.rimColor, JELLYFISH_DEFAULT_CONFIG.look.rimColor);
    next.look.innerColor = normalizeHex(next.look.innerColor, JELLYFISH_DEFAULT_CONFIG.look.innerColor);
    next.look.sparkleColor = normalizeHex(next.look.sparkleColor, JELLYFISH_DEFAULT_CONFIG.look.sparkleColor);
    next.look.effectStrength = clamp(next.look.effectStrength, JELLYFISH_DEFAULT_CONFIG.look.effectStrength, 0, 10);
    next.look.innerGlow = clamp(next.look.innerGlow, JELLYFISH_DEFAULT_CONFIG.look.innerGlow, 0, 8);
    next.look.ridgeGlow = clamp(next.look.ridgeGlow, JELLYFISH_DEFAULT_CONFIG.look.ridgeGlow, 0, 8);
    next.look.chromatic = clamp(next.look.chromatic, JELLYFISH_DEFAULT_CONFIG.look.chromatic, 0, 2);
    next.look.alphaEdge = clamp(next.look.alphaEdge, JELLYFISH_DEFAULT_CONFIG.look.alphaEdge, 0, 1);
    next.look.lightResponse = clamp(next.look.lightResponse, JELLYFISH_DEFAULT_CONFIG.look.lightResponse, 0, 6);
    next.look.rimSharpness = clamp(next.look.rimSharpness, JELLYFISH_DEFAULT_CONFIG.look.rimSharpness, 0.1, 4);
    next.look.iridescence = clamp(next.look.iridescence, JELLYFISH_DEFAULT_CONFIG.look.iridescence, 0, 3);
    next.look.debugMode = normalizeJellyfishDebugMode(next.look.debugMode, JELLYFISH_DEFAULT_CONFIG.look.debugMode);
    next.motion = normalizeJellyfishMotionConfig(next.motion);
    next.glass.enabled = next.glass.enabled !== false;
    next.glass.opacity = clamp(next.glass.opacity, JELLYFISH_DEFAULT_CONFIG.glass.opacity, 0, 1);
    next.glass.alphaTest = clamp(next.glass.alphaTest, JELLYFISH_DEFAULT_CONFIG.glass.alphaTest, 0, 0.5);
    next.glass.depthWrite = next.glass.depthWrite === true;
    next.glass.transmission = clamp(next.glass.transmission, JELLYFISH_DEFAULT_CONFIG.glass.transmission, 0, 1);
    next.glass.thickness = clamp(next.glass.thickness, JELLYFISH_DEFAULT_CONFIG.glass.thickness, 0, 1.5);
    next.glass.ior = clamp(next.glass.ior, JELLYFISH_DEFAULT_CONFIG.glass.ior, 1, 2.3);
    next.glass.roughness = clamp(next.glass.roughness, JELLYFISH_DEFAULT_CONFIG.glass.roughness, 0, 1);
    next.glass.specular = clamp(next.glass.specular, JELLYFISH_DEFAULT_CONFIG.glass.specular, 0, 2);
    next.glass.clearcoat = clamp(next.glass.clearcoat, JELLYFISH_DEFAULT_CONFIG.glass.clearcoat, 0, 1);
    next.glass.normalScale = clamp(next.glass.normalScale, JELLYFISH_DEFAULT_CONFIG.glass.normalScale, 0, 0.25);
    next.glass.emissive = clamp(next.glass.emissive, JELLYFISH_DEFAULT_CONFIG.glass.emissive, 0, 6);
    next.glass.rim = clamp(next.glass.rim, JELLYFISH_DEFAULT_CONFIG.glass.rim, 0, 8);
    next.glass.sparkle = clamp(next.glass.sparkle, JELLYFISH_DEFAULT_CONFIG.glass.sparkle, 0, 8);
    next.shell.insideOpacity = clamp(next.shell.insideOpacity, JELLYFISH_DEFAULT_CONFIG.shell.insideOpacity, 0, 1);
    next.shell.outsideOpacity = clamp(next.shell.outsideOpacity, JELLYFISH_DEFAULT_CONFIG.shell.outsideOpacity, 0, 1);
    next.shell.insideBackSide = next.shell.insideBackSide !== false;
    next.shell.outsideFrontSide = next.shell.outsideFrontSide !== false;
    next.heart.opacity = clamp(next.heart.opacity, JELLYFISH_DEFAULT_CONFIG.heart.opacity, 0, 1);
    next.heart.roughness = clamp(next.heart.roughness, JELLYFISH_DEFAULT_CONFIG.heart.roughness, 0, 1);
    next.heart.specular = clamp(next.heart.specular, JELLYFISH_DEFAULT_CONFIG.heart.specular, 0, 2);
    next.heart.emissive = clamp(next.heart.emissive, JELLYFISH_DEFAULT_CONFIG.heart.emissive, 0, 1);
    next.appendage.opacity = clamp(next.appendage.opacity, JELLYFISH_DEFAULT_CONFIG.appendage.opacity, 0, 1);
    next.appendage.roughness = clamp(next.appendage.roughness, JELLYFISH_DEFAULT_CONFIG.appendage.roughness, 0, 1);
    next.appendage.specular = clamp(next.appendage.specular, JELLYFISH_DEFAULT_CONFIG.appendage.specular, 0, 2);
    next.appendage.forceSinglePass = next.appendage.forceSinglePass !== false;
    next.sorting.enabled = next.sorting.enabled !== false;
    next.sorting.baseOrder = clamp(next.sorting.baseOrder, JELLYFISH_DEFAULT_CONFIG.sorting.baseOrder, 0, 100);
    assignConfigInPlace(config, next);
    return config;
}

function normalizePreset(value: unknown, fallback: DetailPreset): DetailPreset {
    return value === "source" || value === "balanced" || value === "quality" || value === "custom"
        ? value
        : fallback;
}

function normalizeJellyfishLookPreset(value: unknown, fallback: JellyfishLookPreset): JellyfishLookPreset {
    return value === "asset"
        || value === "moon_blue"
        || value === "purple_blue"
        || value === "sea_nettle_warm"
        || value === "custom"
        ? value
        : fallback;
}

function normalizeJellyfishDebugMode(value: unknown, fallback: JellyfishLookDebugMode): JellyfishLookDebugMode {
    return value === "production"
        || value === "rim"
        || value === "ridge"
        || value === "sparkle"
        || value === "overdrive"
        ? value
        : fallback;
}

function normalizeJellyfishMotionConfig(source: Partial<JellyfishShaderMotionConfig> | undefined | null): JellyfishShaderMotionConfig {
    const def = JELLYFISH_DEFAULT_CONFIG.motion;
    const next = {
        ...def,
        ...(source && typeof source === "object" ? source : {}),
    };
    next.enabled = next.enabled !== false;
    next.speed = clamp(next.speed, def.speed, 0, 5);
    next.glowMin = clamp(next.glowMin, def.glowMin, 0, 3);
    next.glowMax = clamp(next.glowMax, def.glowMax, 0, 3);
    next.ridgeMin = clamp(next.ridgeMin, def.ridgeMin, 0, 3);
    next.ridgeMax = clamp(next.ridgeMax, def.ridgeMax, 0, 3);
    next.sparkleMin = clamp(next.sparkleMin, def.sparkleMin, 0, 4);
    next.sparkleMax = clamp(next.sparkleMax, def.sparkleMax, 0, 4);
    next.chromaticMin = clamp(next.chromaticMin, def.chromaticMin, 0, 3);
    next.chromaticMax = clamp(next.chromaticMax, def.chromaticMax, 0, 3);
    return next;
}

function cloneConfig<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}

function deepMerge<T>(base: T, source: any): T {
    if (!source || typeof source !== "object") return base;
    Object.keys(source).forEach((key) => {
        const value = source[key];
        if (value && typeof value === "object" && !Array.isArray(value) && (base as any)[key]) {
            deepMerge((base as any)[key], value);
        } else {
            (base as any)[key] = value;
        }
    });
    return base;
}

function assignConfigInPlace(target: any, source: any) {
    Object.keys(source || {}).forEach((key) => {
        const value = source[key];
        if (
            value
            && typeof value === "object"
            && !Array.isArray(value)
            && target[key]
            && typeof target[key] === "object"
            && !Array.isArray(target[key])
        ) {
            assignConfigInPlace(target[key], value);
        } else {
            target[key] = value;
        }
    });
    return target;
}

function normalizeHex(value: unknown, fallback: string) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}
