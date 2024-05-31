const path = require('path');
const webpack = require('webpack');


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


            /*             {
                            test: /\.(frag|vert|fragment|vertex|shader|glsl)$/,
                            use: [{
                                loader: '@youyouzone/shader-loader',
                                options: {
                                    publicPath: './libs/PencilLines', // folder of shader files, defautl is './'
                                }
                            }]
                        }, */

            {
                test: /\.tsx?$/,
                use: 'ts-loader',
                exclude: /node_modules/,
            },
            // {
            //     test: /\.js$/,
            //     exclude: /node_modules/,
            //     use: {
            //         loader: 'babel-loader',
            //         options: {
            //             presets: ['@babel/preset-env'],
            //         },
            //     },
            // },

            {
                test: /\.s[ac]ss$/i,
                use: [
                    // Creates `style` nodes from JS strings
                    "style-loader",
                    // Translates CSS into CommonJS
                    "css-loader",
                    // Compiles Sass to CSS
                    "sass-loader",
                ],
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
        extensions: ['.tsx', '.ts', '.js', '.glsl','.json'],
    },


    output: {
        publicPath: '/',
        // clean: true,

        filename: 'bundle.js',
        // filename: '[name].js',
        path: path.resolve(__dirname, './../public/'),
    },

    optimization: {
        minimize: false,
        // runtimeChunk: 'single',
    },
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
};