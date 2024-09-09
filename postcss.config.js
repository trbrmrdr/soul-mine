module.exports = {
    plugins: [
        require('autoprefixer')({
            overrideBrowserslist: ['> 1%', 'last 2 versions', 'not dead'],
            grid: true, // включить поддержку префиксов для CSS Grid
        }),
    ],
};
