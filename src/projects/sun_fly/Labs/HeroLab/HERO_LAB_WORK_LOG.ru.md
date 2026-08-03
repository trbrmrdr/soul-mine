# Hero Lab: work log задачи «герои, Motion-режим, конфиги персонажей»

Этот файл — главный промпт задачи. Новый контекст начинает отсюда после `RULES.txt`,
`PROJECT_RULES.ru.md` и `LAB_RUNTIME.md`. После завершения задачи итог переносится в
`HERO_LAB_RULES.ru.md` (этап 4), а этот лог удаляется.

## Цель

- Hero Lab хранит героев (bird, whale, cheetah) и просто модели (две медузы) как отдельные категории одного селекта.
- Новый режим **Motion**: production-герой ровно как в `Sun-FlayApp` (движение, анимации, частицы, камера героя), но без MorphMesh и травы; герой движется сам по осям (`HERO_MOVE`). При отсутствии surface provider Terrain/Camera collision диагностически недоступны, а их сохранённый config не меняется.
- Камеры: Studio/Inspect всегда использует общую `BaseApp Development Camera` (`Keyboard + ControlCamera`). В Motion при наличии Hero дополнительным режимом включается production `HeroCamera`; у моделей без Hero остаётся только Base camera.
- Конфиг каждого персонажа настраивается и сохраняется в лаборатории; конфиг лаборатории **никогда** не использует storage главного проекта — в этом смысл лабораторий.
- У кита и гепарда свои конфиги, унаследованные от птицы (базовый персонаж имеет все действия, частные — только отличия).

## Recovery pass 2026-07-23

- Hero Lab передаёт production Hero общий `GameHudRoot`, Base
  `TouchControlsSettings`, `AppInputRouter` и `EditableTransformHost`. Поэтому
  Camera Bone Picker и штатный TouchControls существуют у bird/whale/cheetah;
  input включается только решением `CameraCoordinator`.
- Локальная `Camera Ownership` Folder удалена. Корень содержит только character
  и `Studio | Motion`; Quick CAM смонтирован постоянно, в Studio disabled с
  причиной, после attach/swap Hero динамически перебиндивает подписки.
- Motion layout закреплён как `Base → Travel Mode → Space Field → Hero Lab → Hero`.
  Текущий catalog и внутренний `Hero → Character` ограничены одной production-
  тройкой bird/whale/cheetah; Sparrow/Platypus и creature-модели остаются вне
  этого recovery pass.
- Exact Project Save owners зарегистрированы у Hero Lab, Travel/Space/Hero,
  Hero Camera, Character Materials и Source Maps/UV Draft. `Копировать для AI`
  остаётся общей автоматической возможностью любой Folder TwinPeek.
- Cheetah `fur_0` подтверждён как glTF mode 5 `TRIANGLE_STRIP`, а не набор
  независимых квадратов. После expansion GLTFLoader границы 9 624 коротких
  лент восстанавливаются по degenerate-разделителям; 8 746 лент длиной 2–5
  треугольников попадают в diagnostic cards. UV V и PNG идут от body/root
  (красный) к outer/tip (синий), Left/Right разнесены в side/top panels;
  root остаётся явно подписанной ellipsoid heuristic для решения автора.
- Общий editable host снимает внутренний `TransformControls.dragging/axis` на
  window pointerup; `⌖`, Escape и свободный canvas завершают editor. Hero Camera
  pooled mesh-lines теперь live читают `DebugDraw.line_w`; нативные
  `LineBasicMaterial`/Three Helper остаются однопиксельным compatibility case.

## Исследование: подтверждённые факты (файл:строка)

### Ассеты и фриз кита

| Ассет | Файл | Упаковка | Итог |
|---|---|---|---|
| bird | `bird/glb_common_kingfisher_runtime/scene.gltf` | 6.8 МБ JSON + внешний `scene.bin` 24.5 МБ + внешние текстуры | эталон, грузится без фриза |
| whale | `04- Humpback.Whale/model.gltf` | **45.8 МБ одним JSON, 7967 embedded base64-буферов** | вешает главный поток намертво |
| purple/moon jellyfish | `*_Textured.gltf` | 47 МБ JSON, ~8850 base64-чанков каждый | тот же фриз, что у кита |
| cheetah | `08- Cheetah/runtime/cheetah_runtime.gltf` | 69 МБ JSON, 1 гигантский embedded-буфер | фриз на секунды |
| sparrow | `05- .../runtime/sparrow_runtime.gltf` | 38 МБ JSON, 1 embedded-буфер | фриз на секунды |

- Причина: `GLTFLoader` парсит весь JSON и декодирует base64-буферы синхронно на главном потоке (`AssetLoader_sf.loadSource`, `AssetLoader_sf.ts:363`). Внешний `.bin` грузится асинхронным fetch и декодируется нативно — поэтому птица не фризит.
- Подтверждено live 2026-07-19: вкладка `http://127.0.0.1:3335/labs/hero/` виснет прямо на старте, потому что в сохранённом конфиге выбран кит. Разлочить: с любой страницы `127.0.0.1:3335` удалить localStorage-ключ `Sun-Flye-HeroLab-hero_lab_config`.
- **Зачем перепаковка, если «всё работало»**: модели не конвертируются заново — геометрия, скелет, анимации и текстуры остаются байт-в-байт теми же. Меняется только контейнер: буферы выносятся из JSON в соседний `.bin`. Результат: минус ~25% веса (base64 накладные), загрузка перестаёт блокировать поток (сейчас — минуты фриза у кита/медуз), файлы кэшируются Service Worker по отдельности. Текстуры у кита/медуз уже внешние — выносить нужно только буферы.

### Архитектура героя

- `createHeroByCharacter()` всегда возвращает один класс `BirdHero(profile)`, параметризованный `CharacterProfile` (`CharacterRegistry.ts:7-11`) — дубликаты классов не нужны ни для одной части задачи.
- `Hero.init(group, canvas, camera, inputRouter?, keyboard?, gameHud?, touchSettings?)` — HUD/router/keyboard опциональны (`Hero.ts:234-294`).
- Всё Tweakpane-дерево героя (Character motion, Camera, debug-каналы) строит сам Hero → в лаборатории появится «как в проекте» автоматически.
- Hero больше не зависит от concrete `MorphMesh`: `prepareFrame/finishFrame` принимают `HeroWorldInput`, который нормализуется в `HeroWorldMotionContext`. Production MorphMesh подключается structural adapter-ом, а lab без мира использует `HERO_STATIC_WORLD_CONTEXT` (`surface.available=false`, zero motion/no-op sampling). Нулевая поверхность не притворяется плоскостью `y=0`.
- `conf.move.world_motion = "HERO_MOVE"` уже существует (`HeroMotion.ts:796`) — герой движется сам, мир статичен; это режим лаборатории.
- Runtime ownership Hero Camera имеет два состояния: `HeroCameraRuntimeMode = "game" | "observer"`; Quick CAM поверх общего `CameraCoordinator` показывает `Game / Observer / Off`. GPU Preview и World D независимы от view-mode. Общая lab camera не берётся из Hero: её создаёт BaseApp; HeroCamera и «Camera control» приезжают вместе с Hero только для Motion/Play.

### Конфиги и storage

- Изоляция уже обеспечена: `options.mainKey = "Sun-Flye-HeroLab"` (`HeroLabApp.ts:54,334`), production живёт под `Sun-Flay`. Лаборатория физически не может прочитать или испортить конфиг главного проекта.
- Per-character механизм: `options.useCharacterConfig(id, seed)` + базовые `characterScopedStorageKeys` (`confHero`, `confCamera`, `hero_confModel`, `hero_light_param`, `hero_actor_profile`, `character_animation_config`, `hero_auto_motion`, `bird_performance_details_config`) и расширение `HeroLabOptions` (`hero_lab_visual_config`, Whale/Jellyfish/Cheetah material-details) → namespace `Sun-Flye-HeroLab-character-<id>`.
- Наследование от птицы уже встроено: при первом создании namespace персонажа каждое значение копируется от активного персонажа (обычно птицы), затем поверх deep-merge'ится `configSeed` профиля (`BaseOptions.ts:595-641,659-701`). Важно: сид применяется **только если ключа ещё нет** — чтобы обновлённый сид подхватился у уже открывавшегося персонажа, нужно удалить/сбросить ключи его namespace.
- `character_animation_config` читается/пишется только в `BirdHero.ts:503,604`; тайминги ролей (fade, retriggerCooldown, roleMap, вариативность) пока hardcoded в профилях.
- Сид гепарда уже полный (`CheetahProfile.ts:18-55`: JUMP_ONLY, наземная физика). Сид кита добавлен 2026-07-19 (`WhaleProfile.ts`): POWERED_FLIGHT + тяжёлые/медленные acc/dec/inertia/mass, остальное наследуется от птицы — стартовые числа, дальше правятся в лаборатории.
- Селект лаборатории уже помечает категории префиксами `hero:` / `creature:` (`HeroLabApp.ts:1514-1519`).

## Инварианты задачи

1. Ни одного дубликата классов: Hero/HeroMotion/HeroCamera/Particle/CharacterAnimationController подключаются production-как-есть, различия — только в конфигах.
2. Lab storage изолирован через `mainKey`; ключи production не читаются и не пишутся.
3. Канонические GUI-контракты (`RULES.txt`, `packages/tp-menu/docs/GUI_META_RULES.ru.md`) действуют: один owner, `⏻`/`D`/`ⓘ`/`↺`, без зеркальных конфигов.
4. Dev-серверами владеет пользователь; проверка — через уже запущенный `http://127.0.0.1:3335/labs/hero/`.
5. Camera ownership разделён на `viewCamera = development | hero` и `inputOwner = inspect | hero | none`; в каждый момент camera/input пишет только один owner.

## Camera ownership после BaseApp-миграции

- Текущий Studio runtime работает как `development / inspect` через единственную BaseApp Development Camera.
- Hero Lab не создаёт локальные `OrbitControls`, keyboard listeners или второй `DevelopmentCameraController`.
- Будущий Motion runtime подключает production HeroCamera через `attachHeroCameraCapability(...)`, затем переключает режим только через `setCameraOwnership(...)`.
- `development / hero` допускает управление Hero при наблюдении свободной Base camera; `hero / hero` включает gameplay view и gameplay input; `development / none` оставляет inspect view без захвата клавиш.
- Переход в Hero view использует штатный `handoffDevelopmentCameraToGameplay`; возврат включает Base camera на общей последней pose.
- Внешний Hero observer принадлежит единственной BaseApp Development Camera и в SunFly, и в Hero Lab; локальные controller/input listeners запрещены. Его actor anchor — стабильный `posHero`, а bone socket используется только внутренним HeroCamera-ригом.

## Этапы

### Этап 0 — перепаковка ассетов (P0) — ВЫПОЛНЕН 2026-07-19

- [x] Node-скрипт `scripts/sun_fly/repack_gltf.js`: декодирует `data:`-буферы, склеивает в один внешний `.bin` (выравнивание 4 байта), переносит bufferViews на буфер 0, переписывает относительные URI текстур, пишет атомарно (temp+rename), сверяет границы bufferViews.
- [x] Перепакованы шесть ассетов: whale 43.7 МБ → 1.5 МБ gltf + 30.3 МБ bin (7967 буферов); purple jellyfish (8850), moon jellyfish (9969) → `runtime/<id>_runtime.gltf`; platypus (16040, 42.7 МБ → 3+27) → `runtime/platypus_runtime.gltf`; cheetah (31032, 65.8 МБ → 5.8+43.9) и sparrow (30681, 36.9 МБ → 5.7+22.3) — на месте, URL не менялись.
- [x] `assetSrc` обновлены: `WhaleProfile.ts`, `JellyfishProfiles.ts` (оба), `PlatypusProfile.ts`. Cheetah/Sparrow без изменений (in-place). Bird не тронут.
- [x] Данные сверены побайтно: позиции accessor 0 кита из нового bin совпадают с оригинальным base64 и с декларированным `max`.
- [x] Проверка live: лаборатория открывается без фриза; purple jellyfish и whale грузятся по новым URL (gltf+bin+текстуры `../` — все 200, console чистый), клипы играют. Кит в кадре мелкий — это свойство самой модели (FBX-корень scale 0.01 в JSON, оригинал такой же) × mount 0.08, не следствие перепаковки.
- [ ] Защита лаборатории: пометка «load in progress» в sessionStorage; если прошлый старт не завершился — стартовать с bird. (Не срочно после перепаковки, оставлено.)
- Внимание к релизу: cheetah/sparrow заменены под старыми URL → перед публикацией обязателен `npm run release:reset-assets` (правило из корневого RULES). Старые монолитные исходники (`model.gltf`, `*_Textured.gltf`) оставлены на диске как оригиналы; профили на них больше не ссылаются.

### Этап 1 — категории (почти готово)

- [x] Префиксы `hero:`/`creature:` уже в селекте.
- [ ] Опционально: подпись `model:` вместо `creature:`; порядок — сначала герои, затем модели.

### Этап 2 — режим Motion (главная ценность)

**Зависимость выполнена:** Hero-local `HeroWorldContext` отделяет surface/sampling/world
motion от renderer-а. Production MorphMesh сохраняет прежний pipeline через adapter;
отсутствующий provider имеет явный unavailable state и нулевую кадровую работу.

**Эталон подключения production Hero в лаборатории** — `Labs/WorldMapLab/WorldMapLabApp.ts`:
`createHeroByCharacter()` (:117), кадр `hero.prepareFrame/finishFrame(world, camera, delta)`
(:370-371), выбор `HERO_STATIC_WORLD_CONTEXT` против morph-адаптера (:494),
`setRepresentationMode` (:501). HeroLab Motion повторяет этот путь со своим селектом персонажа.

**2a. Каркас Motion и явный surface provider — РЕАЛИЗОВАН 2026-07-19**

- [x] Переключатель `Studio | Motion` в корне Hero Lab (`config.mode`, disabled с причиной для creature). Studio = текущий просмотрщик; вход/выход через `_applyMode/_enterMotion/_exitMotion`, выход возвращает studio-модель и перезагружает выбранный ассет.
- [x] Motion: `createHeroByCharacter(selectedAssetId)` + `hero.init(mainGroup, canvas, perspectCamera, inputRouter, keyboard, gameHud, touchSettings, "disabled", editableTransformHost)`; Base input/HUD/helper переиспользуются, ничего не копируется. GUI героя монтируется как в проекте: `Travel Mode` / `Space Field` / `Hero` (initGUI layout + Reset position → resetToSpawn).
- [x] Motion использует lab-only `HeroLabFlatWorldContext`: аналитическая бесконечная поверхность `Y=0`, нормаль вверх, нулевой flow и sampling velocity. Она даёт contact/landing без MorphMesh, чанков, textures и streaming; видимые floor/grid принудительно совпадают с физической плоскостью.
- [x] Мировая граница Hero: `HeroWorldMotionContext` + production MorphMesh adapter + `HERO_STATIC_WORLD_CONTEXT`.
- [ ] Lab-сид per-character: `world_motion: "HERO_MOVE"` (пока наследуется значение персонажа; отдельный lab-сид не вводился — решить при живой проверке движения).

**2b. Камеры и input handoff — РЕАЛИЗОВАН 2026-07-19**

- [x] Обе стороны контракта готовы: ownership-машина HeroLab + `Hero.cameraOwnershipCapability`.
- [x] Motion-owner создаёт Hero и вызывает `attachHeroCameraCapability`; GUI `view_camera`/`input_owner` в `Camera ownership` (config `motion.*` под lab namespace, применяется через единый `setCameraOwnership` только в Motion; в Studio сохраняется как предпочтение). Reset — локальный `↺` группы.
- [x] Для creature Motion недоступен: селект `mode` disabled, монитор `motion` показывает причину; работает только Base camera.
- [x] Проверено live на state-уровне: `hero/hero` → dev camera off/capture off, HeroCamera `game`, input `interactive`; возврат `development/inspect` → dev camera on+capture, HeroCamera `observer`, input `disabled`.

**2c. Смена персонажа внутри Motion — РЕАЛИЗОВАН 2026-07-19**

- [x] Селект лаборатории в Motion пересоздаёт Hero (`createHeroByCharacter` + character namespace); creature в Motion → автоматический выход в Studio с загрузкой модели.
- [x] Dispose чистый (проверено live): один `BirdHero` в сцене, одна группа `Hero`, folders `Space Field/Travel Mode/Hero` удаляются и пересоздаются без дублей, debug-provider снимается, `Hero.guiFolder = null`.
- [x] Позиция: новый герой стартует от spawn своего confHero (пересоздание). Внутренний селект `Hero → Character` тоже работает; лаборатория следует за ним через `_syncMotionCharacterFollow` (лаб-селект обновляется без пересоздания героя). Follow-путь ещё не проверен живьём.

**2d. Debug-данные по общему контракту — РЕАЛИЗОВАН 2026-07-19 (базовая часть)**

- [x] Один `DebugGizmoHost` в HeroLabApp, `getDebugDrawStyle` из `Base → DebugDraw`; второй update-loop не создаётся.
- [x] Кадр: `beginFrame()` после героя, `prepareRender(camera)` перед render активной камерой кадра.
- [x] Провайдер Hero Motion регистрируется лабораторией централизованно при создании героя (`getMotionDebugGizmoProvider` + `setMotionDebugGizmoHostAttached`), снимается при dispose.
- [ ] Доп. providers (terrain-approach/camera debug) — по мере надобности; D-каналы моушена проверить визуально при живом фокусе вкладки.

**2e. Частицы — ОТЛОЖЕН**

- [ ] `Particle.update` требует полноценный production worldField (окно чанков и uniforms поля). Аналитический flat sampler намеренно этого не предоставляет; частицы в Hero Lab остаются недоступны и не создают runtime cost.

**Проверка этапа:** кит и птица удерживаются аналитической плоскостью `Y=0` без MorphMesh; смена персонажа прямо в Motion не меняет inspect-ракурс; Studio и Motion не показывают controls чужого живого объекта; D-каналы моушена рисуются общим stage и гаснут в ноль при `D` Off; per-character конфиг переживает reload.

### Этап 3 — анимационный конфиг персонажа

- [ ] Вынести тайминги ролей из hardcoded-профилей в `CharacterAnimationConfig.ts` + `CharacterAnimationGuiMeta.ts` (по `packages/tp-menu/docs/GUI_META_RULES.ru.md`); ключ `character_animation_config` уже character-scoped; профиль остаётся code defaults/seed.
- [ ] GUI-владелец — Animation-раздел героя; лаборатория и проект показывают одно дерево.
- [ ] Перенос результата: штатный Copy project JSON / save; при стабилизации — значения в `configSeed` профиля.

### Этап 4 — правила

- [ ] Создать `HERO_LAB_RULES.ru.md`: режимы Studio/Motion, категории, схема storage (mainKey + character namespaces), камерный контракт, запрет дублей; ссылка из `PROJECT_RULES.ru.md`.
- [ ] Перенести итог этого work log и удалить его.

## Что можно делать, не дожидаясь параллельного контракта

- Этап 3 (вынос анимационных таймингов в config+GuiMeta) — не трогает камеру/коллизию/MorphMesh.
- sessionStorage-защита от зависшей загрузки (хвост этапа 0).
- Этап 1 (косметика категорий) и подготовка 2d (изучить provider-путь `Sun-FlayApp` → host).

## Открытые вопросы

1. ~~Пол в Motion~~ — решено: lab-only плоскость `Y=0` является доступной поверхностью без runtime MorphMesh; floor/grid отображают ту же высоту. Настоящий provider заменит её только в лаборатории мира.
2. ~~Перепаковка всех сразу~~ — решено: перепакованы все шесть, включая platypus.
3. Нужен ли Motion медузам когда-нибудь (процедурное плавание) — пока вне задачи.
4. При смене персонажа в Motion: возврат к spawn или сохранение позиции (предварительно spawn).

## Журнал

- 2026-07-19: исследование завершено; фриз кита воспроизведён live и объяснён (monolithic gltf); добавлен `confHero`-сид кита в `WhaleProfile.ts` (наследование от птицы + тяжёлый полёт); подтверждено, что сид гепарда уже существует, селект уже с категориями, `HERO_MOVE` и режимы камеры уже есть в production.
- 2026-07-19 (позже): этап 0 выполнен и проверен live — перепакованы whale/обе медузы/platypus (новые `runtime/`-URL) и cheetah/sparrow (на месте); данные сверены побайтно; лаборатория открывается и грузит кита/медузу без фриза. Этап 2 переструктурирован в 2a-2e с подэтапом debug-данных по `DEBUG_GIZMO_RULES.ru.md`.
- 2026-07-19: зафиксирован Hero-local world/input контракт: concrete MorphMesh imports удалены из Hero/Motion/Camera/Collision/FocusRail; neutral surface имеет `available=false`; Terrain Camera collision отключается только runtime availability; input имеет `disabled/external/interactive` без document keyboard fallback; Hero публикует capability для lab camera/input ownership.
- 2026-07-19: Motion-режим реализован и проверен live (state-уровень; встроенная browser-панель отдаёт `visibilityState=hidden`, поэтому render loop штатно на паузе и визуальный кадр героя нужно подтвердить в обычной вкладке). Изменения: `HeroLabConfig` (+`mode`, +`motion.view_camera/input_owner`, creature-guard в normalize), `HeroLabGuiMeta` (+`HERO_LAB_MOTION_INFO`), `HeroLabApp` (Motion lifecycle, DebugGizmoHost, кадр героя в `HERO_STATIC_WORLD_CONTEXT`, anchor dev-камеры по posHero). Проверены сценарии: вход/выход Motion, повторный вход, смена bird→whale в Motion, ownership `hero/hero` ↔ `development/inspect`. Важно: у кита в lab storage лежал confHero, авто-скопированный с гепарда до появления сида (артефакт зависшей загрузки) — ключи `confHero/confCamera/hero_actor_profile/character_animation_config` namespace кита удалены, при пересоздании применился корректный сид (POWERED_FLIGHT, mass 6.5, медленные acc/dec) поверх наследования от птицы. tsc чист.
- 2026-07-19: код-ревью выделения поверхности/камеры выполнено. Проверено: контракт `HeroWorldContext.ts` (neutral surface не притворяется y=0, `resolveHeroWorldContext` fallback), production-адаптер `MorphMeshHeroWorldAdapter` (lazy-getters на живой worldField, координатный своп camera-sync сохранён), проводка `Sun-FlayApp` (`_heroWorldContext` в prepare/finishFrame, зануление в dispose), доступность поверхности в `HeroMotion.ts:1231` и Camera GUI, миграция HeroLab на BaseApp (`_controls` → `keyboard.controls`, ownership-машина, anchor/reset-distance по bounds). Полный `tsc --noEmit`: новых ошибок нет (остались только давние Editor.ts/Spline.ts из-за отсутствующей `libs/three.js`). Исправлены 2 ошибки в новой WorldMapLab: приватный `_disposed` конфликтовал с `BaseApp._disposed` (переименован в `_labDisposed`), `rawHero` типизирован `Record<string, unknown>` в normalize. Live-проверка не выполнена: dev-сервер `hero-lab` (порт 3335, `npm run dev:hero`) был остановлен.
- 2026-07-19: Hero Lab упрощён без изменений Base/camera/production Hero. Добавлены аналитическая плоскость `Y=0`, отдельный `Studio / Asset Inspector`, character-size calibration по каноническому MorphMesh World Scale и штатному `HeroModel.mount.scale`, атомарная смена Studio asset с сохранением предыдущей модели до готовности новой, защита от late-load при входе в Motion и повторное использование уже загруженной Studio-модели при возврате. Автотесты/build не запускались по текущему ограничению разработки; требуется ручная проверка в уже запущенной лаборатории.
- 2026-07-20: Motion-управление сделано атомарным без новой камеры: `Inspect / Free = development+inspect`, `Observe & Play = development+hero+follow`, `Hero Play = hero+hero`; вход в Motion сразу выбирает Hero Play, а смена character сохраняет текущий режим. `World Scale / Character Size` вынесен из Studio и в Motion читает read-only `Hero.getMapActorSnapshot()`; Fit там честно недоступен, потому что публичного canonical mount-writer у Hero нет. Reset distance Development Camera считается из live actor bounds, новый Hero сбрасывается в spawn над аналитической плоскостью `Y=0`. Production/Base/Sun-FlayApp/QuickPanel не менялись; watcher Hero Lab собрал изменения без ошибок (остаётся прежний warning MediaPipe).
- 2026-07-20: Hero Lab подключил camera-only проекцию существующих `SunFlyQuickControls` и `DebugMapDock`: CAM управляет той же production `HeroCamera`, Debug рисует её дополнительным viewport-pass слева без новой камеры. Добавлен атомарный `Reset actor & view`, удалён старый `#hero-lab-info`, Scene/Reference Surface вынесена из Studio, Animation/Look/Light собраны в отдельный Studio Tools. Устаревшие `can_fly:false` записи удалены из lab default; Bird v01 перенесён в code seed, а старый lab-профиль мигрирует при первом входе в Motion. Общие Quick/Dock/Base изменения ограничены optional adapter/scope и публичностью уже существующего reset-action; игровая логика SunFly не менялась. Watcher собрал изменения без ошибок, остаётся прежний MediaPipe warning.
- 2026-07-20: финальное hardening Hero Lab: аналитический пол получил отдельный opt-in host guard и больше не зависит от `Space Field.enabled`; production SunFly его не вызывает. Прямое переключение `Hero → Camera → enable` теперь согласуется с ownership лаборатории и возвращает Development Camera вместо зависшего кадра. Preview-pass сохраняет и восстанавливает render target, viewport, scissor и auto-clear через `try/finally`. Автомиграция ограничена точным fingerprint старого lab-профиля, произвольный пользовательский `can_fly:false` больше не перезаписывается.
- 2026-07-20: lab-only camera/surface pass: Development Camera кадрирует Motion Hero по фактическим render-mesh bounds после асинхронной смены character, не меняя Model mount/scale. Floor, grid, flat sampler и lab guard читают один `surfaceY`; guard активен только при включённых Field/Surface/Collider, поэтому Field Off и pass-through честно пропускают Hero. Дубли Model/Light D удалены, Quick CAM Debug синхронизирует Tweakpane D/legend. Production Hero, Base camera и Sun-FlayApp не менялись; watcher Hero Lab собрал правки без ошибок (остался прежний MediaPipe warning).
- 2026-07-22: Hero Lab зарегистрировал общий Base camera actor-input action поверх существующего `CameraCoordinator`. Layout aliases `` ` / ~ / [ / ] / ' `` переключают только `inspect ⇄ hero` в development-view; Hero Play остаётся locked. Quick CAM показывает отдельные `View` и `Input`, обновляется по coordinator event и не перекрашивает Observer в magenta после возврата ввода камере. Общий `shift boost` ускоряет WASD и wheel zoom только при camera input.
- 2026-07-23: recovery pass устранил разрывы композиции: общий HUD/Touch/Bone Picker подключён к Motion Hero; Camera Ownership GUI удалён; Quick CAM сделан постоянным и availability-aware; Motion folders упорядочены; внутренний character selector ограничен активной тройкой; exact Project Save owners добавлены. EditableTransformHost получил детерминированный finish, camera debug pool — live line/point scale. Cheetah получил topology-aware draft UV и экспорт Left/Right roots(red)/tips(blue) PNG. Полный `tsc --noEmit` не показал новых ошибок; остаются прежние environment ошибки MediaPipe/three-webgpu/ws и отсутствующих legacy `libs/three.js` Editor/Spline imports.
- 2026-07-23 (fur/material/camera pass): прежняя silhouette-карта Cheetah заменена настоящим 2D-атласом всех 8 746 отдельных fur cards с padding/checkerboard, общим физическим масштабом и ориентацией root(red) → tip(blue); группы разделены по topology и размеру. В Studio добавлен собственный `Cheetah Materials` с сохранением authored glTF maps и профилями source/quality/wireframe/custom; Bird/Whale продолжают использовать свои material details. Code defaults теперь сеют runtime, visual и lab-material config каждой активной тройки; точный старый shared mount fingerprint мигрирует к mount персонажа. Motion reset/Observer использует стабильный production `posHero` как anchor, visual bounds только для дистанции, минимальный framing radius для маленьких моделей и lab-safe запас кадра для больших диагональных моделей. Live проверено на Cheetah (`scale=0.32`) и Whale (`scale=0.08`): Observer остаётся активным после double-click и кадрирует героя целиком; на узком окне открытая Tweakpane может визуально перекрыть правую часть полного canvas-кадра.
- 2026-07-23 (fur anatomy pass): техническое разбиение Cheetah по условным `small/medium/large` удалено. Все 8 746 карт классифицируются по доминирующей skin-кости в девять анатомических зон (голова, шея, две стороны корпуса, четыре лапы, хвост); `CAT L/R` имеет приоритет над координатой, потому что +X модели соответствует анатомической левой стороне. Корень/кончик теперь выбираются только между двумя настоящими торцами strip-ленты, а не среди произвольных ближайших вершин. Экспорт Hero Lab формирует русскоязычный атлас по частям тела в едином физическом масштабе; отдельно сгенерированы обзор расположения корней и девять полноразмерных диагностических листов в `tmp/hero-lab-diagnostics/`.
- 2026-07-23 (Cheetah production preset): экспорт пользователя перенесён в `CheetahProfile.configSeed` как code defaults mount/bounds/contact/camera/motion/auto-motion/light. Observer `confCamera.enable=false` намеренно не записан: это app-scoped runtime ownership, а preset хранит только тюнинг рига. `JUMP_ONLY` получил реальный второй импульс и общий Dive; Air Lift и powered-only Landing Assist остаются отключёнными. `Takeoff & Jump` больше не принадлежит enable-флагу Forward Takeoff: Jump — независимый sibling. Только Cheetah меняет местами authored turn-left/turn-right clips; Bird не затронут.
- 2026-07-23 (numeric/material pass): общий popup `▾` числового Tweakpane редактирует и сохраняет настоящие hard min/max отдельно от визуального диапазона и шага; safety ceiling Spring Arm поднят до 100, а per-character `radius_max` остаётся фактическим ограничением. Character Materials перенесены в общий Hero Lab root и подключаются к production visual root в Motion, поэтому Bird/Whale/Cheetah используют свои character-scoped профили и не пересоздают Hero при изменении материала. Полный `tsc --noEmit` не показал ошибок затронутых файлов; остались прежние environment-ошибки MediaPipe/three-webgpu/ws и отсутствующих legacy Editor/Spline imports.
- 2026-07-24 (Bird/Whale recovery): точные пользовательские экспорты перенесены в code-default профили Bird и Whale; default Project Reset теперь заменяет их character namespaces актуальными профилями и удаляет cross-character хвосты. Исправлено сохранение скрытой Studio-модели поверх Motion-персонажа при смене character. Whale работает без bird-style start/landing ролей и с выключенными Landing Assist/Prediction; idle/swim/leap/turn остаются. Actor Exclusion сохраняет направление spring-arm без переворота через центр большого ellipsoid, Motion camera получает bounds-aware near/far, а общие camera/debug mesh-примитивы — экранно-компенсированный размер. Новые чистые тесты reset/profile и actor projection проходят; полный `tsc --noEmit` не показал ошибок затронутых файлов (остались прежние environment/legacy ошибки). Live target `hero-lab` доступен, но проверка нового bundle ждёт общей пользовательской пересборки: watcher в момент проверки держал предыдущую ошибку незавершённой Grass-ветки (`GRASS_WIND_RESPONSE_INFO`).
- 2026-07-24 (Whale authored animation graph): численно проверены позы и касательные всех границ GLTF. `Swim 1/2/3` и `Turn *_swim1/2` являются loop, а `swim_start/end` и `turn_*_start/end` — отдельными одноразовыми переходами. Общий `CharacterAnimationController` получил profile-driven многошаговый transition-граф без whale-specific runtime; Whale описывает `Idle ↔ Swim`, `Swim ↔ Turn`, `Turn L ↔ Turn R` и остановку из поворота. Studio/Motion Preview автоматически выключает loop для transition/one-shot клипов, но оставляет ручной переключатель. Добавлен чистый тест полного Swim/Turn-графа, смены направления и retarget во время `swim_start`.
