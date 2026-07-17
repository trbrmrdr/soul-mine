import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader";

import AssetLoader_sf from "../../AssetLoader_sf";
import {
    SeedThreeTreeProvider,
    type SeedThreeCatalogResource,
    type TreeAssetModel,
    type TreeAssetProviderId,
    type TreeAssetTier,
} from "./SeedThreeTrees/SeedThreeTreeProvider";

export type {
    SeedThreeCatalogResource,
    TreeAssetModel,
    TreeAssetProviderId,
    TreeAssetTier,
} from "./SeedThreeTrees/SeedThreeTreeProvider";

export type TreeAssetRegistryConfig = {
    seedThreeEnabled: boolean;
    seedThreeManifestUrl: string;
    seedThreeConcurrency: number;
};

const DEFAULT_CONFIG: TreeAssetRegistryConfig = {
    seedThreeEnabled: false,
    seedThreeManifestUrl: "/__seedthree-packs__/manifest.json",
    seedThreeConcurrency: 1,
};

function providerForSpecies(name: string): TreeAssetProviderId {
    return String(name).toLowerCase().startsWith("seedthree-") ? "seedthree" : "legacy";
}

function legacyRevision(name: string) {
    const source = (AssetLoader_sf.three_map as Record<string, { src?: string }>)[name];
    return source?.src ? `legacy:${source.src}` : `legacy:${name}`;
}

function createLegacyModel(name: string, gltf: GLTF): TreeAssetModel {
    return {
        name,
        provider: "legacy",
        revision: legacyRevision(name),
        gltf,
        // Текущий legacy runtime использует одну полную GLTF во всех полосах.
        lods: {
            near: gltf,
            mid: gltf,
            far: gltf,
        },
    };
}

/**
 * Единая точка доступа к tree assets. Registry не владеет размещением, чанками,
 * density или LOD-решением: эти обязанности остаются у TreeChunkLodRenderer.
 */
export class TreeAssetRegistry {
    readonly seedThree: SeedThreeTreeProvider;
    readonly runtime;

    private readonly _legacyModels = new Map<string, TreeAssetModel>();
    private readonly _legacyPending = new Map<string, Promise<TreeAssetModel | null>>();
    private _config: TreeAssetRegistryConfig = { ...DEFAULT_CONFIG };
    private _disposed = false;

    constructor(config: Partial<TreeAssetRegistryConfig> = {}) {
        this._config = this._normalizeConfig(config);
        this.seedThree = new SeedThreeTreeProvider({
            manifestUrl: this._config.seedThreeManifestUrl,
            concurrency: this._config.seedThreeConcurrency,
        });
        this.runtime = this.seedThree.runtime;
        this.seedThree.configure(this._config.seedThreeEnabled, {
            manifestUrl: this._config.seedThreeManifestUrl,
            concurrency: this._config.seedThreeConcurrency,
        });
    }

    configure(config: Partial<TreeAssetRegistryConfig> | boolean) {
        if (this._disposed) return;
        const patch = typeof config === "boolean" ? { seedThreeEnabled: config } : config;
        this._config = this._normalizeConfig({ ...this._config, ...patch });
        this.seedThree.configure(this._config.seedThreeEnabled, {
            manifestUrl: this._config.seedThreeManifestUrl,
            concurrency: this._config.seedThreeConcurrency,
        });
    }

    isProviderEnabled(providerOrSpecies: TreeAssetProviderId | string) {
        const provider = providerOrSpecies === "legacy" || providerOrSpecies === "seedthree"
            ? providerOrSpecies
            : providerForSpecies(providerOrSpecies);
        return !this._disposed && (provider === "legacy" || this.seedThree.enabled);
    }

    requestSpecies(name: string): Promise<TreeAssetModel | null> {
        if (this._disposed) return Promise.resolve(null);
        if (providerForSpecies(name) === "seedthree") {
            return this.seedThree.requestSpecies(name);
        }

        const cached = this._getLegacyModel(name);
        if (cached) return Promise.resolve(cached);
        const pending = this._legacyPending.get(name);
        if (pending) return pending;
        const promise = AssetLoader_sf.loadTreeModel(name)
            .then(gltf => {
                if (this._disposed) return null;
                const model = createLegacyModel(name, gltf as GLTF);
                this._legacyModels.set(name, model);
                return model;
            })
            .finally(() => {
                if (this._legacyPending.get(name) === promise) this._legacyPending.delete(name);
            });
        this._legacyPending.set(name, promise);
        return promise;
    }

    getModel(name: string) {
        if (this._disposed) return null;
        return providerForSpecies(name) === "seedthree"
            ? this.seedThree.getModel(name)
            : this._getLegacyModel(name);
    }

    getModels(provider?: TreeAssetProviderId) {
        if (this._disposed) return [];
        this._syncPreloadedLegacyModels();
        if (provider === "legacy") return Array.from(this._legacyModels.values());
        if (provider === "seedthree") return this.seedThree.getModels();
        return [
            ...this._legacyModels.values(),
            ...this.seedThree.getModels(),
        ];
    }

    requestSeedThreeCatalog() {
        return this.seedThree.requestCatalog();
    }

    getSeedThreeCatalogResources(): readonly SeedThreeCatalogResource[] {
        return this.seedThree.getCatalogResources();
    }

    getSeedThreeCatalogResourceUrl(resource: SeedThreeCatalogResource | string) {
        return this.seedThree.getCatalogResourceUrl(resource);
    }

    updateSeedThreeWorldWind(elapsedSeconds: number, velocityX: number, velocityZ: number) {
        this.seedThree.updateWorldWind(elapsedSeconds, velocityX, velocityZ);
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.seedThree.dispose();
        // Legacy GLTF принадлежат общему AssetLoader_sf и могут использоваться
        // другими visual layers, поэтому registry освобождает только свои ссылки.
        this._legacyModels.clear();
        this._legacyPending.clear();
    }

    private _getLegacyModel(name: string) {
        const cached = this._legacyModels.get(name);
        if (cached) return cached;
        const gltf = AssetLoader_sf.assets[name] as GLTF | undefined;
        if (!gltf?.scene) return null;
        const model = createLegacyModel(name, gltf);
        this._legacyModels.set(name, model);
        return model;
    }

    private _syncPreloadedLegacyModels() {
        Object.keys(AssetLoader_sf.three_map).forEach(name => this._getLegacyModel(name));
    }

    private _normalizeConfig(config: Partial<TreeAssetRegistryConfig>): TreeAssetRegistryConfig {
        const concurrency = Math.floor(Number(config.seedThreeConcurrency));
        return {
            seedThreeEnabled: config.seedThreeEnabled === true,
            seedThreeManifestUrl: typeof config.seedThreeManifestUrl === "string" && config.seedThreeManifestUrl.trim()
                ? config.seedThreeManifestUrl.trim()
                : DEFAULT_CONFIG.seedThreeManifestUrl,
            seedThreeConcurrency: Number.isFinite(concurrency)
                ? Math.max(1, Math.min(2, concurrency))
                : DEFAULT_CONFIG.seedThreeConcurrency,
        };
    }
}

export default TreeAssetRegistry;
