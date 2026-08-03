# Lab Runtime

Короткие правила для лабораторий SunFly.

## Назначение

- Lab runtime нужен для быстрой проверки одного объекта или связки объектов вне главной сцены.
- Production-класс остаётся общим: лаборатория должна подключать тот же объект, который потом работает в `Sun-FlayApp`.
- Лаборатория может иметь свои seeds/defaults, camera pose, helpers, debug и тонкий actor/probe adapter. Самой камерой и input управляет `BaseApp`; локальные camera controller и `OrbitControls` лаборатория не создаёт.
- Лаборатория не должна менять production storage: всегда задавать отдельный `options.mainKey`.

## Обязательный маршрут создания лаборатории

Для любой новой лаборатории этот файл является главным контрактом и каноническим
lab-prompt. До проектирования файлов и сцены обязательно прочитать:

1. `LAB_RUNTIME.md` — состав лаборатории, `BaseApp`, lifecycle, storage, saves и targets;
2. `packages/tp-menu/docs/GUI_META_RULES.ru.md` — единственный config/apply/save owner, defaults, normalize и `GuiMeta`;
3. `packages/tp-menu/RULES.ru.md` — канонические Folder/Section, `ⓘ`, `D`, `↺`, monitors и связи UI-проекций.

Затем прочитать профильные документы каждого указанного production-объекта. По
возможностям объектов, а не по одному только названию задачи, условно подключить:

- `src/base/debug/DEBUG_GIZMO_RULES.ru.md` и профильный debug-документ владельца,
  если объект уже публикует world-debug, debug snapshot/map или задача требует
  диагностического отображения;
- `CHUNK_SYSTEM.md` и `Components/WorldField/WORLD_LAYER_RUNTIME_RULES.ru.md`,
  если объект действительно chunk-aware, публикует world-layer snapshot, retained
  records, spatial window, streaming или residency.

Отсутствующая optional-возможность не заменяется лабораторной системой. Если общий
integration API допускает отсутствие provider-а, объект остаётся незарегистрированным.
Если API требует реализацию контракта, используется существующий общий typed
empty/no-op provider: пустой snapshot, ноль records и ноль runtime cost. Такая
заглушка не создаёт scene objects, config/storage, sampling, update/render loop,
таймеры или отдельного runtime-owner. Локальные fake chunks, debug values и
lab-specific mirror adapters запрещены. Zero/no-op контракт закрывает только
runtime-сторону: в UI раздел недоступной возможности показывается disabled с
причиной по корневому стандарту GUI (`RULES.txt`), а не исчезает.

## Классификация объектов при композиции

Перед реализацией каждый включаемый объект классифицируется и получает только свои
реальные зависимости:

- **Self-contained production object** — монтируется как сам объект с его штатными
  config/defaults/normalize/GuiMeta; chunk window, streaming и residency не создаются;
- **Actor / probe** — получает общий scene/camera/input context и при наличии actor
  debug/map snapshot, но не получает фиктивные world chunks;
- **Global или dense field** — использует свой production sampler/texture и
  специализированный adapter, если он уже существует; клетки ради совместимости не
  выдумываются;
- **Chunk-aware world layer** — использует существующие owner config/apply/save,
  `ChunkLayerControl`, snapshot/provider и debug/map adapters без второго runtime;
- **Optional subsystem Off** — остаётся доступным через штатный disabled/availability
  state или общий zero/no-op contract и не выполняет кадровую работу.

Лаборатория не копирует production renderer, модель, config, labels, limits или
callbacks. Она создаёт общую сцену и монтирует production-классы вместе с их owner
builders. Допустим только тонкий lab-adapter для камеры, probe, света или передачи
контекста, если production API этого требует; adapter не становится владельцем
данных объекта.

Tweakpane-блок объекта строится его каноническим owner-builder. Значения переносятся
через `Base → Tools → Copy project JSON` или явный `Copy Object config`, а не через
копирование второй реализации GUI/config. Все объекты лаборатории используют одну
камеру, один renderer lifecycle, один `ProjectRuntimeTools` и согласованный порядок
create/update/render/dispose.

## Канонический lab-prompt

Фраза пользователя «сделай лабораторию по lab-prompt из ...» означает следующий
контракт без необходимости повторять его в задаче:

```text
Составь целостную лабораторию SunFly из перечисленных production-объектов.

Главный контракт: src/projects/sun_fly/LAB_RUNTIME.md.
Всегда примени `packages/tp-menu/RULES.ru.md` и
`packages/tp-menu/docs/GUI_META_RULES.ru.md`. Лаборатория
наследуется от BaseApp, имеет собственные mainKey/config/saves и использует
production-классы, defaults, normalize, GuiMeta и owner-builders без копий.
Общая inspect-камера всегда берётся из BaseApp: Keyboard + ControlCamera +
DevelopmentCameraController. Если в составе есть Hero, его HeroCamera является
дополнительной actor capability и включается только через явный camera/input handoff.

Для каждого объекта прочитай его профильные документы и сначала определи:
реальные dependencies, self-contained/actor/global/chunk-aware тип, debug
capabilities, chunk/world-layer capabilities, assets и lifecycle.

Подключай Debug Gizmo/Map и chunk/world-layer contracts только когда объект
реально поддерживает соответствующую возможность. При её отсутствии используй
отсутствие provider-а или существующий общий zero/no-op contract с нулевой
кадровой стоимостью; не создавай фиктивные данные, chunks, streaming, debug,
mirror-config или отдельный runtime-owner.

До реализации сообщи только реальные блокирующие ограничения: какой production
API, owner, config, dependency или adapter отсутствует, какая система требуется
и почему целостная композиция без неё невозможна. Не обходи ограничение копией
production-класса или параллельной лабораторной системой. Если блокеров нет,
составь лабораторию по контракту и дополнительным требованиям пользователя.
```

## Storage

- У каждой лаборатории должен быть свой namespace: `Sun-Flye-<LabName>`.
- Production-ключи объекта можно использовать внутри lab (`cloud_field_config`, `-world_chunk_config`), но они должны жить под lab `mainKey`.
- Глобальный storage использовать только если это явно нужно для общей системы.
- `name_versiones` считается стабильной storage-версией. Не добавлять туда дату, hash или rebuild id.
- Видимая версия Pane собирается отдельно: `display_name_versiones + build date`.

## Версия в GUI

- Формат visible title: `SL 2.6 · среда, 8 июля 2026, 15:58`.
- Дата сборки нужна только для ориентации: какой bundle сейчас открыт.
- Rebuild-дата не должна сбрасывать localStorage.
- Если меняется схема сохранений, поднимать стабильную версию или отдельный seed/defaults version осознанно.

## Presets и кнопки

- Пока визуал активно подбирается, presets можно держать кнопками прямо в runtime-классе.
- Это нормальный lab-инструмент: кнопка применяет patch, GUI refresh и обычный `options.Set(...)`.
- Выносить presets в отдельный файл нужно только когда набор стабилен и реально переиспользуется несколькими объектами.
- Для переноса результата использовать общий `Base → Tools`: `Copy project JSON` копирует lab JSON, дополнительные кнопки копируют Object config.
- Каждая лаборатория хранит физические варианты непосредственно в собственной `Labs/<LabName>/saves`; центральные `sun_fly/saves/lab_*.json` запрещены.
- Локальный build-time `ProjectSaveCatalog.ts` перечисляет JSON этой папки. Если JSON нет, `Base → Tools → Saves` показывает виртуальный `00 · Code defaults`.
- Четыре текущие standalone LabApp используют фактический shared production `options`, поэтому до `options.init()` обязаны установить свой catalog descriptor вместе с lab `mainKey`; настройка только неиспользуемого `*LabOptions.ts` не считается подключением runtime.

## FPS и runtime monitors

- У каждой визуальной лаборатории должен быть единый общий `ProjectRuntimeTools`, импортируемый из `@soulmine/tp-menu/tweakpane/ProjectRuntimeTools`; project-local aliases и compatibility re-export для него не создаются.
- Если специальная standalone-лаборатория не передаёт `parent`, `ProjectRuntimeTools` автоматически создаёт один `Base` и размещает внутри `Dev Reload` и `Tools`. Корневой `Lab Runtime` и локальные копии этих групп запрещены.
- `Base → Tools` по умолчанию содержит `fpsgraph`, monitors `fps`, `frame_ms`, renderer counters, Copy/Save JSON, Fullscreen и site-wide cleanup.
- `Copy project JSON` копирует `options.getSaves()` активной лаборатории и пишет тот же payload в browser console.
- Локальные копии fullscreen/FPS/JSON actions в лаборатории запрещены.
- Если у объекта есть отдельный runtime cost, добавить monitor в `ProjectRuntimeTools` (`cloud_ms`, `draw_ms` или аналог).
- FPS считать в lab runtime по сглаженному frame time; это практический индикатор просадки, а не точный GPU timer.
- Для fullscreen shader/pass дополнительно показывать render target size, depth state и active mode.
- Камера standalone-лаборатории создаётся только BaseApp. Lab не создаёт собственный `OrbitControls`, а передаёт Base actor/probe adapter и сохраняет production-specific состояние отдельно от camera pose.

## Development Camera и fly probe

- Единственный владелец лабораторной камеры, Orbit и клавиатурного перемещения — встроенный `BaseApp Development Camera`.
- Общая реализация состоит из Base `Keyboard + ControlCamera` для Orbit/движения и одного внутреннего `DevelopmentCameraController` для follow/focus/reset/handoff. Лаборатория не создаёт ни один из этих объектов повторно.
- Базовое управление приходит из Base: `W/A/S/D`, вертикальное `Space/Ctrl`, `Shift` boost и Orbit мышью. Лаборатория не создаёт собственные `OrbitControls`, keyboard listeners, camera-drive config, FPS/runtime tools или отдельное сохранение camera view.
- `Base → Development Camera` является канонической группой TP-меню `enabled / follow actor / camera input / speed / boost / focus / vertical axis`. Локальная GUI-копия этих параметров запрещена.
- Если объект должен проверяться изнутри или относительно персонажа, lab публикует только тонкий `DevelopmentCameraActor`/probe adapter: anchor, up, reset distance, optional handoff и production-specific camera velocity. Adapter не владеет камерой или input.
- Production-specific `Probe integration` может выбирать `fixed_world / follow_probe`, передавать camera/target delta в motion source и центрировать runtime-field/chunk window. Эти настройки не повторяют Base camera speed, boost или enable.
- Gameplay/actor input и Development Camera не захватывают одни клавиши одновременно. В play-режиме `captureInput=false` либо Development Camera выключена; в inspect/debug-режиме gameplay input отключается через `onDevelopmentCameraInputCaptureChange`.
- Если lab содержит `Hero`, Studio/Inspect использует Base camera, а Motion/Play может включить production `HeroCamera`. `HeroCamera` существует только вместе с Hero, не заменяет общую lab camera и при выключении возвращает pose/input через штатный handoff.
- Hero-lab разделяет два независимых runtime-факта: `viewCamera = development | hero` и `inputOwner = inspect | hero | none`. `development + hero` допустим для наблюдения Base camera за управляемым Hero; `hero + inspect` разрешается в `none`, потому что два camera owner не пишут одну camera одновременно.
- Переключение выполняет единый base `CameraCoordinator` (`src/base/camera/CameraCoordinator.ts`); лаборатория поставляет только host-хуки (getDevelopmentConfig / persist / handoff) и стартовый пресет, а не собственную ownership-машину. Координатор меняет Base `enabled/captureInput`, включает capability production HeroCamera/Hero input и использует `handoffDevelopmentCameraToGameplay`. Он не создаёт `OrbitControls`, keyboard listeners или второй `DevelopmentCameraController`. Каноничные пользовательские режимы и семантика ввода (в т.ч. Observe и маршрут зума по Shift) описаны в `src/base/camera/CAMERA_RUNTIME_RULES.ru.md`.
- При выключенной Development Camera probe adapter публикует нулевую velocity и не выполняет sampling, streaming или отдельный update loop.

## Минимальный состав lab

- `index.ts` - запуск DOM/canvas.
- `LabApp.ts` - runtime сцены, камера, renderer, lifecycle.
- `LabOptions.ts` - отдельный `mainKey`, базовые настройки Pane и plugin registration.
- `LabConfig.ts` - настройки самой лаборатории.
- `LabGuiMeta.ts` - подписи, descriptions, monitors.
- `LabSeeds.ts` - только если нужны стартовые production-подобные значения.
- HTML и webpack entry должны смотреть только на эту лабораторию.
- Публичные файлы лежат только в `public/labs/<lab-id>/`; корневые `public/*-lab.html` не создавать.
- Target регистрируется в корневом `dev-targets.json` с уникальными `id`, port, output и `mainKey`.
- Dev/build команды добавляются в лабораторные блоки `package.json`; новый отдельный порт нельзя задавать только внутри webpack-файла без регистрации в manifest.

## Render lifecycle

- Новая лаборатория наследуется от `BaseApp`, если её runtime не требует отдельного renderer lifecycle.
- При специальном самостоятельном runtime использовать общий `PageRenderLifecycleController`.
- При `document.hidden` или `window.blur` animation loop останавливается, input очищается, при возврате clock/delta сбрасывается и loop возобновляется.
- Локальные дубли `visibilitychange`, focus/blur lifecycle и вечный background `requestAnimationFrame` запрещены.

## Cloud/Sky текущий контракт

- Основная лаборатория облаков: `Labs/SkyLayersLab`.
- Основной production-объект облаков: `Components/CloudField`.
- Активный visual path должен оставаться один. Старые paths держать выключенными и помечать как legacy/debug.
- Если текущий cloud visual не подходит, сначала упрощать текущий `CloudField` path, а не добавлять параллельный новый слой.
- Для новой итерации clouds менять общий класс так, чтобы результат сразу можно было включить в `Sun-FlayApp`.

SkyBox использует тот же общий принцип:
- `Components/SkyBox.ts` является единым facade для production и `Labs/SkyBoxLab`;
- `original` хранит прежнюю сферу и shader как восстанавливаемый production-режим;
- `star_volume` хранит новый instanced volume-path; одна instance-звезда остаётся той же точкой и при движении вытягивается в свой шлейф;
- production без сохранённого `type` стартует в `original`, SkyBox Lab через отдельный namespace стартует в `star_volume`;
- лабораторная копия production renderer запрещена: Probe реализует общий `SkyBoxMotionSource`, а Lab подключает `Components/SkyBox`;
- `star_volume` читает полный итоговый XYZ-вектор `Hero.getSkyMotionVelocity()` / Probe, а camera используется только для проекции и manual-preview;
- остановка уменьшает visual speed и длину шлейфа до нуля без отрицательного shader-time и обратной прокрутки travel offset.
