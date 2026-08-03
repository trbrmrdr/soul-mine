import * as THREE from "three";
import { FolderApi } from "tweakpane";

import options from "../../options";
import { getSunFlyCharacterStorageKey } from "../../RuntimeConfig/SunFlyStorageKeys";
import {
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    registerTweakpaneProjectSaveOwner,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { HeroLabAssetProfile } from "./HeroLabConfig";
import type {
    HeroLabMaterialDetails,
    HeroLabMaterialDetailsRuntime,
} from "./HeroLabMaterialDetails";
import {
    createHeroLabCheetahMaterialDefaults,
    HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY,
    HeroLabCheetahMaterialConfig,
    HeroLabCheetahMaterialPreset,
    normalizeHeroLabCheetahMaterialConfig,
} from "./HeroLabCharacterMaterialDefaults";

type MaterialSnapshot = {
    wireframe?: boolean;
    roughness?: number;
    metalness?: number;
    envMapIntensity?: number;
    transparent: boolean;
    opacity: number;
    alphaTest: number;
    depthWrite: boolean;
    side: THREE.Side;
};

type MaterialTarget = {
    mesh: THREE.Mesh;
    material: THREE.Material;
    fur: boolean;
};

const PRESET_OPTIONS: Record<string, HeroLabCheetahMaterialPreset> = {
    source: "source",
    quality: "quality",
    wireframe: "wireframe",
    custom: "custom",
};

/**
 * Cheetah has no production material-details component yet. This laboratory
 * profile keeps every authored texture and only exposes safe material tuning
 * on cloned Studio resources, so it can later be promoted as a real profile.
 */
export class HeroLabCheetahMaterialDetails implements HeroLabMaterialDetails {
    readonly runtime: HeroLabMaterialDetailsRuntime = createRuntime();
    config: HeroLabCheetahMaterialConfig = createHeroLabCheetahMaterialDefaults();

    private _assetId = "cheetah";
    private _scene: THREE.Object3D | null = null;
    private readonly _targets: MaterialTarget[] = [];
    private readonly _snapshots = new Map<THREE.Material, MaterialSnapshot>();
    private _afterRefresh: (() => void) | null = null;

    setAfterRefresh(callback: (() => void) | null) {
        this._afterRefresh = callback;
    }

    initGUI(parentFolder: FolderApi) {
        const folder = parentFolder.addFolder({
            title: "Cheetah Materials",
            expanded: true,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: () => getSunFlyCharacterStorageKey(
                options.getCharacterConfigId(this._assetId),
                HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY,
            ),
        });
        const onChange = () => {
            this.config.preset = "custom";
            this.refresh(true);
        };
        const onPreset = () => {
            this._applyPreset(this.config.preset);
            this.refresh(true);
            options.gui?.refresh?.();
        };

        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", () => this.refresh(true));
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            onChange: () => this.refresh(true),
            tooltip: "Cheetah Materials",
        });
        folder.addInput(this.config, "preset", {
            label: "preset",
            options: PRESET_OPTIONS,
        }).on("change", onPreset);

        const body = folder.addFolder({ title: "Body", expanded: true });
        body.addInput(this.config.body, "enabled", { label: "enabled" }).on("change", onChange);
        body.addInput(this.config.body, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "metalness", { label: "metal", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "environment", { label: "env", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        body.addInput(this.config.body, "wireframe", { label: "wireframe" }).on("change", onChange);

        const fur = folder.addFolder({ title: "Fur Cards", expanded: true });
        fur.addInput(this.config.fur, "enabled", { label: "enabled" }).on("change", onChange);
        fur.addInput(this.config.fur, "roughness", { label: "rough", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        fur.addInput(this.config.fur, "metalness", { label: "metal", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        fur.addInput(this.config.fur, "environment", { label: "env", min: 0, max: 3, step: 0.01 }).on("change", onChange);
        fur.addInput(this.config.fur, "opacity", { label: "opacity", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        fur.addInput(this.config.fur, "alphaTest", { label: "alpha test", min: 0, max: 1, step: 0.005 }).on("change", onChange);
        fur.addInput(this.config.fur, "doubleSide", { label: "double side" }).on("change", onChange);
        fur.addInput(this.config.fur, "wireframe", { label: "wireframe" }).on("change", onChange);

        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this.runtime,
            monitors: [
                { key: "profile", label: "profile" },
                { key: "mode", label: "mode" },
                { key: "targets", label: "meshes" },
                { key: "materials", label: "materials" },
                { key: "maps", label: "source maps" },
                { key: "uv0_meshes", label: "uv0" },
                { key: "uv2_meshes", label: "uv2" },
            ],
            items: [
                {
                    name: "authored maps",
                    desc: "Профиль не заменяет текстуры гепарда: map/normal/roughness/alpha остаются из glTF. Меняются только параметры cloned Studio-material.",
                },
                {
                    name: "fur cards",
                    desc: "Fur_0 настраивается отдельно от тела; wireframe показывает реальную ribbon-топологию карточек.",
                },
            ],
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createHeroLabCheetahMaterialDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Cheetah Materials",
            onReset: () => this.refresh(true),
        });
    }

    attach(asset: HeroLabAssetProfile, object: any) {
        this.detach();
        this._assetId = asset.id;
        this._scene = (object?.scene ?? object) as THREE.Object3D | null;
        this.config = normalizeHeroLabCheetahMaterialConfig(
            options.Read(
                HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY,
                createHeroLabCheetahMaterialDefaults(),
                true,
            ),
        );
        if (!this._scene) return;

        this._scene.traverse((object3d: any) => {
            const mesh = object3d as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const meshName = `${mesh.name || ""}`.toLowerCase();
            materials.forEach((material: THREE.Material) => {
                if (!material) return;
                if (!this._snapshots.has(material)) this._snapshots.set(material, snapshotMaterial(material));
                const materialName = `${material.name || ""}`.toLowerCase();
                this._targets.push({
                    mesh,
                    material,
                    fur: /fur|hair/.test(`${meshName} ${materialName}`),
                });
            });
        });
        this.refresh(false);
    }

    detach() {
        this._restoreSource();
        this._targets.length = 0;
        this._snapshots.clear();
        this._scene = null;
        this.runtime.profile = "cheetah";
        this.runtime.mode = "detached";
        this.runtime.targets = 0;
        this.runtime.materials = 0;
    }

    dispose() {
        this.detach();
        this._afterRefresh = null;
    }

    refresh(save = true) {
        const normalized = normalizeHeroLabCheetahMaterialConfig(this.config);
        this.config.enabled = normalized.enabled;
        this.config.preset = normalized.preset;
        Object.assign(this.config.body, normalized.body);
        Object.assign(this.config.fur, normalized.fur);
        if (save) options.Set(HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY, this.config);
        this._restoreSource();
        if (this.config.enabled && this.config.preset !== "source") {
            this._targets.forEach((target) => this._applyTarget(target));
        }
        this._syncRuntime();
        this._afterRefresh?.();
    }

    makePatch() {
        return {
            profile: "cheetah",
            materialDetails: this.config,
        };
    }

    private _applyPreset(preset: HeroLabCheetahMaterialPreset) {
        if (preset === "source" || preset === "custom") return;
        const defaults = createHeroLabCheetahMaterialDefaults();
        this.config.body = { ...defaults.body };
        this.config.fur = { ...defaults.fur };
        if (preset === "wireframe") {
            this.config.body.wireframe = true;
            this.config.fur.wireframe = true;
            this.config.fur.opacity = 1;
            this.config.fur.alphaTest = 0;
        }
    }

    private _applyTarget(target: MaterialTarget) {
        const section = target.fur ? this.config.fur : this.config.body;
        if (!section.enabled) return;
        const material = target.material as any;
        if ("roughness" in material) material.roughness = section.roughness;
        if ("metalness" in material) material.metalness = section.metalness;
        if ("envMapIntensity" in material) material.envMapIntensity = section.environment;
        if ("wireframe" in material) material.wireframe = section.wireframe;
        if (target.fur) {
            material.opacity = this.config.fur.opacity;
            material.alphaTest = this.config.fur.alphaTest;
            material.transparent = material.transparent || this.config.fur.opacity < 0.999;
            material.side = this.config.fur.doubleSide ? THREE.DoubleSide : THREE.FrontSide;
        }
        target.material.needsUpdate = true;
    }

    private _restoreSource() {
        this._snapshots.forEach((snapshot, material) => restoreMaterial(material, snapshot));
    }

    private _syncRuntime() {
        const uniqueMaterials = new Set(this._targets.map((target) => target.material));
        const uniqueMeshes = new Set(this._targets.map((target) => target.mesh));
        this.runtime.profile = "cheetah";
        this.runtime.mode = !this.config.enabled ? "source" : this.config.preset;
        this.runtime.targets = uniqueMeshes.size;
        this.runtime.materials = uniqueMaterials.size;
        this.runtime.maps = [...uniqueMaterials].reduce((sum, material) => sum + countMaterialMaps(material), 0);
        this.runtime.shader_key = `cheetah:${this.runtime.mode}`;
        this.runtime.overlays = 0;
        this.runtime.warning = this._targets.length > 0 ? "" : "cheetah materials not attached";
        this.runtime.uv0_meshes = 0;
        this.runtime.uv1_meshes = 0;
        this.runtime.uv2_meshes = 0;
        uniqueMeshes.forEach((mesh) => {
            const geometry = mesh.geometry;
            if (geometry?.getAttribute("uv")) this.runtime.uv0_meshes++;
            if (geometry?.getAttribute("uv1")) this.runtime.uv1_meshes++;
            if (geometry?.getAttribute("uv2")) this.runtime.uv2_meshes++;
        });
    }
}

function createRuntime(): HeroLabMaterialDetailsRuntime {
    return {
        profile: "cheetah",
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

function snapshotMaterial(material: THREE.Material): MaterialSnapshot {
    const source = material as any;
    return {
        wireframe: "wireframe" in source ? source.wireframe === true : undefined,
        roughness: Number.isFinite(source.roughness) ? source.roughness : undefined,
        metalness: Number.isFinite(source.metalness) ? source.metalness : undefined,
        envMapIntensity: Number.isFinite(source.envMapIntensity) ? source.envMapIntensity : undefined,
        transparent: material.transparent,
        opacity: material.opacity,
        alphaTest: material.alphaTest,
        depthWrite: material.depthWrite,
        side: material.side,
    };
}

function restoreMaterial(material: THREE.Material, snapshot: MaterialSnapshot) {
    const target = material as any;
    if (snapshot.wireframe != null && "wireframe" in target) target.wireframe = snapshot.wireframe;
    if (snapshot.roughness != null && "roughness" in target) target.roughness = snapshot.roughness;
    if (snapshot.metalness != null && "metalness" in target) target.metalness = snapshot.metalness;
    if (snapshot.envMapIntensity != null && "envMapIntensity" in target) target.envMapIntensity = snapshot.envMapIntensity;
    material.transparent = snapshot.transparent;
    material.opacity = snapshot.opacity;
    material.alphaTest = snapshot.alphaTest;
    material.depthWrite = snapshot.depthWrite;
    material.side = snapshot.side;
    material.needsUpdate = true;
}

function countMaterialMaps(material: THREE.Material) {
    const source = material as any;
    const keys = [
        "map",
        "normalMap",
        "roughnessMap",
        "metalnessMap",
        "alphaMap",
        "emissiveMap",
        "aoMap",
        "bumpMap",
        "specularMap",
    ];
    return keys.reduce((sum, key) => sum + (source[key]?.isTexture ? 1 : 0), 0);
}
