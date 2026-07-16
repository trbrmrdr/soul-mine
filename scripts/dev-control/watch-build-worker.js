const path = require("path");
const webpack = require("webpack");

const { ROOT } = require("./manifest.js");
const {
    WATCH_BUILD_DEBOUNCE_MS,
    WATCH_BUILD_PROJECTS,
    WATCH_EVENT_PREFIX,
} = require("./watch-builds.js");

function emit(type, details = {}) {
    process.stdout.write(`${WATCH_EVENT_PREFIX}${JSON.stringify({ type, at: Date.now(), ...details })}\n`);
}

function fail(message) {
    emit("fatal", { message });
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
}

const actionId = process.argv[2];
const project = WATCH_BUILD_PROJECTS[actionId];
if (!project) {
    fail(`WATCH BUILD worker: action ${actionId || "<empty>"} не входит в белый список`);
} else {
    const debounceMs = Math.max(100, Number(process.env.SOULMINE_WATCH_DEBOUNCE_MS) || WATCH_BUILD_DEBOUNCE_MS);
    process.env.RELEASE = "true";

    let config;
    try {
        const configPath = path.resolve(ROOT, project.config);
        if (configPath !== ROOT && !configPath.startsWith(`${ROOT}${path.sep}`)) {
            throw new Error(`config выходит за пределы проекта: ${project.config}`);
        }
        config = require(configPath);
        if (!config || Array.isArray(config) || typeof config !== "object") {
            throw new Error("ожидался один webpack config object");
        }
    } catch (error) {
        fail(`WATCH BUILD worker: не удалось загрузить ${project.config}: ${error.stack || error.message}`);
    }

    if (config) {
        const watchOptions = {
            ...(config.watchOptions || {}),
            aggregateTimeout: debounceMs,
        };
        if (!Object.prototype.hasOwnProperty.call(watchOptions, "ignored")) watchOptions.ignored = /node_modules/;

        let compiler = null;
        try {
            compiler = webpack(config);
        } catch (error) {
            fail(`WATCH BUILD worker: webpack config отклонён: ${error.stack || error.message}`);
        }
        if (compiler) {
            let closing = false;
            let watcher = null;

            compiler.hooks.invalid.tap("SoulmineWatchBuild", (fileName) => {
                const file = fileName ? path.relative(ROOT, fileName).split(path.sep).join("/") : null;
                emit("invalid", { file });
            });
            compiler.hooks.watchRun.tap("SoulmineWatchBuild", () => emit("build-start"));
            compiler.hooks.failed.tap("SoulmineWatchBuild", (error) => {
                emit("fatal", { message: error.message });
            });

            const close = (signal) => {
                if (closing) return;
                closing = true;
                process.stderr.write(`WATCH BUILD worker: ${signal}, закрываю webpack watcher…\n`);
                const forceTimer = setTimeout(() => process.exit(1), 3500);
                forceTimer.unref?.();
                watcher?.close(() => {
                    clearTimeout(forceTimer);
                    process.exit(0);
                });
            };
            process.on("SIGINT", () => close("SIGINT"));
            process.on("SIGTERM", () => close("SIGTERM"));

            emit("ready", { actionId, debounceMs });
            watcher = compiler.watch(watchOptions, (error, stats) => {
                if (error) {
                    emit("build-error", { message: error.message });
                    process.stderr.write(`${error.stack || error.message}\n`);
                    return;
                }
                const hasErrors = Boolean(stats?.hasErrors());
                const output = stats?.toString({
                    all: false,
                    assets: true,
                    errors: true,
                    errorDetails: true,
                    warnings: true,
                    timings: true,
                    builtAt: true,
                });
                if (output) (hasErrors ? process.stderr : process.stdout).write(`${output}\n`);
                emit(hasErrors ? "build-error" : "build-success", {
                    hash: stats?.hash || null,
                    durationMs: stats?.endTime && stats?.startTime ? stats.endTime - stats.startTime : null,
                });
            });
        }
    }
}
