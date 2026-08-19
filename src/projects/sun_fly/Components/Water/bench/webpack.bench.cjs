// Одноразовая сборка bench-бандла воды (не target и не production):
//   npx webpack --config src/projects/sun_fly/Components/Water/bench/webpack.bench.cjs
// Результат: tmp/agent-profiles/claude-water-bench.js (папка ignored и раздаётся
// dev-server'ом по /agent-profiles/), `three` берётся из window.__WATER_BENCH_THREE__
// (harvest из живой сцены, см. console-mount.js).
const path = require("path");

// bench → Water → Components → sun_fly → projects → src → корень Sun-Fly.
const root = path.resolve(__dirname, "../../../../../../");

module.exports = {
    mode: "development",
    devtool: false,
    context: root,
    entry: path.resolve(__dirname, "entry.ts"),
    output: {
        path: path.resolve(root, "tmp/agent-profiles"),
        filename: "claude-water-bench.js",
    },
    externals: {
        three: "var __WATER_BENCH_THREE__",
    },
    resolve: {
        extensions: [".ts", ".js", ".glsl"],
    },
    module: {
        rules: [
            {
                test: /\.(glsl|vert|frag)$/,
                use: [{ loader: "raw-loader", options: { esModule: false } }],
            },
            {
                test: /\.tsx?$/,
                use: [{
                    loader: "ts-loader",
                    options: {
                        transpileOnly: true,
                        onlyCompileBundledFiles: true,
                        configFile: path.resolve(root, "tsconfig.json"),
                    },
                }],
            },
        ],
    },
    optimization: { minimize: false, splitChunks: false, runtimeChunk: false },
};
