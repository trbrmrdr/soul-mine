# CAMERA RUNTIME RULES (контракт единой камеры)

Статус: фаза 0 зафиксирована 2026-07-20. Единственный источник правды о том,
кто владеет камерой и вводом в приложениях на `BaseApp`. При конфликте с более
старыми формулировками в `TWEAKPANE_INFO_RULES.md` / `LAB_RUNTIME.md` действует
этот документ.

## 1. Принципы

- В приложении ровно **одна scene-camera** (`BaseApp.targetCamera`,
  perspective/orthographic) и ровно **один контроллер камеры разработки** —
  `BaseApp._developmentCamera` (`DevelopmentCameraController`). Второй
  контроллер, локальные OrbitControls или свои keyboard-listeners поверх
  scene-camera **запрещены**.
- Приложения и акторы не подменяют подсистему камеры — они **регистрируют
  способности**: anchor/up/reset distance/handoff через переопределяемые хуки
  `BaseApp.getDevelopmentCamera*` либо actor-capability
  (`Hero.cameraOwnershipCapability`: setViewActive / setInputActive /
  handoffFromDevelopment).
- Специализированная игровая камера (`HeroCamera`) — **риг актора**: считает
  позу и в режиме game записывает её в общую scene-camera. Собственной
  main-камерой и владельцем ввода она не является; её preview-камера служит
  только debug-pass и никогда не забирает input.

## 2. Пользовательские режимы

| Режим | Ракурс | Клавиши | Follow |
|---|---|---|---|
| Hero Play | HeroCamera-риг | Hero | — |
| Developer Follow | Development Camera | Камера | за актором |
| Developer Free | Development Camera | Камера | нет |
| Observe & Play (advanced) | Development Camera | Hero | за актором |

Observe & Play — легитимный вспомогательный режим (смотреть со стороны, играя),
но он не называется «Debug» и не подменяет Developer Follow.

## 3. Владение состоянием

- Runtime-режим (кто владеет view и input) — ответственность base-слоя; после
  фазы 2 — единого `CameraCoordinator`. Он может персиститься **app-scoped**.
- Сейв персонажа (`confCamera`) хранит **только тюнинг рига** (socket, spring
  arm, collision, debug-настройки). Персист runtime-режима в character config
  запрещён; текущий `HeroCamera.setRuntimeMode({save:true})` — известное
  нарушение, устраняется в фазе 2 (старые сейвы читаются один раз как миграция).
- Контексты (map editor, XR, world-map pause и будущие) переключают камеру
  **только** через push/pop-запросы координатора и не пишут напрямую в чужие
  конфиги (`hero.confCamera.enable`, input mode и т.п.).
- Порядок кадра: input (orbit/keyboard) → обновление акторов
  (`beforeMainSceneRender`) → **follow по свежему anchor** → save → render.
  Follow до обновления актора (лаг на кадр) — регресс.

## 4. GUI

- Канонический дом камеры — `Base → Development Camera` (после фазы 4 —
  `Base → Camera`): owner-readout, enable/follow/capture, speed, shift boost,
  vertical axis, `Focus actor`, `Reset to actor`. Кнопка `Reset 00` на корне
  `Base` возвращает камеру в проектный ноль и не занимается кадрированием
  актора.
- Любое другое место, где камера упоминается (`Hero → Camera`, панель Map
  editor, QuickControls CAM), обязано ссылаться (↗) на канонический дом и не
  заводить собственных полей владения. Временные дубли помечаются комментарием
  с фазой удаления.
- Hand Tracking — input-фича, не камера: живёт отдельной папкой, а не внутри
  camera-группы.

## 5. Известные исключения (снимаются по фазам)

| Исключение | Где | Снять |
|---|---|---|
| `usesExternalDevelopmentCameraControl() → true` + второй `DevelopmentCameraController` | `Sun-FlayApp.ts` (TODO(camera-coordinator)) | фаза 3 |
| Travel-слайдеры speed/boost в панели Map editor | `WorldMapGui.ts` | фаза 3a |
| Персист runtime-режима в `confCamera` | `HeroCamera.setRuntimeMode` | фаза 2 |
| Мини-машина владения редактора карты | `Sun-FlayApp._syncWorldMapEditorOwnership` | фаза 3a |

## 6. Фазы миграции

- **M0 (сделано 2026-07-20):** boost default 1→6 (+миграция «мёртвых» сейвов),
  travel-слайдеры в панели карты, порядок follow, `Reset 00`, Hand Tracking
  отдельно, owner-readout.
- **Фаза 2:** `CameraCoordinator` в base (поднять ownership-машину из
  HeroLabApp), режим Developer Follow с клавишами на камере, runtime-only
  режим; эталон — HeroLab.
- **Фаза 3a:** редактор карты — первый потребитель координатора в SunFly
  (push/pop вместо мини-машины, слайдеры → ссылка на канон).
- **Фаза 3b:** герой/QuickControls/XR через координатор; паритет double-click
  композиции; убрать перехват `hero.hasShift`.
- **Фаза 3c:** флип `usesExternalDevelopmentCameraControl` отдельным коммитом,
  затем удаление второго контроллера и pointer-listeners.
- **Фаза 4:** QuickControls `Hero / Follow / Free` (+Advanced), развести два
  «Free» (свободная камера vs `FREE_ORBIT`-фрейм героя), переименование папки в
  `Base → Camera`, ↗-ссылки, `HERO_LAB_RULES.ru.md`, снятие исключения из
  `TWEAKPANE_INFO_RULES.md`.

## 7. Критерии приёмки (сценарий карты)

1. Включение Map editor → камера сразу свободная; WASD+Shift дают быстрый
   перелёт через несколько чанков без ручных переключений.
2. Выключение Map editor → восстановлен ровно прежний режим и ракурс; сейв
   персонажа не изменился.
3. Из панели карты видно и кликабельно, где живёт камера и кто владеет вводом.
4. `Reset 00` / `Focus actor` работают из режима карты.
