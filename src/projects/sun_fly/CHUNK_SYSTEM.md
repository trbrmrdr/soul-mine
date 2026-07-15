# Sun Fly: chunk-system

Этот документ фиксирует текущее состояние chunk-системы в `sun_fly` по реализованному коду. Он нужен как короткая опора вместо повторного чтения всего `WorkPlan.md`.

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
- `src/projects/sun_fly/Components/WorldField/WorldFieldChunk.ts`
  Носитель данных одного чанка: `heights`, размеры, resolution, sampling.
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
- `src/projects/sun_fly/Components/WorldField/ChunkGuiCoordinator.ts`
  Центральные tabs `Morph / Grass / Objects / Trees / Wind` и двусторонняя навигация.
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
  - `heights: Float32Array`
  - `revision`
- Высота внутри чанка берётся через треугольную интерполяцию `sampleHeightWorld()`.
- Нормаль отдельно не хранится: `sampleNormalWorld()` вычисляет её по соседним height-samples.

## Поток данных по кадру

1. `Sun-FlayApp` создаёт один `WorldField` и передаёт его в `MorphMesh`.
2. `MorphMesh.prepareFrameState()` синхронизирует `WorldField` из своих runtime-параметров:
   - `amplitude`
   - `frequency`
   - `speed`
   - `time`
   - `fieldOffset`
   - `origin`
3. `WorldField.sync()` обновляет фазу мира и при необходимости перестраивает окно чанков.
4. `WorldField.updateSurfaceTexture()` собирает из активных чанков одну `DataTexture`.
5. `MorphMesh`, `Grass`, `Particle`, `Threes` получают одинаковые uniforms через `bindMaterialUniforms()`.
6. `Hero` и другие CPU-клиенты читают ту же землю через `queryPoint1xN()` / `sampleHeightWorld()` / `sampleNormalWorld()`.

Morph Terrain Alpha с источником `Height` также публикуется в `WorldField` как
общий `Ground Height Mask`. Это не новая карта: CPU-потребители получают значение
через `sampleGroundHeightMaskAtField()`, а материалы — параметры той же формулы
через `bindMaterialUniforms()`. Grass использует поле только при явно выбранном
`Height` или `Height × Density`; режим `Off` сохраняет старые пресеты. Surface
Objects и World Visual Lab Trees используют тот же CPU sampler при создании
chunk records, поэтому отдельной distribution texture и per-frame noise pass нет.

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
- Если поменялось только положение окна, но сами данные генерации не поменялись, старые чанки переиспользуются по ключу `chunkX:chunkZ`.

## Как генерируется чанк

- `WorldFieldGenerator.buildChunk()` получает:
  - координаты чанка
  - `amplitude`
  - `frequency`
  - `chunkConfig`
- Дальше он:
  - считает `size`, `resolution`, `px`
  - проходит сетку `(resolution + 1) x (resolution + 1)`
  - вызывает `heightValueStatic(fieldX, fieldZ, amplitude, frequency)`
  - складывает значения в `Float32Array`
- Генератор детерминирован по координатам и параметрам рельефа. В legacy-режиме формула не изменилась; opt-in режим `MorphMesh > Environment > Terrain height` добавляет `seed`, domain warp и macro/hills/ridge/detail слои.

## Как собирается surface texture

- `WorldField.updateSurfaceTexture()` строит texture на всё активное окно, а не на один центральный сектор.
- Размер texture:
  - `windowSize = normalizeChSize(ch_size)`
  - `resolution = windowSize * chunkResolution`
  - `width = resolution + 1`
- Каждый чанк копируется в общий буфер `_copyChunkIntoSurfaceTexture()`.
- Общие границы чанков не дублируются; последняя строка и последний столбец окна копируются отдельно.
- В texture высота сейчас пакуется в `RGBA8` как одинаковое значение в `R/G/B`, `A = 255`.
- Параллельно хранится `_surfaceHeightValues`, где лежит уже распакованная мировая высота для CPU bilinear sampling.

## Какая сейчас иерархия источников высоты

`WorldField.sampleHeightWorld()` использует три уровня:

1. Если точка попадает в собранную surface-grid текущего окна, берётся bilinear-выборка из `_surfaceHeightValues`.
2. Если точка вне surface-grid, но попадает в активный chunk, высота берётся из `WorldFieldChunk`.
3. Если chunk не найден, остаётся аналитический fallback через `heightAtWorld()`.

Это важно: и GPU, и локальные CPU-системы внутри текущего окна опираются на один и тот же surface-grid.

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
- `data window` использует отдельный предел до `97×97`, необходимый для Tree radius `40` и внешнего Preload. Локальные окна Morph/Grass/Cloud сохраняют собственный предел `31`; увеличение Tree-окна не расширяет их визуальные сетки.
- При большом data window действует существующий surface texture budget `2048×2048`: слишком высокий `height samples/cell` автоматически снижается до безопасного значения перед сборкой texture.
- Сохранённые ключи не переименовываются: новые понятные имена являются GUI-labels и не ломают старые save.
- Пространственные параметры разнесены по компактным tabs `Morph / Grass / Objects / Trees / Wind`. Каждый tab вызывает публичный builder владельца и меняет его настоящий config через тот же apply/save/rebuild callback.
- Каждый владелец создаёт один `ChunkLayerControl` поверх своего настоящего config. Один и тот же builder монтируется локально внутри `MorphMesh`, `Grass`, `Surface Objects` или `Trees` и центрально в `Chunks`; это две UI-проекции, но не два config и не mirror-runtime.
- Локальная объектная Folder обязана оставаться полной: количество, окна и специфичные chunk-параметры доступны рядом с объектом. Центральный `Chunks` даёт одинаковое сравнение слоёв и двустороннюю кнопку `↗`; Quick `CHK` даёт только компактный срез того же контракта.
- `CloudField` пока не получает отдельный chunk-tab: его spatial-контракт добавляется только вместе с production builder владельца. `Field Debug` находится в `Diagnostics`, потому что его локальные окна являются диагностикой, а не production LOD.
- `Wind` управляет только пространственным окном `WorldWind` particles. Само поле ветра глобально и аналитично: оно не стримится и не создаёт CPU-объекты по клеткам. `Active Window` делит один GPU pool на XZ-клетки `WorldField`, а `Y Cells` — на стабильные слои внутри height range; population остаётся `window² × particles/chunk` и не умножается на Y, затем ограничивается quality/total cap. Размер окна использует базовый `chunkSize`, но не обрезается data-window `WorldField.ch_size`.
- Названия контролов и accent-цвет владельца берутся из `*GuiMeta` либо из общего chunk-builder, поэтому config/runtime остаются у владельца.
- Цвет заголовка обозначает владельца настройки; будущие зелёный/жёлтый/красный обозначают Near/Mid/Far и не должны смешиваться с цветом владельца.
- Near/Mid/Far/Preload показываются единым интервалом внешних окон. Редактируется только правая граница: `Near · 0→3×3`, `Mid · 3×3→7×7`; левая граница всегда вычисляется из предыдущей зоны и не хранится вторым значением.
- Для radius-based config (`Trees`, `Surface Objects`) GUI честно переводит радиус в полный размер окна: radius `6` показывается как `13×13`. Сохранённый radius key и production-семантика не меняются.
- Изменение spatial config перестраивает текущую production-россыпь обычным callback владельца. Planned-layout trace всегда показывает полную effective-сетку зон, независимо от production enable, density, количества, frustum, fade и готовности ассетов. Точки поверх сетки остаются специализированным evidence фактически принятых объектов; trace не создаёт травинки, деревья, кусты, ассеты или отдельный игровой мир.
- При остановленной птице production-результат остаётся статичным. Изменение config пересобирает выбранный слой, а движение снова показывает его штатное появление и уход на краях; debug trace не подменяет fade/streaming.
- Кнопка `↗` связывает `Chunks` с визуальной группой объекта в обе стороны и при переходе выбирает нужный tab. Навигация не меняет runtime-состояние.

### Общий контракт слоя

Обязательная одинаковая часть каждого нового chunk-aware объекта:

- `Layer Status` — production master владельца;
- `Window Bands` — Near/Mid/Far как полные нечётные окна; одноуровневый слой может объявить одно нечётное `Active Window` без фиктивных LOD-зон;
- `Population` — количество или budget, если слой создаёт instances;
- `Distribution Source` — только описание реального источника Density/Height/custom map, без второй общей texture;
- `Edge Transition` — fade/blend, если он поддержан runtime владельца;
- `D` — полная planned-layout сетка, не включающая production master;
- `Debug Display / Trace Height Offset, world` — отдельное сохраняемое смещение
  сетки по Y для каждого владельца, диапазон `-20…20`, шаг `0.05`. Поле есть в
  локальной и центральной Chunk-панели, но не разрастается в Quick `CHK`.

Дополнительные возможности объявляются самим владельцем:

- MorphMesh: surface resolution, frustum и legacy Center/Outer;
- Grass: Camera Tiles, Organic Roots, per-band grass count и transition blend;
- Surface Objects: Rocks/Shrubs/Cover per chunk и Preload;
- Trees: total budget, fade curve/times, Center Exclusion и Legacy Far Proxy.
- Wind Particles: active XZ window, Y Cells, particles per chunk, total GPU pool cap и Hero/Camera anchor. Это распределение одного draw call, а не production wind chunks.

`Preload`, `Center Exclusion` и legacy proxy живут в `Advanced`: они не являются четвёртой основной визуальной LOD-зоной и не разрастаются в Quick Panel.

### Добавление нового chunk-aware объекта

1. Назначить production owner и источник истины: config, runtime records/instances, distribution sampler и обычный apply/save/rebuild callback. Debug и GUI не становятся источниками production-данных.
2. Выбрать стабильный `ChunkLayerId`, accent/color tokens и создать один `ChunkLayerControl` поверх config владельца.
3. Owner builder обязан содержать полный `Layer Status / Window Bands или Active Window / Population / Distribution Source / Edge Transition / D / Trace Height Offset`, применимый к этому слою, а также локальные `ⓘ` и `↺`.
4. Смонтировать один и тот же builder локально у объекта и центрально в `Chunks`; coordinator создаёт только Folder/tab и двусторонние `↗`, не повторяет labels, limits или callbacks.
5. Добавить компактный `CHK` descriptor только для часто используемых spatial/budget полей. Он читает snapshot/actions владельца, имеет точные target IDs и не создаёт config, mirror values или отдельный rebuild path.
6. Явно назвать реальный `Distribution Source`: `Off / Height / Density / Height×Density / custom production sampler`. Ground Height читает общий `WorldField`/Morph Terrain Alpha; debug-представление не создаёт вторую texture/map.
7. `D` показывает полную planned-layout trace независимо от production master. Density, frustum, accepted records и fade не вырезают planned cells; отдельная evidence-карта retained records получает свой owner-флаг.
8. Если нужен 2D/GPU preview, зарегистрировать provider по checklist `DEBUG_MAP_DOCK.md` и отдельную кнопку/точную ссылку в Quick `DBG`. 2D map и 3D trace не включают друг друга.
9. Сохранить disposer каждой Quick/Tweakpane target registration и освободить его при dispose/recreate owner GUI.
10. Для сложного распределения/streaming создать профильный `*_RULES.md` рядом с объектом и добавить ссылку в `PROJECT_RULES.ru.md`; простой adapter отдельного rules не требует.
11. Перед приёмкой проверить локальную/центральную/CHK проекции, обе `↗`, reset in-place, reload save, trace при owner Off, availability карты и отсутствие rebuild/update при закрытом debug.

## Field Debug: что переиспользуется

- `FieldDebugSystem` не является отброшенной второй чанковой системой: он читает `WorldField.activeChunks`, общий `chunkSize` и общий field-space.
- Его `render_chunk_window`, `render_chunk_resolution`, `vector_chunk_window` и `render_chunk_padding` управляют только диагностическим изображением и никогда не становятся источником production LOD.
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
- Layout trace разрешён при выключенном production owner: тогда показываются planned cells/зоны с нулевыми instances. Он не должен автоматически включать MorphMesh, Grass, Surface Objects, Trees или Wind Particles.
- Morph и Grass используют общий flat planned-grid поверх текущего диапазона
  поверхности; Surface Objects и Trees тем же renderer-ом проводят четыре угла
  каждой клетки по `WorldField`. Во всех случаях `Trace Height Offset` является
  additive world-space смещением и не меняет высоту production-объектов.
- Planned grid перестраивается только по state key окна/revision/offset. Density,
  frustum и fade не имеют права вырезать из неё пустые клетки; поэтому Trees не
  строит сетку по `_records`, где пустые чанки уже удалены бюджетом.
- Wind Particle trace следует за выбранным Hero/Camera anchor, привязывается к
  общей XYZ-раскладке частиц и показывает полное `Active Window × Y Cells` одним
  специализированным `LineSegments` draw. Он не зависит от density-culling частиц
  и не увеличивает GPU pool.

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

## Видимость visual-слоёв (2026-07)

Отдельного visual streaming-runtime поверх `WorldField` нет. `WorldField` остаётся
camera-independent источником chunk-space и данных мира. Постоянные visual-сетки
вроде травы используют фактическую render-камеру только для frustum culling;
поверхность MorphMesh полагается на нативный per-mesh culling Three.js. Полёт мира
не должен создавать, удалять или пересаживать render-чанки.

Будущая Near/Mid/Far схема остаётся общей по контракту и цветам, но не обязана
иметь одинаковый физический размер клетки для каждого потребителя. Morph/Grass/
Cloud используют целые множители `base cell size`; оптимальные множители и три
зоны вводятся отдельными проверяемыми этапами, а не одной общей streaming-группой.
