const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const TerserPlugin = require("terser-webpack-plugin");
var WebpackObfuscator = require('webpack-obfuscator');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');


const config = merge(common, {
    mode: 'production',
    performance: {
        hints: false
    },
    optimization: {
        minimize: true,
        // minimizer: [new TerserPlugin()],

        splitChunks: false,
        // splitChunks: {
        //     //     //     // chunks: 'all', // Настраиваем разделение для всех чанков
        //     //     //     // maxInitialRequests: 1, // Ограничиваем количество запросов на старте
        //     //     //     // maxAsyncRequests: 1,   // Ограничиваем количество асинхронных запросов
        //     minSize: 40000,        // Минимальный размер чанка для разделения
        //     //     //     // maxSize: 0,            // Ограничение на максимальный размер чанка (0 - отключено)


        //     //     // Отключаем автоматическое разделение кода
        //     cacheGroups: {
        //         default: false,
        //         vendors: false,
        //     },
        // },
        runtimeChunk: false, // Отключаем разделение runtime-кода
    },


    plugins: [
        // new WebpackObfuscator({ rotateStringArray: true, reservedStrings: ['\s*'] }, []),
        // new webpack.DefinePlugin({
        //     'process.env': {
        //         PRODUCTION: true,
        //     }
        // }),

        // new MiniCssExtractPlugin({
        //     filename: 'assets_gen/[name].css',
        // }),
    ],

});

for (const rule of config.module?.rules || []) {
    if (String(rule.test) !== String(/\.tsx?$/)) continue;
    rule.use = {
        loader: 'ts-loader',
        options: { onlyCompileBundledFiles: true },
    };
}

module.exports = config;
