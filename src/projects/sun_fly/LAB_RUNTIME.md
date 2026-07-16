# Lab Runtime

Короткие правила для лабораторий SunFly.

## Назначение

- Lab runtime нужен для быстрой проверки одного объекта или связки объектов вне главной сцены.
- Production-класс остаётся общим: лаборатория должна подключать тот же объект, который потом работает в `Sun-FlayApp`.
- Лаборатория может иметь свои seed/defaults, камеру, helpers, debug и кнопки копирования.
- Лаборатория не должна менять production storage: всегда задавать отдельный `options.mainKey`.

## Storage

- У каждой лаборатории должен быть свой namespace: `Sun-Flye-<LabName>`.
- Production-ключи объекта можно использовать внутри lab (`cloud_field_config_v2`, `-world_chunk_config`), но они должны жить под lab `mainKey`.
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

- У каждой визуальной лаборатории должен быть единый общий `ProjectRuntimeTools`; `Labs/LabRuntimeFooter.ts` является только compatibility re-export.
- Если специальная standalone-лаборатория не передаёт `parent`, `ProjectRuntimeTools` автоматически создаёт один `Base` и размещает внутри `Dev Reload` и `Tools`. Корневой `Lab Runtime` и локальные копии этих групп запрещены.
- `Base → Tools` по умолчанию содержит `fpsgraph`, monitors `fps`, `frame_ms`, renderer counters, Copy/Save JSON, Fullscreen и site-wide cleanup.
- `Copy project JSON` копирует `options.getSaves()` активной лаборатории и пишет тот же payload в browser console.
- Локальные копии fullscreen/FPS/JSON actions в лаборатории запрещены.
- Если у объекта есть отдельный runtime cost, добавить monitor в `ProjectRuntimeTools` (`cloud_ms`, `draw_ms` или аналог).
- FPS считать в lab runtime по сглаженному frame time; это практический индикатор просадки, а не точный GPU timer.
- Для fullscreen shader/pass дополнительно показывать render target size, depth state и active mode.
- Единственная OrbitControls-камера standalone-лаборатории уже является камерой разработки. Не подключать к ней второй `DevelopmentCameraController`; сохранять camera/target в lab namespace.

## Fly probe

- Если объект должен проверяться изнутри или относительно персонажа, lab должен иметь отдельный fly probe без модели персонажа.
- Базовое управление: `W/A/S/D` вперед/влево/назад/вправо, `Q/E` вниз/вверх, `Space/Ctrl` как дубли вверх/вниз, `Shift` boost.
- При проверке chunk/window поведения lab должен уметь центрировать runtime-field по probe/camera, чтобы preview marker и chunk window следовали за движением.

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
