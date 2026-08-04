# SunFly: World Map

`WorldMapRuntime` — read-only представление уже существующего мира. Он не является
production owner, не создаёт mirror config и не управляет residency.

## Config и host mode

- канонический storage key: `world_map_config`;
- `editor.enabled` включает режим карты на уровне SunFly host; default `false`,
  поэтому добавление config не меняет текущий production кадр;
- `editor.simulation = paused | live` и `editor.view = schematic | mixed | production`
  описывают композицию host-а. Host/Lab читает только `map.editor.simulation` и
  действительно пропускает production simulation update в `paused`; отдельный
  simulation-state запрещён. `WorldMapRuntime` сам не скрывает production owners;
- `editor.view_camera = development | hero` и пользовательский
  `editor.input_owner = inspect | hero` используют канонический camera/input
  контракт. `none` не показывается в selector: сохранённый `none` нормализуется
  в `inspect` для Development view и в `hero` для Hero view. Внутренний resolved
  `none` допустим только как непоказываемый compatibility/unavailable fallback и
  не записывается как пользовательский выбор;
- при `simulation=paused` resolved input принудительно `inspect`, поэтому Hero не
  накапливает команды в остановленном кадре. В `simulation=live` общий Base
  hotkey `` ` / ~ / [ / ] / ' `` меняет тот же `editor.input_owner`, сохраняя
  development-view, свободную map pose и `followActor=false`;
- `enabled` остаётся локальной видимостью map projection внутри уже активного режима.
- normalize/reset/load/save применяют config in-place и сохраняют identity как минимум
  для `map.editor`, `map.document`, `map.document_trace`, `map.schematic_layers` и
  `map.schematic_channels`; после создания Tweakpane bindings эти ссылки не заменяются;
- старые поля `runtime_overlay`, `show_zones`, `show_records`, `selected_layer` и
  `record_limit` нормализация молча отбрасывает. Они не мигрируют во второй config,
  authored channel mask или owner runtime.

## Стабильный 3D-документ

- документ задаётся целочисленно: `min_cell_x/y/z`, размер страницы XZ/Y,
  число страниц X/Y/Z и выбранная страница X/Y/Z;
- world origin и `baseCellSize` приходят только из `WorldMapDocumentGridSource`
  либо canonical `WorldField` reference в Morph map snapshot;
- границы используют center-index контракт `CHUNK_SYSTEM.md`; Hero focus и
  Near/Mid/Far windows не участвуют в вычислении документа;
- default 5×5×5 страниц имеет реальную центральную страницу `(2, 2, 2)`;
- document bounds, page grid, selected page и page ring рисуются volume outlines.
  Dense canonical cell grid рисуется только для выбранной страницы/детального
  кольца и не создаёт 3D boxes на cell;
- page address содержит реальные XYZ-индексы, canonical min-cell и Y/page-height,
  а не только XZ-подпись. `resolveWorldMapPageMembership(...)` является единственным
  чистым адресатором authored point/AABB; вне документа он возвращает пустое
  membership с причиной, не расширяет документ и не создаёт runtime record;
- карта и production owners используют один `WorldFrame`: world origin,
  `metersPerWorldUnit`, base cell size и целочисленные XYZ cell IDs. Страница карты
  является агрегатом этих cells, а не второй системой координат;
- topology/vertices документа хранятся в canonical `C`, а единственный
  `WorldMapDocumentFrame` проецирует весь authored content в render `L` переносом
  `layoutScrollOffset = -R`. Scale parent-а всегда `(1,1,1)`:
  `metersPerWorldUnit` является калибровкой, а не геометрическим scale;
- Map Document фиксирован. Подвижные Hero focus и Near/Mid/Far owner windows остаются
  в owner-local/центральном `Chunks D` и не рисуются Map-owned overlay;
- Morph и document-preview samplers используют authored/static domain без runtime
  time phase и `WORLD_SCROLL` (`WorldField.worldToAuthoredFieldXZ`, authored root
  островов). Они находятся под тем же document render-parent, поэтому не плывут
  относительно страниц. Hero marker и editable proxy являются render-акторами и
  остаются непосредственно на `hero.posHero`.

## GUI-проекции

- после сборки host один раз закрепляет весь канонический префикс `~ World ~`
  через `placeTweakpaneFoldersInOrder(...)` в порядке
  `World Scale → 🗺 Map → SkyBox → CloudField → Layer → Content`. Anchor
  `World Scale` обязательно входит в переставляемый набор; частичный remove/add
  только Map/последующих siblings и ручная перестановка DOM запрещены.
  `World Recipe` не является sibling этого префикса: он находится на корневом
  уровне сразу после `Travel Mode`. `Map Runtime Diagnostics` не возвращается;
- `Map` хранит единственный существующий Map Editor `⏻`; рядом находится root `▦`,
  подключённый тем же общим `addTweakpaneCanonicalFolderToggle(...)`, что у
  chunk-aware owners. Он показывает единственную заранее созданную normal Folder
  `Chunks · Map`, физически первую внутри Map и изначально полностью скрытую без
  занятого места. Первый клик показывает её раскрытой, повторный полностью скрывает;
  кнопка active только пока Folder видима. Прокрутка, focus, flash, navigation и
  пересоздание Folder запрещены;
- `Chunks · Map` использует normal header `[legend][D][↺][ⓘ]`, не имеет Enable,
  второй `▦`, строки `↗ Чанк` или headerless drawer. Внутри находятся `First Cell
  X/Y/Z`, `Page cells X/Y/Z`, `Pages X/Y/Z`, `Selected Page X/Y/Z`, `Detail Page
  Ring`, document/page trace, document monitors и связанные topology-настройки;
- Folder редактирует `document` того же `WorldMapConfig`, показывает read-only
  base-cell, World Scale, размер документа, page address и выбранную страницу;
- локальный Reset `Chunks · Map` сбрасывает только document/page и собственные trace-поля:
  он не выключает Map Editor, не меняет owner runtime и не сбрасывает весь Map;
- `Chunks · Map` является только topology документа, а не production owner: вкладка
  Map в центральных `Chunks`, переход туда, второй projection-builder/config/runtime
  и второй lifecycle запрещены;
- document trace показывает document bounds, page grid, selected page, page ring,
  page address и canonical base cells; XZ не подменяет реальную Y/page-height;
- runtime zones/records остаются только в owner-local/центральном `Chunks D`;
  Map не сканирует registry/records и не создаёт их geometry;
- Quick Panel имеет единый `MAP`-переключатель и совместимые Overlay Stack tabs;
- после скрытой `Chunks · Map` структура компактна и фиксирована: открытые direct
  sections `Editor Mode` и `Map Display` и одна collapsed Folder `Representation`.
  Map-owned `Runtime Diagnostics`, live residency inputs/legend/monitors и второй
  records preview запрещены.

`Representation` строит список из descriptor registry, а не из ручного whitelist.
Для каждого зарегистрированного Map owner создаётся collapsed Folder (`Morph`,
`Grass`, `Objects`, `Trees`, `Wind`, `Islands`, `Cloud` и будущие descriptor-based
owners). Её header использует `[legend][D][↺][ⓘ]`, title/header выполняет штатный
переход к canonical owner, а channel-настройки и Representation/evidence находятся
только внутри раскрытой Folder. Map `D` управляет только authored/schematic
отображением соответствующего Map-слоя; это не production Enable и не owner runtime
`D`. Owner `D` показывает локальное runtime-окно, Map `D` — фиксированный
authored-документ. Названия каналов, цвета и описания переиспользуются из owner
metadata, но master-состояния независимы.
Родительская Folder `Representation` имеет header
`[aggregate legend][aggregate D][↺][ⓘ]`. Собственного persisted master-флага у неё
нет: штатная Tweakpane debug hierarchy вычисляет `Off / Mixed / On` по дочерним Map
bindings и каскадирует только доступные. Дочерний Map `D` обязан участвовать в этой
иерархии; `propagateToAncestors: false` запрещён. Любой unavailable descriptor,
включая пока неподключённый bounded Cloud source, не входит в счётчик/каскад, а его
requested `D` и channel mask не стираются. Изменение дочернего `D` немедленно
обновляет aggregate parent.
Aggregate legend собирается и дедуплицируется из channel metadata тех же authored
sources, без второй палитры; при aggregate Off остаётся видимой muted по Map-правилу.
Scoped Reset `Representation` работает in-place и сбрасывает только Map `D` всех
descriptor-based owner layers, channel masks к source `defaultEnabled`, Morph Map
presentation и Wind Map vector scale/thickness. Он не меняет Editor Mode, Map
Display/stack/lift/spacing, `Chunks · Map`/Document, production Enable или runtime
owner `D`.
Для Map действует намеренное исключение: legend всегда находится слева от `D` и
остаётся видимой muted при `D Off`; при unavailable она disabled/muted и показывает
причину. Availability управляет только effective visibility и disabled-состоянием:
она не записывает `false` в сохранённый Map `D`, поэтому вернувшийся source снова
показывается согласно прежнему выбору. Обычные owner/chunk легенды вне Map при `D Off`
скрываются.

## Morph overview

- `Height`, `Noise/Mask` и `Combined` читают один
  `MorphMesh.mapProjectionProvider`: Height использует authored height,
  Noise/Mask — реальный Ground Height Mask, Combined — их явную композицию;
- low-resolution overview всегда покрывает весь Map Document. Выбранная page и
  включённый page ring получают отдельную более подробную выборку того же provider;
- overview и detail имеют одинаковый spatial extent-контракт и точную легенду
  выбранного режима; detail не выдаётся за второй production Morph layer;
- PBR, material/display controls MorphMesh, runtime time phase, `WORLD_SCROLL`,
  вторая density texture и второй Morph lifecycle в карте запрещены.

## Transient representation preview

- owner-side `Map · Schematic Gizmo` не включает `editor.enabled` и не меняет
  сохранённые Map controls;
- `WorldMapRuntime.setExternalRepresentationRequest("morph_mesh")` временно
  показывает только существующую Morph height/density проекцию и карту документа;
- composition host скрывает только production carrier/depth meshes MorphMesh на
  render-фазе; объект, D-trace и остальные дочерние debug-данные остаются доступны;
  carrier visibility восстанавливается перед следующим simulation frame;
- camera, input owner, pause/live и остальные production owners не меняются;
- request не входит в Project JSON. Недоступные source или host остаются
  `requested`, но owner сообщает `effective = auto` с точной причиной.

## Источники

- `WorldLayerSnapshotRegistry` остаётся scene-level каталогом live layer snapshots
  для production/Chunks/debug contracts; World Map не обходит его ради geometry,
  record proxy или собственной residency-диагностики;
- существующий `ChunkRepresentationProvider` каждого владельца сообщает
  Production/Simplified/Schematic, availability и точную unavailable reason;
- schematic descriptor/source владельца — единственный источник обычного слоя
  карты. Morph, Grass, Objects, Trees, Wind, Islands и Cloud подключаются только
  при реальной provider capability; `Field · Legacy Diagnostic` новым map owner
  не становится;
- `MorphMesh.mapProjectionProvider` — Height + Ground Height Mask без PBR;
- `HeroMapActorSnapshot` — bounds, orientation, heading и velocity без обязательной модели.

### Neutral authored-source contract

- обычный schematic слой подключается только через общий
  `WorldAuthoredSchematicSource` из `WorldField`; owner не импортирует `WorldMap`;
- source публикует стабильные `ownerId/layerId/channelId`, availability/reason,
  `authoredRevision`, metadata легенды и bounded scalar/point/volume/edge/vector
  enumeration в authored XYZ;
- Map передаёт document bounds, canonical base cell, selected page/ring и hard budget;
  порядок результатов стабилен, consumer не сохраняет scratch view;
- source не зависит от active Camera, frustum, runtime focus, retained records,
  Near/Mid/Far residency и temporary production LOD;
- Map-owned flat channel mask использует ключ `ownerId/layerId/channelId`; Section D
  скрывает слой и прекращает enumeration, но не меняет mask. Unavailable не стирает
  ни requested D, ни channels;
- legend, цвета, ids и renderer читают source metadata и одну channel mask. Вторая
  ручная таблица Map запрещена.

Запрещено подменять отсутствующий provider fake chunks, нулевой землёй или локальной
физикой. Недоступная Representation-stage остаётся disabled и показывает точную
причину из snapshot. Cloud остаётся `fullscreen_field`; fake Cloud chunks и
Near/Mid/Far запрещены. Wind может отображаться только из настоящего XYZ Region Grid,
а не как фиктивная XZ surface-система.

Owner `D` остаётся подробной production-диагностикой самого владельца. Map читает
его отдельный schematic descriptor/source и не вызывает owner D-renderer второй раз.
После подключения descriptor старый параллельный map preview того же слоя удаляется:
один owner нельзя одновременно рисовать authored preview и generic record-proxy.

## Стоимость

- Morph overview использует ограниченную low-resolution сетку всего документа,
  detail — ограниченную сетку выбранной page/ring; обе обновляются по map interval;
- live retained records, residency zones и их counters Map не опрашивает; Map-owned
  record pools, zone buffers и rebuild/render path отсутствуют;
- форма authored Map proxy определяется schematic descriptor-ом владельца и не
  выводится из runtime records;
- Hero-вектора обновляют постоянные typed buffers без кадрового создания geometry,
  attributes и colors;
- изменение документа перестраивает только pooled line geometry; на обычном кадре
  document grid не аллоцирует и не следует за runtime focus;
- PBR, GLTF, animation mixer, owner density texture и второй lifecycle карта не создаёт;
- при Map Off update немедленно завершается и не опрашивает providers.
- `editor.view = production`, owner Section D Off и channel Off также прекращают
  authored enumeration/sampling; `Show disabled layers = Off` не опрашивает source
  выключенного production owner;
- schematic geometry перестраивается только по document/source/channel/display
  revision либо разрешённому `refresh_interval_s`. Обычный refresh переиспользует
  geometry/material/typed buffers;
- fold Tweakpane прекращает только DOM refresh и не является render-gate Map слоя.

Map Document не имеет отдельного authored/resident/evicted storage lifecycle.
Выбранная страница — schematic detail page, остальные страницы — дешёвый overview.
Будущая страничная детализация может расширить map renderer, но не должна превращаться
в Near/Mid/Far production residency и не должна менять base-cell адресацию.

## Camera и input лаборатории

Лаборатория наследует единственную BaseApp Development Camera. Локальные
`OrbitControls`, keyboard listeners и второй `DevelopmentCameraController` запрещены.

Пользовательские состояния независимы:

- `viewCamera = development | hero` — какой ракурс рендерит кадр;
- `inputOwner = inspect | hero` — кто получает gameplay/navigation input.

`development + hero` допустим: свободная камера наблюдает движущегося Hero.
Сохранённый `none` мигрирует по активному виду (`development → inspect`,
`hero → hero`); скрытый resolved `none` используется только при фактической
недоступности выбранного input owner. При возврате из Hero Camera восстанавливается
Development Camera. Map runtime не пишет transform Hero; simulated Hero получает input
через production router и обычный Hero lifecycle. Единственное документированное
исключение — Hero Placement через общий `BaseApp.editableTransformHost`
(раздел «Hero Placement» ниже); камера карты, overlays, schematic/runtime слои и
любой Map-renderer этим исключением не пользуются.

## Move Hero in World / Hero Placement (каноническое исключение)

Прямое размещение Hero гизмо — единственный разрешённый путь записи позиции Hero
из режима карты. Полный контракт:

- **Один host, две разные точки.** Current Hero и authored Hero Start используют
  единственный `BaseApp.editableTransformHost`, но два явных mutually-exclusive
  adapter-а: `HeroPlacementEditor` для canonical runtime Hero и
  `WorldRecipeHeroStartEditor` для `world_recipe.hero_start`. Только один adapter
  может быть requested/attached одновременно. Второй `TransformControls`,
  локальный host, mirror-state или второй camera/input owner запрещены. Старый
  `_recipeGizmo`/scene selector не входит в обычный runtime-путь.
- **Одна команда.** `SunFlyApp.moveHeroInWorld(...)` получает абсолютный
  canonical-world XYZ target. World Recipe, Quick `⌖ HERO` и основная
  Hero-команда Debug Map переключают тот же requested-state этого owner-а, а не
  собственные режимы движения.
- **Разделённые identity.** `Current Hero` показывает runtime canonical XYZ и
  никогда не пишет `world_recipe.hero_start`. `Hero Start` показывает authored
  XYZ без XZ mirror и отдельного Y; его live drag меняет только recipe в памяти,
  а drag-end сохраняет recipe ровно один раз. Явные команды
  `Move Hero to start` и `Set start from current Hero` — единственные пути
  копирования между точками.
- **Проекции.** В обычной сцене, Hero/Observer/Free view и во всех режимах Map
  `TransformControls` выбранной world-точки всегда находится в local/render `L`.
  Переключение Map On/Off, `Schematic/Mixed/Production` или view camera не меняет
  frame proxy, не переактивирует adapter и не создаёт mirror-state. Canonical `C`
  вычисляется только при чтении команды через `WorldNavigationRuntime`.
- **Видимость гизмо** следует owner-state контракту
  `DEBUG_GIZMO_RULES.ru.md`: World Recipe `⌖ HERO`, Quick `⌖ HERO` и Debug Map
  переключают один `HeroPlacementEditor.requested`; World Recipe `⌖ START`
  эксклюзивно переключает `WorldRecipeHeroStartEditor.requested`. Клик в пустое
  место сцены
  НЕ скрывает гизмо и НЕ снимает attach. `Escape`/blur/`pointercancel`
  завершают только активный drag и не меняют requested visibility. Requested
  Current Hero/Start сохраняется при Map On↔Off и возвращается к той же точке.
- **Absolute placement, не travel.** Target напрямую проецируется canonical→local
  существующим `WorldNavigationRuntime`. Placement не проходит через
  `HeroDebugTravelQueue`, speed limiter, physics-substep spatial budget или
  старый remainder, не меняет `Travel Mode`/`R` и не создаёт `WORLD_SCROLL` из
  placement delta либо contact-correction, пока active/terminal pin владеет Hero.
- **Live = Paused.** Hero синхронно удерживается ровно в target на input и на
  отдельном editor/placement tick, который использует wall delta независимо от
  simulation delta. Поэтому Paused с simulation delta `0` всё равно обновляет
  position/contact и production owners, не размораживая обычную физику.
- **Drag velocity — только наблюдение.** Во время drag окружение получает
  актуальные position/contact и ограниченную placement velocity. Self/physics
  velocity остаётся нулевой. На release pending placement distance равен нулю,
  placement-derived XZ/Y velocity и инерция обнулены; Hero остаётся в target, а
  обычные gravity/contact могут продолжиться со следующего advancing simulation
  frame. Terminal pin гарантирует один точный live-кадр после release и
  сохраняется при simulation delta `0` до resume; camera-derived vertical intent
  тоже обнуляется и не переносится в Y-инерцию.
- **Один focus того же кадра.** После финального Hero solve приложение строит
  один `ProductionFocus` из canonical позиции Hero и передаёт его Morph, Grass,
  Objects, Trees, Islands и Wind. Observer-camera влияет только на
  frustum/submission и не меняет focus. Дальний placement отмечается как
  discontinuity для Grass trail и outgoing generations Objects/Trees.
- **Границы.** Двигается всегда Hero в canonical мире. Map Document фиксирован и
  НЕ следует за героем автоматически; выход за его края разрешён. Production
  render-window и owner residency продолжают rebase/streaming вокруг Hero, в том
  числе на 2–3 прежних render horizon. Пере-центрирование документа — только
  явное действие (`Center document on World start` / origin pad).
- **Map On/Off** не пересоздаёт мир: тот же Hero, production world и retained
  owners. Только сам Map On/Off управляет своим camera flight. Включение,
  выключение или уже активное состояние `⌖ HERO`/`⌖ START` не меняет камеру,
  Orbit target, persisted pose либо input owner.
- **Legacy boundary.** Raw `HERO_MOVE` и `WORLD_SCROLL` остаются только в
  collapsed `Legacy Travel Modes` для compatibility-сравнений. Они не являются
  основным Hero placement и не участвуют в `Move Hero in World`.

## Решётка, actor marker и axis overlay

- грани выбранной страницы разлинованы canonical cells по правилу «плотная
  решётка только у выбранного/detail ring»; остальные страницы — дешёвые рамки;
- обычная карта не рисует `show_axis_planes`. Если осевые плоскости действительно
  нужны для отдельного упражнения, они оформляются default-off diagnostic overlay
  со своим явным `D`, а не обычным map layer или частью authored preview;
- live `Zones`/`Records`, tier-фильтр и retained/prepared/submitted counters не
  принадлежат карте. Эти данные остаются в `WorldLayerSnapshot`, owner-local
  `Chunks · Owner`, центральных `Chunks` и owner runtime evidence; Map-owned
  scanning, geometry и monitors запрещены;
- Hero marker остаётся отдельным render Map layer и копирует actor snapshot
  (`hero.posHero`) без `+R`. Его canonical/unwrapped адрес читается отдельно из
  `ProductionFocus`; authored document/world-cells проецируются в тот же render
  frame через `layoutScrollOffset = -R`. В WORLD_SCROLL относительное движение
  marker↔document содержит ровно одну travel delta;
- `world_cells` — default-off канал `document_trace`: мировая клеточная сетка
  внутри страниц (страницы кратны базовым клеткам) — бледные пер-клеточные
  линии по всему документу, отдельный 12-рёберный бокс canonical-клетки героя и
  модуляция яркости/прозрачности линий по близости героя (Chebyshev-дистанция в
  клетках, латч клетки с гистерезисом 0.15). Rebuild — только по смене латченной
  клетки героя либо документа; сверх cap плотности рисуются длинные линии без
  модуляции. Канал не меняет документ, residency или production state.

## Schematic owner layers

- Morph, Grass, Objects, Trees, Wind, Islands и Cloud читаются через существующие
  provider snapshots и owner-owned schematic source. Production/Simplified/
  Schematic показываются только по реальной поддержке стадии;
- `ownerId` и `layerId` образуют адрес слоя: слои одного owner-а, например Morph
  surface и Objects/environment scatter, не схлопываются только по `ownerId`;
- обычный schematic слой покрывает документ и получает более подробную выбранную
  page/ring в пределах собственного budget. Residency вокруг Hero/камеры остаётся
  owner-local runtime evidence и не проецируется Map;
- один owner рисуется один раз. После подключения schematic descriptor старый raw
  density/hash preview и generic live proxy этого же обычного слоя удаляются;
- provider не меняется: Map не создаёт owner records, physics, config, production
  renderer или второй chunk lifecycle. Один bounded Map-owned pooled renderer
  только потребляет descriptors. Отсутствующий bounded Cloud/Schematic source
  показывает точную unavailable reason, а не генерирует proxy вокруг камеры.

### Display layer stack

- `layer_stack_enabled`, `layer_lift_cells`, `layer_spacing_cells` сохраняются
  identity-preserving и выражены в canonical base cells;
- stack является только presentation-transform внутри World Map. Он не пишет Y-offset
  обратно в authored source, datum identity, owner config, generation или
  `authoredRevision` и не создаёт новый persisted master/config;
- `layer_lift_cells` сдвигает всю authored-группу общим display-only Y offset,
  только пока stack включён;
- `layer_spacing_cells` назначает ровно один динамический slot каждому фактически
  available + включённому presentation identity descriptor-а:
  `descriptor.groupId`, а при его отсутствии `descriptor.key`. Порядок —
  `Morph → Grass → Objects → Trees → Wind → Islands`, затем будущие bounded
  descriptors по стабильной identity. Все channels одного descriptor-а всегда
  используют один slot; `source.ownerId`, `layerId` и `surfaceStackOrder` slots не
  назначают. Поэтому Morph и Objects получают разные Map slots, хотя Objects
  сохраняет runtime owner `morph_mesh`. Ordinal slots равен `1…N`, поэтому
  единственный effective descriptor тоже реагирует на spacing;
- slot применяется одинаковой аддитивной Y-дельтой ко всем datum kinds:
  `scalar / point / volume / ellipsoid / edge / vector`. У edge/vector смещаются
  обе конечные точки, у объёма — центр/все bounds, поэтому относительная XYZ-геометрия
  внутри owner сохраняется;
- production-off owner при `Show disabled layers = Off` не получает slot; при On
  реальный source получает muted slot без включения owner;
- Map `D Off`, все выключенные channels и unavailable source не занимают slot;
  оставшиеся slots пересчитываются компактно. Unavailable Cloud slot не получает;
- `layer_stack_enabled = false` удаляет и lift, и spacing offsets: renderer читает
  точные authored XYZ без stack presentation-offset. `spacing = 0` оставляет только
  общий lift;
- Scoped Reset `Representation` не меняет `layer_stack_enabled`,
  `layer_lift_cells` или `layer_spacing_cells`: они принадлежат `Map Display`.

### Wind и Islands authored preview

- обычный Wind Map слой содержит максимум три fixed AABB `Ground/Mid/Sky` и ровно
  12 внешних рёбер каждого. `BoxGeometry` wireframe, диагонали, residency fragments и
  Near/Mid/Far/Preload здесь запрещены; они остаются только в owner-local
  `Chunks · Wind`/центральном `Chunks D`;
- bounded Wind region использует authored cell bounds; `world_stratum` использует XZ
  документа и фиксированные authored Y bounds. Channels `Ground/Mid/Sky/Vectors`
  управляют реальной geometry; цвета приходят из Wind source metadata;
- три включённых региона дают ровно `36` instanced cylinder edges с owner colors.
  Толщина рёбер равна `0.034` base cell; material прозрачен, не пишет depth и для
  читаемости authored-каркаса проходит поверх Map surface. Диагонали и UV-wireframe
  не добавляются;
- Vectors default Off. Off означает ноль sample calls/instances; On использует
  существующий WorldWind sample API на малой детерминированной lattice с hard cap.
  Толщина/scale принадлежат Map display; `LineBasicMaterial.linewidth` запрещён;
- Description и Schematic evidence Wind всегда различают четыре независимых канала:
  `Map Authored` (эта проекция), `Chunks D` (Region Grid trace),
  `Scene Vectors D` (scene sampler) и `Wind Particles` (production GPU pool).
  Map `D`/Vectors не включают и не выключают три остальных канала;
- Islands используют только `forEachIslandFieldPreviewVolume` и authored root, не
  production records. При неизменных config/document count/XYZ/size/color/order не
  зависят от Camera; Map pool не пересоздаёт geometry/material на refresh;
- overview всего документа рисует цветные `Octahedron` diamond-point proxies с hard
  cap `512`. Острова, пересекающие selected page/detail ring, получают отдельный
  low-poly `Icosahedron` volume proxy с hard cap `128`; UV-sphere wireframe и линии
  между островами запрещены;
- оба island pool прозрачны, double-sided и используют `depthWrite:false`;
  tone mapping для них выключен, поэтому owner hue читается и с внутренней стороны
  detail volume. Muted-вариант уменьшает saturation/opacity, но сохраняет hue;
  owner-level stack offset применяется и к overview, и к detail proxy.
- **P2 — Island detail budget:** текущий общий island `maxTotal` может быть исчерпан
  overview-обходом до попадания selected page/ring в source order. Нужна отдельная
  owner-side резервация detail budget; в этой интеграции Island source/renderer не
  изменяются.

### Representation и выключенные production owners

- Общая collapsed Folder `Representation` содержит по одной collapsed owner Folder,
  динамически созданной из descriptor registry. Строки читают существующий provider
  snapshot live, не создают production Enable и не меняют owner config. В корне Map
  evidence не дублируется;
- Folder/Section/field labels сохраняют English/technical primary. Русское
  напоминание добавляется только для сложного смысла, а русское описание и точная
  unavailable reason не подменяют технические ids/evidence.
- Live-обновление выполняется по событиям owner/map либо лёгкими monitor bindings.
  Полная перестройка `ChunkLayerControl`/Folder и `Pane.refresh()` каждый кадр
  запрещены. Строки Representation и legend swatches обновляются только при смене
  revision/evidence либо не чаще `map.refresh_interval_s`; при выключенной Map или
  закрытой Folder DOM не обновляется. Закрытая группа не хранит stale GUI snapshot
  как источник истины.
- Header `D` каждой owner Folder — только Map-master этой authored-проекции.
  `Production / Simplified / Schematic` доступны только по реальным стадиям provider.
- `Show disabled layers = Off` скрывает authored-слой выключенного production-owner.
  При `On` слой показывается muted, только если deterministic schematic source
  реально доступен. Отсутствие source не заменяется fake geometry: control остаётся
  disabled и показывает точную owner/source reason.
- Недоступный Map debug binding исключён из счётчика и каскада root `D`. Root `D` не
  включает Trees/Cloud без source; доступные descendants и central chunk bindings
  продолжают участвовать без дублирования config/state.
- Canonical ссылки на подробные 2D `Surface Object Records` и `Tree LOD Records`
  ведут в существующий DebugMapDock. `Recorded Map`, второй config и повторный
  records renderer запрещены.

## Канонический landmark

- `WorldLandmark.ts` публикует один readonly каталог descriptor-ов. Каждый landmark
  содержит стабильный `id`, `archetypeId`, authored XYZ и authored AABB до
  `WORLD_SCROLL`;
- первый канонический descriptor — `sun_fly.landmark.central_spire`, archetype
  `sun_fly.landmark.spire`, authored position `(0, 0, 0)`, authored AABB
  `[-4, -1, -4] … [4, 15, 4]`;
- `Sun-FlayApp` хранит один readonly reference на каталог и публикует этот же
  reference scene composition metadata; `WorldMapRuntime` получает его без копии.
  Локальная копия position/bounds, Hero start, teleport target или runtime
  placement state запрещены;
- point-page и AABB-page membership вычисляются только чистым
  `resolveWorldMapPageMembership(layout, subject)` из текущего document layout.
  Точка на общей границе относится к странице с большим индексом; внешний max
  документа находится снаружи. Ненулевой AABB использует half-open max, поэтому
  простое касание соседней page не создаёт ложного membership;
- AABB может принадлежать нескольким страницам. Частичное пересечение возвращает
  clipped bounds и `fullyInsideDocument = false`; полностью внешний/невалидный
  descriptor возвращает пустой список страниц и точную причину;
- scene archetype renderer, физика, Hero/Camera coordinates, placement и teleport
  подключаются отдельными задачами и не меняют этот authored descriptor.

## Overlay Stack: dock-карты на 3D-карте

- Канал `show_dock_overlay` (легенда `Dock overlay`) проецирует живой канвас
  АКТИВНОЙ карты DebugMapDock полупрозрачной плоскостью на 3D-карту; подходят
  только включённые и доступные CPU-карты `world-xz`. GPU viewport и
  `screen-preview` остаются самостоятельными видами Dock; область — field-квадрат
  вьюпорта dock (`getActiveMapOverlaySnapshot`).
- Выбор карты — компактные wrap-табы «Overlay Stack» в Quick Panel → `MAP`
  (сегменты совместимых shortTitle из каталога карт; `Off` выключает канал).
  Неудачная активация не включает `show_dock_overlay`. Активная карта dock и
  есть активный слой стека — второй state не создаётся.
- Текстура обновляется троттлингом (~4 Гц), выключенный канал не опрашивает
  dock. Canvas-контракт Dock (`+fieldZ` вверх, метка N) сохраняется на
  горизонтальной plane: у выделенной CanvasTexture `flipY = false`, поэтому X/Z
  overlay совпадают с мировыми координатами, а не зеркалятся по Z.

## Переключатель карта⇄игра

- Кнопка `MAP` в Quick Panel переключает `editor.enabled` через host
  (`setMapEditorEnabled`): вход — анимированный перелёт камеры (~0.9 с,
  smoothstep) в `editor.map_camera` (или дефолт над выбранной страницей),
  выход — запись текущей позы в `editor.map_camera` (persist в
  `world_map_config`) и pop контекста. При входе из Development Camera host
  восстанавливает её точную позицию, orientation, zoom и настоящий Orbit target;
  при входе из Hero Camera действует штатный hero handoff.
- После перезагрузки в режиме карты host восстанавливает сохранённую позу
  без анимации. При `view_camera = hero` перелёт и запись позы не выполняются.
- Map-контекст всегда устанавливает `followActor = false` и восстанавливает прежний
  follow при pop. Перелёт выполняется в `beforeMainSceneRender`, после keyboard/orbit
  update, одновременно синхронизирует Orbit target и не попадает в Base camera save.
- `Focus actor`, `Reset to actor` и double-click являются отдельными camera-
  командами и всегда читают render actor anchor. Они не зависят от requested
  состояния Hero/Start gizmo. `editor.map_camera` хранится canonical и при
  restore проецируется тем же `layoutScrollOffset`, что document frame.
- XR является верхним контекстом: при входе он фиксирует уже установленную map pose
  и останавливает flight; после XR активная карта летит обратно к своей pose. Если
  MAP выключен внутри XR, точный предыдущий Development-ракурс восстанавливается
  только после XR pop. Pending flight без построенного layout не записывает ложную
  игровую позу в `map_camera`.
- Все host-effects карты используют один effective gate:
  `editor.enabled && mapContextActive && !xrContext`. Поэтому MAP, включённый
  внутри XR, не ставит simulation на паузу, не скрывает production owners, не
  создаёт recipe gizmo и не тратит кадр на projection/overlay до XR pop. Если XR
  временно переключил Orthographic Camera на Perspective, исходная projection
  восстанавливается до возврата dev/map pose.
- Владение камерой/инпутом синхронизируется с `editor.enabled` через единый
  `map_editor`-контекст координатора как при commit, так и покадрово — источник
  изменения не важен (галка ⏻, Quick Panel, Project Save/программный patch).
