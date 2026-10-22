const { merge } = require("webpack-merge");
const path = require("path");
const common = require("./webpack.common.js");
const { targets, getDevTarget } = require("./dev-targets.js");
const { withDevReloadGate } = require("./dev-reload-gate.js");
const { getSeedThreeDevStaticEntries } = require("./seedthree-dev-assets.js");

const projectId = process.env.PROJECT || "sun-fly";
const project = getDevTarget(projectId);
const publicRoot = path.resolve(__dirname, "../public");
const otherProjectRoots = Object.entries(targets)
    .filter(([id, definition]) => definition.kind === "project" && id !== projectId)
    .map(([, definition]) => `${definition.sourceRoot}/**`);

const config = merge(common, {
    name: `project:${projectId}`,
    mode: "development",
    devtool: "source-map",
    devServer: {
        // Удержание распространяется на всё, что рисуется поверх страницы, а не
        // только на перезагрузку: под LOCKED работа не должна закрываться
        // красным экраном при каждой неудачной пересборке. Ошибка сборки и так
        // видна в шапке TP-меню и в панели Dev Control (`build` в /api/status).
        // runtimeErrors остаются: непойманное исключение означает, что страница
        // уже сломана, и удерживать там нечего.
        client: { overlay: { errors: false, warnings: false, runtimeErrors: true } },
        host: "0.0.0.0",
        port: project.port,
        open: process.env.SOULMINE_CONTROLLED === "true" ? false : project.open,
        hot: false,
        static: [{
            directory: publicRoot,
            watch: {
                ignored: [
                    path.join(publicRoot, "*.js"),
                    path.join(publicRoot, "*.js.map"),
                    path.join(publicRoot, "labs/**/*.js"),
                    path.join(publicRoot, "labs/**/*.js.map"),
                    path.join(publicRoot, "projects/**"),
                    path.join(publicRoot, "assets_gen/**"),
                ],
            },
        }, {
            // Временные изоляционные профили AI-агентов (?agent_profile=, см. AGENTS.md).
            directory: path.resolve(__dirname, "../tmp/agent-profiles"),
            publicPath: "/agent-profiles",
            watch: false,
        }, ...(projectId === "sun-fly" ? getSeedThreeDevStaticEntries() : [])],
    },
    optimization: {
        minimize: false,
        splitChunks: false,
        runtimeChunk: false,
    },
    watchOptions: {
        ignored: [
            "**/node_modules/**",
            ...otherProjectRoots,
            path.join(publicRoot, "*.js"),
            path.join(publicRoot, "*.js.map"),
            path.join(publicRoot, "labs/**/*.js"),
            path.join(publicRoot, "labs/**/*.js.map"),
            path.join(publicRoot, "projects/**"),
            path.join(publicRoot, "assets_gen/**"),
        ],
    },
});

config.entry = [project.entry];
config.output = {
    ...config.output,
    filename: project.output,
    // Worker-chunk (WorldField, этап 4.2) лежит рядом с бандлом проекта:
    // общий `assets_gen/chunks` исключён из Firebase hosting, а publicPath
    // `auto` уже разворачивается в корень `public/`.
    chunkFilename: path.posix.join(path.posix.dirname(project.output), "[name].js"),
};

for (const rule of config.module?.rules || []) {
    if (String(rule.test) !== String(/\.tsx?$/)) continue;
    rule.use = {
        loader: "ts-loader",
        options: { onlyCompileBundledFiles: true },
    };
}

module.exports = withDevReloadGate(config);
