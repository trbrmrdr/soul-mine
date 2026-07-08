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
- Для переноса результата использовать кнопки `copy lab JSON` и `copy Object config`.

## Минимальный состав lab

- `index.ts` - запуск DOM/canvas.
- `LabApp.ts` - runtime сцены, камера, renderer, lifecycle.
- `LabOptions.ts` - отдельный `mainKey`, базовые настройки Pane и plugin registration.
- `LabConfig.ts` - настройки самой лаборатории.
- `LabGuiMeta.ts` - подписи, descriptions, monitors.
- `LabSeeds.ts` - только если нужны стартовые production-подобные значения.
- HTML и webpack entry должны смотреть только на эту лабораторию.

## Cloud/Sky текущий контракт

- Основная лаборатория облаков: `Labs/SkyLayersLab`.
- Основной production-объект облаков: `Components/CloudField`.
- Активный visual path должен оставаться один. Старые paths держать выключенными и помечать как legacy/debug.
- Если текущий cloud visual не подходит, сначала упрощать текущий `CloudField` path, а не добавлять параллельный новый слой.
- Для новой итерации clouds менять общий класс так, чтобы результат сразу можно было включить в `Sun-FlayApp`.
