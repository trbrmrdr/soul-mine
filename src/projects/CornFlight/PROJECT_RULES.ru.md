# «Полёт туда»: правила проекта

## Назначение

- «Полёт туда» — самостоятельное приложение Soulmine, основанное на макете The Aviator.
- Исходная сцена и gameplay переписаны на TypeScript и актуальный Three.js; старые `three.min.js`, `TweenMax.min.js` и глобальный animation loop не подключаются.
- Production и lab используют один `CornFlightApp` и одни классы объектов.

## Runtime и target-ы

- Главное приложение имеет Dev Control id `corn-flight`; в launcher отображается одна кнопка проекта.
- Один проект использует один target `corn-flight`, один bundle и одну кнопку launcher `Полёт туда`. Standalone deep-link `?variant=classic|planetary` является авторитетным для стартового варианта, но не создаёт второй target или launcher-проект.
- Замороженная Corridor V3 имеет target id `corn-flight-corridor-lab` и используется только как reference.
- Следующая итерация World Flow имеет target id `corn-flight-world-flow-lab`.
- URL, port, command, entry и output каждого target-а принадлежат effective Dev Control manifest. Агент следует общему attach-only процессу `AGENTS.md`; запуск и пересборку выполняет пользователь.

## Архитектура

- `CornFlightApp.ts` — lifecycle, сцена, свет, input, GUI и сборка систем.
- `CornFlightClassicApp.ts` и `CornFlightApp.ts` — две scene-реализации одного проекта; текущий `Classic / Planetary` выбирается в канонической группе `Project Variant`.
- `CornFlightVariant.ts` — общий project-level config варианта и его storage key; смена просит launcher выполнить controlled relaunch через общий transition.
- `CornFlightConfig.ts` — типы, defaults и in-place normalization.
- `CornFlightGuiMeta.ts` — локальные Info и runtime monitors.
- `Objects` — самолёт, пилот, море и небо.
- `Gameplay` — состояние игры, монеты, препятствия, столкновения и частицы.
- `Objects/Planet.ts` — детерминированная генерация планет и lifecycle текущей/следующей планеты.
- `Gameplay/CornFlightInputController.ts` — desktop-adapter Planetary: mouse и клавиатура пишут в общий `AppInputRouter`; собственного touch-router в проекте нет.
- `Gameplay/CornFlightTouchControls.ts` — project-adapter общего `TouchControls`: подписи и доступность действий Planetary/Corridor, HUD obstacles и lifecycle.
- `Camera/CornFlightCameraInputRig.ts` — небольшой orbit post-rig поверх готовой project-camera pose; он не подменяет chase/transfer/corridor камеры и перед их следующим update восстанавливает базовую pose.
- `Gameplay/CornFlightTransferController.ts` — cubic Bezier перелёт между планетами.
- `CornFlightHud.ts` — DOM HUD, принадлежащий lifecycle приложения.
- `Labs/FlightCorridorLab` — замороженная reference-only третья версия с собственными target, bundle и storage; новые механики в неё не добавляются.
- Исторический игровой, маршрутный и камерный reference замороженной третьей версии: `Labs/FlightCorridorLab/FLIGHT_CORRIDOR_GAME_RULES.ru.md`; он не является контрактом следующей итерации.
- Текущий ход реализации и ручные проверки третьей версии: `Labs/FlightCorridorLab/WORK_LOG.ru.md`.
- `Labs/WorldFlowMovementLab` — владелец следующей итерации логики движения, route editor, камеры и region/chunk flow; правила: `Labs/WorldFlowMovementLab/WORLD_FLOW_MOVEMENT_LAB_RULES.ru.md`.

## Инварианты

- Не создавать второй runtime специально для лаборатории.
- Все listeners, DOM-элементы, geometry/material и animation loop должны освобождаться через `dispose()`.
- Production storage: `Corn-Flight`; standalone lab storage: `CornFlight-Lab`; `Corn-Flight-Lab` является только legacy alias миграции и не выдаётся за canonical key.
- Project-level вариант хранится отдельно под `corn_flight_project_config_v1`; Classic и Planetary остаются одним `projectId`, одним bundle и одним manifest-entry `Полёт туда`.
- Production, standalone Classic/Planetary, Corridor и World Flow Movement Lab имеют отдельные локальные папки `saves` и общий Project Save Catalog из `@soulmine/tp-menu`; пустой каталог использует `00 · Code defaults`. Общий контракт: `packages/tp-menu/docs/PROJECT_SAVE_RULES.ru.md`.
- Новые GUI-группы оформлять по `packages/tp-menu/RULES.ru.md` и `packages/tp-menu/docs/GUI_META_RULES.ru.md`. TP-меню — модуль, Tweakpane — внешняя библиотека; TwinBake/TwinPeek/TwinPaint — только legacy aliases.
- Standalone Classic/Planetary и Corridor получают `AUTO/LOCKED`; CornFlight внутри multisite launcher показывает общий `SITE LIVE`, отдельный `JS BUNDLE` и `APPLY/HOLD`. Во всех режимах `FPS`, Copy Project JSON, общий `↺` и иерархический Debug Contract приходят из `BaseApp`; собственные header actions, performance overlay/state, reload/clipboard state и mirror debug mask запрещены.
- Palette содержит готовые `Default / Neon / Night / Vintage`; ручное изменение цвета переводит палитру в `Custom`.
- Общие renderer/camera/effects инструменты остаются в `src/base`; локальная игровая логика остаётся в CornFlight.
- `CornFlightApp` является единственным владельцем `inputRouter.sample()` в кадре. Planetary и Corridor регистрируют отдельные desktop-source, а общий TouchControls — единственный touch-source.
- Touch использует общие режимы `FLIGHT / CAMERA`. Project action adapter отправляет только `corn-flight-primary / corn-flight-secondary`; смысл команды определяет активный gameplay state.
- `lookYawDelta / lookPitchDelta` накладываются после расчёта активной камеры. Перед следующим project-camera update post-rig обязан восстановить сохранённую базовую pose, чтобы orbit input не попадал обратно в damping.
- Новый код не должен импортировать исходники из `Resources/TheAviator-master` во время runtime.

## Источник и attribution

- Макет: The Aviator, Karim Maaloul / Codrops.
- Локальная копия источника: `Resources/TheAviator-master`.
- Код разрешено интегрировать и изменять, но нельзя распространять исходный проект как есть; CornFlight должен оставаться самостоятельной переработкой.
