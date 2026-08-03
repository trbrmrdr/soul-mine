# CAMERA RUNTIME RULES (контракт единой камеры)

Статус: фаза 0 зафиксирована 2026-07-20. Единственный источник правды о том,
кто владеет камерой и вводом в приложениях на `BaseApp`. При конфликте с более
старыми формулировками в `packages/tp-menu/docs/GUI_META_RULES.ru.md` /
`src/projects/sun_fly/LAB_RUNTIME.md` действует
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
- Actor Exclusion изменяет только конечную render-позицию камеры. При проекции
  изнутри ориентированного ellipsoid solver продолжает текущий spring-arm до
  выхода из объёма; радиальное направление от центра с неопределённым знаком
  запрещено, потому что при проходе через центр оно телепортирует камеру на
  противоположную сторону. User yaw/pitch/radius collision не переписывает.
- Инструмент выбора bone socket монтируется только как transient overlay в
  существующий `GameHudRoot`: он не создаёт camera/canvas/input owner. В save
  хранится одна выбранная кость либо пустой `Object origin`; `Main / All` —
  только временный режим представления picker-а. Его `Pause animation`
  останавливает только skeletal mixer и обязана автоматически сниматься при
  закрытии/dispose picker-а; пауза не персистится.
- Редактор offset выбранного bone socket использует фактическую frame-camera и
  общий `EditableTransformHost` с одним `TransformControls`, но не становится
  владельцем камеры. Hover оси или drag блокируют gameplay/development camera
  input, follow и double-click reset; только во время фактического drag он
  дополнительно фиксирует render-camera и полную visual pose кости, а Camera Rig
  не обновляет пружины. На отпускании сохраняется один canonical offset, затем
  пружины продолжают движение из прежнего state без snap. Сам локальный `D`
  ничего не ставит на паузу.

### 1.1 Реализованный pilot EditableTransformHost

`BaseApp.editableTransformHost` является единственным app/scene-scoped host
нового editable contract. Он владеет одним lazy `TransformControls`, общим
camera interaction gate и drag-only gameplay input gate. Hero, Hero Lab и World
Map Lab получают этот же host через composition; `HeroCameraSocketEditor` только
регистрирует camera adapter-ы и не создаёт локальный host/input owner.

Hero Camera разделяет operation и значение: Socket/Actor Center —
`move + framed-local-offset`, Actor Rotation — `rotate + local-euler`, Actor
Radius — `scale + xyz-extents`. Frame выбранной кости только resolve-ится;
редактируется proxy, а canonical offset восстанавливается inverse frame. Во
время drag фиксируются main render-camera и полный visual root модели, но
HeroMotion, world simulation и physics продолжают обновляться. Commit вызывает
normalize/apply и одну запись `confCamera`; live input storage не трогает.

Main frame может быть Perspective либо Orthographic. Дополнительный preview-pass
временно передаёт свою camera host-у и после render возвращает main camera,
чтобы следующий pointer event не использовал preview projection.

Завершение редактора детерминировано: window-level `pointerup` очищает также
внутренний `TransformControls.dragging/axis`, затем делает не более одного commit.
Requested visibility меняется только явными UI-проекциями одного owner-state:
обычно это Tweakpane `⌖`/локальный `D`; для SunFly Current Hero World Recipe,
Quick `⌖ HERO` и Debug Map переключают тот же runtime adapter, а `⌖ START`
эксклюзивно переключает authored Start adapter того же host-а. Click по свободному
canvas не выключает editor и не снимает attach; `Escape`, `pointercancel`, lost
capture и blur завершают только активный drag и освобождают visual-pose lock, не
меняя visibility state (контракт `DEBUG_GIZMO_RULES.ru.md`).
`Move Hero in World` не меняет view-camera, flight/transition или owner-scoped
chunk Hero Probe, но при begin/release обязан обнулить camera-derived locomotion
intent (включая LEGACY/DIRECTIONAL Y), чтобы camera rig не стал источником
post-placement физической инерции.

## 2. Пользовательские режимы

| Режим | Ракурс | Клавиши | Follow |
|---|---|---|---|
| Hero Play | HeroCamera-риг | Hero | — |
| Developer Follow | Development Camera | Камера | за актором |
| Developer Free | Development Camera | Камера | нет |
| Observer / Observe & Play | Development Camera | Hero | за логическим actor anchor |
| Free & Play | Development Camera | Hero | нет |

Observe & Play — легитимный вспомогательный режим (смотреть со стороны, играя),
но он не называется «Debug» и не подменяет Developer Follow.

Разделение ввода в Observer (view=development, input=actor): WASD/прыжок/дайв
всегда у актора (герой летает, а зритель показывает сбоку). Без Shift мышь и
wheel принадлежат внешнему OrbitControls. С зажатым Shift весь внешний orbit
временно блокируется: drag/wheel получает HeroCamera remote control, поэтому
observer camera не делает второй pan/rotate тем же pointer-событием. При этом
`DevelopmentCameraController.updateFollow()` продолжает переносить observer
вместе со стабильным `posHero`; bone socket, `focus_offset`, skeletal и
procedural pose не входят в его anchor. В Free (captureInput=true) Shift —
ускорение зрителя (boost).

Camera view и input owner — независимые оси. `Game / Observer / Off` выбирает
только ракурс (`hero / follow / free`), а runtime-команда actor input меняет
только `inspect ⇄ hero`. Поэтому `Off + Hero` является полноценным `Free & Play`
и не переименовывается в Observer.

Глобальный hotkey actor input использует один Base `Keyboard` command и
физические/layout aliases **`` ` / ~ / [ / ] / ' ``**. Он работает во всех
`BaseApp`-приложениях, зарегистрировавших actor-input capability, не создаёт
локальный `window.keydown` и не срабатывает в полях ввода. В hero-view команда
заблокирована: игровой ракурс всегда принадлежит Hero. В Map Pause actor input
runtime-запрещён; в Map Live команда меняет канонический `editor.input_owner`,
не меняя view, follow или camera pose.

При input owner `inspect` Shift умножает одной настройкой `shift boost` и
клавиатурное перемещение, и wheel zoom Development Camera. В Observe & Play
Shift сохраняет remote-control Hero Camera и не ускоряет внешний observer zoom.

## 3. Владение состоянием

- Runtime-режим (кто владеет view и input) — ответственность base-слоя; после
  фазы 2 — единого `CameraCoordinator`. Он может персиститься **app-scoped**.
- Сейв персонажа (`confCamera`) хранит **только тюнинг рига** (socket, spring
  arm, collision, debug-настройки). Переключение runtime-mode вызывается с
  `save:false`; старое поле `enable` читается для совместимости, но Quick CAM
  не использует его как место хранения view/input mode.
- Контексты (map editor, XR, world-map pause и будущие) переключают камеру
  **только** через push/pop-запросы координатора и не пишут напрямую в чужие
  конфиги (`hero.confCamera.enable`, input mode и т.п.).
- Контексты образуют настоящий стек: только верхний request применяется сразу;
  обновление нижнего сохраняется до снятия верхнего. Удаление контекста из
  середины не перехватывает view/input, а перебазирует snapshot следующего,
  чтобы финальный pop вернул состояние до всей вложенной цепочки.
- World Map использует симметричный transient-flight (~0.9 с) в обе стороны.
  При выходе `editor.enabled=false` ещё не снимает `"map_editor"`: общая
  scene-camera летит из текущей Map pose к return pose и только completion
  выполняет один `popContext("map_editor")`. Development/Observer/Free
  возвращаются к сохранённым position/quaternion/zoom + настоящему Orbit target;
  Hero — к актуальной pose уже существующего Hero rig, которая может двигаться
  во время flight. Второй camera/input owner и persisted transition config
  запрещены.
- Повторный Map On/Off во время flight retarget-ит тот же переход из текущей
  интерполированной position/quaternion/target. Мгновенный restore/handoff,
  запись промежуточной или Map pose в Development camera config и pop до
  completion являются регрессом. После completion Orbit target и remembered
  state синхронизируются один раз.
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
- Hero Lab не показывает `Camera Ownership`: Studio/Motion — единственный
  локальный mode-switch, а `Quick CAM` остаётся видимым и availability-aware
  поверх того же координатора. Без подключённого Hero он disabled, а не создаёт
  второй camera/input owner.
- Hero Lab может адаптировать projection `near/far` общей scene-camera по
  фактическим visual bounds активного Motion Hero. Это lab-композиция:
  `mount.scale`, actor bounds, camera radius и gameplay-физика персонажа не
  нормализуются под размер другого героя.
- Чистый double-click по canvas в активном Development/Operator view вызывает
  тот же `Reset to actor` через `CameraCoordinator`; отдельная reset-математика
  запрещена. Double-click-hold с заметным движением остаётся pan-жестом и reset
  не вызывает. Pointer над UI и активный drag/axis любого TransformControls или
  project gizmo блокируют reset. Pointer capture на контейнере после первого
  клика сам по себе не отменяет уже начатый canvas-жест.
- `Reset to actor` не меняет режим: в Observer он кадрирует актора и продолжает
  follow, в Free кадрирует один раз и остаётся свободным. Скрытое включение
  follow из reset-action запрещено.
- Hand Tracking — input-фича, не владелец камеры: код живёт в `src/base/input/hand`,
  а её единственная GUI-проекция — отдельная папка `Base / Hand Tracking`, не
  внутри camera-группы.

## 5. Известные исключения (снимаются по фазам)

| Исключение | Где | Снять |
|---|---|---|
| Второй `DevelopmentCameraController` в SunFly | снят 2026-07-22: внешний observer полностью принадлежит `BaseApp` | — |
| Travel-слайдеры speed/boost в панели Map editor | `WorldMapGui.ts` | фаза 3a |
| Персист runtime-режима в `confCamera` | снят 2026-07-20: capability и SunFly Quick CAM идут через координатор с `save:false`; Shift-перехват героя гейтится resolved input-owner (в inspect Shift ускоряет камеру) | — |
| Мини-машина владения редактора карты | снята 2026-07-20: Map editor работает через `CameraCoordinator.pushContext/popContext("map_editor")` | — |

Hero Placement больше не является compatibility-исключением: World Recipe,
Quick `⌖ HERO` и Debug Map используют один Current Hero adapter общего
`BaseApp.editableTransformHost`; `⌖ START` использует отдельный
mutually-exclusive authored adapter того же host-а. В обычной сцене, в
`Production`-виде Map и при видимой authored Map projection
(`Schematic`/`Mixed`) через Development Camera выбранная точка редактируется по
XYZ. Hero Camera и локально скрытая Map projection не меняют scene-local frame.
Development actor anchor, `Focus actor`, `Reset to actor`, double-click и proxy
используют один frame-gate. При активном `⌖ HERO` разрешён camera-only retarget
существующего Map flight к canonical Hero; он не создаёт camera owner, не
двигает Map Document и не создаёт второй TransformControls-host.

Только Hero Lab studio lights остаются за лабораторной compatibility boundary
`DEBUG_GIZMO_RULES.ru.md`; второй `EditableTransformHost` для них запрещён.

## 6. Фазы миграции

- **M0 (сделано 2026-07-20):** boost default 1→6 (+миграция «мёртвых» сейвов),
  travel-слайдеры в панели карты, порядок follow, `Reset 00`, Hand Tracking
  отдельно, owner-readout.
- **Фаза 2 (сделано 2026-07-20):** `CameraCoordinator` в
  `src/base/camera/CameraCoordinator.ts` (ownership-машина поднята из
  HeroLabApp; лаборатория поставляет только host-хуки), внутренний режим
  Developer Follow с клавишами на камере, runtime-переключения через
  capability больше не персистятся в `confCamera`; эталон — HeroLab.
- **Фаза 3a (сделано 2026-07-20):** редактор карты — первый потребитель
  координатора в SunFly: контекст-стек `pushContext/popContext` в
  `CameraCoordinator`, регистрация production Hero c runtime-снапшотом
  (`_ensureCameraCoordinatorActor`), покадровый reconcile, замена
  `_syncWorldMapEditorOwnership`; keyboard-гейт карты читает решение
  координатора. Обновлено 2026-07-23: вход/выход карты используют один
  двунаправленный `WorldMapCameraFlight`, а обратный flight завершает
  `map_editor` context только после достижения return pose. Travel-слайдеры
  остаются до флипа флага (3c).
- **Фаза 3b (обновлено 2026-07-22):** Quick CAM (`cameraMode`-источник реестра →
  `_applyQuickCameraRuntimeMode`: Game=hero/hero, Observer=development/hero,
  Off=development/inspect свободная камера) и XR (контекст
  `"xr"` вместо `_xrPrevHeroCameraEnable`) через координатор, всё `save:false`;
  Shift-перехват героя действует только при input-owner `hero` — в свободном
  режиме Shift ускоряет камеру. Паритет double-click композиции — в 3c.
- **Фаза 3c (сделано 2026-07-22):** `usesExternalDevelopmentCameraControl=false`,
  второй controller и его pointer-listeners удалены. Observer Shift-lock живёт
  в общем Base input contract.
- **Фаза 4 (обновлено 2026-07-23):** QuickControls `Game / Observer / Off`,
  world/GPU Debug отделён от view-mode; Hero Lab удалил локальную Camera
  Ownership Folder и держит стабильный availability-aware CAM; далее развести два
  «Free» (свободная камера vs `FREE_ORBIT`-фрейм героя), переименование папки в
  `Base → Camera`, ↗-ссылки, `HERO_LAB_RULES.ru.md`, снятие исключения из
  `packages/tp-menu/docs/GUI_META_RULES.ru.md`.

## 7. Критерии приёмки (сценарий карты)

1. Включение Map editor → камера плавно летит из текущего Game/Observer/Free
   ракурса к Map pose; после входа WASD+Shift дают быстрый перелёт через
   несколько чанков без ручных переключений.
2. Выключение Map editor → за сопоставимое время камера плавно возвращается к
   актуальному прежнему ракурсу; только затем восстанавливаются прежние
   view/input/follow. Сейв персонажа и Development camera pose не изменяются.
3. Быстрый `On→Off→On` непрерывен по position/quaternion/Orbit target и
   retarget-ится без одно-кадрового teleport.
4. Из панели карты видно и кликабельно, где живёт камера и кто владеет вводом.
5. `Reset 00` / `Focus actor` работают из режима карты.
