
import BaseAssetLoader from '../../base/BaseAssetLoader';
import { addTexture, getTextureSource, textures, waitForTexturesReady } from '../../base/TextureLoader';
import options from './options';
import { BirdProfile } from './Components/Characters/Bird/BirdProfile';
import { CheetahProfile } from './Components/Characters/Cheetah/CheetahProfile';
import { PlatypusProfile } from './Components/Characters/Platypus/PlatypusProfile';
import { SparrowProfile } from './Components/Characters/Sparrow/SparrowProfile';
import { WhaleProfile } from './Components/Characters/Whale/WhaleProfile';
import { getCharacterProfile } from './Components/Characters/CharacterProfiles';
import { CharacterProfile } from './Components/Characters/CharacterProfile';
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { apply_KHR_Material_GLTF, KHRMaterialProfileName } from '../../helper/ThreeHelper';
import * as THREE from 'three';

const fCache = options.hasDebug ? `?${Date.now()}` : ``

type AssetSource = {
    name: string;
    src: string;
};

type BackgroundPreloadConfig = {
    enabled: boolean;
    mobile: boolean;
    characters: boolean;
    creatures: boolean;
    trees: boolean;
};

export default class AssetLoader_sf extends BaseAssetLoader {
    private static readonly characterProfiles: CharacterProfile[] = [
        BirdProfile,
        WhaleProfile,
        SparrowProfile,
        PlatypusProfile,
        CheetahProfile,
    ];
    private static readonly pendingLoads = new Map<string, Promise<any>>();
    private static backgroundQueue: AssetSource[] = [];
    private static backgroundPreloadStarted = false;
    private static backgroundPreloadActive = false;
    private static readonly backgroundPreloadDelay = 350;
    private static readonly materialTextureKeys = [
        "map",
        "alphaMap",
        "normalMap",
        "roughnessMap",
        "metalnessMap",
        "specularMap",
        "specularColorMap",
        "emissiveMap",
        "aoMap",
        "bumpMap",
        "displacementMap",
        "lightMap",
        "envMap",
        "sheenColorMap",
        "transmissionMap",
    ];


    static three_map = {
        //"#e2c41c"
        "dreamweaver_tree-yellow": {
            src: `assets/sun_fly/VEGETATION_TREE/dreamweaver_tree-yellow/scene.gltf` + fCache,
        },

        // "#00ff3c"
        "nimbus_willow_tree-green2": {
            src: `assets/sun_fly/VEGETATION_TREE/nimbus_willow_tree-green2/scene.gltf` + fCache,
        },

        // //"#ff0000"
        "riverwood_tree-red": {
            src: `assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/scene.gltf` + fCache,
        },

        // //"#9000ff"
        "violet_elm_tree-blue-p": {

            src: `assets/sun_fly/VEGETATION_TREE/violet_elm_tree-blue-p/scene.gltf` + fCache,
        },

         //"#c4d1cf"
        "pale_radiance_tree-white": {
            src: `assets/sun_fly/VEGETATION_TREE/pale_radiance_tree-white/scene.gltf`+fCache,
        },
        "ghostleaf_tree-white": {
            src: `assets/sun_fly/VEGETATION_TREE/ghostleaf_tree-white/scene.gltf`+fCache,
        },

        // //"#e100ff"
        "moonlight_ash_tree-pink": {
            src: `assets/sun_fly/VEGETATION_TREE/moonlight_ash_tree-pink/scene.gltf`+fCache,
        },
        // "#1ad614" аркой
        "nimbus_willow_2_tree-green": {
            src: `assets/sun_fly/VEGETATION_TREE/nimbus_willow_2_tree-green/scene.gltf`+fCache,
        },
        "scarlet_maple_tree-red": {
            src: `assets/sun_fly/VEGETATION_TREE/scarlet_maple_tree-red/scene.gltf`+fCache,
        },
        "whispering_elm_tree-blue-p": {
            src: `assets/sun_fly/VEGETATION_TREE/whispering_elm_tree-blue-p/scene.gltf`+fCache,
        },
    };

    static creature_map = {
        "purple_jellyfish": {
            src: `assets/sun_fly/06- Purple.Striped.Jellyfish/81be051e683646d3922b2f6e71eafa11_Textured.gltf` + fCache,
        },
        "moon_jellyfish": {
            src: `assets/sun_fly/07- Moon.Jellyfish/950707db46634dd7ad3cadb0eb749ab3_Textured.gltf` + fCache,
        },
    };

    static override  sources = [
        {
            name: BirdProfile.assetName,
            src: BirdProfile.assetSrc + fCache,
            // src: `assets/sun_fly/04- Humpback.Whale/model.gltf` + fCache,
        },
        // {
        //     name: 'three',
        //     src: `assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/scene.gltf`+fCache,
        // },
    ]


    constructor() {
        super()

    }


    public static load(callback: () => void, traverseObj = () => { }, no_traverse = true) {
        const profile = getCharacterProfile(options.getCharacterConfigId(BirdProfile.id));
        AssetLoader_sf.loadCharacter(profile.id, traverseObj, no_traverse)
            .catch((err) => {
                console.error(`[AssetLoader_sf] initial character failed: ${profile.id}`, err);
                if (profile.id === BirdProfile.id) return null;
                return AssetLoader_sf.loadCharacter(BirdProfile.id, traverseObj, no_traverse);
            })
            .catch((err) => {
                console.error(`[AssetLoader_sf] fallback character failed: ${BirdProfile.id}`, err);
                return null;
            })
            .finally(() => {
                callback();
            });
    }

    public static loadCharacter(id: string, traverseObj = null, no_traverse = true) {
        const profile = getCharacterProfile(id);
        return AssetLoader_sf.loadAsset({
            name: profile.assetName,
            src: AssetLoader_sf.withCache(profile.assetSrc),
        }, traverseObj, no_traverse);
    }

    public static preloadBackground() {
        if (AssetLoader_sf.backgroundPreloadStarted) return;

        const preloadConfig = AssetLoader_sf.getBackgroundPreloadConfig();
        if (!preloadConfig.enabled) return;
        if (AssetLoader_sf.isMobileRuntime() && !preloadConfig.mobile) return;

        AssetLoader_sf.backgroundPreloadStarted = true;
        AssetLoader_sf.backgroundQueue = AssetLoader_sf.getBackgroundSources(preloadConfig)
            .filter(item => !AssetLoader_sf.assets[item.name] && !AssetLoader_sf.pendingLoads.has(item.name));

        AssetLoader_sf.scheduleNextBackgroundLoad();
    }

    public static loadTreeModel(name: string) {
        const source = AssetLoader_sf.three_map[name];
        if (!source) return Promise.reject(new Error(`Unknown tree asset: ${name}`));
        return AssetLoader_sf.loadAsset({ name, src: source.src }, null, true);
    }

    public static loadCreatureModel(name: string) {
        const source = AssetLoader_sf.creature_map[name];
        if (!source) return Promise.reject(new Error(`Unknown creature asset: ${name}`));
        return AssetLoader_sf.loadAsset({ name, src: source.src }, null, true);
    }

    public static loadAsset(item: AssetSource, traverseObj = null, no_traverse = true) {
        const cached = AssetLoader_sf.assets[item.name];
        if (cached) return AssetLoader_sf.waitForCachedAssetReady(cached);

        const pending = AssetLoader_sf.pendingLoads.get(item.name);
        if (pending) return pending;

        const promise = AssetLoader_sf.loadSource(item, traverseObj, no_traverse)
            .then((gltf) => {
                AssetLoader_sf.pendingLoads.delete(item.name);
                return gltf;
            })
            .catch((err) => {
                AssetLoader_sf.pendingLoads.delete(item.name);
                throw err;
            });

        AssetLoader_sf.pendingLoads.set(item.name, promise);
        return promise;
    }

    public static unloadAsset(name: string) {
        const asset = AssetLoader_sf.assets[name];
        if (!asset) return false;

        const scene = (asset as any).scene ?? asset;
        AssetLoader_sf.disposeObjectTree(scene);

        Object.keys(AssetLoader_sf.assets).forEach((key) => {
            if (AssetLoader_sf.assets[key] === asset || AssetLoader_sf.assets[key] === scene) {
                delete AssetLoader_sf.assets[key];
            }
        });
        return true;
    }

    private static scheduleNextBackgroundLoad() {
        if (typeof window === "undefined") return;
        if (AssetLoader_sf.backgroundPreloadActive) return;
        if (!AssetLoader_sf.backgroundQueue.length) return;

        const run = () => {
            if (!AssetLoader_sf.backgroundQueue.length) return;
            if (typeof document !== "undefined" && document.visibilityState !== "visible") {
                window.setTimeout(() => AssetLoader_sf.scheduleNextBackgroundLoad(), 1000);
                return;
            }

            const item = AssetLoader_sf.backgroundQueue.shift();
            if (!item) return;
            if (AssetLoader_sf.assets[item.name]) {
                AssetLoader_sf.scheduleNextBackgroundLoad();
                return;
            }

            AssetLoader_sf.backgroundPreloadActive = true;
            AssetLoader_sf.loadAsset(item, null, true)
                .catch((err) => console.warn(`[AssetLoader_sf] background asset failed: ${item.name}`, err))
                .finally(() => {
                    AssetLoader_sf.backgroundPreloadActive = false;
                    window.setTimeout(
                        () => AssetLoader_sf.scheduleNextBackgroundLoad(),
                        AssetLoader_sf.backgroundPreloadDelay,
                    );
                });
        };

        if (typeof window !== "undefined" && "requestIdleCallback" in window) {
            (window as any).requestIdleCallback((deadline) => {
                if (deadline.timeRemaining && deadline.timeRemaining() < 8 && !deadline.didTimeout) {
                    window.setTimeout(() => AssetLoader_sf.scheduleNextBackgroundLoad(), 120);
                    return;
                }
                run();
            }, { timeout: 1500 });
            return;
        }

        window.setTimeout(run, AssetLoader_sf.backgroundPreloadDelay);
    }

    private static getBackgroundSources(config: BackgroundPreloadConfig): AssetSource[] {
        const seen = new Set<string>();
        const sources: AssetSource[] = [];
        const push = (item: AssetSource) => {
            if (seen.has(item.name)) return;
            seen.add(item.name);
            sources.push(item);
        };

        if (config.characters) {
            AssetLoader_sf.characterProfiles.forEach(profile => {
                push({
                    name: profile.assetName,
                    src: AssetLoader_sf.withCache(profile.assetSrc),
                });
            });
        }
        if (config.creatures) {
            Object.keys(AssetLoader_sf.creature_map).forEach(name => {
                push({
                    name,
                    src: AssetLoader_sf.creature_map[name].src,
                });
            });
        }
        if (config.trees) {
            Object.keys(AssetLoader_sf.three_map).forEach(name => {
                push({
                    name,
                    src: AssetLoader_sf.three_map[name].src,
                });
            });
        }

        return sources;
    }

    private static getBackgroundPreloadConfig(): BackgroundPreloadConfig {
        const config = (options.base as any)?.assetPreload ?? {};
        return {
            enabled: config.enabled === true,
            mobile: config.mobile === true,
            characters: config.characters !== false,
            creatures: config.creatures !== false,
            trees: config.trees !== false,
        };
    }

    private static isMobileRuntime() {
        const userAgent = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
        return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent);
    }

    private static disposeObjectTree(root: any) {
        const disposeMaterial = (material: any) => {
            if (!material) return;
            [
                "map",
                "alphaMap",
                "aoMap",
                "bumpMap",
                "displacementMap",
                "emissiveMap",
                "envMap",
                "lightMap",
                "metalnessMap",
                "normalMap",
                "roughnessMap",
                "specularMap",
                "transmissionMap",
            ].forEach((key) => {
                material[key]?.dispose?.();
            });
            material.dispose?.();
        };

        const visit = (object: any) => {
            object?.geometry?.dispose?.();
            if (Array.isArray(object?.material)) {
                object.material.forEach(disposeMaterial);
            } else {
                disposeMaterial(object?.material);
            }
        };

        if (root?.traverse) {
            root.traverse(visit);
        } else {
            visit(root);
        }
    }

    private static loadSource(item: AssetSource, traverseObj = null, no_traverse = true) {
        const loader = new GLTFLoader();
        const dracoLoader = new DRACOLoader();
        loader.setDRACOLoader(dracoLoader);

        return new Promise((resolve, reject) => {
            loader.load(item.src, (gltf) => {
                Promise.resolve()
                    .then(async () => {
                        const mesh = gltf.scene.children[0];
                        const profileName = AssetLoader_sf.getMaterialProfileName(item.src);

                        apply_KHR_Material_GLTF(gltf, textures, addTexture, undefined, {
                            profile: profileName
                        });

                        if (!no_traverse) {
                            gltf.scene.traverse((object) => {
                                //@ts-ignore
                                if (object.material) {
                                    //@ts-ignore
                                    const material = object.material as THREE.Material;
                                    material.side = THREE.DoubleSide;
                                }
                                if (traverseObj) traverseObj(object);
                            });
                        }

                        await AssetLoader_sf.waitForAssetTexturesReady(gltf, item.name);

                        AssetLoader_sf.assets[item.name] = gltf;
                        if (mesh?.name) {
                            AssetLoader_sf.assets[mesh.name] = gltf.scene;
                        }
                        resolve(gltf);
                    })
                    .catch(reject)
                    .finally(() => {
                        dracoLoader.dispose();
                    });
            }, undefined, (err) => {
                dracoLoader.dispose();
                reject(err);
            });
        });
    }

    private static waitForCachedAssetReady(asset: any) {
        const promise = asset?.userData?.textureReadyPromise;
        if (promise && typeof promise.then === "function") {
            return promise.then(() => asset);
        }
        return Promise.resolve(asset);
    }

    private static async waitForAssetTexturesReady(gltf: any, assetName: string) {
        const readyPromise = AssetLoader_sf.createTextureReadyPromise(gltf, assetName);
        gltf.userData = gltf.userData || {};
        gltf.scene.userData = gltf.scene.userData || {};
        gltf.userData.textureReady = false;
        gltf.scene.userData.textureReady = false;
        gltf.userData.textureReadyPromise = readyPromise;
        gltf.scene.userData.textureReadyPromise = readyPromise;

        await readyPromise;

        gltf.userData.textureReady = true;
        gltf.scene.userData.textureReady = true;
        return gltf;
    }

    private static async createTextureReadyPromise(gltf: any, assetName: string) {
        const materialTextures = AssetLoader_sf.collectMaterialTextures(gltf?.scene);
        try {
            await waitForTexturesReady(materialTextures);
        } catch (error) {
            const pending = materialTextures
                .map((texture) => getTextureSource(texture))
                .filter(Boolean)
                .join(", ");
            console.warn(`[AssetLoader_sf] material textures failed before showing asset: ${assetName}${pending ? ` (${pending})` : ""}`, error);
            throw error;
        }
    }

    private static collectMaterialTextures(scene: THREE.Object3D | null | undefined) {
        const result: THREE.Texture[] = [];
        const seen = new Set<THREE.Texture>();
        const add = (texture: any) => {
            if (!texture?.isTexture || seen.has(texture)) return;
            seen.add(texture);
            result.push(texture);
        };

        scene?.traverse((object: any) => {
            if (!object?.material) return;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => {
                AssetLoader_sf.materialTextureKeys.forEach((key) => add(material?.[key]));
            });
        });

        return result;
    }

    private static getMaterialProfileName(src: string): KHRMaterialProfileName {
        const sourceNoQuery = typeof src === "string" ? src.split("?")[0].toLowerCase() : "";

        if (/kingfisher|common\.kingfisher|glb_common_kingfisher/.test(sourceNoQuery)) {
            return "kingfisher";
        }
        if (/whale|humpback/.test(sourceNoQuery)) {
            return "whale";
        }
        if (/sparrow|eurasian\.tree\.sparrow|treesparrow/.test(sourceNoQuery)) {
            return "sparrow";
        }
        if (/platypus/.test(sourceNoQuery)) {
            return "platypus";
        }
        if (/cheetah/.test(sourceNoQuery)) {
            return "cheetah";
        }

        return "default";
    }

    private static withCache(src: string) {
        if (!fCache || src.includes("?")) return src;
        return src + fCache;
    }

}

export { BaseAssetLoader as AssetLoader };
