const path = require('path');
const webpack = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

const RU_WEEKDAYS = [
    'воскресенье',
    'понедельник',
    'вторник',
    'среда',
    'четверг',
    'пятница',
    'суббота',
];
const RU_MONTHS = [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
];
const pad2 = (value) => String(value).padStart(2, '0');
const createBuildStamp = () => {
    const date = new Date();
    return [
        RU_WEEKDAYS[date.getDay()],
        `${date.getDate()} ${RU_MONTHS[date.getMonth()]} ${date.getFullYear()}`,
        `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
    ].join(', ');
};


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
                use: 'ts-loader',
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
            '@soulmine/tp-menu/styles$': path.resolve(__dirname, '../../packages/tp-menu/src/tweakpane/TweakpaneTheme.scss'),
            '@soulmine/tp-menu': path.resolve(__dirname, '../../packages/tp-menu/src'),
            // Пакет вынесен наружу и имеет собственный node_modules, поэтому
            // tweakpane принудительно резолвится в единственную копию проекта.
            tweakpane: path.resolve(__dirname, '../node_modules/tweakpane'),
            '@tweakpane/core': path.resolve(__dirname, '../node_modules/@tweakpane/core'),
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
        new webpack.DefinePlugin({
            __SOULMINE_BUILD_STAMP__: JSON.stringify(createBuildStamp()),
        }),
    ]
};
