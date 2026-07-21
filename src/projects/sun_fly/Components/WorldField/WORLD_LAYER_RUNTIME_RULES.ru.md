# SunFly: World Layer Runtime Contract

Этот документ фиксирует общий production-контракт слоёв мира между владельцем,
чанковой системой, debug, Debug Map Dock и World Map Laboratory.

Статус: фундамент и первая Morph/Grass/Trees/Hero map-проекция реализованы;
остальные owners подключаются по тому же контракту отдельно.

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
не вызывает update владельца. Chunks, Debug Map и World Map обходят один каталог;
локальные компоненты не регистрируют себя в нём самостоятельно.

Один компонент может публиковать несколько `layerId`. Например MorphMesh имеет
постоянную поверхность и отдельную россыпь объектов. `ownerId + layerId` является
стабильным ключом реестра; смешивать их lifecycle и счётчики запрещено.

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

## 8. Первая World Map Laboratory

Карта читает те же snapshots и production-классы. Она не загружает тяжёлые
модели и PBR только ради дальнего обзора:

- Morph surface показывается дешёвым carrier/density proxy;
- Grass/Trees/Islands вдали показываются картой/records proxy;
- Hero по умолчанию показывается bounds-блоком, heading и velocity; полная модель
  включается отдельным preview-флагом;
- free observer использует единственную BaseApp Development Camera; production
  `HeroCamera` доступна отдельным `viewCamera=hero`, но второго controller нет;
- `viewCamera = development | hero` и `inputOwner = inspect | hero | none`
  независимы. `development + hero` разрешает наблюдать управляемого Hero, а
  `hero + inspect` нормализуется в `none`;
- Map camera не пишет transform Hero. Hero получает команды через общий input
  router и обычную симуляцию, поэтому результат совпадает с игрой;
- camera-dependent gizmo вызывают `prepareRender` непосредственно перед каждым
  pass своей камеры.

Morph публикует `mapProjectionProvider` рядом с world-layer snapshots. Provider
возвращает только bounds/scale и low-resolution height/density sampling; он не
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
8. Wind/Space Field специализированными adapters после миграции Region Grid
   (`world_regions_v1`), без выдуманных chunks.

Shared registry, `Sun-FlayApp`, Map catalog, Chunks coordinator и верхний Tweakpane
меняет один integration owner. Component-задачи создают provider/adapter внутри
своей папки и не подключают себя параллельно в общий app.

## 9.1 Coverage ledger владельцев

Единая таблица приёмки «паспорта объекта». Задача на объект закрывает все `❌/⚠️`
своего владельца за один проход либо фиксирует `n/a` с причиной; после приёмки
обновляется строка здесь. Миграция по одной оси через все объекты запрещена.

Статусы: `✅` готово · `⚠️` частично · `❌` нет · `n/a` не применимо.

| Владелец | World-port | Snapshot | Drawer `▦` | Representation | LOD | Debug `D` |
|---|---|---|---|---|---|---|
| MorphMesh | ✅ источник портов | ✅ | ✅ эталон; owner-группы по канону | ✅ эталон | ⚠️ vertical есть (tier→разрешения секторов), без preload | ✅ tier tokens; frustum-control удалён |
| Hero | ✅ эталон | n/a actor snapshot | n/a actor | ⚠️ actor proxy/model | n/a actor | ✅ |
| Particle (legacy) | ✅ эталон | n/a legacy-слой | n/a legacy | n/a legacy | n/a | ⚠️ |
| Grass | ✅ world/wind/island ports + neutral/static/no-record stubs; Quick registrar injected | ✅ logical retained presence, ground+island | ✅ `[⏻][▦][ⓘ][D][↺]`, exact island handle; owner-группы по канону | ✅ Blade / N-M-F blend / `GrassDensityField.sample`; host disabled с причиной | ⚠️ N/M/F + vertical (weight→coverage, off→draw 0), без preload | ✅ tier tokens; без frustum-галочки |
| Trees | ✅ `TreesWorldContext`/`TreesWindContext`/island surface port + neutral/static/no-record stubs | ✅ logical retained presence, ground+island | ✅ `[⏻][▦][ⓘ][D][↺]`, exact island handle; owner-группы по канону | ✅ GLTF / Legacy Far Proxy / records + `TreeDensityField`; host disabled с причиной | ✅ preload + vertical | ✅ tier tokens; без frustum-галочки |
| Surface Objects | n/a — внутренний scatter-слой Morph, отдельный port/owner запрещён | n/a — provider уже у Morph (`morph_mesh/environment_scatter`) | ✅ `[⏻][▦][ⓘ][D][↺]`; owner-группы по канону | ✅ отдельный generic descriptor + records/density sampler; host disabled с причиной | ⚠️ Near/Mid/Purple preload готовы, vertical altitude policy не подключена | ✅ tier tokens; без frustum-галочки |
| IslandField | ✅ identity-заглушка + resolve | ✅ | ✅ inline drawer; owner-группы по канону | ✅ стадии + status-monitors | ✅ XYZ + preload, без vertical | ✅ tier tokens; без frustum-галочки |
| CloudField | ✅ порт + нулевая заглушка | ✅ | ✅ drawer `Cloud Intervals` (central tab отложен — fullscreen_field) | ✅ maxLod 1, стадии + status-monitors | n/a интервалы demand | ⚠️ свой debug |
| WorldWind | ❌ concrete WorldField | ❌ после Region Grid | ⚠️ compat-ссылка; owner-группы по канону | ❌ | ✅ XYZ + preload, без vertical | ✅ tier tokens; без frustum-галочки |

## 10. Приёмка owner adapter

- один config/apply/save owner, без mirror;
- snapshot object и record view переиспользуются;
- стабильные identity/seed при движении, LOD и re-entry;
- симметричный вход/выход без pop;
- frustum меняет submission, но не lifecycle;
- forced release имеет причину и счётчик;
- D/Map Off не вызывает sampling/обход records;
- карта и world-debug показывают одни production-счётчики;
- локальная/Chunks/Quick проекции используют один builder и точные ссылки.
