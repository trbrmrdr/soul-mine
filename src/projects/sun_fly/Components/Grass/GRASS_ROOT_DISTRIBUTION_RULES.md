# Grass Root Distribution Rules

Этот контракт защищает только размещение canonical roots, Density/Ground masks, LOD и
streaming. Trail-memory описан в `../../GRASS_TRAIL_RULES.md`, а Blade Renderer, Wind и
цветовые надстройки — в `GRASS_RENDER_EFFECTS_RULES.md`.

## Режимы

- Наземная Grass имеет один canonical layout: root identity
  `(field chunk x, field chunk z, root index)` движется общей фазой WorldField
  без локального tile-wrap.
- `Near / Mid / Far` — единственная production LOD-раскладка. Отдельных
  Center/Outer, R2 fallback и экспериментального переключателя в config/runtime
  больше нет.
- Frustum culling постоянных render tiles всегда включён. Он не меняет root
  identity, density или production window.
- `ground mask = Off / Height / Height × Density` выбирает источник принятия canonical root. `Height` использует общий Morph/WorldField Ground Height Mask вместо Grass Density, а `Height × Density` перемножает оба поля.

## Граница ответственности

- Grass получает поле только через `GrassWorldContext`, а ветер — только через
  отдельный `GrassWindContext`. Без world-port production ground renderer
  недоступен; authored planned debug остаётся независимым. Без ветра трава
  неподвижна.
- Canonical Production Focus (этап 2, 2026-07-25): `Grass.setProductionFocus(focus)`
  вызывается `Sun-FlayApp` каждый кадр до `update(...)` и действует ровно один кадр.
  Валидный снапшот — приоритетный источник hero-якоря vertical tier, Grid Anchor
  trace и Effective-зон; fallback — contact producer (та же scene-позиция `posHero`).
  Residency тайлов остаётся field-domain окном общего мира (эталон MorphMesh
  carrier/scatter) и focus её НЕ пересеивает; камера в tile renderer выполняет
  только ручной frustum-test (`visible/submitted`) и residency не выбирает.
  Historical имя config-ключа `camera_tiles` сохраняется ради save-совместимости
  и не означает camera-driven residency.
- Island roots/presence приходят через read-only `IslandFieldSurfaceContext`;
  no-record stub отключает только островной adapter и не затрагивает ground Grass.
- Distribution публикует единый effective Density × Ground Mask sampler для roots и
  разрешённых consumers.
- Wind и Color Effects могут читать root position и effective mask, но не создают вторую
  density/height texture и не вызывают layout rebuild.
- Interaction Atlas и Island Influence используют distribution mask только как read-only
  контракт. Их storage, timings, цвет и debug не принадлежат этому документу.

## Grass on IslandField

- `tree.island_surface.enabled` включает отдельный Grass-owned adapter и не меняет
  обычный WorldField root layout.
- Источник поверхности — только `sampleIslandFieldSurface()` и production records
  IslandField. Зависимость от MorphMesh display/material/visibility запрещена.
- Root создаётся только на верхней shell и не ближе `edge_inset` к контуру. Shape-local
  polar-area sampling использует canonical boundary radius, `sqrt(area)` и обратный
  rotation острова: rejection sampling и недобор requested count запрещены. Near,
  Mid и Far используют 10/5/2 joints и соответствующий per-chunk budget обычной
  Grass, умноженный на площадь острова и `density_scale`.
- `max_instances` — отдельный hard cap canonical root population островной травы. Allocation стабилен при
  стриминге и распределяется `Near -> Mid -> Far`; внутри band фактически видимые
  camera-frustum records приоритетнее prepared offscreen. Новый Near может вытеснить
  только нижний band/offscreen allocation, но пропорционально пересчитывать все
  candidate records запрещено.
- Island record владеет transition: grass mesh копирует `renderScale`, читает
  `renderFade` и не запускает свой таймер. Удаление record удаляет его instance
  buffer в тот же lifecycle. При смене tier blade detail может пересобраться, но
  roots обязаны сохранить общий canonical prefix и текущее appearance record без
  второго Grass-таймера. До конца короткого перехода допустим один retiring
  instance buffer на record: это сохраняет густоту без pop, временно увеличивает
  submitted instances максимум до `2 * max_instances`, отдельно показывается в
  `resident buffer instances` и сразу освобождается при `lodProgress=1`.
- Camera/frustum visibility приходит из IslandField. Закрытая shell пишет depth;
  дополнительный below-cull применяется только когда камера гарантированно ниже
  нижней границы, чтобы не срезать силуэт сбоку.
- Цвета, blade size, текстура и World Wind uniforms общие с наземной Grass.
- `use_density_map` читает тот же production Grass Density sampler в canonical
  `record.localX/Z + root.localX/Z`. Вторая texture и зависимость от MorphMesh
  visibility запрещены; выключенный consumer сохраняет прежнюю uniform раскладку.
- `interaction_enabled` использует только record-local direct contact верхней shell.
  Он переиспользует Hero Actor/Grass Interaction radius, softness, pressure и tilt,
  обновляет draw-uniforms без geometry rebuild и не хранит persistent trail.
  Общий Interaction/Pressure Pulse atlas остаётся выключен: у XZ-atlas нет Y и
  record identity, поэтому он смешивал бы вертикально сложенные острова.
- При `island_surface.enabled=false` renderer, material, blade templates и все
  island instance buffers освобождаются; отдельный update loop не остаётся.

## Обязательные инварианты

1. `candidate zone total = instances per chunk × zone chunks` до общего safety cap.
2. Без Density Map сумма canonical roots по зоне обязана совпадать с candidate total. С картой фактический accepted total меньше либо равен candidate total и именно он выделяется в GPU buffers.
3. Tile является только render/frustum-контейнером. Его граница не должна wrap-ать logical root, участвовать в density или создавать высотную полосу.
4. Камера, время, wind и движение WorldField не входят в layout key и не вызывают rebuild.
5. Позиция root берётся из `(field chunk x/z, root index)` и стабильного hash-jitter. Density Map только принимает или отбрасывает эту identity и не создаёт второй layout.
6. Near/Mid/Far не выделяют скрытый Near-pool. GPU buffer каждого tile содержит только фактический budget его зоны.
7. На LOD-границе общий редкий набор остаётся на месте и полного размера.
   Добавочные roots используют стабильный birth threshold, рождаются
   схлопнутыми у ближайшего принятого root общего prefix и по общей LOD curve
   одновременно растут и расходятся к своей canonical позиции. Финальная
   identity не меняется; двигать или масштабировать общий редкий prefix
   запрещено.
8. Нельзя снова смешивать всю полосу одинаковым height scale: это создаёт квадратную траншею.
9. Второй root-layout, fallback geometry и скрытый runtime-переключатель запрещены.
10. Density Map компактизируется на CPU до создания geometry. Shader-only discard не считается оптимизацией instances.
11. Изменение density-параметров делает один отложенный rebuild. Движение карты не меняет `rebuilds`: на пересечении WorldField-клетки допускается только edge-stream update с reuse пересечения окна.
12. Preview Density Map живёт слоем общей `World / Morph / Grass` карты и включается существующим Grass `D`, без отдельного canvas/WebGL renderer.
13. Density Map периодична тем же `WorldField.getWorldPeriod()`, а preview использует точный `getHeightTextureCenterField()` той height texture, поверх которой рисуется.
14. Far identities являются prefix Mid, Mid — prefix Near. Density-фильтр не меняет root order; только дополнительные roots масштабируются `0 → 1`.
15. При edge-stream входящий и исходящий края используют один обратимый
    `ChunkPresenceLifecycle`: исходящий record остаётся до нулевого presence,
    re-entry меняет target той же identity без reseed. Временный reserve ограничен
    одним периметром steady-окна; при превышении deterministic budget-pressure
    освобождает самый слабый/старый outgoing record и отражается в snapshot.
    Instance hard cap проверяется до создания incoming geometry: если transition
    headroom отсутствует, только действительно outgoing record немедленно получает
    `releaseReason=budget_pressure`, увеличивает `forcedReleaseRecords` и освобождается.
16. Трёхоктавный Density noise не вычисляется для каждого candidate root. Raw noise хранится в `GrassDensityField` по canonical WorldField-чанкам, а root получает значение билинейной выборкой.
17. Кэш Density покрывает render window и автоматическую кромку в один чанк. При переходе границы переиспользуется пересечение и генерируется только новая внешняя полоса.
18. `coverage` и `softness` применяются после интерполяции raw noise. Их изменение не регенерирует samples карты, но может один раз пересобрать accepted root buffers.
19. Разрешение карты допускает только `2 / 4 / 8 / 16 samples per chunk`; runtime-дефолт — `8`. Качество меняет карту, но не root identity и не WorldField.
20. Внешний stream edge и внутренний LOD density transition — разные системы.
    Stream edge проявляет входящую и обратимо гасит исходящую геометрию через
    общий linear presence и одну MotionCurve; `Time / Depth / Hybrid` остаются
    входными driver-ами появления. Внутренний N/M/F переход использует только
    spatial blend и свою MotionCurve, без второго presence-таймера.
21. `Depth` stream-fade начинается с нуля для каждого нового внешнего tile и растёт по фактически пройденной им глубине внутрь окна. Значение монотонно и не должно откатываться при смене направления.
22. Per-chunk population вычисляется одинаковым floor для всей band. Остаток zone total не раздаётся по camera-relative ordinal, иначе сохранённый мировой chunk менял бы root count при сдвиге окна.
23. `Grass LOD Transition` в Debug Map Dock читает только production tile/curve/fade. При выключенной карте sampling и canvas update для неё отсутствуют; её флаг не включает Grass Density или 3D chunk trace.
24. Ground Height Mask не создаёт свою noise/texture-карту: CPU-компактизация читает `WorldField.sampleGroundHeightMaskAtField()`, а shader использует уже выбранную высоту поверхности без дополнительной texture lookup.
25. Главный Morph opacity не участвует в размещении растений. Источником является только Terrain Alpha с `source = Height`; при отключённом источнике Ground Height Mask возвращает единицу.
26. Изменение Ground Height Mask, режима или параметров самой height-data допускает один layout rebuild. Движение streaming-окна не меняет mask key и обслуживается обычным edge-stream update.
27. `Island Influence` не создаёт вторую density-noise систему. Его связная маска обязана читать тот же effective Density × Ground Height Mask sampler, а выключенный эффект не держит полноразмерное поле или отдельный update loop.
28. `Interaction Atlas` собирается всегда инкрементально (`Dirty Chunks`); приёмка A/B пройдена, пользовательского переключателя нет. `Full Atlas` остаётся внутренним эталоном тестов compose и обязан выдавать тот же RGBA. Частичный GPU upload нельзя заявлять, пока renderer действительно не использует texture sub-image.
29. Island roots не читают `getPosInMesh()`, Ground Height Mask или WorldField tile-wrap. Их `offset.y` уже является sampled top height конкретного island record.
30. IslandField LOD/frustum/fade не входят во второй Grass residency solver. Один island record соответствует максимум одному island-grass mesh, пока отдельное batching-измерение не докажет пользу объединения.
31. Переключение `Grass on Islands` не имеет права пересобирать обычную наземную Grass; изменение density/edge/cap затрагивает только IslandGrassRenderer.
32. InstanceGeometry острова не владеет shared blade index/position/uv. Перед её dispose shared attributes отсоединяются; template освобождается только owner-renderer.
33. Grass публикует два стабильных read-only `WorldLayerSnapshotProvider`:
    `ground_tiles` (`surface_shell / retained_records / record_presence`) и
    `island_surface`. Snapshot и record scratch-view переиспользуются; создавать
    кадровый массив records для Map/Chunks запрещено.
34. `ground_tiles` владеет своей presence-фазой. Для `island_surface`
    `presenceAuthorityOwnerId = island_field`: Grass только копирует IslandField
    fade/LOD/frustum и не создаёт второй lifecycle.
35. Ground tile identity хранится в непрерывном unwrapped field. Единственное
    преобразование в текущий wrapped world domain использует
    `wrapDelta = unwrappedCenter - rawCenter`: record center применяет
    `identity - wrapDelta`, а snapshot публикует
    `layoutToWorldOffset = fieldShift - wrapDelta`. `focusCell` остаётся unwrapped,
    `focusWorld` обязан совпадать с этой же формулой.
36. `presenceLinear` хранит production fade, но retained ground/island record
    публикуется для Map как `phase=resident`, `presenceRender=1`. Proxy не исчезает
    и не схлопывает bounds вместе с визуальным scale-fade.
37. `GrassChunkRepresentationAdapter` структурно удовлетворяет generic contract:
    Production — текущий blade renderer, Simplified — фактический N/M/F blend,
    Schematic — authored-выборка `Density × Ground Height Mask` из canonical
    config/WorldField без blade assets и без зависимости от Production Enable.
    World Map читает этот же asset-free source через owner descriptor; отдельный
    sampler-loop не создаётся.
38. Локальная chunk-проекция — обычная вложенная Folder `Chunks · Grass`.
    Production Enable живёт только в корне Grass. Folder создаётся один раз первой,
    изначально полностью скрыта, а общий соседний `▦` показывает её раскрытой и
    повторным нажатием полностью скрывает без scroll/focus/flash/navigation, drawer
    или второго builder. Folder содержит `[legend][D][↺][ⓘ]`, не содержит второй
    `▦`/строку `↗ Чанк` и показывает generic Representation без selector:
    у Grass нет apply/save capability для force/preview-режима. Локальная и центральная
    проекции монтируют один `ChunkLayerControl` и никогда не создают второй config/runtime.
    Header Reset покрывает все показанные chunk-настройки, включая Vertical LOD,
    Outer Edge Fade, Interaction Atlas и Grass on Islands. `Grass on Islands` находится
    в `Distribution / Generation` перед `Quality`, а не смешивается с population budget.
39. После density acceptance renderer может сохранить effective density принятого
    root только как normalized `Uint8 rootDensity`. Acceptance использует исходный
    float до квантования; byte не меняет identity, accepted count, compact order или
    Near/Mid/Far prefix. Shader использует его только для природного visual taper.
40. `rootDensity` вычисляется в уже существующем allocation pass. Новый density
    sample, root scan, GPU readback, вторая density texture или кадровое обновление
    attribute запрещены. Consumer без Density получает нейтральное значение `1`.
41. `Vertical LOD` Grass создаётся только общим
    `createSurfaceVerticalLodSection(...)` как normal collapsed Folder
    `[⏻][legend][D][↺][ⓘ]`. Header enable, thresholds, hysteresis и smoothing
    напрямую используют один owner-owned `SurfaceVerticalLodConfig` и один
    apply/save path. Локальный Vertical `D` хранится отдельно, но является
    дочерним каналом root `Chunks D`; mirror-config и второй root `D` запрещены.
42. Grass planned trace следует Surface Chunk Debug Contract v2: canonical XZ
    cells привязаны к `WorldField.origin`/layout identity и не зависят от active
    residency. Continuous `WORLD_SCROLL` меняет только transform pooled
    `ChunkLayerTraceView`; active bands меняются при crossing focus cell/config
    revision. Vertical D показывает XY/ZY thresholds и отдельные 12-edge bounds
    с собственным XZ footprint Near/Mid/Far. `D Off` не sampling/rebuild/update.
43. `Quality` и trace используют только `ChunkTierColors` (Near green, Mid/Fit
    yellow, Far red). `Edge Transition` отдельно называет
    `External Enter/Leave`, `Near↔Mid / Mid↔Far LOD Handoff` и
    `Outer Edge Fade`. `Interaction Atlas` остаётся normal Folder, чтобы
    `ch_size/resolution` сохраняли semantic Folder-контекст в UI/clipboard.
    Fake Grass Representation selector, второй renderer и второй debug
    lifecycle запрещены.
44. Ground shader разделяет два координатных frame. Абсолютный `rootOffset`
    остаётся единственным входом terrain height, Density/Ground Mask, Wind и
    Interaction sampling. Near/Mid/Far Handoff и Outer Edge Fade используют
    только `tileLocalRoot + localTileCenter`, где `localTileCenter` передаётся
    per draw из фактической позиции retained tile относительно production
    focus. Перенос Hero/окна в другую мировую координату не меняет LOD band,
    handoff progress или edge alpha того же локального root. Island Surface
    path этот ground-only uniform не читает.

## Read-only Energy target port

- Наземная production Grass публикует `GrassEnergyTargetPort` без зависимости от
  EnergyFlow. Он работает только с canonical Camera Tile roots и становится
  доступен после первого готового tile-frame.
- Поиск выполняется событийно при назначении цели и обходит только retained
  чанки, пересекающие заданный radius. Обычный Grass update не сканирует roots
  ради EnergyFlow.
- Identity цели — `(chunkX, chunkZ, candidateIndex, topologyRevision)`.
  `candidateIndex` относится к детерминированному candidate-prefix до density
  compaction; compact GPU instance index наружу не публикуется.
- У каждой retained entry собственная topology revision: сдвиг окна сам по себе
  не инвалидирует сохранившийся root, но смена band/population или пересоздание
  geometry делает прежний handle недействительным.
- `resolveTarget` восстанавливает root аналитически и повторно проверяет текущую
  Density × Ground Height Mask. GPU readback, обход всей геометрии и второй root
  cache запрещены.
- Успешный query/resolve заполняет переданные владельцем `rootPosition`,
  `tipPosition` и выбранную точку переноса. Эти Vector3 не создаются Grass на
  запрос; первый CPU-контракт использует статическую прямую травинку, пока общий
  GLSL helper не сможет выдать точный wind/contact-bent tip.
- На первом этапе порт покрывает только ground Grass. Island roots требуют
  отдельной identity `(islandRecordId, rootIndex, topologyRevision)` и не
  подмешиваются в XZ-handle.

## Проверка перед приёмкой

- Проверить Near `3×3` сверху и под низким контрастным светом: внутренние tile-границы не должны читаться.
- Проверить, что config/runtime/shader не публикуют Center/Outer, R2 fallback или
  experimental/organic переключатели.
- При отсутствии world-port production ground renderer не создаётся; authored
  planned representation остаётся доступным без fake geometry.
- Во время полёта `rebuilds` не растёт; на границе клетки может расти только `field edge updates`.
- При frustum culling количество visible instances меньше либо равно total instances.
- При Density Map On `instances` показывает accepted total и не превышает candidate budget/safety cap.
- Изменение density/window выполняет один отложенный rebuild и не превышает общий safety cap.
- На повторном проходе через уже покрытую кромкой границу Density noise не пересчитывается для всех candidate roots.
- Проверить `Low / Balanced / High / Ultra`: границы чанков не видны, а переключение качества создаёт ровно одну новую карту.
- На внутренней Near↔Mid/Far границе существующие травинки общего prefix не
  меняют высоту и позицию. Новые roots без chunk-pop вырастают у ближайшего
  общего root, расходятся к canonical позиции и одновременно набирают alpha
  coverage; обратный переход проигрывает тот же morph назад.
- На внешнем краю отдельно проверить `Time`, `Depth` и `Hybrid`: входящий ряд начинает с `edge k = 0`, а `Depth` завершается после прохождения настроенного числа чанков.
- Включить только `Grass LOD Transition`: карта показывает N/M/F и streamed edge, но не включает Grass Density и 3D chunk trace.
- Сравнить `Off / Height / Height × Density`: `Height` совпадает с видимыми островами Morph Terrain Alpha, а Multiply сохраняет внутри них рисунок Grass Density.
- Включить `Grass on Islands`: корни появляются только сверху, синхронно с fade
  shell; снизу и через боковую стенку depth не показывает внутренние roots.
- Выключить `Grass on Islands`: island instance/material resources становятся
  нулевыми, а наземная Grass не меняет `rebuilds` и число инстансов.
- Проверить Near/Mid/Far острова: положение общего prefix не меняется, joints и
  фактический instance budget уменьшаются к Far, общий cap не превышается.
- При заполненном cap ввести новый visible Near/Mid: allocations видимых siblings
  того же приоритета остаются стабильны, а вытесняются только offscreen/нижние bands.
