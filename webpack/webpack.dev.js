const { merge } = require('webpack-merge')
const common = require('./webpack.common.js')
const path = require('path');
const webpack = require('webpack');


module.exports = merge(common, {
    mode: 'development',

    
  
    devServer: {

        // client: { overlay: false },
        // stats: 'errors-only',
        // host: '192.168.68.100',
        port: 3379,
        // disableHostCheck:true,
        static: {
            directory: path.join(__dirname, './../public'),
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
})
