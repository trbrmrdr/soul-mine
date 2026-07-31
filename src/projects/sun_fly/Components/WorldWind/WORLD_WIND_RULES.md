# SunFly World Wind

`WorldWind` — единственный canonical-владелец общего объёмного ветра SunFly. Он хранит
config, интегрированную фазу, аналитическое поле, adapters потребителей и выключаемую
визуализацию. Локальные ветры `CloudField`, `Grass`, `MorphMesh`, `HeroSpirit` и деревьев
остаются художественными входами веток, но не образуют второе общее поле.

## Владелец и пространство

- Canonical config сохраняется владельцем `WorldWind` под ключом
  `world_wind_config`; Tweakpane, Quick Control и runtime меняют один и тот же объект
  через apply/commit владельца.
- `WorldWindSystem` вычисляет поле в logical world-space. В `WORLD_SCROLL` все
  потребители передают позиции через общий контракт `WorldField`, а не ведут свою
  прокрутку, фазу или карту мира.
- Текущий `WorldWindVolumeLayout` вычисляет один legacy snapped slab визуализации;
  renderer, scene debug и volume trace держат собственные безаллокационные instances,
  чтобы один consumer не перезаписывал layout другого. Он не является канонической
  мировой XYZ-сеткой и не представляет несколько Wind Regions.
- Sampling-space и chunk-layout-space различаются намеренно. Sampling продолжает
  включать автономную фазу `time * speed`, а `worldToLayoutFieldXZ` исключает её,
  учитывает unwrapped `WORLD_SCROLL` и закрепляет cell identity относительно мировой
  плоскости `WorldField (0,0)`. Existing terrain/grass sampling transforms не меняются.
- `Base Air` задаёт направление **куда** движется воздух и скорость в world units per
  second. Gust, Volume Noise и Density используют общую интегрированную advection-фазу,
  поэтому изменение скорости или направления не телепортирует рисунок поля.
- Миграция старого `MorphMesh environment.wind` допускается только как начальный seed
  нового config. После миграции старое значение остаётся Local-входом и не является
  runtime mirror нового владельца.
- Нельзя создавать второй `WorldWindManager`, общий wind-config внутри Cloud/Grass или
  синхронизацию, которая записывает resolved-вектор обратно в локальные configs.

## Ветки и режимы синхронизации

Canonical GUI разделяет владельцев и представления поля:

- корневая Folder владельца монтируется как `~ World ~ / Layer / 0.2 Wind`,
  между `0.1 MorphMesh` и `0.3 Island`; перенос GUI не меняет runtime, config key
  или сохранение World Wind;

- `Sky` — `cloud`;
- `Ground` — `grass` и `surface`;
- `Character` — `spirit`;
- `Trees` — `trees`;
- `Wind Particles` — отдельный top-level GPU renderer;
- `Debug Views` — отдельные Scene Vectors, Wind Density Map и Wind Vectors Map.

Each consumer хранит только способ подключения и коэффициенты реакции. Для реально
подключённых веток режимы едины:

- `Off` — ветка получает нулевой wind-вектор;
- `Local` — ветка использует только собственный сохранённый ветер;
- `World` — ветка читает только World Wind;
- `Blend` — смешивает Local и World по `mix`.

`response`, `gust_response`, `noise_response`, `density_response` и
`vertical_response` меняют реакцию конкретной ветки, но не исходное поле. Направление,
сила и фаза общего ветра поэтому согласованы у облаков, травы, поверхности, персонажа
и частиц, а художественный изгиб/масштаб остаётся ответственностью consumer-а.

Вкладка `Trees` заранее сохраняет место ветки в общей схеме, но её controls выключены,
пока реальный tree-runtime не получит adapter. Это не должно маскироваться фиктивным
ветром в debug или легенде. `Wind Particles / Field Response` не имеет собственного
Local-поля: для неё допустимы только `Off`, `World` и `Blend`, где `Blend` управляет
долей общего поля в отображении. Основной enable частиц и этот response-adapter остаются
разными controls; повторное включение частиц из Quick Control восстанавливает `World`,
если adapter ранее был `Off`.

## Объём, шум и плотность

Итоговый sample состоит из `Base + Gust + Volume Noise`, после чего Density мягко
модулирует его величину. Это детерминированное аналитическое 3D FBM-поле, а не fluid
simulation, 3D texture или новая физика столкновений.

- Gust создаёт крупные согласованные зоны усиления и ослабления базового потока.
- Volume Noise добавляет боковое, продольное и вертикальное отклонение по XYZ.
- Density отдаёт `density01` визуализации/debug и меняет скорость между `floor` и полной
  силой. Она не является отдельным направлением ветра.
- Опциональные `vertical_profiles` смешивают `Surface / Air / Cloud` по реальной высоте:
  Surface считается от terrain height, Cloud — от фактических границ cloud slab, Air
  заполняет остаток. Каждый слой меняет speed, direction offset, Gust/Noise variation,
  vertical response и density, но не создаёт второго wind owner.
- Число octaves ограничивается config и профилем визуализации. Дорогой 3D gradient на
  каждую вершину травы или дерева запрещён; consumer получает уже resolved-сигнал либо
  использует дешёвую shader-аппроксимацию общей фазы.

У мира нет одной готовой физической density texture. Grass Density и Tree Density
являются картами размещения объектов и не должны автоматически становиться плотностью
воздуха. World Wind владеет собственной volume density, а связь с поверхностью получает
только через опубликованный `WorldField` contract.

## Контракт WorldField и Ground Height Mask

- CPU-путь переводит world position через `worldToFieldPosition(...)` и читает
  `sampleGroundHeightMaskAtField(...)` только когда Ground Height Mask реально включена.
- Полученное `surfaceDensity01` является optional входом `sampleWorld`; режимы
  `ignore`, `blend` и `multiply` определяют, как он соединяется с procedural density.
- `external_surface_full_height..external_surface_fade_height` плавно убирает влияние
  Ground Height Mask с высотой. Surface map не должна одинаково модулировать воздух у
  земли и облака; при отсутствии surface distance API сохраняет старый full influence.
- Отсутствующая/выключенная Ground Height Mask не заменяется нулём: sampler продолжает
  использовать чистую procedural volume density.
- GPU-визуализация использует существующие `WorldField.bindMaterialUniforms(...)`,
  height texture, её size/offset и опубликованные uniform-параметры Ground Height Mask.
  Отдельная height/density texture для ветра запрещена.
- Height texture нужна частицам для surface band и согласования с рельефом; сама высота
  не объявляется универсальной плотностью воздуха.

## Визуализация и бюджеты GPU

Wind particles — наблюдаемое представление настоящего поля, а не источник его физики.
Renderer держит один фиксированный instanced pool для трёх сохранённых
presentation-режимов:

- `Tracers` — прежние moving Points/Triangles/Streaks с lifetime;
- `Density` — одинаковые мягкие точки: в Region Grid identity стабильна по
  `(regionId, cellX, cellY, cellZ, slot)`, а в migration `Legacy Slab` — только внутри
  текущей slab topology; `density01` меняет только видимое количество через плавный
  deterministic occupancy, а не размер или opacity точки;
- `Hybrid` — тот же статичный объём плюс редкие direction streaks в сильных плотных
  областях. Это orientation marker, а не исторический trail или pressure simulation.

`render_style` ортогонален presentation: `Classic` оставляет прежнюю форму, а
`Lit Orbs` восстанавливает сферическую нормаль, directional light, rim и HDR-ядро
непосредственно во fragment shader существующего pool. Он не добавляет FBO, texture,
simulation или draw call; Hybrid indicators остаются прежними streaks. Surface,
Free Air и Cloud получают общие цветовые tokens из `WorldWindGuiMeta`, смешанные по
тем же реальным terrain/cloud domains. Эти цвета вычисляются и при выключенной
физической модуляции `vertical_profiles`: они показывают домен, а не скрыто включают
разный ветер.

Pool рисуется двумя instanced draw calls без второй симуляции или geometry: additive
color-pass не пишет depth и поэтому порядок instances не вырезает дальние точки;
следующий colorless depth-proxy пишет ближайшую видимую глубину для CloudScreenPass.

CPU не обновляет состояние отдельных элементов и не обходит клетки: стабильный
instance index, logical WorldField cell, Y-layer, lifetime/cycle либо occupancy seed
вычисляются в vertex shader. FBO/state textures и отдельный simulation RT для этого не нужны.

Фактическое число instances вычисляется как:

`min(quality cap, total pool cap, active cells × particles per chunk)`.

Профили качества фиксированы:

- `Low` — cap `512` и одна octave в visualization shader;
- `Balanced` — cap `2048` и не более двух octaves;
- `High` — cap `8192` и настроенное число octaves;
- `Custom` — ручной `count` от `16` до `16384`.

`count`, presentation, render style/форма, quality, Region Grid residency windows и
`particles_per_chunk` являются topology/layout параметрами: перестройка
geometry/pool выполняется только на commit. `window_chunks` и `vertical_cells`
остаются topology-полями только `Legacy Slab · Migration`. Size, opacity, lifetime, motion,
indicator share/threshold, orb light/rim/emission, layer color mix и field response
обновляют uniforms без пересоздания geometry.

`size_space = world` использует перспективно корректный размер `world_size`: дальние
точки естественно уменьшаются. `screen` и старый `size` сохраняют прежний пиксельный
Tracers-вид. Миграция pre-v6 saves без `size_space` использует `screen`, поэтому старые
значения в пикселях не превращаются в огромные world-space billboards.

В `Legacy Slab · Migration` окно ограничено нечётным `window_chunks` вокруг `Hero` или
`Camera` и делится на логические клетки; anchor выбирает только XZ-фокус. В
`height_reference = world_field` диапазон min/max задан относительно `WorldField Y=0`
и не движется за Hero/Camera. `anchor_legacy` оставлен как явный режим сравнения.
Y-диапазон делится на ячейки, стабильные только внутри текущей topology: сейчас
`verticalCellSize = (max_height - min_height) / vertical_cells`. Изменение min/max или
числа слоёв поэтому меняет физическую высоту и Y identity всей legacy-раскладки. Это не
production chunk-storage и не каноническая мировая XYZ-сетка. `world_regions_v1` уже читает
фиксированный куб и независимые XYZ Near/Mid/Far/Preload по контракту
[CHUNK_SYSTEM.md](../../CHUNK_SYSTEM.md).
При переходе границы совпадающая
часть окна сохраняет те же cell/slot seeds, уходящая строка заранее затухает, а новая
мягко входит из нулевого alpha/scale через `edge_fade`. Это chunk-aware визуализация
одного глобального аналитического поля, а не
отдельные production wind chunks или CPU-эмиттеры. Окно использует базовый `chunkSize`,
но не обрезается текущим data-window `WorldField.ch_size`: за пределами height texture
частицы продолжают читать procedural wind, а surface response просто отсутствует.

## Wind Region Grid

Этот раздел описывает канонический контракт и текущий runtime `world_regions_v1`.
`Surface / Air / Cloud` остаются смешиваемыми физическими высотными весами одного поля;
они не создают три production chunk volumes. Region registry независимо размещает
Ground/Mid/Sky records и назначает им profiles, но не меняет `global_analytic` physics.

GPU adapter хранит Preload-residency в одном packed pool, а Far использует как видимую
границу. Identity всегда выводится из `(regionId, cellX, cellY, cellZ, slot)`.
Bounded swept Preload покрывает быстрые переходы, Schmitt hysteresis удерживает focus около
границы, а teleport делает bounded reset. `sparse_pool` использует глобально выровненную
XYZ-подрешётку и поэтому не перенумеровывает retained cells при сдвиге окна.

Residency-фокус Region Grid — canonical `ProductionFocus` (Hero-адрес), а не камера.
`WorldWind.setProductionFocus(focus)` — adapter той же формы, что
`IslandField.update(productionFocus, camera, delta)`: Hero focus выбирает XYZ residency,
focus cell, stable IDs и seed. `WorldWindRegionSetLayout.update(worldField, focusWorld, …)`
выводит focus cell тем же center-index общей решётки, что `ProductionFocus.focusCell`,
поэтому HERO_MOVE и WORLD_SCROLL в одной канонической точке дают одинаковые cells.
С integration pass этапа 2 (2026-07-25) `Sun-FlayApp` вызывает adapter каждый кадр до
`update(...)`; латч действует ровно один кадр, поэтому пропущенный кадр честно падает
на позиционный Hero anchor `update(...)` (тот же `hero.posHero`), а не тянет старый
снапшот. `optimizationCamera`
(`debugPreviewCamera ?? frameCamera`) остаётся conservative frustum/submission: её движение
и поворот при неподвижном Hero меняют только `frustumVisible`/submitted, но не focus cell,
residency, retained cells, packed pool identity или seed. Ручной `visualization.anchor`
(Hero/Camera) больше не управляет production Region Grid residency; он мигрирован в
`Legacy Slab · Migration` (виден/активен только при `layout_mode = legacy_slab`), убран из
Quick и из корневого Wind UI, а старые save продолжают нести значение без нового selector.

- `WorldVolumeGrid` читает один `base_cell_size` из `WorldField.chunkSize`; высота
  клетки равна тому же значению. Ни `Y Cells`, ни высота региона не меняют размер куба.
- `Ground`, `Mid`, `Sky` — первые records `WindRegionRegistry`. Каждый record имеет
  стабильный id/profile, fixed placement в logical layout-space, `base_cell_y`,
  `height_cells`, XZ center/extent либо `world_stratum`, edge fade и priority.
- World-space start/end/center являются derived monitors. При подъёме Hero region не
  сдвигается: меняется только global focus cell и пересечение с residency windows.
- Registry metadata существует независимо от camera и particle debug. Camera может
  запросить visual residency, но не имеет права включать/выключать canonical wind у
  Hero. Gameplay sample остаётся `global_analytic` и зависит от world position, а не
  от visual residency/LOD; region weights — контракт будущего explicit physics opt-in.
- Near/Mid/Far/Preload — отдельные полные XYZ-окна вокруг Hero/Camera interest. Они
  управляют готовностью и качеством visual/cache representation. Для первой версии
  достаточно целых кубических окон; отдельные XZ/Y extents разрешены только в Advanced
  и всё равно считаются количеством базовых кубов.
- Целевой physics resolver при overlap смешивает regions детерминированно по
  `priority`, stable `regionId` и boundary weights. Текущий particle adapter выбирает
  одного visual owner по тем же priority/id; draw order не является blend mode и
  отдельный particle pool на регион запрещён.
- Все частицы остаются в одном fixed GPU pool и получают identity
  `(regionId, cellX, cellY, cellZ, slot)`. CPU публикует compact active ranges и не
  создаёт Object3D/record на каждый потенциальный voxel. Один-cell shift обновляет
  только входящие/уходящие planes; fast movement использует swept preload, teleport —
  отдельный bounded reseed.
- 3D trace использует один кешированный `LineSegments` draw для planned/bounds и один
  постоянный `Points` buffer для samples математических residency shells. Он одновременно
  показывает fixed bounds всех регионов, global origin, focus cell и непересекающиеся
  Near/Mid/Far/Preload shells. `Selected Region` только подчёркивает выбранный record.
  Trace показывает фактические resident/prepared Preload ranges, а не planned-only shell.
  Trace `Color by Region / Profile / Residency` и Sample
  `Appearance / Region / Physical Domain / Residency / Strength / Density` имеют
  независимые легенды и палитры. Factory-default trace-режима — `Residency`
  (общие тиры `CHUNK_TIER_COLORS`, единый вид чанкового D из коробки);
  `Region`/`Profile` остаются документированными режимами слоёв ветра и
  выбираются селектором. Сохранённый `color_by` не мигрируется.
  `Ground/Hero/Cloud/Custom slice` остаётся настройкой 2D map/Scene Vectors и не
  перемещает или скрывает 3D region volumes.

Целевой GUI разделяет ответственность:

- `Wind Particles` — единственный production Enable particle-owner-а, его rendering и
  appearance. В корне нет второго chunk-D или legend;
- обычная вложенная Folder `Chunks · Wind` — без Enable, создаётся один раз первой
  и изначально полностью скрыта. Общий корневой `▦` показывает её раскрытой и
  повторным нажатием полностью скрывает без scroll/focus/flash/navigation, второго
  drawer или builder. Header содержит `[legend][D][↺][ⓘ]`, а второй `▦` и строка
  `↗ Чанк` внутри запрещены; тот же
  `ChunkLayerControl` монтируется в центральную `Chunks → Wind` проекцию;
- `Chunks · Wind / Debug Display` — единственная canonical debug-секция перед
  `Window Bands`; расширенные selector-ы Region Grid trace живут в
  `Advanced / Region Grid Trace Options` и не создают второй `Debug Display`;
- `Chunks · Wind / Distribution / Generation` — настоящие Ground/Mid/Sky records:
  Profile, Coverage, XZ placement, `Base Y · cells`, `Height · cells`, edge fade и
  priority. Старый отдельный верхнеуровневый `Region Grid` не является второй
  видимой пользовательской проекцией;
- `Chunks · Wind / Window Bands` — read-only global cell/origin, XYZ
  Near/Mid/Far/Preload, planned/resident/visible/pool monitors и `D` all-region trace;
  полные нечётные окна монотонны (`Near ≤ Mid ≤ Far ≤ Preload`), а внутренняя
  граница Preload точно совпадает с внешней границей Far;
- Quick `CHK/WND` — master, selected region, `Show All Regions`, compact residency и
  точные ссылки; topology-поля не копируются;
- `Legacy Slab · Migration` — selector миграции и старые `height_reference`,
  `min_height`, `max_height`, `vertical_cells`. Legacy-поля скрыты/заблокированы в
  Region Grid и не показываются в Quick.

Миграция сохраняет прежний renderer как `layout_mode = legacy_slab`; fresh Reset
выбирает `world_regions_v1`, а старые save без `regions` остаются визуально прежними. Если в
сохранённой visualization ещё нет `sample_color_by`, normalize выбирает `Appearance` и
сохраняет прежние `color_low / color_high`; fresh defaults используют `Region`. Сначала
Region Grid работает как particle/debug проекция текущего аналитического поля. Region profiles
сейчас являются placement/debug metadata; их подключение к canonical physics resolver требует
отдельного opt-in. Отсутствие resident visual cells никогда не обнуляет physics.

В `Tracers` каждая частица получает `lifetime_min..max`, распределённую фазу
`spawn_spread` и реально перемещается по sampled flow на `motion_scale`. В Density и
Hybrid lifecycle сохраняется в config, но не действует: точки остаются в quantized
world-space Y-cells, а движущаяся density проявляет/гасит их. `indicator_share` — только
максимальная доля кандидатов; фактическое число решает GPU hash без readback.

`Chunks · Wind` публикует Region Grid через общий `ChunkLayerControl`: XYZ
Near/Mid/Far/Preload, planned/resident/visible counts, packed pool, transition delta и три раздельных
cull counter. `D` рисует все fixed regions и residency shells кешированными buffers.
Read-only `WorldWindChunkRepresentationAdapter` публикует только реально существующие
стадии: Production — единый packed XYZ GPU pool, Schematic — существующий
`WorldWindRegionTraceView`. Отдельной Simplified стадии и selector-а у Wind нет.
`Tracers / Density / Hybrid` называются **Presentation** и меняют вид того же production
carrier, а не force/preview Representation. Локальный chunk Reset сбрасывает только
показанные chunk layout/quality/presentation/debug-параметры, никогда не меняет Production
Enable и не является root Reset всего World Wind.
Quick `CHK / Wind` даёт только компактную Region Grid-проекцию; legacy Active Window, Y Cells,
Height Reference, min/max и layout selector туда не выносятся. Legacy trace доступен только
через canonical migration-группу.

Depth-proxy повторяет тот же alpha-discard и записывает scene depth только для реально
видимого ядра. В Lit Orbs он компилируется без lighting-математики и не пишет
несуществующий широкий halo. Благодаря этому существующий `CloudScreenPass` марширует только
облако перед частицей: частицы над облаками не теряются, а отдельный color+depth RT для
World Wind не нужен.

## World debug и Debug Map

- 3D debug использует переиспользуемый `LineSegments` buffer и тот же `sampleWorld`, что
  consumers. Он работает только от собственного `Scene Vectors D`; старый
  `visualization.mode = vectors/both` мигрируется в этот флаг и больше не является
  пользовательским selector-ом.
- Scene Vectors имеют собственные `scene_grid_xz`, `scene_grid_y`, `scene_depth_mode`,
  `scene_scope`, `scene_window_chunks` и диапазон высоты. `scene_scope = slice`
  сохраняет локальное legacy sample-окно; `all_regions` читает cell centers всех
  включённых fixed regions; `resident_cells` читает их фактические Preload-resident intersections.
  2D-карты используют отдельный `map_grid_xz`; увеличение вертикальных слоёв сцены не
  увеличивает цену карты. Hero, Cloud и Custom samples задают Y только для Slice;
  Ground сохраняет terrain-relative Y. Scene Vectors являются sample view, а не
  planned region trace.
- Источники `base`, `volume`, `resolved`, `difference` используют общие цвета из
  `WorldWindGuiMeta`; `volume` в GUI подписан как компоненты Gust/Noise/Density и не
  означает spatial volume. Renderer и легенда не дублируют HEX-значения.
- Срезы `Ground`, `Hero`, `Cloud`, `Custom` показывают реальные высоты sampling-а;
  Cloud использует общий `resolveCloudFieldVerticalBounds`, а не приблизительную
  `altitude + height * 0.5` формулу. Смена slice не должна менять 3D Region Grid.
- `region_grid.debug.sample_color_by` одинаково классифицирует GPU particles и Scene
  Vectors: художественный Appearance, Region owner, фактический Physical Domain,
  Residency tier, Strength или Density. Region и Physical Domain используют разные
  палитры; сила категориального sample читается по яркости, density — по числу
  одинаковых точек и отдельному scalar-градиенту, но не по размеру.
- `WorldWindSample` публикует `surfaceWeight / airWeight / cloudWeight` независимо от
  `vertical_profiles.enabled`. Эти веса являются evidence реального terrain/cloud
  домена и сами по себе не включают физическую модуляцию профиля.
- Region trace имеет собственный `depth_mode`: `scene` учитывает depth сцены, `xray`
  показывает debug насквозь, `depth_aware` разрешает запись глубины только маленьким
  residency-shell points. Прозрачные линии не пишут main depth и не вырезают CloudScreenPass.
- Provider `world-wind` публикует независимые CPU-каналы существующему
  `DebugMapDock`: `Wind Density`, `Wind Vectors` и resolved consumer maps
  `Surface / Grass / Cloud / Trees`. Dock решает, показать их отдельными
  tabs/panels или наложить в Overlay; provider не создаёт DOM, canvas, WebGL context,
  render target или GPU readback.
- `debug.map_density_enabled` и `debug.map_vectors_enabled` — самостоятельные локальные
  `D`-флаги владельца. Они не зависят от `debug.enabled` сценовых векторов. Общий
  Tweakpane helper автоматически агрегирует их на родительских Folder без третьего
  config-флага.
- `map_surface_enabled / map_grass_enabled / map_cloud_enabled / map_trees_enabled`
  вызывают тот же `resolveDirectionalConsumer`, который использует production owner,
  и получают local direction/speed через зарегистрированный source callback. Debug
  source не пишет resolved-значение обратно в owner config и не запускает отдельное
  поле ветра. Surface/Grass сэмплируются у земли, Cloud — на рабочей высоте облачного
  слоя. Если production consumer ещё не подключён, как сейчас у Trees, provider
  возвращает unavailable reason и не рисует фиктивные данные.
- Легенда Scene Vectors показывает цвета source только в `Sample Color = Appearance`.
  В Region/Physical Domain/Residency/Strength/Density она переключается на фактическую
  semantic-палитру renderer; `outside` текущего Preload в Residency-режиме не рисуется.
  Цвет Wind Vectors Map вычисляется из текущего source, а Wind Density всегда использует
  собственный density-token.
- Density map рисует детерминированные точки одинакового размера/opacity. Число попыток,
  размер, opacity и jitter настраиваются отдельно; только принятие точки читает
  фактический `density01` выбранного среза. Vector map делает одну выборку на ячейку,
  использует отдельный `map_vector_scale`, а optional flow-marker движется по
  интегрированному debug-clock без новой симуляции. Grid и hash привязаны к глобальным
  logical cell id, поэтому смена центрального чанка не пересеивает все точки и фазы.
- Overlay не рисует один и тот же resolved World-канал повторно. Provider публикует
  conservative composite-key; Dock скрывает только эквивалентную копию слоя в Overlay,
  но оставляет самостоятельные карты доступными в Tabs/Stack.
- Когда World Wind выключен, включённый map-канал остаётся виден в Stack/Tabs как
  недоступный с причиной. Sampler при этом не вызывается.

## Authored source для World Map

- WorldWind публикует нейтральный source без импорта `WorldMap`. Availability
  deterministic Region registry не зависит от production Enable, particle pool,
  Camera, frustum или текущей residency;
- source перечисляет максимум три fixed `Ground/Mid/Sky` AABB в стабильном порядке.
  Bounded region берёт authored cell bounds из config/grid; `world_stratum` берёт
  только XZ consumer-document, сохраняя fixed authored Y;
- каждый AABB рендерится Map как ровно 12 внешних рёбер без диагоналей. Цвета и
  channels `Ground/Mid/Sky/Vectors` публикуются owner metadata;
- Vectors default Off. При Off source не вызывает sampler. При On Map передаёт hard
  budget и детерминированную lattice; source использует canonical `sampleWorld`-
  capability без camera-local focus и не создаёт отдельное wind field;
- Near/Mid/Far/Preload, packed ranges и active fragments принадлежат только owner D и
  `Chunks · Wind`/центральному `Chunks`, но не обычному authored Map слою.

## Grass adapter

- `Grass / Grass Wind` владеет только художественным adapter-config: Local direction,
  physical speed, phase scale, bend gain, variation, wave scale и smoothing time.
- `World` берёт направление и physical speed из resolved World Wind, но силу изгиба
  продолжает задавать `bend_gain`; legacy Environment strength больше не является
  скрытым множителем World-режима.
- Направление, скорость, bend и wave scale сглаживаются, а shader-фаза интегрируется.
  Правка скорости поэтому не перескакивает на другое место волны и не вызывает мигание.
- Shader-domain травы жёстко привязан к canonical roots. Старые `flowMul` и
  `noise_bias` читаются только для миграции; первый удаляется, второй переводится в
  bounded `variation`.
- `Ambient Pulse (Legacy)` использует собственное время и не изображает контакт ветра.
  `Wind Glow` читает симметричную выборку стабильной wind phase.
- `Interaction / Pressure Pulse` не является World Wind consumer: он читает уже
  существующую trail pressure-map и не запускает particle sampling или новую карту.
- Header-ссылки связывают Grass Wind и Surface Legacy Wind с соответствующими
  Ground-consumers; CloudField и Hero Spirit связаны со Sky/Character consumers.

## Lifecycle

1. Создать `WorldWind` после `WorldField`, передав legacy wind только для миграции.
2. Вызвать `beginFrame(delta, elapsed)` ровно один раз до обновления consumers.
3. Consumers вызывают `sampleWorld(...)`, `resolveConsumer(...)` или directional adapter
   с собственной logical world position. Для удерживаемого результата передавать свой
   output bag/vector; shared output читается сразу и не сохраняется между вызовами.
   Низкозатратные adapters Cloud/Grass/Surface берут общий сигнал в опорной точке своей
   системы и сохраняют уже существующую локальную shader-волну. Они не запускают полный
   3D FBM отдельно для каждой вершины травы, облака или surface-instance.
4. После обновления героя передать актуальные hero anchor и camera в `update(...)`.
   Particle renderer сам выбирает сохранённый `Hero/Camera` anchor; Scene Vectors
   остаются привязаны к hero/sample slice. Planned chunk trace использует тот же
   particle anchor и базовый `WorldField.chunkSize`.
5. Normalize/reset меняют вложенный config in-place, чтобы Tweakpane bindings не теряли
   ссылки. Storage обновляется только на commit.
6. При dispose снять GUI/navigation и Debug Map registration на стороне владельца сцены,
   освободить geometry/material и удалить Group.

## Выключение и стоимость

- `World Wind.enabled = false` останавливает интеграцию общего поля; world-samples
  возвращают нулевой вектор, particle/debug renderers скрыты. Ветка `Local` при этом
  может продолжить собственный legacy/local ветер.
- `consumer.mode = Off` выключает только конкретную ветку и не меняет другие consumers.
- `visualization.enabled = false` убирает оба particle draw call и не обновляет их
  layout/uniforms. `visualization.mode` остаётся только ключом миграции старых save;
  нормализуется в `particles`. Новое `visualization.presentation` мигрирует старые
  saves в `tracers`. При переходе на schema v7 сохранённая визуализация без новых
  ключей получает `anchor_legacy` и `layer_color_mix = 0`; новый world-field volume
  поэтому не меняет прежний вид сам и включается пользователем либо через Reset.
- `debug.enabled = false` исключает сценовый CPU grid; выключенные
  все выключенные `map_*_enabled` независимо исключают sampling своих карт.
- Выключенный runtime не должен создавать массивы, пересобирать geometry, обходить
  чанки или выполнять noise sampling; допустима только постоянная дешёвая проверка
  lifecycle. `chunk_debug_enabled` может отдельно оставить только planned сетку без
  particle instances.
- Runtime sampling использует стабильные `Vector3`/sample bags. Новые allocations в
  per-frame/per-vertex consumer loop запрещены.

Новый объект подключается как consumer существующего владельца. Если ему нужен другой
ветер, это Local-вход или отдельный коэффициент реакции ветки, а не новый canonical owner.
