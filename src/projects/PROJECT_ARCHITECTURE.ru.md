# Архитектура проектов

## Режимы

- `npm run dev` — standalone SunFly по умолчанию.
- `npm run dev:sun-fly` — standalone SunFly на `http://localhost:3379/labs/sun-fly/`.
- `npm run dev:corn-flight` — standalone CornFlight на `http://localhost:3336/labs/corn-flight/`.
- `npm run dev:site` — multisite launcher на `http://localhost:3378/` с кнопками проектов.
- `npm run dev:control` — панель процессов на `http://127.0.0.1:3399/`; после запуска она показывает ссылки для доступа из локальной сети.
- `npm run build:site` — launcher, lazy project bundles и лаборатории для релиза.

Standalone entry импортирует только собственную папку проекта и реально используемые общие модули из `src/base`, `src/helper` и других framework-директорий. Исходники соседних проектов не входят в dependency graph и не вызывают их пересборку.

Multisite launcher не импортирует приложения напрямую. `ProjectRegistry` загружает bundle выбранного проекта только после выбора кнопки или URL-параметра `?project=...`.

## Добавление проекта

1. Создать project entry, который регистрирует constructor в `window.apps[projectName]`.
2. Создать standalone entry и HTML лаборатории.
3. Добавить одну запись в корневой `project-manifest.json` для launcher.
4. Добавить target с уникальным портом в корневой `dev-targets.json`.
5. Добавить production webpack-конфиг project bundle и включить его в `build:projects`.

Поля launcher manifest `project-manifest.json`:

- `id` — стабильный id проекта;
- `name` — имя в launcher и `data-name` кнопки;
- `bundleUrl` — lazy bundle multisite;
- `labUrl` — standalone URL;

Dev-поля `sourceRoot`, `entry`, `output`, `html`, `port`, `openUrls` и `command` находятся только в `dev-targets.json`; webpack-конфигурации читают их через `webpack/dev-targets.js`.

Общие framework-модули не копируются в project folders. Их изменение ожидаемо затрагивает каждый запущенный dev-server, который их импортирует.

Каждый dev-server имеет уникальный постоянный порт из `dev-targets.json`. Это исключает внутренние конфликты и дополнительно изолирует browser origin/localStorage. `mainKey` всё равно обязателен: storage-контракт не должен зависеть только от номера порта.

Каждый webpack target слушает `0.0.0.0`, чтобы его можно было открыть с другого устройства. Dev Control подставляет в URL проекта адрес сетевого интерфейса автоматически. Канонические `openUrls` в `dev-targets.json` остаются на `localhost`, а LAN-адрес формируется только во время работы контроллера. Доступ рассчитан на доверенную маршрутизируемую LAN; порты контроллера и target нельзя публиковать в интернет.

Последние журналы target сохраняются локально в `.dev-control/logs/*.ndjson` и восстанавливаются при следующем запуске Dev Control. Это runtime-данные без базы: каталог игнорируется Git, а панель разделяет текущую сессию и архивные записи.

## Добавление лаборатории

1. Создать `src/projects/<project-id>/Labs/<LabName>/` по контракту профильного `LAB_RUNTIME.md`.
2. Создать `public/labs/<lab-id>/index.html`; output должен быть `labs/<lab-id>/<lab-id>.js` или другой явно уникальной маской.
3. Добавить lab target в `dev-targets.json`: source root, entry, output, HTML, URL, port, storage key и command.
4. Добавить `dev:<lab-id>` и `build:<lab-id>` в лабораторные блоки `package.json`; включить build в `build:labs`, если лаборатория публикуется.
5. Не создавать копии общего framework и не импортировать исходники соседнего проекта.
6. Использовать `BaseApp`; обоснованное исключение подключает общий `PageRenderLifecycleController`.
7. До лабораторного bundle подключить в standalone HTML `/runtime/soulmine-loader.css` и `/runtime/soulmine-loader.js`. Для parse/GPU/собственных очередей, не представленных `fetch`/XHR, использовать публичный `SoulmineLoader.backgroundStart/backgroundDone`.
8. Выполнить `npm run dev:validate`, проверить видимую и доступную сцену под начальным loader, переход бесконечности наверх после первого отображения, число фоновых загрузок, остановку рендера при blur/hidden и запуск через Dev Control.

## Загрузка и локальный кэш ассетов

- Общий ранний loader принадлежит standalone-странице, поэтому работает до выполнения project/lab bundle и не требует копирования UI в каждую сцену.
- Начальный standalone-loader не закрывает и не матирует уже работающий canvas и не перехватывает input. После первых browser frame он анимированно уменьшается и уходит наверх, не ожидая тяжёлого project bundle, моделей и текстур. До `window.load` верхний индикатор остаётся активным, поэтому ранняя загрузка bundle не пропадает из интерфейса.
- В центре нет подписей. В верхнем состоянии справа от бесконечности показывается короткий список активных файлов и общий остаток числом. Один растущий progress-сегмент движется по контуру; отдельного второго бегущего штриха нет. Новые поздние запросы временно возвращают этот же верхний индикатор и никогда не закрывают сцену.
- Service Worker использует Cache Storage только для моделей, текстур, шрифтов, аудио и видео. HTML, CSS и JS bundle остаются вне asset-cache.
- На Firebase/другом HTTPS-origin и на localhost Service Worker активен. На LAN URL вида `http://192.168.x.x:<port>` браузер запрещает Service Worker; там webpack-dev-server отдаёт ETag, поэтому повторный запрос должен возвращать `304` или browser cache, а не полный файл.
- Кэш разделён по browser origin. Разные dev-порты имеют независимый кэш; на production URL лаборатории одного origin используют общий кэш.
- Замена байтов по прежнему URL требует поднять `SOULMINE_ASSET_CACHE_VERSION` в `public/soulmine-sw.js`. Ручная очистка в console: `SoulmineLoader.clearAssetCache()`.
