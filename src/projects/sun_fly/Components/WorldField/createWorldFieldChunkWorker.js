// Единственное место, где создаётся Worker генерации чанков.
//
// Файл намеренно .js: webpack 5 распознаёт `new Worker(new URL(..., import.meta.url))`
// нативно и собирает worker отдельным chunk-ом без worker-loader, а `import.meta`
// в TypeScript 4.5 требует `module: es2020+`, которого в tsconfig проекта нет.
// Типы — в соседнем `createWorldFieldChunkWorker.d.ts`. Имя chunk-а и его путь
// (`projects/sun-fly/[name].js`, рядом с основным бандлом, см. webpack-конфиги)
// заданы так, чтобы файл попадал в деплой: `assets_gen/**` исключён из hosting.
export function createWorldFieldChunkWorker() {
    return new Worker(
        new URL(
            /* webpackChunkName: "sun-fly.worldfield-chunk-worker" */
            "./WorldFieldChunkWorker.ts",
            import.meta.url,
        ),
        { name: "worldfield-chunks" },
    );
}
