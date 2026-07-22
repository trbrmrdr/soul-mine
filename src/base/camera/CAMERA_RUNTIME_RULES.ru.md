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

Разделение ввода в Observe (view=development, input=actor): WASD/прыжок/дайв
всегда у актора (герой летает, а зритель показывает сбоку); мышь-орбита всегда
вращает зрителя вокруг актора; **колесо зума** маршрутизируется по Shift —
зажат Shift → зумится камера актора (hero remote control, `_canUseInput`
через `_remoteControlEnabled = !confCamera.enable && hasShift`), отпущен →
зумится зритель. Реализовано через `Keyboard.zoomEnabled` (BaseApp гасит зум
зрителя при `!captureInput && Keyboard.hasShift`, тогда OrbitControls не глотает
wheel и он доходит до spring-arm героя). В Free/Debug (captureInput=true) колесо
всегда зумит зрителя, Shift там — ускорение зрителя (boost).

Hotkey **`` ` `` (тильда)** — `CameraCoordinator.toggleActorInput()`: в
developer-view переключает владельца ввода inspect ⇄ hero (клавиши, Shift и
мышь целиком уходят актору и возвращаются камере). Заменяет старый
Shift-гибрид: Shift теперь всегда ускорение того, кто владеет вводом. В
hero-view и в контексте карты — no-op.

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
- Контексты образуют настоящий стек: только верхний request применяется сразу;
  обновление нижнего сохраняется до снятия верхнего. Удаление контекста из
  середины не перехватывает view/input, а перебазирует snapshot следующего,
  чтобы финальный pop вернул состояние до всей вложенной цепочки.
- Временная смена projection mode контекстом (например, XR требует Perspective)
  также обязана быть transient: исходный Perspective/Orthographic mode
  восстанавливается до camera-pose handoff при pop.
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
- Hand Tracking — input-фича, не владелец камеры: код живёт в `src/base/input/hand`,
  а её единственная GUI-проекция — отдельная папка `Base / Hand Tracking`, не
  внутри camera-группы.

## 5. Известные исключения (снимаются по фазам)

| Исключение | Где | Снять |
|---|---|---|
| `usesExternalDevelopmentCameraControl() → true` + второй `DevelopmentCameraController` | `Sun-FlayApp.ts` (TODO(camera-coordinator)) | фаза 3 |
| Travel-слайдеры speed/boost в панели Map editor | `WorldMapGui.ts` | фаза 3a |
| Персист runtime-режима в `confCamera` | снят 2026-07-20: capability и SunFly Quick CAM идут через координатор с `save:false`; Shift-перехват героя гейтится resolved input-owner (в inspect Shift ускоряет камеру) | — |
| Мини-машина владения редактора карты | снята 2026-07-20: Map editor работает через `CameraCoordinator.pushContext/popContext("map_editor")` | — |

## 6. Фазы миграции

- **M0 (сделано 2026-07-20):** boost default 1→6 (+миграция «мёртвых» сейвов),
  travel-слайдеры в панели карты, порядок follow, `Reset 00`, Hand Tracking
  отдельно, owner-readout.
- **Фаза 2 (сделано 2026-07-20):** `CameraCoordinator` в
  `src/base/camera/CameraCoordinator.ts` (ownership-машина поднята из
  HeroLabApp; лаборатория поставляет только host-хуки), режим Developer Follow
  с клавишами на камере (пресет + Quick CAM Debug), runtime-переключения через
  capability больше не персистятся в `confCamera`; эталон — HeroLab.
- **Фаза 3a (сделано 2026-07-20):** редактор карты — первый потребитель
  координатора в SunFly: контекст-стек `pushContext/popContext` в
  `CameraCoordinator`, регистрация production Hero c runtime-снапшотом
  (`_ensureCameraCoordinatorActor`), покадровый reconcile, замена
  `_syncWorldMapEditorOwnership`; keyboard-гейт карты читает решение
  координатора. Travel-слайдеры остаются до флипа флага (3c).
- **Фаза 3b (сделано 2026-07-20):** Quick CAM (`cameraMode`-источник реестра →
  `_applyQuickCameraRuntimeMode`: Game=hero/hero, Debug=development/hero
  Observe-гибрид, Off=development/inspect свободная камера) и XR (контекст
  `"xr"` вместо `_xrPrevHeroCameraEnable`) через координатор, всё `save:false`;
  Shift-перехват героя действует только при input-owner `hero` — в свободном
  режиме Shift ускоряет камеру. Паритет double-click композиции — в 3c.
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
