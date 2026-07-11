const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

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
    mode: "production",
    devtool: false,
    externals: {
        three: "THREE",
    },
    optimization: {
        minimize: true,
        splitChunks: false,
        runtimeChunk: false,
    },
});

config.entry = ["./src/projects/CornFlight/index.ts"];
config.output = {
    ...config.output,
    filename: "projects/corn-flight/corn-flight.js",
};

module.exports = limitTsLoaderToBundle(config);
