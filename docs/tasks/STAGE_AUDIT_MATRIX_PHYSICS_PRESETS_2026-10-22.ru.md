# Аудит этапа: матрица чанков, карты, физика героя, пресеты · 2026-10-22

Статус: аудит кода выполнен (Claude, одна сессия, четыре read-only прохода + точечные
сверки). Это рабочий документ этапа. После закрытия задач итог переносится в
профильные `*_RULES.md`, а файл удаляется.

Контекст для любого чата: прочитать `RULES.txt`, `AGENTS.md`,
`src/projects/sun_fly/PROJECT_RULES.ru.md`, затем этот файл и только документы
затрагиваемой системы. Предыдущие срезы: `docs/tasks/SURFACE_PERF_TASKS_2026-08-19.ru.md`
(задачи 2 и 4 там до сих пор открыты) и
`src/projects/sun_fly/GAME_VISION_DRAFTS/PRODUCT_CHECKPOINT_2026-09-11.ru.md`
(порядок оптимизации и роли пресетов).

## 1. Ответы на вопросы автора

| Вопрос | Ответ | Доказательство |
|---|---|---|
| Матрица чанков готова? | 2.5D готова: XZ-окно `ch_size²` чанков, один слой данных `heights: Float32Array`, fingerprint/revision, бюджетная очередь на главном потоке (этап 4.1). Объёмной XYZ-матрицы для поверхности нет: `chunkY` отсутствует, 3D-адресация есть только у IslandField и Wind Region Grid | `WorldFieldChunk.ts:3-17`, `CHUNK_SYSTEM.md` «Граница текущей реализации» |
| Web Worker есть? | **Нет.** Единственный `new Worker` в `src/` — dev-тикер `src/helper/DevRafShim.ts:24` для скрытых вкладок. Этап 4.2 (Worker) существует только как план | `CHUNK_SYSTEM.md:585-590, 770-776`; поиск по веткам `main`, `codex/*`, `claude/*` — ни одного коммита с воркером |
| Чанки сохраняются в базу? | **Нет.** `indexedDB`, OPFS, Cache API для данных чанков не используются нигде. Есть только in-memory LRU на 256 чанков при окне v01 61×61 = 3721 (меньше одного окна). Service Worker кэширует только ассеты | `WorldFieldGenerationConfig.ts:54-55`, `WorldFieldChunkLru.ts`, `src/base/AssetCacheRegistration.ts` |
| Почему генерация «постоянно»? | Три причины, по убыванию веса: (1) трава пересобирает root-бакеты и геометрию синхронно на каждом пересечении тайла (256 мс средн., 677 мс макс. по замеру 19.08); scatter/деревья строят записи заново при каждом входе в радиус; (2) LRU 256 < окно, возврат дальше ~4 рядов пересчитывает чанки и выдаёт им новый `revision`, из-за чего scatter/trees тоже пересобираются; (3) каждое пересечение клетки — честная подкачка ряда из 61 чанка, индикатор поэтому почти всегда активен; это норма | `GrassCameraTileRenderer.ts:633-637, 777-900`; `MorphMeshEnvironmentScatter.ts:661-752`; `TreeChunkLodRenderer.ts:842-856`; `WorldField.ts:1535-1546` |
| Шум Перлина 2D/3D? | Классический `perlin3d`, но везде вызывается с `y = 0` — фактически 2D карта высот. 3D-сэмплинга в WorldField нет. Четыре фиксированных слоя (macro/hills/ridge/detail) + domain warp + legacy blend | `MorphMesh/heightField.ts:33-77, 123-200` |
| Какие карты есть? | 17 определений в одном реестре: World/Morph (atlas), Ground Height, Surface Object Records, Grass Density, Grass LOD, Grass Contact Trail, Grass Island Influence, Tree Density, Tree LOD, 7 wind-карт, Cloud State (GPU), Hero Camera (GPU). Воды и островов как отдельной карты нет | `Components/DebugMap/DebugMapCatalog.ts:88-106` |
| Карты отображают правду? | Не полностью. **Баг:** World/Morph читает ring-atlas линейно, игнорируя `ringOffset` и запасной slot — масштаб `(n+1)/n` и циклический сдвиг тайлов после пересечения чанка. Grass Density показывает только собственную карту, а корни сажаются по Density × Ground Mask. При `simulation=paused` Dock замораживается | `DebugMapDock.ts:1681-1686` против `displace_text.glsl:31-41`; `DebugMapDock.ts:1699-1704` против `GrassCameraTileRenderer.ts:1085-1108`; `DebugMapDock.ts:1527` |
| Изометрический стек слоёв возможен? | Да, дёшево: четвёртый `mode: "iso"` самого Dock на CSS 3D (`preserve-3d`, `rotateX/rotateZ`, `translateZ(i·gap)`), те же canvas и `update_hz`, без второго runtime и WebGL. GPU-карты из iso исключаются как сейчас из Overlay | `DebugMapDock.ts:1338-1448`, `DEBUG_MAP_DOCK.md:182-191` |
| Legacy и текущая физика? | Переключатель `field.controller`: `ARCADE_FLOW` (текущая), `COLLIDER_ONLY`, `NEAR_FIELD` (legacy, полностью доступна через `Space Field / Core / response`). Всего ≈176 ключей в `confHero`, реально игровых 20–25; остальное debug (21), поза (34), тюнинг решателя (27), legacy | `HeroMotionTypes.ts:11-16`, `HeroMotionConfig.ts:91-349`, `HeroMotionGui.ts:896-902` |
| Магнит к поверхности с двух сторон? | Частично: Arcade Layer hold работает только в `CAPTURED_FLOW` (POWERED_FLIGHT + скорость выше `capture.enter_speed`); `pass_through_k → 1` убирает `grounded`, ломая прыжок. Полный двусторонний signed field — открытая задача №6 `PHYSICS_FIELD_TASKS.md`. Гравитация фиксирована `-Y` | `ArcadeFlowResponse.ts:394-439, 165-171`, `HeroMotion.ts:3687` |
| Пресеты персонажей? | Каталог: `00 = v01` (bird, default), `01 = v00` (старый bird), `02 = v02` (whale). Профили в коде: bird, whale, sparrow, platypus, cheetah; leopard нет, gltf гепарда есть. Пресета «мир выключен, только персонаж» нет; v02 ближе всего, но в нём включены wind, world_map | `saves/ProjectSaveCatalog.ts:69-75`, `Characters/CharacterProfiles.ts:8-14` |
| Dev Control из этой сессии? | Dev Control уже запущен **из другой сессии Claude** (pid 52408, старт 16.10 10:24, вывод уходит в scratchpad той сессии). Target `app` на 3379 жив, сборка `ok`, бандл соответствует исходникам. В этой сессии открыта вкладка Terminal «Dev Control · сборка app» с живой лентой сборки | `tmp/dev-control/session.json`, `/api/status` |

## 2. Что в коде точно работает (не трогать без нужды)

- WorldField 4.1: fingerprint = `height-f32-v1 + chunkSize + resolution + amplitude + frequency + terrain-key`; планировщик с бюджетом 4 мс, батч 512, cap 32 чанков/кадр, атомарная публикация окна, инкрементальный GPU-upload атласа. Генерация высот сама по себе ≤3–4 мс/кадр.
- Map ↔ World парити (`L = C − R`), один `ProductionFocus` на кадр, Hero placement без второго runtime.
- Физика Arcade: единый `FieldSample`, adaptive substeps, плавная и аварийная коррекция, Terrain Approach, air_capability с политикой BOUNDARY_ONLY / CAPTURED_FLOW.
- Project Save: live-переход без reload, character namespace `character-<id>-<key>`, dropdown персонажа, whale/cheetah ассеты на месте.

## 3. Найденные дефекты (ранжировано)

1. **Трава `_syncEntries` синхронна** — главный источник рывков. Задача 2 из 19.08 не выполнена. Это грасс-файлы, которые сейчас в работе у автора: **не трогать до его команды**.
2. **LRU 256 при окне 3721** — задача 4 из 19.08 не выполнена. Дефолт не зависит от окна, `v01` блок `generation` не хранит. Исправление дешёвое и безопасное.
3. **Dock World/Morph декодирует ring-atlas неверно** (см. §1). Исправление локальное: один sampler на стороне WorldField, Dock его использует.
4. **Grass Density в Dock ≠ effective density** (без Ground Mask). Карта обманывает при настройке травы.
5. **Dock замирает при `simulation=paused`** (cooldown не тикает при `frameDelta = 0`).
6. **Физика: скрытые активные параметры.** `body.mass` (у bird = 4) и `field.drag_k` лежат в скрытых legacy-папках, но умножают инерцию и drag во всех контроллерах. Любой упрощённый фасад обязан явно владеть ими.
7. **Физика: `slope_k` гаснет** — добавка уходит в затухающую инерцию, разгон под горку не накапливается; трение (`friction_k/stick_k`) в Arcade принудительно 0 — параметру «трение» некуда писать.
8. **Мёртвые ключи**: `field.near_h`, `field.arcade.move.cruise_speed/acc_time/dec_time`, `move.move_speed/acc_time/dec_time`, `BIRD_MOTION_DEFAULTS_V01`.
9. **Каталог сохранений**: подпись dropdown для v02 — «03», shortcut — `02` (индекс считается по исходной сортировке).
10. `PHYSICS_FIELD_TASKS.md:112` «Зафиксировать тестами» отмечен выполненным, тестов решателя в репозитории нет (все `*.test.ts` удалены 04.08, приёмка browser-first по `AGENTS.md`).
11. `session-file.cjs:67` подставляет текущее время в `startedAt` при перезаписи — в `session.json` стоит дата перезаписи, а не старта.

## 4. План этапа «зафиксировать матрицу, упростить физику, пресеты персонажей»

Принцип: сначала измеримые фиксы в существующих владельцах, потом фасады, потом
новые режимы. Worker и persistent cache — **не** в этом этапе (см. §6).

### A. Матрица и подкачка (WorldField / карты)

| # | Задача | Файлы-владельцы | Приёмка |
|---|---|---|---|
| A1 | LRU: эффективная ёмкость `max(lru_capacity, 2·ch_size²)`, скользящий hit-rate в мониторе `LRU` | `WorldFieldChunkLru.ts`, `WorldField.ts` (конфигурация LRU и `lruStatus`) | профиль без графики, автополёт 30 с вперёд → разворот → 30 с назад: `hits` растут, `built` на обратном пути ≈ 0, память монитора ≤ 3 МБ при res 8 |
| A2 | Dock World/Morph: честный ring-decode через sampler WorldField | `WorldField.ts` (новый read-only sampler), `DebugMapDock.ts` (world-ветка) | World и Ground совпадают по рамкам LOD после 3–4 пересечений чанков; при отсутствии texture карта показывает «нет atlas», а не плоскость |
| A3 | Dock Grass Density = effective (Density × Ground Mask) | `Grass.ts` (public effective sampler), `DebugMapDock.ts` | карта совпадает с реальными корнями; **после** того как автор закончит грасс-правки |
| A4 | Dock не замирает в `paused`: cooldown по wall-clock | `DebugMapDock.ts` | выключение owner-флага из Quick в паузе убирает панель |
| A5 | Режим `iso`: CSS-3D стек слоёв с зазором, pitch/yaw/gap в config, GPU-карты исключены, pan через обратную матрицу или выключен | `DebugMapDock.ts`, `DebugMapDockGuiMeta.ts`, Quick selector | стек из World/Ground/Grass/Tree Density читается одновременно; стоимость = Overlay |
| A6 | Трава: бюджетная очередь `_syncEntries` (задача 2 из 19.08) | `GrassCameraTileRenderer.ts` | longtask > 50 мс от травы отсутствуют; `grass.update` max ≤ 8 мс. **Только по команде автора** |
| A7 | Сузить fingerprint: вынести `amplitude` из identity данных (она только масштабирует), чтобы ползунок не пересчитывал 3721 чанк | `WorldFieldGenerationKey.ts`, `WorldField.ts` | смена amplitude в TP не даёт `generation N/M` |

### B. Физика героя: «Simple Physics» без нового решателя

| # | Задача | Файлы-владельцы | Приёмка |
|---|---|---|---|
| B1 | Папка `Hero / Simple Physics` (≈10 слайдеров) как фасад над `confHero`: speed → `cruise.max_speed` (+`base_speed = k·max`), accel → `cruise.acc/dec_time`, jump → `jump.jump_1_h/jump_up_t`, double jump → `jump_2_h`, boost → `boost.speed_mul/active_t`, gravity → `field.gravity`, drag → `field.drag_k` + `arcade.surface.flow_drag_k` + `arcade.move.inertia_t` при `body.mass = 1`, slope → `arcade.surface.slope_k`, magnet → `arcade.layer.hold_k/hold_t` + `surface.pass_through_k/soft_depth` | `HeroMotionGui.ts` (новая папка), `HeroMotionGuiMeta.ts`, `HeroMotionConfig.ts` (только нормализация mass) | каждый слайдер меняет движение сразу, Project Save сохраняет, старые папки под `Advanced` читают те же значения |
| B2 | Трение и касательная гравитация в `ArcadeFlowResponse` до capture-гейта (задача №3 `PHYSICS_FIELD_TASKS.md`), чтобы «friction» и «slope» работали и в `JUMP_ONLY/GLIDE` (гепард) | `Physics/ArcadeFlowResponse.ts` | чек-лист `PHYSICS_FIELD_TASKS.md:128-142` x1/x10 на подъёме/спуске/перегибе, без проникновений |
| B3 | Накопление уклона: вклад `slope_k` в целевую скорость, а не в затухающую инерцию | `ArcadeFlowResponse.ts`, `HeroMotion.ts:2998-3003` | разгон под горку накапливается и гасится трением, не `inertia_t` |
| B4 | Двусторонний магнит: признак «у поверхности» отдельно от `boundaryK > 0`, проход сквозь плоскость сохраняет прыжок/double jump (задача №6) | `ArcadeFlowResponse.ts`, `HeroMotion.ts` | герой проходит сквозь поверхность и притягивается назад; прыжок доступен у поверхности с обеих сторон |
| B5 | Чистка: удалить мёртвые ключи (§3 п. 8) через миграцию в `applyHeroMotionConfig`; `NEAR_FIELD` оставить как legacy до решения автора | `HeroMotionConfig.ts` | старые save грузятся без warning-ов, кроме отброшенных ключей |

### C. Пресеты персонажей

Предлагаемая раскладка каталога (нумерация shortcut считается каталогом):

| Shortcut | Файл | Роль | Состояние (после 22.10) |
|---|---|---|---|
| 00 | `v01.json` | Bird, полный мир — рабочий пресет автора | **не трогать** (трава в работе) |
| 01 | `v02.json` | Cheetah · Character Studio | **сделано**: мир выключен, `JUMP_ONLY`, полный `character-cheetah-*` |
| 02 | `v03.json` | Whale · Character Studio | **сделано**: бывший v02, wind/world_map/scatter off |
| — | `archive/v00.json` | старый bird | **в архиве** по решению автора 22.10 |
| 03 | `v04.json` | Character Transition · bird ↔ whale ↔ cheetah | создать после фиксации трёх персонажей; пресет среды для анимации смены |

| # | Задача | Приёмка |
|---|---|---|
| C1 | v02: мир выключен (патчи из `AGENTS.md` карты storage-ключей), minimal morph | 60 fps, в сцене только поверхность и кит, Quick/TP без мира |
| C2 | v03 cheetah по тому же шаблону | гепард бежит по поверхности, прыжок/двойной прыжок |
| C3 | Исправить подпись dropdown «03» для shortcut `02` | номера совпадают |
| C4 | v04 transition: контракт смены персонажа без reload (`applyProjectSaveCharacter`) + окружение; сама анимация перехода — отдельная задача после фиксации трёх персонажей | переключение bird→whale→cheetah без перезагрузки и без потери namespace |

### D. Инструменты сессии

| # | Задача | Приёмка |
|---|---|---|
| D1 | Dev Control: перезапустить из этой сессии (`npm run dev:control` во вкладке Terminal), чтобы консоль была здесь, а не в чужом scratchpad — **по команде автора**, так как это рестарт target | `session.json` обновлён, сборка `ok`, вкладка видна в панели |
| D2 | Лента сборки: вкладка «Dev Control · сборка app» (tail лога через jq) — уже открыта | автор видит пересборки без второй консоли |
| D3 | `session-file.cjs:67`: не подменять `startedAt` при перезаписи | дата в файле = дата старта |

## 4.1 Выполнено в этой сессии (22.10, ночь)

Итоги A1/A2/A4, B1, C1–C5 перенесены в правила 22.10: `CHUNK_SYSTEM.md` (§In-memory LRU,
§Метрики, §Этап 4.2), `DEBUG_MAP_DOCK.md` (§CPU и GPU, §Пространство/стоимость),
`PROJECT_RULES.ru.md` (character/каталог, Simple Physics), пакет tp-menu
(`PRESET_TRANSITION_RULES.ru.md` §5). Ниже — рабочие замеры, оставлены до закрытия этапа.

**A1 — сделано, проверено в браузере.** `resolveWorldFieldLruCapacity` /
`resolveWorldFieldLruByteCapacity` в `WorldFieldGenerationConfig.ts`; WorldField
вызывает один `_configureChunkLru`; монитор `LRU` показывает `entries/capacity` и
скользящий hit-rate (последние 256 lookup, `WorldFieldChunkLru.recentHitRate`).
Семантика: `lru_capacity` — нижняя граница, эффективная ≥ `2·ch_size²`; `0` по-прежнему
выключает кэш; при авто-поднятии ёмкости действует потолок 64 МиБ, если пользователь
не задал `lru_capacity_bytes`. Профиль `tmp/agent-profiles/claude-lru-return-20261022.json`
(ch_size 61, generation по умолчанию, только MorphMesh + герой, автополёт):

| Шаг | Результат |
|---|---|
| старт, первое окно | `61/7442 chunks · hit 0 / miss 3782` (первичное заполнение — норма) |
| автополёт вперёд ~80 с, canonical z ≈ 190 | `2745/7442 chunks / 889 КБ · evict 0` |
| `Move Hero to start` (телепорт назад) | **built 0, reused 3721 из 3721, hits +2702, misses +0, hit-rate 100 %**, память 1.7 МБ, окно готово за 5.1 с |

До правки тот же возврат пересчитывал бы всё, что дальше ~4 рядов (замер 19.08: hit 0 / miss 3526).

**A2 — сделано, проверено численно.** Новый `WorldField.sampleSurfaceTextureNormalizedAtField`
декодирует tiled ring через atlas-владельца (`sampleLocalHeightBilinear`, `safeAmplitude`),
Dock World/Morph использует его вместо линейного чтения `image.data`. Проверка на
1600 точках внутри окна при ring offset (31, 8): новый декодер против CPU-высот —
средняя ошибка 0.0002, максимум 0.002 (8-битная квантизация); старый линейный —
средняя 0.15, максимум 0.61.

**A4 — сделано, в `paused` не проверено.** `DebugMapDock.update` уменьшает cooldown по
большему из simulation delta и wall-clock delta (`_lastUpdateWallAt`, cap 1 с), поэтому
карты и их доступность обновляются и при `frameDelta = 0`. Сборка `ok`; сценарий
Map Editor `simulation=paused` в браузере не прогонялся.

**C1 — сделано, проверено.** `saves/v02.json`: `world_wind_config.enabled=false` +
`visualization.enabled=false`, `world_map_config.enabled=false`,
`morphMesh_config.environment.scatter.enabled=false` (diff — 3 строки). Выбор shortcut `02`
в живой сцене без reload: `_activeProfile = whale`, `worldWind.enabled=false`,
`_worldMap.enabled=false`, `morph_mesh.scatter=false`, окно мира `ready`. Трава, небо,
острова, облака, Dock в v02 были выключены и раньше.

**B1 — сделано, проверено в браузере (22.10, вторая сессия).** Папка
`Hero / Simple Physics (Простая физика)` стоит перед `Abilities`; новый builder
`Components/Hero/HeroSimplePhysicsGui.ts` (шов по размеру: `HeroMotionGui.ts` уже
~1980 строк), подписи и `ⓘ` — `HERO_SIMPLE_PHYSICS_INFO` в `HeroMotionGuiMeta.ts`,
`HeroMotionConfig.ts` не тронут (нормализация mass уже есть). Нового решателя и
второго config нет: каждый ползунок — reference-binding того же объекта `confHero`,
что и канонический input (`linkTweakpaneNumberReference`, ↗ ведёт в Advanced),
вторичные ключи пересчитываются от code defaults при каждом изменении, затем
`heroMotion.refresh(true)` и pane-refresh старых папок на `ev.last`. Карта:

| Ползунок | Главный ключ | Вторичные ключи |
|---|---|---|
| speed | `motion.cruise.max_speed` | `base_speed = 0.529·max` |
| accel | `motion.cruise.acc_time` | `dec_time = 1.5·acc` |
| jump | `jump.jump_1_h` | `jump_up_t = 0.22·√(h/0.9)` |
| double_jump | `jump.jump_2_h` | — |
| boost / boost_t | `boost.speed_mul` / `boost.active_t` | — |
| gravity | `field.gravity` | — |
| drag | `arcade.surface.flow_drag_k` | `field.drag_k = 1.6·drag`, `arcade.move.inertia_t = 0.864/(1+4·drag)`, `body.mass = 1` |
| slope | `arcade.surface.slope_k` | — |
| magnet | `arcade.layer.hold_k` | `hold_t = 0.24·√(0.42/k)`, `pass_through_k = 0.3·(1−k/0.42)⁺`, `soft_depth = 0.15·(1−k/0.42)⁺` |
| mass | `body.mass` (показ скрытого legacy, ↗) | — |

Проверка на `tmp/agent-profiles/claude-simple-physics.json` (MorphMesh + bird
POWERED_FLIGHT, автополёт): ввод через реальный UI `speed 2.952→1.5` опустил HUD
speed 2.69→1.20, `base_speed` в Cruise Speed обновился до 0.794; `drag 0.5` дал
`drag_k 0.8`, `inertia_t 0.288`, `mass 4→1` во всех папках; `magnet 0.2` —
`hold_t 0.348`, `pass_through 0.157`, `soft_depth 0.079`; `jump 2` — `jump_up_t 0.328`.
`Sun-Flay-character-bird-confHero` содержит те же значения; reload в обычном
режиме (без `agent_profile`) их сохраняет. Все 11 полей имеют Field Help и русскую
подпись, `↺` сбрасывает только поля фасада, `?tweakpaneAudit=1` без записей по
Simple Physics (всего 143 старых gap-а по панели, было 144).

Два побочных наблюдения, не исправлены: (1) пакет tp-menu читает ключ Field Help из
`textContent` подписи, поэтому любая reference-строка с ↗ (`takeoff_h↗`,
`start_speed↗`, `land_h↗`, `align_h↗` …) остаётся без help — фасад обходит это
отложенным монтированием ссылок (`queueMicrotask` после flush Field Help), общий
фикс нужен в `readTweakpaneLabel`/`addConfigFieldHelpFromDescriptions` пакета;
(2) профильный старт стирает `versionName` namespace, поэтому первый обычный старт
после `?agent_profile` пересеивает каталог — это штатно по `AGENTS.md`, но reload-
приёмку надо делать только внутри одного режима.

**C2 + перекладка каталога — сделано по команде автора (22.10, ночь).** `v00.json` →
`saves/archive/v00.json`; кит `v02.json` → `v03.json`; новый `v02.json` = гепард:
копия стенда кита с `character_skin: "cheetah"` и полным namespace
`character-cheetah-*` (8 ключей), который получен каноническим dropdown-путём
`setCharacter('cheetah')` на чистом bird-namespace (профиль
`tmp/agent-profiles/claude-cheetah-seed-20261022.json`), а не ручной склейкой.
Каталог теперь: `00 = v01` птица (default), `01 = v02` гепард, `02 = v03` кит.
Проверка в браузере после фикса C5: shortcut `01` → `cheetah`, `air_capability =
JUMP_ONLY`, gravity 3.8, mass 5.2, `motion.control.mode = CAMERA_LEVEL`,
`character_skin = cheetah` и 8 cheetah-ключей в storage, wind/map/scatter/grass off,
окно мира `ready`.

**C5 — найден и исправлен дефект live Project Save при смене персонажа
(пакет `../packages/tp-menu`).** Симптом: выбор save с другим `character_skin`
переключал модель, но через ~70 мс storage откатывался к исходному персонажу
(лог `localStorage.setItem`: запись `whale` + ключи → удаление ключей → `bird`).
Причина: `ProjectPresetTransition._commit` вызывал `host.commitSnapshot` вне
suppression section; host-hook `onLiveProjectSaveCommitted → applyProjectSaveCharacter`
перестраивает GUI персонажа, Tweakpane эмитит `change`, `BaseApp._onPresetGuiChange`
→ `notifyManualEdit()` при `state = committing` → `manualEditPolicy = accept-current`
коммитит **исходный** snapshot поверх только что записанного. Фикс: `commitSnapshot`
обёрнут в `_withProgrammaticChangesSuppressed` (`src/transitions/ProjectPresetTransition.ts`),
правило добавлено в `docs/PRESET_TRANSITION_RULES.ru.md` §5. Это объясняет старую
запись чекпоинта «зависание v02 / bird-only Material».

Побочное наблюдение (не дефект кода, но ловушка проверки): служебные ключи
`__project_save_working_slots_v1__` / `__project_save_active_slot_v1__` переживают
reset агентского профиля, поэтому после профиля старая «рабочая копия» слота может
подменять физический save. Для чистой проверки каталога их нужно удалить.

**Этап 1 плана 4.2 — каналы чанка (матрица слоёв) — сделано, проверено в браузере
(22.10, вечер, третья сессия).** `WorldFieldChunk` = `channels[]` (`height`,
`ground_mask`, `grass_density` raw, `tree_density` raw) над одной cell; чистое ядро
`WorldFieldChunkChannels.ts` (рецепт, ключ, layouts, resumable sampler, точечная
аналитика) без three/DOM/owners; `WorldFieldChunkBuildJob` считает все каналы одним
проходом; fingerprint `chunk-channels-v2|…|mask=…|grass=…|tree=…`; рецепты
grass/tree подключает `Sun-FlayApp.setChunkChannelRecipeSource` (closure над owner
config), ground mask — уже существующий `setGroundHeightMaskConfig`. Переведены
Scatter (`sampleGroundMask` → канал) и Trees (адаптер + опциональный
`sampleTreeDensityRawAtField` порта; `TreeDensityField` → pure
`sampleTreeDensityRaw`/`shapeTreeDensity`). Grass, Roses, Water, Wind, Dock и
authored/Map пути — на старых sampler-ах. Монитор `channels (каналы)` в
Background Generation. Полная таблица приёмки — `CHUNK_SYSTEM.md` §«Каналы чанка»:
швы 0 на всех каналах (7320 пар), нормали на шве = внутренние рёбра, узлы vs
owner-sampler-ы ≤1e-7, 4.60 MB на окно 61×61 (1296 B/чанк), live-apply queue step
max 3.6 мс, возврат к старту built 0 / reused 3721 / hit-rate 100 %. Побочный
вывод: per-point sampler-ов biome/seed не существует (biome глобален, seeds —
в placement-хэшах), канал для них не нужен. Цена одного fingerprint: любой ползунок
Terrain Alpha или density seed/scale честно пересчитывает окно (~3 с);
coverage/softness — нет (shaping на чтении). Между узлами bilinear-маска
отклоняется от прежней mask(interp(height)) до 0.37 у iso-линии cutoff (среднее
0.012) — sub-cell сдвиг границ в Scatter/Trees, задокументировано; откат владельца
на старый reader — одна строка в его порту. Не проверено: физический `v01`
(сборка падала на незавершённых грасс-правках автора) и визуал Scatter/Trees с
ассетами. Профиль: `tmp/agent-profiles/claude-chunk-channels-20261022.json`.
Шаги 2 (Worker) и 3 (IndexedDB) ждут «да» автора.

**Этап 2 плана 4.2 — Worker — сделано, проверено в браузере (22.10, ночь).**
Ядро каналов исполняется в одном Web Worker (`WorldFieldChunkWorker.ts`, бандл
`projects/sun-fly/sun-fly.worldfield-chunk-worker.js` ≈ 52 KB без three);
`WorldFieldChunkWorkerPool.ts` — пачки/in-flight/drain/fallback; очередь 4.1
раздаёт `createJobSpec` и принимает transferable буферы в том же scheduler-step,
sampler на main thread не вызывается; `WorldField` — единственный publication
owner. Config `generation.worker_enabled` (default on) и `worker_inflight_chunks`
(256); монитор `worker`. `heightField.ts` разделён: three-free
`heightFieldKernel.ts`. `createWorldFieldChunkWorker.js` (+`.d.ts`) — из-за
`import.meta` в TS 4.5; `chunkFilename: projects/sun-fly/[name].js` в обоих
webpack-конфигах, так как `assets_gen/**` не деплоится. Приёмка (таблица в
`CHUNK_SYSTEM.md` §«Этап 4.2 — Worker»): 100 чанков × 4 канала бит-в-бит равны
main-thread пути; full regen queue step p95 0.1 / max 2.0 мс (main thread: p95
3.4 / max 3.8); longtask 0; fallback после симулированного краха доделал окно на
main thread; teleport при 256 in-flight → 256 detached в LRU, без ошибок.
Оговорка: часть замеров прошла при load 24/8 ядер и скрытой панели — цифры
worker batch/rtt там недостоверны, повторить на свободной машине. Пользователь
закоммитил промежуточное состояние (bb6d80cb) до финального three-free фикса
worker-файлов; актуальные `WorldFieldChunkWorker*.ts`, `WorldFieldGenerationQueue.ts`
— в рабочем дереве. Шаг 3 (IndexedDB) ждёт «да».

**Этап 3 плана 4.2 — IndexedDB под LRU — сделано, проверено в браузере (23–24.10).**
Opt-in owner `WorldFieldChunkPersistentCache.ts` (`generation.persistent_cache
{ enabled, max_bytes }`, по умолчанию off — owner не создаётся, соединения нет);
путь загрузки LRU miss → lookup базы пачкой → при промахе worker; построенные
чанки пишутся пачками по 128 вне кадра; бюджет вытесняет по `touched`; база не
источник правды. Приёмка (таблица в `CHUNK_SYSTEM.md` §«Этап 3»): Off — 0 вызовов
`indexedDB.open`, базы нет; полёт → разворот — built 0 из LRU; reload → тот же
маршрут — hit 4795 / miss 0, hit-rate 100 %; после фикса холодного старта
(очередь ждёт открытия базы, а не строит мимо неё) — builtTotal 0, worker не
задействован, longtask 0; бюджет 4 MB сведён с 11 MB, учёт байт точный. Найдено и
исправлено на приёмке: 256 лишних build на старте, пока база открывалась.
Приёмка заняла три попытки из-за Dev Control, запущенного не из папки Sun-Fly
(ControlMap, Portfolio); 24.10 его поднял главный сеанс.

**Интеграционная проверка на физическом v01 (25.10) — функциональная часть сделана.**
Чистый storage-namespace, v01 засеян каталогом (`saveSel = v01`). В v01 Scatter и
Trees выключены, поэтому каналы в этом сохранении никто не читает; для проверки
они включались только в памяти вкладки. Trees на всём окне: собственная плотность
через канал — 945 = 945 деревьев; с маской `multiply` 3 % деревьев у границы маски
меняются местами симметрично (7/7 из 463). Scatter: 2.3 % (23/20 из 1870), высоты
бит-в-бит. С ассетами: 51 дерево (18 видов), 806 scatter instances, ошибок нет.
Ядро на v01 (layered terrain): 0.13 мс/чанк, окно ≈ 0.5 с CPU. На v01 grass/tree
density каналы считаются без потребителя (половина памяти окна). Замеры времени
worker не повторены: панель встроенного браузера скрыта, главный поток в ней
насыщен (задача ждёт 0.5–4.3 с), что и объясняет прежние rtt в секунды и 26 с
первой публикации. Нужен прогон при видимой панели. Вкладка агента переведена в
Dev Reload `LOCKED` (только её sessionStorage), чтобы чужие пересборки не
перезагружали замер.

**Замеры worker на v01 при видимой панели (25.10) — сделано.** Холодный старт:
данные через 7.1 с от загрузки страницы, шаг генерации max 0.9 мс. Полная
регенерация окна (teleport): worker on — данные 1.3–1.4 с, шаг max 0.7 мс; worker
off — 1.55–1.64 с, шаг 3.1–4.1 мс каждый кадр. Long tasks от генерации нет; texture-
фаза ~3 с одинакова в обоих режимах. Таблица — `CHUNK_SYSTEM.md` §«Этап 4.2 —
Worker». Критерии шага 2 подтверждены на реальном сохранении.

**Ключ атласа и разбор холодного старта v01 (26.10).** Атлас высот получил
собственный height-only ключ (коммит c9b100d4): правка mask/density больше не
перезаливает текстуру (0 байт вместо полной фазы 3721 тайлов), amplitude —
перезаливает. Холодный старт v01 по Resource/LoAF Timing (размеры точные, время
приблизительное — панель была скрыта):

| Фаза | Время от навигации | Что внутри |
|---|---|---|
| Бандл | 0.14–0.49 с | dev `sun-fly.js`: 2.7 MB по сети, 13.9 MB JS после распаковки |
| Исполнение бандла + конструктор `SunFlyApp` | ~0.5–4.1 с | JS-eval, создание владельцев и TP-меню; первые ассеты запрошены в 2.27 с, first paint 3.36 с |
| Модель птицы | 2.27–4.87 с, затем LoAF 1.37 с в 4.7 с | `scene.gltf` 6.7 MB JSON, `scene.bin` 24 MB, 11 PNG 13.8 MB (четыре по 3–5 MB), HDR 1.8 MB; decode и загрузка в GPU — `onImageLoad` |
| Генерация мира | старт 4.4 с, данные 7.1 с (видимая панель) | конкурирует с decode модели; без конкуренции то же окно — 1.3 с |

Вывод: из ~7 с генерация мира — около 1 с собственной работы; остальное — исполнение
большого бандла с построением GUI и модель героя (~50 MB ассетов). Рычаги по
убыванию: сжатие ассетов героя (KTX2/Basis для текстур, meshopt/Draco и `.glb`
вместо 6.7 MB JSON), затем точные `performance.mark` в инициализации, чтобы
разделить исполнение бандла и конструктор/TP-меню. IndexedDB для моделей не нужен:
их уже кэширует Service Worker/HTTP-кэш (повторная загрузка с диска — миллисекунды),
дорого не скачивание, а разбор и загрузка в GPU.

**A6 — сделано, проверено в браузере (22.10, сессия травы).** Три шага по порядку,
владельцы: `Components/Grass/GrassCameraTileRenderer.ts` (переписан),
`shaders/grass/vertex.glsl` (hash-путь наземных tiles, per-root LOD), `GrassBladeMaterial.ts`
(GLSL3-префиксы, имена атрибутов), `GrassDensityField.ts` (плотная сетка вместо
строковых ключей), `GrassLodHandoff.ts` (удалён per-tile morph), `Grass.ts` /
`IslandGrassRenderer.ts` (`glslVersion: GLSL3`, мониторы), `GrassGuiMeta.ts` (мониторы).
Незакоммиченные правки пользователя (16.10: Blade Ramp, count coverage, `uOuterEdgeInset`)
и сессии стиля (rest bend, fresnel/overshoot в fragment) сохранены. Контракт — п. 6, 7,
47–50 `GRASS_ROOT_DISTRIBUTION_RULES.md`.

1. *Вложенные полосы без пересборки.* Буфер tile держит candidate prefix полосы, в
   которую он войдёт через 1 тайл (prefetch по min root radius), видимая полоса меняет
   только joints-шаблон (index/position/uv без dispose) и `instanceCount` = принятые
   корни с `candidateIndex < count(полосы)`. Per-tile `uGroundLodMorph` удалён: рост и
   alpha — одно per-root покрытие в штуках от локального радиуса, `lodCloneOrigin`
   стал индексом корня-источника. Именно per-tile morph перенормировывал birth при
   смене полосы и давал остаточные скачки 16.10.
2. *Hash-атрибуты.* На инстанс: `candidateIndex` Uint16 + `lodCloneOrigin` Uint16 +
   `rootDensity` Uint8 (5 байт вместо 53). Позиция/ориентация/stretch/rank — в
   `vertex.glsl` из `(uGrassTileChunk, candidateIndex)`: `hashTileSeed` + `mulberry32`
   на uint32, R2/jitter в Q32 fixed point. Шейдер переведён на GLSL ES 3.00.
   Проверка readPixels-тестом в той же вкладке: 16 760 корней на 5 чанках (включая
   отрицательные и 1023/−2048) — позиции и seed совпадают с JS бит-в-бит (maxAbs = 0).
3. *Очередь.* Планирование синхронно (пересечение клетки + покадровая оценка полос),
   исполнение в `update()` с бюджетом 4 мс, near → mid → far, устаревшие задачи
   отбрасываются по ключу, перед задачей — оценка стоимости по EMA мс/кандидат.
   Density/Ground Mask выбираются только для новых индексов. Мониторы
   `sync_pending`, `sync_max_ms`, `sync_last_ms`, `sync_tasks`, `sync_dropped`,
   `prefetch_instances`, `sync_plan/queue/other_max_ms`.

Приёмка (профиль `tmp/agent-profiles/claude-grass-gpu-hash.json`: MorphMesh + трава
ch_size 31 / 3352·1473·314 / density map / ground mask multiply как в v01 + герой с
автополётом, animation и interaction pulse выключены, остальное off; browser pane
800×600, `forceRaf=1`):

| Замер | Было (19.08 / 16.10) | Стало |
|---|---|---|
| `_syncEntries`/renderer update на пересечении клетки | 256 мс средн., 677 мс макс. | renderer update p50 0.7 / p95 4.0 / **max 5.2 мс** (41 с, 24 пересечения); `grass.update` max 5.6 мс |
| longtask > 50 мс от травы за 30 с полёта | 20 задач > 100 мс | **0** (отдельный прогон 52 с — 0 longtask вообще; в прогоне 41 с семь longtask на 17–19 с от загрузки при обёрнутом `grass.update` ≤ 5.6 мс — не трава) |
| Скачки покрытия травинок на 12.5/22.5 м (CPU-реплика vertex.glsl через хук `renderer.update`, per-root Δcoverage > 0.5 за кадр) | 559/с → 27/с (16.10) | **0** за 221 с, 128 пересечений, 2570 смен полос тайлов; maxΔ 0.32 (Vertical LOD при замедленных репликой кадрах) |
| Хэш GPU ↔ JS | — | 16 760 / 16 760 корней бит-в-бит |
| EnergyFlow (профиль `…-energy.json`, 30 с) | — | 36 кластеров с целью: все 36 handle лежат в принятом буфере своего tile и в рисуемом prefix, `resolveEnergyTarget` 36/36, позиция = хэш-корень (Δ < 1e-6) |
| Старт (первый кадр, холодный JIT + density-окно 1089 чанков) | синхронная сборка всего окна | худший кадр 96 мс (план 94.5), далее окно заполняется ≈ 2.5 с по 3–4 мс/кадр |
| Память на инстанс | 53 Б, 8 буферов | 5 Б, 3 буфера; prefetch ≈ 60 k принятых корней сверх видимых полос |

Скриншоты (scratchpad сессии): `grass-A-before-prod-wave34-v01.jpg` — soul-mine.web.app
(wave 3.4 + правки 16.10, полная сцена v01), `grass-B-after-dev-gpu-hash.jpg` — dev на
профиле, та же стартовая камера героя. Честное «до» на том же профиле получить нельзя:
старый рендерер не собирается рядом (git не трогали), прод не принимает `agent_profile`.

Не сделано / наблюдения: (1) при сборке в дереве лежат 2 чужие TS-ошибки
`WorldField/WorldFieldChunkChannels.ts` (untracked, другая сессия) — бандл при этом
эмитится, страница `LOCKED`; (2) `_densityField.syncWindow` на старте и на смене
density-параметров по-прежнему синхронен (9 мс тёплый / ~90 мс холодный);
(3) Island Surface path не проверялся (острова в профиле off; его атрибуты не менялись,
только `glslVersion`).

**Облака (22.10, день) — чёрный экран найден и исправлен.** Симптом автора: при
включении облаков в v01 под любым углом весь экран чёрный, без experimental — виден
только фон без облаков. Причина 1: `CloudScreenPass.inlineMarchWorldPartials` подставлял
`partials/perlin3d.glsl`, в котором `permute`/`taylorInvSqrt` закомментированы (их дают
владельцы через `MorphMesh/header.glsl`); вариант с `CLOUD_ISLANDS` (volume appearance +
state field, т.е. дефолт v01) не компилировался: `VALIDATE_STATUS false`, fullscreen
quad рисовал чёрное (цель очищается clearAlpha = 1, `uHasCloud = 1`). Дефект с коммита
`07990075` «claude 2.1» (04.08), где появился analytic fallback высоты; wave 3.1 лишь
вынесла шейдеры в файлы без изменений. Зависимость от угла: марш идёт только когда AABB
Upper/Island попадает во frustum, иначе `uHasCloud = 0` и сцена видна (плюс 150 мс
задержки выключения). Фикс: две helper-
функции инжектируются перед партиалом (`CloudScreenPass.ts`, 9 строк). Причина 2: в
`v01.json` `screen_clouds_enabled = false` — Quick-режим облаков «sky»: screen-pass рисует
небо/aurora, но марш облаков выключен; нужно переключить Quick `CLD` в «clouds» (или
`CloudField → clouds`). Проверка на профиле `tmp/agent-profiles/claude-clouds-black-20261022.json`:
оба варианта (`VolumeAppearanceStateFieldMarch`, `StableMarch`) компилируются, `gl.getError() = 0`,
облака видны вверх/вниз/горизонт, без experimental — стабильная формула тоже рисует.
Без screen-pass (`screen_enabled = false`) облаков нет by design: chunk representation —
не визуальный слой. Трава и остальные системы не тронуты.

## 5. Статус ночной работы

Сделано без вопросов (не касается грасс-файлов, v01 и ядра поверхности/физики): A1, A2,
A4, C1. Не сделано: **C3** (подпись dropdown живёт в `../packages/tp-menu/src/settings/ProjectSaveCatalog.ts:261`
— у пакета свои правила, сначала читать его `RULES.ru.md`), **A3** (ждёт окончания
грасс-правок автора).

Жду решения автора: D1 (рестарт Dev Control здесь), судьба v00 (archive), порядок
B2–B4 (касаются `ArcadeFlowResponse` — ядро контакта), A6 (трава), создание `v03`
cheetah / `v04` transition (новые файлы в `saves/` — только по явной просьбе).

Ничего не закоммичено: все изменения в рабочем дереве рядом с грасс-правками автора
(`WorldFieldGenerationConfig.ts`, `WorldFieldChunkLru.ts`, `WorldField.ts`,
`DebugMapDock.ts`, `saves/v02.json`, этот документ, профиль
`tmp/agent-profiles/claude-lru-return-20261022.json`).

## 6. Чего в этом этапе не делаем и почему

- **Worker 4.2** — генерация высот укладывается в бюджет; воркер не ускорит GPU-upload и UI. Переносить имеет смысл только измеренно дорогие pure-kernels (трава root-бакеты, scatter), и только после A6.
- **Persistent cache (IndexedDB)** — вводить при доказанной выгоде повторных сессий; при LRU, покрывающем 2 окна, обратный путь уже бесплатен.
- **XYZ-матрица поверхности и космос** — контракт в `CHUNK_SYSTEM.md` «Проектируемый контракт XYZ-чанков»; старт после фиксации физики и пресетов.
- **Рендер-текстурные частицы и фракталы** — следующий этап после «Карта 2.0» и Domain-слоя (см. память штаба 2026-08-17).
