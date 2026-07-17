import {
    DoubleSide,
    Material,
    NoColorSpace,
    Object3D,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    Vector2,
} from "three";
import {
    GLTF,
    GLTFLoader,
} from "three/examples/jsm/loaders/GLTFLoader";

export type TreeAssetTier = "near" | "mid" | "far";
export type TreeAssetProviderId = "legacy" | "seedthree";

export type TreeAssetModel = {
    name: string;
    provider: TreeAssetProviderId;
    revision: string;
    /** Near-модель для обратной совместимости с текущим TreeChunkLodRenderer. */
    gltf: GLTF;
    lods: Partial<Record<TreeAssetTier, GLTF>>;
};

export type SeedThreeTreeProviderRuntime = {
    status: "off" | "idle" | "manifest" | "loading" | "ready" | "error";
    loaded: number;
    pending: number;
    resources: number;
    catalog_files: number;
    catalog_megabytes: number;
    catalog_groups: string;
    wind_speed: number;
    error: string;
};

export type SeedThreeCatalogResource = {
    path: string;
    category: string;
    extension: string;
    bytes: number;
    preview: "image" | "audio" | "file";
};

type SeedThreeManifestLod = {
    url: string;
    textures?: unknown;
};

type SeedThreeTextureSemantic = "albedo" | "normal" | "roughness";
type SeedThreeMaterialRole = "bark" | "foliage" | "thatch";
type SeedThreeManifestTextureSet = Partial<Record<SeedThreeTextureSemantic, string>> & Record<string, unknown>;
type SeedThreeLoadedTextureSet = Partial<Record<SeedThreeTextureSemantic, Texture>>;
type SeedThreeLoadedTextures = Partial<Record<SeedThreeMaterialRole, SeedThreeLoadedTextureSet>>;
type SeedThreeWindUniforms = {
    time: { value: number };
    vector: { value: Vector2 };
};

type SeedThreeManifestSpecies = {
    id?: string;
    name?: string;
    key?: string;
    species?: string;
    revision?: string | number;
    foliageType?: string;
    cactus?: boolean;
    nativeSizeMeters?: { height?: number };
    textures?: Partial<Record<SeedThreeMaterialRole, SeedThreeManifestTextureSet | null>>;
    lods?: Partial<Record<TreeAssetTier, SeedThreeManifestLod>>;
};

type SeedThreeManifest = {
    revision?: string | number;
    source?: {
        revision?: string | number;
    };
    assetBaseUrl?: string;
    packBaseUrl?: string;
    resources?: SeedThreeCatalogResource[];
    species?: SeedThreeManifestSpecies[];
};

type TierQueueTask = {
    kind: "gltf";
    generation: number;
    speciesId: string;
    tier: TreeAssetTier;
    url: string;
    resolve: (value: GLTF | null) => void;
    reject: (reason?: unknown) => void;
};

type TextureQueueTask = {
    kind: "texture";
    generation: number;
    speciesId: string;
    role: SeedThreeMaterialRole;
    semantic: SeedThreeTextureSemantic;
    url: string;
    resolve: (value: Texture | null) => void;
    reject: (reason?: unknown) => void;
};

type AssetQueueTask = TierQueueTask | TextureQueueTask;

type ProviderOptions = {
    manifestUrl?: string;
    concurrency?: number;
};

const DEFAULT_MANIFEST_URL = "/__seedthree-packs__/manifest.json";
const TREE_TIERS: readonly TreeAssetTier[] = ["near", "mid", "far"];

function clampConcurrency(value: unknown) {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.max(1, Math.min(2, number)) : 1;
}

function speciesToken(value: unknown) {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/^seedthree[-_: ]+/, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function manifestSpeciesId(species: SeedThreeManifestSpecies) {
    return speciesToken(species.id ?? species.name ?? species.key ?? species.species);
}

function isAbortError(error: unknown) {
    return (error as any)?.name === "AbortError";
}

function abortError(message: string) {
    const error = new Error(message);
    error.name = "AbortError";
    return error;
}

function errorMessage(error: unknown) {
    if (error instanceof Error) return error.message;
    return String(error ?? "Unknown SeedThree asset error");
}

function getResourcePath(url: string) {
    const index = url.lastIndexOf("/");
    return index >= 0 ? url.slice(0, index + 1) : "";
}

function resolveUrl(url: string, baseUrl: string) {
    if (typeof window !== "undefined" && window.location?.href) {
        return new URL(url, new URL(baseUrl, window.location.href)).href;
    }
    try {
        return new URL(url, baseUrl).href;
    } catch {
        return url;
    }
}

function resolveDirectoryUrl(url: string, baseUrl: string) {
    const resolved = resolveUrl(url, baseUrl);
    return resolved.endsWith("/") ? resolved : `${resolved}/`;
}

function resolvePackAssetUrl(path: string, manifest: SeedThreeManifest, manifestUrl: string) {
    const base = manifest.packBaseUrl
        ? resolveDirectoryUrl(manifest.packBaseUrl, manifestUrl)
        : manifestUrl;
    return resolveUrl(path, base);
}

function resolveTextureAssetUrl(path: string, manifest: SeedThreeManifest, manifestUrl: string) {
    const base = manifest.assetBaseUrl
        ? resolveDirectoryUrl(manifest.assetBaseUrl, manifestUrl)
        : manifestUrl;
    return resolveUrl(path, base);
}

function getSoulmineLoader() {
    return (globalThis as any)?.SoulmineLoader as {
        backgroundStart?: (id: string, label?: string) => string;
        backgroundDone?: (id: string) => void;
    } | undefined;
}

function parseGltf(loader: GLTFLoader, data: ArrayBuffer, resourcePath: string, url: string) {
    const isJson = /\.gltf(?:$|[?#])/i.test(url)
        || new Uint8Array(data, 0, Math.min(1, data.byteLength))[0] === 0x7b;
    const input: ArrayBuffer | string = isJson
        ? new TextDecoder().decode(new Uint8Array(data))
        : data;
    return new Promise<GLTF>((resolve, reject) => {
        loader.parse(input, resourcePath, resolve, reject);
    });
}

async function decodeTexture(blob: Blob, semantic: SeedThreeTextureSemantic) {
    let image: ImageBitmap | HTMLImageElement;
    if (typeof createImageBitmap === "function") {
        image = await createImageBitmap(blob);
    } else {
        if (typeof Image === "undefined" || typeof URL === "undefined") {
            throw new Error("SeedThree texture decoding is unavailable in this runtime");
        }
        const objectUrl = URL.createObjectURL(blob);
        try {
            image = await new Promise<HTMLImageElement>((resolve, reject) => {
                const element = new Image();
                element.onload = () => resolve(element);
                element.onerror = () => reject(new Error("SeedThree texture image decode failed"));
                element.src = objectUrl;
            });
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    }

    const texture = new Texture(image);
    // GLTFExporter/GLTFLoader already converted the UV convention; external maps
    // must match glTF's unflipped texture orientation.
    texture.flipY = false;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.colorSpace = semantic === "albedo" ? SRGBColorSpace : NoColorSpace;
    texture.needsUpdate = true;
    return texture;
}

function visitTextureValues(value: unknown, textures: Set<Texture>, visited: Set<unknown>) {
    if (!value || visited.has(value)) return;
    if ((value as any).isTexture) {
        textures.add(value as Texture);
        return;
    }
    if (typeof value !== "object") return;
    visited.add(value);
    if (Array.isArray(value)) {
        value.forEach(item => visitTextureValues(item, textures, visited));
        return;
    }
    Object.values(value as Record<string, unknown>)
        .forEach(item => visitTextureValues(item, textures, visited));
}

function collectSceneResources(
    scene: Object3D,
    geometries: Set<any>,
    materials: Set<Material>,
    textures: Set<Texture>,
) {
    scene.traverse((object: any) => {
        if (object.geometry) geometries.add(object.geometry);
        const objectMaterials = Array.isArray(object.material)
            ? object.material
            : object.material ? [object.material] : [];
        objectMaterials.forEach((material: Material) => {
            if (materials.has(material)) return;
            materials.add(material);
            const visited = new Set<unknown>();
            Object.values(material as any).forEach(value => visitTextureValues(value, textures, visited));
            const uniforms = (material as any).uniforms;
            if (uniforms) visitTextureValues(uniforms, textures, visited);
        });
        const boneTexture = object.skeleton?.boneTexture;
        if (boneTexture?.isTexture) textures.add(boneTexture);
    });
}

function disposeTextures(textures: Iterable<Texture>) {
    for (const texture of textures) {
        const image = (texture as any).source?.data ?? (texture as any).image;
        try {
            image?.close?.();
        } catch {
            // ImageBitmap может уже быть закрыт другим texture, разделяющим source.
        }
        texture.dispose();
    }
}

function disposeModels(models: Iterable<TreeAssetModel>, extraTextures: Iterable<Texture> = []) {
    const scenes = new Set<Object3D>();
    const geometries = new Set<any>();
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    for (const model of models) {
        Object.values(model.lods).forEach(gltf => {
            if (!gltf?.scene || scenes.has(gltf.scene)) return;
            scenes.add(gltf.scene);
            collectSceneResources(gltf.scene, geometries, materials, textures);
        });
    }
    for (const texture of extraTextures) textures.add(texture);
    disposeTextures(textures);
    materials.forEach(material => material.dispose());
    geometries.forEach(geometry => geometry.dispose?.());
    scenes.forEach(scene => {
        scene.traverse((object: any) => object.dispose?.());
        scene.clear();
    });
}

function countModelResources(models: Iterable<TreeAssetModel>, extraTextures: Iterable<Texture> = []) {
    const scenes = new Set<Object3D>();
    const geometries = new Set<any>();
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    for (const model of models) {
        Object.values(model.lods).forEach(gltf => {
            if (!gltf?.scene || scenes.has(gltf.scene)) return;
            scenes.add(gltf.scene);
            collectSceneResources(gltf.scene, geometries, materials, textures);
        });
    }
    for (const texture of extraTextures) textures.add(texture);
    return scenes.size + geometries.size + materials.size + textures.size;
}

function textureEntries(species: SeedThreeManifestSpecies) {
    const entries: Array<{
        role: SeedThreeMaterialRole;
        semantic: SeedThreeTextureSemantic;
        path: string;
    }> = [];
    (["bark", "foliage", "thatch"] as const).forEach(role => {
        const set = species.textures?.[role];
        if (!set) return;
        (["albedo", "normal", "roughness"] as const).forEach(semantic => {
            const path = set[semantic];
            if (typeof path === "string" && path.trim()) {
                entries.push({ role, semantic, path: path.trim() });
            }
        });
    });
    return entries;
}

function inferMaterialRole(object: any, material: any): SeedThreeMaterialRole {
    const explicit = object.userData?.seedThreeMaterialRole
        ?? material?.userData?.seedThreeMaterialRole;
    if (explicit === "bark" || explicit === "foliage" || explicit === "thatch") return explicit;

    const name = `${object.name ?? ""} ${object.parent?.name ?? ""} ${material?.name ?? ""}`.toLowerCase();
    if (/thatch|dead[-_ ]?leaf/.test(name)) return "thatch";
    if (/foliage|leaf|card|frond|rosette|cone|spine|cluster/.test(name)) return "foliage";
    const attributes = object.geometry?.attributes ?? {};
    if (attributes._aspine || attributes.aSpine || attributes.aspines) return "foliage";
    return "bark";
}

function installWorldWindVertexBend(
    material: Material,
    role: SeedThreeMaterialRole,
    nativeHeight: number,
    wind: SeedThreeWindUniforms,
) {
    const target = material as any;
    const previous = target.onBeforeCompile;
    target.onBeforeCompile = (shader: any, renderer: any) => {
        previous?.(shader, renderer);
        shader.uniforms.uSeedThreeWindTime = wind.time;
        shader.uniforms.uSeedThreeWindVector = wind.vector;
        shader.uniforms.uSeedThreeNativeHeight = { value: Math.max(0.1, nativeHeight) };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `
#include <common>
uniform float uSeedThreeWindTime;
uniform vec2 uSeedThreeWindVector;
uniform float uSeedThreeNativeHeight;
`)
            .replace("#include <begin_vertex>", `
#include <begin_vertex>
vec3 seedThreeAnchor = position;
#ifdef USE_INSTANCING
    seedThreeAnchor = instanceMatrix[3].xyz;
#endif
float seedThreeHeight = clamp(max(seedThreeAnchor.y, position.y) / max(0.1, uSeedThreeNativeHeight), 0.0, 1.0);
float seedThreeBend = seedThreeHeight * seedThreeHeight;
float seedThreePhase = uSeedThreeWindTime * 1.7 + dot(seedThreeAnchor.xz, vec2(0.137, 0.193));
float seedThreeGust = 0.72 + 0.28 * sin(seedThreePhase);
float seedThreeRole = ${role === "foliage" ? "1.35" : role === "thatch" ? "1.15" : "0.55"};
transformed.xz += uSeedThreeWindVector * seedThreeBend * seedThreeGust * seedThreeRole * 0.018;
`);
    };
    const previousCacheKey = target.customProgramCacheKey?.bind(target);
    target.customProgramCacheKey = () => `${previousCacheKey?.() ?? ""}|seedthree-world-wind-v1:${role}`;
    target.userData = { ...(target.userData ?? {}), seedThreeWorldWind: true };
}

function applyPbrTextures(
    gltf: GLTF,
    textures: SeedThreeLoadedTextures,
    nativeHeight: number,
    wind: SeedThreeWindUniforms,
) {
    const originals = new Set<Material>();
    const replacements = new Map<Material, Partial<Record<SeedThreeMaterialRole, Material>>>();

    gltf.scene.traverse((object: any) => {
        if (!object.material) return;
        const hasMaterialArray = Array.isArray(object.material);
        const sourceMaterials: Material[] = hasMaterialArray
            ? object.material
            : [object.material];
        const nextMaterials = sourceMaterials.map(source => {
            const role = inferMaterialRole(object, source as any);
            const maps = textures[role] ?? (role === "thatch" ? textures.bark : undefined);
            originals.add(source);
            let byRole = replacements.get(source);
            if (!byRole) {
                byRole = {};
                replacements.set(source, byRole);
            }
            let material = byRole[role];
            if (!material) {
                material = source.clone();
                const target = material as any;
                if (maps?.albedo) {
                    target.map = maps.albedo;
                    target.color?.set?.(0xffffff);
                }
                if (maps?.normal) target.normalMap = maps.normal;
                if (maps?.roughness) target.roughnessMap = maps.roughness;
                if ("metalness" in target) target.metalness = 0;
                if ("roughness" in target) target.roughness = 1;
                if (role === "foliage") {
                    target.alphaTest = 0.4;
                    target.transparent = false;
                    target.depthWrite = true;
                    target.side = DoubleSide;
                }
                target.userData = {
                    ...(target.userData ?? {}),
                    seedThreeMaterialRole: role,
                };
                installWorldWindVertexBend(material, role, nativeHeight, wind);
                target.needsUpdate = true;
                byRole[role] = material;
            }
            object.userData.seedThreeMaterialRole = role;
            return material;
        });
        object.material = hasMaterialArray ? nextMaterials : nextMaterials[0];
    });

    // GLB pack materials are disposable proxy colors. Scene meshes now point at
    // role-specific PBR clones, including separate bark/spine clones where the
    // exporter shared one proxy material (Saguaro).
    originals.forEach(material => material.dispose());
}

function loadedTextureSet(textures: SeedThreeLoadedTextures) {
    const result = new Set<Texture>();
    Object.values(textures).forEach(set => {
        if (!set) return;
        Object.values(set).forEach(texture => {
            if (texture) result.add(texture);
        });
    });
    return result;
}

function mergeTextureSets(sets: Iterable<Iterable<Texture>>) {
    const result = new Set<Texture>();
    for (const textures of sets) {
        for (const texture of textures) result.add(texture);
    }
    return result;
}

/**
 * Dev-pack loader only. It deliberately owns no chunks, placement or density data.
 * Heavy resources exist only while the provider is enabled and explicitly demanded.
 */
export class SeedThreeTreeProvider {
    readonly runtime: SeedThreeTreeProviderRuntime = {
        status: "off",
        loaded: 0,
        pending: 0,
        resources: 0,
        catalog_files: 0,
        catalog_megabytes: 0,
        catalog_groups: "—",
        wind_speed: 0,
        error: "",
    };

    private _enabled = false;
    private _disposed = false;
    private _manifestUrl: string;
    private _concurrency: number;
    private _generation = 0;
    private _manifest: SeedThreeManifest | null = null;
    private _manifestPromise: Promise<SeedThreeManifest> | null = null;
    private _manifestAbort: AbortController | null = null;
    private readonly _models = new Map<string, TreeAssetModel>();
    private readonly _modelTextures = new Map<string, Set<Texture>>();
    private readonly _pendingSpecies = new Map<string, Promise<TreeAssetModel | null>>();
    private readonly _queue: AssetQueueTask[] = [];
    private readonly _activeControllers = new Set<AbortController>();
    private readonly _wind: SeedThreeWindUniforms = {
        time: { value: 0 },
        vector: { value: new Vector2() },
    };
    private _activeLoads = 0;

    constructor(options: ProviderOptions = {}) {
        this._manifestUrl = options.manifestUrl || DEFAULT_MANIFEST_URL;
        this._concurrency = clampConcurrency(options.concurrency);
    }

    get enabled() {
        return this._enabled && !this._disposed;
    }

    configure(enabled: boolean, options: ProviderOptions = {}) {
        if (this._disposed) return;
        const nextUrl = options.manifestUrl || this._manifestUrl;
        const nextConcurrency = clampConcurrency(options.concurrency ?? this._concurrency);
        const sourceChanged = nextUrl !== this._manifestUrl;
        this._manifestUrl = nextUrl;
        this._concurrency = nextConcurrency;

        if (!enabled) {
            this._disable();
            return;
        }
        if (sourceChanged && this._enabled) this._disable();
        if (!this._enabled) {
            this._enabled = true;
            this._generation++;
            this.runtime.status = "idle";
            this.runtime.error = "";
        }
        this._drainQueue();
    }

    getModel(name: string) {
        return this._models.get(speciesToken(name)) ?? null;
    }

    getModels() {
        return Array.from(this._models.values());
    }

    updateWorldWind(elapsedSeconds: number, velocityX: number, velocityZ: number) {
        if (!this.enabled || this._models.size === 0) return;
        this._wind.time.value = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
        this._wind.vector.value.set(
            Number.isFinite(velocityX) ? velocityX : 0,
            Number.isFinite(velocityZ) ? velocityZ : 0,
        );
        this.runtime.wind_speed = this._wind.vector.value.length();
    }

    getCatalogResources(): readonly SeedThreeCatalogResource[] {
        return this._manifest?.resources ?? [];
    }

    getCatalogResourceUrl(resource: SeedThreeCatalogResource | string) {
        const path = typeof resource === "string" ? resource : resource.path;
        if (!this._manifest) return "";
        return resolveTextureAssetUrl(path, this._manifest, this._manifestUrl);
    }

    async requestCatalog() {
        if (!this.enabled) return [] as readonly SeedThreeCatalogResource[];
        const manifest = await this._ensureManifest(this._generation);
        return manifest.resources ?? [];
    }

    requestSpecies(name: string): Promise<TreeAssetModel | null> {
        if (!this.enabled) return Promise.resolve(null);
        const id = speciesToken(name);
        if (!id) return Promise.reject(new Error("SeedThree species id is empty"));
        const ready = this._models.get(id);
        if (ready) return Promise.resolve(ready);
        const pending = this._pendingSpecies.get(id);
        if (pending) return pending;

        const generation = this._generation;
        const promise = this._loadSpecies(id, generation)
            .catch(error => {
                if (isAbortError(error) || generation !== this._generation || !this.enabled) return null;
                this.runtime.error = errorMessage(error);
                this._syncRuntime("error");
                throw error;
            })
            .finally(() => {
                if (this._pendingSpecies.get(id) === promise) this._pendingSpecies.delete(id);
                this._syncRuntime();
            });
        this._pendingSpecies.set(id, promise);
        this._syncRuntime("loading");
        return promise;
    }

    dispose() {
        if (this._disposed) return;
        this._disable();
        this._disposed = true;
    }

    private async _loadSpecies(id: string, generation: number) {
        const manifest = await this._ensureManifest(generation);
        if (!this._isCurrent(generation)) return null;
        const species = (manifest.species ?? []).find(item => manifestSpeciesId(item) === id);
        if (!species) throw new Error(`SeedThree species is absent in manifest: seedthree-${id}`);
        const nearLod = species.lods?.near;
        if (!nearLod?.url) throw new Error(`SeedThree species has no Near GLB: seedthree-${id}`);

        const loaded: Partial<Record<TreeAssetTier, GLTF>> = {};
        const loadedTextures: SeedThreeLoadedTextures = {};
        try {
            const errors: unknown[] = [];
            const jobs: Array<Promise<void>> = TREE_TIERS.map(async tier => {
                const lod = species.lods?.[tier];
                if (!lod?.url) return;
                try {
                    const url = resolvePackAssetUrl(lod.url, manifest, this._manifestUrl);
                    const gltf = await this._enqueueTier(generation, id, tier, url);
                    if (gltf) loaded[tier] = gltf;
                } catch (error) {
                    // Дожидаемся остальных tier: уже распарсенные GLTF должны быть
                    // освобождены вместе, даже если параллельная загрузка упала.
                    errors.push(error);
                }
            });
            textureEntries(species).forEach(({ role, semantic, path }) => {
                jobs.push((async () => {
                    try {
                        const url = resolveTextureAssetUrl(path, manifest, this._manifestUrl);
                        const texture = await this._enqueueTexture(generation, id, role, semantic, url);
                        if (!texture) return;
                        const set = loadedTextures[role] ?? (loadedTextures[role] = {});
                        set[semantic] = texture;
                    } catch (error) {
                        errors.push(error);
                    }
                })());
            });
            await Promise.all(jobs);
            const ownedTextures = loadedTextureSet(loadedTextures);
            if (!this._isCurrent(generation)) {
                const near = loaded.near ?? loaded.mid ?? loaded.far;
                const temporary = near ? [{
                    name: `seedthree-${id}`,
                    provider: "seedthree" as const,
                    revision: "stale",
                    gltf: near,
                    lods: loaded,
                }] : [];
                disposeModels(temporary, ownedTextures);
                return null;
            }
            if (errors.length) throw errors[0];
            if (!loaded.near) throw new Error(`SeedThree Near GLB did not load: seedthree-${id}`);
            const nativeHeight = Math.max(0.1, Number(species.nativeSizeMeters?.height) || 20);
            Object.values(loaded).forEach(gltf => {
                if (gltf) applyPbrTextures(gltf, loadedTextures, nativeHeight, this._wind);
            });
            loaded.mid ??= loaded.near;
            loaded.far ??= loaded.mid;
            const revisionParts = TREE_TIERS.map(tier => species.lods?.[tier]?.url ?? "-");
            const model: TreeAssetModel = {
                name: `seedthree-${id}`,
                provider: "seedthree",
                revision: String(
                    species.revision
                    ?? manifest.source?.revision
                    ?? manifest.revision
                    ?? revisionParts.join("|"),
                ),
                gltf: loaded.near,
                lods: loaded,
            };
            this._models.set(id, model);
            this._modelTextures.set(id, ownedTextures);
            this.runtime.error = "";
            this._syncRuntime("ready");
            return model;
        } catch (error) {
            const near = loaded.near ?? loaded.mid ?? loaded.far;
            const temporary = near ? [{
                    name: `seedthree-${id}`,
                    provider: "seedthree" as const,
                    revision: "failed",
                    gltf: near,
                    lods: loaded,
                }] : [];
            disposeModels(temporary, loadedTextureSet(loadedTextures));
            throw error;
        }
    }

    private async _ensureManifest(generation: number) {
        if (this._manifest) return this._manifest;
        if (this._manifestPromise) return this._manifestPromise;
        if (!this._isCurrent(generation)) throw abortError("SeedThree provider disabled");

        const controller = new AbortController();
        this._manifestAbort = controller;
        this.runtime.status = "manifest";
        const promise = fetch(this._manifestUrl, {
            signal: controller.signal,
            credentials: "same-origin",
        }).then(async response => {
            if (!response.ok) throw new Error(`SeedThree manifest HTTP ${response.status}: ${this._manifestUrl}`);
            const manifest = await response.json() as SeedThreeManifest;
            if (!Array.isArray(manifest.species)) throw new Error("SeedThree manifest has no species[]");
            if (!this._isCurrent(generation)) throw abortError("SeedThree provider generation changed");
            this._manifest = manifest;
            const resources = Array.isArray(manifest.resources) ? manifest.resources : [];
            const groups = Array.from(new Set(resources
                .map(item => String(item.category ?? "other"))
                .filter(Boolean)));
            this.runtime.catalog_files = resources.length;
            this.runtime.catalog_megabytes = resources.reduce(
                (sum, item) => sum + Math.max(0, Number(item.bytes) || 0),
                0,
            ) / (1024 * 1024);
            this.runtime.catalog_groups = groups.join(", ") || "—";
            return manifest;
        }).finally(() => {
            if (this._manifestAbort === controller) this._manifestAbort = null;
            if (this._manifestPromise === promise) this._manifestPromise = null;
        });
        this._manifestPromise = promise;
        return promise;
    }

    private _enqueueTier(
        generation: number,
        speciesId: string,
        tier: TreeAssetTier,
        url: string,
    ) {
        return new Promise<GLTF | null>((resolve, reject) => {
            this._queue.push({ kind: "gltf", generation, speciesId, tier, url, resolve, reject });
            this._drainQueue();
        });
    }

    private _enqueueTexture(
        generation: number,
        speciesId: string,
        role: SeedThreeMaterialRole,
        semantic: SeedThreeTextureSemantic,
        url: string,
    ) {
        return new Promise<Texture | null>((resolve, reject) => {
            this._queue.push({ kind: "texture", generation, speciesId, role, semantic, url, resolve, reject });
            this._drainQueue();
        });
    }

    private _drainQueue() {
        if (!this.enabled) return;
        while (this._activeLoads < this._concurrency && this._queue.length) {
            const task = this._queue.shift();
            if (!task) return;
            if (!this._isCurrent(task.generation)) {
                task.resolve(null);
                continue;
            }
            this._activeLoads++;
            const done = () => {
                this._activeLoads = Math.max(0, this._activeLoads - 1);
                this._syncRuntime();
                this._drainQueue();
            };
            if (task.kind === "gltf") {
                this._loadTier(task).then(task.resolve, task.reject).finally(done);
            } else {
                this._loadTexture(task).then(task.resolve, task.reject).finally(done);
            }
        }
    }

    private async _loadTier(task: TierQueueTask) {
        const controller = new AbortController();
        this._activeControllers.add(controller);
        const resolvedUrl = task.url;
        try {
            const response = await fetch(resolvedUrl, {
                signal: controller.signal,
                credentials: "same-origin",
            });
            if (!response.ok) throw new Error(`SeedThree ${task.tier} HTTP ${response.status}: ${resolvedUrl}`);
            const data = await response.arrayBuffer();
            if (!this._isCurrent(task.generation)) return null;

            const loaderTaskId = `seedthree:${task.generation}:${task.speciesId}:${task.tier}`;
            const loaderLabel = `SeedThree ${task.speciesId} ${task.tier} parse`;
            const soulmineLoader = getSoulmineLoader();
            soulmineLoader?.backgroundStart?.(loaderTaskId, loaderLabel);
            try {
                const gltf = await parseGltf(new GLTFLoader(), data, getResourcePath(resolvedUrl), resolvedUrl);
                if (!this._isCurrent(task.generation)) {
                    disposeModels([{
                        name: `seedthree-${task.speciesId}`,
                        provider: "seedthree",
                        revision: "stale",
                        gltf,
                        lods: { [task.tier]: gltf },
                    }]);
                    return null;
                }
                return gltf;
            } finally {
                soulmineLoader?.backgroundDone?.(loaderTaskId);
            }
        } catch (error) {
            if (isAbortError(error) || !this._isCurrent(task.generation)) return null;
            throw error;
        } finally {
            this._activeControllers.delete(controller);
        }
    }

    private async _loadTexture(task: TextureQueueTask) {
        const controller = new AbortController();
        this._activeControllers.add(controller);
        try {
            const response = await fetch(task.url, {
                signal: controller.signal,
                credentials: "same-origin",
            });
            if (!response.ok) {
                throw new Error(`SeedThree ${task.role} ${task.semantic} HTTP ${response.status}: ${task.url}`);
            }
            const blob = await response.blob();
            if (!this._isCurrent(task.generation)) return null;

            const loaderTaskId = `seedthree:${task.generation}:${task.speciesId}:${task.role}:${task.semantic}`;
            const loaderLabel = `SeedThree ${task.speciesId} ${task.role} ${task.semantic} decode`;
            const soulmineLoader = getSoulmineLoader();
            soulmineLoader?.backgroundStart?.(loaderTaskId, loaderLabel);
            try {
                const texture = await decodeTexture(blob, task.semantic);
                if (!this._isCurrent(task.generation)) {
                    disposeTextures([texture]);
                    return null;
                }
                return texture;
            } finally {
                soulmineLoader?.backgroundDone?.(loaderTaskId);
            }
        } catch (error) {
            if (isAbortError(error) || !this._isCurrent(task.generation)) return null;
            throw error;
        } finally {
            this._activeControllers.delete(controller);
        }
    }

    private _disable() {
        if (!this._enabled && !this._manifest && this._models.size === 0 && this._queue.length === 0) {
            this.runtime.status = "off";
            return;
        }
        this._enabled = false;
        this._generation++;
        this._manifestAbort?.abort();
        this._manifestAbort = null;
        this._activeControllers.forEach(controller => controller.abort());
        this._activeControllers.clear();
        this._queue.splice(0).forEach(task => task.resolve(null));
        disposeModels(this._models.values(), mergeTextureSets(this._modelTextures.values()));
        this._models.clear();
        this._modelTextures.clear();
        this._pendingSpecies.clear();
        this._manifest = null;
        this._manifestPromise = null;
        this.runtime.status = "off";
        this.runtime.loaded = 0;
        this.runtime.pending = 0;
        this.runtime.resources = 0;
        this.runtime.catalog_files = 0;
        this.runtime.catalog_megabytes = 0;
        this.runtime.catalog_groups = "—";
        this.runtime.wind_speed = 0;
        this._wind.time.value = 0;
        this._wind.vector.value.set(0, 0);
        this.runtime.error = "";
    }

    private _isCurrent(generation: number) {
        return this.enabled && generation === this._generation;
    }

    private _syncRuntime(forceStatus?: SeedThreeTreeProviderRuntime["status"]) {
        this.runtime.loaded = this._models.size;
        this.runtime.pending = this._pendingSpecies.size;
        this.runtime.resources = countModelResources(
            this._models.values(),
            mergeTextureSets(this._modelTextures.values()),
        );
        if (forceStatus) {
            this.runtime.status = forceStatus;
            return;
        }
        if (!this.enabled) this.runtime.status = "off";
        else if (this.runtime.error) this.runtime.status = "error";
        else if (this.runtime.pending > 0 || this._activeLoads > 0 || this._queue.length > 0) this.runtime.status = "loading";
        else if (this.runtime.loaded > 0) this.runtime.status = "ready";
        else this.runtime.status = "idle";
    }
}
