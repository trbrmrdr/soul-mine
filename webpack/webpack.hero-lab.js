const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const path = require('path');
const webpack = require('webpack');

const isRelease = process.env.RELEASE === 'true';
const sunFlyRoot = path.resolve(__dirname, './../src/projects/sun_fly');
const labRoot = path.resolve(sunFlyRoot, './Labs/HeroLab');
const publicRoot = path.join(__dirname, './../public');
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
            options: {
                onlyCompileBundledFiles: true,
            },
        };
    }
    return config;
};

const config = merge(common, {
    mode: isRelease ? 'production' : 'development',
    devtool: isRelease ? false : 'source-map',
    devServer: {
        host: '0.0.0.0',
        port: 3335,
        open: ['/labs/hero/'],
        static: {
            directory: publicRoot,
            watch: {
                ignored: [
                    path.join(publicRoot, 'bundle.js'),
                    path.join(publicRoot, 'bundle.js.map'),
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
            path.resolve(sunFlyRoot, './Components/Grass/**'),
            path.resolve(sunFlyRoot, './Components/CloudField/**'),
            path.resolve(sunFlyRoot, './Components/MorphMesh/**'),
            path.resolve(sunFlyRoot, './Components/WorldField/**'),
            path.resolve(sunFlyRoot, './Physics/**'),
            path.join(publicRoot, 'bundle.*'),
            path.join(publicRoot, 'assets_gen/**'),
        ],
    },
});

config.entry = [
    './src/projects/sun_fly/Labs/HeroLab/index.ts',
];

config.output = {
    ...config.output,
    filename: 'labs/hero/hero-lab.js',
};

config.plugins = [
    ...(config.plugins || []),
    replaceSunFlyModule('options', path.resolve(labRoot, './HeroLabOptions.ts')),
];

module.exports = limitTsLoaderToBundle(config);
