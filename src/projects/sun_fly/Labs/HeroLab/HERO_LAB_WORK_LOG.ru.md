# Hero Lab: work log задачи «герои, Motion-режим, конфиги персонажей»

Этот файл — главный промпт задачи. Новый контекст начинает отсюда после `RULES.txt`,
`PROJECT_RULES.ru.md` и `LAB_RUNTIME.md`. После завершения задачи итог переносится в
`HERO_LAB_RULES.ru.md` (этап 4), а этот лог удаляется.

## Цель

- Hero Lab хранит героев (bird, whale, cheetah) и просто модели (две медузы) как отдельные категории одного селекта.
- Новый режим **Motion**: production-герой ровно как в `Sun-FlayApp` (движение, анимации, частицы, камера героя), но без MorphMesh, травы и коллайдеров; герой движется сам по осям (`HERO_MOVE`).
- Камеры: Studio/Inspect всегда использует общую `BaseApp Development Camera` (`Keyboard + ControlCamera`). В Motion при наличии Hero дополнительным режимом включается production `HeroCamera`; у моделей без Hero остаётся только Base camera.
- Конфиг каждого персонажа настраивается и сохраняется в лаборатории; конфиг лаборатории **никогда** не использует storage главного проекта — в этом смысл лабораторий.
- У кита и гепарда свои конфиги, унаследованные от птицы (базовый персонаж имеет все действия, частные — только отличия).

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
- Единственная связка с миром: `Hero.prepareFrame(morphMesh, camera, delta)` читает `morphMesh.worldField` (сэмплинг поверхности `HeroMotion.ts:1350`, chunkConfig `:1448,1503`, скорость `:3208-3217`) и `Particle.update(renderer, elapsed, morphMesh, hero)` (`Particle.ts:404`, окно чанков `:141-142`, uniforms/сдвиг поля `:433-437`, позиция `:437`).
- `conf.move.world_motion = "HERO_MOVE"` уже существует (`HeroMotion.ts:796`) — герой движется сам, мир статичен; это режим лаборатории.
- Режимы камеры героя уже есть: `HeroCameraRuntimeMode = "game" | "debug" | "observer"` (`HeroCamera.ts:43`), переключение `Hero.setCameraRuntimeMode`. Общая lab camera не берётся из Hero: её создаёт BaseApp; HeroCamera и «Camera control» приезжают вместе с Hero только для Motion/Play.

### Конфиги и storage

- Изоляция уже обеспечена: `options.mainKey = "Sun-Flye-HeroLab"` (`HeroLabApp.ts:54,334`), production живёт под `Sun-Flay`. Лаборатория физически не может прочитать или испортить конфиг главного проекта.
- Per-character механизм: `options.useCharacterConfig(id, seed)` + `characterScopedStorageKeys` (`confHero`, `confCamera`, `hero_confModel`, `hero_light_param`, `hero_actor_profile`, `character_animation_config`, `bird_performance_details_config`; `BaseOptions.ts:65-74`) → namespace `Sun-Flye-HeroLab-character-<id>`.
- Наследование от птицы уже встроено: при первом создании namespace персонажа каждое значение копируется от активного персонажа (обычно птицы), затем поверх deep-merge'ится `configSeed` профиля (`BaseOptions.ts:595-641,659-701`). Важно: сид применяется **только если ключа ещё нет** — чтобы обновлённый сид подхватился у уже открывавшегося персонажа, нужно удалить/сбросить ключи его namespace.
- `character_animation_config` читается/пишется только в `BirdHero.ts:503,604`; тайминги ролей (fade, retriggerCooldown, roleMap, вариативность) пока hardcoded в профилях.
- Сид гепарда уже полный (`CheetahProfile.ts:18-55`: JUMP_ONLY, наземная физика). Сид кита добавлен 2026-07-19 (`WhaleProfile.ts`): POWERED_FLIGHT + тяжёлые/медленные acc/dec/inertia/mass, остальное наследуется от птицы — стартовые числа, дальше правятся в лаборатории.
- Селект лаборатории уже помечает категории префиксами `hero:` / `creature:` (`HeroLabApp.ts:1514-1519`).

## Инварианты задачи

1. Ни одного дубликата классов: Hero/HeroMotion/HeroCamera/Particle/CharacterAnimationController подключаются production-как-есть, различия — только в конфигах.
2. Lab storage изолирован через `mainKey`; ключи production не читаются и не пишутся.
3. Канонические GUI-контракты (RULES.txt, CONFIG_META_RULES.md) действуют: один owner, `⏻`/`D`/`ⓘ`/`↺`, без зеркальных конфигов.
4. Dev-серверами владеет пользователь; проверка — через уже запущенный `http://127.0.0.1:3335/labs/hero/`.
5. Camera ownership разделён на `viewCamera = development | hero` и `inputOwner = inspect | hero | none`; в каждый момент camera/input пишет только один owner.

## Camera ownership после BaseApp-миграции

- Текущий Studio runtime работает как `development / inspect` через единственную BaseApp Development Camera.
- Hero Lab не создаёт локальные `OrbitControls`, keyboard listeners или второй `DevelopmentCameraController`.
- Будущий Motion runtime подключает production HeroCamera через `attachHeroCameraCapability(...)`, затем переключает режим только через `setCameraOwnership(...)`.
- `development / hero` допускает управление Hero при наблюдении свободной Base camera; `hero / hero` включает gameplay view и gameplay input; `development / none` оставляет inspect view без захвата клавиш.
- Переход в Hero view использует штатный `handoffDevelopmentCameraToGameplay`; возврат включает Base camera на общей последней pose.
- Внешний Hero observer, которым сейчас владеет `Sun-FlayApp`, не переносится в Hero Lab в этом этапе. Его унификация с Base ownership — следующий отдельный camera-этап после Motion runtime.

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

**Зависимость:** параллельный чат выделяет коллизию из связки MorphMesh/Hero/HeroCamera
(нулевой/nullable контракт MorphMesh, Hero импортируется без мира). Подэтапы 2a/2b
стартуют после фиксации этого контракта и его «верного промпта»; адаптер ниже — это
временная форма, которую заменит контракт. Подэтапы 2d и этап 3 от контракта не зависят.

**2a. Каркас Motion и одна общая поверхность**

- [ ] Переключатель `Studio | Motion` в корне Hero Lab (config лаборатории). Studio = текущий просмотрщик.
- [ ] Motion: `createHeroByCharacter(selectedAssetId)` + `Hero.init(labGroup, canvas, camera, inputRouter, keyboard)`; использовать Base `Keyboard`/`AppInputRouter`, не копировать.
- [ ] Одна поверхность без дополнительных моделей: герой стоит/бежит/взлетает/садится на единственной плоскости лаборатории (текущие floor/grid). Surface source возвращает константный `y = floorY` и нормаль вверх; MorphMesh, Grass, деревья, острова не создаются.
- [ ] Мировая связка: до контракта — тонкий адаптер `{ worldField: минимальный плоский WorldField без визуала, position, config: { shaderMat: { speed } } }` в `prepareFrame`/`Particle.update`; после контракта — его штатная нулевая реализация.
- [ ] Lab-сид per-character: `world_motion: "HERO_MOVE"`; camera collision off (коллайдеров нет).

**2b. Камеры и input handoff**

- [ ] Base Development Camera для Studio/Inspect + HeroCamera `game/debug/observer` через `setCameraRuntimeMode` для Motion/Play; один явный переключатель и один input owner. При входе в Motion Development Camera освобождает capture, при выходе получает input и pose обратно через handoff.
- [ ] Для creature Motion недоступен с видимой причиной; работает только Base camera.

**2c. Смена персонажа внутри Motion**

- [ ] Селект персонажа работает и в Motion: смена пересоздаёт Hero (`createHeroByCharacter` + `useCharacterConfig` переключает namespace конфигов), анимации нового персонажа видны сразу через roleMap профиля.
- [ ] Аккуратный dispose предыдущего Hero: GUI-folders, listeners, model, debug-providers — без утечек и без второго Tweakpane-дерева.
- [ ] Решить при реализации: сохранять позицию/камеру при смене или возвращать к spawn (склоняюсь к spawn — чистое сравнение персонажей).

**2d. Debug-данные по общему контракту (`src/base/debug/DEBUG_GIZMO_RULES.ru.md`)**

- [ ] Один `DebugGizmoHost` в HeroLabApp (scene с единичным transform), `getDebugDrawStyle` из общего `Base → DebugDraw` (`line_w`/`vec_scale`); лаборатория не создаёт второй update-loop и локальные renderer-ы.
- [ ] Кадр: `host.beginFrame()` после обновления Hero/частиц; `host.prepareRender(camera)` перед render той камерой, которая реально рисует кадр (Base или HeroCamera).
- [ ] Providers: Hero Motion (`hero.getMotionDebugGizmoProvider()`) регистрирует сама лаборатория централизованно — по образцу `Sun-FlayApp`; при необходимости добавляются terrain-approach/camera debug provider-ы. Компоненты сами себя не регистрируют.
- [ ] Легенда/каналы: автосборка `createDebugGizmoLegend`/`createDebugGizmoChannelSource` из `setMeta`; D-каналы пишут в тот же debug-config владельца; master `D` Off — строго ноль стоимости; цвета — только общие color tokens.

**2e. Частицы**

- [ ] `Particle`/`Particle2` через тот же адаптер/контракт — частицы героя видны без мира.

**Проверка этапа:** взлёт/полёт/посадка кита и птицы на одной плоскости; смена персонажа прямо в Motion; переключение камер с handoff без потери input; D-каналы моушена рисуются общим stage и гаснут в ноль при `D` Off; per-character конфиг переживает reload.

### Этап 3 — анимационный конфиг персонажа

- [ ] Вынести тайминги ролей из hardcoded-профилей в `CharacterAnimationConfig.ts` + `CharacterAnimationGuiMeta.ts` (по `CONFIG_META_RULES.md`); ключ `character_animation_config` уже character-scoped; профиль остаётся code defaults/seed.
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

1. ~~Пол в Motion~~ — решено: одна общая плоская поверхность лаборатории, без дополнительных моделей.
2. ~~Перепаковка всех сразу~~ — решено: перепакованы все шесть, включая platypus.
3. Нужен ли Motion медузам когда-нибудь (процедурное плавание) — пока вне задачи.
4. При смене персонажа в Motion: возврат к spawn или сохранение позиции (предварительно spawn).

## Журнал

- 2026-07-19: исследование завершено; фриз кита воспроизведён live и объяснён (monolithic gltf); добавлен `confHero`-сид кита в `WhaleProfile.ts` (наследование от птицы + тяжёлый полёт); подтверждено, что сид гепарда уже существует, селект уже с категориями, `HERO_MOVE` и режимы камеры уже есть в production.
- 2026-07-19 (позже): этап 0 выполнен и проверен live — перепакованы whale/обе медузы/platypus (новые `runtime/`-URL) и cheetah/sparrow (на месте); данные сверены побайтно; лаборатория открывается и грузит кита/медузу без фриза. Параллельный чат ведёт выделение коллизии из MorphMesh/Hero/HeroCamera; этап 2 переструктурирован в 2a-2e с зависимостью от этого контракта и подэтапом debug-данных по `DEBUG_GIZMO_RULES.ru.md`.
