#!/usr/bin/env node
"use strict";

const { spawnSync } = require("child_process");
const path = require("path");
const {
    assertServiceWorkerRevision,
    createNextManifest,
    readReleaseManifest,
    writeReleaseState,
} = require("./release-policy");

const ROOT = path.resolve(__dirname, "../..");

const HELP = `Soulmine release

Использование:
  npm run release                         build + версия + Firebase Hosting
  npm run release:reset-assets            то же, с новой ревизией asset cache
  npm run release:reset-settings          то же, с новой ревизией настроек
  npm run release:reset-all               сброс asset cache и настроек

Безопасная проверка:
  npm run release:dry-run
  npm run release:reset-all -- --dry-run
  npm run release:build-only
  npm run release:reset-assets -- --build-only

Параметры:
  --reset-assets    поднять namespace Cache Storage; старые soulmine-assets-* удалит новый SW
  --reset-settings  поднять стабильную settingsRevision для BaseOptions
  --reset-all       применить оба сброса
  --build-only      собрать релиз и обновить версию/manifest, но не запускать Firebase deploy
  --dry-run         только показать план; не собирать, не менять файлы и не публиковать
  --help, -h        показать эту справку
`;

function parseArgs(args) {
    const options = {
        resetAssets: false,
        resetSettings: false,
        buildOnly: false,
        dryRun: false,
        help: false,
    };

    for (const arg of args) {
        if (arg === "--reset-assets") options.resetAssets = true;
        else if (arg === "--reset-settings") options.resetSettings = true;
        else if (arg === "--reset-all") {
            options.resetAssets = true;
            options.resetSettings = true;
        } else if (arg === "--build-only") options.buildOnly = true;
        else if (arg === "--dry-run") options.dryRun = true;
        else if (arg === "--help" || arg === "-h") options.help = true;
        else throw new Error(`Неизвестный параметр: ${arg}`);
    }

    return options;
}

function run(command, args) {
    console.log(`\n> ${command} ${args.join(" ")}`);
    const result = spawnSync(command, args, {
        cwd: ROOT,
        env: process.env,
        stdio: "inherit",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        throw new Error(`Команда завершилась с кодом ${String(result.status)}: ${command} ${args.join(" ")}`);
    }
}

function printPlan(options, current, next) {
    const deployMode = options.dryRun
        ? "нет (dry-run)"
        : options.buildOnly
            ? "нет (build-only)"
            : "да (Firebase Hosting)";
    console.log("План релиза Soulmine:");
    console.log(`  build:                ${options.dryRun ? "нет (dry-run)" : "да"}`);
    console.log(`  up_version.js:        ${options.dryRun ? "нет (dry-run)" : "да"}`);
    console.log(`  deploy:               ${deployMode}`);
    console.log(`  asset cache revision: ${current.assetCacheRevision} -> ${next.assetCacheRevision}`);
    console.log(`  settings revision:    ${current.settingsRevision} -> ${next.settingsRevision}`);
    console.log(`  release id:           ${next.releaseId}`);
}

function main(args = process.argv.slice(2)) {
    const options = parseArgs(args);
    if (options.help) {
        console.log(HELP);
        return;
    }

    const current = readReleaseManifest();
    assertServiceWorkerRevision(current);
    const next = createNextManifest(current, options);
    printPlan(options, current, next);

    if (options.dryRun) {
        console.log("\nDry-run завершён: файловые и внешние операции не выполнялись.");
        return;
    }

    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    run(npm, ["run", "build"]);
    run(process.execPath, ["./up_version.js"]);
    writeReleaseState(next);
    console.log("\nRelease manifest и политика кэша обновлены.");

    if (!options.buildOnly) {
        run(npm, ["run", "deploy:hosting"]);
    }

    console.log(`\nРелиз ${next.releaseId} подготовлен${options.buildOnly ? " без публикации" : " и опубликован"}.`);
}

if (require.main === module) {
    try {
        main();
    } catch (error) {
        console.error(`\nRelease остановлен: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
    }
}

module.exports = { HELP, main, parseArgs, printPlan };
