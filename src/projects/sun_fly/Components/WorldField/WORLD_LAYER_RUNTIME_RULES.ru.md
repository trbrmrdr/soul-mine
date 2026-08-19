# SunFly: World Layer Runtime Contract

Этот документ фиксирует общий production-контракт слоёв мира между владельцем,
чанковой системой, debug, Debug Map Dock и World Map Laboratory.

Статус: фундамент, owner adapters и единая World Map-проекция реализованы для
Morph/Grass/Objects/Trees/Wind/Islands/Cloud; Field остаётся только Legacy
Diagnostic, а Hero — отдельным actor marker.

- агрегированный snapshot: `WorldLayerSnapshot.ts`;
- scene-level каталог providers: `WorldLayerSnapshotRegistry.ts`;
- обратимый lifecycle retained record: `ChunkPresenceLifecycle.ts`;
- появление объектов внутри record: `../WorldGeneration/SeamlessSpawnContract.ts`;
- world-debug metadata/snapshot: `../../../../base/debug/DEBUG_GIZMO_RULES.ru.md`.

## 1. Один owner, несколько read-only проекций

Production owner остаётся единственным владельцем config, apply, save, identity,
ресурсов и lifecycle. Он публикует один переиспользуемый snapshot на каждый свой
самостоятельный слой:

```text
Production owner
  └─ WorldLayerSnapshotProvider
       ├─ Chunks / Tweakpane monitors
       ├─ DebugGizmo owner adapter
       ├─ DebugMap provider
       └─ World Map adapter
```

Проекции ничего не пересчитывают и не пишут обратно в production state. Map,
debug и GUI не могут становиться вторым runtime-owner или создавать mirror config.
Snapshot не входит в Project JSON и обновляется owner-ом in-place без кадрового
массива объектов.

`WorldLayerSnapshotRegistry` принадлежит scene/application integration owner.
Он хранит providers по стабильному `ownerId + layerId`, не копирует snapshots и
не вызывает update владельца. Chunks и Debug Map могут читать этот каталог;
World Map не обходит его ради zones/records geometry, а получает authored source и
Representation evidence через descriptor adapters. Локальные компоненты не
регистрируют себя в registry самостоятельно.

Один компонент может публиковать несколько `layerId`. Например MorphMesh имеет
постоянную поверхность и отдельную россыпь объектов. `ownerId + layerId` является
стабильным ключом реестра; смешивать их lifecycle и счётчики запрещено.

### 1.1 Neutral authored schematic source

`WorldAuthoredSchematicSource` является отдельной read-only capability владельца и
живет рядом с общими world-layer типами. Контракт не импортирует `WorldMap` и не
знает о её renderer/config:

- source публикует стабильные `ownerId / layerId`, `authoredRevision`, availability
  с точной причиной и декларативные channels со стабильными id, цветами и описаниями;
- consumer передаёт authored XYZ bounds документа, canonical `baseCellSize`,
  selected page/ring и жёсткий budget; source не может расширить этот budget;
- результат перечисляется в стабильном порядке через bounded scalar/point/volume/
  edge/vector visitor. Координаты всегда authored и не следуют за Camera, frustum,
  runtime focus, retained records, Near/Mid/Far residency или временным production LOD;
- source не создаёт geometry/material/records и не хранит consumer state. Map владеет
  pooled renderer и channel mask, production owner сохраняет config/generation/
  records/lifecycle;
- production Enable не является availability deterministic source. Выключенный owner
  может быть прочитан только при явном `Show disabled layers`, оставаясь выключенным;
- unavailable source не перечисляется, не занимает display slot и не стирает
  requested Map `D`/channel mask.

`WorldLayerSnapshot` остаётся live runtime evidence владельца для local/central
Chunks, Debug Map и read-only строк `Representation`. Map-owned Runtime Diagnostics
удалена: Map не сканирует snapshot registry и retained records ради geometry.
Подменять snapshot-ом authored source для обычного Map preview запрещено.

## 2. Spatial type, runtime kind и presence mode

Три классификации независимы:

- `spatialType` — где живут данные: `surface_2d`, `surface_shell`, `volume_3d`,
  `fullscreen_field`, `global_analytic`;
- `runtimeKind` — как хранится production-представление: `carrier`,
  `retained_records`, `fixed_gpu_pool`, `fullscreen_pass`, `analytic`;
- `presenceMode` — как меняется присутствие: `none`, `record_presence`,
  `spatial_edge`, `interval_demand`.

Текущая целевая классификация:

| Layer | spatialType | runtimeKind | presenceMode |
|---|---|---|---|
| WorldField height data | `surface_2d` | `carrier` | `none` |
| Morph surface | `surface_shell` | `carrier` | `none` |
| Morph environment scatter | `surface_shell` | `retained_records` | `record_presence` |
| Grass ground tiles | `surface_shell` | `retained_records` | `record_presence` |
| Trees / surface objects | `surface_shell` | `retained_records` | `record_presence` |
| IslandField | `volume_3d` | `retained_records` | `record_presence` |
| World Wind physics | `global_analytic` | `analytic` | `none` |
| Wind particles | `volume_3d` | `fixed_gpu_pool` | `spatial_edge` |
| Cloud screen pass | `fullscreen_field` | `fullscreen_pass` | `interval_demand` |

Grass на IslandField не создаёт второй lifecycle. Его snapshot указывает
`presenceAuthorityOwnerId = IslandField`; трава читает render presence острова и
добавляет только собственный внутренний spawn/LOD.

Hero не является world-layer и не получает фиктивные чанки. Для него используются
`DebugGizmoOwnerSnapshot` и отдельный `HeroMapActorSnapshot`.

## 3. Snapshot и мировой масштаб

`WorldLayerSnapshot` содержит:

- `ownerId`, `layerId`, topology revision и availability;
- canonical origin и текущий `layoutToWorldOffset` с учётом `WORLD_SCROLL`;
- `metersPerWorldUnit`, если owner знает физическую калибровку;
- базовую cell size, focus source/world/cell и Near/Mid/Far/Preload windows;
- отдельные planned, retained, prepared, frustum-visible и submitted records;
- отдельные requested, candidate, accepted, resident и submitted instances;
- entering/retiring overlap, steady/transition budgets и forced releases.

### 3.1 Production Focus (canonical residency address)

Production residency-адрес владельца — canonical `ProductionFocus`
(`Components/WorldField/ProductionFocus.ts`), а не камера. Это единый read-only
World Navigation snapshot: `Sun-FlayApp` строит его один раз за кадр из уже
завершённого Hero state после обычной simulation либо canonical placement tick
и `WorldField`, и отдаёт владельцам как residency focus.
Он содержит только необходимые данные: Hero scene/render позицию,
canonical/unwrapped layout позицию, canonical XYZ focus cell, `WorldField` origin,
layout↔world transform с учётом `WORLD_SCROLL`, Hero velocity и (если она уже
существует в runtime) teleport/reset/rebase revision. Camera, config и UI owner в
него не входят.

- focus cell вычисляется одним center-index общей решётки
  (`WorldField.worldToLayoutFieldXZ` + `worldVolumeCenteredCellIndex`), поэтому
  HERO_MOVE и WORLD_SCROLL в одной канонической точке выбирают одинаковые cells,
  stable IDs и seed;
- owner, читающий focus из `ProductionFocus`, публикует `focusSource: "hero"`;
- `optimizationCamera` (`debugPreviewCamera ?? frameCamera`) остаётся отдельной
  зависимостью frustum/visibility. Её движение и поворот при неподвижном Hero
  меняют только `frustumVisible`/submitted, но не focus cell, residency/topology
  revision, retained records, seed или created/released counters. Camera как
  residency focus, canonical cell address или источник stable IDs/seed не
  используется;
- второй camera selector, camera lifecycle или CameraCoordinator для focus не
  создаётся; существующий выбор `optimizationCamera` не меняется;

#### 3.1.1 Камера render-visibility / frustum-culling

`optimizationCamera` выбирается по явному runtime-контракту, а не по факту
существования Development Camera:

```text
Gameplay:
  culling = камера персонажа.

Development + Hero Preview:
  culling = Hero Preview Camera;
  Development Camera только наблюдает результат.

Development без Hero Preview:
  culling = frameCamera.

Просмотр полного мира для редактирования:
  отдельный явный override, а не автоматическое поведение.
```

- В `Development + Hero Preview` отсутствие за пределами frustum персонажа в
  ракурсе Development Camera ожидаемо: это God/observer-view результата
  production culling, а не второй источник render-visibility.
- Override полного мира является временным editor/debug-запросом. Он не
  включается самим входом в Development, не меняет camera/input ownership,
  `ProductionFocus`, residency, topology, stable IDs или seed и не создаёт
  вторую production-камеру.
- Все world-owner-ы, заявляющие camera-culling, используют один разрешённый для
  кадра `optimizationCamera`. Shader-only shrink/discard может быть дополнительной
  защитой, но не считается заменой owner-side visible/submitted culling.

- **амендмент (этап 1.3): вертикальный LOD surface-владельцев — hero-driven
  geometry policy.** Метрика tier-а — |дистанция по Y| между canonical Hero и
  фактической поверхностью (общий `surfaceVerticalDistanceCells`), НЕ камера:
  движение и поворот любой камеры (observer, preview on/off) не меняют
  vertical tier, state keys и пер-band разрешения ни одного владельца.
  `optimizationCamera` сохраняет только frustum/visible/submitted и экранные
  эффекты. Гистерезис и temporal smoothing политики не меняются.

Первый acceptance-owner контракта — `IslandField`
(`update(productionFocus, optimizationCamera, delta)`).

**Integration pass (этап 2, 2026-07-25) выполнен:** `Sun-FlayApp` сэмплирует один
canonical snapshot сразу после разрешения `optimizationCamera` (layout transform
кадра финален после `hero.finishFrame`) и каждый кадр раздаёт его владельцам до их
draw/update. Вызовы не разовые: у Morph/Scatter снапшот не липкий (невалидный
сбрасывает hero-якорь до fallback `posHero`), у WorldWind и Grass латч действует
ровно один кадр.

Authoritative frame-order фиксирован: завершённый Hero state → ровно один
`WorldField.setProductionFocus(...)` в `Sun-FlayApp` → relocation и итоговый
`travelRevision` → запись этой revision в уже созданный snapshot → fan-out
Morph/Grass/WorldWind/Map, затем owner updates Morph scatter Objects, Trees и
Islands с тем же snapshot. `MorphMesh.setProductionFocus(...)` только потребляет
готовый snapshot для carrier/scatter/trace и не имеет права повторно писать
`WorldField`; ни один downstream owner не создаёт второй focus.

Production Focus coverage (кто на ProductionFocus, роль камеры):

| Владелец / слой | Residency-адрес | ProductionFocus consumer | Камера (`optimizationCamera`) |
|---|---|---|---|
| IslandField | canonical focus cell (XYZ) | ✅ `update(focus, camera, delta)` | только frustum/visible |
| WorldWind Region Grid | Hero-адрес packed pool | ✅ `setProductionFocus(focus)` каждый кадр (одно-кадровый латч; fallback — Hero anchor `update`) | только frustum/submission |
| Trees ground | hero, аффинная проекция в sampling-space (`TreeGroundResidency`) | ✅ `worldVisualLab.update(..., productionFocus)`; без снапшота — идентичный внутренний fallback | только frustum/visible |
| Morph surface | unwrapped field-domain окно `F = canonical Hero + autonomous phase`; surface-only carrier следует local/render Hero без смены mesh identity | ✅ `setProductionFocus(focus)`: data window + carrier + trace/vertical tier | только frustum/visible |
| Morph scatter (Surface Objects) | field-domain records `WorldField.activeChunks` | ✅ через Morph (`focusSource:"hero"`, hero vertical tier) | только frustum/visible |
| Grass ground tiles | то же unwrapped field-domain окно WorldField; retained tiles следуют Hero и переиспользуют overlap | ✅ `setProductionFocus(focus)`: data center + hero-якорь vertical tier/trace/effective; fallback — contact producer (`posHero`) | только ручной frustum-test tiles |
| Grass island / Trees island | records IslandField (`presenceAuthorityOwnerId`) | второй focus НЕ передаётся — читают Island records | только frustum IslandField |
| CloudField | `fullscreen_field` / interval demand | ❌ намеренно (hero.posHero + camera demand как есть) | conservative demand-test raymarch |
| Map | authored document (не production owner) | ❌ намеренно | Map camera не пишет production |

Documented exception «residency от камеры» не нужен ни одному owner: у Grass
посылка «camera_tiles требует камеру» опровергнута аудитом этапа 2 — камера в tile
renderer выполняет только ручной frustum-test (`visible/submitted`), а центр окна
тайлов приходит из world-anchor поля, не из камеры. Hero-follow relocation
field-domain окон реализуется на уровне единственного `WorldField`: canonical
ProductionFocus выбирает data center, а Morph carrier/scatter, Grass и Trees
читают общий data transform. Per-owner scroll runtime не создаётся.

Surface-owner Y regression guard:

- `MorphMeshSurfaceCarrier`, Ground Grass и legacy surface-anchor
  `MorphMeshTreesWorldAdapter` читают из `ProductionFocus.localRenderPosition`
  только XZ. Их root Y остаётся стабильным owner/Morph origin; высоту surface
  content задаёт height field, а не высота Hero;
- ground `TreeChunkLodRenderer` не читает surface-anchor: его root остаётся
  `WorldField.origin + data-field shift` только по XZ, records/IDs не
  пересоздаются при движении Hero по Y;
- Morph scatter/Surface Objects хранит records в data-field и применяет ровно
  один root shift `getDataFieldShiftWorld()` с Y=0. Второй XZ shift запрещён;
- IslandField и WorldWind сохраняют полный XYZ ProductionFocus. Island
  Grass/Trees читают root и records только из IslandField и не наследуют
  ground surface-anchor;
- Cloud/Sky, actor-attached particles и authored Map document в этот
  surface-anchor контракт не мигрируют.

`metersPerWorldUnit` в первой интеграции проецируется из канонического Morph
physical scale. Snapshot не создаёт второй scale config. Все spatial/debug данные
остаются в world units; перевод в метры выполняет consumer только для подписи.
Tree ground/island providers получают этот scale от `WorldVisualLab` через
`MorphMesh.environment.scale.meters_per_unit`. Поле
`trees.calibration.meters_per_world_unit` остаётся калибровкой tree-ассетов и
calibration preview; публиковать его как масштаб мира запрещено.

Dense owners не создают JS-object на каждую дальнюю cell. Агрегат возвращается
одним стабильным объектом; retained records обходятся visitor-ом. Provider может
передавать один scratch record view или читать packed typed buffers. Consumer не
сохраняет ссылку на record view.

## 4. Шесть разных состояний нельзя смешивать

Для каждой записи раздельно существуют:

1. stable identity/seed;
2. retention/residency;
3. resource preparation;
4. chunk presence;
5. LOD crossfade;
6. frustum submission.

Frustum никогда не удаляет record, не меняет seed и не сбрасывает presence. LOD
не является временем появления. Density решает состав population, но не lifecycle
уже принятой identity.

`planned`, `preload` и `prepared` являются eligibility/resource состояниями и
счётчиками. Внешняя render-фаза retained record имеет четыре значения:

```text
hidden → entering → resident → retiring → hidden/released
                       ↑           |
                       └─ re-entry ┘
```

Released record не публикуется: после release identity уже отсутствует у owner.

## 5. ChunkPresenceLifecycle

Owner хранит одну необработанную `linearPresence` и цель `0 | 1`:

- `retargetChunkPresence` меняет только цель;
- re-entry во время retiring продолжает с текущего значения без reseed/pop;
- `advanceChunkPresence` двигает линейную фазу к цели;
- Time/Depth/Hybrid могут вызвать `raiseChunkPresence`, не откатывая фазу;
- owner применяет свою MotionCurve ровно один раз и публикует `presenceRender`;
- `canReleaseChunkPresence` разрешает normal release только при нуле и снятом
  retention.

Немедленный release разрешён только для owner Off, dispose, topology reset,
teleport/reset либо доказанного budget pressure. Причина и количество обязаны
попасть в snapshot; обычный выход из окна не является forced release.

Transition reserve ограничен: retiring history не может расти за летящим героем.
Конкретный cap задаёт owner. Для XZ окна типичный верхний предел — одна исходящая
оболочка; для XYZ — ограниченный набор исходящих slabs.

## 6. Seamless spawn и LOD остаются отдельными

Итоговая видимость объекта внутри record композится явно:

```text
record presenceRender
× LOD visibility
× evaluateSeamlessSpawnScale(stable rank, inner visibility)
× material visibility
```

Одна и та же curve не применяется повторно на каждом множителе. Stable rank,
density decision и root identity переживают LOD и повторный вход record.

## 7. Debug coverage каждого владельца

Каждый мигрируемый owner создаёт рядом с `*GuiMeta.ts` статический
`DebugCoverageLedger` и проверяет его через `auditDebugCoverageLedger(...)`.
Ledger классифицирует полный список значимых config/runtime fields:

```text
field → runtime consumer → backend → datum → status
```

Backend задаётся явно: `gizmo`, `map`, `dense`, `monitor`, `legend`, `info`, `none`.
Голое число не превращается автоматически в стрелку:

- force/velocity/direction/normal → `vector` gizmo;
- yaw/pitch/bank и angular limits → `angle`/arc;
- elapsed/duration/state phase → `phase` gauge;
- threshold/interval → `scalar`/`interval` gauge;
- radius/extents/height volume → `bounds`;
- count с capacity → `count` gauge либо monitor;
- плотная density/records distribution → Debug Map или dense backend;
- MotionCurve → один eased response в мире, сам график в локальном `ⓘ`;
- material, color, boolean и mode → legend/info/preview, если world gizmo не
  объясняет их смысл.

Статусы: `active`, `dependent`, `legacy`, `unused`. `legacy/unused` используют
backend `none`; рабочее поле не может скрываться под `none`. Audit запускается в
tests/dev audit, но никогда не входит в update/render loop.

## 8. World Map Laboratory

Карта читает те же snapshots и owner-declared schematic sources. Она не загружает
тяжёлые модели и PBR только ради дальнего обзора:

- Morph Height/Noise·Mask/Combined имеет low-resolution overview всего документа
  и detail выбранной page/ring из того же provider-а;
- Morph, Grass, Objects, Trees, Wind, Islands и Cloud представлены ровно одним
  `WorldMapSchematicLayerDescriptor` на реальный owner layer;
- единственный bounded Map-owned pooled renderer читает descriptor callbacks, но
  не создаёт owner records, config, production renderer или второй lifecycle;
- Wind читает настоящие XYZ Ground/Mid/Sky Region Grid AABB; Cloud остаётся
  `fullscreen_field` и, пока bounded source отложен, disabled с точной причиной;
- production zones/records остаются в owner-local/центральном `Chunks D` и не
  являются Map-owned preview или fallback отсутствующей Schematic;
- Field Legacy не регистрируется как map owner;
- Hero по умолчанию показывается bounds-блоком, heading и velocity; полная модель
  включается отдельным preview-флагом;
- free observer использует единственную BaseApp Development Camera; production
  `HeroCamera` доступна отдельным `viewCamera=hero`, но второго controller нет;
- пользовательские `viewCamera = development | hero` и
  `inputOwner = inspect | hero` независимы. `development + hero` разрешает
  наблюдать управляемого Hero. Сохранённый `none` нормализуется по виду
  (`development → inspect`, `hero → hero`); внутренний resolved `none` остаётся
  только непоказываемым compatibility/unavailable fallback;
- Map camera не пишет transform Hero. Hero получает команды через общий input
  router и обычную симуляцию, поэтому результат совпадает с игрой.
  Документированное исключение: canonical Hero Placement через единственный
  `BaseApp.editableTransformHost`. `HeroPlacementEditor` вызывает
  `SunFlyApp.moveHeroInWorld(...)` с абсолютным canonical XYZ target; и в сцене,
  и в Map доступны XYZ того же runtime Hero owner-а. Отдельный mutually-exclusive
  `WorldRecipeHeroStartEditor` того же host-а редактирует только authored
  `world_recipe.hero_start`: Current Hero не пишет recipe, Start не двигает Hero,
  кроме двух явных copy-команд. Placement напрямую
  проецируется canonical→local, минует Debug Travel queue/speed/remainder, не
  меняет `Travel Mode`/`R` и не создаёт `WORLD_SCROLL` ни из drag delta, ни из
  contact-correction под active/terminal pin. Paused использует
  отдельный bounded editor delta для contact/owner transitions при simulation
  delta `0`; release pin сохраняет точный target до advancing simulation frame.
  После финальной позиции Hero один `ProductionFocus` того же кадра
  ведёт Morph/Grass/Objects/Trees/Islands/Wind; дальний drag является
  discontinuity для Grass и outgoing retained records. Полный контракт в
  `WORLD_MAP_RULES.ru.md`, раздел «Move Hero in World / Hero Placement».
  Камера карты, overlays и schematic/runtime слои Map по-прежнему не пишут Hero;
- camera-dependent gizmo вызывают `prepareRender` непосредственно перед каждым
  pass своей камеры.

Map-owned flat channel mask хранится по стабильному `ownerId/layerId/channelId`.
Section `D` является только master слоя: `D Off` прекращает enumeration/sampling,
но не меняет channel mask; повторное включение восстанавливает выбранные channels.
Legend и renderer читают один и тот же mask. Geometry перестраивается только при
смене document/source/channel/display revision либо разрешённого map interval;
обычный refresh не аллоцирует geometry/material.

Morph публикует `mapProjectionProvider` рядом с world-layer snapshots. Provider
возвращает только bounds/scale и low-resolution Height/Mask sampling; он не
создаёт PBR material, geometry, texture, update loop или второй config. Мировой
scale читается из единственного Morph `environment.scale.meters_per_unit`.

## 9. Порядок миграции

1. **Готово:** Morph surface snapshot: read-only `carrier/none` без изменения rendering.
2. **Готово:** Morph scatter snapshot и retained-record production projection.
3. **Готово:** Grass ground/island snapshots, outgoing fade/re-entry/transition cap.
4. **Готово:** Hero DebugGizmo + MapActor adapters без двойного `vec_scale`.
5. **Готово:** Trees ground/island providers и централизованная регистрация.
6. **Готово:** IslandField `volume_3d` provider (`IslandFieldWorldLayerAdapter`):
   pull-модель поверх metrics/records, XYZ Near/Mid/Far/Preload окна, обход
   records через scratch-snapshot и консервативные bounds из production
   `getIslandFieldSurfaceBounds`; второй lifecycle не создаётся.
7. **Готово:** CloudField `fullscreen_field` providers (`CloudFieldWorldLayerAdapter`):
   два интервала Upper/Island поверх существующего screen-runtime среза
   (`screenRuntimeSnapshot`), `fullscreen_pass/interval_demand`, без records и
   без выдуманных chunks; renderer-off публикуется как
   `Cloud bounds retained · renderer off`.
8. **Готово:** WorldWind read-only Representation adapter поверх существующего
   packed XYZ Region Grid (`world_regions_v1`), без второй grid/renderer/runtime.
   Space Field остаётся `Field · Legacy Diagnostic`: новый production adapter и
   map owner для него запрещены.

Shared registry, `Sun-FlayApp`, Map catalog, Chunks coordinator и верхний Tweakpane
меняет один integration owner. Component-задачи создают provider/adapter внутри
своей папки и не подключают себя параллельно в общий app.

## 9.1 Coverage ledger владельцев

Единая таблица приёмки «паспорта объекта». Задача на объект закрывает все `❌/⚠️`
своего владельца за один проход либо фиксирует `n/a` с причиной; после приёмки
обновляется строка здесь. Миграция по одной оси через все объекты запрещена.

Статусы: `✅` готово · `⚠️` частично · `❌` нет · `n/a` не применимо.

| Владелец | World-port | Snapshot | Chunk Folder | Representation | LOD | Map consumer | Debug `D` |
|---|---|---|---|---|---|---|---|
| MorphMesh | ✅ источник портов | ✅ | ✅ root `▦` → `Chunks · Morph`, root-only Enable | ✅ реальный сохранённый selector | ⚠️ Near/Mid/Far + vertical, без preload | ✅ full-document overview + page/ring detail | ✅ header legend/D; frustum-control удалён |
| Hero | ✅ эталон | n/a actor snapshot | n/a actor | ⚠️ actor proxy/model | n/a actor | ✅ отдельный marker | ✅ |
| Particle (legacy) | ✅ эталон | n/a legacy-слой | n/a legacy | n/a legacy | n/a | n/a | ⚠️ |
| Grass | ✅ world/wind/island ports + neutral/static/no-record stubs; Quick registrar injected | ✅ logical retained presence, ground+island | ✅ root `▦` → `Chunks · Grass`, root-only Enable | ✅ Production/Simplified/Schematic read-only, без fake selector | ⚠️ N/M/F + vertical, без preload | ✅ descriptor + GrassDensityField | ✅ один header legend/D |
| Trees | ✅ `TreesWorldContext`/`TreesWindContext`/island surface port + neutral/static/no-record stubs | ✅ logical retained presence, ground+island | ✅ root `▦` → `Chunks · Trees`, root-only Enable | ✅ GLTF / реальный Legacy Far Proxy / schematic records | ✅ N/M/F/Preload + vertical | ✅ descriptor + retained schematic points | ✅ один header legend/D |
| Surface Objects | n/a — внутренний scatter-слой Morph, отдельный port/owner запрещён | ✅ provider Morph `morph_mesh/environment_scatter` | ✅ root `▦` → `Chunks · Objects`, root-only Morph scatter Enable | ✅ Production/Simplified/Schematic read-only, без fake selector | ✅ реальные Near/Mid/Preload + hero-height vertical apply path (§3.1) | ✅ descriptor + owner scatter source | ✅ один header legend/D; Records Map input удалён |
| IslandField | ✅ identity-заглушка + resolve | ✅ | ✅ root `▦` → `Chunks · Islands`, root-only Enable | ✅ Production/lower-resolution Simplified/Schematic read-only | ✅ XYZ N/M/F/Preload, без vertical | ✅ descriptor + canonical document hash | ✅ один header legend/D |
| CloudField | ✅ порт + нулевая заглушка | ✅ | ✅ root `▦` → `Cloud Intervals`, без Enable; central tab n/a для `fullscreen_field` | ✅ maxLod 1, точные read-only стадии | n/a — demand/visibility интервалы | ✅ descriptor, bounded source unavailable с причиной | ✅ header legend/D, существующий `screen_bounds_debug` |
| WorldWind | n/a — аналитическое поле не стримится; packed Region Grid является visual runtime | ✅ реальный XYZ Region Grid/GPU pool | ✅ root `▦` → `Chunks · Wind`, root-only Enable | ✅ Production + Schematic; Simplified честно отсутствует, без selector | ✅ XYZ N/M/F/Preload + Ground/Mid/Sky records | ✅ descriptor + реальные XYZ AABB | ✅ один header legend/D |
| Field · Legacy Diagnostic | n/a — новый port запрещён | n/a — читает существующий `WorldField` layout | ✅ одноимённая локальная/центральная Folder без Enable | n/a — новая Representation запрещена | n/a — только diagnostic windows | n/a — map owner запрещён | ✅ существующие семь callbacks сохранены |

## 10. Приёмка owner adapter

- один config/apply/save owner, без mirror;
- snapshot object и record view переиспользуются;
- стабильные identity/seed при движении, LOD и re-entry;
- симметричный вход/выход без pop;
- frustum меняет submission, но не lifecycle;
- forced release имеет причину и счётчик;
- owner D Off и выключенные Debug Map channels не вызывают sampling/обход records;
- Map Off не вызывает authored sampling, а Map никогда не сканирует live records;
- owner-local Chunks/debug и Representation evidence читают один production snapshot;
- локальная/Chunks/Quick проекции используют один builder и точные ссылки.
