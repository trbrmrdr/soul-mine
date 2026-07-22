# SunFly: World Map

`WorldMapRuntime` — read-only представление уже существующего мира. Он не является
production owner, не создаёт mirror config и не управляет residency.

## Config и host mode

- канонический storage key: `world_map_config_v1`;
- `editor.enabled` включает режим карты на уровне SunFly host; default `false`,
  поэтому добавление config не меняет текущий production кадр;
- `editor.simulation = paused | live` и `editor.view = schematic | mixed | production`
  описывают композицию host-а, но `WorldMapRuntime` сам не останавливает simulation
  и не скрывает production owners;
- `editor.view_camera = development | hero` и
  `editor.input_owner = inspect | hero | none` используют канонический camera/input
  контракт. `hero + inspect` нормализуется в `hero + none`;
- `enabled` остаётся локальной видимостью map projection внутри уже активного режима.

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
- Map Document фиксирован. Подвижные Hero focus и Near/Mid/Far owner windows
  рисуются поверх него только как runtime overlay;
- Morph и document-preview samplers используют authored/static domain без runtime
  time phase и `WORLD_SCROLL` (`WorldField.worldToAuthoredFieldXZ`, authored root
  островов). Поэтому поверхность, острова, лес и трава не плывут по документу при
  движении мира; подвижными остаются только явно включённые runtime overlays.

## GUI-проекции

- после полной сборки `~ World ~` канонический префикс закрепляется публичным
  rack API в порядке `World Scale → 🗺 Map → SkyBox → CloudField → Layer → Content`;
- опции `selected_layer` строятся из `WorldLayerSnapshotRegistry`; их стабильное
  значение содержит `ownerId/layerId`, поэтому два слоя одного owner-а не
  схлопываются. Ручной whitelist owners в GUI и normalize запрещён. Сохранённый
  адрес незарегистрированного слоя остаётся видимым (`Saved: …`), а не
  переписывается молча;
- `Map` хранит единственный существующий Map Editor `⏻`; настройки документа живут
  в обычной вложенной Folder `Map Document / Page Chunks [D][legend][↺][ⓘ]`;
- inline drawer `[▦]`, повторный Enable и строка `D · trace` внутри Folder запрещены.
  Header `D` использует тот же map debug config, скрывает trace целиком, но не
  стирает выбранные legend channels;
- Folder редактирует `document` того же `WorldMapConfig`, показывает read-only
  base-cell, World Scale, размер документа, page address и выбранную страницу;
- локальный Reset Folder сбрасывает только document/page и собственные trace-поля:
  он не выключает Map Editor, не меняет owner runtime и не сбрасывает весь Map;
- Map Document не является production owner, поэтому `Chunks / Map`, переход в
  центральные `Chunks` и второй projection-builder запрещены;
- document trace показывает document bounds, page grid, selected page, page ring,
  page address и canonical base cells; XZ не подменяет реальную Y/page-height;
- runtime zones/records вынесены в явно отдельную диагностику owners и по умолчанию
  выключены: это не topology документа и не authored preview;
- Quick Panel имеет единый `MAP`-переключатель и совместимые Overlay Stack tabs;
- у каждой смысловой Folder есть локальные Info, точная legend и Reset по её
  собственным границам ответственности.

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

- `WorldLayerSnapshotRegistry` — единственный каталог live layer snapshots;
- существующий `ChunkRepresentationProvider` каждого владельца сообщает
  Production/Simplified/Schematic, availability и точную unavailable reason;
- schematic descriptor/source владельца — единственный источник обычного слоя
  карты. Morph, Grass, Objects, Trees, Wind, Islands и Cloud подключаются только
  при реальной provider capability; `Field · Legacy Diagnostic` новым map owner
  не становится;
- `MorphMesh.mapProjectionProvider` — Height + Ground Height Mask без PBR;
- `HeroMapActorSnapshot` — bounds, orientation, heading и velocity без обязательной модели.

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
- live retained records и zones являются default-off runtime diagnostics. Их
  pooled proxy не подменяет обычный schematic owner layer;
- surface records не рисуются бессмысленными объёмными box-proxy: форма map proxy
  определяется schematic descriptor-ом владельца;
- `record_limit` ограничивает общую сумму map proxy во всех Near/Mid/Far/Preload,
  а не каждый tier отдельно; production records не удаляются;
- Hero-вектора и контуры зон обновляют постоянные typed buffers без кадрового
  создания geometry, attributes и colors;
- изменение документа перестраивает только pooled line geometry; на обычном кадре
  document grid не аллоцирует и не следует за runtime focus;
- выключенная runtime diagnostics Folder не опрашивает live registry; Morph overview,
  schematic owner layers и Hero остаются
  независимо управляемыми projection layers;
- PBR, GLTF, animation mixer, owner density texture и второй lifecycle карта не создаёт;
- при Map Off update немедленно завершается и не опрашивает providers.

Map Document не имеет отдельного authored/resident/evicted storage lifecycle.
Выбранная страница — schematic detail page, остальные страницы — дешёвый overview.
Будущая страничная детализация может расширить map renderer, но не должна превращаться
в Near/Mid/Far production residency и не должна менять base-cell адресацию.

## Camera и input лаборатории

Лаборатория наследует единственную BaseApp Development Camera. Локальные
`OrbitControls`, keyboard listeners и второй `DevelopmentCameraController` запрещены.

Состояния независимы:

- `viewCamera = development | hero` — какой ракурс рендерит кадр;
- `inputOwner = inspect | hero | none` — кто получает gameplay/navigation input.

`development + hero` допустим: свободная камера наблюдает движущегося Hero.
`hero + inspect` нормализуется в `none`. При возврате из Hero Camera восстанавливается
Development Camera. Map runtime не пишет transform Hero; simulated Hero получает input
через production router и обычный Hero lifecycle.

## Решётка, runtime diagnostics и axis overlay

- грани выбранной страницы разлинованы canonical cells по правилу «плотная
  решётка только у выбранного/detail ring»; остальные страницы — дешёвые рамки;
- обычная карта не рисует `show_axis_planes`. Если осевые плоскости действительно
  нужны для отдельного упражнения, они оформляются default-off diagnostic overlay
  со своим явным `D`, а не обычным map layer или частью authored preview;
- `Zones` и `Records` выключены по умолчанию, включаются независимо от authored
  preview и читают только live snapshots. Flat XZ zones запрещены для настоящих
  volume owners; Rocks/Shrubs/Cover и другие surface records не становятся
  объёмными квадратами;
- Hero marker остаётся отдельным Map layer. Его координаты, дальний масштаб,
  placement и teleport не входят в документный или landmark-контракт.

## Schematic owner layers

- Morph, Grass, Objects, Trees, Wind, Islands и Cloud читаются через существующие
  provider snapshots и owner-owned schematic source. Production/Simplified/
  Schematic показываются только по реальной поддержке стадии;
- `ownerId` и `layerId` образуют адрес слоя: слои одного owner-а, например Morph
  surface и Objects/environment scatter, не схлопываются только по `ownerId`;
- обычный schematic слой покрывает документ и получает более подробную выбранную
  page/ring в пределах собственного budget. Residency вокруг камеры остаётся
  отдельной default-off runtime diagnostics;
- один owner рисуется один раз. После подключения schematic descriptor старый raw
  density/hash preview и generic live proxy этого же обычного слоя удаляются;
- provider не меняется: Map не создаёт owner records, physics, config, production
  renderer или второй chunk lifecycle. Один bounded Map-owned pooled renderer
  только потребляет descriptors. Отсутствующий bounded Cloud/Schematic source
  показывает точную unavailable reason, а не генерирует proxy вокруг камеры.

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
  `world_map_config_v1`) и pop контекста. При входе из Development Camera host
  восстанавливает её точную позицию, orientation, zoom и настоящий Orbit target;
  при входе из Hero Camera действует штатный hero handoff.
- После перезагрузки в режиме карты host восстанавливает сохранённую позу
  без анимации. При `view_camera = hero` перелёт и запись позы не выполняются.
- Map-контекст всегда устанавливает `followActor = false` и восстанавливает прежний
  follow при pop. Перелёт выполняется в `beforeMainSceneRender`, после keyboard/orbit
  update, одновременно синхронизирует Orbit target и не попадает в Base camera save.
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
