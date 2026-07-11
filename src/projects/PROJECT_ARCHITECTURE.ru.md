# Архитектура проектов

## Режимы

- `npm run dev` — standalone SunFly по умолчанию.
- `npm run dev:sun-fly` — standalone SunFly на `http://localhost:3379/labs/sun-fly/`.
- `npm run dev:corn-flight` — standalone CornFlight на `http://localhost:3379/labs/corn-flight/`.
- `npm run dev:site` — multisite launcher с кнопками проектов.
- `npm run build:site` — launcher, lazy project bundles и лаборатории для релиза.

Standalone entry импортирует только собственную папку проекта и реально используемые общие модули из `src/base`, `src/helper` и других framework-директорий. Исходники соседних проектов не входят в dependency graph и не вызывают их пересборку.

Multisite launcher не импортирует приложения напрямую. `ProjectRegistry` загружает bundle выбранного проекта только после выбора кнопки или URL-параметра `?project=...`.

## Добавление проекта

1. Создать project entry, который регистрирует constructor в `window.apps[projectName]`.
2. Создать standalone entry и HTML лаборатории.
3. Добавить одну запись в корневой `project-manifest.json`.
4. Добавить production webpack-конфиг project bundle и включить его в `build:project-bundles`.

Поля manifest:

- `id` — CLI id для `PROJECT=id npm run dev`;
- `name` — имя в launcher и `data-name` кнопки;
- `bundleUrl` — lazy bundle multisite;
- `labUrl` — standalone URL;
- `sourceRoot` — собственные исходники проекта;
- `devEntry`, `devOutput`, `devOpen`, `devPort` — standalone dev-конфигурация.

Общие framework-модули не копируются в project folders. Их изменение ожидаемо затрагивает каждый запущенный dev-server, который их импортирует.

Все dev-режимы намеренно используют один порт `3379` и запускаются по одному. Так сохраняется один browser origin и продолжают читаться прежние project-настройки из localStorage. Разделение данных обеспечивается `mainKey` каждого проекта, а не разными портами.
