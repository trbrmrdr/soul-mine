# IslandField: правила экспериментальных летающих островов

## Назначение

`IslandField` — отдельный opt-in runtime-owner летающих островов SunFly. Он не
заменяет `WorldField`, `MorphMesh` или `CloudField` и не меняет стабильный мир при
`enabled=false`.

Пространственный контракт гибридный:

- размещение и residency records являются настоящими `volume_3d` в глобальных
  `(cellX, cellY, cellZ)`;
- форма отдельного острова является компактной закрытой `surface_shell`:
  верх, низ и боковой contour;
- пустой воздух не хранится как плотный набор voxel/JS-object.

## Источник истины

- Общая адресация, `origin`, размер базового куба и `WORLD_SCROLL` принадлежат
  `WorldField` и `WorldVolumeGrid`.
- `IslandField` владеет только sparse records, их seed/shape, render geometry,
  материалами и runtime metrics.
- Identity record — целая anchor-cell `x:y:z`. Production residency выбирает
  canonical `ProductionFocus` (Hero-адрес внутри карты), а не камера; камера
  residency не выбирает и остров не пересеивает.
- Потенциальные anchors лежат на редкой решётке `spacing_cells`; только прошедшие
  deterministic density hash создают record. Пустые кандидаты не создают объекты.
- Config один: Tweakpane, `Chunks` и Quick Control обязаны вызывать
  `applyQuickPatch()` либо тот же `ChunkLayerControl`, а не хранить mirror-state.
- Storage key один: `island_field_config`; App сохраняет config только по
  owner-событию с `commit=true`.

## Координаты и движение мира

- Корневая `IslandField.position` один раз за кадр получает layout-world позицию
  `(0, 0, WorldField.origin.y)`.
- Mesh records находятся в layout-local координатах. При `WORLD_SCROLL` двигается
  один корень, а не каждый остров отдельно.
- Focus приходит из canonical `ProductionFocus`, а не из камеры: `focus.focusCell`
  уже вычислен тем же center-index общей решётки, что `WorldVolumeGrid.worldToCell`
  (`WorldField.worldToLayoutFieldXZ` + `worldVolumeCenteredCellIndex`). Layout
  снимает `origin` и unwrapped `WORLD_SCROLL`, поэтому HERO_MOVE и WORLD_SCROLL в
  одной логической точке дают один и тот же focus cell, stable IDs и seed. Камера в
  выбор focus не входит.
- Окна Near/Mid/Far/Preload являются полными нечётными XYZ-окнами вокруг focus cell.
  Tier равен самой дальней из осей X/Y/Z.

## Residency и render

- Geometry residency следует за residency **tier** (вычисленным от
  `ProductionFocus.focusCell`), а не за покадровым frustum: Near, Mid и Far держат
  закрытую geometry соответствующего resolution; Preload и outside её не аллоцируют.
  Камера остаётся только переданной зависимостью для visibility/culling и не
  является источником focus, residency или geometry lifecycle.
- Preload хранит deterministic record без geometry/material allocation.
- При переходе focus через cell boundary переиспользуются records пересечения;
  создаётся и освобождается только изменившийся набор.
- Active camera выполняет manual frustum test, который переключает **только**
  `mesh.visible` (draw остаётся внутри реального frustum + маленький visibility
  margin). Движение и поворот камеры не удаляют и не пересоздают geometry
  resident-острова и не меняют его identity. Geometry освобождается лишь когда
  запись покидает near/mid/far tier (уходит в preload/outside) и завершает fade.
- `max_records` жёстко ограничивает целевой набор Near/Mid/Far/Preload;
  deterministic сортировка сохраняет сначала Near, затем Mid/Far/Preload. Во время
  fade допускается не более ещё одного `max_records`-набора outgoing records, то
  есть transient hard ceiling равен `2 × max_records`.
- `cast_shadows` по умолчанию выключен. Тени включаются только после отдельного
  измерения GPU budget; скрытая Near-only политика без config запрещена.
- Верх, бок и низ каждого mesh используют СОБСТВЕННОЕ трио `MeshStandardMaterial`,
  но все трио делят одну скомпилированную shader-программу через общий
  `customProgramCacheKey` — рекомпиляций и вторых shader-вариантов нет. Общие
  материалы на все острова запрещены: three сортирует opaque по `material.id` и
  загружает material-uniforms только при смене материала, поэтому per-mesh
  dither/presence в общем материале рисует весь батч состоянием одного острова
  (массовая «шахматка» на всех). Per-mesh значения пишутся CPU-side раз в кадр;
  per-draw `onBeforeRender`-транспорт в общие uniform-объекты запрещён.

## Появление, frustum и LOD

- Presence и authored scale разделены. `renderFade` — **обратимая** величина
  присутствия (появление/уход/возврат): она управляет depth-safe dither/opacity
  растворением. `renderScale` — **однократный monotone settle-in**, latched по
  identity записи (`everAppeared`): он растёт `min_scale → 1` при первом появлении
  и больше никогда не уменьшается, пока живёт объект record. Поэтому запись,
  ушедшая в preload и вернувшаяся, снова проявляется dither-ом в полном authored
  масштабе, а не «вырастает» заново с `min_scale`.
- `scale` не использует transparency (только monotone settle-in). `dither_scale`
  добавляет object-space depth-safe discard при полном масштабе; отдельный
  blend/sorting path запрещён. Presence/fade не меняет authored shape.
- Удаляемый record остаётся владельцем своего mesh/grass до завершения fade-out.
- LOD-переход временно держит старый и новый mesh одного record. Dither делит
  покрытие между ними комплементарно, после чего старый BufferGeometry удаляется.
  Смена LOD не перезапускает appearance: `renderFade`/`renderScale`/`everAppeared`
  не сбрасываются.
- Появление привязано к **residency** (Hero-адрес Production Focus), а не к frustum
  камеры. Как только запись становится resident Near/Mid/Far, она начинает и
  монотонно доходит до полного presence — независимо от того, смотрит ли на неё
  камера. Остров — это Hero-центричное пространственное присутствие: он готов до
  того, как взгляд на него попадёт, а не «регенерируется» в кадре появления.
- Frustum переключает только `visible` (draw-cull) и submitted; он не меняет
  seed/shape record, не пересоздаёт geometry, не выбирает residency и не запускает и
  не перезапускает appearance. Поворот/движение камеры при неподвижном Hero не
  скрывают и не «проявляют» resident-острова — меняется лишь набор нарисованных.
  Fade-out (обратимое dither-растворение при полном масштабе) разрешён только при
  настоящем tier-выходе из residency (`!retained`, `preload` или `outside`),
  поэтому исчезает лишь тот край, что реально покидает Hero-окно.
- Preload по умолчанию является одной кубической оболочкой за Far: `15 -> 17`.
- Движение через много cell во время длинного fade не имеет права накапливать
  неограниченную историю: первыми освобождаются наименее видимые outgoing records.

## Shape contract

- Контур строится связной радиальной функцией с низкочастотной нерегулярностью.
  Генератор не создаёт случайные отдельные пиксельные островки внутри record.
- `top_relief_cells` управляет только верхней функцией высоты.
- `edge_depth_cells` гарантирует замкнутый край.
- `core_depth_cells` и `underside_power` формируют каменный низ.
- `balanced / plateau / spire` — три параметрических профиля одного генератора,
  а не три независимых runtime-path.
- Geometry использует закрытую polar/ring topology с общими вершинами верхних и
  нижних колец и отдельными smooth side normals.
- `contour_segments` одинаков для Near/Mid/Far и определяет единый силуэт. LOD
  меняет только количество внутренних радиальных колец; менять внешний контур при
  смене LOD запрещено.
- `boundary_smoothness` ослабляет высокочастотный angular detail самой аналитической
  функции. Это не постэффект и та же функция читается collision/grass.
- Плотный `resolution³` voxel volume запрещён до отдельного требования пещер или
  разрушения.

## Каноническая поверхность и solid collision

- `sampleIslandFieldSurface()` — единственная allocation-free функция верхней,
  нижней и боковой формы. Render geometry, Grass roots и collision обязаны читать
  её, а не восстанавливать поверхность из `BufferGeometry`.
- `sampleIslandFieldRecordSolid()` возвращает signed `phi`, boundary point,
  наружную normal и region `top / side / bottom`.
- Gameplay math не raycast-ит mesh и не зависит от его LOD. Record становится
  collision-ready при первом реальном появлении во frustum и начинает с того же
  scale, что render-shell, поэтому Preload и исключённый render-budget не создают
  невидимые стены, а возникающий остров уже нельзя пролететь насквозь.
- После первого появления collision-ready принадлежит stable record, а не камере:
  поворот камеры, освобождение render geometry и повторный fade не могут убрать
  опору из-под героя. Collision scale растёт монотонно вместе с первым appearance
  и фиксируется на полном каноническом размере; при выходе record из residency он
  живёт только до завершения общего outgoing lifecycle.
- Ground и Island образуют union через `min(phiGround, phiIsland)`. Победившая
  граница передаётся в существующий единый Physics Field response.
- Только `solid_top` с `normal.y > 0.35` может давать support/grounded. Side и
  bottom работают как `BOUNDARY_ONLY`: гасят входящую normal-компоненту скорости,
  сохраняют касательную и никогда не включают посадку/align.
- В `WORLD_SCROLL` XZ position correction переносится через `MorphMesh.applyScroll`,
  а Hero остаётся в центре. Прямое смещение `heroPos.x/z` запрещено.
- `physics.enabled=false` сохраняет прежний height-field path и не выполняет solid
  query. Inverted perch и переворот птицы намеренно не входят в эту итерацию.

## Grass on Islands

- IslandField предоставляет только read-only records, canonical sampler и общие
  `renderFade/renderScale/lodProgress`. Владельцем GPU Grass buffers остаётся `Grass`.
- `IslandGrassRenderer` размещает roots только на верхней поверхности, наследует
  Island Near/Mid/Far, active-camera visibility и тот же transition.
- При смене tier Grass временно держит старую и новую blade geometry и использует
  тот же `lodProgress`, что shell. Второй таймер запрещён; старый buffer удаляется
  сразу после завершения общего crossfade.
- Current/outgoing blade geometry делят один stable `rootRank` комплементарным
  dither-порогом: одна и та же травинка не должна одновременно писать depth в
  обоих LOD. Уже созданная трава следует за record до общего `renderFade=0`, в том
  числе при прямом Far -> outside; новый Preload не создаёт roots/buffers.
- Если world-edge fade совпал с новым LOD overlap, сначала схлопывается старый LOD
  уходящей записи, затем bounded pressure-path удаляет лишние старые LOD buffers
  (Far/offscreen первыми). Фактический `resident_instances` остаётся не выше
  `2 × max_instances` даже при одновременных streaming-переходах.
- Верхняя трава скрывается depth закрытой shell. Если камера гарантированно ниже
  нижней границы, целая island-grass запись отключается до draw.
- Островная трава имеет отдельные `enabled`, `density_scale`, `edge_inset` и
  `max_instances`; цвет, размер, Density Map и World Wind переиспользуются из
  обычной Grass. Density и direct contact являются отдельными opt-in consumers.
- Текущий 2D Interaction/Pulse atlas на островной траве выключен: без Y/record key
  он воздействовал бы на несколько островов с одинаковыми XZ. Лёгкий контакт
  вычисляется record-local относительно аналитического верха и не хранит trail.

## Trees on Islands

- Владельцем config, assets, palette, PBR materials, Density Map и WorldWind
  остаётся `WorldVisualLab / Trees`; IslandField предоставляет только records.
- `IslandTreeRenderer` наследует XYZ Near/Mid/Far, active-camera frustum,
  `renderFade/renderScale/lodProgress` и не создаёт вторую chunk/grid систему.
- Preload не создаёт hidden clones, а только запрашивает нужный species asset.
  Постоянные roots ограничены отдельным малым `max_instances` budget; один
  retiring LOD/asset даёт bounded transient ceiling `2 × max_instances` clones.
- Уже созданные clones следуют за outgoing record до общего `renderFade=0`, в том
  числе при Far -> Preload/outside. Новый Preload без прежнего runtime record
  остаётся только asset-demand и не создаёт hidden scene objects.
- Root sample берётся только с аналитического верха. Ground Height Mask и
  MorphMesh display/visibility не участвуют; optional Tree Density использует
  canonical `record.localX/Z + root.localX/Z`.
- `enabled=false` освобождает records, clones и adapter pool. Общий Asset Registry
  остаётся у Trees и продолжает обслуживать наземные деревья.

## Cloud flow around islands

- Cloud State Field может opt-in читать до восьми ближайших production
  Near/Mid/Far records с `renderFade > 0`, пересекающих фактический cloud slab.
  Уходящий Far -> Preload остаётся obstacle до общего fade=0, а новый Preload
  начинает с fade=0 и не входит в отбор. Отбор не зависит от `hasMesh`/frustum
  allocation; IslandField не владеет cloud state.
- Проекция shell пишет occupancy в уже существующий RGBA8 ping-pong State Field:
  coverage вычитается внутри эллипса, а внешняя полоса отклоняет advection по
  касательной. Window reject учитывает и внешний `flow padding`; runtime держит
  bounded nearest-eight scratch без покадровой сортировки/аллокаций. Вторая
  texture и дополнительный render-pass запрещены.
- Это 2.5D visual flow, а не полная volume-fluid collision. Полное обтекание верха,
  боков и низа потребует отдельной layered/3D SDF архитектуры и не входит в слой.
- Выключение IslandField/Island obstacle source один раз сбрасывает накопленную
  State-history, поэтому старые holes не остаются после Off. Пустой текущий slab
  не считается выключением source и не вызывает покадровые resets.

## Lifecycle и стоимость выключения

- До первого `update(productionFocus, camera)` включённая система не создаёт
  geometry/materials.
- `enabled=false && debug=false` немедленно освобождает все records,
  BufferGeometry, materials и дочерние scene objects. Последующие `update()`
  завершаются до любых allocations.
- `dispose()` выполняет тот же полный release, снимает config listeners и удаляет
  owner из scene graph.
- `debug=false` не создаёт debug geometry. `debug=true` может работать при
  выключенном production и показывает вложенные Near/Mid/Far/Preload XYZ bounds —
  ровно по 12 рёбер на зону, без внутренней per-cell паутины — одним общим
  `LineSegments` draw call. Trace центрируется на `ProductionFocus.focusCell`
  (Hero-адрес), поэтому движение камеры его не сдвигает.
- Runtime metrics различают resident records, meshes, frustum-visible meshes,
  triangles, geometry bytes и rebuild counters.

## Публичный API интеграции

Tweakpane-контракт владельца:

- `IslandField` хранит единственный production Enable, owner Info и owner-wide Reset.
- `Chunks · Islands` — обычная вложенная Folder без Enable, создаётся один раз первой
  и изначально полностью скрыта. Общий корневой `▦` показывает её раскрытой и
  повторным нажатием полностью скрывает без scroll/focus/flash/navigation, второго
  drawer или builder. Её header содержит `[legend][D][↺][ⓘ]`; второй `▦` и строка
  `↗ Чанк` внутри запрещены; локальная и
  центральная проекции монтируют один `ChunkLayerControl` поверх того же config/runtime.
- Chunk Reset сбрасывает только generation/shape/residency/transition/debug и не
  меняет `enabled`, `appearance` или `physics`. Physics имеет собственный section
  Reset; полный root Reset остаётся отдельным действием.
- Representation читает существующий `IslandFieldChunkRepresentationAdapter` без
  selector-а: Production — реальные closed shell meshes, Simplified — те же records с
  фактическими Mid/Far resolutions, Schematic — существующий bounds source. Недоступность
  всегда публикуется с runtime-причиной.
- Ни GUI, ни Representation/Map adapters не создают islands/proxies вокруг active camera;
  camera используется только для frustum allocation уже детерминированных XYZ records.

Authored Map source использует только `forEachIslandFieldPreviewVolume` и
`getAuthoredWorldRootPosition`:

- production `forEachRecord` и residency snapshot для обычного preview запрещены;
- consumer передаёт document bounds и hard budget; генератор обходит spacing-aligned
  cells в стабильном порядке и прекращает обход по budget;
- authored revision зависит только от cell size и generation/shape config, но не от
  Camera/frustum/focus/retained records/render LOD;
- при неизменных config/document count, XYZ, size, color и ordering сохраняются при
  движении камеры; Map переиспользует собственные geometry/material/pool;
- display lift разрешён только как Map presentation offset и не меняет authored root
  или production IslandField.

- `update(productionFocus, optimizationCamera, frameDelta)` — `productionFocus`
  (read-only `ProductionFocusSnapshot`) выбирает focus cell, residency, records,
  stable IDs и seed; `optimizationCamera` (может быть `null`) выполняет только
  frustum/visibility; O(1) world-root transform и детерминированные time
  transitions. Движение и поворот камеры при неподвижном Hero меняют лишь
  `frustumVisible`/submitted, но не focus cell, residency revision, retained
  records или seed. Камера как residency focus не используется.
- `applyConfig(config?)` — normalize/apply существующего config object.
- `applyQuickPatch(patch, commit)` — единый путь компактных действий.
- `subscribeConfig(listener)` — owner event для сохранения и внешних UI projection.
- `getChunkLayerControl()` / `addChunkLayoutGui(folder)` — canonical chunk builder с
  layer id `islands`.
- `addGui(folder)` — полная локальная проекция того же builder.
- `forEachRecord(visitor)` — allocation-free чтение production records для будущего
  debug/scatter adapter; внешний код не владеет record lifecycle.
- `sampleSolidWorld(position, out)` — allocation-free closed-solid gameplay query.

## Что пока намеренно не входит

- authored object/biome scatter editor и tree colliders.
- PBR biome/height/density asset maps.
- underside debris и полноценная 3D cloud-fluid collision.
- Этап 4.1 фоновой генерации `WorldField` на main thread намеренно не переносит и
  не маскирует owner-side generation островов: `IslandField` пока сохраняет текущий
  deterministic synchronous record/geometry path. Общий queue/key/stale/snapshot
  контракт и границу переноса см. в `../../CHUNK_SYSTEM.md`, разделы «Фоновая
  генерация мира — этап 4.1 (main thread)» и «Этап 4.2 (Worker)».
- Worker generation `IslandField` относится к следующему этапу 4.2 и обязана
  сохранить canonical XYZ identity, ProductionFocus residency, stable record IDs и
  bit-identical deterministic result. Вместе с ней пока не входят multi-island Grass
  batching и authored IslandField Lab.
- Swept collision для экстремального телепорта и inverted feet attachment.
- SDF/voxel caves, destruction, water simulation и planets.

Эти системы подключаются потребителями поверх стабильных IslandField records. Они не
должны переносить владельца островов обратно в `MorphMesh`, `CloudField` или GUI.
