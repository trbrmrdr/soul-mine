# SunFly Quick Control: правила

Этот документ описывает нижний `SunFlyQuickControls` и его переходы к каноническим настройкам TwinPeek.

## 1. Ответственность

- Quick Control показывает только часто используемые игровые переключатели и компактные значения.
- Он не создаёт собственный config и не дублирует runtime-логику компонента.
- Изменение значения проходит через `SunFlyFeatureRegistry` и обычный component apply/save path.
- Переход к TwinPeek является только UI-навигацией: он не меняет config, runtime и fold-state несвязанных проектов.

## 2. Переход к настройке

Переход подключается только по явному запросу для конкретного Quick Control:

- цель получает стабильный ID вида `sunfly.<component>.<field>`;
- компонент регистрирует реальный Tweakpane API и цепочку родительских Folder после создания канонического GUI;
- поиск по видимому тексту, `querySelector` по label и копирование пути папок в Quick Control запрещены;
- mirror-секция не заменяет каноническую цель;
- при dispose компонента регистрация удаляется;
- отсутствующая или уже уничтоженная цель завершается без изменения интерфейса и без ошибки runtime.

Режимы:

- отдельная компактная кнопка `↗` раскрывает родительские Folder, плавно прокручивает к точному input и кратко подсвечивает строку;
- правый клик по `↗` сначала сворачивает остальные Folder текущего Pane, затем раскрывает только цепочку цели;
- `Enter` повторяет обычный переход, `Shift+Enter` включает режим одной группы;
- подпись и основная кнопка отвечают только за управление значением и не запускают переход;
- двойной и тройной клик по обычному тексту не получают отдельной команды и остаются доступными для выделения.
- открытая дополнительная Quick Panel закрывается по `pointerdown` вне двух
  внутренних областей: её активного toolbar-trigger и DOM самой panel. Нажатия
  внутри trigger/panel не считаются outside-click и сначала выполняют собственное
  действие;
- нажатие другой Quick-кнопки закрывает предыдущую panel и в том же пользовательском
  действии открывает новую. Outside-click listener не перехватывает, не отменяет и
  не ретаргетит pointer interaction Tweakpane или canvas; он меняет только Quick UI;
- обычный и правый переход `↗` закрывают Quick Panel после передачи навигации canonical TwinPeek target.
- кнопка toolbar с master-состоянием сама является переключателем: короткий левый click, `Enter` или `Space` меняет master через owner action; отдельный соседний `⏻` в нижней полосе запрещён;
- настройки такой кнопки открываются правым кликом, `Shift+Enter` или удержанием основного pointer около `480 ms`; удержание отменяется при заметном смещении, а последующий click не должен дополнительно переключать master;
- открытие настроек никогда не меняет master. Состояния `off / on / mixed` показываются цветом всей кнопки, `aria-pressed`, tooltip и `aria-label`; на touch вызов не должен открывать системное context menu;
- если у будущей панели нет реального master-action, короткий click открывает её обычным способом: фиктивный Enable ради унификации запрещён.

## 3. Группы и metadata

- Quick Control не повторяет полную иерархию TwinPeek.
- Целью является точный canonical input или самостоятельная Folder, если отдельного input нет.
- Подпись, диапазон, interval, секция и описание принадлежат `*GuiMeta.ts` и каноническому GUI владельца.
- Quick Control получает label, короткий tooltip/`aria-description`, limits/options, accent и visibility/availability из descriptor владельца; копировать эти значения inline из canonical GUI запрещено.
- Главная кнопка toolbar показывает монохромную смысловую иконку, а стабильный короткий код остаётся вторичной подписью. Канонический набор: `◉ CAM`, `Φ PHY`, `☀ LGT`, `✦ SPR`, `☆ SKY`, `☁ CLD`, `≋ WND`, `◇ GEO`, `◈ ISL`, `⌇ GRS`, `♣ TRE`, `▦ CHK`, `✧ FX`, `⌖ DBG`; текстовый tooltip и `aria-label` всегда называют функцию полностью.
- Для числового диапазона Quick Control использует те же `min/max/step`, что и canonical input.
- Тяжёлое значение применяется только по принятому component commit-контракту; навигация не вызывает apply.
- Каждая config-backed строка обязана объявить `target ID`; runtime-monitor, агрегирующее действие или команда без одного canonical input обязаны вместо этого объявить явную причину `runtimeOnlyReason`.
- Молчаливое отсутствие `target ID` у редактируемого config-control запрещено.

## 3.1 Boolean и master controls

- Boolean не показывается безымянной кнопкой `ON/OFF`: сама кнопка называется по действию, например `Auto Motion (Автодвижение)`, `Jump (Прыжок)` или `Grass Density (Плотность травы)`.
- Состояние boolean читается по цвету, индикатору и `aria-pressed`; текст кнопки не меняется при переключении.
- Набор из трёх и более близких boolean размещается адаптивной сеткой, а не длинной вертикальной колонкой.
- У каждой панели с реальным master есть `⏻` в раскрытом header, синхронизированный с самой кнопкой toolbar и тем же `SunFlyFeatureRegistry` action. Отдельной power-кнопки рядом с toolbar-кнопкой нет.
- Агрегирующие master для `LGT` и `FX` обязаны показывать `mixed`, если включена только часть дочерних систем.
- Выключенный master не делает параметры автоматически недоступными: Quick Control, как TwinPeek, позволяет подготовить конфиг заранее. `disabled` используется только при реальной недоступности владельца или зависимости и всегда имеет причину в tooltip.
- Смысловая секция до девяти controls включительно открыта по умолчанию; более крупная секция по умолчанию закрыта. Ручной выбор сохраняется в отдельном namespaced session UI state и не попадает в игровой config.
- Секция из одного control никогда не создаёт отдельную Folder: control показывается непосредственно в панели. Если вся панель состоит из одной небольшой секции и не имеет базовых controls перед ней, эта оболочка также убирается.
- Если первый boolean внутри секции совпадает с названием секции, он становится master-toggle в header этой секции и не дублируется в body. Стрелка header отвечает только за раскрытие параметров, master-toggle — только за включение системы.
- Главные режимы и master-переключатели панели остаются снаружи секций.

## 3.2 Live input и commit

- Slider, interval и color обновляют видимый runtime во время события `input`, а не только после отпускания.
- Непрерывный preview коалесцируется через `requestAnimationFrame`, чтобы не выполнять несколько apply за один кадр.
- Финальный `change` применяет точное последнее значение, нормализует и сохраняет config.
- `input` не должен писать storage, пересобирать тяжёлую геометрию или вызывать полный render Quick Control; владелец предоставляет путь `apply(..., commit=false)`.
- Если изменение действительно требует тяжёлой перестройки, runtime preview обновляет только дешёвую часть, а полный rebuild выполняется один раз на commit.

## 4. Производительность

- Реестр целей событийный; per-frame polling Tweakpane и DOM запрещён.
- Переход выполняет работу только по пользовательскому клику.
- Краткая подсветка использует один таймер и не создаёт render/update loop.
- Закрытый Quick Control и неиспользуемые цели не добавляют вычислений в игровой кадр.

## 5. Проверка новой цели

1. Переключатель Quick Control и canonical input меняют один config через одного владельца.
2. `↗` раскрывает всю цепочку и подсвечивает точную строку.
3. Правый клик по `↗` сворачивает посторонние Folder и оставляет открытой только цепочку цели.
4. Именованная boolean-кнопка меняет значение и не телепортирует TwinPeek.
5. Slider/interval/color изменяет runtime во время drag и сохраняется после отпускания.
6. Mirror и canonical значения остаются синхронны.
7. После dispose или пересоздания GUI переход не использует старый DOM.
8. У каждой config-backed строки есть target, а у каждого исключения записан `runtimeOnlyReason`.

## 5.1 Добавление нового объекта, CHK-слоя или DBG-карты

1. Сначала создать canonical Tweakpane владельца и его owner apply/save path. Quick Control не является местом, где впервые появляется настройка.
2. Решить, нужна ли компактная проекция: она добавляется только для часто используемого или явно запрошенного действия. Полный объектный GUI в Quick не переносится.
3. Зарегистрировать snapshot/actions в `SunFlyFeatureRegistry`; UI не пишет config напрямую и не создаёт второй owner state.
4. Взять label, description/tooltip, range/options и accent из `GuiMeta`/owner descriptor. English остаётся primary; русский текст обязателен для сложного смысла в tooltip/`ⓘ`, но не дублирует очевидные короткие controls.
5. Каждая config-backed строка получает точный target ID конечного input, а не соседней Folder или похожего параметра. Для multi-owner header объявляются несколько явных ссылок либо честный `runtimeOnlyReason`; `null` без объяснения запрещён.
6. Все регистрации target сохраняют disposer и освобождаются вместе с owner GUI/coordinator. После dispose переход не закрывает панель и не меняет её состояние; недоступная ссылка остаётся disabled с причиной.
7. Для chunk-aware объекта выполнить цепочку `ChunkLayerControl → local/Chunks → CHK`: Quick показывает только согласованные быстрые поля, distribution source, budget/window и `D` из того же snapshot/actions.
8. Для новой debug-карты выполнить цепочку `owner flag/provider → DebugMapDock → DBG`: отдельные кнопки 2D/GPU map и 3D trace независимы и каждая ведёт к своему точному canonical control.
9. `D` показывает/скрывает world-debug и его legend, но не удаляет Quick controls и не стирает их значения. Нерелевантный текущему mode control можно условно скрыть; недоступный источник показывается disabled с tooltip.
10. Проверить click/keyboard/правый клик `↗`, dispose/recreate, live input/commit, Reset, owner accent, scroll/touch и отсутствие per-frame polling.

Первая тестовая цель: `sunfly.grass.enabled` → `~ World ~ / Content / Grass / enabled`.

## 6. Текущий состав Quick Control

- `CAM` меняет канонические Hero Camera, Flight Control и существующий `HeroAutoMotion`: master, forward, sequence, vertical, jump, double jump, dive и horizontal. Отдельный `Motion Sync` переключает только `Character Motion / Procedural Pose / Heading & Bank / heading_mode` между `INTENT` и `MOTION_SYNC`; это не Auto Motion и не настройка камеры. Его `↗` ведёт к точному canonical input. Camera view имеет три независимых от input состояния через общий `CameraCoordinator`: `Game` — Hero Camera, `Observer` — следующая за logical actor anchor Development Camera, `Off` — свободная Development Camera. Следующая runtime-only строка `Input · hotkey` выбирает `Camera / Character`, не хранит mirror-config и подписана на coordinator events. Поэтому `Off + Character` остаётся Off, а не переименовывается в Observer. В `Observer + Character` без Shift orbit/wheel управляют зрителем, с Shift внешний OrbitControls заморожен и drag/wheel управляют только внутренней Hero Camera; в `Observer/Off + Camera` Shift ускоряет WASD и wheel zoom общей Development Camera. Первые строки идут `View` → `Input` → `Debug Display` → `Управление`. Game показывается зелёным, Observer голубым, Off серым; magenta применяется только пока development-view реально отдаёт input персонажу. Глобальные aliases `` ` / ~ / [ / ] / ' `` меняют тот же runtime action. В Map Pause строка disabled с причиной, в Map Live меняет канонический `editor.input_owner`. В лаборатории toolbar CAM не демонтируется вместе с Hero: в Studio/загрузке он остаётся видимым disabled и показывает availability reason, после attach нового Hero подписки registry перебиндиваются на него. Camera Socket остаётся только в канонической группе `Hero / Camera / Socket`; `Debug Display` и `Motion Sync` остаются независимыми от camera view/input.
- `PHY` является событийной проекцией `HeroMotion.conf.field`: toolbar/header master меняет существующий `world_physics_enabled`, а двухпозиционный control меняет `field.controller` между `ARCADE_FLOW` и `COLLIDER_ONLY`. Legacy `NEAR_FIELD` остаётся доступен только в каноническом Space Field; Quick Control не нормализует его молча и не создаёт второе состояние.
- `LGT` переключает реальных владельцев света: `Lights` Scene Spot, `Lights` Ambient и `Hero` Local light legacy.
- `SPR` управляет только рабочим ядром канонического `HeroSpirit`: master, `Legacy / Surface`, `Legacy / The Spirit / Volume Flow`, `Stylized Local / Stylized World / World Direct`, Surface-траектория, интервал `Flight + Speed`, GPU amount, плотность рождения и FXAA/Motion Blur. World hold, release/handoff, Curl, Attractor/Volume flow, ветер, lifetime, lifecycle цвета/размера и материал птицы остаются в подробном Tweakpane. Изменение интервала в Quick одновременно выбирает `flight_speed`, поэтому строка никогда не становится визуально рабочей, но логически отключённой другим activation mode. Все строки используют component apply/save path, а `↗` ведёт к точному canonical input.
- `GEO` использует apply/save path `MorphMesh` и три независимые оси: `Display = Hidden / Wire / Solid`, `Material = Legacy / PBR`, `Height layout = Legacy / Hybrid / Layered`. Legacy показывает color/roughness/metalness, PBR — theme/texture scale; Height всегда показывает active amplitude/frequency/flow, а blend виден только в Hybrid. `Surface opacity` и PBR `Opacity rendering` находятся в основных controls. Environment systems, Terrain Alpha и scatter остаются независимыми. Активный master Terrain Alpha виден даже у свёрнутой секции; её параметры используют Ground/Transition/Rock/Height, Cutout/Soft fade, invert/amount/cutoff/softness и блокируются при выключенном master. `Soft fade` с нулевым amount обязан вернуть opaque pass и depthWrite. Objects управляет Surface Objects, типами, `Object map Off / Height` и object scale; spatial LOD/debug доступен локально в Surface Objects и центрально в `Chunks / Objects`.
- `ISL` управляет только отдельным `IslandField`: production master, `Balanced / Plateau / Spire`, density и sparse spacing. Он не включает MorphMesh, CloudField, Grass или WorldWind. Полные XYZ-окна, record budget и `D` принадлежат тому же owner и доступны в `CHK / Islands`; выключение production немедленно освобождает records/meshes/materials, не стирая сохранённую конфигурацию.
- Подписи рабочих `GEO` controls имеют canonical target в `~ World ~ / Layer / 0.1 MorphMesh` либо в `~ World ~ / Content / Object` и `~ World ~ / World Scale`. Quick Panel не дублирует Morph/Objects chunk windows и LOD debug.
- `WND` управляет canonical `WorldWind`: toolbar master, Base direction/speed, Gust, компактную `Height Layers`, Region Grid и `Wind Particles`. Region-секция показывает Selected Region, Show All и Near/Mid/Far, но не выносит profile/placement topology, `layout_mode`, Preload Advanced, Active Window, `Y Cells`, Height Reference, min/max и legacy edge fade. В legacy mode Quick показывает только read-only migration status; переключение и старые поля принадлежат canonical `Legacy Slab · Migration`. Частицы имеют presentation `Tracers / Density / Hybrid`; `Size space` выбирает `World size` или `Screen Legacy`, а общими остаются quality/caps, particles/chunk, density concentration, opacity, Hero/Camera anchor и цвета. Каждая строка ссылается на canonical `World Wind` target; `Scene vectors`, `Wind Density Map` и `Wind Vectors Map` остаются независимыми owner debug-флагами.
- `GRS` сохраняет независимые режимы распределения `All / Density` и Ground Mask `Off / Height / Height×Density`. Отдельный `Grass on Islands` включает только Grass-owned IslandField adapter и ведёт к точному canonical input в Grass / Chunk Layout. Сворачиваемые блоки управляют canonical Density quality/coverage/softness, размером/заливкой/цветами травинки, отдельным `Grass Wind` adapter (Local direction/speed, phase, bend, wave и smoothing), Outline, `Ambient Pulse (Legacy)` и Wind Glow. Окна и бюджеты Near/Mid/Far вынесены из `GRS`, но доступны в локальном Grass / Chunk Layout, центральном `Chunks / Grass` и компактном `CHK`.
- `TRE` управляет `WorldVisualLab.trees`, а не старым `Threes`. Панель показывает Ground mask, визуальные `Count / Scale` и один opt-in `Trees on Islands`, ведущий к canonical header `Trees / Island Surface`. Chunk LOD, Fade, island budget/density и spatial debug не дублируются в `TRE`: они остаются в локальном Trees GUI, центральном `Chunks / Trees` и canonical debug-карте.
- `CHK` является компактной проекцией общего `ChunkLayerControl`. Tabs `Morph / Grass / Objects / Trees / Wind / Islands` показывают production master выбранного слоя, Distribution Source, `D` и только помеченные владельцем быстрые поля. Surface-слои показывают окна как `N×N`, объёмные Wind Region и Islands — как `N×N×N`; limits/step/dimensions читаются из metadata владельца. `Islands` использует Near/Mid/Far, record budget и один XYZ trace; `Wind` в Region Grid — Near/Mid/Far, particles/chunk, pool cap и region trace, а Preload остаётся в Advanced. В legacy mode Wind не показывает в Quick Active Window, Y Cells, layout selector и другие migration-поля. Полная локальная/центральная проекция дополнительно содержит transition controls и resident/visible monitors. `CHK` не хранит собственные значения и меняет owner config через общий actions API.
- `CLD` выбирает слой `Off / Sky / Clouds`, редактирует canonical `open_sky / coverage / height / altitude` и управляет состоянием неба `Day / Cycle / Night`. `Cycle` обязан одновременно включать timeline, playback и источник transition `timeline`; статические Day/Night останавливают timeline явно.
- `SKY` управляет только `SkyBox` и не меняет `CloudField enabled / screen_enabled / screen_clouds_enabled`. Последний выбранный слой `CLD` сохраняется независимо от переключения `SKY`; включать fallback-небо через разрушительное изменение Cloud config запрещено.
- `FX` (`✧`) — компактная проекция канонического `PostEffectsController` (папка `Effects`), а не второй config. Master в toolbar/header показывает `off / mixed / on`: выключение гасит все проходы, повторное включение восстанавливает только ранее активные. Панель показывает переключатели проходов и их часто используемые значения: `Bloom` (+ Strength), `Streak` (+ Intensity), `Recolor` (+ Fill opacity), сетку `Aqua / Glitch` и сетку `Tone / AA` — `Tone Mapping` и `SMAA`. `Tone Mapping` включает fullscreen tone-mapping перед `OutputPass` (сжимает накопленный HDR вместо клиппинга в белый); оператор `Neutral / AgX / ACES / Cineon / Reinhard` и `exposure` остаются в каноническом `Effects / Tone Mapping`, в Quick — только тумблер. `SMAA` включает антиалиасинг тонкой геометрии (трава, края), которую composer не сглаживает нативным MSAA. `Pencil` учитывается master-состоянием, но собственной кнопки в нижней панели не имеет. Каждая строка config-backed, её `↗` ведёт к точному проходу в папке `Effects`; порядок проходов — `Scene → Streak → Bloom → Pencil → Aqua → Recolor → Glitch → Tone Mapping → SMAA → Output`. `FX` не хранит собственных значений и меняет `post_effects_config` через `SunFlyFeatureRegistry`; тяжёлой перестройки нет — все проходы live через composer.
- Прямая Quick-кнопка `⌖ HERO` включает канонический `Move Hero in World` через тот же `HeroPlacementEditor`, что World Recipe и Debug Map. В обычной сцене и Map это XYZ того же runtime Hero target; кнопка не меняет Travel Mode, `world_recipe.hero_start` и не хранит mirror-state. Authored Start редактируется только из World Recipe.
- `DBG` управляет единым `DebugMapDock`: owner-секции `MorphMesh / Surface Objects / Grass / Trees / World Wind / Cloud / Hero Camera`, семнадцать 2D/GPU-карт, Stack/Tabs/Overlay, общий world zoom/follow, active world base, pixel size и CPU-map update rate. В каждой owner-секции метки `2D / GPU` означают Dock-карту, а `3D` означает независимую сценовую трассировку владельца. `Tabs` сохраняет полный диагностический реестр. `Overlay` принимает только карты `world-xz`; Hero Camera имеет `screen-preview` и не может быть world-базой. Компактная горизонтальная панель над viewport показывает только карты с включённым canonical owner-флагом; включённый недоступный provider остаётся disabled с причиной. Нижний scaler логарифмически меняет один `world_zoom`; `+ / -`, wheel и touch-pinch используют тот же пропорциональный масштаб. `follow_target = Hero / Camera / World / Free` управляет только центром viewport. Основная левая команда `⌖ HERO` включает тот же canonical placement owner, а `Map` безопасно панорамирует viewport. Raw `HERO_MOVE`, `WORLD_SCROLL` и их reset находятся только в collapsed `Legacy Travel Modes` и не выдаются за основное перемещение. Тяжёлый sampling ограничен `update_hz`, а плавный pan выполняется crop-ом overscan cache. Каждый Quick `↗` и Dock Owner Link обязан вести к точному `settingsTarget` canonical input. Индивидуальная opacity CPU-слоя хранится по id карты в проектном Dock config и не стирается при выключении owner-флага. Grass Density, Grass LOD Transition, Grass Contact Trail и Grass Island Influence включаются независимо. Pressure Pulse остаётся коротким локальным эффектом, Island Influence имеет отдельный enable и при выключении освобождает своё поле. Surface Object Records и Tree LOD Records читают реальные retained records; они не включают chunk trace. `Material view` меняет реальный Morph shader debug view и не изображается отдельной 2D-картой. Resolved wind-карты используют consumer contract владельца; недоступный Trees consumer обязан оставаться заблокированным с причиной. Отдельного Quick debug-config нет.
- Панель обязана иметь вертикальный scroll и не передавать wheel в управление сценой.
- На iOS и при browser resize панель монтируется ролью в общий `GameHudRoot`, который один рассчитывается относительно `visualViewport`, включая offset, нижний inset клавиатуры и safe area. Собственные listeners/CSS variables панели, второй fixed-root и ручные viewport media presets запрещены.
- Quick Controls и Touch Controls могут быть видимы одновременно, но принадлежат разным ролям общего HUD. Touch layout обязан резервировать нижнюю зону toolbar и не передавать pointer/wheel в камеру.
- На iPad с раскрытым TwinPeek общий HUD измеряет реальную правую панель через `ResizeObserver`: Touch и Quick Controls занимают свободную игровую область. После сворачивания панели inset снимается автоматически; per-frame DOM polling запрещён.
- Quick Controls не добавляет `padding`, фиксированную высоту или псевдоэлемент в содержимое TwinPeek: взаимное размещение решает только `GameHudRoot` через измеренный right obstacle.
- Все новые или перегруппированные пользовательские названия сохраняют English/config-key primary. Русское напоминание в скобках либо русский tooltip/`ⓘ` обязательны для длинного, сложного или неоднозначного смысла; очевидные короткие controls, toolbar-пары `иконка + CAM/PHY/LGT/...` и tab-коды `Morph/Grass/Objects/Trees/Wind/Islands` остаются компактными.
- Компактная иконка обязана иметь понятные `title` и `aria-label`; русский текст добавляется там, где одного English technical name недостаточно для смысла действия.
