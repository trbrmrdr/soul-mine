import { execFileSync } from "node:child_process";
import { access, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(scriptDir, "../..");
const sourceRoot = path.join(workspaceRoot, "Resources", "SeedThree");
const sourceAssetsRoot = path.join(sourceRoot, "assets");
const outputRoot = path.join(workspaceRoot, ".dev-control", "seedthree-packs");
const stagedRoot = `${outputRoot}.next`;
const previousRoot = `${outputRoot}.previous`;
const seed = Math.max(0, Math.floor(Number(process.env.SEEDTHREE_SEED) || 1737));
const sourceApiUrl = pathToFileURL(path.join(sourceRoot, "src", "api", "seedthree.js")).href;

const idBySourceKey = {
    whiteOak: "seedthree-white-oak",
    redMaple: "seedthree-red-maple",
    tulipPoplar: "seedthree-tulip-poplar",
    sweetgum: "seedthree-sweetgum",
    americanBeech: "seedthree-american-beech",
    pine: "seedthree-ponderosa-pine",
    loblolly: "seedthree-loblolly-pine",
    douglasFir: "seedthree-douglas-fir",
    joshuaTree: "seedthree-joshua-tree",
    saguaro: "seedthree-saguaro",
};

async function exists(filePath) {
    try {
        await access(filePath);
        return true;
    } catch {
        return false;
    }
}

async function collectAssets(root, relative = "") {
    const directory = path.join(root, relative);
    const entries = await readdir(directory, { withFileTypes: true });
    const result = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        const nextRelative = path.posix.join(relative.replaceAll(path.sep, "/"), entry.name);
        if (entry.isDirectory()) {
            result.push(...await collectAssets(root, nextRelative));
            continue;
        }
        if (!entry.isFile()) continue;
        const info = await stat(path.join(root, nextRelative));
        const extension = path.extname(entry.name).slice(1).toLowerCase();
        result.push({
            path: nextRelative,
            category: nextRelative.split("/")[0] || "other",
            extension,
            bytes: info.size,
            preview: ["png", "jpg", "jpeg", "webp", "gif"].includes(extension) ? "image"
                : ["mp3", "wav", "ogg", "m4a"].includes(extension) ? "audio" : "file",
        });
    }
    return result;
}

const stripAlbedo = (fileName) => fileName?.replace(/(_albedo)?\.png$/i, "") ?? "";

async function textureSet(folder, fileName, extras = []) {
    if (!fileName) return null;
    const base = stripAlbedo(fileName);
    const candidates = {
        albedo: fileName,
        normal: `${base}_normal.png`,
        roughness: `${base}_roughness.png`,
    };
    extras.forEach((suffix) => { candidates[suffix] = `${base}_${suffix}.png`; });
    const result = {};
    for (const [key, candidate] of Object.entries(candidates)) {
        const relativePath = path.posix.join(folder, candidate);
        if (await exists(path.join(sourceAssetsRoot, relativePath))) result[key] = relativePath;
    }
    return Object.keys(result).length ? result : null;
}

function vectorToArray(value) {
    return value?.toArray?.() ?? [0, 0, 0];
}

async function bake() {
    if (!await exists(sourceApiUrl.startsWith("file:") ? fileURLToPath(sourceApiUrl) : sourceApiUrl)) {
        throw new Error(`SeedThree API not found: ${sourceApiUrl}`);
    }
    const api = await import(sourceApiUrl);
    await rm(stagedRoot, { recursive: true, force: true });
    await mkdir(stagedRoot, { recursive: true });

    const sourceRevision = execFileSync("git", ["-C", sourceRoot, "rev-parse", "HEAD"], {
        encoding: "utf8",
    }).trim();
    const species = [];
    for (const descriptor of api.listSpecies()) {
        const id = idBySourceKey[descriptor.key];
        if (!id) throw new Error(`Missing Soulmine species id for ${descriptor.key}`);
        const definition = api.SPECIES[descriptor.key];
        const generated = api.generate({ species: descriptor.key, seed });
        const speciesRoot = path.join(stagedRoot, id);
        await mkdir(speciesRoot, { recursive: true });

        const lods = {};
        for (let index = 0; index < generated.group.levels.length; index++) {
            const level = generated.group.levels[index];
            const tier = index === 0 ? "near" : index === 1 ? "mid" : "far";
            const fileName = `lod${index}.glb`;
            const buffer = await api.exportGLB(level.object);
            await writeFile(path.join(speciesRoot, fileName), new Uint8Array(buffer));
            const stats = generated.stats.perLod[index] ?? {};
            lods[tier] = {
                url: `${id}/${fileName}`,
                sourceName: level.object.name,
                distanceMeters: level.distance,
                triangles: Number(stats.triangles) || 0,
                vertices: Number(stats.verts) || 0,
                bytes: buffer.byteLength,
            };
        }

        const presetFile = `${id}/preset.seedthree.json`;
        await writeFile(
            path.join(stagedRoot, presetFile),
            `${JSON.stringify(generated.preset, null, 2)}\n`,
            "utf8",
        );
        species.push({
            id,
            sourceKey: descriptor.key,
            label: descriptor.name,
            latin: descriptor.latin,
            biome: descriptor.biome,
            generator: descriptor.generator,
            foliageType: descriptor.foliageType,
            cactus: descriptor.cactus,
            seed,
            presetUrl: presetFile,
            nativeBounds: {
                min: vectorToArray(generated.stats.boundingBox?.min),
                max: vectorToArray(generated.stats.boundingBox?.max),
            },
            nativeSizeMeters: {
                width: generated.stats.summary.widthMeters,
                height: generated.stats.summary.heightMeters,
                depth: generated.stats.summary.depthMeters,
            },
            plantSinkMeters: Number(definition.plantSink) || 0,
            tileWorldSizeMeters: Number(definition.tileWorldSize) || 1,
            textures: {
                bark: await textureSet("bark", definition.bark, definition.cactus ? ["clean_albedo"] : []),
                foliage: await textureSet("leaves", definition.leaf, ["translucency", "height", "dry_albedo", "dryest_albedo"]),
                thatch: await textureSet("bark", definition.thatchBark),
            },
            lods,
        });
        process.stdout.write(`SeedThree ${descriptor.name}: ${generated.stats.summary.lod0Triangles} tris LOD0\n`);
    }

    const resources = await collectAssets(sourceAssetsRoot);
    if (species.length !== Object.keys(idBySourceKey).length) {
        throw new Error(`SeedThree catalog incomplete: ${species.length}/${Object.keys(idBySourceKey).length} species`);
    }
    species.forEach(item => {
        for (const tier of ["near", "mid", "far"]) {
            if (!item.lods[tier]?.url || item.lods[tier].bytes <= 0) {
                throw new Error(`SeedThree ${item.id} has no valid ${tier} LOD`);
            }
        }
    });
    if (!resources.length || resources.some(item => path.isAbsolute(item.path))) {
        throw new Error("SeedThree resource catalog must contain only relative paths");
    }

    const manifest = {
        schema: "soulmine-seedthree-dev-pack/1",
        source: {
            repository: "https://github.com/SkyeShark/SeedThree",
            localPath: "Resources/SeedThree",
            revision: sourceRevision,
            version: "0.1.0-alpha",
            license: "MIT",
        },
        generatedAt: new Date().toISOString(),
        seed,
        assetBaseUrl: "/__seedthree-assets__",
        packBaseUrl: "/__seedthree-packs__",
        resources,
        species,
    };
    await writeFile(path.join(stagedRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    await rm(previousRoot, { recursive: true, force: true });
    if (await exists(outputRoot)) await rename(outputRoot, previousRoot);
    await rename(stagedRoot, outputRoot);
    await rm(previousRoot, { recursive: true, force: true });
    process.stdout.write(`SeedThree dev pack ready: ${path.relative(workspaceRoot, outputRoot)}\n`);
}

bake().catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 1;
});
