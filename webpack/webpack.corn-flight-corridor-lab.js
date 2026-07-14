const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");
const path = require("path");
const { getDevTarget } = require("./dev-targets.js");
const { withDevReloadGate } = require("./dev-reload-gate.js");

const isRelease = process.env.RELEASE === "true";
const devTarget = getDevTarget("corn-flight-corridor-lab");
const publicRoot = path.resolve(__dirname, "../public");
const generatedBundleIgnores = [
    path.join(publicRoot, "*.js"),
    path.join(publicRoot, "*.js.map"),
    path.join(publicRoot, "labs/**/*.js"),
    path.join(publicRoot, "labs/**/*.js.map"),
    path.join(publicRoot, "projects/**/*.js"),
    path.join(publicRoot, "projects/**/*.js.map"),
];

const limitTsLoaderToBundle = (config) => {
    for (const rule of config.module?.rules || []) {
        if (String(rule.test) !== String(/\.tsx?$/)) continue;
        rule.use = {
            loader: "ts-loader",
            options: { onlyCompileBundledFiles: true },
        };
    }
    return config;
};

const config = merge(common, {
    mode: isRelease ? "production" : "development",
    devtool: isRelease ? false : "source-map",
    devServer: {
        host: "0.0.0.0",
        port: devTarget.port,
        open: process.env.SOULMINE_CONTROLLED === "true" ? false : devTarget.open,
        static: {
            directory: publicRoot,
            // Source graph лаборатории продолжает пересобираться Webpack-ом. Static
            // watcher выключен, чтобы HTML/assets соседних standalone target не
            // перезагружали Corridor Lab; пользователь обновляет такие файлы вручную.
            watch: false,
        },
        hot: false,
    },
    optimization: {
        minimize: isRelease,
        splitChunks: false,
        runtimeChunk: false,
    },
    watchOptions: {
        ignored: [
            "**/node_modules/**",
            path.resolve(__dirname, "../src/projects/sun_fly/**"),
            ...generatedBundleIgnores,
            path.join(publicRoot, "assets_gen/**"),
        ],
    },
});

config.entry = [devTarget.entry];
config.output = {
    ...config.output,
    filename: devTarget.output,
};

module.exports = limitTsLoaderToBundle(isRelease ? config : withDevReloadGate(config));
