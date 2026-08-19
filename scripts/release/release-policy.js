"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const MANIFEST_PATH = path.join(__dirname, "release-manifest.json");
const SERVICE_WORKER_PATH = path.join(ROOT, "public/soulmine-sw.js");
const LOADER_PATH = path.join(ROOT, "public/runtime/soulmine-loader.js");
const RUNTIME_POLICY_PATH = path.join(ROOT, "public/runtime/soulmine-release-policy.js");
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

// Единственный источник истины по версиям — src/config/ProjectVersions.ts.
// Здесь он читается текстом: полноценный разбор TypeScript ради двух строк не
// нужен, а формат файла фиксирован его собственным комментарием.
const PROJECT_VERSIONS_PATH = path.resolve(__dirname, "..", "..", "src", "config", "ProjectVersions.ts");

function readProjectVersions() {
    const source = fs.readFileSync(PROJECT_VERSIONS_PATH, "utf8");
    const block = source.match(/export const PROJECT_VERSIONS[^{]*\{([\s\S]*?)\}/);
    if (!block) {
        throw new Error(`В ${PROJECT_VERSIONS_PATH} не найден объект PROJECT_VERSIONS.`);
    }
    const read = (field) => {
        const found = block[1].match(new RegExp(`${field}\\s*:\\s*"([^"]+)"`));
        if (!found) throw new Error(`В PROJECT_VERSIONS отсутствует поле ${field}.`);
        return found[1];
    };
    return {
        application: read("application"),
        resource: read("resource"),
        config: read("config"),
    };
}

function readReleaseManifest() {
    const source = readJson(MANIFEST_PATH);
    if (source.schemaVersion !== 1) {
        throw new Error(`Неизвестная схема release-manifest.json: ${String(source.schemaVersion)}`);
    }
    // Версии приходят из исходников проекта; в манифесте остаётся только
    // состояние выпуска — какой релиз и когда собран.
    const versions = readProjectVersions();

    return {
        schemaVersion: 1,
        releaseId: String(source.releaseId || "bootstrap"),
        generatedAt: source.generatedAt == null ? null : String(source.generatedAt),
        assetCacheRevision: requireRevision(versions.resource, "resource"),
        settingsRevision: requireRevision(versions.config, "config"),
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

/**
 * Поднятая ревизия возвращается в источник истины — `ProjectVersions.ts`,
 * а не остаётся только в манифесте. Иначе следующий запуск прочитает старое
 * значение из исходников и молча откатит сброс.
 */
function updateProjectVersionsSource(source, { resource, config }) {
    let next = source;
    const replaceField = (field, value) => {
        const pattern = new RegExp(`(${field}\\s*:\\s*")([^"]+)(")`);
        if (!pattern.test(next)) {
            throw new Error(`В ProjectVersions.ts не найдено поле ${field}.`);
        }
        next = next.replace(pattern, `$1${value}$3`);
    };
    if (resource) replaceField("resource", resource);
    if (config) replaceField("config", config);
    return next;
}

function updateServiceWorkerSource(source, assetCacheRevision) {
    if (!SERVICE_WORKER_REVISION_PATTERN.test(source)) {
        throw new Error("В soulmine-sw.js не найдена константа SOULMINE_ASSET_CACHE_VERSION.");
    }
    return source.replace(SERVICE_WORKER_REVISION_PATTERN, `$1${assetCacheRevision}$2`);
}

function updateRuntimePolicySource(source, manifest, sourceName) {
    if (!LOADER_POLICY_PATTERN.test(source)) {
        throw new Error(`В ${sourceName} не найден блок SOULMINE_RELEASE_POLICY.`);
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

function readEmbeddedPolicy(filePath, sourceName) {
    const source = fs.readFileSync(filePath, "utf8");
    const match = source.match(LOADER_POLICY_PATTERN);
    if (!match) throw new Error(`В ${sourceName} не найден блок SOULMINE_RELEASE_POLICY.`);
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
            `Ревизия Service Worker (${String(actual)}) не совпадает с версией из src/config/ProjectVersions.ts (${manifest.assetCacheRevision}).\n`
            + `Это нормальное состояние сразу после правки версии руками: генераты ещё не обновлены.\n`
            + `Выполните релиз (например, npm run release:build-only), чтобы пересобрать loader, release-policy и Service Worker.`,
        );
    }

    const fields = ["schemaVersion", "releaseId", "generatedAt", "assetCacheRevision", "settingsRevision"];
    [
        [LOADER_PATH, "soulmine-loader.js"],
        [RUNTIME_POLICY_PATH, "soulmine-release-policy.js"],
    ].forEach(([filePath, sourceName]) => {
        const embedded = readEmbeddedPolicy(filePath, sourceName);
        fields.forEach((field) => {
            if (embedded[field] !== manifest[field]) {
                throw new Error(`${sourceName}: ${field} не совпадает с release-manifest.json.`);
            }
        });
    });
}

function writeFilesAtomically(entries) {
    const prepared = entries.map(([filePath, contents], index) => ({
        filePath,
        contents,
        temporaryPath: `${filePath}.tmp-${process.pid}-${index}`,
    }));
    try {
        prepared.forEach((entry) => {
            fs.writeFileSync(entry.temporaryPath, entry.contents, "utf8");
        });
        prepared.forEach((entry) => {
            fs.renameSync(entry.temporaryPath, entry.filePath);
        });
    } finally {
        prepared.forEach((entry) => {
            if (fs.existsSync(entry.temporaryPath)) fs.unlinkSync(entry.temporaryPath);
        });
    }
}

function writeReleaseState(manifest) {
    const workerSource = fs.readFileSync(SERVICE_WORKER_PATH, "utf8");
    const loaderSource = fs.readFileSync(LOADER_PATH, "utf8");
    const runtimePolicySource = fs.readFileSync(RUNTIME_POLICY_PATH, "utf8");
    const nextWorkerSource = updateServiceWorkerSource(workerSource, manifest.assetCacheRevision);
    const nextLoaderSource = updateRuntimePolicySource(loaderSource, manifest, "soulmine-loader.js");
    const nextRuntimePolicySource = updateRuntimePolicySource(
        runtimePolicySource,
        manifest,
        "soulmine-release-policy.js",
    );
    const writes = [[MANIFEST_PATH, serializeManifest(manifest)]];
    // Источник истины обновляется вместе с генератами, иначе поднятая ревизия
    // потеряется: следующий запуск прочитает старое значение из исходников.
    const versionsSource = fs.readFileSync(PROJECT_VERSIONS_PATH, "utf8");
    const nextVersionsSource = updateProjectVersionsSource(versionsSource, {
        resource: manifest.assetCacheRevision,
        config: manifest.settingsRevision,
    });
    if (nextVersionsSource !== versionsSource) {
        writes.push([PROJECT_VERSIONS_PATH, nextVersionsSource]);
    }
    if (nextWorkerSource !== workerSource) {
        writes.push([SERVICE_WORKER_PATH, nextWorkerSource]);
    }
    if (nextLoaderSource !== loaderSource) {
        writes.push([LOADER_PATH, nextLoaderSource]);
    }
    if (nextRuntimePolicySource !== runtimePolicySource) {
        writes.push([RUNTIME_POLICY_PATH, nextRuntimePolicySource]);
    }
    writeFilesAtomically(writes);
    assertServiceWorkerRevision(manifest);
}

module.exports = {
    MANIFEST_PATH,
    SERVICE_WORKER_PATH,
    LOADER_PATH,
    RUNTIME_POLICY_PATH,
    assertServiceWorkerRevision,
    createNextManifest,
    formatReleaseId,
    nextRevision,
    readReleaseManifest,
    serializeManifest,
    updateServiceWorkerSource,
    updateRuntimePolicySource,
    writeReleaseState,
};
