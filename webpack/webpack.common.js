const path = require('path');
const webpack = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');


module.exports = {
    entry: [
        // "./src/client/saves.js",
        // "./src/client/helper.js",
        // "./src/client/vars.js",
        "./src/index.ts"
    ],


    module: {
        rules: [

            {
                test: /\.(glsl|vs|fs|vert|frag|cpp)$/,
                exclude: /node_modules/,
                use: [
                    {
                        loader: 'raw-loader',
                        options: {
                            esModule: false,
                        },
                    },
                    // 'glslify-loader',
                ],
            },
            {
                test: /\.tsx?$/,
                use: {
                    loader: 'ts-loader',
                    options: {
                        onlyCompileBundledFiles: true,
                    },
                },
                exclude: /node_modules/,
            },
            {

                test: /\.s[ac]ss$/i,
                use: [
                    // process.env.RELEASE === 'true' ? MiniCssExtractPlugin.loader : 
                    'style-loader',
                    "css-loader",
                    'postcss-loader',
                    "sass-loader",
                ]
            },
            {
                test: /\.(woff(2)?|eot|ttf|otf|svg|png|jpg|jpeg|gif)$/i,
                type: 'asset/resource',
                generator: {
                    filename: 'assets_gen/[name][ext]', // Указание директории для шрифтов и SVG
                },
            },
        ],
    },
    resolve: {
        fallback: { "os": false },
        alias: {
            // three: path.resolve('./node_modules/three'),
            // three: path.resolve('./src/client/libs/three.js'),
            // threeCSG: path.resolve('./src/client/libs/ThreeCSG'),
        },
        extensions: ['.tsx', '.ts', '.js', '.glsl', '.json'],
    },


    output: {
        // publicPath: '/',
        // clean: true,

        filename: 'bundle.js',
        chunkFilename: 'assets_gen/chunks/[name].js',
        // filename: '[name].js',
        path: path.resolve(__dirname, './../public/'),
    },  

    // optimization: {
    //     runtimeChunk: 'single',
    // },
    // optimization: {
    //     runtimeChunk: true
    //     // splitChunks: {
    //     //     chunks: 'all',
    //     // },
    // },

    // optimization: {
    //     minimize: true,
    //     splitChunks: {
    //         minChunks: Infinity,
    //         chunks: 'all'
    //     }
    // }

    plugins: [
        
    ]
};
