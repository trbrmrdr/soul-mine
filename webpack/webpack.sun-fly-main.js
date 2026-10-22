const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

const config = merge(common, {
    mode: "production",
    devtool: false,
    // three больше не external: глобал `THREE` клал лаунчер, а он удалён.
    // Страница загружает один самодостаточный бандл.
    optimization: {
        minimize: true,
        splitChunks: false,
        runtimeChunk: false,
    },
});

// Вход тот же, что у dev: bundle.ts только реэкспортировал класс и сам себя
// не запускал — запускал его лаунчер. Страница должна стартовать сама.
config.entry = ["./src/projects/sun_fly/standalone.ts"];
config.output = {
    ...config.output,
    filename: "projects/sun-fly/sun-fly.js",
    // Worker-chunk WorldField (этап 4.2) — рядом с бандлом, в деплой.
    chunkFilename: "projects/sun-fly/[name].js",
};

for (const rule of config.module?.rules || []) {
    if (String(rule.test) !== String(/\.tsx?$/)) continue;
    rule.use = {
        loader: "ts-loader",
        options: { onlyCompileBundledFiles: true },
    };
}

module.exports = config;
