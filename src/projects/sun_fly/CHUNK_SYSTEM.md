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
- Важно: генератор сейчас детерминирован по координатам и параметрам рельефа, но отдельного `seed` в текущей реализации ещё нет.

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

## Debug и производительность

- У chunk-системы есть отдельный GUI-раздел `World chunks`.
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

## Visual runtime (2026-07)

Поверх WorldField появился read-only слой видимости `Components/WorldField/VisualChunkRuntime.ts`:
frustum-видимость по честным Y-bounds чанков, LOD-кольца, fade с hysteresis и
детерминированные per-chunk seeds (`VisualChunkRuntime.hashChunkSeed` — явный seed,
которого раньше в chunk-системе не было). WorldField остаётся camera-independent
data core; камера попадает в визуальные слои только через runtime.
Правила для новых визуальных слоёв: `VISUAL_RUNTIME_RULES.md`.
