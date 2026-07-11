const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");
const path = require("path");

const isRelease = process.env.RELEASE === "true";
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
        port: 3336,
        open: ["/labs/corn-flight/"],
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

config.entry = ["./src/projects/CornFlight/index.ts"];
config.output = {
    ...config.output,
    filename: "projects/corn-flight/corn-flight-lab.js",
};

module.exports = limitTsLoaderToBundle(config);
