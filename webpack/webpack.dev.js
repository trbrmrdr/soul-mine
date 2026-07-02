const { merge } = require('webpack-merge')
const common = require('./webpack.common.js')
const path = require('path');
const webpack = require('webpack');

const publicRoot = path.join(__dirname, './../public');
const skyBoxLabRoot = path.resolve(__dirname, './../src/projects/sun_fly/Labs/SkyBoxLab');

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
    mode: 'development',

    
  
    devServer: {

        // client: { overlay: false },
        // stats: 'errors-only',
        // host: '192.168.68.100',
        port: 3379,
        // disableHostCheck:true,
        static: {
            directory: publicRoot,
            watch: {
                ignored: [
                    path.join(publicRoot, 'skybox-lab.html'),
                    path.join(publicRoot, 'skybox-lab.js'),
                    path.join(publicRoot, 'skybox-lab.js.map'),
                    path.join(publicRoot, 'skybox-lab.js.LICENSE.txt'),
                ],
            },
        },
        hot: false,



        // contentBase: path.resolve(__dirname, 'dist'),
        // writeToDisk: true,
        // index: 'index.html',
        // port: 9090,
        // hot: true,
        // inline: true,

    },

    // devtool: 'eval-source-map',
    
    devtool: 'source-map',
    optimization: {
        minimize: false,
    },
    watchOptions: {
        ignored: [
            '**/node_modules/**',
            `${skyBoxLabRoot}/**`,
            path.join(publicRoot, 'skybox-lab.*'),
        ],
    },
})

module.exports = limitTsLoaderToBundle(config);
