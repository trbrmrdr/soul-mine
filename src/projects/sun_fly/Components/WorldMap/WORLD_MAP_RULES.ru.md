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
  остаётся одной XZ-плоскостью на выбранном Y и не создаёт 3D boxes на cell;
- Morph height/density семплирует XZ выбранной страницы. Это первая surface
  projection, а не ограничение будущих Islands/Cloud/Wind/Space layers.

## GUI-проекции

- `buildWorldMapGui(..., projection: "visual_world")` показывает editor mode,
  Morph projection и presentation; document topology там не редактируется;
- `projection: "chunks"` — единственное каноническое место настройки 3D-документа
  и runtime chunk overlay;
- обе проекции получают один `WorldMapConfig` и один `onChange`; mirror config нет;
- связь `▦` между `Visual World / Map` и `Chunks / Map` создаёт общий coordinator,
  компонент её не дублирует;
- QuickPanel в первой итерации отсутствует;
- у GUI есть локальные Info, Debug legend с отдельными Near/Mid/Far/Preload
  channels и Reset по смысловым границам.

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
