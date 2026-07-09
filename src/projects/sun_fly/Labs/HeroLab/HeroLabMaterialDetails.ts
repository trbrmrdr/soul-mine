import * as THREE from "three";
import { FolderApi } from "tweakpane";

import options from "../../options";
import { BirdPerformanceDetails } from "../../Components/Characters/Bird/BirdPerformanceDetails";
import { HeroLabAssetProfile } from "./HeroLabConfig";
import { addConfigDescriptionList, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";

type DetailPreset = "source" | "balanced" | "quality" | "custom";

export type HeroLabMaterialDetailsRuntime = {
    profile: string;
    mode: string;
    targets: number;
    materials: number;
    maps: number;
    uv0_meshes: number;
    uv1_meshes: number;
    uv2_meshes: number;
    warning: string;
};

export interface HeroLabMaterialDetails {
    readonly runtime: HeroLabMaterialDetailsRuntime;
    setRenderer?(renderer: THREE.WebGLRenderer | null): void;
    initGUI(parentFolder: FolderApi): void;
    attach(asset: HeroLabAssetProfile, object: any): void;
    detach(): void;
    dispose(): void;
    refresh(save?: boolean): void;
    makePatch(): unknown;
}

type MaterialTarget<Layer extends string> = {
    mesh: THREE.Mesh;
    layer: Layer;
    originalMaterial: THREE.Material | THREE.Material[];
    originalRenderOrder: number;
    originalVisible: boolean;
};

type WhaleLayer = "body" | "eyes" | "tongue" | "baleen";
type JellyfishLayer = "skin_in" | "skin_out" | "heart" | "appendage" | "shell";

export function createHeroLabMaterialDetails(asset: HeroLabAssetProfile): HeroLabMaterialDetails {
    if (asset.id === "bird") return new BirdHeroLabMaterialDetails();
    if (asset.id === "whale") return new WhaleHeroLabMaterialDetails();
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

    setRenderer(renderer: THREE.WebGLRenderer | null) {
        this._details.setRenderer(renderer);
    }

    initGUI(parentFolder: FolderApi) {
        const folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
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
const WHALE_DEFAULT_CONFIG: WhaleMaterialDetailsConfig = {
    enabled: true,
    preset: "quality",
    body: {
        enabled: true,
        roughness: 0.48,
        specular: 0.72,
        env: 0.9,
        normalScale: 0.95,
    },
    eyes: {
        enabled: true,
        tint: false,
        roughness: 0.08,
        specular: 1.25,
        env: 1.45,
        clearcoat: 0.9,
        clearcoatRoughness: 0.045,
        color: "#ffffff",
    },
    mouth: {
        enabled: true,
        tongue: true,
        baleen: true,
        tongueTint: false,
        baleenTint: false,
        tongueColor: "#ff7f8a",
        baleenColor: "#d7c2a5",
        tongueRoughness: 0.38,
        tongueSpecular: 0.78,
        tongueEnv: 0.42,
        baleenRoughness: 0.56,
        baleenSpecular: 0.36,
        baleenEnv: 0.24,
        baleenAlphaTest: 0.22,
        baleenDoubleSide: true,
    },
};

class WhaleHeroLabMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime = createHeroLabMaterialDetailsRuntime();
    readonly config: WhaleMaterialDetailsConfig;
    private _folder: FolderApi | null = null;
    private _object: any = null;
    private _targets: MaterialTarget<WhaleLayer>[] = [];
    private readonly _runtimeMaterials = new Set<THREE.Material>();

    constructor() {
        this.config = normalizeWhaleConfig(options.Read(WHALE_STORAGE_KEY, cloneConfig(WHALE_DEFAULT_CONFIG), true));
    }

    initGUI(parentFolder: FolderApi) {
        this._folder?.dispose?.();
        const folder = this._folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => cloneConfig(WHALE_DEFAULT_CONFIG) as unknown as Record<string, any>,
            tooltip: "Reset whale Character Materials to defaults",
            onReset: () => {
                this.refresh(true);
                options.gui?.refresh?.();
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
            options.gui?.refresh?.();
        };
        const onChange = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const resetGroup = () => {
            this.config.preset = "custom";
            this.refresh(true);
            options.gui?.refresh?.();
        };

        folder.addInput(this.config, "preset", {
            label: "preset",
            options: detailPresetOptions(),
        }).on("change", onPreset);
        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", onChange);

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

const JELLYFISH_STORAGE_KEY = "hero_lab_jellyfish_material_details_config";
const JELLYFISH_DEFAULT_CONFIG: JellyfishMaterialDetailsConfig = {
    enabled: true,
    preset: "quality",
    glass: {
        enabled: true,
        opacity: 0.74,
        alphaTest: 0.02,
        depthWrite: false,
        transmission: 0.52,
        thickness: 0.28,
        ior: 1.12,
        roughness: 0.32,
        specular: 0.86,
        clearcoat: 0.62,
        normalScale: 0.065,
        emissive: 0.52,
        rim: 0.68,
        sparkle: 0.42,
    },
    shell: {
        insideOpacity: 0.62,
        outsideOpacity: 0.78,
        insideBackSide: true,
        outsideFrontSide: true,
    },
    heart: {
        opacity: 0.88,
        roughness: 0.52,
        specular: 0.42,
        emissive: 0.18,
    },
    appendage: {
        opacity: 0.58,
        roughness: 0.4,
        specular: 0.62,
        forceSinglePass: true,
    },
    sorting: {
        enabled: true,
        baseOrder: 30,
    },
};

const JELLYFISH_BUMP_TEXTURES: Record<string, string> = {
    purple_jellyfish: "assets/sun_fly/06- Purple.Striped.Jellyfish/12158ab34d1c4a03ab04fcebec3a2be2_A_Purple_Striped_Jellyfish_bump.png",
    moon_jellyfish: "assets/sun_fly/07- Moon.Jellyfish/942bae4eca2f45a396f41af96e8329e4_A_Moon_Jellyfish_bump.png",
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

    constructor() {
        this.config = normalizeJellyfishConfig(options.Read(JELLYFISH_STORAGE_KEY, cloneConfig(JELLYFISH_DEFAULT_CONFIG), true));
    }

    setRenderer(renderer: THREE.WebGLRenderer | null) {
        this._renderer = renderer;
    }

    initGUI(parentFolder: FolderApi) {
        this._folder?.dispose?.();
        const folder = this._folder = parentFolder.addFolder({
            title: "Character Materials",
            expanded: true,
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
            ],
        });

        const onPreset = (ev: any) => {
            this._applyPreset(`${ev?.value || this.config.preset}` as DetailPreset);
            this.refresh(true);
            options.gui?.refresh?.();
        };
        const onChange = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const resetGroup = () => {
            this.config.preset = "custom";
            this.refresh(true);
            options.gui?.refresh?.();
        };

        folder.addInput(this.config, "preset", {
            label: "preset",
            options: detailPresetOptions(),
        }).on("change", onPreset);
        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", onChange);

        const glass = folder.addFolder({ title: "Glass / Wet Rim", expanded: true });
        addConfigResetButton({
            folder: glass,
            target: this.config.glass,
            getDefaults: () => cloneConfig(JELLYFISH_DEFAULT_CONFIG.glass),
            tooltip: "Reset jellyfish glass defaults",
            onReset: resetGroup,
        });
        glass.addInput(this.config.glass, "enabled", { label: "glass" }).on("change", onChange);
        glass.addInput(this.config.glass, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "alphaTest", { label: "alpha_test", min: 0, max: 0.5, step: 0.005 }).on("change", onChange);
        glass.addInput(this.config.glass, "depthWrite", { label: "depth_write" }).on("change", onChange);
        glass.addInput(this.config.glass, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "clearcoat", { label: "coat", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "normalScale", { label: "bump", min: 0, max: 0.25, step: 0.001 }).on("change", onChange);
        glass.addInput(this.config.glass, "emissive", { label: "emissive", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "rim", { label: "rim", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "sparkle", { label: "sparkle", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "transmission", { label: "fake trans", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        glass.addInput(this.config.glass, "thickness", { label: "rim width", min: 0, max: 1.5, step: 0.01 }).on("change", onChange);

        const shell = folder.addFolder({ title: "Shell Layers", expanded: false });
        addConfigResetButton({
            folder: shell,
            target: this.config.shell,
            getDefaults: () => cloneConfig(JELLYFISH_DEFAULT_CONFIG.shell),
            tooltip: "Reset jellyfish shell defaults",
            onReset: resetGroup,
        });
        shell.addInput(this.config.shell, "insideOpacity", { label: "inside op", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        shell.addInput(this.config.shell, "outsideOpacity", { label: "outside op", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        shell.addInput(this.config.shell, "insideBackSide", { label: "inside back" }).on("change", onChange);
        shell.addInput(this.config.shell, "outsideFrontSide", { label: "outside front" }).on("change", onChange);

        const heart = folder.addFolder({ title: "Heart", expanded: false });
        addConfigResetButton({
            folder: heart,
            target: this.config.heart,
            getDefaults: () => cloneConfig(JELLYFISH_DEFAULT_CONFIG.heart),
            tooltip: "Reset jellyfish heart defaults",
            onReset: resetGroup,
        });
        heart.addInput(this.config.heart, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        heart.addInput(this.config.heart, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        heart.addInput(this.config.heart, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        heart.addInput(this.config.heart, "emissive", { label: "emissive", min: 0, max: 1, step: 0.01 }).on("change", onChange);

        const appendage = folder.addFolder({ title: "Arms / Tentacles", expanded: false });
        addConfigResetButton({
            folder: appendage,
            target: this.config.appendage,
            getDefaults: () => cloneConfig(JELLYFISH_DEFAULT_CONFIG.appendage),
            tooltip: "Reset jellyfish appendage defaults",
            onReset: resetGroup,
        });
        appendage.addInput(this.config.appendage, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        appendage.addInput(this.config.appendage, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        appendage.addInput(this.config.appendage, "specular", { label: "spec", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        appendage.addInput(this.config.appendage, "forceSinglePass", { label: "single" }).on("change", onChange);

        const sorting = folder.addFolder({ title: "Sorting / Depth", expanded: false });
        sorting.addInput(this.config.sorting, "enabled", { label: "order" }).on("change", onChange);
        sorting.addInput(this.config.sorting, "baseOrder", { label: "base", min: 0, max: 100, step: 1 }).on("change", onChange);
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
        });

        this._syncRuntime(this.config.preset);
        if (save) this._save();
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

        const normalTexture = src.normalMap ?? src.bumpMap ?? this._bumpTexture;
        if (normalTexture && layer !== "heart") {
            mat.normalMap = src.normalMap ?? null;
            mat.bumpMap = src.normalMap ? null : normalTexture;
            mat.bumpScale = this.config.glass.normalScale;
            mat.normalScale = src.normalScale?.clone?.() ?? new THREE.Vector2(this.config.glass.normalScale, this.config.glass.normalScale);
            if (mat.normalScale?.setScalar) mat.normalScale.setScalar(this.config.glass.normalScale);
        }

        markProfileMaterial(material);
        patchJellyfishSurface(material, {
            rim: layer === "heart" ? this.config.glass.rim * 0.25 : this.config.glass.rim,
            sparkle: this._sparkleForLayer(layer),
            specular: layer === "appendage" ? this.config.appendage.specular : this.config.glass.specular,
            fakeTransmission: layer === "heart" ? 0 : this.config.glass.transmission,
            rimWidth: this.config.glass.thickness,
            wetEdge: layer === "heart" ? this.config.glass.clearcoat * 0.2 : this.config.glass.clearcoat,
        });
        material.needsUpdate = true;
        return material;
    }

    private _applyPreset(preset: DetailPreset) {
        this.config.preset = preset;
        if (preset === "source" || preset === "custom") return;
        const next = cloneConfig(JELLYFISH_DEFAULT_CONFIG);
        next.enabled = this.config.enabled;
        next.preset = preset;
        if (preset === "balanced") {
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

    private _ensureBumpTexture() {
        if (this._bumpTexture || !this._assetId) return;
        const path = JELLYFISH_BUMP_TEXTURES[this._assetId];
        if (!path) return;
        const texture = new THREE.TextureLoader().load(path);
        texture.name = `hero_lab_${this._assetId}_bump`;
        texture.colorSpace = THREE.NoColorSpace;
        texture.flipY = false;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.max(1, Math.min(8, this._renderer?.capabilities?.getMaxAnisotropy?.() ?? 1));
        texture.needsUpdate = true;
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

    private _sparkleForLayer(layer: JellyfishLayer) {
        if (layer === "heart") return this.config.glass.sparkle * 0.16;
        if (layer === "appendage") return this.config.glass.sparkle * 0.24;
        if (layer === "skin_in") return this.config.glass.sparkle * 0.55;
        return this.config.glass.sparkle;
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
        this.runtime.warning = this._targets.length ? "" : "jellyfish targets missing";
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

function patchJellyfishSurface(material: THREE.Material, config: {
    rim: number;
    sparkle: number;
    specular: number;
    fakeTransmission: number;
    rimWidth: number;
    wetEdge: number;
}) {
    const mat = material as any;
    const baseCompile = mat.userData?.heroLabJellyBaseOnBeforeCompile || material.onBeforeCompile;
    const baseKey = mat.userData?.heroLabJellyBaseProgramKey || material.customProgramCacheKey;
    mat.userData = mat.userData || {};
    mat.userData.heroLabJellyBaseOnBeforeCompile = baseCompile;
    mat.userData.heroLabJellyBaseProgramKey = baseKey;

    const patchKey = `jelly:${config.rim}:${config.sparkle}:${config.specular}:${config.fakeTransmission}:${config.rimWidth}:${config.wetEdge}`;
    material.onBeforeCompile = (shader, renderer) => {
        shader.uniforms.heroLabJellyRim = { value: config.rim };
        shader.uniforms.heroLabJellySparkle = { value: config.sparkle };
        shader.uniforms.heroLabJellySpecular = { value: config.specular };
        shader.uniforms.heroLabJellyFakeTransmission = { value: config.fakeTransmission };
        shader.uniforms.heroLabJellyRimWidth = { value: config.rimWidth };
        shader.uniforms.heroLabJellyWetEdge = { value: config.wetEdge };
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
            `,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <output_fragment>",
            `
            float heroLabFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
            float heroLabRimPower = mix(3.4, 1.35, clamp(heroLabJellyRimWidth / 1.5, 0.0, 1.0));
            float heroLabEdge = pow(1.0 - clamp(heroLabFacing, 0.0, 1.0), heroLabRimPower);
            float heroLabSoftInner = smoothstep(0.0, 0.95, 1.0 - heroLabEdge);
            float heroLabSpark = 0.0;
            #ifdef USE_MAP
                vec2 heroLabUv = vMapUv;
                float heroLabWaveA = sin(heroLabUv.x * 72.0 + heroLabUv.y * 13.0);
                float heroLabWaveB = sin(heroLabUv.y * 61.0 - heroLabUv.x * 9.0);
                float heroLabWaveC = sin(dot(heroLabUv, vec2(47.0, 69.0)));
                float heroLabFilament = smoothstep(0.9, 1.0, heroLabWaveA * heroLabWaveB * 0.5 + 0.5);
                float heroLabFine = smoothstep(0.965, 1.0, heroLabWaveC * 0.5 + 0.5);
                heroLabSpark = (heroLabFilament * 0.72 + heroLabFine * 0.28) * smoothstep(0.16, 1.0, heroLabEdge + 0.12);
            #endif
            outgoingLight += vec3(0.42, 0.72, 1.08) * heroLabSoftInner * heroLabJellyFakeTransmission * 0.34;
            outgoingLight += vec3(0.56, 0.86, 1.18) * heroLabEdge * (heroLabJellyRim + heroLabJellyWetEdge * 0.7);
            outgoingLight += vec3(0.88, 0.96, 1.0) * heroLabSpark * heroLabJellySparkle * heroLabJellySpecular;
            diffuseColor.a = clamp(diffuseColor.a + heroLabEdge * heroLabJellyFakeTransmission * 0.12, 0.0, 1.0);
            #include <output_fragment>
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
    next.glass.emissive = clamp(next.glass.emissive, JELLYFISH_DEFAULT_CONFIG.glass.emissive, 0, 2);
    next.glass.rim = clamp(next.glass.rim, JELLYFISH_DEFAULT_CONFIG.glass.rim, 0, 3);
    next.glass.sparkle = clamp(next.glass.sparkle, JELLYFISH_DEFAULT_CONFIG.glass.sparkle, 0, 3);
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
