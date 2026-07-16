# Архитектура проектов

План локального инструмента для генеративных ключевых кадров, видео-переходов, Tweakpane-настроек, JSON-проектов и будущего generation worker описан отдельно в `GENERATIVE_VISUAL_PIPELINE_ARCHITECTURE.ru.md`. До появления рабочего entry это архитектурный план, а не dev-target.

## Режимы

- `npm run dev` — standalone SunFly по умолчанию.
- `npm run dev:sun-fly` — standalone SunFly на `http://localhost:3379/labs/sun-fly/`.
- `npm run dev:corn-flight` — standalone CornFlight на `http://localhost:3336/labs/corn-flight/`.
- `npm run dev:site` — multisite launcher на `http://localhost:3378/` с кнопками проектов.
- `npm run dev:control` — панель процессов на `http://127.0.0.1:3399/`; после запуска она показывает ссылки для доступа из локальной сети.
- `npm run build:site` — launcher, lazy project bundles и лаборатории для релиза.

Standalone entry импортирует только собственную папку проекта и реально используемые общие модули из `src/base`, `src/helper` и других framework-директорий. Исходники соседних проектов не входят в dependency graph и не вызывают их пересборку.

Multisite launcher не импортирует приложения напрямую. `ProjectRegistry` загружает bundle выбранного проекта только после выбора кнопки или URL-параметра `?project=...`.

В development launcher перед повторным входом в уже загруженный проект делает `HEAD` его bundle. Если ETag/Last-Modified/size изменились после одноразовой сборки в Dev Control, старый constructor заменяется новой ревизией без перезапуска `dev:site`. Активную сцену hot-swap не затрагивает: для применения нужно переключиться на другой проект и обратно либо вручную перезагрузить вкладку.

Собственный `public/bundle.js` launcher не может заменить уже выполняющийся shell-код: `build:launcher` не требует рестарта сервера, но открытая вкладка применяет его только после ручной перезагрузки.

## Добавление проекта

1. Создать `src/projects/<project-id>/` и обязательный короткий `PROJECT_RULES.ru.md`: назначение, runtime owner/entry, target/URL/commands, storage, defaults, loader queues, release membership и ссылки на сложные системы.
2. Создать project entry, который регистрирует constructor в `window.apps[projectName]`, и отдельный standalone entry.
3. Создать standalone shell в `public/labs/<project-id>/index.html`. Он подключает общий ранний loader и только dev bundle своего target; lazy/release bundle проекта лежит отдельно в `public/projects/<project-id>/`.
4. Добавить одну запись `id/name/bundleUrl/labUrl` в корневой `project-manifest.json` для launcher.
5. Добавить target `id/name/kind/projectId/sourceRoot/entry/output/html/storageKey/port/openUrls/command` с уникальным постоянным портом в корневой `dev-targets.json`.
6. Проверить, что `storageKey` совпадает с реальным `BaseOptions.mainKey`; старые ключи объявляются migration aliases владельца, а не основным ключом target.
7. Добавить `dev:<id>` и `build:<id>` в существующие смысловые блоки `package.json`, production webpack-конфиг и `build:projects`. Fake scripts ради комментариев не использовать.
8. Для публикуемого bundle добавить output/inputs в `scripts/dev-control/release-builds.json`; browser action отдельно включить в жёсткий whitelist.
9. Настроить `BaseOptions`, render lifecycle, локальный Project Save Catalog с физическим либо виртуальным code default и классифицировать загрузки как critical/background.
10. Выполнить `npm run dev:validate`, standalone production build и browser-проверку уже запущенного target: первый управляемый кадр, loader compact, blur/hidden, reload `AUTO/LOCKED`, launcher snapshot/fade и повторный вход после обновления bundle.

Поля launcher manifest `project-manifest.json`:

- `id` — стабильный id проекта;
- `name` — имя в launcher и `data-name` кнопки;
- `bundleUrl` — lazy bundle multisite;
- `labUrl` — standalone URL;

Dev-поля `sourceRoot`, `entry`, `output`, `html`, `port`, `openUrls` и `command` находятся только в `dev-targets.json`; webpack-конфигурации читают их через `webpack/dev-targets.js`.

`id`, `kind` и `projectId` являются техническими тегами, `name` — понятным названием для Dev Control. Причины существования target и сложные связи хранятся в project/profile rules; JSON-комментарии и фиктивные npm-команды для описания запрещены. При будущем расширении manifest поля `description/tags/docs` добавляются одновременно в validator и UI, а не как неиспользуемая мета.

Общие framework-модули не копируются в project folders. Их изменение ожидаемо затрагивает каждый запущенный dev-server, который их импортирует.

Каждый dev-server имеет уникальный постоянный порт из `dev-targets.json`. Это исключает внутренние конфликты и дополнительно изолирует browser origin/localStorage. `mainKey` всё равно обязателен: storage-контракт не должен зависеть только от номера порта.

Каждый webpack target слушает `0.0.0.0`, чтобы его можно было открыть с другого устройства. Dev Control подставляет в URL проекта адрес сетевого интерфейса автоматически. Канонические `openUrls` в `dev-targets.json` остаются на `localhost`, а LAN-адрес формируется только во время работы контроллера. Доступ рассчитан на доверенную маршрутизируемую LAN; порты контроллера и target нельзя публиковать в интернет.

Последние журналы target сохраняются локально в `.dev-control/logs/*.ndjson` и восстанавливаются при следующем запуске Dev Control. Это runtime-данные без базы: каталог игнорируется Git, а панель разделяет текущую сессию и архивные записи.

Dev Control отдельно рассчитывает свежесть release output по mtime профильных inputs. `missing` означает отсутствующий/пустой JS, `stale` — более новый исходник или отсутствующий input, `fresh` — output не старше отслеживаемых файлов. Одновременно запускается только одна whitelisted release-сборка; живые dev-target при этом не перезапускаются.

Каждый dev-target использует общий reload gate в `Base → Dev Reload`. Webpack всегда пересобирает dependency graph, но `LOCKED` удерживает текущую вкладку и показывает `NEW BUILD`; `AUTO` применяет успешную сборку перезагрузкой, а `Reload now` делает это вручную. Ошибка компиляции вкладку не перезагружает. `Loader & transitions`, reload gate и `Tools` создаются BaseApp один раз внутри `Base`; project/lab GUI их не дублирует.

Регистрация target не даёт ему автозапуск. `npm run dev:control` поднимает только контроллер; пользователь запускает target кнопкой. Controlled-запуск не открывает лишнюю вкладку, а прямой `npm run dev:<id>` выполняется и может открыть браузер только по действию пользователя. Codex и его дочерние агенты наследуют `AGENTS.md` и без прямой команды текущего сообщения процессы не запускают.

## Добавление лаборатории

1. Создать `src/projects/<project-id>/Labs/<LabName>/` по контракту профильного `LAB_RUNTIME.md`.
2. Создать `public/labs/<lab-id>/index.html`; output должен быть `labs/<lab-id>/<lab-id>.js` или другой явно уникальной маской.
3. Добавить lab target в `dev-targets.json`: source root, entry, output, HTML, URL, port, storage key и command.
4. Добавить `dev:<lab-id>` и `build:<lab-id>` в лабораторные блоки `package.json`; включить build в `build:labs`, если лаборатория публикуется.
5. Не создавать копии общего framework и не импортировать исходники соседнего проекта.
6. Использовать `BaseApp`; обоснованное исключение подключает общий `PageRenderLifecycleController`.
7. До лабораторного bundle подключить в standalone HTML `/runtime/soulmine-loader.css` и `/runtime/soulmine-loader.js`. Для parse/GPU/собственных очередей, не представленных `fetch`/XHR, использовать публичный `SoulmineLoader.backgroundStart/backgroundDone`.
8. Выполнить `npm run dev:validate`, проверить видимую и доступную сцену под начальным loader, переход бесконечности наверх после первого отображения, число фоновых загрузок, остановку рендера при blur/hidden и запуск через Dev Control.
9. Создать локальную `saves/ProjectSaveCatalog.ts`: существующий JSON становится физическим default, а пустая папка получает виртуальный code default. Compatibility-поля `projectDefaultsLoader/projectSettingsFilePath` не являются новым источником каталога.
10. Если лаборатория публикуется, добавить её release output/inputs и безопасную aggregate/per-lab build action в Dev Control; лабораторный bundle не считается автоматически покрытым `build:projects`.
11. Для сложной лаборатории создать собственный rules/readme или явно сослаться на `LAB_RUNTIME.md` проекта и перечислить только её отличия.

Перед приёмкой проекта или лаборатории вручную сверить `dev-targets.json`, `project-manifest.json`, `package.json`, webpack output, standalone HTML и release manifest. Валидатор должен постепенно автоматизировать эту cross-check, но отсутствие текущей автоматической проверки не отменяет архитектурный контракт: entry находится внутри заявленного source root, HTML подключает ровно свой bundle, а output не пересекается с соседним target.

## Загрузка и локальный кэш ассетов

- Общий ранний loader принадлежит standalone-странице, поэтому работает до выполнения project/lab bundle и не требует копирования UI в каждую сцену.
- Начальный standalone-loader не закрывает и не матирует уже работающий canvas и не перехватывает input. После первых browser frame он анимированно уменьшается и уходит наверх, не ожидая тяжёлого project bundle, моделей и текстур. До `window.load` верхний индикатор остаётся активным, поэтому ранняя загрузка bundle не пропадает из интерфейса.
- В центре нет подписей. В верхнем состоянии справа от бесконечности показывается короткий список активных файлов и общий остаток числом. Один растущий progress-сегмент движется по контуру; отдельного второго бегущего штриха нет. Новые поздние запросы временно возвращают этот же верхний индикатор и никогда не закрывают сцену.
- Service Worker использует Cache Storage только для моделей, текстур, шрифтов, аудио и видео. HTML, CSS и JS bundle остаются вне asset-cache.
- На Firebase/другом HTTPS-origin и на localhost Service Worker активен. На LAN URL вида `http://192.168.x.x:<port>` браузер запрещает Service Worker; там webpack-dev-server отдаёт ETag, поэтому повторный запрос должен возвращать `304` или browser cache, а не полный файл.
- Кэш разделён по browser origin. Разные dev-порты имеют независимый кэш; на production URL лаборатории одного origin используют общий кэш.
- Замена байтов по прежнему URL выполняется через `npm run release:reset-assets`; ручная локальная очистка для диагностики: `SoulmineLoader.clearAssetCache()`.

## Loader, переходы и release policy

- `BaseOptions.base.loader` является общей конфигурацией движка. Development-профиль показывает canvas сразу (`criticalBackdropOpacity = 0`, `backgroundBackdropOpacity = 0.01`), release-профиль по умолчанию использует мягкий critical backdrop `0.42` и minimum `520 ms`.
- Каноническая настройка находится в `Base → Loader & transitions`. Loader, transition и wind-adapter читают descriptions/field help из `BaseGuiMeta.ts` и имеют локальные Reset на границе своей сохраняемой конфигурации.
- Первая загрузка показывает прогресс критичной подготовки поверх уже рисуемого canvas. После критичной готовности loader переходит в фоновую фазу/верхний compact; поздние модели не блокируют input.
- Явную критичную очередь проект оформляет через `SoulmineLoader.criticalStart/criticalProgress/criticalDone`; parse/GPU/preload после первого управляемого кадра — через `backgroundStart/backgroundProgress/backgroundDone`. Пока конкретные asset-группы не размечены, loader сохраняет ранний render-first flow.
- При смене проекта launcher сначала копирует последний кадр в overlay, под ним уничтожает старый app и создаёт новый, затем раскрывает готовую сцену fade с настраиваемыми duration/easing.
- `wind-dissolve` описан настройками `enabled/speed/color/lifetimeMs`, но до регистрации `window.SoulmineProjectTransitionEffects.windDissolve` всегда используется fade. Adapter получает snapshot canvas и настройки и должен вернуть `true` либо `{ handled: true, durationMs }`; иначе launcher безопасно применяет fade. Shader и визуальные defaults подключаются отдельной итерацией после получения эталона.
- Release policy существует до bundle в `window.__SOULMINE_RELEASE__`. `assetCacheRevision` управляет namespace Cache Storage, `settingsRevision` — одноразовым сбросом project storage и seed штатного JSON/code defaults.
- Команды: `npm run release`, `release:reset-assets`, `release:reset-settings`, `release:reset-all`; `-- --dry-run` ничего не меняет и не публикует, `-- --build-only` готовит release без Firebase deploy.
