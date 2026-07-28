# MorphMesh Environment

`~ World ~ / Layer / 0.1 MorphMesh / Surface Generation & Materials` — opt-in слой окружения поверх существующего
`WorldField`. Корневой `enable` и все тяжёлые подсистемы выключены по умолчанию,
поэтому старые пресеты продолжают использовать прежнюю формулу высоты, материал,
ветер травы, небо и renderer shadow state.

GUI намеренно разделён по ответственности, не по месту хранения config:

- генерация MorphMesh, terrain height, material, texture scale и alpha остаются в `~ World ~ / Layer / 0.1 MorphMesh`;
- камни, кусты и ground cover находятся в `~ World ~ / Content / Object`;
- общий физический scale, wind и sun находятся на уровне `~ World ~`;
- spatial окна MorphMesh и Surface Objects строятся одним owner-builder-ом:
  локально как обычные вложенные Folder `Chunks · Morph` / `Chunks · Objects`
  и центрально в `Chunks / Morph` либо `Chunks / Objects`;
  обе проекции меняют один config, а production Enable остаётся только в корне
  владельца. Каждая локальная Folder создаётся один раз физически первой и изначально
  полностью скрыта; общий корневой `▦` показывает её раскрытой и полностью скрывает
  повторным нажатием без scroll/focus/flash/navigation. Второй drawer/builder,
  локальный toggle, внутренняя строка `↗ Чанк` и вторая `▦` запрещены. Chunk header
  всегда имеет порядок `[legend][D][↺][ⓘ]`;
- runtime config по-прежнему принадлежит `MorphMesh`; перенос Folder не создаёт межкомпонентных копий состояния.

## Контракт

- `terrain.enabled` добавляет детерминированные domain-warp и
  macro/hills/ridge/detail слои. Результат всё равно сначала попадает в chunk-data
  `WorldField`, а уже затем читается героем, MorphMesh, травой и debug.
- `material.source = environment` лениво загружает три PBR-слоя выбранной темы.
  Доступны пять temperate и три desert темы; переключение темы пересоздаёт только материалы поверхности;
  настройка tiling/blend меняет uniforms. `global texture scale` пропорционально
  масштабирует Ground/Transition/Rock и macro-patch; базовые размеры слоёв
  задаются в физических метрах. UV материала движутся вместе с world flow через
  отдельную непрерывную фазу. Дискретный offset окна height-map в них не
  используется, поэтому recycle чанка не создаёт скачка или шва.
- Material pipeline и Height layout независимы. Допустимы четыре комбинации:
  Legacy material или Environment PBR поверх Legacy height либо поверх
  Hybrid/Layered Terrain. Выбор только PBR material не включает terrain,
  scatter, wind и sun; полный стиль по-прежнему включается отдельным master
  environment. Сохранённые preset-конфиги остаются совместимыми, но preset-кнопки
  убраны из рабочего GUI до отдельного пересмотра художественных вариантов.
- `Quick Control / GEO` не смешивает display, material и height в одной строке:
  `Display` выбирает Hidden/Wire/Solid, `Material` — Legacy/PBR, `Height layout`
  — Legacy/Hybrid/Layered. Legacy color/roughness/metalness и активные параметры
  базовой формы amplitude/frequency/flow используют тот же `shaderMat` и тот же
  apply/save path, что canonical MorphMesh GUI.
- Общий `Morph Mesh > opacity` управляет и legacy, и Environment PBR. Для
  прозрачного PBR depth-only маска отключается, иначе она визуально перекрывала
  небо и создавала впечатление, что alpha не применяется. Environment использует
  отдельный alpha-uniform и при editor fade ограничивает HDR radiance перед
  смешиванием: яркое солнце больше не превращает малую alpha в белую дымку на
  чёрном SkyBox; CloudField продолжает композититься за поверхностью. Режим
  `Depth-safe dither` вместо smooth blend записывает глубину и не накапливает
  opacity на перекрывающихся/двусторонних гранях; компромисс — мелкий ordered
  screen-door паттерн. `Soft` при `alpha strength = 0` считается полностью
  opaque: материал возвращается в opaque render pass и снова пишет Z-буфер.
- `Terrain material > Terrain alpha` строит opt-in маску из фактической высоты
  уже смещённого MorphMesh либо из нормализованных весов Ground/Transition/Rock.
  Высота передаётся из существующего vertex displacement и не создаёт новую
  CPU-карту, texture upload или дополнительный noise pass. `Masked`
  вырезает fragment и сохраняет depth остальных участков; `Soft preview` включает
  обычное alpha-смешивание и ожидаемо дороже. Grass Density в маске земли не
  участвует. `material view = Alpha mask` показывает фактическую shader-маску.
- При `Terrain alpha = on` и `source = Height` MorphMesh публикует тот же результат
  как `WorldField Ground Height Mask`. Grass, Surface Objects и Trees могут читать
  его без новой карты. Grass/Trees поддерживают `Height` и `Height × Density`,
  Surface Objects — `Off / Height`. Общий Morph opacity в это поле намеренно не входит.
- CloudField Island является независимым потребителем production height-data:
  `cloud_height` использует собственный порог, `world_height_mask` читает этот общий
  Ground Height Mask, а `full_surface` принимает всё окно высот. `Hidden/Wire/Solid`,
  Legacy/PBR, opacity и depth-writing Morph cap не включают и не блокируют Island;
  cap остаётся только диагностикой визуального occlusion.
- PBR-грунт не наследует legacy metalness. Как в локальном SeedThree terrain,
  `metalness = 0`, а `roughness floor` по умолчанию равен `0.88`; roughness-map
  добавляет вариацию, но не делает землю полированной.
- `scatter.enabled` добавляет инстансированные камни, desert shrubs и temperate
  ground cover. Распределение детерминировано seed и chunk coordinates, фильтруется
  по уклону и создаётся один раз в полном количестве на chunk record. Чистый
  `MorphMeshEnvironmentScatterCellSampler` является единственной формулой
  cell layout для production и authored source: hash/seed, Ground Height Mask,
  slope, размеры и canonical identity `chunkX/chunkZ/kind/slot` не дублируются.
  Production передаёт ему текущие chunk-height samplers, поэтому существующий
  внешний вид и placement не меняются; authored source передаёт static WorldField
  height/ground-mask samplers без runtime phase и WORLD_SCROLL. Purple,
  Mid и Near сохраняют одни identity/transform: во внешней Purple-зоне Low LOD
  уже рисуется и плавно растёт из scale 0, Mid использует упрощённую geometry,
  Near — полную. Screen-space dither запрещён; стабильный rank из transform
  разносит рост объектов без пульсации от камеры. Растительные карточки
  используют тот же Morph wind.
  Явные `rocks / shrubs / ground cover` больше не блокируются текущим biome:
  biome preset выбирает стартовый набор, а ручной toggle всегда имеет силу.
  `Ground Height Mask = Height` компактизирует стабильные candidates при создании
  chunk record и перестраивает раскладку только при изменении height-data/mask.
  `map_debug_enabled` показывает в общем DebugMapDock фактические retained records и
  generation points. Этот 2D-флаг не включает `debug_enabled`: последний принадлежит
  только 3D chunk trace. `map_debug_enabled` переключается владельцем DebugMapDock либо
  связанным Quick `DBG`; в header-легенде `Chunks · Objects` отдельный `Records Map`
  не дублируется. Карта не создаёт второй sampler, texture или набор объектов.
- `scatter.vertical_lod` читает высоту камеры над фактической Morph-поверхностью.
  `near / fit / far / off` реально переключают geometry detail и draw visibility; XZ identity,
  records и residency не пересеиваются. В `off` GPU draw гасится после smoothing, но retained records
  остаются у одного production lifecycle; 3D `D` показывает те же vertical tier-границы.
- Planned/debug отображение поверхности MorphMesh и Surface Objects переведено на
  canonical **Production Focus** + Surface Chunk Debug Contract v2. Trace идёт через
  `ChunkLayerTraceView.updateSurface(...)`: pooled canonical XZ grid, WORLD_SCROLL
  только transform-ом trace-root, без geometry upload внутри одной focus cell,
  12-рёберные Near/Fit/Far призмы с собственным XZ footprint. Вертикальная секция GUI
  строится общим `createSurfaceVerticalLodSection(...)` (у поверхности `smoothing`
  скрыт — production не применяет; у scatter показан — применяет). Дочерний Vertical D
  хранится отдельно от root Chunks D: `lod.debug.vertical_lod_enabled` (schema 7) и
  `scatter.debug_vertical_lod_enabled` (additive). Focus приходит через
  `MorphMesh.setProductionFocus(focus)` и прокидывается в scatter; он задаёт canonical
  окно planned trace и публикуемый snapshot (`focusSource:"hero"`, canonical `focusCell`),
  а реальный field-домен стриминг carrier/records НЕ пересеивается (эталон Grass).
  Camera (`optimizationCamera`) остаётся frustum-only; Vertical LOD hero-driven
  (амендмент §3.1, этап 1.3 — |Y-дистанция| canonical Hero до поверхности).
  Integration pass этапа 2 (2026-07-25): `Sun-FlayApp` вызывает adapter каждый кадр
  до `draw`. Снапшот не липкий: невалидный focus сбрасывает `_traceHeroWorldValid`,
  и Morph/Scatter возвращаются к fallback `posHero`; «No hero» — только когда нет
  и его. Лаборатории без snapshot сохраняют прежний field-domain fallback центра.
- `scale` калибрует окружение относительно птицы: по умолчанию одна единица мира
  равна 0.1 м (длина колибри). Опциональная 10-сантиметровая линейка отображается
  рядом с героем; общий object scale не меняет размер самого MorphMesh.
- `wind.enabled` сохранён как локальный legacy-ветер Surface Objects и Grass.
  Cloud больше не синхронизируется из этой группы: его Local-ветер живёт в CloudField,
  а Off / Local / World / Blend для всех веток настраиваются в
  `~ World ~ / Layer / 0.2 Wind`.
- MorphMesh создаёт один `DirectionalLight`, следующий за игровой камерой, но не
  владеет положением и цветом солнца. Направление, дневной коэффициент, цвет и
  интенсивность приходят из канонического CloudField SkyTime runtime; legacy
  sun-поля сохранены только как fallback старых конфигов и не дублируются в GUI.
  `~ World ~ / World Shadows` управляет только shadow map, её камерой и helper.
  MorphMesh сохраняет и восстанавливает прежнее состояние `renderer.shadowMap`.
  Поверхность и opt-in scatter подключены к теням; у scatter cast shadows имеет
  отдельный выключенный по умолчанию флаг.
- Обычный depth-only proxy поверхности и её `customDepthMaterial` используют
  собственные depth shader/uniform wrappers. Они не разделяют физические
  light/shadow uniforms с цветным материалом: при включении `World Shadows` или
  live-смене Project Save depth-pass не должен запрашивать ещё не заполненный
  `directionalLightShadows` и останавливать первый кадр.
- Настройки сохраняются внутри `morphMesh_config.environment` со
`schema_version: 7`. Конфиги Grass и CloudField не перезаписываются синхронизацией.

Совместимые config-presets `Temperate balanced`, `Desert balanced` и
`Legacy / all off` остаются в коде/сохранениях, но в текущем Tweakpane не
показываются. Корневой environment master сразу применяет текущий полный стиль;
ручные настройки материала, terrain и Surface Objects считаются основным workflow.

## Производительность

- При выключенном корневом флаге нет загрузки PBR/scatter textures, нового света,
  shadow map или дополнительных вычислений высоты.
- После выключения Environment/material или смены biome старые PBR textures
  освобождаются из GPU-кеша; повторная активация загружает нужный biome заново.
- Terrain material использует существующие Near/Mid/Far sectors и одну группу
  общих WorldField uniforms; отдельный streaming-runtime не создаётся.
- Scatter выключен вместе с Environment по умолчанию. После активации общие
  texture/material/geometry загружаются один раз; активные chunk records входят
  в кадр через Purple scale-fade и меняют LOD geometry без новой раскладки.
- Shadow map по умолчанию выключена. Размер и радиус задаются явно в GUI.
- Изменение height-параметров пересобирает chunk-data по state key; обычный кадр
  переиспользует чанки и surface texture.
- Surface texture принадлежит `WorldField` и удерживается общим consumer demand.
  Выключение или скрытие MorphMesh снимает только его собственный demand; texture
  освобождается лишь когда она больше не нужна ни MorphMesh, ни CloudField Island.

## World layer snapshots

MorphMesh публикует две независимые read-only проекции через публичное поле
`worldLayerSnapshotProviders`:

- `morph_mesh / surface` — `surface_shell / carrier / none`; реальные окна
  Near/Mid/Far, carrier counts и текущая production topology поверхности;
- `morph_mesh / environment_scatter` —
  `surface_shell / retained_records / record_presence`; реальные Near/Mid/Preload
  records, population, вход/выход существующего scale-fade и visitor по retained
  identities. Отдельной Far-зоны у production scatter сейчас нет, поэтому adapter
  не создаёт её искусственно.

Snapshot, вложенные counts/windows и один record scratch-view переиспользуются.
Adapter не входит в Project Save, не создаёт mirror config и не меняет PBR,
density, seed, LOD или fade. Обычное освобождение outgoing record остаётся у
`MorphMeshEnvironmentScatter`; adapter лишь публикует его текущую фазу. Немедленные
`owner_disabled / topology_reset / dispose` отражаются агрегированным счётчиком.

Точное post-render GPU submission Three.js не возвращает owner-у. Поэтому
`submitted/frustumVisible` поверхности и scatter сейчас обозначают фактическую
owner-side render eligibility после собственного visibility/frustum этапа; при
делегированном штатном frustum culling Three.js это не profiler draw-call counter.
Регистрацию providers в scene registry выполняет только integration owner; сам
MorphMesh в `Sun-FlayApp` не регистрируется.

Дополнительно `mapProjectionProvider` публикует дешёвую проекцию той же
production-поверхности. Он не загружает PBR и не создаёт texture или geometry:
World Map получает bounds, канонический `meters_per_unit` и по собственному
low-resolution budget семплирует authored/static WorldField height и Ground Height
Mask без runtime time phase и `WORLD_SCROLL`.
Второго scale/config/update loop у карты нет.

## Доказательства представлений чанков

`chunkRepresentationProvider` публикует read-only evidence фактических
возможностей MorphMesh. Это не read-only control: сохраняемый
`config.representation.mode` является одним реальным owner-side selector-ом
`auto / near / mid / far / map_schematic`:

- production-поверхность использует одну каноническую трёхзонную раскладку
  `Near / Mid / Far` (`LOD 0…2`);
- упрощённый вид не является второй моделью: те же sector identities и тот же
  material path получают меньше сегментов в Mid/Far;
- `flat / wireframe / hidden` является display production mesh и не меняет число
  LOD-ступеней. `Mesh Display` остаётся только в канонических
  визуальных настройках MorphMesh и не дублируется в Chunk Folder;
- `auto` сохраняет штатные production-зоны. `near / mid / far`
  реально меняет resolution всех sector carrier meshes, но не сдвигает границы
  Near/Mid/Far и не переопределяет planned D-сетку;
- schematic-вид карты — существующий `MorphMeshMapProjectionAdapter`, который
  семплирует height/density без PBR, GLTF и production mesh. `map_schematic`
  включает transient host-представление только MorphMesh: Map Editor, camera,
  input и simulation config не меняются. Это отдельная schematic-стадия,
  а не LOD 3/4 и не новая production-зона;
- planned `D`-сетка объясняет границы layout и не считается ни production mesh,
  ни schematic-моделью карты.

Локальная и центральная Chunk-проекции читают один descriptor/snapshot и меняют
один `representation.mode`. Snapshot отдельно хранит requested/effective и точную
причину недоступности source/host; скрытый второй runtime запрещён.
Старый `Center / Outer` topology удалён вместе с GUI, rebuild-веткой, Debug Map
и low-memory bridge. Старые сохранения не являются отдельным runtime-режимом:
нормализация всегда выдаёт канонический N/M/F schema.

Surface Objects не является отдельным owner-ом: его
`surfaceObjectChunkRepresentationProvider` структурно удовлетворяет общему
`ChunkRepresentationSnapshot`, но публикует descriptor существующего слоя
`morph_mesh/environment_scatter`:

- `Production` — фактические `THREE.InstancedMesh` rocks и shrub/cover card batches.
  Текущий carrier процедурный и texture-backed, но не GLTF;
- `Simplified` — Near использует detail-1 rocks и crossed cards, Mid и
  Purple/Preload — detail-0 rocks и single cards. Это два LOD; Purple добавляет
  record presence/scale-fade, не создавая LOD 2;
- vertical tier реально понижает эти же owner geometry tiers и гасит draw в `off`;
  поэтому generic Representation показывает фактические `simplifiedActive` и unavailable reason,
  а не GUI-only preview;
- `Schematic` читает owner-owned
  `MorphMeshEnvironmentScatterAuthoredSchematicSource`, который всегда запускает
  общий production/authored cell sampler на фиксированных authored cells документа.
  Он не читает Camera, active/desired chunks, retained records и не создаёт geometry,
  materials, textures или production records;
- descriptor хранит requested/effective status и точные unavailable reasons
  in-place. Отдельный force-selector не показывается, потому что у scatter нет
  собственного apply/commit/save capability для принудительной ступени;
- monotonic `topologyRevision` учитывает изменения owner config и O(1) world
  topology state и не обнуляется при освобождении production assets, поэтому
  asset-free schematic не наследует lifecycle geometry/textures.

Retained scatter record публикует production fade в `presenceLinear`, но для runtime
diagnostics остаётся `phase=resident`, `presenceRender=1`; authored Map source этот
record вообще не читает. Source и host availability schematic-стадии разделены:
source availability определяется canonical authored WorldField/layout, а не Camera,
active chunks или числом records. В overview source отдаёт максимум один стабильный
representative glyph на cell; внутри selected detail page/ring — настоящие принятые
rock/scrub/cover slots с разными glyph и теми же canonical IDs. У source один канал
`Objects`; display slot назначает Map. Consumer budget и внутренний candidate budget
ограничены жёстко.

MorphMesh экспортирует готовый owner API
`surfaceObjectAuthoredSchematicSource` рядом с
`surfaceObjectChunkRepresentationProvider`. Регистрация descriptor-а в
`SunFlyWorldMapSources.ts` остаётся отдельной integration-задачей: owner сам себя в
Map не регистрирует. Отдельный map sampler, owner lifecycle, renderer и второй
`Records Map` control не создаются.

Закрытый debug не вызывает schematic iterator и не пересобирает пустую debug
geometry. Distribution, Ground Height Mask, seed, spawn и fade остаются одним
production path `MorphMeshEnvironmentScatter`.

## Источник

Идеи biome-слоёв, процедурного terrain и исходные PBR textures адаптированы из
[SkyeShark/SeedThree](https://github.com/SkyeShark/SeedThree), локальная ревизия
`3a1b511ebb891cb2274ac1b1fbad4fd22d48d5ad`, лицензия MIT.
Точный список файлов и ссылка на локальный источник находятся в
`public/assets/sun_fly/environment/seedthree/SOURCES.md`; копия лицензии — рядом в
`SEEDTHREE_LICENSE.txt`.
