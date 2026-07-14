#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const { spawnSync } = require("child_process");
const path = require("path");
const { parseArgs } = require("./release");
const {
    MANIFEST_PATH,
    SERVICE_WORKER_PATH,
    LOADER_PATH,
    RUNTIME_POLICY_PATH,
} = require("./release-policy");

const RELEASE_SCRIPT = path.join(__dirname, "release.js");

function runCli(args) {
    return spawnSync(process.execPath, [RELEASE_SCRIPT, ...args], {
        cwd: path.resolve(__dirname, "../.."),
        encoding: "utf8",
    });
}

const all = parseArgs(["--reset-all", "--build-only"]);
assert.strictEqual(all.resetAssets, true);
assert.strictEqual(all.resetSettings, true);
assert.strictEqual(all.buildOnly, true);

const help = runCli(["--help"]);
assert.strictEqual(help.status, 0, help.stderr);
assert.match(help.stdout, /npm run release:reset-assets/);
assert.match(help.stdout, /--dry-run/);

const manifestBefore = fs.readFileSync(MANIFEST_PATH, "utf8");
const workerBefore = fs.readFileSync(SERVICE_WORKER_PATH, "utf8");
const loaderBefore = fs.readFileSync(LOADER_PATH, "utf8");
const runtimePolicyBefore = fs.readFileSync(RUNTIME_POLICY_PATH, "utf8");
const current = JSON.parse(manifestBefore);
const nextAssetRevision = `v${Number(current.assetCacheRevision.slice(1)) + 1}`;
const nextSettingsRevision = `v${Number(current.settingsRevision.slice(1)) + 1}`;
const dryRun = runCli(["--reset-all", "--dry-run"]);
assert.strictEqual(dryRun.status, 0, dryRun.stderr);
assert.ok(dryRun.stdout.includes(`asset cache revision: ${current.assetCacheRevision} -> ${nextAssetRevision}`));
assert.ok(dryRun.stdout.includes(`settings revision:    ${current.settingsRevision} -> ${nextSettingsRevision}`));
assert.match(dryRun.stdout, /файловые и внешние операции не выполнялись/);
assert.strictEqual(fs.readFileSync(MANIFEST_PATH, "utf8"), manifestBefore);
assert.strictEqual(fs.readFileSync(SERVICE_WORKER_PATH, "utf8"), workerBefore);
assert.strictEqual(fs.readFileSync(LOADER_PATH, "utf8"), loaderBefore);
assert.strictEqual(fs.readFileSync(RUNTIME_POLICY_PATH, "utf8"), runtimePolicyBefore);

const unknown = runCli(["--definitely-unknown"]);
assert.notStrictEqual(unknown.status, 0);
assert.match(unknown.stderr, /Неизвестный параметр/);

console.log("Release help/dry-run tests: OK");
