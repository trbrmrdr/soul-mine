# SunFly: стартовые правила проекта

Этот файл нужен как короткая точка входа в `src/projects/sun_fly`.
Он не заменяет профильные документы, а показывает, где лежит рабочая архитектура.

## С чего начинать новый контекст

1. Прочитать корневой `RULES.txt`.
2. Прочитать этот файл.
3. Прочитать `GAME_VISION.ru.md` перед задачей, меняющей gameplay, мир, прогрессию,
   художественное направление или публичную презентацию: это каноническая продуктовая
   цель SunFly, и техническая задача не должна незаметно менять её.
4. `GAME_VISION_DRAFTS/` не читать автоматически: это непринятые пожелания и варианты,
   а не правила. Открывать только конкретный черновик, относящийся к задаче пользователя.
5. Для задач TP-меню прочитать `RULES.ru.md` пакета `@soulmine/tp-menu` и профильный
   документ из его `docs/`; затем открыть только документы затрагиваемой системы.
   Пакет лежит рядом с проектом (`../packages/tp-menu`), а не внутри него, и имеет
   собственные правила — корневые правила Sun-Fly на него не распространяются.
6. Если задача меняет архитектуру системы, обновить её профильный md.
7. Создавать work log рядом с системой только когда без него действительно теряется состояние задачи; после завершения переносить в правила лишь устойчивый итог.
8. Dev target id проекта — `sun-fly`; URL и runtime-поля брать из effective Dev Control manifest. Всеми процессами и пересборкой владеет пользователь, агент только подключается к уже запущенной странице по `AGENTS.md`.

## Главная структура

- `Sun-FlayApp.ts` - сборка сцены, подключение героя, мира, травы, частиц, деревьев, эффектов и debug.
- `options.ts` / `config.ts` - настройки проекта, сохранения и стартовые значения.
- `AssetLoader_sf.ts` - загрузка ассетов SunFly.
- `Components/Hero` - герой, движение, камера, анимации и профили персонажей.
- `Components/WorldField` - единый слой земли и chunk-data.
- `Components/MorphMesh` - визуальная поверхность мира.
- `Components/IslandField` - opt-in sparse XYZ owner закрытых летающих островов.
- `Components/Grass`, `Particle.ts`, `Components/Three` - локальные визуальные слои поверх общего поля.
- `Components/EnergyFlow` - opt-in CPU-owner логических энергетических скоплений между contact Hero, canonical roots Grass и будущим единым GPU-представлением.
- `Components/WorldVisualLab` - экспериментальные визуальные слои мира.
- `Components/WorldMap` - read-only 3D-проекция production world-layer/actor snapshots.
- `Labs/WorldMapLab` - лаборатория сборки Morph/Grass/Trees/Hero в общей карте.
- `Physics` - полевой контракт, near-field response и debug поля.
- `Effects` - постпроцессинг проекта.

## Основные документы

- `GAME_VISION.ru.md` - обязательное продуктовое видение: авторское желание, обещание
  игроку, core loop, вертикальный путь мира, визуальный язык, этапы прототипа и границы
  будущих идей.
- `CHUNK_SYSTEM.md` - текущая XZ chunk-архитектура, surface texture и проектируемый
  контракт мировой XYZ-residency для объёмных владельцев.
- `Components/WorldField/WORLD_LAYER_RUNTIME_RULES.ru.md` - реализованный read-only
  `WorldLayerSnapshot`, обратимый `ChunkPresenceLifecycle`, связь с debug/map и
  обязательная классификация owners без фиктивных XYZ-чанков.
- `Components/WorldMap/WORLD_MAP_RULES.ru.md` - источники, budgets и camera/input
  контракт первой World Map без второго runtime.
- `Components/MorphMesh/MORPH_ENVIRONMENT.md` - opt-in окружение MorphMesh: рельеф, материал, ветер, солнце и лицензия SeedThree.
- `Components/CloudField/CLOUD_FIELD_RULES.md` - stable/experimental CloudField, общая палитра, SkyTime, solar debug, Island underside по WorldField mask и opt-in IslandField flow в существующем GPU State Field.
- `Components/IslandField/ISLAND_FIELD_RULES.md` - отдельный experimental IslandField: stable XYZ identity, Production-Focus (Hero) residency Near/Mid/Far/Preload, camera-frustum visibility и zero-cost Off.
- `DEBUG_MAP_DOCK.md` - единый стек/вкладки карт в левом нижнем углу; новые карты не создают собственные перекрывающиеся overlay.
- `MOVEMENT_RULES.md` - главный контракт движения пространства, героя и слоёв среды.
- `../../base/input/INPUT_CONTROLS_RULES.ru.md` - общий контракт Keyboard/Touch/XR router, единого игрового HUD и переиспользуемого touch-интерфейса.
- `PHYSICS_FIELD_ARCHITECTURE.md` - поле, near-field response, debug/render поля.
- `PHYSICS_FIELD_TASKS.md` - живой чеклист physics/debug задач.
- `GRASS_TRAIL_RULES.md` - contact producer, trail/history, timings, bend и seed-контракт травы.
- `Components/Grass/GRASS_ROOT_DISTRIBUTION_RULES.md` - production roots, Density/Ground masks, LOD и streaming.
- `Components/Grass/GRASS_RENDER_EFFECTS_RULES.md` - Blade Renderer, Outline, Grass Wind и порядок цветовых надстроек.
- `WORLD_VISUAL_LAB_RULES.md` - короткие правила экспериментального visual lab.
- `WORLD_VISUAL_LAB_README.md` - прогресс visual lab и текущие проверки.
- `../../../../packages/tp-menu/RULES.ru.md` - общий контракт TP-меню; Tweakpane в нём обозначает внешнюю библиотеку.
- `../../../../packages/tp-menu/docs/GUI_META_RULES.ru.md` - общая схема `Config + GuiMeta`, Folder/Section, Info/debug/reset.
- `../../../../packages/tp-menu/docs/UI_STATE_RULES.ru.md` - единый browser-local UI state TP-меню, stable keys, numeric overrides и миграции.
- `SUNFLY_QUICK_CONTROLS_RULES.md` - opt-in контракт нижнего Quick Control и переходов к каноническим настройкам TP-меню; TwinPeek здесь только legacy alias.
- `Components/HeroSpirit/HERO_SPIRIT_RULES.ru.md` - два режима Spirit, surface sampling, Coat/Peel/Trail, цвет материала и performance-инварианты.
- `Components/EnergyFlow/ENERGY_FLOW_RULES.ru.md` - state machine энергии, chunk-stable identity, порты Grass/Hero, canonical timing ownership и sparse debug budget.
- `LAB_RUNTIME.md` - обязательный главный контракт и канонический prompt создания лабораторий: `BaseApp`, composition production-объектов, storage isolation, capability-варианты debug/chunks, zero/no-op границы и visible build version.
- `../../../../packages/tp-menu/docs/PROJECT_SAVE_RULES.ru.md` - общий каталог вариантов, portable snapshot, namespace isolation и Project JSON transaction.
- `../../../../packages/tp-menu/docs/PRESET_TRANSITION_RULES.ru.md` - optional live-переход Project Save и capability coverage до мутации.
- `../../base/settings/bridge/README.ru.md` - opt-in Browser ↔ Unreal config bridge, authoritative draft/ack и ручной session handoff первого среза.
- `Components/Hero/HeroCamera.ru.md` - текущая модель камеры героя.
- `Components/Hero/HERO_MOTION_DEBUG_RULES.ru.md` - стандарт enable-гейтов и world-debug функций движения: ⏻ + D-канал + вектор с заполнением + шкала; общие примитивы `src/base/debug/DebugDrawGizmos.ts`.
- `../../base/debug/DEBUG_GIZMO_RULES.ru.md` - общий декларативный debug-контракт: metadata/snapshot, semantic kinds, пространства, cost classes и coverage ledger.
- `Components/Hero/HERO_TERRAIN_APPROACH_RULES.ru.md` - прогноз рельефа при быстром снижении, поворот self-velocity без торможения и debug-упражнение.
- `QUEST_3S_WEBXR_TASK.ru.md` - Quest Browser/WebXR адаптация Sun-Flye.
- `../../base/XR/QUEST_LINK_PC_WEBXR_TASK.ru.md` - общая PC WebXR ветка для Meta Quest Link.
- `CHARACTER_WORK_LOG.md` - рабочий лог персонажей; новые записи вести на русском.

## Черновики видения — не правила

- `GAME_VISION_DRAFTS/README.ru.md` описывает отдельное хранилище непринятых желаний,
  исследований и возможных технических решений.
- Черновики не входят в обязательное чтение, не доказывают наличие функции и не дают
  разрешения на реализацию.
- После принятия продуктовый смысл переносится в `GAME_VISION.ru.md`, а подтверждённый
  технический контракт — в профильный `*_RULES.md` рядом с runtime-владельцем.

## Рабочие инварианты SunFly

- SunFly строится как игра/мир, а не как набор отдельных демо-объектов.
- `GAME_VISION.ru.md` задаёт продуктовое направление, но не подменяет профильные
  технические контракты. Изменение обещания игроку или core loop сначала явно
  согласовать с пользователем и затем отразить в vision.
- Главный runtime должен оставаться модульным: каждый слой можно выключить или перенести в другой проект.
- Мир основан на едином `WorldField`: поверхность, герой, трава, частицы, деревья и debug должны читать общий источник.
- Каждый компонент самодостаточен: мир и соседние системы он получает через узкий port-интерфейс с neutral/static заглушкой, а не через прямой импорт concrete `WorldField`/`MorphMesh`/`WorldWind`. Без поверхности объект не падает и рисуется; без ветра — рисуется без ветра. Эталоны: `Components/Hero/HeroWorldContext.ts` (`NEUTRAL_SURFACE`, `HERO_STATIC_WORLD_CONTEXT`, `HERO_MOTION_DEBUG_RULES.ru.md` §5.1) и `Components/ParticleWorldContext.ts` (`PARTICLE_STATIC_WORLD_CONTEXT` + production-мост `MorphMesh/MorphMeshParticleWorldAdapter.ts`). Grass использует `GrassWorldContext` и отдельный `GrassWindContext`; production-композиция находится в `MorphMeshGrassWorldAdapter`, `MorphMeshGrassWindAdapter` и `WorldWindGrassAdapter`. Trees использует `TreesWorldContext` и отдельный `TreesWindContext` с neutral plane/static wind; production-мосты находятся в `MorphMeshTreesWorldAdapter` и `WorldWindTreesAdapter`. Опциональные островные consumers Grass/Trees читают общий read-only `IslandFieldSurfaceContext` с no-record stub, а не concrete `IslandField`. Объекты переводятся на порты по одному, общий switch запрещён.
- В compatibility-режиме `WORLD_SCROLL` двигается общий layout мира относительно героя, а не каждый слой по собственной схеме; canonical `Move Hero in World` является отдельным absolute placement и не создаёт scroll.
- Канонические группы проекта расположены после `Base` в порядке `Space Field → Travel Mode → World Recipe → Chunks → Hero → ~ World ~`: `World Recipe` явно разделяет runtime XYZ `Current Hero` и authored XYZ `hero_start`, использует один общий TransformControls-host с двумя mutually-exclusive adapter-ами и содержит только явные copy-команды между точками; `Chunks` остаётся spatial-проекцией владельцев без второго config или физики.
- Прямые группы `Hero` разделены именованными blade `Управление` и `Эффекты`; `The Spirit` живёт под `Hero / Эффекты`, использует собственный owner-config и не возвращается в корень Pane.
- Поверхность является частным случаем поля, а не отдельной физикой.
- Контакт героя с землёй должен сходиться к near-field response, а не к отдельному solver-режиму.
- Debug должен показывать реальные данные системы, а не удобную альтернативную картинку.
- Воздушная способность Hero задаётся одним `air_capability`: `JUMP_ONLY`, `GLIDE` или `POWERED_FLIGHT`. Jump/Double Jump и Dive являются общими вертикальными действиями; только `POWERED_FLIGHT` получает Air Lift, вертикальное управление камерой, Landing Assist, автоматический forward при взлёте и `Shift+назад` / reverse brake. Подробный контракт: `MOVEMENT_RULES.md`, раздел `Hero / air_capability`.
- `Hero / Simple Physics` — фасад из ~10 игровых ползунков (speed, accel, jump, double jump, boost, gravity, drag, slope, magnet, mass) над теми же ключами `confHero`, что и канонические папки (`Components/Hero/HeroSimplePhysicsGui.ts`): второго config, второго решателя и mirror-state нет, вторичные ключи выводятся от code defaults при каждом изменении, старые папки обновляют привязки. Скрытые, но активные `body.mass` и `field.drag_k` фасад показывает явно. Трение, накопление разгона под уклон и двусторонний магнит к поверхности остаются открытыми задачами `PHYSICS_FIELD_TASKS.md` (№3, №6) в `ArcadeFlowResponse`, а не в фасаде.
- Bird Touch UI является тонким adapter-ом общей системы `src/base/input`: он показывает Takeoff/Jump/Double Jump/Ascend, Dive и Boost, но доступность и прогресс всегда читает из `HeroMotion`.
- SunFly создаёт один `GameHudRoot`; Quick Controls, Motion HUD и Touch Controls монтируются в его именованные роли и не создают собственные fixed/visualViewport roots.
- Все новые и перегруппированные пользовательские подписи сохраняют English/config-key primary. Русское напоминание в скобках и русское описание через `ⓘ` обязательны для длинного, сложного или неоднозначного смысла; очевидные стандартные controls не переводятся ради дублирования.
- Часто используемые игровые переключатели выносить во внешний HUD с hotkey; HUD меняет тот же config, что и Tweakpane, а индикаторы читают runtime-state без дублирования физики. Подробный контракт: `MOVEMENT_RULES.md`, раздел `Runtime HUD`.
- Быстрые визуальные переключатели SunFly принадлежат `SunFlyFeatureRegistry`: Tweakpane и нижний `SunFlyQuickControls` вызывают одинаковые component apply/save-команды. Прямое независимое изменение config из двух UI запрещено.
- SkyBox является владельцем Star volume/Star morph; CloudField stars остаются fallback и автоматически подавляются существующим emission-composition контрактом, не стирая сохранённые параметры.
- `SkyBox Speed -> Warp` читает полную XYZ-скорость после `inputScale`: interval задаёт `start..full`, `rise/fall` независимо задают время реакции, а одна effect curve применяется в обоих направлениях. Quick Control показывает runtime/cruise/boost, но не дублирует motion-физику; дорогое изменение `count` фиксируется только после отпускания slider.

## GUI, config и TP-меню

- SunFly автоматически перечисляет все top-level JSON из `saves` в default-first natural-order; фактический состав и номера shortcut вычисляются каталогом, поэтому в правилах не дублируются. Вложенные папки не входят в активный каталог. Runtime-owner использует один стабильный storage key без версии в имени; версии структуры живут только внутри config как `schema_version`, а общий сброс выполняется release `settingsRevision`. `hero_spirit_config`, `energy_flow_config`, `island_field_config` и `world_map_config` являются полноценными runtime owners Project Save; если ключ отсутствует в старом варианте, prepare подставляет его актуальный code default. Выбор физического save применяет delta через runtime-owner callbacks к уже работающей сцене и затем делает один storage commit; перезагрузка страницы запрещена. Новый сохраняемый config обязан зарегистрировать runtime adapter; в coverage входят и игровые debug-config, включая `-field_debug_config`. Legacy save накладывает только поля полной текущей схемы: новые отсутствующие поля получают default, удалённые старые поля отбрасываются с warning. Hard `unsupported` означает диагностический отказ без partial apply — нужно исправить owner/schema, а не обходить контракт reload-fallback'ом.

- `character_skin` и все канонические `character-<profile>-<config>` входят в ту же Project Save транзакцию как deferred storage keys: они коммитятся атомарно вместе с runtime owners, после чего существующий экземпляр Hero переключает профиль и перечитывает выбранный namespace. Отдельный character owner, перезагрузка страницы и сохранение текущего runtime поверх целевого профиля запрещены. Host-hook после storage commit (`onLiveProjectSaveCommitted` → смена персонажа и перестройка его GUI) выполняется внутри suppression section перехода и не считается ручной правкой: иначе `manualEditPolicy` перезаписывал только что зафиксированный snapshot исходным (дефект исправлен 22.10.2026, `PRESET_TRANSITION_RULES.ru.md` §5). Save, меняющий персонажа, обязан нести полный `character-<id>-*` namespace: live apply не сеет недостающие ключи из `configSeed`, их получает только dropdown-путь `setCharacter`.
- Роли файлов каталога `saves/`: `v01` — рабочий полный мир (Bird, default); `v02` (Cheetah) и `v03` (Whale) — Character Studio: мир выключен по карте off-патчей `AGENTS.md`, остаётся MorphMesh + герой + свет, внутри — полный namespace персонажа. Стенд персонажа — это полный snapshot, а не патч; старые варианты уходят в `saves/archive/`, который в каталог не входит. Номера shortcut по-прежнему считает каталог.
- Общие `Loader & transitions`, source/reload control и `Tools` принадлежат framework и отображаются только внутри `Base`: SunFly получает их через `BaseApp`, специальные standalone-лаборатории — через тот же `ProjectRuntimeTools`. В multisite loader/scene transition использует глобальный `SITE` config launcher, а `presetTransition` остаётся project config. Собственные или корневые копии запрещены.
- Слева корневого Base header находятся save-shortcuts `00/01…` и Copy Project JSON; справа — source-state, `FPS` и `↺`. Standalone показывает `AUTO/LOCKED`, multisite отдельно показывает `SITE LIVE` и `JS BUNDLE` с `APPLY/HOLD`. SunFly, World Visual Lab и остальные лаборатории не создают свои reload/performance/copy/reset проекции и не хранят зеркальное состояние.
- Debug-легенда лаборатории переключает отдельный слой только через `DebugLegendItem.channel` владельца; master `D` не стирает channel mask, а renderer читает тот же config независимо от наличия GUI.
- Если объект разрастается, выносить его defaults/normalize в `ObjectConfig.ts`, а подписи/info/monitors в `ObjectGuiMeta.ts`.
- Runtime-класс не должен превращаться в склад defaults, labels и описаний.
- Настройки TP-меню должны сохранять ссылки на вложенные config-объекты, без замены их целиком при нормализации.
- Новые группы GUI должны иметь локальный `Info`, если без него настройка будет непонятна.

## Новый сложный объект: обязательный маршрут

1. Назначить одного runtime-owner и один config/apply/save path; при росте вынести `ObjectConfig.ts` и `ObjectGuiMeta.ts` по `@soulmine/tp-menu → docs/GUI_META_RULES.ru.md`.
2. Построить canonical TP-меню владельца: metadata, `ⓘ`, локальный `↺`, header Enable и `D`/legend только там, где они действительно относятся к системе.
3. Если нужен Quick Control, использовать `SunFlyFeatureRegistry`, metadata владельца и стабильный target ID для точного `↗`; отдельные config, ranges, colors и callbacks в Quick запрещены.
4. Если объект chunk-aware, выполнить checklist `CHUNK_SYSTEM.md`: один owner
   builder/config → обычная вложенная `Chunks · <Owner>` без Enable → центральная
   проекция `Chunks` тем же builder-ом → Representation evidence → navigation
   targets/dispose. Единственный production `⏻` остаётся в owner root; header chunk
   Folder содержит `[legend][D][↺][ⓘ]`; автоматическая строка
   `↗ Чанк · <Owner>` внутри неё запрещена. Новый owner-level `CHK` не создаётся; уже существующий общий
   Quick `CHK` остаётся только короткой проекцией того же config. Force/preview LOD
   допустим только как реальная owner capability с apply/save path, не из самого LOD count.
   Корневой owner получает `▦` через общий helper: он показывает и полностью скрывает
   одну заранее созданную, физически первую normal Folder, изначально скрытую без
   занятого места. Первый показ раскрывает Folder; scroll/focus/flash/navigation,
   второй drawer/config/builder и локальные реализации toggle запрещены.
   Production owner дополнительно публикует `WorldLayerSnapshot`; retained-record
   слой использует `ChunkPresenceLifecycle`, не смешивая его с LOD/frustum/spawn.
5. Если нужна карта, выполнить checklist `DEBUG_MAP_DOCK.md`: production provider/records → owner flag → availability → Dock → точная кнопка и ссылка в `DBG`. 2D/GPU map и 3D trace остаются независимыми.
6. Для сложной физики, streaming, распределения или shader-связей создать профильный `*_RULES.md` рядом с владельцем и добавить сюда ссылку. Для простого adapter/wrapper отдельный документ не создавать.
7. Перед приёмкой проверить `?tweakpaneAudit=1`, Quick target/dispose, Reset in-place, hidden/disabled reason, debug-off cost и сохранение после reload.

## Логи и чистка md

- Активные правила держать короткими и профильными.
- Большие work log оставлять только пока по ним реально продолжается задача.
- После завершения задачи переносить итог в профильный md, отмечать чеклист и удалять устаревший лог.
- Не держать два файла с одинаковой ответственностью: выбрать основной, перенести уникальный остаток и удалить дубль.
