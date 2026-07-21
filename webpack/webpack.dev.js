const { merge } = require('webpack-merge')
const common = require('./webpack.common.js')
const path = require('path');
const webpack = require('webpack');
const { getDevTarget } = require('./dev-targets.js');
const { withDevReloadGate } = require('./dev-reload-gate.js');
const { getSeedThreeDevStaticEntries } = require('./seedthree-dev-assets.js');

const devTarget = getDevTarget('site');
const publicRoot = path.join(__dirname, './../public');
const skyBoxLabRoot = path.resolve(__dirname, './../src/projects/sun_fly/Labs/SkyBoxLab');
const cornFlightRoot = path.resolve(__dirname, './../src/projects/CornFlight');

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
        host: '0.0.0.0',
        port: devTarget.port,
        // disableHostCheck:true,
        static: [{
            directory: publicRoot,
            watch: {
                ignored: [
                    path.join(publicRoot, 'skybox-lab.html'),
                    path.join(publicRoot, 'skybox-lab.js'),
                    path.join(publicRoot, 'skybox-lab.js.map'),
                    path.join(publicRoot, 'skybox-lab.js.LICENSE.txt'),
                    path.join(publicRoot, 'projects/corn-flight/**'),
                    path.join(publicRoot, 'labs/corn-flight/**'),
                ],
            },
        }, {
            // Временные изоляционные профили AI-агентов (?agent_profile=, см. AGENTS.md).
            directory: path.resolve(__dirname, '../tmp/agent-profiles'),
            publicPath: '/agent-profiles',
            watch: false,
        }, ...getSeedThreeDevStaticEntries()],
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
            `${cornFlightRoot}/**`,
            path.join(publicRoot, 'skybox-lab.*'),
            path.join(publicRoot, 'projects/corn-flight/**'),
            path.join(publicRoot, 'labs/corn-flight/**'),
        ],
    },
})

config.entry = [devTarget.entry];
config.output = {
    ...config.output,
    filename: devTarget.output,
};

module.exports = limitTsLoaderToBundle(withDevReloadGate(config));
