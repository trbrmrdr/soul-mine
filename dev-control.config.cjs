// Конфигурация Dev Control проекта. Контракт: packages/dev-control/SPEC.ru.md
//
// Порты объявлены здесь и только здесь. Они постоянные намеренно: origin браузера
// включает порт, а к origin привязаны localStorage, IndexedDB и Cache Storage.
// Инвалидация кэша делается версией проекта, а не сменой адреса.
//
// Актуальные адреса публикуются в tmp/dev-control/session.json: агенты берут их
// оттуда, а не из этого файла и не из правил.

module.exports = {
    // Проставлено после прохождения masks/COMPLIANCE.ru.md.
    contract: 'v1',

    projectId: 'sun-fly',
    title: 'SunFly',

    controllerPort: 3399,

    // Дефолт первого запуска, пока в панели не снята галочка «открывать браузер».
    openBrowser: true,

    // Target один: лаборатории вынесены в ../SMLabs и живут своим запуском.
    // Прежний лаунчер site (3378) таргетом Dev Control не является.
    targets: [
        {
            id: 'app',
            kind: 'command',
            // Постоянный порт SunFly: от него зависят localStorage и кэш ассетов.
            port: 3379,
            command: ['npm', 'run', 'dev:sun-fly'],
            entry: '/labs/sun-fly/',

            autoStart: true,

            // Перезагрузка сбрасывает состояние сцены и настройки стенда,
            // поэтому удержание остаётся за страницей.
            browserReload: 'manual',

            // Только то, что webpack читает один раз при старте.
            // За `src/**` не следим: это коалесцирует watch-компилятор.
            watch: [
                {
                    paths: [
                        'package.json',
                        'package-lock.json',
                        'tsconfig.json',
                        'dev-targets.json',
                        'webpack/**',
                    ],
                    action: 'restart-target',
                },
            ],
        },
    ],
};
