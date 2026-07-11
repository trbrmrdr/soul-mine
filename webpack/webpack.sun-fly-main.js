const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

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

config.entry = ["./src/projects/sun_fly/bundle.ts"];
config.output = {
    ...config.output,
    filename: "projects/sun-fly/sun-fly.js",
};

for (const rule of config.module?.rules || []) {
    if (String(rule.test) !== String(/\.tsx?$/)) continue;
    rule.use = {
        loader: "ts-loader",
        options: { onlyCompileBundledFiles: true },
    };
}

module.exports = config;
