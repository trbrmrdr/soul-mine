"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const MANIFEST_PATH = path.join(__dirname, "release-manifest.json");
const SERVICE_WORKER_PATH = path.join(ROOT, "public/soulmine-sw.js");
const LOADER_PATH = path.join(ROOT, "public/runtime/soulmine-loader.js");
const SERVICE_WORKER_REVISION_PATTERN = /(const SOULMINE_ASSET_CACHE_VERSION = ")[^"]+(";)/;
const LOADER_POLICY_PATTERN = /(\/\* SOULMINE_RELEASE_POLICY_START \*\/\s*)\{[\s\S]*?\}(\s*\/\* SOULMINE_RELEASE_POLICY_END \*\/)/;
const REVISION_PATTERN = /^v([1-9]\d*)$/;

function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function requireRevision(value, fieldName) {
    const match = String(value || "").match(REVISION_PATTERN);
    if (!match) {
        throw new Error(`${fieldName} должен иметь вид v1, v2, ...; получено: ${String(value)}`);
    }
    return `v${Number(match[1])}`;
}

function nextRevision(value, fieldName) {
    const normalized = requireRevision(value, fieldName);
    return `v${Number(normalized.slice(1)) + 1}`;
}

function readReleaseManifest() {
    const source = readJson(MANIFEST_PATH);
    if (source.schemaVersion !== 1) {
        throw new Error(`Неизвестная схема release-manifest.json: ${String(source.schemaVersion)}`);
    }

    return {
        schemaVersion: 1,
        releaseId: String(source.releaseId || "bootstrap"),
        generatedAt: source.generatedAt == null ? null : String(source.generatedAt),
        assetCacheRevision: requireRevision(source.assetCacheRevision, "assetCacheRevision"),
        settingsRevision: requireRevision(source.settingsRevision, "settingsRevision"),
    };
}

function formatReleaseId(date) {
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function createNextManifest(current, options, date = new Date()) {
    const generatedAt = date.toISOString();
    return {
        schemaVersion: 1,
        releaseId: formatReleaseId(date),
        generatedAt,
        assetCacheRevision: options.resetAssets
            ? nextRevision(current.assetCacheRevision, "assetCacheRevision")
            : current.assetCacheRevision,
        settingsRevision: options.resetSettings
            ? nextRevision(current.settingsRevision, "settingsRevision")
            : current.settingsRevision,
    };
}

function serializeManifest(manifest) {
    return `${JSON.stringify(manifest, null, 2)}\n`;
}

function updateServiceWorkerSource(source, assetCacheRevision) {
    if (!SERVICE_WORKER_REVISION_PATTERN.test(source)) {
        throw new Error("В soulmine-sw.js не найдена константа SOULMINE_ASSET_CACHE_VERSION.");
    }
    return source.replace(SERVICE_WORKER_REVISION_PATTERN, `$1${assetCacheRevision}$2`);
}

function updateLoaderPolicySource(source, manifest) {
    if (!LOADER_POLICY_PATTERN.test(source)) {
        throw new Error("В soulmine-loader.js не найден блок SOULMINE_RELEASE_POLICY.");
    }
    const runtimePolicy = {
        schemaVersion: manifest.schemaVersion,
        releaseId: manifest.releaseId,
        generatedAt: manifest.generatedAt,
        assetCacheRevision: manifest.assetCacheRevision,
        settingsRevision: manifest.settingsRevision,
    };
    return source.replace(
        LOADER_POLICY_PATTERN,
        `$1${JSON.stringify(runtimePolicy, null, 8)}$2`,
    );
}

function readEmbeddedLoaderPolicy() {
    const source = fs.readFileSync(LOADER_PATH, "utf8");
    const match = source.match(LOADER_POLICY_PATTERN);
    if (!match) throw new Error("В soulmine-loader.js не найден блок SOULMINE_RELEASE_POLICY.");
    return JSON.parse(match[0]
        .replace("/* SOULMINE_RELEASE_POLICY_START */", "")
        .replace("/* SOULMINE_RELEASE_POLICY_END */", ""));
}

function assertServiceWorkerRevision(manifest) {
    const source = fs.readFileSync(SERVICE_WORKER_PATH, "utf8");
    const match = source.match(SERVICE_WORKER_REVISION_PATTERN);
    const actual = match ? match[0].match(/"([^"]+)"/)[1] : null;
    if (actual !== manifest.assetCacheRevision) {
        throw new Error(
            `Ревизия Service Worker (${String(actual)}) не совпадает с manifest (${manifest.assetCacheRevision}).`,
        );
    }

    const embedded = readEmbeddedLoaderPolicy();
    const fields = ["schemaVersion", "releaseId", "generatedAt", "assetCacheRevision", "settingsRevision"];
    fields.forEach((field) => {
        if (embedded[field] !== manifest[field]) {
            throw new Error(`Runtime policy ${field} не совпадает с release-manifest.json.`);
        }
    });
}

function writeReleaseState(manifest) {
    const workerSource = fs.readFileSync(SERVICE_WORKER_PATH, "utf8");
    const loaderSource = fs.readFileSync(LOADER_PATH, "utf8");
    const nextWorkerSource = updateServiceWorkerSource(workerSource, manifest.assetCacheRevision);
    const nextLoaderSource = updateLoaderPolicySource(loaderSource, manifest);
    fs.writeFileSync(MANIFEST_PATH, serializeManifest(manifest), "utf8");
    if (nextWorkerSource !== workerSource) {
        fs.writeFileSync(SERVICE_WORKER_PATH, nextWorkerSource, "utf8");
    }
    if (nextLoaderSource !== loaderSource) {
        fs.writeFileSync(LOADER_PATH, nextLoaderSource, "utf8");
    }
    assertServiceWorkerRevision(manifest);
}

module.exports = {
    MANIFEST_PATH,
    SERVICE_WORKER_PATH,
    LOADER_PATH,
    assertServiceWorkerRevision,
    createNextManifest,
    formatReleaseId,
    nextRevision,
    readReleaseManifest,
    serializeManifest,
    updateServiceWorkerSource,
    updateLoaderPolicySource,
    writeReleaseState,
};
