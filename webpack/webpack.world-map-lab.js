const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const path = require('path');
const webpack = require('webpack');
const { getDevTarget } = require('./dev-targets.js');
const { withDevReloadGate } = require('./dev-reload-gate.js');

const isRelease = process.env.RELEASE === 'true';
const devTarget = getDevTarget('world-map-lab');
const sunFlyRoot = path.resolve(__dirname, './../src/projects/sun_fly');
const labRoot = path.resolve(sunFlyRoot, './Labs/WorldMapLab');
const publicRoot = path.join(__dirname, './../public');
const generatedBundleIgnores = [
    path.join(publicRoot, '*.js'),
    path.join(publicRoot, '*.js.map'),
    path.join(publicRoot, 'labs/**/*.js'),
    path.join(publicRoot, 'labs/**/*.js.map'),
    path.join(publicRoot, 'projects/**/*.js'),
    path.join(publicRoot, 'projects/**/*.js.map'),
];
const replaceSunFlyModule = (moduleName, replacementPath) => new webpack.NormalModuleReplacementPlugin(
    new RegExp(`(^|/)${moduleName}$`),
    (resource) => {
        if (!String(resource.context || '').startsWith(sunFlyRoot)) return;
        resource.request = replacementPath;
    },
);
const limitTsLoaderToBundle = (config) => {
    for (const rule of config.module?.rules || []) {
        if (String(rule.test) !== String(/\.tsx?$/)) continue;
        rule.use = {
            loader: 'ts-loader',
            options: { onlyCompileBundledFiles: true },
        };
    }
    return config;
};

const config = merge(common, {
    mode: isRelease ? 'production' : 'development',
    devtool: isRelease ? false : 'source-map',
    devServer: {
        host: '0.0.0.0',
        port: devTarget.port,
        open: process.env.SOULMINE_CONTROLLED === 'true' ? false : devTarget.open,
        static: {
            directory: publicRoot,
            watch: {
                ignored: [
                    ...generatedBundleIgnores,
                    path.join(publicRoot, 'assets_gen/**'),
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
            '**/node_modules/**',
            ...generatedBundleIgnores,
            path.join(publicRoot, 'assets_gen/**'),
        ],
    },
});

config.entry = [devTarget.entry];
config.output = { ...config.output, filename: devTarget.output };
config.plugins = [
    ...(config.plugins || []),
    replaceSunFlyModule('options', path.resolve(labRoot, './WorldMapLabOptions.ts')),
];

module.exports = limitTsLoaderToBundle(isRelease ? config : withDevReloadGate(config));
