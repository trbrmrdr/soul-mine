# Sun Fly: chunk-system

Этот документ фиксирует текущее состояние chunk-системы в `sun_fly` по реализованному
коду и канонический план перехода от плоского `WorldField XZ` к объёмным XYZ-владельцам.
Разделы с пометкой **проектируемый контракт** не означают, что runtime уже реализован.

## Главная идея

- `WorldField` стал единым runtime-слоем земли.
- Чанки хранят CPU-данные рельефа, а GPU читает texture, собранную из этих же данных.
- `Hero`, `MorphMesh`, `Grass`, `Particle` и debug читают один и тот же слой поля.
- `frequency` отвечает за spatial scale шума, а scroll мира живёт в мировых единицах и больше не должен менять воспринимаемую скорость из-за `frequency`.

## Основные файлы

- `src/projects/sun_fly/Components/WorldField/WorldField.ts`
  Центральный менеджер поля: хранит конфиг, текущее окно чанков, surface texture, CPU sampling и общий набор uniform.
- `src/projects/sun_fly/Components/WorldField/WorldFieldGenerator.ts`
  Генератор окна и отдельных чанков.
- `src/projects/sun_fly/Components/WorldField/WorldFieldGenerationConfig.ts`
  Backward-compatible runtime-настройки bounded generation scheduler: frame budget,
  размер sample-batch, cap завершений за кадр и лимиты in-memory LRU. Эти значения
  не входят в identity данных чанка.
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunk.ts`
  Носитель данных одного чанка: матрица каналов (`channels`, `heights` — alias
  канала `height`), размеры, resolution, sampling всех каналов.
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunkChannels.ts`
  Чистое ядро каналов: рецепт, ключ fingerprint, layouts, прерываемый
  `WorldFieldChunkChannelSampler` и точечные аналитические функции каналов.
  Не импортирует three.js values/DOM/owners — его разделяют main thread и Worker.
- `src/projects/sun_fly/Components/MorphMesh/heightFieldKernel.ts`
  Three-free ядро высоты (perlin3d, seed-смещения, `StaticHeightSampler`);
  `heightField.ts` реэкспортирует его и добавляет только Vector-обёртки.
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunkWorker.ts`
  Worker-entry этапа 4.2: исполняет то же ядро пачками, без очереди приоритетов,
  публикации и LRU. Собирается отдельным chunk-ом
  `projects/sun-fly/sun-fly.worldfield-chunk-worker.js` через
  `createWorldFieldChunkWorker.js` (нативный `new Worker(new URL(...))`).
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunkWorkerProtocol.ts`
  DTO Worker-а: spec → transferable буфер каналов; без three.
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunkWorkerPool.ts`
  Main-thread клиент Worker-а: пачки, in-flight, drain готовых буферов,
  `unpackWorldFieldChunk`, отказ → fallback.
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunkPersistentCache.ts`
  Opt-in третий уровень кэша (IndexedDB) под LRU: lookup пачкой, put пачками
  вне кадра, бюджет с вытеснением по `touched`, инвалидация по fingerprint.
  Никогда не источник правды.
- `src/projects/sun_fly/Components/WorldField/WorldFieldDebugView.ts`
  Scene-debug для сетки чанков, центра, sample points, start points и preview texture.
- `src/projects/sun_fly/Components/WorldField/ChunkLayerControl.ts`
  Общий composition-контракт chunk-aware слоя: один настоящий config/callback владельца, локальная/центральная/Quick UI-проекции и единый snapshot/actions API.
- `src/projects/sun_fly/Components/WorldField/ChunkWindowGui.ts`
  Общий компактный редактор интервалов `0→Near→Mid→Far`; хранится только редактируемая внешняя граница.
- `src/projects/sun_fly/Components/WorldField/ChunkLayerTraceView.ts`
  Общая лёгкая planned-layout трассировка Morph/Grass/Objects/Trees/Wind Particles: один
  `LineSegments` draw call, полная сетка зон и optional привязка углов к высоте
  `WorldField`, без создания production instances.
- `src/projects/sun_fly/Components/WorldField/ChunkTraceGeometry.ts`
  Общий геометрический слой всех chunk-trace: писатель 12-рёберного бокса,
  писатели клеточной решётки XZ/XYZ с cap на число делений и пул Float32-буферов.
  BoxGeometry wireframe и диагональные рёбра запрещены.
- `src/projects/sun_fly/Components/WorldField/ChunkTraceHeroProbe.ts`
  Общий owner-scoped `Hero Probe`: boolean-поле Debug Display и additive
  hero-centric topology владельца с deterministic domain/band-alpha
  пересечениями без второго residency/runtime/production geometry owner.
- `src/projects/sun_fly/Components/WorldField/ChunkTraceDebugFields.ts`
  Общие Focus Cell, Effective-зоны и Schmitt-латч. Старый взаимоисключающий
  `Grid Anchor: world | hero` больше не является пользовательским контрактом;
  его save-ключи читаются только однократной миграцией в `Hero Probe`.
- `src/projects/sun_fly/Components/WorldField/ChunkVolumeTraceView.ts`
  Общий volume trace объёмных владельцев: вложенные Near/Mid/Far/Preload
  XYZ-рамки по 12 рёбер, цвета только `CHUNK_TIER_COLORS`, rebuild только по
  state key, непрерывное движение — transform корня. Остров использует тонкий
  подкласс `IslandFieldVolumeTraceView`; Wind Region Grid расширяет этот класс
  локальными надстройками.
- `src/projects/sun_fly/Components/WorldField/ChunkGuiCoordinator.ts`
  Центральные tabs `Morph / Grass / Objects / Trees / Wind / Islands` и двусторонняя навигация.
- `src/projects/sun_fly/Components/WorldField/WorldLayerSnapshot.ts`
  Реализованный read-only runtime-срез владельца для Chunks, debug, карт и MapEditor.
- `src/projects/sun_fly/Components/WorldField/WorldLayerSnapshotRegistry.ts`
  Scene-level каталог providers по `ownerId + layerId`; второй runtime не создаёт.
- `src/projects/sun_fly/Components/WorldField/ChunkPresenceLifecycle.ts`
  Реализованная обратимая линейная фаза retained record без curve/LOD/spawn.
- `src/projects/sun_fly/Components/WorldField/WORLD_LAYER_RUNTIME_RULES.ru.md`
  Канонические правила snapshot, lifecycle, debug coverage и World Map Laboratory.
- `src/projects/sun_fly/Components/WorldMap/WorldMapRuntime.ts`
  Read-only Map-owned проекция: low-resolution Morph Height/Noise·Mask/Combined
  всего документа с detail выбранной page/ring, owner schematic descriptors
  Morph/Grass/Objects/Trees/Wind/Islands/Cloud, Hero marker и canonical landmarks.
  Карта не сканирует live residency/records и не владеет production residency,
  PBR, GLTF, physics или вторым chunk lifecycle.
- `src/projects/sun_fly/Labs/WorldMapLab`
  Первая отдельная лаборатория общей карты. Использует единственную BaseApp
  Development Camera и независимые `viewCamera` / `inputOwner`.
- `src/projects/sun_fly/Components/IslandField/IslandField.ts`
  Первый production sparse XYZ owner: stable records, Near/Mid/Far/Preload, record cap,
  Production-Focus (Hero) residency + tier-based geometry allocation, camera-frustum
  visibility и закрытые top/side/bottom shell meshes.
- `src/projects/sun_fly/Components/ChunkHelper.ts`
  Хелперы, которые подгоняют локальные окна травы/частиц/деревьев под реальное окно чанков.
- `src/projects/sun_fly/Components/MorphMesh/MorphMesh.ts`
  Основной GPU-клиент chunk-системы. Сам мир не генерирует, а только отображает.
- `src/projects/sun_fly/Components/MorphMesh/heightField.ts`
  Общая CPU-формула высоты. `WorldFieldGenerator` использует из неё `heightValueStatic()`.

## Как устроены чанки

- Координаты чанков считаются в field-space, а не напрямую в world-space.
- Центр окна считается через `WorldField._getFieldCenterPosition()`.
- Индекс чанка сейчас вычисляется как `Math.round(worldAxis / chunkSize)`.
- Один чанк хранит:
  - `chunkX`, `chunkZ`
  - `centerX`, `centerZ`
  - `size`
  - `resolution`
  - `px`
  - `channels: WorldFieldChunkChannel[]` — матрица слоёв одной cell; `heights`
    остаётся прямым alias-ом канала `height`
  - `minHeight`, `maxHeight`, `revision`
- Высота внутри чанка берётся через треугольную интерполяцию `sampleHeightWorld()`.
- Остальные каналы читаются bilinear по своей решётке `sampleChannelAt(id, x, z)`.
- Нормаль отдельно не хранится: `sampleNormalWorld()` вычисляет её по соседним height-samples.

### Граница текущей реализации

- Production `WorldFieldChunk` имеет identity только `(chunkX, chunkZ)` и хранит
  поверхность, а не куб воздуха. Это 2.5D-сетка: внутри XZ-ячейки хранится функция
  высоты, но нет `chunkY`, объёмных records или вертикального streaming.
- Production-представление WorldWind использует настоящий packed XYZ Region Grid
  с fixed-height cells, Ground/Mid/Sky records и Near/Mid/Far/Preload residency.
  Старый `WorldWindVolumeLayout` с размером Y-ячейки от
  `(max_height - min_height) / vertical_cells` остаётся только как явно
  обозначенный `Legacy Slab · Migration`, а не каноническая volume-grid.
- `CloudScreenPass` является fullscreen raymarch непрерывного world-space slab. Его
  `chunk_window`, Near/Far и screen bounds ограничивают sampling/качество, но не
  создают production cloud chunks. В experimental path Upper и Island имеют
  независимые padded AABB для conservative active-camera frustum demand; включение
  немедленное, выключение задержано на `150 ms`.
- Frustum culling Morph/Grass/Trees уменьшает число draw submissions, но не является
  выгрузкой данных: buffers, retained records и fullscreen passes могут оставаться в
  памяти. Если камера высоко и смотрит вниз, поверхность всё ещё попадает во frustum.

## Проектируемый контракт XYZ-чанков

Этот раздел является главным правилом для будущих объёмных систем. Его вводят
поэтапно; текущие XZ-владельцы нельзя массово переносить на XYZ в задаче ветра.
`WorldVolumeGrid` является только общим координатным/residency-контрактом. Он не
владеет объектами, не заменяет `WorldField.activeChunks` и не переносит runtime
streaming в GUI-класс `ChunkLayerControl`.

### Оси, origin и стабильная identity

- `XZ` всегда означает горизонтальную плоскость мира, `Y` — вертикальную высоту.
- Единственный origin решётки — `WorldField.origin`. `WorldField (0,0,0)` должен
  отображаться в debug и не переезжать к Hero или Camera.
- Базовая клетка имеет `base_cell_size = WorldField.chunkSize`. Каноническая базовая
  высота также равна `base_cell_size`, поэтому базовый volume chunk является кубом.
  Владелец может агрегировать несколько соседних базовых кубов в один batch, но их
  logical IDs и границы остаются базовыми; произвольное растягивание клетки диапазоном
  `min/max` запрещено.
- Identity объёмной клетки — целочисленный `(cellX, cellY, cellZ)`. XZ использует
  существующий center-index контракт `round(layoutAxis / cellSize)`. Y использует тот
  же center-index контракт `round((worldY - originY) / cellHeight)`. Границы клетки
  находятся на `index ± 0.5` её размера.
- `WORLD_SCROLL` меняет world-to-layout transform через общий unwrapped offset, но не
  пересеивает identity. Hero/Camera выбирает только центр активного окна. Anchor не
  является origin и не меняет координаты уже существующих клеток.
- Если в будущем появится вертикальный world-scroll, он сначала добавляется в общий
  WorldField layout-transform. Отдельный Y-offset внутри Wind/Cloud/Grass запрещён.

### Три независимых уровня: Grid, Region и Residency

Объёмная система не хранит один изменяемый slab вокруг Hero. Она разделяет три разных
понятия, которые запрещено объединять одним `min/max/Y Cells` control:

1. `WorldVolumeGrid` — единая бесконечная адресная решётка одинаковых мировых кубов.
2. `WindRegion` — неподвижная область мира, в которой назначен конкретный профиль
   ветра: `Ground`, `Mid`, `Sky` либо будущий локальный профиль.
3. `Residency` — пересечение клеток этих областей с Near/Mid/Far/Preload demand вокруг
   Hero или Camera. Оно решает, что сейчас загружать/показывать, но не двигает область.

Поэтому подъём Hero меняет его focus cell и цвета/состав residency. Координаты,
границы и центр `WindRegion` остаются на месте. Визуально Hero приближается к области,
входит в неё и улетает из неё; область не следует за персонажем по Y.

### Размер клетки, положение области и её охват

- Размер базового куба читается из общего `WorldField.chunkSize`. Отдельный Wind
  control не может растянуть его ни по XZ, ни по Y. Изменение общего размера чанка —
  отдельная topology-операция всего мира, а не настройка высотного слоя ветра.
- Число клеток всегда меняет **охват**, а не размер клетки. Например, при базовом
  размере `5` окно `7×7×7` занимает `35×35×35 world units`; каждая клетка всё равно
  остаётся кубом `5×5×5`.
- Целевая конфигурация не использует `Min Height / Max Height` для построения сетки.
  Положение области задаётся целыми координатами глобальных клеток, а UI показывает
  рядом вычисленные world-space границы.
- Для понятной вертикальной настройки регион хранит `base_cell_y` — индекс первой
  клетки — и `height_cells` — количество кубов вверх. Его нижняя/верхняя границы и
  центр являются read-only resolved значениями. Менять `height_cells` разрешено: это
  добавляет или удаляет целые кубы, не пересчитывая остальные cell IDs.
- Ограниченная область дополнительно хранит `center_cell_x/z` и `size_cells_x/z`.
  Атмосферная страта может объявить `coverage = world_stratum`: тогда её Y-диапазон
  остаётся фиксированным, а в XZ планируются только клетки текущего residency-окна.
- Координаты и размеры региона снапаются к общей решётке. Свободные world-space
  offsets, отдельный Y origin и дробная высота клетки внутри Wind запрещены.
- UI дополнительно показывает `Ground end → Mid start` и `Mid end → Sky start` как
  `gap / touch / overlap` в клетках и world units. Никакой скрытой автоподгонки при
  drag нет; явные actions `Fit Ground to Surface`, `Fit Sky to Cloud` и
  `Stack without gaps` один раз записывают snapped cell bounds.

Целевой минимальный record:

```ts
type WindRegion = {
    id: string;
    enabled: boolean;
    profile: "ground" | "mid" | "sky" | "local";
    coverage: "bounded" | "world_stratum";
    center_cell_x: number;
    center_cell_z: number;
    size_cells_x: number;
    size_cells_z: number;
    base_cell_y: number;
    height_cells: number;
    edge_fade_cells: number;
    priority: number;
};
```

`Ground / Mid / Sky` являются тремя начальными records одного registry, а не тремя
жёстко прошитыми mesh. Поэтому debug может показывать их одновременно, у каждого есть
свои фиксированные координаты и размеры, а позже можно добавить несколько локальных
областей одного профиля. При overlap resolver использует `priority` и нормализованный
`edge_fade_cells`; порядок draw не должен тайно определять физику.

Registry хранит только дешёвые metadata и доступен canonical sampler независимо от
Camera/debug. Residency материализует лишь пересечение region bounds с interest Hero /
Camera. Camera может запросить визуализацию удалённой области, но не может изменить
ветер, который получает Hero; LOD никогда не становится gameplay-переключателем.

### Физический профиль не является Region или LOD

Нужно всегда показывать три независимые классификации:

1. `Region` — какой зарегистрированной области принадлежит клетка.
2. `Surface / Free Air / Cloud` — физические веса sample-а внутри области.
3. `Near / Mid / Far / Preload` — качество/residency относительно focus cell.

Правила физических профилей сохраняются:

- `Surface` считается относительно фактической terrain height. Полная зона и fade
  задаются `surface_full_height / surface_fade_height`; поэтому её граница повторяет
  рельеф и не обязана быть горизонтальной плоскостью.
- `Cloud` читает только `resolveCloudFieldVerticalBounds`: `bottom/top` вычисляются из
  CloudField `altitude/height/ground clearance`, а `cloud_fade_height` задаёт мягкую
  внешнюю границу.
- `Free Air` заполняет остаток между Surface и Cloud. Назначенный региону профиль может
  менять коэффициенты этих весов, но не создаёт новую координатную сетку.
- Debug имеет явный selector `Color by: Region | Physical Domain | Residency`. Цвета
  профиля/региона, физических Surface/Air/Cloud весов и Near/Mid/Far запрещено смешивать
  в одной легенде.

### Near / Mid / Far в XYZ

- Focus использует тот же глобальный `(cellX, cellY, cellZ)`, что и регионы. Базовый
  режим задаёт полные нечётные кубические окна `Near / Mid / Far`; Quick показывает их
  как `3×3×3`, `7×7×7`, а не как отдельную произвольную мировую высоту.
- Если profiling потребует более дешёвую вертикаль, Advanced может отдельно задать
  целые `window_xz` и `window_y`. Это всё ещё количества фиксированных кубов, а не
  scale или `min/max` slab. Начало следующей зоны вычисляется из предыдущей.
- Planned outline всех включённых регионов виден одновременно. Resident cells — только
  пересечение fixed region cells с focus windows; для `world_stratum` XZ-граница
  определяется самим focus window.
- Итоговый tier определяется более дальней осью: `tier = max(tierXZ, tierY)`. Клетка
  у края фиксированного региона становится Near, если Hero находится рядом с ней;
  геометрический центр региона не является центром LOD.
- При приближении сначала появляется Preload/Far, затем Mid/Near. На выходе действуют
  edge fade и hysteresis. Пересечение старого и нового окна переиспользуется; меняется
  только входящая/уходящая оболочка.
- `surface_shell` owner не получает фиктивные Y-копии. Morph/Grass/Objects/Trees
  используют отдельную altitude policy и сохраняют свою XZ identity.

### Типы владельцев

Каждый chunk-aware owner обязан объявить один пространственный тип:

- `surface_2d` — только WorldField height-data и другие поля, определённые на XZ.
- `surface_shell` — MorphMesh, Grass, Surface Objects и Trees. Это capability
  `Surface XZ Grid` плюс опциональная `Surface Vertical LOD Policy`: владельцы
  сохраняют XZ records и terrain height, а вертикальная оптимизация меняет
  representation/visibility поверхности. Она не создаёт пустые Y-чанки и не
  выдаётся за `volume_3d`.
- `volume_3d` — IslandField placement, Wind Particles и будущие
  dust/air/space/gameplay volumes. Это отдельная capability настоящей XYZ-grid:
  стабильные `(cellX, cellY, cellZ)` identities и раздельные XZ/Y окна.
- `fullscreen_field` — текущий CloudScreenPass. Он семплирует непрерывное поле внутри
  world-space slab и получает общий spatial/domain snapshot, но не называется
  production chunk-storage до появления реальных brick records.
- `global_analytic` — физика World Wind. Она доступна в любой позиции без streaming;
  volume chunks сначала управляют только визуализацией/debug. Генерируемый cache ветра
  добавляется лишь при доказанной необходимости persistence или gameplay state.

Spatial capability объявляется owner-ом и не выводится из текущего количества
records/draw calls. `Owner Off`, нулевой output либо ещё не созданные production
buffers не означают `capability unavailable`: canonical planned debug остаётся
доступен, если owner публикует deterministic config/source. Runtime-grid нельзя
останавливать, замораживать или переадресовывать ради debug. Canonical reference
grid независима от active residency и никогда не становится вторым runtime.
Уточнение: этот запрет — про runtime-решётку (residency, retained records,
seeds, lifecycle). Additive `Hero Probe` является только второй low-alpha
проекцией общей trace-геометрии владельца и runtime-решётку не читает и не
трогает.

### Реализованный общий adapter-контракт

`WorldLayerSnapshot`, `WorldLayerSnapshotRegistry` и `ChunkPresenceLifecycle`
реализованы как общий foundation. В `Sun-FlayApp` зарегистрированы Morph
surface/scatter, Grass ground/island и Trees ground/island providers. Snapshot не заменяет
`ChunkLayerControl`: первый публикует production evidence, второй остаётся GUI-проекцией.

Один owner может публиковать несколько независимых `layerId`: Morph surface является
`carrier/none`, а Morph scatter — `retained_records/record_presence`. Hero не является
world-layer и подключается к карте отдельным actor snapshot. Полный контракт,
классификация Grass/Trees/Islands/Wind/Cloud и правила Map находятся в
`Components/WorldField/WORLD_LAYER_RUNTIME_RULES.ru.md`.

Canonical Production Focus подключён единым integration pass (этап 2, 2026-07-25):
`Sun-FlayApp` сэмплирует один snapshot за кадр и раздаёт его IslandField, WorldWind,
Trees (`worldVisualLab.update(..., productionFocus)`), Morph/Scatter
(`setProductionFocus`, не липкий) и Grass (hero-якорь vertical tier/trace). Полный
coverage ledger «кто на ProductionFocus, роль камеры, намеренные исключения
(CloudField, Map, island-слои через records IslandField)» — в
`WORLD_LAYER_RUNTIME_RULES.ru.md` §3.1; documented camera-exception не потребовался
ни одному owner.

**Вывод паспорта Surface Objects:** это не отдельный runtime-owner, а chunk-aware
слой `MorphMesh.environment.scatter`. Его config/apply/save, production records и
snapshot остаются у MorphMesh под существующей парой
`morph_mesh/environment_scatter`; отдельные `ownerId`, world-port и snapshot-adapter
не создаются.

Generic scatter Representation публикует asset-free schematic source. Composition
подключает его к единственному Map-owned pooled renderer через
`WorldMapSchematicLayerDescriptor`; provider, config и records остаются у Morph.
`Surface Object Records` в Debug Map Dock остаётся отдельной подробной production-
диагностикой и не рисуется World Map вторым preview-путём. Это не меняет
классификацию и не разрешает создавать owner `objects`.

У retained record четыре render-фазы: `hidden / entering / resident / retiring`.
`planned/preload/prepared` остаются отдельными eligibility/resource состояниями;
released record уже не публикуется. Frustum меняет только submission, LOD — только
качество, `SeamlessSpawnContract` — только появление объектов внутри record.

### Общий snapshot будущего volume-control

Расширение `ChunkLayerControl` должно публиковать, не дублируя owner config:

- `spatial_type`, global `origin`, focus source и текущий focus cell `(x,y,z)`;
- read-only `base_cell_size` и resolved world bounds базового куба;
- registry всех `WindRegion`: placement, profile, coverage, priority и resolved bounds;
- XYZ-окна Near/Mid/Far/Preload и их фактический world-size;
- отдельно `planned_region_cells`, `resident_cells`, `visible_cells` и pool usage;
- `domain_bounds`: terrain-relative Surface и world-space Cloud bottom/top/fades;
- edge fade, hysteresis и availability с причиной;
- отдельные flags 3D trace и 2D slice map.

Quick `CHK` показывает только master, выбранный регион, `Show All Regions`, compact
Near/Mid/Far windows и точную ссылку. `base_cell_size`, placement/extent всех регионов,
границы профилей и мониторы остаются у owner и в центральном `Chunks`.

### Debug-контракт объёма

- Главный volume debug — world-space XYZ trace, а не плоская Debug Map. Он показывает
  origin `0,0,0`, координаты focus cell, размер базового куба, целочисленные координаты
  и fixed bounds **всех** включённых Ground/Mid/Sky/Local регионов одновременно.
- `Selected Region` только усиливает линии и подписи выбранной области. Он не скрывает
  остальные области. Отдельный `Show All Regions` может отключить общий обзор ради
  локальной проверки, но не меняет physics или particle placement.
- Planned region bounds, samples фактических residency shells и particle samples — три
  независимых debug-канала. В `Color by Residency` Near/Mid/Far показывают
  visible eligibility, а Preload — resident/prepared shell; в `Color by Profile` видно
  назначенный каждой области Ground/Mid/Sky profile.
- Реализованный Region Grid показывает residency не только вложенными bounds, но и
  одним ограниченным `Points` buffer: Near/Mid/Far/Preload считаются
  непересекающимися shells, focus cell рисуется отдельно. Большой объём получает
  детерминированный subsampling до hard cap без JS-record на каждый куб.
- Высотные границы Surface/Cloud рисуются отдельно от кубической сетки. Surface trace
  следует sampled terrain; Cloud bottom/top являются world-space planes. Info выводит
  численные `start..end`, толщину и fade каждого домена. Core Cloud slab, внешний
  wind-profile fade и visual raymarch softness показываются разными границами.
- Если Cloud renderer выключен, но сохранённый slab всё ещё используется атмосферным
  resolver-ом, debug явно пишет `Cloud bounds retained · renderer off`, а не выдаёт
  домен за работающий cloud draw.
- Сетки всех регионов объединяются в один кешированный `LineSegments` buffer. Их
  world transform не следует за focus по Y; geometry перестраивается только при
  изменении registry/topology. Residency colors/ranges обновляются лишь при переходе
  focus через cell boundary. Debug-off не обходит клетки и не создаёт массивы.
- 2D Debug Map показывает один выбранный Y slice или named region/profile. `Slice`
  является только высотой sampling плоской карты и Scene Vectors; он не выбирает и не
  перемещает 3D region trace. Накладывать все высоты в один Overlay запрещено.
- Planned cells видны независимо от production enable/density/frustum. Resident и
  visible cells являются отдельными evidence-каналами и не вырезают planned trace.

### Вертикальная видимость surface-систем

Отдельная последующая задача вводит общую `SurfaceVerticalVisibilityPolicy`:

- один `WorldVisibilityContext` на кадр публикует render camera/frustum, Hero, высоту
  над фактической поверхностью, вертикальную скорость и teleport-state;
- расстояние считается от Camera/Hero до фактической поверхности, а не просто от
  `WorldField.origin.y`, но altitude не является самостоятельным hard-cull: при взгляде
  вниз дальняя поверхность может оставаться видимой в coarse LOD;
- Near/Mid/Far visibility имеет fade и hysteresis, чтобы подъём/снижение около границы
  не включали слой каждый кадр;
- первый этап меняет только detail/render/update demand, сохраняя XZ records; полный
  suspend разрешён лишь когда padded bounds слоя действительно вне camera demand;
- следующий этап может приостанавливать grass animation, освобождать тяжёлые Near GLTF
  деревьев или сокращать локальное окно, но только по отдельным owner-профилям;
- Morph, Grass, Objects и Trees мигрируют и измеряются по одному. Общий switch, который
  одновременно меняет все production owners, запрещён.
- Каноническая реализация policy — `Components/WorldField/SurfaceVerticalLodPolicy.ts`
  (tier `near/fit/far/off` по |Y-дистанции| canonical Hero до поверхности в клетках —
  амендмент §3.1, этап 1.3; камера осталась только frustum/visibility — гистерезис
  Шмитта, плавный вес детализации). Подключены: Trees (asset tier + detail weight),
  Grass (weight → alpha coverage добавочных roots поверх стабильного префикса,
  `off` гасит draw без освобождения буферов), MorphMesh (tier понижает пер-band
  разрешение секторов штатной пересборкой по stateKey; `off` остаётся Far —
  поверхность не исчезает), Surface Objects (hero-height tier меняет реальную
  geometry/detail и draw visibility без reseed XZ records).

Frustum остаётся дополнительным camera-test внутри активной residency и не заменяет
altitude policy или освобождение памяти. Fullscreen Cloud pass использует отдельный
локальный demand-helper только для пропуска raymarch, когда оба его interval вне камеры.

### Производственные ограничения

- Нельзя создавать JS-object на каждую ячейку плотного `XZ × Y` объёма. Wind сохраняет
  фиксированный GPU pool и вычисляет cell/slot identity в shader; CPU хранит только
  компактный layout snapshot и изменившиеся edge ranges.
- Бюджет true-volume слоя считается как `window_x × window_z × window_y`; GUI обязан
  показывать planned cell count до commit и блокировать размер сверх owner cap.
- На переходе клетки переиспользуется пересечение. Входящие/уходящие slabs имеют
  fade/hysteresis; полный rebuild на каждом кадре полёта запрещён.
- Domain sampling, density и wind phase не входят в topology key. Изменение физики
  обновляет uniforms/samplers, но не пересоздаёт решётку.
- Debug, resident records, visible draws и physical samples имеют отдельные мониторы,
  чтобы уменьшение draw calls не выдавалось за освобождение памяти.

### Порядок внедрения

1. **Baseline:** записать p95 CPU/GPU, draw calls, instances, retained records/bytes,
   rebuilds и allocations для земли, полёта вверх/вниз и взгляда обратно на землю.
2. **Каноническая решётка:** добавить read-only `WorldVolumeGrid` и проверить в
   реальном браузере границы, отрицательные coordinates, WORLD_SCROLL и переходы
   по Y. Маленький unit-test допустим только для чистой координатной математики,
   если тот же инвариант нельзя надёжно доказать browser-сценарием. Production
   owners пока не менять.
3. **Region registry и world trace:** создать opt-in records Ground/Mid/Sky, разместить
   их в целых global cells и одним debug draw показать все fixed bounds, origin, focus
   и resolved world-size. Текущий single slab оставить как `Legacy Slab`.
4. **Residency planner:** пересекать каждый регион с XYZ Near/Mid/Far/Preload окнами,
   обновляя ranges только при смене focus cell. Сначала это planned/debug evidence без
   влияния на физический sampler и particle pool.
5. **Wind Particles adapter:** перевести один GPU pool с `min/max ÷ Y Cells` на stable
   `(regionId, cellX, cellY, cellZ, slot)` и packed resident ranges. Legacy сохраняется
   для сравнения; conservative frustum-test не уничтожает pool.
6. **Профили и домены:** связать regions с Ground/Mid/Sky profiles, показать numerical
   Surface/Cloud bounds и независимый `Color by Region / Physical Domain / Residency`.
   Глобальный аналитический World Wind остаётся fallback до явного принятия режима.
7. **Surface altitude policy:** отдельными задачами подключить Morph, Grass, Objects и
   Trees к вертикальному fade/hysteresis и измерить draw/update/memory каждого owner.
8. **Cloud adapter (реализовано):** Upper и Island опубликованы как два interval
   `fullscreen_field`; независимый conservative frustum-test пропускает raymarch,
   только когда оба padded AABB вне camera demand. Он не создаёт/выгружает chunks;
   brick streaming вводится только если profiling покажет пользу.
9. **Generated volumes (первая итерация реализована):** `IslandField` добавляет sparse
   XYZ records, deterministic generation/reuse, Near/Mid/Far/Preload и отдельный
   record budget. Grass/scatter/physics adapters остаются следующими задачами.

Текущий статус `world_regions_v1`: этапы 2–6 реализованы. Один GPU pool хранит
packed resident ranges до Preload со stable identity
`(regionId, cellX, cellY, cellZ, slot)`; Far остаётся видимой границей. Visual overlap
выбирает владельца по priority/stable region id. Обычный переход на одну
клетку сохраняет пересечение и меняет только входящую/уходящую plane; быстрый
пролёт покрывается bounded swept Preload, а Schmitt hysteresis на границе убирает
ping-pong при остановке и реверсе. При нехватке cap `sparse_pool` выбирает
глобально выровненную XYZ-подрешётку: одни и те же world cells/slots не перенумеровываются
из-за изменения общего cell count.

Каждый Region record явно ссылается на профиль Ground/Mid/Sky. Region, Profile,
Physical Domain и Residency остаются независимыми классификациями: trace показывает
`Region / Profile / Residency`, а samples —
`Appearance / Region / Physical Domain / Residency / Strength / Density`. Runtime публикует
численные Surface/Cloud bounds и раздельные residency/frustum/altitude-policy counters.
Профиль — metadata региона, а не LOD и не физический домен; физика `global_analytic`
на этом этапе не изменена.

Критерии приёмки каждого этапа:

- одинаковая мировая точка всегда возвращает один `(x,y,z)` независимо от Camera;
- изменение region height/window count добавляет целые клетки и не растягивает уже
  существующие;
- debug одновременно показывает Ground/Mid/Sky bounds, их cell coordinates и
  XZ/Y Near/Mid/Far;
- при `base_cell_size = 5` окно `7×7×7` измеряется как `35×35×35`; переключение
  Selected Region и 2D slice не меняет эти world bounds;
- движение Hero внутри одной клетки не меняет topology revision; пересечение одной
  X/Z/Y границы обновляет только одну входящую и одну уходящую plane;
- подъём через Ground→Mid→Sky меняет residency относительно Hero, но region IDs,
  fixed bounds и particle seeds сохраняются;
- переход через XZ или Y boundary сохраняет пересечение и мягко меняет только edge;
- быстрый пролёт использует swept preload, а остановка/реверс около границы не создаёт
  ping-pong благодаря hysteresis;
- при Debug Off нет дополнительных draw calls, sampling и per-frame allocations;
- высокая камера отдельно показывает, что было отсечено frustum, altitude policy и
  residency, а не объединяет их в один счётчик.

## Поток данных по кадру

1. `Sun-FlayApp` создаёт один `WorldField` и передаёт его в `MorphMesh`.
2. `MorphMesh.prepareFrameState()` синхронизирует `WorldField` из своих runtime-параметров:
   - `amplitude`
   - `frequency`
   - `speed`
   - `time`
   - `fieldOffset`
   - `origin`
3. `WorldField.sync()` обновляет фазу мира и при необходимости планирует новое окно;
   тяжёлые entering-чанки в этом вызове синхронно не строятся.
4. После финального `ProductionFocus` кадра `Sun-FlayApp` ровно один раз вызывает
   bounded generation-step. Он продолжает resumable jobs и публикует не более одного
   согласованного snapshot данных за кадр.
5. Surface texture обновляется только для завершённых entering/изменённых регионов.
   Вызовы demand от `MorphMesh` и `CloudScreenPass` читают опубликованный snapshot и
   не являются вторыми scheduler-step.
6. `MorphMesh`, `Grass`, `Particle`, `Threes` получают одинаковые uniforms через `bindMaterialUniforms()`.
7. `Hero` и другие CPU-клиенты читают ту же землю через `queryPoint1xN()` / `sampleHeightWorld()` / `sampleNormalWorld()`.

Morph Terrain Alpha с источником `Height` также публикуется в `WorldField` как
общий `Ground Height Mask`. Это не новая карта: CPU-потребители получают значение
через `sampleGroundHeightMaskAtField()`, а материалы — параметры той же формулы
через `bindMaterialUniforms()`. Grass использует поле только при явно выбранном
`Height` или `Height × Density`; режим `Off` сохраняет старые пресеты. Surface
Objects и World Visual Lab Trees используют тот же CPU sampler при создании
chunk records, поэтому отдельной distribution texture и per-frame noise pass нет.
CloudField Island читает ту же height texture через собственный consumer demand:
`cloud_height` имеет независимый cloud-порог, `world_height_mask` переиспользует
общую маску, `full_surface` не применяет occupancy mask. Видимость и материал
MorphMesh не управляют сроком жизни этих production-данных.

## Когда окно чанков перестраивается

- `WorldField` держит два ключа состояния:
  - `chunk build state key` для перестройки окна
  - `chunk data state key` для переиспользования уже сгенерированных чанков
- Перестройка окна происходит, когда меняется хотя бы одно из условий:
  - `ch_size`
  - `chunkSize`
  - `chunkResolution`
  - центральный чанк
  - `amplitude`
  - `frequency`
  - ключ opt-in генератора рельефа MorphMesh (`seed`, слои, domain warp и blend)
- Если поменялось только положение окна, но сами данные генерации не поменялись,
  пересечение окна переиспользуется немедленно, entering-чанки ищутся в LRU и только
  misses попадают в bounded очередь.

## Как генерируется чанк

- `WorldFieldGenerator.buildChunk()` получает:
  - координаты чанка
  - `amplitude`
  - `frequency`
  - `chunkConfig`
- Resumable generator выполняет ту же формулу, но продолжает чанк ограниченными
  `sample_batch_size` порциями. Дальше он:
  - считает `size`, `resolution`, `px`
  - проходит сетку `(resolution + 1) x (resolution + 1)`
  - вызывает `heightValueStatic(fieldX, fieldZ, amplitude, frequency)`
  - складывает значения в `Float32Array`
- Генератор детерминирован по координатам и параметрам рельефа. В legacy-режиме формула не изменилась; opt-in режим `MorphMesh > Environment > Terrain height` добавляет `seed`, domain warp и macro/hills/ridge/detail слои.
- Тот же resumable job на том же индексе height-решётки пишет каналы
  `ground_mask` и `tree_density`, а затем второй фазой — решётку `grass_density`
  (`WorldFieldChunkChannelSampler`, см. «Каналы чанка»).

## Как собирается surface texture

- `WorldField` держит одну texture на всё активное окно, а не texture на один
  центральный сектор.
- Texture является tiled ring-atlas со стабильным physical slot для canonical
  chunk: `slot = positiveModulo(chunkCoord, slotCount)`. Физическое кольцо
  имеет одну запасную row/column, чтобы entering tiles можно было
  загрузить до атомарной смены published metadata. Размеры:
  - `windowSize = normalizeChSize(ch_size)`
  - `slotCount = windowSize + 1`
  - логическое разрешение поверхности `resolution = windowSize * chunkResolution`
  - stride одного tile `tileStride = chunkResolution + 1`
  - физическая сторона atlas `atlasWidth = slotCount * tileStride`
- Каждый tile хранит полную `(chunkResolution + 1)²` сетку чанка, включая
  дублированные boundary samples. Это сохраняет точный far edge и не требует
  перекладывать retained tiles при ring-relocation.
- При relocation каждый завершённый entering-чанк кодируется в detached patch,
  построчно копируется и partial-upload’ится только в неактивный canonical tile.
  Старые active tiles и published metadata не мутируют до завершения всех
  upload; `commit()` после этого меняет только metadata/extrema и не делает GPU-work.
  Полный fill на relocation отсутствует.
- В texture высота сейчас пакуется в `RGBA8` как одинаковое значение в `R/G/B`, `A = 255`.
- Параллельно atlas хранит локальные `Float32` heights по тем же tiles для CPU
  bilinear sampling; `origin.y` добавляется только при чтении.

## Фоновая генерация мира — этап 4.1 (main thread)

Этап 4.1 устраняет длинные синхронные генерационные работы из render-frame, но
намеренно **не** вводит Worker. Единственный владелец данных остаётся `WorldField`,
детерминированная формула рельефа не меняется, а работа раскладывается на bounded
порции главного потока. Worker является следующим этапом 4.2 и обязан сохранить
описанный ниже контракт без второго runtime или иной identity.

### Канонический content key и инвалидация

- LRU/job identity состоит из canonical `(chunkX, chunkZ)` и content fingerprint:
  версии формата данных (`chunk-channels-v2`), `chunkSize`, `chunkResolution`,
  `amplitude`, `frequency`, полного terrain-generation key (`seed`, layers, warp,
  blend) и рецептов всех остальных каналов (`mask=…|grass=…|tree=…`, см.
  «Каналы чанка»). Результат не зависит от порядка исполнения.
- `ch_size`, центр окна, Hero/Camera position, velocity, presentation/debug state,
  `frame_budget_ms`, `sample_batch_size`, completion cap и LRU capacity не входят в
  content fingerprint. Их изменение не пересеивает и не пересчитывает готовый чанк.
- Window topology и content fingerprint являются разными ключами. Изменение размера
  окна только меняет desired set; изменение content fingerprint создаёт новую
  generation revision. Независимые fingerprints не очищаются глобально: старый
  вариант может оставаться в LRU до обычного capacity/byte eviction и снова дать
  exact hit при возврате рецепта `A → B → A`. Явная инвалидация всегда адресуется
  только выбранному fingerprint.
- Результат resumable job и LRU-hit обязан быть бит-в-бит равен синхронному
  `WorldFieldGenerator` для того же content key. Очередь не меняет seed, sampling
  order внутри результата, stable IDs или world coordinates.

### Единственная bounded очередь

- Очередью владеет только `WorldField`. `MorphMesh`, `CloudScreenPass`, Map, debug и
  остальные consumers могут запросить/прочитать опубликованные данные, но не имеют
  своей очереди и не вызывают scheduler-step.
- Окно планируется из финального canonical `ProductionFocus` Hero. Camera/frustum не
  создаёт jobs, не меняет priority/revision и не является generation anchor.
- На кадре выполняется ровно один scheduler-step после финализации `ProductionFocus`
  и до fan-out production owners. Он ограничен одновременно реальным
  `frame_budget_ms` и `max_completed_chunks_per_frame`.
- Тот же deadline включает не только sampler, но и topology planning: bounded
  построение priority-rings, shell/pending/LRU classification, leaving traversal и
  накопление extrema. Полный `windowSize²` enumerate/sort, cleanup или min/max scan
  вне scheduler-step запрещён. Готовая `Map` публикуется атомарной заменой ссылки,
  без синхронного clear/refill всего окна.
- Один чанк не является неделимой работой: sampler продолжает его по строкам/
  `sample_batch_size`, после каждой порции проверяет elapsed budget и переносит
  continuation на следующий кадр. Поэтому стоимость полного `buildChunk` не может
  тайно превысить frame budget одним вызовом.
- Pending-key уникален; повторный запрос дедуплицируется. Базовый priority идёт от
  focus-cell Hero наружу. При равной дистанции клетки впереди по направлению
  `ProductionFocus.velocity` получают преимущество; tie-break стабилен по canonical
  координатам.
- Непрерывный placement `input` не является teleport/discontinuity и не поднимает
  travel revision на каждом событии. Текущий bounded request завершается, следующий
  request берёт последнюю canonical позицию Hero; terminal placement `commit` или
  реальный teleport перепланирует очередь вокруг финальной позиции. При том же
  content fingerprint завершённые chunks и уже подготовленные/залитые texture tiles
  обязательно переносятся, а не сбрасываются. Stale result иной generation revision
  никогда не попадает в active window, texture или LRU новой revision.
- Пока replacement не готов, пересечение shell-reuse и прежний валидный content
  сохраняются; leaving data удерживаются/клампятся существующим механизмом. Нулевая
  плоскость, незаполненный texture-region и синхронный emergency-build запрещены.
- Generation queue относится только к данным `WorldFieldChunk`. Production residency,
  retained records, LOD/presence transitions и их revision/counters не зависят от
  pending/completed jobs и не меняют владельца.

### In-memory LRU

- Завершённый чанк кэшируется по полному canonical content key. Возврат в недавно
  посещённую клетку должен давать LRU hit и ноль вызовов sampler/`buildChunk`.
- `lru_capacity` задаёт **нижнюю границу** count-cap; его ноль полностью отключает
  completed-cache. Эффективная ёмкость `max(lru_capacity, 2·ch_size²)`
  (`resolveWorldFieldLruCapacity`): кэш обязан вмещать минимум два data-окна, иначе
  путь «вперёд → разворот → назад» пересчитывает каждый чанк и выдаёт ему новый
  `revision`, что каскадом пересобирает scatter/trees (замер 19.08.2026:
  `hit 0 / miss 3526` при 256 < 3721; после правки 22.10 возврат к старту даёт
  `built 0 / reused 3721 / hit-rate 100 %`). При включённом LRU optional
  `lru_capacity_bytes > 0` добавляет byte-cap, ноль отключает только byte-limit; если
  ёмкость была поднята выше настроенной автоматически, действует авто-потолок
  64 МиБ (`WORLD_FIELD_LRU_AUTO_BYTE_CAP`). Eviction выбирает least recently used completed
  entry и никогда не удаляет active published chunk.
- Hit обновляет recency, но не generation revision. Изменение budget, batch size или
  capacity только перенастраивает scheduler/trim и не инвалидирует content.
  Уменьшение count/byte capacity дренируется bounded `trimStep` под тем же frame
  deadline; произвольный синхронный eviction-loop из GUI/config callback запрещён.
  Значение `lru_capacity = 0` освобождает ownership maps одной O(1) заменой ссылок.

### Два независимо публикуемых согласованных snapshot-а

- `WorldField` публикует максимум один согласованный **data snapshot** за
  render-frame. CPU sampling и production owners читают его generation revision,
  content fingerprint и readiness-карту; consumer не может увидеть полузаписанный
  `Float32Array` текущей job.
- Surface atlas является отдельным, независимо версионированным **texture snapshot**.
  Пока он отстаёт от data snapshot, его texture, field-center, amplitude/frequency,
  terrain key и min/max остаются metadata именно старого atlas-а. Запрещено
  декодировать старую texture новыми data-параметрами, соединять XZ-bounds одного
  snapshot-а с Y-extrema другого или выдавать старую CPU grid за текущую generation.
  Consumer на одной sample-операции выбирает один согласованный канал: current data
  chunk/аналитический sampler либо old visual snapshot. Последний использует atlas
  вместе со всеми atlas-owned metadata, а вне его покрытия — точный analytic fallback
  той же старой generation, чтобы граница atlas-а не давала шов до handoff.
- Completed chunks сначала собираются в непубличное desired-окно. Как только data
  window полностью готово, `WorldField` публикует его атомарной заменой `Map`, **не
  ожидая surface texture**. Texture publication является независимой второй фазой:
  для обычного boundary-cross entering tiles готовятся detached и обновляют
  ring-atlas; для нового data-key/resolution строится отдельный staging atlas.
  GPU-clean atlas публикуется собственным атомарным handoff позднее. До handoff
  consumers продолжают читать прежнюю texture в её прежнем field-center; вне её
  покрытия или при отсутствии первой texture используется детерминированный
  аналитический displacement fallback. Null/zero texture не имеет права превращать
  поверхность в плоскость `-amplitude` и не создаёт нулевые tiles.
- GPU получает partial upload соответствующих прямоугольников (`texSubImage2D` или
  эквивалентный поддержанный Three backend). Если текущая версия Three не допускает
  корректный partial upload для `DataTexture`, fallback обязан быть выбран по замеру
  bytes/ms и документирован; молчаливый full `needsUpdate` на каждом crossing запрещён.
- В Three r169 partial upload выполняется публичным
  `WebGLRenderer.copyTextureToTexture(DataTexture, DataTexture, region, position)`,
  который внутри вызывает `texSubImage2D`. Один вызов ограничен прямоугольником не
  более `128 KiB`; один кадр может выполнить несколько commit+flush, пока их сумма
  не превысила configurable `surface_upload_budget_bytes_per_frame` (стартовый
  budget `128 KiB`) и остаётся time guard. Микроскопические построчные вызовы без
  общего byte-budget запрещены, потому что каждый повторяет WebGL state queries.
  Создание/выделение staging-atlas и первый partial submit выполняются в разных
  кадрах, чтобы две неделимые GPU-операции не складывались в один step.
- JS `Uint8Array` staging-atlas имеет жёсткий верхний предел около `16 MiB` при
  разрешённых текущим config максимумах, создаётся только при новом data-key/shape
  и отдельно измеряется как `alloc max`/`create max`. Эта allocation неделима на
  уровне TypedArray, поэтому не смешивается с sampler budget и первым GPU-submit;
  browser acceptance обязан приводить её фактический максимум отдельно. Pool или
  patch-source без полноразмерного CPU mirror — кандидат 4.2, если платформа
  показывает allocation-spike выше бюджета.
- CPU planning/sampling/packing жёстко bounded и обязан укладываться в configured
  deadline. Публичный Three submit неделим после входа в backend: scheduler резервирует
  ему время и отдельно публикует `submit max`, но не может прервать медленный driver
  call. Поэтому acceptance всегда приводит отдельно CPU scheduler max и GPU submit
  max; общий `advanceBackgroundGeneration` нельзя без замера объявлять строго
  `≤ frame_budget_ms` на любом драйвере. Устранение этой backend-границы — кандидат
  прямого renderer/backend upload этапа 4.2, а не скрытый Worker в 4.1.
- Одноклеточное перемещение окна использует ring/region remap и не копирует
  неизменное пересечение. Для многоклеточного,
  в том числе диагонального, сдвига строится detached destination-atlas: retained
  canonical tiles копируются bounded CPU/GPU-порциями, кодируются/загружаются только
  финальные entering tiles, затем выполняется pointer handoff. Перезаписывать слоты
  всё ещё опубликованного source-atlas до handoff запрещено.
  Surface min/max хранятся по чанкам и агрегируются инкрементально; удаление чанка,
  который держал глобальный экстремум, разрешает отложенный bounded recompute, но не
  полный проход в boundary-frame.

### `live_apply`, progress и lifecycle loader-а

- World Recipe применяет и сохраняет owner config сразу. Смена terrain seed/параметров
  только поднимает generation revision и ставит replacements в ту же очередь; она не
  выполняет полный rebuild или texture fill из GUI callback/`setTimeout`/Promise.
- Progress публикуется как `generation N/M` из фактического snapshot очереди. Он
  монотонен внутри одного content fingerprint: `input`, открытие/закрытие Map и
  смена editor/view mode не сбрасывают выполненные chunks или texture tiles. Только
  новая content-generation revision сбрасывает total/completed и делает несовместимые
  результаты stale; переход от data-фазы к texture-фазе также не имеет права
  визуально откатывать `N/M` к нулю. UI, camera и simulation продолжают обновляться.
- При переходе очереди `empty -> non-empty` owner вызывает
  `SoulmineLoader.backgroundStart`, при изменении прогресса —
  `backgroundProgress`, при `empty`, disable, dispose или замене revision — ровно один
  `backgroundDone`. Собственный loading overlay и critical loader для этой работы
  запрещены.
- Изменение только Island/Grass/Trees/Objects owner-параметров не считается
  WorldField terrain job. Их тяжёлая owner-side генерация остаётся этапом 4.2; этап
  4.1 не маскирует её обещанием общего async `WorldRecipe`.

### Метрики, Debug Off и проверка

- Production публикует дешёвые O(1) counters: `requested`, `built`, `reused`,
  `pending`, `completed/total`, `staleDropped`, LRU `hits/misses/evictions` и
  скользящий `hit-rate` последних 256 lookup (`WorldFieldChunkLru.recentHitRate`;
  монитор `LRU` показывает `entries/effective capacity`), `last/maxStepMs`, partial/full texture uploads, bytes и ms. Они описывают очередь,
  а не residency/retained records, и не объединяются с их counters.
- `D Off` не выключает production queue и не меняет её результат. Он означает ноль
  дополнительной debug-стоимости: никаких debug enumeration/sampling/draw calls,
  geometry rebuild, debug-specific per-frame allocations или отдельного timing pass.
  O(1) production counters/status, уже необходимые budget/lifecycle и TP monitor-ам,
  могут продолжать обновляться независимо от `D`.
- Основная acceptance выполняется в реальном браузере и проверяет priority/velocity,
  budget и continuation, discontinuity, возврат к пройденной области, max
  generation-step, uploaded bytes/ms, плавный `live_apply` progress и отсутствие
  полного fill на обычном boundary crossing. Существующий или минимальный headless
  test допустим только как дополнительная проверка чистых stale/LRU/revision и
  bit-identical контрактов, которые нельзя надёжно наблюдать в сцене. Создавать
  набор `*.test.ts` для имитации этой browser-acceptance не требуется; их `PASS`
  сам по себе не является приёмкой этапа.
- Первая data-публикация на реальном пользовательском config обязана завершаться
  ориентировочно не позднее `~3 s`; texture может догонять после неё по byte-budget.
  Browser acceptance любого этапа сначала выполняется на основном standalone entry
  с физическим `saves/v01` и подтверждёнными `61×61`, `chunkSize=5`, `resolution=8`,
  затем — на изолированном `agent_profile`. Code default `ch_size=1` не
  репрезентативен и не может служить единственным доказательством приёмки.

### Каналы чанка — матрица слоёв (этап 1 плана 4.2, 22.10.2026)

`WorldFieldChunk` стал набором каналов над одной canonical cell. Все каналы
считаются одной чистой функцией от `(chunkX, chunkZ)` и одного content recipe в
том же resumable `WorldFieldChunkBuildJob`, публикуются тем же атомарным окном и
кэшируются тем же LRU; identity `(chunkX, chunkZ)`, `ProductionFocus`, planner,
очередь и атлас не изменились.

| Канал | Решётка | Что хранит | Рецепт (входит в fingerprint) | Кто читает |
|---|---|---|---|---|
| `height` | `(chunkResolution+1)²` | локальная высота, Float32 | `amplitude`, `frequency`, terrain key (как раньше) | все, как раньше (`heights` — alias) |
| `ground_mask` | та же | `sampleGroundHeightMask(height)` | `GroundHeightMaskConfig` Morph Terrain Alpha · Height (`mask=<key>`) | Scatter, Trees (через порты); Grass, Roses, Water, Wind, Dock — по-прежнему `sampleGroundHeightMaskAtField` |
| `grass_density` | `(samples_per_chunk+1)²` Grass Density Map | raw 3-октавный periodic value-noise **до** coverage/softness | `density_map.seed/scale_ch/samples_per_chunk` (`grass=seed:scale:samples`); period = 289/frequency | пока никто: Grass не переводится, пока автор правит траву; канал только публикуется |
| `tree_density` | как `height` | raw 3-октавный value-noise **до** coverage/softness | `trees.density_seed/density_scale_ch` (`tree=seed:scale`) | Trees через `TreesWorldContext.sampleTreeDensityRawAtField` → `TreeGroundAuthoredLayout` |

Реальные sampler-ы, найденные при аудите: ground mask —
`WorldField.sampleGroundHeightMaskAtField` (mask от высоты); grass —
`GrassDensityField`/`sampleGrassDensityNoise` (owner-кэш Uint16 той же решётки);
trees — `TreeDensityField.sampleRaw` (теперь pure `sampleTreeDensityRaw` +
`shapeTreeDensity`); scatter — только height + ground mask
(`MorphMeshEnvironmentScatterCellSampler`). Отдельного per-point sampler-а biome
или seed не существует: biome — глобальный флаг `environment.biome`, seeds входят
в placement-хэши владельцев, не в поле. Канал для них не создаётся.

Контракт:

- Рецепт каналов нормализуется в `normalizeWorldFieldChunkChannelRecipe`;
  выключенный канал = `null`: не считается, не хранится, не стоит ничего.
  Ground mask уже приходит из MorphMesh (`setGroundHeightMaskConfig`); рецепты
  grass/tree подключает composition root `Sun-FlayApp` через
  `WorldField.setChunkChannelRecipeSource(channel, () => owner config)` —
  read-only closure, как `readGrassDensitySeed` в World Recipe. WorldField не
  импортирует владельцев, владельцы не получают второй config.
- Один fingerprint на все каналы: изменение любого параметра любого канала
  (включая ползунки Terrain Alpha или tree/grass density seed/scale) даёт новую
  generation revision и честный live-apply всего окна (≈3721 чанков за ~3 с
  при 4 мс/кадр). Coverage/softness обоих density-каналов в fingerprint **не
  входят**: канал хранит raw-шум, shaping выполняется на чтении. Возможная
  оптимизация позднее — перенос неизменных каналов из LRU-записи старого
  fingerprint в новую (channel carry) без второго ключа.
- Чтение: `WorldField.sampleChunkChannelAtField(id, fieldX, fieldZ)` — bilinear
  из активного чанка, вне окна — точечная аналитика того же **опубликованного**
  рецепта (как `getHeightParams` для высоты); `null` — канал выключен.
  Обёртки: `sampleGroundMaskChannelAtField` (1 при off; в режиме `masked`
  bilinear снова порогуется до 0/1), `sampleGrassDensityRawChannelAtField`,
  `sampleTreeDensityRawChannelAtField`. Старый `sampleGroundHeightMaskAtField`
  (mask от треугольно интерполированной высоты, с wrap по периоду) сохранён для
  Grass и остальных consumers; владельцы переводятся по одному.
- Переведены: Surface Objects (`MorphMeshEnvironmentScatter` → `sampleGroundMask`
  читает канал) и Trees (`MorphMeshTreesWorldAdapter.sampleGroundHeightMaskAtField`
  → канал; новый опциональный метод порта `sampleTreeDensityRawAtField`, который
  neutral/static world не объявляет — layout считает тот же шум сам). Authored
  (Map/schematic) пути обоих владельцев остались на static sampler-ах.
- Семантика между узлами: канал — bilinear по решётке, старый путь — mask от
  интерполированной высоты. На узлах решётки значения совпадают (≤3e-8), между
  узлами маска в `soft`-режиме с softness 0.08 отклоняется: среднее 0.012,
  максимум 0.37 у iso-линии cutoff; плотность деревьев с mask `multiply` —
  среднее 0.002, максимум 0.13. Это sub-cell сдвиг границ маски в placement
  Scatter/Trees; GPU-маска и так считается от bilinear RGBA8-высоты, поэтому
  «точного» пути не было и раньше. Если потребуется прежняя семантика у
  конкретного владельца — его порт возвращается на старый reader одной строкой.
- **Ключ атласа отделён от ключа данных (26.10.2026).** Surface atlas живёт по
  `surfaceKey` — тот же fingerprint без рецептов mask/density
  (`…|mask=off|grass=off|tree=off`), опубликованный вместе с окном
  (`_publishedSurfaceKey`). Совместимость transition/relocation, совпадение
  snapshot-а с целью, CPU-sampling из атласа и оценка texture-работы сравнивают
  именно его. Поэтому правка Terrain Alpha или density seed/scale пересчитывает
  данные окна, но **не перезаливает текстуру**: atlas с тем же surface key и
  центром уже верен. Замер на `v01` (смена tree density seed): было — полная
  texture-фаза 3721 тайлов (~3 с при видимой панели); стало — 0 байт и 0
  прямоугольников, `ready` в том же кадре, что публикация данных. Изменение
  amplitude по-прежнему перезаливает весь atlas (1.26 MB, 3904 прямоугольника).
  Полный перенос неизменных каналов (не пересчитывать height при правке
  density) — следующий шаг, если редактирование рецепта всё ещё медленное.
- Монитор `channels (каналы)` в `Chunks → Background Generation` показывает
  число каналов и байты каждого в активном окне (O(1): layouts × число чанков).
  LRU-байты теперь считают все каналы чанка.

Приёмка 22.10.2026 в браузере, профиль
`tmp/agent-profiles/claude-chunk-channels-20261022.json` (61×61, chunkSize 5,
res 8, все четыре канала, только MorphMesh + герой, автополёт, `forceRaf`):

| Проверка | Результат |
|---|---|
| Швы между чанками (7320 пар, 124 440 точек на общих рёбрах) | height / ground_mask / grass_density / tree_density: max |Δ| = **0** |
| Нормали через `sampleNormalField` ±0.01 от ребра | скачок на шве 0.0033 при скачках на внутренних рёбрах клеток 0.0029–0.0038 — артефакта шва нет; единственный «шов» 0.0127 — край data-окна (чанк → аналитический fallback), как и раньше |
| Узлы решётки vs owner-sampler-ы (2525 узлов) | mask 3e-8, tree raw 3e-8, grass (shaped vs `GrassDensityField` Uint16) 5e-8; порт Trees против `own × старая mask` на узлах 1e-7 |
| Память | `4 ch · height 1.15 MB · ground_mask 1.15 MB · grass_density 1.15 MB · tree_density 1.15 MB · total 4.60 MB`; 1296 B/чанк; LRU 2 окна ≈ 9.6 MB |
| Полный live-apply (смена tree seed → новый fingerprint) | queue step p50 0 / p95 3.1 / max 3.6 мс при бюджете 4 мс; 0.63 мкс/sample, ≈100 мкс на чанк; данные опубликованы через 491 кадр |
| Старт страницы | первый queue step 35–42 мс (холодный JIT ядра, одна порция 8 samples), далее в бюджете; кадры >8 мс только в texture-фазе (GPU submit до 217 мс в фоновой forceRaf-вкладке) — путь atlas-upload не менялся |
| Полёт вперёд ~30 с → `setCanonicalHeroPosition(start)` | **built 0, reused 3721** (3172 retained + 549 LRU hits), misses +0, hit-rate 100 % — как в A1 |

Не проверено: полная сцена на физическом `v01` (сборка target-а в момент
приёмки падала на незавершённых правках травы автора; ядро/порты собирались без
ошибок) и визуальная регрессия Scatter/Trees с включёнными ассетами.

Интеграционная проверка на физическом `v01` (25.10.2026): отдельный чистый
storage-namespace проекта, `v01` засеян каталогом как default (`saveSel = v01`),
61×61, chunk 5, res 8, layered terrain, worker on, persistent cache off. В `v01`
Scatter и Trees **выключены**, трава включена; ground mask (`soft`), grass и tree
density рецепты включены — значит в сохранении `v01` ни один production-владелец
каналы пока не читает. Scatter/Trees включались только в памяти вкладки
(`applyQuickEnvironmentPatch(…, commit=false)`, `applyQuickTreePatch(…, false)`).

| Проверка | Результат |
|---|---|
| Ядро на `v01` (layered terrain), main thread | 0.129 мс/чанк со всеми 4 каналами, 0.108 мс только height (+20 %); окно 61×61 ≈ 0.48 с CPU |
| Trees, всё окно 3721 cells, канал vs старый reader | own density (`off`): 945 = 945, 0 расхождений; `multiply` (как в v01): 463 дерева, 7 появились / 7 исчезли (3 %); `replace`: 2.6 %; плотный count 2000: 2.1 % |
| Scatter, 1241 cells (каждый третий чанк), mask `replace` | 1870 → 1873 объектов, 23 появились / 20 исчезли (2.3 %), высоты совпадают бит-в-бит |
| Включение Scatter/Trees на каналах с ассетами | 46 tree records / 51 дерево (18 видов), 529 scatter records / 806 instances, окно `ready`, ошибок WorldField в консоли нет |

Вывод: перевод на каналы меняет только объекты у самой границы маски, в
пределах 2–3 % и симметрично; собственная плотность деревьев не меняется.
Наблюдение по стоимости: на `v01` каналы `grass_density` и `tree_density`
считаются и хранятся (2.3 MB из 4.6 MB окна, ~20 % CPU ядра), хотя потребителя
нет: Trees выключены, трава ещё на старом sampler-е. Варианты — гейтить рецепт
канала включённостью владельца (ценой полной регенерации при его включении) либо
оставить как задел под перевод травы.

### Этап 3 — persistent cache (IndexedDB) под LRU (реализовано 23.10, принято 24.10.2026)

Третий уровень кэша чанков: `generation.persistent_cache { enabled, max_bytes }`
в `-world_chunk_config`, по умолчанию **выключен**. Выключенный owner не
создаётся: ни `indexedDB.open`, ни очередей, ни кадровой стоимости. База
никогда не является источником правды — каждая запись воспроизводима worker-ом
по тому же fingerprint, и любой отказ базы просто возвращает задачу в build.

Поток загрузки клетки: **LRU miss → lookup базы → при промахе worker/main.**

```text
planner (bounded)      queue.advance (один scheduler-step)
 LRU get → miss ──→ tasks ──→ cache.lookup(fingerprint|cell) пачкой (одна readonly tx)
                               ├─ hit  → unpack (views) → onComplete(…, "persistent") → pending window
                               └─ miss → _dbMissQueue → worker dispatch / main-thread job
onComplete(…, "built") → cache.put(chunk) → macrotask: readwrite tx по 128 записей → eviction по touched
```

Контракт:

- **Ключ** — `fingerprint|cell=x:z` (`createWorldFieldChunkCacheKey`), тот же, что у
  in-memory LRU; запись хранит fingerprint отдельно (index) для инвалидации, все
  каналы одним `ArrayBuffer` (общий `packWorldFieldChunkChannelBuffer` с Worker),
  `bytes` и `touched`. Схема: store `chunks` (keyPath `cacheKey`, индексы
  `fingerprint`, `touched`) + store `meta` (`bytes/count`). База
  `sunfly-worldfield-chunks`, версия 1.
- **Lookup** — только из scheduler-step: очередь ставит в полёт до
  `worker_inflight_chunks` ключей, `flushLookups()` отправляет их одной
  readonly-транзакцией; ответы копятся в owner-е и дренируются следующим
  `advance` под `max_completed_chunks_per_frame`. Hit принимается как
  `"persistent"`: попадает в pending window как `persistentReused` (в мониторе —
  `reused`, не `built`), получает `chunkRevision` из той же последовательности
  генератора (`allocateChunkRevision`) и **не** пишется обратно. Miss переводит
  задачу в `_dbMissQueue`, откуда её берёт worker/main. Hit другого fingerprint
  = miss.
- **Put** — только для `"built"` чанков (worker или main), из macrotask вне
  кадра, пачками по 128 в одной readwrite-транзакции с `get` перед `put`, чтобы
  повторная запись ключа (touch, rebuild после LRU-eviction) не считала байты
  дважды. `touched` обновляется на hit не чаще раза в минуту.
- **Бюджет** — `max_bytes` (default 256 MB, min 1 MB); после каждой пачки и
  при смене бюджета — bounded eviction по индексу `touched` (до 256 записей за
  транзакцию, до 90 % бюджета), повторяется, пока база над бюджетом.
  `invalidateFingerprint(fp)` удаляет все записи рецепта; кнопка
  `clear persistent cache` очищает базу. meta-запись `bytes/count` пишется в
  тех же транзакциях; при её отсутствии — один async-пересчёт курсором.
- **Stale** — same-content replacement оставляет desired lookups в полёте
  (повторно не ставятся), остальные снимаются; `_dbMissQueue` очищается, такие
  cells проходят базу заново из новых `_tasks`. Ответ для cell, уже не desired,
  уходит в LRU владельца как detached (`persistentDetached`). Смена generation
  revision: ответы старого fingerprint игнорируются.
- **Отказ/выключение** — ошибка транзакции/`versionchange` → owner `unavailable`,
  незавершённые lookups резолвятся промахом, очередь возвращает их в build и
  базу больше не спрашивает; выключение флага → `dispose()` закрывает
  соединение и сбрасывает очереди. `D Off` ничего из этого не трогает.
- **Монитор** `persistent (база)` в `Chunks → Background Generation`: on/off/
  unavailable, записи и байты от бюджета, hit/miss и скользящий hit-rate
  (последние 256 lookup), queue hit/miss/detached, puts и pending, evictions,
  invalidations, ошибки, время последних lookup/put транзакций.
- **Холодный старт.** Пока соединение открывается (`opening`, обычно 1–2 кадра),
  очередь не отдаёт задачи в build мимо lookup — иначе уже сохранённое окно
  пересчитывается worker-ом (найдено на приёмке: 256 лишних build на старте).
  Ошибка open снимает `opening`, и путь снова прямой.
- **Инвалидация.** Fingerprint входит в ключ, поэтому записи старого рецепта
  никогда не дают hit; они стареют и вытесняются бюджетом. Явный
  `invalidateFingerprint(fp)` есть как API owner-а, автоматически не
  вызывается: возврат рецепта `A → B → A` должен снова попадать в базу, как и в
  in-memory LRU.

Приёмка 24.10.2026 в браузере (профиль `claude-chunk-channels-20261022` с
`persistent_cache.enabled = true`, 61×61, res 8, 4 канала, worker on, автополёт;
Off — профиль `claude-persistent-off-20261024`):

| Проверка | Результат |
|---|---|
| Off: флаг выключен, полная регенерация окна | owner `null`, `indexedDB.open` вызван 0 раз, `indexedDB.databases()` пуст, монитор `db off` |
| Первый запуск (база пуста) | все lookups — промахи, чанки построены worker-ом и записаны пачками (put 20–30 мс на транзакцию, вне кадра); 5002 чанка / 6.5 MB после полёта |
| Полёт ~30 с вперёд → разворот (teleport к старту) | **built 0**, LRU 1708 hit / 0 miss — обратный путь целиком из in-memory LRU, база не спрашивается |
| Reload → тот же маршрут | окно и полёт из базы: queue hit 4795 / miss 0, hit-rate 100 %; разворот снова LRU 2684 hit / built 0 |
| Reload после фикса холодного старта | **builtTotal 0**, worker dispatched 0, hit 3843 / miss 0, longtask 0, queue step max 3.9 мс |
| Бюджет 4 MB при 11 MB в базе | вытеснено 6400 записей по `touched`, итог 3116 / 3.85 MB ≤ бюджета; учёт байт/записей совпал с полным пересчётом курсором |
| `invalidateFingerprint` чужого рецепта | 1 → 0 записей, `inval 1` |
| Ошибки | 0 за все прогоны |

Наблюдения: readonly-транзакция lookup на пачку 256 ключей идёт 20–850 мс
(асинхронно, longtask нет), поэтому холодный старт из базы занимает те же
секунды, что и worker-генерация, но с нулём CPU-работы ядра; hit старше минуты
перезаписывает запись ради `touched` — это основная доля put после reload.
Кандидаты на потом: хранить `touched` отдельно от буфера, увеличить пачку
lookup на старте.


### Этап 4.2 — Worker (реализовано 22.10.2026)

Чистое ядро каналов считается в одном Web Worker; планировщик 4.1 остаётся
владельцем приоритетов, бюджета, revision/stale, LRU и публикации. Второго
runtime, identity или очереди нет.

Поток:

```text
WorldField._finalizeWindowPlanningRequest → queue.replaceRequest({ createJob, createJobSpec })
frame: queue.advance({ workerPool, workerInFlightTarget })
  ├─ pool.drain(max_completed_chunks_per_frame) → unpack (views, без копии) → onComplete → pending window
  ├─ dispatch: пока pool.inFlight < worker_inflight_chunks — createJobSpec → pool.enqueue; pool.flush() = один postMessage
  └─ sampler на main thread НЕ вызывается (fallback — только когда pool недоступен)
worker: один `build`-batch за macrotask → WorldFieldChunkChannelSampler → один ArrayBuffer на чанк → `built` с transfer list
```

Контракт:

- **DTO.** `WorldFieldChunkBuildJobSpec` (plain: `chunkKey/cacheKey`,
  `requestRevision/generationRevision/generationFingerprint`, `chunkRevision`,
  cell, size/resolution, amplitude/frequency/terrain, рецепт каналов) → worker;
  обратно `WorldFieldChunkWorkerResult`: те же identity-поля, extrema и один
  transferable `ArrayBuffer`, в котором каналы лежат подряд (`channels[].offset/length`).
  `chunkRevision` выдаёт main thread (`WorldFieldGenerator.createChunkBuildSpec`),
  поэтому revision-семантика не зависит от того, кто считал.
- **Бит-в-бит.** Worker исполняет тот же `WorldFieldChunkChannelSampler` с той же
  нормализацией identity, что `WorldFieldChunkBuildJob`; main-thread fallback и
  worker дают одинаковые Float32 (проверка ниже). Сам `WorldFieldChunk` в worker
  не импортируется (он тянет three.js): worker-бандл ≈ 52 KB и содержит только
  `heightFieldKernel`, `WorldFieldChunkChannels`, `GroundHeightMask`,
  `GrassDensityMap`, `TreeDensityField`, `SeamlessSpawnContract`, protocol.
- **Stale.** Результат принимается только при совпадении `generationRevision` и
  fingerprint с текущим контекстом очереди (`staleRejected` иначе). Смена
  generation revision шлёт worker-у `drop` — ещё не начатые jobs старой revision
  снимаются; уже считающаяся пачка доходит и отбрасывается. Same-content
  replacement (input/teleport): desired in-flight cells остаются в полёте и не
  dispatch-атся повторно; недесired — считаются до конца и приходят как
  `detached`: владелец получает chunk со stale request revision и кладёт в LRU
  (`workerDetached`), так что возврат в ту область даёт hit.
- **Backpressure.** `worker_inflight_chunks` (default 256 ≈ 25 мс работы worker-а
  при res 8) ограничивает и очередь worker-а, и объём лишней работы при teleport.
  Drain ограничен прежним `max_completed_chunks_per_frame`; dispatch и drain —
  O(cap), sampler на main thread не исполняется.
- **Fallback и dispose.** `worker_enabled = false`, отсутствие `Worker` в
  платформе, ошибка конструктора, `onerror`/`messageerror`/`failed` → pool
  `unavailable`, его in-flight ключи один раз возвращаются в main-thread задачи
  (первыми, в priority-порядке), и очередь продолжает прежним resumable
  путём. Повторное включение флага создаёт новый worker. `WorldField.dispose`
  терминирует worker.
- **Бандл.** `createWorldFieldChunkWorker.js` — единственный `new Worker`; файл
  `.js` (+`.d.ts`), потому что `import.meta` в TS 4.5 требует `module: es2020+`.
  Chunk именуется `/* webpackChunkName */` и кладётся рядом с бандлом
  (`output.chunkFilename: projects/sun-fly/[name].js` в dev и release конфиге):
  общий `assets_gen/chunks` исключён из Firebase hosting, а publicPath `auto`
  разворачивается в корень `public/`. worker-loader не используется.
- **Монитор** `worker` в `Chunks → Background Generation`: on/off/fallback с
  причиной, inflight/ready, dispatched/accepted/detached/dropped, batches,
  batch work ms и round-trip. `D Off` не затрагивает ни один из этих путей.

Приёмка 22.10.2026 (тот же профиль `claude-chunk-channels-20261022`, 61×61,
res 8, 4 канала, `forceRaf`; первый замер — панель видима, машина свободна):

| Проверка | Результат |
|---|---|
| Бит-в-бит: 100 активных worker-чанков vs `generator.buildChunk` на main thread | 400 каналов сравнены поэлементно, **0 расхождений**, extrema/px/center равны |
| Full live-apply 3721 чанков, worker | queue step p50 0 / p95 0.1 / p99 0.5 / **max 2.0 мс** (кадр первого dispatch 256 spec); longtask 0; worker batch 6.5–13 мс на ~200 чанков, rtt 7–17 мс |
| То же, `worker_enabled = false` (main thread) | queue step p95 3.4 / max 3.8 мс при бюджете 4; longtask 0; данные через 452 кадра (7.2 с) |
| Fallback: `_fail()` при 256 in-flight | ключи вернулись в задачи, окно 3721/3721 доделано на main thread, статус `worker fallback: … · main thread`; toggle off→on создал новый worker |
| Teleport на +400 во время worker-генерации (256 in-flight) | `detached 256` → LRU, `staleRejected 256` от смены seed, ошибок 0, генерация продолжилась |

Замеры времени, сделанные позже в той же сессии, при load average 24 на 8 ядрах
(видеозвонок, сборки соседних сессий) и скрытой панели браузера, недостоверны:
renderer в фоне deprioritized, worker batch вырастал до секунд, а wall-clock
одного main-thread step — до 1 с при тех же O(cap) операциях (drain 32 чанков
≤ 2.9 мс, flush ≤ 0.6 мс измерены отдельно). Повторить замер на свободной
машине с видимой панелью перед релизом.

Причина недостоверных замеров найдена 25.10 на полной сцене `v01`: при скрытой
панели встроенного браузера главный поток насыщен кадрами `forceRaf`, и любая
задача ждёт в очереди — `MessageChannel` 0.5–4.3 с, `setTimeout(0)` 136 мс.
Результаты worker-а (работа 40–240 мс на пачку) поэтому доходят с rtt 4–6 с, а
первая публикация окна `v01` растягивается до 26 с, хотя всё окно — около 0.5 с
CPU ядра. Это артефакт скрытой панели, а не pipeline; замеры времени делать
только при видимой панели.

Повторный замер на физическом `v01` 25.10.2026 при **видимой** панели (кадры
8–17 мс, задача ждёт ~1 мс; load average 7 на 8 ядрах; полная сцена с травой,
Scatter/Trees выключены как в сохранении). Регенерация всего окна — дальний
teleport в новые клетки (3782 чанка с тем же fingerprint):

| Сценарий | До публикации данных | До `ready` (с texture) | Шаг генерации p50 / p95 / max | Long tasks в фазе генерации |
|---|---|---|---|---|
| Холодный старт, worker on | 7.1 с от загрузки страницы | 31 с (первая texture-фаза после старта) | 0.1 / 0.6 / 0.9 мс | 6 — инициализация приложения; кадр генерации ≤ 3.6 мс |
| Teleport, worker on (#1 / #2) | 1.40 / 1.33 с | 18.3 / 4.1 с | 0.1 / 0.5 / 0.7 мс | 1 — кадр самого teleport (~120 мс) |
| Teleport, worker off (#1 / #2) | 1.64 / 1.55 с | 4.7 / 4.5 с | 3.1 / 3.5 / 4.1 мс | 1 — тот же кадр teleport (~110 мс) |

Worker: пачка 6–11 мс работы, round-trip 9–29 мс. Выводы: критерий шага
≤ 1 мс выполнен (max 0.9 мс против 4.1 мс на main thread); по времени до
данных worker быстрее на ~15 %, главное — он освобождает ~3 мс главного потока
в каждом кадре генерации. Long tasks от генерации нет ни в одном режиме:
единственный long task в фазе — кадр teleport-а, он одинаков с worker и без.
Texture-фаза одинакова (~3 с) и остаётся основной частью времени до `ready`;
выброс 18 с в первом прогоне после холодного старта не повторился.

Не сделано/отложено: несколько worker-ов (сейчас один), перенос owner-ядер
(root-бакеты травы, scatter records) — следующие кандидаты по контракту выше.

### Этап 4.2 (Worker) — контракт

Worker переносит за main thread только pure production генераторы. Canonical key,
priority, revision/stale protocol, budgets publication, LRU ownership, один snapshot
и partial texture contract сохраняются. Residency, `ProductionFocus`, Map Document,
camera/input ownership, saves и TP-menu остаются на своих текущих владельцах. Первые
owner-кандидаты после WorldField — Island/Grass/Trees/Objects; они не включаются
скрытно в реализацию этапа 4.1.

Состояние на 23.10.2026: (1) каналы чанка — **сделано**; (2) Worker для ядра
каналов — **сделано**; (3) opt-in IndexedDB под LRU — **сделано**, см. «Этап 3».
Следующие кандидаты: перенос owner-ядер (root-бакеты травы, scatter records)
в тот же worker/очередь, несколько worker-ов.

## Какая сейчас иерархия источников высоты

`WorldField.sampleHeightWorld()` использует три уровня:

1. Если опубликованный tiled surface-atlas имеет тот же content fingerprint, что и
   текущий data snapshot, и точка попадает в его окно, берётся bilinear-выборка из
   локальных `Float32` tile-heights. Atlas другой generation не участвует в CPU
   физике, даже когда визуально ещё удерживается как прежний GPU content.
2. Если точка вне surface-grid, но попадает в активный chunk, высота берётся из `WorldFieldChunk`.
3. Если chunk не найден, остаётся аналитический fallback через `heightAtWorld()`.

Это важно: после handoff GPU и локальные CPU-системы внутри текущего окна опираются
на один surface-grid; во время асинхронного handoff CPU уже читает current data, а
GPU может временно удерживать строго самосогласованный предыдущий atlas.

## Кто использует chunk-систему

- `MorphMesh`
  - обновляет `WorldField`
  - собирает surface texture
  - прокидывает uniforms поверхности
- `HeroMotion`
  - берёт `queryPoint1xN()` для контакта с землёй и нормали
- `Grass`
  - получает те же uniforms и ограничивает своё окно через `ChunkHelper`
- `Particle`
  - получает те же uniforms и тоже живёт в окне, ограниченном chunk-системой
- `Threes`
  - уже читают общий размер окна и общие uniforms, но не являются отдельным chunk-storage слоем
- `WorldFieldDebugView`
  - визуализирует активное окно, центр, local bounds и preview texture

## Единый GUI `Chunks`

- `Chunks` — канонический пульт пространственных и тяжёлых настроек, но не новый runtime и не mirror исходных Folder.
- Базовые `WorldField` параметры лежат прямо в корне без промежуточной папки `World`:
  - `world data` (`enabled`)
  - `base cell size` (`chunkSize`)
  - `data window` (`ch_size`)
  - `height samples/cell` (`chunkResolution`)
- `data window` использует отдельный предел до `97×97`, необходимый для Tree radius `40` и внешнего Preload. Локальные окна Morph/Grass сохраняют собственный предел `31`; Cloud Intervals являются demand/fullscreen-field и не объявляют chunk windows.
- При большом data window действует существующий surface texture budget `2048×2048`: слишком высокий `height samples/cell` автоматически снижается до безопасного значения перед сборкой texture.
- Сохранённые ключи не переименовываются: новые понятные имена являются GUI-labels и не ломают старые save.
- Пространственные параметры разнесены по компактным tabs `Morph / Grass / Objects / Trees / Wind / Islands / Field`. Каждый tab вызывает публичный builder владельца и меняет его настоящий config через тот же apply/save/rebuild callback.
- Каждый владелец создаёт один `ChunkLayerControl` поверх своего настоящего config. Один и тот же builder монтируется локально в обычной вложенной Folder `Chunks · <Owner>` и центрально в `Chunks`; это две UI-проекции, но не два config и не mirror-runtime. Локальная Folder физически является первым child owner-а, создаётся один раз и при старте полностью скрыта без занятого места.
- Production Enable `⏻` находится только у корневой runtime Folder владельца. Ни локальная `Chunks · <Owner>`, ни центральная проекция не имеют собственного или агрегирующего Enable. `Layer Status` показывает production-state read-only. Корневой header следует `[⏻][▦][ⓘ][↺]`: общий `addTweakpaneCanonicalFolderToggle(...)` показывает эту же Folder раскрытой и полностью скрывает повторным кликом. `▦` active, пока Folder видима; он не является ссылкой, не прокручивает Pane, не вызывает focus/flash/navigation и не меняет config/runtime. Второй drawer, config, builder и проекция запрещены.
- Локальная chunk Folder обязана оставаться полной: количество, окна и специфичные chunk-параметры доступны рядом с объектом. В её header инструменты идут строго `[legend][D][↺][ⓘ]`; легенда всегда слева от `D`. Они читают единственные owner-owned debug config/defaults/callbacks. Внутренняя строка `D · trace`, checkbox-копии каналов, старый inline drawer и беззаголовочная service Folder удаляются.
- Автоматическая строка `↗ Чанк · <Owner>` и вторая `▦` внутри локальной chunk Folder запрещены. Обратная header-ссылка из центральных `Chunks` к корневому owner может оставаться `↗`, но не участвует в toggle локальной Folder. Новая owner-кнопка `CHK` в QuickPanel не создаётся. Уже существующий общий Quick `CHK` остаётся только компактным срезом того же config.
- Если capability временно недоступна, сама Folder и конкретные controls остаются видимыми, а недоступные возможности получают disabled-состояние с owner-provided reason; пустая Folder и молчаливый no-op запрещены.
- Availability debug binding не меняет сохранённый requested `D`: она гейтит только
  effective visibility и кнопку. Недоступные bindings исключаются из aggregate/root
  `D`, а возвращение source автоматически восстанавливает ранее выбранный режим.
  Скрытая локальная aggregate-кнопка owner-а не обрывает обход доступных descendants
  вышестоящим `Chunks`/World/root scope; локальная и центральная проекции используют
  один и тот же binding/config.
- `CloudField` имеет обычную скрываемую вложенную Folder `Cloud Intervals` (demand-интервалы
  Upper/Island, Camera visibility, Quality и Representation read-only) и world-port
  с нулевой заглушкой. Отдельный central chunk-tab для него не создаётся:
  `fullscreen_field` не имеет чанковых окон, поэтому ложные Near/Mid/Far зоны и
  projection в production `Chunks` запрещены. Корневой `▦` показывает/полностью скрывает эту
  Folder, а её `[legend][D][↺][ⓘ]` использует существующий screen-bounds channel;
  fake residency palette не создаётся.
  `Field · Legacy Diagnostic` является локальной и центральной проекциями
  диагностического layout из `Space Field`; обе используют тот же
  `-field_debug_config`, сохраняют существующие callbacks и не становятся
  production owner, новым residency runtime или слоем карты.
- `Wind` управляет только пространственным GPU-представлением `WorldWind`. Само поле ветра
  глобально и аналитично: оно не стримится и не создаёт CPU-объекты по клеткам. Region Grid делит
  один GPU pool на fixed-height XYZ cells общей `WorldField`-решётки; `WORLD_SCROLL`
  учитывается unwrapped, а GPU получает малые focus-relative coordinates. Прежние
  `Active Window`, `Y Cells` и `Min/Max Height` сохранены только в `Legacy Slab · Migration`.
- В реализованном `Region Grid` вкладка Wind показывает read-only общий размер куба, registry
  Ground/Mid/Sky, `base Y / height` в целых чанках, XYZ residency windows и resolved
  world bounds. `Min/Max Height`, свободный `Height Reference` и текущее растягивающее
  `Y Cells` остаются только внутри явно подписанной `Legacy Slab` migration-группы и
  не попадают в Quick Control.
- Названия контролов и accent-цвет владельца берутся из `*GuiMeta` либо из общего chunk-builder, поэтому config/runtime остаются у владельца.
- Цвет заголовка обозначает владельца настройки; будущие зелёный/жёлтый/красный обозначают Near/Mid/Far и не должны смешиваться с цветом владельца.
- Near/Mid/Far/Preload показываются единым интервалом внешних полных нечётных окон. Редактируется только правая граница: `Near · 0→3×3`, `Mid · 3×3→7×7`; левая граница всегда равна внешней границе предыдущей зоны и не хранится вторым значением. Нормализация обязана сохранять `near ≤ mid ≤ far ≤ preload`, поэтому зоны не пересекаются и не оставляют промежутков.
- Для radius-based config (`Trees`, `Surface Objects`) GUI честно переводит радиус в полный размер окна: radius `6` показывается как `13×13`. Сохранённый radius key и production-семантика не меняются.
- Изменение spatial config перестраивает текущую production-россыпь обычным callback владельца. Planned-layout trace всегда показывает полную effective-сетку зон, независимо от production enable, density, количества, frustum, fade и готовности ассетов. Точки поверх сетки остаются специализированным evidence фактически принятых объектов; trace не создаёт травинки, деревья, кусты, ассеты или отдельный игровой мир.
- При остановленной птице production-результат остаётся статичным. Изменение config пересобирает выбранный слой, а движение снова показывает его штатное появление и уход на краях; debug trace не подменяет fade/streaming.
- Переход `Chunks` → owner может использовать header `↗` и не меняет enable, LOD,
  debug или runtime. Локальная скрываемая Folder навигационной строки не получает.
- `Map` не является production layer-tab в общих `Chunks`. Её root `▦` через тот же
  helper показывает единственную заранее созданную, первую и изначально полностью
  скрытую normal Folder `Chunks · Map`. В ней находятся document/page topology,
  trace и monitors того же Map config/callback без Enable; mirror-config и второй
  lifecycle запрещены. Header использует `[legend][D][↺][ⓘ]`, где `D` включает
  только authored document/page trace карты.

### MorphMesh как эталон связности

- Локальная проекция живёт в обычной вложенной Folder
  `~ World ~ / Layer / MorphMesh / Chunks · Morph`. Единственный production
  `⏻` остаётся в header MorphMesh; соседний `▦` показывает/полностью скрывает эту
  заранее созданную первую Folder без navigation/focus, а chunk header имеет
  `[legend][D][↺][ⓘ]`.
- Центральная проекция живёт в `Chunks / Morph / Chunks · Morph`. Она строится публичным builder-ом MorphMesh поверх того же объекта config и того же apply/save/rebuild callback; это не копия состояния и не второй Enable.
- Локальная Folder не содержит автоматически добавленную строку `↗ Чанк · Morph`;
  отдельная большая кнопка перехода в Map не создаётся. `Map · Schematic Gizmo`
  выбирается в общем Representation selector-е; `↗`
  центральной проекции возвращает к корневой MorphMesh Folder.
- 3D planned trace MorphMesh показывает Near/Mid/Far относительно production focus/camera контракта владельца. Реальные retained/accepted records и density/frustum evidence остаются отдельными каналами и не вырезают planned layout.
- `World Map / Map Document` использует только канонические `WorldField origin + base cell size` из Morph adapter-а как метрическую ссылку. Размер документа, страницы X/Y/Z и выбранная страница принадлежат карте и не двигаются вслед за Hero или Near/Mid/Far MorphMesh.
- Дешёвая Morph map-проекция семплирует Height/Noise·Mask/Combined на одинаковом
  low-resolution extent всего документа и добавляет detail выбранной XZ page/ring
  тем же provider-ом, без PBR, второго texture owner и второго Morph lifecycle.
  Выключение Map Editor возвращает обычный MorphMesh без изменения production config.

Реальный `Representation` MorphMesh в первой эталонной реализации:

- `maximumSupportedLodCount = 3`, индексы `0…2`; MorphMesh использует одну
  каноническую production topology `Near / Mid / Far`;
- `Production` — существующие sector carrier meshes;
- `Simplified` — те же sector identities и material path с меньшим Mid/Far
  resolution, а не отдельная модель;
- `Mesh Display` остаётся канонической визуальной настройкой MorphMesh и не
  дублируется внутри chunk Folder;
- `Representation = auto / near / mid / far / map_schematic` — один сохраняемый
  owner-side selector. В `auto` carrier mesh использует штатные
  зоны; в `near / mid / far` все сектора реально пересобираются с
  resolution выбранной ступени без межзонных швов. Control доступен только
  при реальном owner apply/save path; force Near/Mid/Far сохраняет общий extent,
  а planned `D` по-прежнему рисует production-границы;
- `map_schematic` — настоящий transient height/density gizmo без PBR. Он не
  считается четвёртым LOD и не меняет Map Editor, camera/input или simulation.
  Composition host временно скрывает только production carrier/depth meshes и
  показывает существующий `WorldMapSurfaceProxy`; D-trace владельца остаётся
  доступным, выход из режима восстанавливает carrier visibility.

Scatter-слой Surface Objects публикует отдельный descriptor того же Morph owner-а:

- `Production` — существующие `THREE.InstancedMesh` камней и карточек
  shrubs/ground-cover; текущий production carrier не является GLTF;
- `Simplified` — два реальных уровня geometry: Near и общий Mid/Purple. Purple
  является Preload/presence scale-fade того же LOD, а не третьей ступенью;
- `Schematic` — owner-owned authored source запускает тот же canonical
  density/slope cell sampler на static WorldField без Camera, retained records,
  geometry, materials, textures и второго scatter lifecycle;
- force/preview selector не создаётся: у scatter нет отдельной owner capability с
  apply/commit/save path для принудительного LOD.

### Map-scale: страничная сетка карты

- Карта мира использует общую адресацию решётки, но не residency: базовая клетка
  карты всегда равна `WorldField.chunkSize`, укрупнённая единица — страница
  `WorldMapDocument` как агрегат целых базовых кубов
  (`page_cells × page_cells × page_cells_y`). Отдельный map cell size, дробные
  страницы и второй chunk-lifecycle для карты запрещены.
- Документ карты фиксирован: страницы и их identity не следуют за Hero focus и
  Near/Mid/Far. Runtime-окна остаются в owner-local/центральном `Chunks D` и не
  рисуются Map-owned overlay поверх документа.
- Detail карты управляется страничным кольцом (`page_ring_enabled` / `page_ring`,
  по умолчанию Off): дешёвый overview продолжает покрывать весь документ, а
  выбранная page и соседнее ring получают более подробную Map-проекцию. Это
  render-detail policy карты, а не residency; live zones/records scan и chunk
  lifecycle для Map не создаются.
- Schematic-содержимое страниц строится из `Representation`-стадий владельцев и
  нейтральных owner-declared `WorldAuthoredSchematicSource` без создания production
  instances. Контракт source живёт в `WorldField`, не импортирует `WorldMap`,
  перечисляет bounded scalar/point/volume/edge/vector data в authored coordinates и
  принимает жёсткий consumer budget. Map читает
  Morph, Grass, Objects, Trees, Wind, Islands и Cloud через их существующие
  providers; Field Legacy в этот каталог не входит. Отсутствующая стадия или
  bounded source disabled с точной owner/source reason. Fallback proxy допустим
  только когда сам owner объявляет его настоящим schematic source.
- `Chunks · Map` и owner Folder внутри `Map → Representation` используют единый
  header `[legend][D][↺][ⓘ]`. Их `D` —
  независимый Map-only master authored-документа: он не меняет production Enable и
  owner runtime `D`. Каналы, цвета и описания переиспользуются, но master-state не
  связывается. Открытые direct sections `Editor Mode` и `Map Display` остаются перед
  единственной collapsed Folder `Representation` и не превращаются в длинный
  evidence-поток. Map-owned Runtime Diagnostics запрещена.
- Родительская `Map → Representation` использует
  `[aggregate legend][aggregate D][↺][ⓘ]`. Aggregate `D` не хранит новый config-флаг:
  существующая debug-иерархия вычисляет `Off / Mixed / On` по доступным дочерним Map
  bindings, каскадирует только их и немедленно обновляет parent при локальном клике.
  Любой unavailable descriptor, включая пока неподключённый bounded Cloud source,
  исключён из счётчика/каскада, но его requested `D` и channel mask сохраняются.
  Дочерний Map binding не имеет права
  ставить `propagateToAncestors: false`.
- Aggregate legend `Representation` собирается из channel metadata owner-authored
  sources, дедуплицирует общие записи и не создаёт Map-палитру. При aggregate Off она
  остаётся видимой muted. Scoped Reset работает in-place и сбрасывает только Map `D`
  descriptor-слоёв, masks к `defaultEnabled`, Morph Map presentation и Wind Map
  vector scale/thickness. Editor Mode, Map Display/stack/lift/spacing, `Chunks · Map`,
  production Enable и runtime owner `D` не изменяются.
- В Map легенда является намеренным исключением общего owner-поведения: она всегда
  стоит слева от `D`, остаётся видимой muted при `D Off`, а при unavailable становится
  disabled/muted и показывает причину. Вне Map owner/chunk легенда при `D Off`
  по-прежнему скрывается.
- Per-owner строки `Representation` живут только внутри соответствующей collapsed
  owner Folder общего блока `Map → Representation`, построенного из descriptor
  registry без ручного whitelist. Они обновляются live по provider/event без
  покадровой перестройки GUI или полного refresh. Labels сохраняют English/technical primary;
  русское пояснение и точная причина следуют общему Info-контракту. При `Show disabled layers`
  Off выключенный production owner скрыт; при On deterministic authored source
  показывается muted. Отсутствующий source остаётся disabled с точной причиной и
  не заменяется fake geometry.
- Map хранит flat channel mask по стабильному `ownerId/layerId/channelId` и передаёт
  его legend/renderer без mirror. `D` является master, но не переписывает channels;
  unavailable сохраняет оба requested-state. Source availability не зависит от
  Camera/frustum/focus/retained records/residency/production LOD.
- Display stack выражается только в canonical base cells:
  `layer_lift_cells` поднимает всю authored-группу, а `layer_spacing_cells` назначает
  один компактный slot каждому available + включённому presentation identity
  descriptor-а: `descriptor.groupId`, а при его отсутствии `descriptor.key`.
  Порядок — `Morph → Grass → Objects → Trees → Wind → Islands`, затем будущие
  bounded descriptors по стабильной identity. Все channels одного descriptor-а
  делят один offset; `source.ownerId`, `layerId` и `surfaceStackOrder` slots не
  назначают. Поэтому Morph и Objects имеют разные Map slots, хотя Objects сохраняет
  runtime owner `morph_mesh`. Ordinal slots компактен и one-based (`1…N`), поэтому
  один effective descriptor тоже реагирует на spacing.
  Одинаковая Y-дельта применяется к
  `scalar / point / volume / ellipsoid / edge / vector`, сохраняя относительную XYZ
  геометрию owner-а. Выключенные/unavailable owners не занимают место, оставшиеся
  slots пересчитываются компактно; unavailable Cloud slot не получает.
- Stack — только Map-owned presentation transform: он не мутирует authored source,
  datum identity, owner config/generation/revision и не получает второй persisted
  master. `layer_stack_enabled = false` удаляет lift/spacing и возвращает authored
  XYZ без stack-offset. Scoped Reset `Representation` не меняет Map Display
  `layer_stack_enabled / layer_lift_cells / layer_spacing_cells`.

### Общий контракт слоя

Обязательная одинаковая часть каждого нового chunk-aware объекта:

- `Layer Status` — read-only состояние production master владельца; production
  `⏻` остаётся только в корневой runtime Folder и не дублируется в chunk Folder;
- `Window Bands` — Near/Mid/Far как полные нечётные окна; одноуровневый слой может объявить одно нечётное `Active Window` без фиктивных LOD-зон;
- `Population` — количество или budget, если слой создаёт instances;
- `Connected Data / Distribution Source` — read-only monitor реального источника
  Density/Height/custom map, без второй общей texture. Он не оформляется disabled
  select-ом. Selector появляется только после реализации двух или более реальных
  provider-ов и owner-owned apply/save path;
- `Edge Transition` — перечисляет только точные переходы, которые реально
  обслуживает runtime владельца (`External Enter/Leave`, конкретные LOD Handoff,
  `Outer Edge Fade` и т. п.). Один общий `Blend` без указания границы и
  несуществующие transition controls запрещены;
- `Representation` — стабильная декларация возможностей владельца и единый
  полноширинный набор строк:
  `ownerId/layerId`, `spatialType`, `runtimeKind`, реальный
  `maximumSupportedLodCount/index`, активный LOD и стадии
  `production / simplified / schematic` с evidence и unavailable reason.
  Generic-типы контракта живут в `Components/WorldField/ChunkRepresentation.ts`;
  owner-снапшот может нести свои поля, но обязан структурно удовлетворять общей
  форме (эталон MorphMesh закреплён compile-time assert-ом), а общий builder и карта
  читают только её.
  `Production` и `Simplified` обязаны ссылаться на действительно существующие
  mesh/model/records. `Schematic` строится только из owner-authored canonical source:
  source может переиспользовать production generation sampler, но Map не читает
  runtime records, Camera или residency. Результат рисуется простыми примитивами без
  GLTF, PBR-текстур и animation mixer и никогда не считается дополнительным LOD.
  `maximumSupportedLodCount` сам по себе не создаёт selector
  `Representation`. Он появляется только если owner descriptor публикует отдельную
  настоящую capability: допустимые ступени, availability и реальный
  apply/commit/save path.
  Production force меняет каноническую LOD-политику owner-а. Preview override меняет только
  явно объявленный owner preview-path и не выдаётся за текущий production LOD.
  Runtime evidence включает фактический effective/requested mode, topology revision
  и owner-provided доказательство стадии. Если редактируемая capability временно недоступна,
  настоящий control остаётся disabled с причиной; скрытый fake mode запрещён.
  Нереализованная стадия показывается disabled с причиной,
  а карта читает descriptor владельца и не создаёт свою копию;
- `D` — полная planned-layout сетка, не включающая production master. Нулевой
  production output и `Owner Off` не делают deterministic debug capability
  недоступной;
- `Debug Display / Trace Height Offset, world` — отдельное сохраняемое смещение
  сетки по Y для каждого владельца, диапазон `-20…20`, шаг `0.05`. Поле есть в
  локальной и центральной Chunk-панели, но не разрастается в Quick `CHK`.

Единообразие owner-групп (обязательно для каждого владельца; одинаковый смысл —
одинаковая подпись, расхождения считаются багом контракта):

- Канонический порядок и названия секций: `Layer Status → Debug Display →
  Window Bands → Vertical LOD → Distribution / Generation → Quality →
  Edge Transition → Representation → Advanced`. Локальные синонимы одинаковых
  секций и полей запрещены; новое имя допустимо только для действительно
  уникальной возможности владельца.
- `Vertical LOD (Вертикаль)` — normal collapsed Folder и единственный заголовок
  вертикальной политики у surface-owner. Header строго
  `[⏻][legend][D][↺][ⓘ]`: `⏻` привязан через `headerEnableFieldId` к
  `SurfaceVerticalLodConfig.enabled`, а локальный `D` является отдельным
  owner-owned дочерним debug binding. Корневой `Chunks D` остаётся parent master
  всего поддерева. Схема одна — общий `SurfaceVerticalLodConfig`
  (`near_end_cells / fit_end_cells / far_end_cells / hysteresis_cells /
  smoothing_s`). Пороги задаются только в целых клетках базового куба, подпись
  оканчивается на `, cells`, шаг 1. `smoothing_s` показывается активным только
  когда owner действительно применяет его; иначе поле скрыто либо disabled с
  точной причиной. Собственные дубли схемы, mirror-config и второй apply/save
  path запрещены; секция создаётся общим
  `createSurfaceVerticalLodSection(...)`.
- Цвета residency-тиров едины во всех проекциях (band-подписи `Window Bands`,
  легенды, planned-trace, карта): Near — зелёный, Mid — жёлтый, Far — красный,
  Preload — фиолетовый. Единственный источник —
  `Components/WorldField/ChunkTierColors.ts`; локальные HEX-дубли запрещены.
  `ChunkWindowGui` обязан красить подписи полос этими токенами.
- `Representation` отображается полноширинным текстовым блоком: название стадии
  и причина недоступности занимают всю ширину строки и читаются целиком. Узкая
  правая monitor-колонка допустима только как временный фолбэк до общего
  text-row helper и считается техдолгом.
- Локальная chunk Folder не содержит автоматически добавленную строку-ссылку
  `↗ Чанк · <Owner>` или вторую `▦`. Единственный `D` и кликабельная легенда
  каналов (`DebugLegendItem.channel`) находятся в
  header этой Folder и читают тот же debug-config, что центральная проекция;
  порядок всегда `[legend][D][↺][ⓘ]`; строки `D · trace` и checkbox-копии
  каналов внутри содержимого запрещены.
- Frustum submission — постоянный инвариант («шесть состояний»), а не
  пользовательская настройка: галочки в GUI не существует ни у одного владельца.
  Culling всегда считается по `optimizationCamera` (игровая debug-preview камера
  Hero, если она создана, иначе фактическая frame camera) — включив Development
  Camera и debug-preview героя, наблюдатель видит отсечение «игровыми глазами»
  со стороны; смена камер-системы этот контракт не меняет. Сохранённое поле
  `frustum_visibility` MorphMesh остаётся только совместимостью сейвов
  (default `true`) и из GUI удаляется.
- Пустые контейнеры запрещены: если у владельца нет данных или карты для секции
  (например, LOD Records map), секция и группа не создаются вовсе. Disabled с
  причиной применяется к конкретному control-у возможности, а не к пустой папке.
- Стиль planned-trace и debug-сеток един: цвета тиров — только токены
  `ChunkTierColors` (`Near=green`, `Mid/Fit=yellow`, `Far=red`,
  `Preload=purple`); у всех trace один depth-режим (`depthTest: true`,
  `depthWrite: false`). `surface_shell` рисует canonical Surface XZ grid.
  `volume_3d` использует собственную настоящую XYZ-grid и не переиспользует
  surface-политику как fake cells.
- Surface Chunk Debug Contract v2 реализует общий `ChunkLayerTraceView`.
  Canonical grid адресуется относительно `WorldField.origin`; continuous
  `WORLD_SCROLL` применяется transform-ом корневой trace-группы. Active
  Near/Mid/Far bands пересчитываются только при смене focus cell либо config/
  topology revision. При неподвижной cell запрещены per-frame recreation
  геометрии и GPU upload.
- Vertical D рисует реальные `near/fit/far` thresholds как XY/ZY cross-section
  и `Policy Bounds`: для каждого tier отдельная 12-рёберная призма с его
  собственным XZ footprint и vertical threshold. Грани, диагональные
  перекрестия, внутренняя паутина и fake XYZ cells запрещены. Геометрия и
  атрибуты pooled/reused; `D Off` не выполняет sampling, rebuild или update.
  Legacy `update()/updateCells()` сохраняются только для ещё не мигрировавших
  owners; эталон v2 — Grass через `updateSurface(...)`.
- Volume trace объёмных владельцев един: общий `ChunkVolumeTraceView`
  (вложенные Near/Mid/Far/Preload XYZ-рамки по 12 рёбер, цвета только
  `CHUNK_TIER_COLORS`, geometry rebuild только по state key, движение —
  transform корня, общий depth-режим и Trace Height Offset) поверх общего
  геометрического слоя `ChunkTraceGeometry.ts` (писатель 12-рёберного бокса,
  решётки XZ/XYZ с cap, пул Float32-буферов). Остров — тонкий подкласс
  `IslandFieldVolumeTraceView`; Wind Region Grid держит owner-надстройки
  (sampled inner grids, residency point cloud, fixed region Y, rebase для
  float precision) локальными расширениями поверх общего класса. Legacy
  `WorldWindVolumeTraceView` — comparison-only (`Legacy Slab · Migration`) и
  на общий класс намеренно не мигрирует.
- Основной trace владельца всегда остаётся на canonical world/content
  focus-cell. Переключатель, который переносит единственную сетку с контента
  на Hero, запрещён: иначе невозможно одновременно сравнить область объекта и
  окно вокруг героя.
- `Hero Probe` — общий additive boolean внутри `Debug Display` каждого
  production chunk-owner-а (`createChunkTraceHeroProbeField(...)`, default
  off). Он строит вторую бледную **точную topology этого владельца вокруг
  canonical Hero** в отдельном pooled presentation-only RGBA-буфере. Primary
  world/content trace остаётся на месте. Probe не читает и не создаёт residency,
  records, seeds, lifecycle, production instances или frustum. Без валидного
  `ProductionFocus` проекция скрыта, но requested config не стирается. `D Off`
  скрывает primary и Probe и не выполняет их update/rebuild.
- Оси Probe следуют реальной семантике владельца: Morph/Grass/Trees/Objects
  показывают XZ topology и симметричные пороги `|ΔY|` вокруг Hero, а primary
  world-bound surface trace, Focus Cell и колонна остаются на поверхности;
  IslandField показывает полную XYZ-решётку своих окон. Wind не переносит
  authored Ground/Mid/Sky: вокруг Hero рисуется только его фактическая
  N/M/F/P topology residency search-window, а fixed regions остаются на primary.
- Пересечения Probe с deterministic domain владельца насыщаются общей
  `band.alpha`: базовая альфа — `CHUNK_TRACE_HERO_PROBE_ALPHA`, максимум
  пересечения — `CHUNK_TRACE_HERO_PROBE_INTERSECTION_ALPHA`. Default domain —
  реальные owner window bands; owner может передать несколько стабильных
  authored domains (задел ground + islands). Retained records и Camera domain-ом
  не являются. Domain center квантуется относительно Probe в клетках; topology,
  domain revision/relative cell и band-alpha входят в geometry state key.
  Непрерывное движение Hero/host внутри key меняет только transform.
- CloudField не получает Probe (fullscreen field без production chunks), Map
  page grid не получает Probe (Map Document не production owner), legacy
  Field не поддерживается.
- Миграция save: явный новый boolean имеет приоритет; иначе старое
  `grid_anchor/debug_grid_anchor/lod_debug_grid_anchor/
  chunk_debug_grid_anchor === "hero"` становится `Hero Probe = true`,
  `"world"` — false. После normalize/save legacy-ключ удаляется.
- Зонирование от героя — обязательный общий контракт дебаг-раскраски для
  текущих И БУДУЩИХ владельцев (реализация:
  `ChunkTraceDebugFields.ts` — `resolveEffectiveVerticalZone` /
  `combineEffectiveZones` / `resolveEffectiveZonePresentation`; поле
  «Effective» через `createChunkTraceEffectiveField(...)`, default off):
  - палитра стадий: Near зелёный / Mid жёлтый / Far красный / Preload
    фиолетовый / **Out** = Far-цвет с `CHUNK_TRACE_OUT_ALPHA` (~0.25,
    «призрак»). Только общие токены, локальные HEX запрещены;
  - зона клетки/полосы = Chebyshev-расстояние в КЛЕТКАХ от canonical Hero
    focus cell по всем осям: горизонталь — окна полос владельца, вертикаль —
    пороги vertical-LOD-конфига владельца
    (`near_end/fit_end/far_end`, интерпретируемые как
    `|heroCellY − surfaceCellY|` для surface owners); итоговая зона =
    max(горизонтальная, вертикальная), preload остаётся preload;
  - Out — всё, что за последней границей (за preload; для surface —
    вертикаль за `far_end`): в релизе объект там НЕ рисуется, в дебаге виден
    полупрозрачным «призраком». Если всё окно владельца в Out — весь трейс
    уходит в призрачную альфу. Production cull за Out и появление на
    границах — отдельные задачи Appearance Contract / SpeedLod; здесь только
    контракт и дебаг-презентация;
  - источник вертикали — canonical Hero
    (`ProductionFocus.heroWorldPosition` / `_traceHeroWorld`), НЕ камера. С
    этапа 1.3 production vertical LOD тоже hero-driven (амендмент §3.1),
    поэтому дебаг-зоны и фактическое упрощение согласованы; камера влияет
    только на frustum/visible/submitted;
  - Y-клетка героя в Effective квантуется общим Schmitt-латчем
    (`resolveChunkTraceLatchedCell`, 0.15 клетки): зона входит в geometry
    state key, и без латча герой, зависший на границе Y-клетки у
    вертикального порога, дёргал бы повторные re-upload сетки;
  - Effective и Hero Probe независимы: Effective красит основной world/content
    trace, Probe строит owner topology у Hero и подсвечивает только её domain-
    пересечения;
  - перекраска — через geometry state key (смена клетки героя — редкое
    событие), не per-frame; residency, records, IDs и seed режим не читают;
  - у volume-владельцев (IslandField, Wind Region Grid) поле disabled с
    причиной «окна уже объёмные — зонирование выполняется в residency»: их
    полосы уже красятся своими объёмными окнами.
- Rebase-референс Wind Region trace — ЛАТЧЕННАЯ residency-клетка
  (`layout.residencyFocusCell`, Schmitt-латч с hysteresis), а не сырой
  `focusCell`: residency-рамки центрированы на ней же, поэтому primary trace
  не прыгает ±клетка при колебании героя у границы. `show_focus_cell` Wind
  помечает латченную клетку; сырая отдельно не рисуется.
- Единые 4 зоны: D-trace каждого владельца всегда показывает
  Near/Mid/Far/Preload. Зона, отсутствующая в runtime владельца (preload у
  Grass и Morph terrain, far у Surface Objects), рисуется **inert**:
  синтетическое окно = внешнее реальное окно + 2 клетки, единая пониженная
  альфа `CHUNK_TRACE_INERT_BAND_ALPHA`, а в Window Bands — disabled-поле с
  причиной `CHUNK_WINDOW_INERT_BAND_REASON`. Это debug-контракт: runtime-тиры
  и производственные конфиги владельцев НЕ создаются.
- Подсветка focus-клетки: общее поле «Focus Cell» секции Debug Display
  (`createChunkTraceFocusCellField(...)`, default on внутри D; прецедент —
  Wind `show_focus_cell`, которое остаётся его полем). Оба общих view рисуют
  отдельный одноклеточный 12-рёберный бокс цветом токена
  `CHUNK_TRACE_FOCUS_COLOR` (`ChunkTierColors.ts`); per-frame меняется ТОЛЬКО
  position = (центр focus-клетки − якорь): в world это локальный ноль, в hero
  старый режим больше не используется. Hero Probe не заменяет Focus Cell:
  бокс помечает один production address, Probe показывает hero-centric topology
  и её пересечение с domain владельца.
  Локальные HEX запрещены.
- Focus-бокс проходит через общий презентационный Schmitt-латч
  (`resolveChunkTraceLatchedCell`, гистерезис 0.15 клетки, оба общих view):
  бокс «приклеен» к клетке и делает ровно один шаг при пересечении с
  запасом — без по-кадрового дребезга на границе. Латч ТОЛЬКО
  презентационный (residency не читает); Wind остаётся на своём родном
  латче residencyFocusCell. Policy/active-призмы остаются на world/content
  trace; surface Probe отдельно показывает симметричные `|ΔY|` thresholds вокруг
  Hero, не перемещая primary policy с поверхности.
- Связка Focus Cell с высотой героя (surface owners): дубль бокса — это
  Y-КЛЕТКА героя (center-index, та же cellSize, тот же латч): шагает по
  клеткам, не скользит; колонна соединяет поверхностную клетку с центром
  Y-клетки героя. Герой в приповерхностной клетке (офсет ≈0) — дубль и
  колонна скрыты. Оба — unit-примитивы, per-frame только position/scale
  (transform-only). Island/Wind эту связку не рисуют (их бокс уже объёмный).
- Методика проверки vertical LOD (амендмент §3.1, этап 1.3): production tier
  считается от canonical ГЕРОЯ, как и residency — hero-driven geometry
  policy. Вертикальная метрика — |дистанция по Y между героем и
  поверхностью| (общий `surfaceVerticalDistanceCells`, РАССТОЯНИЕ, а не
  «высота над поверхностью»): взгляд из-под мира с дистанции D даёт тот же
  tier, что сверху с D; кламп нулём запрещён. Камеры (observer, hero
  preview) на tier/state keys НЕ влияют — `optimizationCamera` остаётся
  только frustum/visible/submitted. Мониторы
  `Vertical LOD` / `Altitude, cells` — read-only строки Layer Status каждого
  surface-владельца. При tier far/off полосы Near/Mid схлопываются в
  равномерный меш пониженного разрешения — это by design, а не пропажа полос.
- Внутренняя решётка островов: поле `inner_lattice: off | near | all`
  (default off) в debug IslandField. Рисуется клеточная разлиновка только на
  ГРАНЯХ окон (общий `boxFaceLattice` writer: полные XZ-решётки на верхней и
  нижней гранях + вертикальные линии на 4 боковых, без внутренних сечений;
  cap 32 деления на ось). `near` — грани Near-окна, `all` — грани всех
  четырёх окон. Вершины при окне W: `16×(W+1)`; дефолты 5/9/15/17 →
  96/160/256/288. Переключение пересобирает только trace-буфер и не трогает
  residency/records/geometry островов.
- Активный vertical tier подсвечивается отдельной overlay-призмой поверх
  planned-призм: владелец передаёт фактическое production-состояние
  (`surfaceVerticalLodTraceLevelId(_verticalLodTier)`), view меняет только
  transform/scale/цвет unit-призмы — geometry rebuild при смене tier не
  выполняется. Источник — реальный tier владельца, не пересчёт в debug.
- Контрольный размер v2: при base cell `5`, XZ windows `5/9/31` имеют world
  spans `25/45/155`, а vertical thresholds `5/9/31 cells` находятся на
  `25/45/155 world units` над base plane. Canonical cells не скользят по terrain;
  crossing focus cell меняет active address один раз.
- Не-chunk владельцы (SkyBox, погодные и другие глобальные/полноэкранные
  эффекты) используют тот же канон заголовка и подписей (`⏻ / ⓘ / D / ↺`,
  naming, цвета токенов), но без chunk-осей: Window Bands, Representation и
  chunk-группы у них не создаются вовсе.

### Единая презентация чанков: owner trace + Hero Probe (этап 2.5)

- Глобальная owner-less `Hero Lattice`, её отдельные окна 5/9/15/17,
  `hero_lattice_config`, `HeroLatticeTrace` и `ChunkTraceFrameFocus`
  запрещены и удалены. У Hero нет собственной универсальной topology:
  размеры и оси всегда принадлежат рассматриваемому владельцу.
- Каждый из шести production chunk-owner-ов показывает одновременно:
  насыщенный primary world/content trace с его реальными окнами и, при
  включённом `Hero Probe`, бледную topology этого owner-а вокруг Hero. Цвета —
  `CHUNK_TIER_COLORS`; локальные палитры и независимые окна запрещены.
- `ChunkLayerTraceView` и `ChunkVolumeTraceView` сохраняют primary geometry и
  держат второй pooled presentation-only RGBA-буфер Probe. Это не production
  geometry owner: buffer содержит только линии topology и domain-alpha.
- Surface Probe строит XZ owner grid на Hero XYZ и симметричные `|ΔY|`
  thresholds его Vertical policy. Focus Cell/column и primary policy остаются
  на world trace. Island Probe строит полную XYZ lattice. Wind держит primary
  Ground/Mid/Sky authored и hero-centric XYZ residency search topology.
- Вне deterministic owner domain линии используют
  `CHUNK_TRACE_HERO_PROBE_ALPHA`; пересекающиеся отрезки насыщаются до
  `CHUNK_TRACE_HERO_PROBE_INTERSECTION_ALPHA` через `band.alpha`. Default source
  — реальные owner window bands. Wind передаёт fixed authored region bounds;
  будущий Grass может передать несколько authored ground/island domains, но
  якорь Probe остаётся Hero. Retained records и Camera domain-ом не становятся.
- Continuous Hero/host motion выполняется transform-only. Rebuild/partial RGBA
  upload разрешён только при смене topology или квантованного domain state key
  (revision, relative cell, extents, band-alpha). В статике upload counters не
  растут; `D Off` — нулевая стоимость.

Дополнительные возможности объявляются самим владельцем:

- MorphMesh: Near/Mid/Far windows, per-band surface resolution, постоянный
  frustum submission и единый настоящий Representation selector; второй legacy
  topology и пустая оболочка `Advanced` запрещены;
- Grass: canonical field tiles/roots и per-band grass count; `Quality` маркирует
  Near/Mid/Far только через `ChunkTierColors`. `Edge Transition` отдельно
  называет `External Enter/Leave`, общий production
  `Near↔Mid / Mid↔Far LOD Handoff` и `Outer Edge Fade`. `Interaction Atlas` —
  normal Folder с canonical `ch_size/resolution`, чтобы Folder-контекст
  сохранялся в UI и clipboard. Fake Representation selector и второй renderer/D
  запрещены;
- Surface Objects: Rocks/Shrubs/Cover records, реальные Near/Mid/Preload bands и
  hero-height Vertical LOD (амендмент §3.1) через production apply path;
- Trees: total budget, fade curve/times, Center Exclusion и Legacy Far Proxy.
- Islands: sparse spacing/density, полный XYZ Near/Mid/Far/Preload вокруг
  Production-Focus (Hero), record budget, per-tier shell resolution и
  camera-frustum mesh visibility.
- Wind Particles `Legacy Slab · Migration`: active XZ window, Y Cells, Min/Max Height,
  Height Reference и legacy edge fade. Это сравнительный layout общего instanced pool,
  а не production wind chunks; в Quick он не проецируется.
- Wind Region Grid: registry fixed regions/profiles, read-only base cell,
  `base_cell_y / height_cells`, bounded XZ placement либо world stratum, XYZ
  Near/Mid/Far/Preload, swept/hysteresis, общий packed particle pool и отдельный
  all-region trace.

`Preload`, `Center Exclusion` и legacy proxy живут в `Advanced`: они не являются четвёртой основной визуальной LOD-зоной и не разрастаются в Quick Panel.

### Добавление нового chunk-aware объекта

1. Назначить production owner и источник истины: config, runtime records/instances, distribution sampler и обычный apply/save/rebuild callback. Debug и GUI не становятся источниками production-данных.
2. Выбрать стабильный `ChunkLayerId`, accent/color tokens и создать один `ChunkLayerControl` поверх config владельца.
3. Owner builder следует единому порядку применимых секций: `Layer Status / Debug
   Display / Window Bands / Vertical LOD / Distribution или Generation / Quality /
   Edge Transition / Representation / Advanced`. Header `D` не дублируется строкой
   внутри `Debug Display`. Capability descriptor указывает реальный maximum LOD и
   доказательство каждой стадии; отсутствующие возможности не выдумываются.
4. Смонтировать один и тот же builder в обычной локальной Folder
   `Chunks · <Owner>` и центрально в `Chunks`. Локальная Folder создаётся первым
   child owner-а, один раз и изначально полностью скрытой; Coordinator центральной
   проекции создаёт только Folder/tab и обратный `↗`, не повторяя labels, limits или
   callbacks. Ни одна chunk Folder не регистрирует production Enable.
5. Оставить единственный `⏻` в корневой runtime Folder владельца и добавить рядом
   `▦` через общий `addTweakpaneCanonicalFolderToggle(...)`. Первый клик только
   показывает эту же Folder и раскрывает её, второй полностью скрывает; active-state
   кнопки равен видимости Folder. Toggle не является ссылкой, не прокручивает Pane,
   не вызывает focus/flash/navigation и не пересоздаёт Folder/builder. В chunk header
   добавить owner-owned `[legend][D][↺][ⓘ]`. Второй drawer, вторая `▦`,
   беззаголовочная service Folder, автоматическая строка `↗ Чанк` и строка
   `D · trace` запрещены. Новую
   owner-кнопку `CHK` в QuickPanel не создавать. Если владелец уже представлен в
   общем Quick `CHK`, descriptor читает snapshot/actions владельца и не создаёт
   config, mirror values или отдельный rebuild path.
6. Явно назвать реальный `Distribution Source`: `Off / Height / Density / Height×Density / custom production sampler`. Ground Height читает общий `WorldField`/Morph Terrain Alpha; debug-представление не создаёт вторую texture/map.
7. `D` показывает полную planned-layout trace независимо от production master. Density, frustum, accepted records и fade не вырезают planned cells; отдельная evidence-карта retained records получает свой owner-флаг.
8. Если нужен 2D/GPU preview, зарегистрировать provider по checklist `DEBUG_MAP_DOCK.md` и отдельную кнопку/точную ссылку в Quick `DBG`. 2D map и 3D trace не включают друг друга.
9. Сохранить disposer каждого Quick/Tweakpane target и navigation handle, затем
   освободить их при dispose/recreate owner GUI.
10. Для сложного распределения/streaming создать профильный `*_RULES.md` рядом с объектом и добавить ссылку в `PROJECT_RULES.ru.md`; простой adapter отдельного rules не требует.
11. Перед приёмкой проверить один `⏻` только у owner root, root `▦`, который
   без navigation показывает/полностью скрывает единственную заранее созданную
   обычную вложенную chunk Folder, её физическое первое место, normal header
   `[legend][D][↺][ⓘ]`, отсутствие `D · trace`, второй `▦` и строки `↗ Чанк`,
   обратный `↗` центральной проекции, reset in-place, reload save,
   Representation evidence, trace при owner Off, availability карты и отсутствие
   rebuild/update при закрытом debug.

Результат паспорт-аудита Grass / Trees / Surface Objects:

- world/wind/island dependencies Grass и Trees проходят через owner-порты с
  neutral/static/no-record заглушками; Surface Objects остаётся внутренним scatter-слоем Morph;
- retained snapshots публикуют логические `phase/presenceRender` отдельно от production fade;
- все три owner descriptor имеют structural generic evidence и asset-free schematic
  source; WorldMap подключает каждый реальный source одним descriptor-ом, а
  composition без consumer-а публикует disabled с точной причиной;
- owner root содержит единственный `⏻` и один visibility-toggle `▦`, а вложенная
  `Chunks · <Owner>` соблюдает header `[legend][D][↺][ⓘ]`, полностью скрыта по умолчанию и не
  дублирует `Enabled`.

## Field Debug: что переиспользуется

- `FieldDebugSystem` не является отброшенной второй чанковой системой: он читает `WorldField.activeChunks`, общий `chunkSize` и общий field-space.
- Его `render_chunk_window`, `render_chunk_resolution`, `vector_chunk_window` и `render_chunk_padding` управляют только диагностическим изображением и никогда не становятся источником production LOD.
- Отдельная пользовательская папка `Field Debug` запрещена. Обычная вложенная
  Folder называется `Field · Legacy Diagnostic`; её header содержит
  `[legend][D][↺][ⓘ]`, но не production Enable, а корневой `▦` только управляет
  показом/полным скрытием этой же Folder без navigation/focus. Канонические каналы
  остаются прежними: `Core / World Physics / Near / Collider / Capture / Layer
  hold / Surface follow`; общие бюджеты и focus history находятся в её
  `Debug rendering`.
- Backend разделяет четыре вида данных: `planned` (chunk/surface layout), `active` (sampled field), `applied` (read-only consumer response) и `focus` (ограниченная история). `applied` не содержит итоговую скорость/позицию consumer-а и никогда не возвращается во вход physics solver-а.
- Локальная и центральная `Field · Legacy Diagnostic` являются UI-проекциями
  одного объекта `FieldDebugConfig`; mirror-config, отдельный save, отдельные
  callbacks и подключение как нового production/map owner запрещены.
- Dense sampling обязан проходить через `sample_node_budget`, а focus history — через `focus_history_limit` и `focus_vector_limit`. При всех выключенных локальных `D` sampling, geometry rebuild и обход истории не выполняются.
- Полезные части, которые нужно сохранять и переиспользовать:
  - `FieldDebugLayout` для привязки 3D debug-секторов к базовой сетке;
  - pooled surface geometry из `FieldSurfaceLayerRenderer`;
  - surface snapshots и sub-chunk/vector визуализация;
  - focus/anchor overlays.
- Общая 2D Chunk Debug Map позже получает adapter-ы от World/Morph/Grass/Cloud и может читать snapshots Field Debug, но не должна зависеть от того, включён ли его 3D render.
- Production-система не должна брать данные из debug mesh: направление только `WorldField/config/runtime -> debug adapter`, не наоборот.

## Debug и производительность

- У chunk-системы есть единый GUI-раздел `Chunks`.
- Конфиг хранит:
  - `enabled`
  - `ch_size`
  - `chunkSize`
  - `chunkResolution`
  - `debugShowGrid`
  - `debugShowCenterChunk`
  - `debugShowLocalBounds`
  - `debugShowSamples`
  - `debugShowStartPoints`
  - `debugShowTexture`
- `WorldFieldDebugView` не должен пересобираться каждый кадр: он держит `state key` и пересобирает debug-объекты только при изменении данных или режима показа.
- Header `D` включает только лёгкие `Layout Trace` слои. `Texture Preview` находится в отдельной дочерней группе, по умолчанию выключен и исключён из родительской debug-иерархии, потому что большая плоскость может закрывать сцену.
- Layout trace разрешён при выключенном production owner: тогда показываются planned cells/зоны с нулевыми instances. Он не должен автоматически включать MorphMesh, Grass, Surface Objects, Trees, Wind Particles или IslandField production.
- Morph и Grass используют общий flat planned-grid поверх текущего диапазона
  поверхности; Surface Objects и Trees тем же renderer-ом проводят четыре угла
  каждой клетки по `WorldField`. Во всех случаях `Trace Height Offset` является
  additive world-space смещением и не меняет высоту production-объектов.
- Planned grid перестраивается только по state key окна/revision/offset. Density,
  frustum и fade не имеют права вырезать из неё пустые клетки; поэтому Trees не
  строит сетку по `_records`, где пустые чанки уже удалены бюджетом.
- Текущий legacy Wind Particle trace следует за выбранным Hero/Camera только по XZ,
  а в режиме `World Field Y=0` фиксирует один высотный slab относительно мировой
  плоскости поля. Он показывает `Active Window × Y Cells` одним `LineSegments` draw;
  это не доказательство существования Ground/Mid/Sky регионов.
- Целевой Region Grid trace показывает fixed bounds всех registered regions и отдельно
  их математические residency intersections. Для `world_stratum` меняется только показанный XZ residency
  fragment бесконечной страты; её Y identity и границы остаются мировыми. Trace не
  зависит от density-culling частиц и не увеличивает GPU pool.
- IslandField trace показывает вложенные Near/Mid/Far XYZ lattice одним
  `LineSegments` draw и может работать при выключенном production; record budget,
  density и frustum не вырезают клетки из planned trace.

## Зафиксированные решения из старого WorkPlan

Старый `WorkPlan.md` больше не нужен как отдельный рабочий план. Его устойчивые решения уже сведены здесь:

- для земли не допускается две независимые истины вида `JS perlin` и `GLSL perlin`;
- CPU хранит данные мира по чанкам;
- GPU получает texture из этих же chunk-data;
- герой и игровые объекты читают CPU-данные чанка;
- поверхность, трава и частицы читают texture тех же чанков;
- `readRenderTargetPixels` и per-frame RT не должны быть базовой runtime-архитектурой поверхности;
- `frequency` отвечает только за spatial scale шума и не должна менять скорость движения мира;
- surface texture должна собираться из реального chunk-window, а не только из центральной области;
- debug chunk-системы должен быть дешёвым: постоянные объекты, rebuild только по изменению окна/данных/режима;
- деревья и другие локальные слои должны постепенно уходить от кадрового поиска высоты к spawn/recycle по chunk-data.

Критерий успеха chunk-системы:

- поверхность и герой синхронны;
- нет секторных провалов;
- FPS не падает из-за debug или постоянного rebuild;
- `3x3` и `5x5` окна реально показывают мир за пределами центра;
- поверхность может быть больше локальной зоны травы/частиц/деревьев без нового рассинхрона.

## Что важно помнить дальше

- Текущая chunk-система уже отделена от `SkyBox`.
- Единственная реальная связь `SkyBox` с миром идёт не через chunk-data, а через чтение движения мира из `MorphMesh` / `WorldField`, и только если включён `followHero`.
- Если дальше работа идёт только по небу, основную terrain-часть можно считать отдельным завершённым модулем с точками входа `WorldField`, `MorphMesh` и `WorldFieldDebugView`.

## Текущая видимость visual-слоёв и переход к residency (2026-07)

Сейчас нет одного общего visual streaming-runtime поверх `WorldField`. `WorldField`
остаётся camera-independent источником XZ chunk-space и данных мира. При этом Grass,
Trees и Surface Objects уже имеют собственный XZ edge streaming/reuse; Morph держит
постоянную carrier-сетку и использует frustum visibility; Cloud остаётся fullscreen
field. До отдельной миграции полёт по Y не должен самопроизвольно создавать, удалять
или пересаживать все render-чанки.

Будущая XYZ-residency вводится owner adapters по проектируемому контракту выше. Она
может активировать/затухать/освобождать только внешние cells конкретного владельца при
переходе XZ/Y границы и обязана переиспользовать пересечение. Ground-bound владельцы
остаются `surface_shell` и получают altitude policy без пустых Y-копий. True-volume
владельцы используют стабильные XYZ IDs. Размеры владельцев остаются целыми
множителями базового куба, а оптимальные Near/Mid/Far бюджеты проверяются отдельно.
