const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const TerserPlugin = require("terser-webpack-plugin");
var WebpackObfuscator = require('webpack-obfuscator');
const { webpack } = require('webpack');

module.exports = merge(common, {
    mode: 'production',
    performance: {
        hints: false
    },
    optimization: {
        minimize: true,
        minimizer: [new TerserPlugin()],
    }, 
    plugins: [
        new WebpackObfuscator({rotateStringArray: true, reservedStrings: [ '\s*' ]}, []),
        // new webpack.DefinePlugin({
        //     'process.env': {
        //         PRODUCTION: true,
        //     }
        // }),
    ],
  
});