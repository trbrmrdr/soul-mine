const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");
const path = require("path");
const { getDevTarget } = require("./dev-targets.js");
const { withDevReloadGate } = require("./dev-reload-gate.js");

const isRelease = process.env.RELEASE === "true";
const devTarget = getDevTarget("corn-flight");
const publicRoot = path.resolve(__dirname, "./../public");

const limitTsLoaderToBundle = (config) => {
    for (const rule of config.module?.rules || []) {
        if (String(rule.test) !== String(/\.tsx?$/)) continue;
        rule.use = {
            loader: "ts-loader",
            options: {
                onlyCompileBundledFiles: true,
            },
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
            watch: {
                ignored: [
                    path.join(publicRoot, "bundle.js"),
                    path.join(publicRoot, "bundle.js.map"),
                    path.join(publicRoot, "projects/corn-flight/corn-flight.js"),
                    path.join(publicRoot, "projects/corn-flight/corn-flight.js.map"),
                    path.join(publicRoot, "assets_gen/**"),
                ],
            },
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
            path.resolve(__dirname, "./../src/projects/sun_fly/**"),
            path.join(publicRoot, "bundle.*"),
            path.join(publicRoot, "labs/sky-layers/**"),
            path.join(publicRoot, "labs/hero/**"),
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
