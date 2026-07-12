# Архитектура проектов

## Режимы

- `npm run dev` — standalone SunFly по умолчанию.
- `npm run dev:sun-fly` — standalone SunFly на `http://localhost:3379/labs/sun-fly/`.
- `npm run dev:corn-flight` — standalone CornFlight на `http://localhost:3336/labs/corn-flight/`.
- `npm run dev:site` — multisite launcher на `http://localhost:3378/` с кнопками проектов.
- `npm run dev:control` — локальная панель процессов на `http://127.0.0.1:3399/`.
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

## Добавление лаборатории

1. Создать `src/projects/<project-id>/Labs/<LabName>/` по контракту профильного `LAB_RUNTIME.md`.
2. Создать `public/labs/<lab-id>/index.html`; output должен быть `labs/<lab-id>/<lab-id>.js` или другой явно уникальной маской.
3. Добавить lab target в `dev-targets.json`: source root, entry, output, HTML, URL, port, storage key и command.
4. Добавить `dev:<lab-id>` и `build:<lab-id>` в лабораторные блоки `package.json`; включить build в `build:labs`, если лаборатория публикуется.
5. Не создавать копии общего framework и не импортировать исходники соседнего проекта.
6. Использовать `BaseApp`; обоснованное исключение подключает общий `PageRenderLifecycleController`.
7. Выполнить `npm run dev:validate`, проверить остановку рендера при blur/hidden и запуск через Dev Control.
