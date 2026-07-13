const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "../..");

function loadAndValidateTargets({ controlPort = 3399, checkWebpack = true } = {}) {
    const targets = JSON.parse(fs.readFileSync(path.join(ROOT, "dev-targets.json"), "utf8"));
    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    const ids = new Set();
    const ports = new Set([controlPort]);
    const outputs = new Set();

    for (const target of targets) {
        if (!target.id || ids.has(target.id)) throw new Error(`Повторяющийся dev target id: ${target.id}`);
        if (!Number.isInteger(target.port) || ports.has(target.port)) {
            throw new Error(`Повторяющийся или неверный порт dev target ${target.id}: ${target.port}`);
        }
        if (!Array.isArray(target.command) || target.command.length !== 3 || target.command[0] !== "npm" || target.command[1] !== "run") {
            throw new Error(`Для dev target ${target.id} разрешена только command-маска npm run <script>`);
        }
        if (!packageJson.scripts?.[target.command[2]]) {
            throw new Error(`Dev target ${target.id}: не найден package script ${target.command[2]}`);
        }
        if (!target.output || outputs.has(target.output)) {
            throw new Error(`Повторяющийся или пустой output dev target ${target.id}: ${target.output}`);
        }
        for (const requiredPath of [target.sourceRoot, target.entry, target.html, target.webpackConfig]) {
            if (!requiredPath || !fs.existsSync(path.join(ROOT, requiredPath))) {
                throw new Error(`Dev target ${target.id}: не найден ${requiredPath}`);
            }
        }
        if (target.kind !== "launcher") {
            const standaloneHtml = fs.readFileSync(path.join(ROOT, target.html), "utf8");
            const loaderCss = "/runtime/soulmine-loader.css";
            const loaderScript = "/runtime/soulmine-loader.js";
            const loaderIndex = standaloneHtml.indexOf(loaderScript);
            const bundleIndex = standaloneHtml.indexOf(target.output);
            if (!standaloneHtml.includes(loaderCss) || loaderIndex < 0) {
                throw new Error(`Dev target ${target.id}: standalone HTML не подключает общий Soulmine Loader`);
            }
            if (bundleIndex >= 0 && loaderIndex > bundleIndex) {
                throw new Error(`Dev target ${target.id}: Soulmine Loader должен подключаться раньше bundle`);
            }
        }
        if (!Array.isArray(target.openUrls) || !target.openUrls.length) {
            throw new Error(`Dev target ${target.id}: openUrls не заданы`);
        }
        for (const url of target.openUrls) {
            const parsed = new URL(url);
            if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || Number(parsed.port) !== target.port) {
                throw new Error(`Dev target ${target.id}: URL ${url} не соответствует порту ${target.port}`);
            }
        }
        ids.add(target.id);
        ports.add(target.port);
        outputs.add(target.output);
    }

    if (checkWebpack) validateWebpackConfigs(targets);
    return targets;
}

function validateWebpackConfigs(targets) {
    const oldControlled = process.env.SOULMINE_CONTROLLED;
    const oldProject = process.env.PROJECT;
    process.env.SOULMINE_CONTROLLED = "true";
    try {
        for (const target of targets) {
            const configPath = path.join(ROOT, target.webpackConfig);
            if (target.webpackConfig.endsWith("webpack.project-dev.js")) process.env.PROJECT = target.id;
            delete require.cache[require.resolve(configPath)];
            const config = require(configPath);
            const entries = Array.isArray(config.entry) ? config.entry : [config.entry];
            const expectedEntry = `./${target.entry.replace(/^\.\//, "")}`;
            if (config.devServer?.port !== target.port) throw new Error(`${target.id}: webpack port не совпадает с manifest`);
            if (config.devServer?.host !== "0.0.0.0") throw new Error(`${target.id}: webpack devServer.host должен быть 0.0.0.0 для доступа из локальной сети`);
            if (config.output?.filename !== target.output) throw new Error(`${target.id}: webpack output не совпадает с manifest`);
            if (!entries.includes(expectedEntry)) throw new Error(`${target.id}: webpack entry не совпадает с manifest`);
        }
    } finally {
        if (oldControlled === undefined) delete process.env.SOULMINE_CONTROLLED;
        else process.env.SOULMINE_CONTROLLED = oldControlled;
        if (oldProject === undefined) delete process.env.PROJECT;
        else process.env.PROJECT = oldProject;
    }
}

module.exports = { ROOT, loadAndValidateTargets };
