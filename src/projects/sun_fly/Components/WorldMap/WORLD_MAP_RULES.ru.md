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
- document/page/selected-page рисуются volume outlines. Dense canonical cell grid
  рисуется только на гранях выбранной страницы и не создаёт 3D boxes на cell;
- Morph height/density семплирует XZ выбранной страницы. Это первая surface
  projection, а не ограничение будущих Islands/Cloud/Wind/Space layers.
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
- опции `selected_layer` строятся из `WorldLayerSnapshotRegistry` через
  `WorldMapRuntime.getLayerOwnerOptions()`; ручной whitelist owners в GUI и в
  normalize запрещён — новый зарегистрированный provider появляется в фильтре
  карты автоматически. Сохранённый фильтр незарегистрированного owner-а остаётся
  выбираемым (`Saved: …`), а не переписывается молча;
- header имеет `[⏻][▦]` слева. `⏻` включает Map Editor mode, `▦` только раскрывает
  локальную верхнюю панель `Map Document / Page Chunks`;
- drawer расположен перед Description и обычными controls. Он редактирует
  `document` того же `WorldMapConfig` и показывает read-only base-cell, World Scale,
  размер документа и выбранную страницу;
- Map Document не является production owner, поэтому `Chunks / Map`, переход в
  центральные `Chunks` и второй projection-builder запрещены;
- runtime chunk overlay остаётся в корневой Map Folder: это диагностика окон
  Morph/Grass/Trees, а не topology документа;
- Quick Panel имеет единый `MAP`-переключатель и совместимые Overlay Stack tabs;
- у GUI есть локальные Info, Debug legend с отдельными Near/Mid/Far/Preload
  channels и Reset по смысловым границам.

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

- `WorldLayerSnapshotRegistry` — единственный каталог Morph/Grass/Trees и будущих owners;
- `MorphMesh.mapProjectionProvider` — low-resolution height + Ground Height Mask без PBR;
- `HeroMapActorSnapshot` — bounds, orientation, heading и velocity без обязательной модели.

Запрещено подменять отсутствующий provider fake chunks, нулевой землёй или локальной
физикой. Недоступный слой остаётся скрытым и показывает причину через snapshot.

## Стоимость

- поверхность ограничена `surface_resolution <= 65` и обновляется по lab interval;
- retained records рисуются четырьмя pooled `InstancedMesh` Near/Mid/Far/Preload;
- ground Tree record-proxy поднимается тем же дешёвым Morph height-sampler, что и
  map surface; это только позиция box-proxy карты и не меняет production Trees;
- `record_limit` ограничивает общую сумму map proxy во всех Near/Mid/Far/Preload,
  а не каждый tier отдельно; production records не удаляются;
- Hero-вектора и контуры зон обновляют постоянные typed buffers без кадрового
  создания geometry, attributes и colors;
- изменение документа перестраивает только pooled line geometry; на обычном кадре
  document grid не аллоцирует и не следует за runtime focus;
- выключенный runtime overlay не опрашивает registry; Morph surface и Hero остаются
  независимо управляемыми projection layers;
- PBR, GLTF, animation mixer, owner density texture и второй lifecycle карта не создаёт;
- при Map Off update немедленно завершается и не опрашивает providers.

Map Document пока не имеет отдельного authored/resident/evicted storage lifecycle.
Выбранная страница — реальная schematic page, остальные страницы — дешёвые рамки.
Будущая страничная подгрузка может расширить этот owner, но не должна превращаться в
Near/Mid/Far production residency и не должна менять base-cell адресацию.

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

## Осевые плоскости и решётка выбранной страницы

- Канал `show_axis_planes` (легенда `Axis planes`) рисует три полупрозрачные
  плоскости-перекрестия через центр выбранной страницы, растянутые на весь
  документ. Цвета — единые осевые токены `WORLD_MAP_COLORS.axisX/axisY/axisZ`
  (X красный, Y зелёный, Z жёлтый); те же токены красят подписи
  `first cell / pages / selected` в панели документа. Видимы только в
  `editor.enabled`.
- Грани выбранной страницы разлинованы клетками (клетка = чанк) по канону
  «плотная решётка только у выбранного»; остальные страницы — рамки.
- Кнопка `Center document on start` сдвигает `first cell` так, чтобы
  `hero_start` рецепта оказался в центре документа, и выбирает страницу
  старта. Стартовая точка мира = `hero_start` рецепта; топология документа
  не меняется.

## Document-driven превью слоёв (W2.6)

- `WorldMapRuntimeSources.previews` — детерминированные сэмплеры владельцев:
  острова (`forEachIslandFieldPreviewVolume` — hash-генератор по мировому
  AABB без residency), лес и трава (публичные density-сэмплеры по field XZ).
  Карта рисует слои по ВСЕМУ документу; residency вокруг камеры остаётся
  отдельным runtime-overlay.
- Превью активны только в `editor.enabled` и `view != production`; пулы —
  три отдельных `InstancedMesh` (эллипсоиды/конусы/тайлы) с цветами
  `previewIsland/previewTree/previewGrass`, кап 4096 на пул, сетка проб
  прореживается stride-ом под кап. Island visitor завершает генератор сразу после
  заполнения пула, а не продолжает скрытый обход. Монитор — `preview proxies`.
- Владельцы не меняются: App оборачивает их публичные чистые функции;
  превью не создаёт records, физику и второй lifecycle.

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
