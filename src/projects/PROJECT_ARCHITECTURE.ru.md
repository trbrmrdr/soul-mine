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

В development `dev:site` наблюдает только оболочку launcher (`SITE LIVE`). Загружаемые project bundle являются заранее собранными статическими файлами (`JS BUNDLE`) и не пересобираются watcher оболочки.

Глобальный launcher runtime проверяет ревизию активного bundle через `HEAD`, пока вкладка видима. После одноразовой сборки в Dev Control состояние становится `JS BUNDLE · NEW`: в `APPLY` активная сцена пересоздаётся под общей заставкой автоматически, в `HOLD` продолжает работать до команды `Apply bundle`. Проверка или пересоздание сцены не перезапускает `dev:site` и не перезагружает shell.

Собственный `public/bundle.js` launcher не может заменить уже выполняющийся shell-код: `build:launcher` не требует рестарта сервера, но открытая вкладка применяет его только после ручной перезагрузки.

## Добавление проекта

1. Создать `src/projects/<project-id>/` и обязательный короткий `PROJECT_RULES.ru.md`: назначение, runtime owner/entry, стабильный target id, storage, defaults, loader queues, release membership и ссылки на сложные системы. URL/port/command принадлежат manifest и в правилах проекта не дублируются.
2. Создать project entry, который регистрирует constructor в `window.apps[projectName]`, и отдельный standalone entry.
3. Создать standalone shell в `public/labs/<project-id>/index.html`. Он подключает общий ранний loader и только dev bundle своего target; lazy/release bundle проекта лежит отдельно в `public/projects/<project-id>/`.
4. Добавить одну запись `id/name/bundleUrl/labUrl/loaderAccent/loaderAccentEnd` в корневой `project-manifest.json` для launcher; accent-пара задаёт цвет бесконечности на холодном старте проекта.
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
- `loaderAccent` / `loaderAccentEnd` — начало и конец gradient бесконечности холодного старта;

Dev-поля `sourceRoot`, `entry`, `output`, `html`, `port`, `openUrls` и `command` versioned target-а находятся только в `dev-targets.json`; локальный external target объявляет их в ignored `dev-targets.local.json`. Dev Control объединяет оба manifest, а webpack-конфигурации versioned target-ов читают данные через `webpack/dev-targets.js`.

`id`, `kind` и `projectId` являются техническими тегами, `name` — понятным названием для Dev Control. Причины существования target и сложные связи хранятся в project/profile rules; JSON-комментарии и фиктивные npm-команды для описания запрещены. При будущем расширении manifest поля `description/tags/docs` добавляются одновременно в validator и UI, а не как неиспользуемая мета.

Dev Control объединяет два и более target с одинаковым `projectId` в сворачиваемый проектный блок, не меняя их отдельных процессов, портов и команд. Текущая группа `sun-fly` содержит SunFly, SkyBox Lab, Intro Lab, Sky Layers Lab, World Map Lab, Hero Lab и локальный SeedThree Source Lab; группа `corn-flight` содержит CornFlight, CornFlight Corridor Lab и World Flow Movement Lab. Soulmine Site, Generative Visual Lab и прочие одиночные target остаются обычными карточками. Локальный `external-app` может задать проверяемый `projectId`, если он действительно является инструментом этого проекта.

Панели `Сборки главного сайта` и `Серверы и лаборатории`, а также проектные блоки можно сворачивать. Dev Control хранит `collapsedPanels`, `collapsedTargetGroups` и `showStoppedTargets` в browser `localStorage` под ключом `soulmine.dev-control.ui.v1`; это локальное UI-состояние origin конкретного адреса панели (например, `http://127.0.0.1:3399`), а не Project JSON или файловый runtime-журнал. Свёрнутый заголовок не исчезает и явно показывает `Скрыто локально`, поэтому сохранённое скрытие можно сразу увидеть и отменить. Фоновая проверка портов обновляет статусы карточек без отдельного большого отчёта; отчёт раскрывается внутри панели targets только после явной кнопки `Проверить порты`.

Общие framework-модули не копируются в project folders. Их изменение ожидаемо затрагивает каждый запущенный dev-server, который их импортирует.

Внутренние варианты одного приложения при общем source root, bundle, runtime owner и storage оформляются одним launcher project, одной кнопкой, одной manifest-записью и одним dev-target. Выбранный вариант хранится в стабильной project-конфигурации; его переключатель просит launcher пересоздать текущую сцену под глобальным переходом. Отдельная кнопка допустима только для действительно независимого проекта или output.

Каждый dev-server имеет уникальный постоянный порт из `dev-targets.json`. Это исключает внутренние конфликты и дополнительно изолирует browser origin/localStorage. `mainKey` всё равно обязателен: storage-контракт не должен зависеть только от номера порта.

Каждый webpack target слушает `0.0.0.0`, чтобы его можно было открыть с другого устройства. Dev Control подставляет в URL проекта адрес сетевого интерфейса автоматически. Канонические `openUrls` в `dev-targets.json` остаются на `localhost`, а LAN-адрес формируется только во время работы контроллера. Доступ рассчитан на доверенную маршрутизируемую LAN; порты контроллера и target нельзя публиковать в интернет.

Последние журналы target сохраняются локально в `.dev-control/logs/*.ndjson` и восстанавливаются при следующем запуске Dev Control. Это runtime-данные без базы: каталог игнорируется Git, а панель разделяет текущую сессию и архивные записи.

Dev Control отдельно рассчитывает свежесть release output по mtime профильных runtime inputs и показывает timestamp/путь самого нового input. Tests, specs и документация исключены из freshness. `missing` означает отсутствующий/пустой JS, `stale` — более новый runtime-исходник или отсутствующий input, `fresh` — output не старше отслеживаемых файлов. `SITE LIVE` из памяти dev-server, disk output launcher и loaded scene revision показываются раздельно. Одновременно запускается только одна whitelisted release-сборка; живые dev-target при этом не перезапускаются.

Ручной incremental-режим панели называется `Автосборка выбранной сцены сайта`: пользователь выбирает SunFly или CornFlight, одновременно работает ровно один project compiler. Он не является dev-server, не перезагружает вкладку и после сборки отдаёт новую ревизию через обычный `JS BUNDLE · NEW`/`APPLY/HOLD` flow.

Каждый standalone dev-target использует общий reload gate в `Base → Dev Reload`. Webpack всегда пересобирает dependency graph, но `LOCKED` удерживает текущую вкладку и показывает `NEW BUILD`; `AUTO` применяет успешную сборку перезагрузкой, а `Reload now` делает это вручную. Ошибка компиляции вкладку не перезагружает.

В multisite launcher заголовок одновременно показывает `SITE LIVE` для shell и `JS BUNDLE/FRESH/NEW/ERROR` для активной сцены. Для bundle используются `APPLY/HOLD`, потому что его исходники не наблюдаются `dev:site`. Глобальные loader/scene-transition settings принадлежат launcher runtime, отображаются в `Base → Loader & transitions · SITE`, не копируются в project JSON и переживают смену проекта. Project-specific `presetTransition`, reload gate standalone и `Tools` остаются у своих owner; project/lab GUI не создаёт зеркальное состояние.

Регистрация target не даёт ему автозапуск. `npm run dev:control` поднимает только контроллер; пользователь запускает target кнопкой. Controlled-запуск не открывает лишнюю вкладку, а прямой `npm run dev:<id>` выполняется и может открыть браузер только по действию пользователя. Все AI-агенты наследуют процессный контракт `AGENTS.md`: подключаются к готовому target-у, а необходимость запуска или перезапуска сообщают пользователю.

## Добавление лаборатории

1. Создать `src/projects/<project-id>/Labs/<LabName>/` по контракту профильного `LAB_RUNTIME.md`.
2. Создать `public/labs/<lab-id>/index.html`; output должен быть `labs/<lab-id>/<lab-id>.js` или другой явно уникальной маской.
3. Добавить lab target в `dev-targets.json`: source root, entry, output, HTML, URL, port, storage key и command.
4. Добавить `dev:<lab-id>` и `build:<lab-id>` в лабораторные блоки `package.json`; включить build в `build:labs`, если лаборатория публикуется.
5. Не создавать копии общего framework и не импортировать исходники соседнего проекта.
6. Использовать `BaseApp`; обоснованное исключение подключает общий `PageRenderLifecycleController`.
7. До лабораторного bundle подключить в standalone HTML `/runtime/soulmine-loader.css` и `/runtime/soulmine-loader.js`. Для parse/GPU/собственных очередей, не представленных `fetch`/XHR, использовать публичный `SoulmineLoader.backgroundStart/backgroundDone`.
8. Выполнить `npm run dev:validate`, проверить видимую и доступную сцену под начальным loader, переход бесконечности наверх после первого отображения, число фоновых загрузок, остановку рендера при blur/hidden и запуск через Dev Control.
9. Создать локальную `saves/ProjectSaveCatalog.ts`: существующий JSON становится физическим default, а пустая папка получает виртуальный code default. Это единственный источник каталога: legacy-поля `projectDefaultsLoader/projectSettingsFilePath` удалены (2026-07-24).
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

- В multisite launcher визуальная конфигурация loader и перехода является одной глобальной настройкой сайта и живёт у launcher runtime. В `Base → Launcher Runtime · SITE` она разделена по владельцам: `Loader · SITE` управляет представлением загрузки, `Scene transition · SITE → Timing · SITE` — фазами смены сцены. Она не копируется в project JSON и не меняется при переключении сцены. `presetTransition` остаётся project-настройкой и не входит в глобальный SITE config.
- Standalone-проект без launcher runtime использует локальный `BaseOptions.base.loader` как совместимый fallback. Development-профиль показывает canvas сразу (`criticalBackdropOpacity = 0`, `backgroundBackdropOpacity = 0.01`), release-профиль по умолчанию использует мягкий critical backdrop `0.42` и minimum `520 ms`.
- Loader, transition, Preview Studio и встроенный wind-dissolve shader читают descriptions/field help из `BaseGuiMeta.ts`; глобальная SITE-группа и сохраняемые project-подгруппы имеют Reset только на границе собственного owner-state.
- Первая загрузка показывает прогресс критичной подготовки поверх уже рисуемого canvas. После критичной готовности loader переходит в фоновую фазу/верхний compact; поздние модели не блокируют input.
- Loader использует конечный lifecycle `critical/center → compact/top → ready/hidden`: один фактический сегмент доходит до `100%`, затем индикатор и backdrop синхронно уходят наверх. Новый цикл защищён от таймера предыдущего переключения; launcher не добавляет второй blocking fade поверх scene transition.
- Явную критичную очередь проект оформляет через `SoulmineLoader.criticalStart/criticalProgress/criticalDone`; parse/GPU/preload после первого управляемого кадра — через `backgroundStart/backgroundProgress/backgroundDone`. Пока конкретные asset-группы не размечены, loader сохраняет ранний render-first flow.
- При смене проекта launcher захватывает A после полного `draw()`, ставит старый app на pause-lease и начинает outbound одновременно с загрузкой B. Полностью закрытая середина начинается после outbound и длится не меньше `minimumCoverMs`; медленная загрузка B продлевает этот же hold, а быстрая не сокращает его.
- SITE snapshot включает всю поверхность активного проекта: WebGL/другие canvas, CSS-фон, project DOM и вынесенный `GameHudRoot`/явно зарегистрированный capture-root. Loader, launcher UI, TwinBake и performance overlay исключаются. Canvas и origin-clean Canvas2D-raster видимых фонов/границ/DOM-текста фиксируются синхронно после полного project `draw()`; SVG `foreignObject` не используется из-за CORS-taint перед WebGL shader. Ошибка raster безопасно оставляет WebGL canvas fallback.
- Live `.canvas-container` всегда остаётся в неотрицательном stacking-контексте проекта и не может уходить под фон `body`. При выключенном SITE transition launcher вообще не делает capture/pause: он ждёт следующий полный live `draw()`.
- Холодный старт launcher не имеет кадра A: тёмный backdrop с project-colored бесконечностью раскрывает первый стабильный кадр обычным Fade. При последующих сменах готовый B захватывается на паузе, inbound заканчивается точным frozen B; launcher заранее регистрирует следующий live `draw()`, освобождает B, ждёт подтверждённый кадр и только затем убирает frozen B через handoff Fade.
- SITE timing настраивается полями `outboundMs/minimumCoverMs/inboundMs/handoffFadeMs`. `wind-dissolve` отдельно хранит `enabled/speed/directionDeg/noiseScale/turbulence/smear/edgeSoftness/color`; legacy `lifetimeMs` остаётся только compatibility-полем standalone runtime. Shader принадлежит launcher, использует один lazy WebGL fullscreen pass и при ошибке или потере context безопасно возвращается к Fade.
- Preview Studio хранит кадры A/B только в памяти вкладки. `Preview current dissolve` использует A как тестовый B; `Capture source A` + `Capture B and play A → B` тестируют двухкадровую схему. Fast/Normal/Slow имитируют 1/3/5 секунд готовности B параллельно outbound и проходят тот же minimum cover, inbound и live handoff; сборку они не запускают.
- Release policy существует до bundle в `window.__SOULMINE_RELEASE__`. `assetCacheRevision` управляет namespace Cache Storage, `settingsRevision` — одноразовым сбросом project storage и seed штатного JSON/code defaults.
- Команды: `npm run release`, `release:reset-assets`, `release:reset-settings`, `release:reset-all`; `-- --dry-run` ничего не меняет и не публикует, `-- --build-only` готовит release без Firebase deploy.
