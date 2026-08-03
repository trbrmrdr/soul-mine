# World Visual Lab Rules

Файл правил для тестовой визуальной группы. Держать коротким и обновлять при изменении подхода.

## Границы задачи

- `WorldVisualLab` является экспериментальной визуальной группой.
- Новые слои не влияют на `HeroMotion`, `SurfaceFieldAdapter`, collision и camera physics, пока это явно не будет вынесено в отдельный этап.
- Все слои читают `WorldField`, но не мутируют его.
- Любой слой должен иметь дешевое выключение через `enabled`.

## Структура

- Runtime: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLab.ts`
- Config: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLabConfig.ts`
- GUI metadata: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLabGuiMeta.ts`
- Progress: `src/projects/sun_fly/WORLD_VISUAL_LAB_README.md`

## Legacy-эффекты

- старые `Particle` и нижний вариант `Particle 2` остаются независимыми runtime-компонентами, но их GUI живёт в `~ World ~ / Legacy`;
- пользовательские названия: `Particles (Частицы, Legacy)` и `Lower Particles (Нижние частицы, Legacy)`; старое имя `Particle bot` больше не используется;
- перенос GUI не меняет config keys, shader math, update или сохранение этих эффектов;
- сохранённые экспериментальные слои World Visual Lab и старые частицы собраны в одной GUI-группе `~ World ~ / Legacy`; `Experimental Layers` сохраняет внутри неё собственный master Enable, потому что частицы принадлежат независимым runtime-владельцам. Новые production-слои добавлять туда запрещено.

## Производительность

- Не пересоздавать geometry/material каждый кадр.
- Rebuild делать по layout key.
- Лаборатория получает корневые `AUTO/LOCKED`, `FPS`, Copy Project JSON и `↺` из `BaseApp`; собственные header actions, performance overlay/state, clipboard/reload-state и DOM-копии запрещены.
- Каждый независимо выключаемый debug-слой регистрируется в легенде через owner `channel.isEnabled/setEnabled`. Master `D` скрывает стоимость debug, но сохраняет маску слоёв для следующего включения.
- Для массовых элементов использовать `BufferGeometry`, `Points`, `InstancedMesh` или общий shader.
- GLTF-персонажи держать малым числом; массовость делать частицами.
- Основного героя/птичку не трогать при добавлении дополнительных существ.
- Дополнительные существа живут отдельными visual blocks внутри `WorldVisualLab`.
- GLTF-creature блоки с собственным `enabled` должны включаться по своему флагу и demand-load нужные ассеты, без ожидания общей фоновой очереди.
- Если GLTF-блок заметно замедляет общий loader, переносить его на lazy-load, а не грузить вместе со всеми деревьями.
- GLTF visual blocks не должны напрямую использовать исходные материалы ассета: клонировать/создавать runtime material, чтобы GUI мог менять прозрачность без мутации source asset.
- Для прозрачных GLTF-слоев по умолчанию использовать optimized transparency: `alphaTest`, управляемый `depthWrite`, material-specific side policy, `forceSinglePass` только там, где это нужно.
- Не добавлять GUI-настройку инверсии/стороны для починки модели. Если материал сломан, фиксировать по конкретному имени материала или по asset policy.
- `MeshPhysicalMaterial`/glass режим считать диагностическим тяжелым режимом и держать за отдельным toggle; при включении допустим rebuild.
- Runtime параметры прозрачности должны применяться к уже созданным объектам, если не меняется класс материала.
- Floating creatures должны каждый кадр учитывать `WorldField.sampleHeightWorld` под текущими X/Z; высота считается от нижней точки модели относительно поверхности.
- Для Jellyfish `min_h/max_h` задают высоту нижней точки относительно surface и могут быть отрицательными для теста ниже поверхности; размер задается диапазоном `min_scale/max_scale`.
- Cloud/debug anchors не являются финальной формой объекта; финальная форма должна иметь отдельный surface/mesh/sprite layer.
- Точки можно использовать как maxima/debug, но не как единственное художественное представление слоя.
- GUI должен сохранять ссылки на вложенные config-объекты. Нормализация только in-place, без замены `config.clouds`, `config.dust`, `config.space`.
- Параметры, меняющие геометрию, обязаны сбрасывать layout key.
- Для каждого visual object/layer должен быть height band `min_h / max_h`, чтобы слой можно было тестировать рядом с землей.
- Размер visual space для новых слоев считать через chunk-window, а не через произвольный world-unit `width`.
- Каждый крупный visual layer должен иметь `inner_ch` и `fade_ch`: `inner_ch` - full-scale inner window, `fade_ch` - outer band для появления/ухода.
- Runtime config property для `inner_ch` остается `ch_size`; в GUI показывать понятный label `inner_ch`.
- `compact` применяется как множитель chunk-window, чтобы можно было держать слой компактнее внутри выбранной размерности.
- Не держать legacy `width` в `WorldVisualLabConfig`; размерность visual layers задается только chunk-window моделью.
- Layout key не должен зависеть от текущей позиции `MorphMesh`; движение должно решаться wrap/flow/sample-функцией, а не пересозданием слоя.
- В fade band объекты обязаны плавно менять scale/alpha/visibility, как деревья на границе.
- `Space.follow_flow` является общим flow-interaction флагом. Внутри слоев не добавлять отдельные `follow_flow` toggles; допустимы только strength/amount параметры.
- Облака не строить как горбатый terrain. Геометрия может быть только дешевой подложкой, форма облака должна идти из shader density/noise.
- Для Shadertoy-like облаков сначала использовать дешевый FBM/domain-warp shader. Volumetric raymarch выносить отдельным этапом после проверки производительности.
- Если слой должен двигаться постоянно, движение должно быть в shader uniforms/vertex shader. CPU update допустим только временно для привязки к `WorldField` height.
- ShaderToy snippets с ограничительной лицензией не копировать в проект. Использовать только как технический ориентир и писать собственную реализацию.
- Для Shadertoy channel-подхода использовать generated `DataTexture` или локальные ассеты с понятным provenance. Не добавлять неизвестные внешние textures.
- `uCloudNoise` и `uCloudDither` считаются частью runtime, а не asset pipeline, пока визуал не стабилизирован.
- Частицы не должны двигаться как улетающий контейнер. Fixed-count particles должны пересчитывать позицию внутри bounded visual space через функцию и wrap.
- Если слой следует за flow поля, flow применяется к координатам sample domain, а не как бесконечный translate всей группы.
- Частицы не должны быть равномерной размазней. Минимум для energy-particles: per-particle size, color, seed, energy.
- Реакция на героя считается через позицию/скорость героя, но остается визуальной: она не меняет `HeroMotion` и field physics.
- Цветовая реакция должна быть читаемой: базовая холодная палитра, теплая вспышка при `energy`.
- Близость к герою и быстрая ионизация должны быть разными сигналами. Proximity только светлит/слегка увеличивает, speed-ionization разбрасывает/поднимает/нагревает цвет.
- Размеры particle-layer должны иметь отдельные множители для base size, proximity size и ionized size.
- Production surface trees используют `TreeChunkLodRenderer` и реальные `WorldField.activeChunks`; отдельная tree chunk-сетка запрещена.
- Submitted наземных деревьев гейтится минимальным record-frustum тестом по
  `optimizationCamera` (этап 2, 2026-07-25): консервативная сфера записи
  (полудиагональ + `TREE_RECORD_FRUSTUM_SLACK_CELLS` = 3 клетки запаса —
  ревью 2.5: сфера центрирована на базовой плоскости слоя, поэтому запас
  покрывает и рельеф под чанком, и высоту кроны; 2 клеток при cell 5 высоким
  кронам не хватало), переключается только `record.group.visible`
  и счётчики `frustum_visible/culled_records` (обнуляются при
  выключении/очистке слоя вместе с runtime). Residency, retained records, fade,
  identity и planned/debug trace камеру не читают; `camera = null` показывает все
  records (лаборатории). WorldLayer-snapshot наземных деревьев публикует
  ФАКТИЧЕСКИЙ hero-driven residency-адрес кадра
  (`TreeChunkLodRenderer.getResidencyFocusView`, `focusSource:"hero"`);
  `"custom"` остаётся только честным window-center fallback-ом кадров без
  ProductionFocus. Методика проверки «камера-глазами игрока»: Hero Preview
  ON — culling считается по debug-preview камере героя, наблюдать observer-ом со
  стороны; без preview `optimizationCamera` совпадает с вью-камерой, поэтому всё
  видимое на экране закономерно submitted.
- Сам Trees-owner не импортирует concrete `WorldField`/`MorphMesh`/`WorldWind`:
  поверхность приходит через `TreesWorldContext` с neutral plane, ветер — через
  отдельный `TreesWindContext` со static-заглушкой. Concrete owners знает только
  composition bridge.
- `TreesWorldContext.authored` — узкий read-only port: authored origin, canonical
  chunk size, static height/ground-mask samplers и camera-independent revision.
  Runtime focus/window/flow, Camera и retained residency через него не публикуются.
- Опциональные island records приходят через `IslandFieldSurfaceContext`; no-record
  stub оставляет ground Trees и asset registry рабочими без concrete IslandField.
- `TreeGroundAuthoredLayout` является единственным deterministic каталогом ground
  candidates для production и authored source: hash, density, Ground Height Mask,
  species и canonical `(chunkX, chunkZ, slot, seed)` IDs общие. Production может
  передать dynamic exclusion вокруг runtime focus; authored source всегда передаёт
  `exclusion=null`, поэтому Camera/полёт не создают движущуюся дыру и не входят в
  authored revision.
- `TreeAuthoredSchematicSource` публикует один owner-channel `Trees` без Camera,
  retained records, assets или GLTF. Overview даёт не более одного стабильного
  representative glyph на sampled cell, selected page/ring — полные canonical slots
  в пределах point/candidate hard budgets. `WorldVisualLab` экспортирует source, но
  его регистрацией и presentation slot владеет Map/integration root.
- Canonical identity дерева строится из `(chunkX, chunkZ, slot, seed)`. Полёт не входит в layout key и не пересоздаёт retained records.
- Tree `count` является единым steady-state бюджетом retained identities. Во время edge fade допускается краткий ограниченный overlap outgoing/incoming records; отдельные Near/Mid/Far counts в config и Quick Control не добавляются.
- Tree зоны называются Near/Mid/Far/Preload. Радиусы считаются в клетках на одну сторону: `1/2/3 + preload 1` означают окна `3×3 / 5×5 / 7×7 / 9×9`. Provider может дать отдельные Near/Mid/Far GLTF; legacy source использует одну GLTF как совместимый fallback. Preload полностью невидим и готовит только retained identities/asset readiness; скрытые GLTF clones там не создаются. Старый объёмный cone proxy разрешён только как выключенный по умолчанию diagnostic toggle.
- При поздней готовности species GLTF модель прикрепляется к уже существующим entries и получает собственный asset fade; готовность одного вида не должна менять layout key, очищать records или перегенерировать весь лес.
- Tree asset provider не владеет чанками, density, Hero или WorldField. `Soulmine` и `SeedThree baked` являются источниками ассетов внутри единственного `TreeChunkLodRenderer`; второй streaming-runtime запрещён.
- SeedThree source по умолчанию выключен. Пока он выключен, запрещены manifest/GLB/texture fetch, parse queue и GPU-ресурсы. При выключении сначала освобождаются scene clones/pools, затем provider abort/dispose очищает свои geometry/material/texture caches.
- Все upstream-ресурсы доступны только через dev manifest и read-only dev URL без копирования в `public`. Каталог не означает preload: image/GLB загружается только по demand. Release pack создаётся отдельной явной запеканкой из выбранных видов и хранит MIT provenance.
- Morph biome фильтрует допустимую tree palette, а существующие Tree Density и Ground Height Mask определяют spatial placement. Смена biome/palette или revision включённого provider сохраняет `(chunkX, chunkZ, slot, seed)` и XZ-позицию; меняется только visual binding через asset crossfade. Явный `SeedThree Off` — lifecycle-исключение: его clones/pools освобождаются до dispose принадлежащих provider GPU-ресурсов и не могут оставаться retiring-ссылками.
- SeedThree foliage/stem wind является consumer `WorldWind.consumers.trees`; отдельный wind owner и дублирующий direction/speed config внутри Trees запрещены. При mode `off` shader получает нулевой вектор.
- Деревья остаются `surface_shell`: Y не добавляется в record identity. Opt-in Vertical LOD использует высоту render-camera над реальной sampled surface, общий Schmitt hysteresis и выбирает более дешёвый из горизонтального и вертикального tier. Полёт только по Y не входит в layout key.
- Tree fade задаётся `fade_in_s/fade_out_s/lod_crossfade_s`, пространственной каймой `fade_band_ch` (чанки у внешнего края Far, от непрерывного центра окна) и curve `linear/smoothstep/smootherstep`. Видимое присутствие = spatial edge × asset reveal: `fade_in_s` проявляет поздно готовую GLTF, а `fade_out_s` является только невидимой release grace после нулевого spatial handoff. LOD-переход выполняется grow-through: уходящая модель держит полный масштаб, пока входящая растёт. Визуальный scale вычисляется из этих progress, а не из frame-dependent hardcoded speed.
- Production-масштаб дерева — прямой: `scale × scale_soulmine|scale_seedthree` по provider вида в нативных единицах GLTF. Метрика лаборатории калибровки (`meters_per_world_unit`, `target_height_m`, метрический root) применяется только при явном `use_species_scale`; скрытых provider-исключений в runtime-масштабе и root offset нет.
- Near/Mid/Far Tree radius доступны до `40` клеток на сторону; Far нормализуется минимум в `1`, потому что окно `1×1` не имеет внешней клетки для нулевого spatial handoff. После commit `WorldField.data window` автоматически только расширяется до outer window (максимум `97×97`, чтобы вместить Far 40 + Preload 8). Автоматически уменьшать общее окно запрещено: оно может быть нужно Grass/Morph/Cloud. Heavy rebuild коалесцируется и не выполняется на каждом промежуточном значении drag.
- Большое Tree-окно не должно создавать `Group` для пустых клеток: density-empty ids кэшируются до выхода клетки из окна или layout reset, а budget-deferred ids повторно конкурируют при освобождении capacity. Частично принятый record дозаполняет детерминированные slots без смены identity. Единый `count` остаётся фактическим бюджетом деревьев независимо от радиуса.
- Удаление чанка сначала переводит record в fade-out; только после затухания GLTF clones и proxy material освобождаются.
- `clear_radius_ch` является отдельной чистой центральной зоной и не подменяет Near radius.
- Tree density вычисляется только при создании chunk record. Debug-карта вызывает тот же sampler только с частотой `DebugMapDock.update_hz` и только при `density_debug`. Пользователь управляет этим флагом стандартной кнопкой `D` TP-меню в заголовке `Density Map` или связанным `Quick Control / DBG / Tree density`; отдельный checkbox-дубль запрещён.
- Tree Ground Height Mask имеет режимы `Off / Height / Height × Density`. `Height` заменяет собственный `TreeDensityField`, Multiply перемножает оба значения. Фильтрация выполняется при создании retained record; движение окна не входит в layout key.
- Старые `ch_size/fade_ch_size/spread` читаются только как legacy storage для совместимости, но не показываются в Tree GUI/Quick Control и не управляют production renderer. `Legacy window`, `compact` и `window scale` удалены из пользовательского интерфейса.
- `lod_debug` показывает реальные Near/Mid/Far/Preload WorldField-чанки цветными ground-lines и candidate points только в 3D. `lod_map_debug` независимо показывает те же retained records на общей DebugMapDock-карте. Яркость означает текущий fade, серый candidate — waiting asset. 3D-флаг принадлежит `Chunks · Trees`, 2D-флаг — DebugMapDock и `Quick Control / DBG / Trees`; отдельная Folder `LOD Records Map` со вторым `D`/legend запрещена. Включение одного канала не меняет другой.
- Tree snapshots сохраняют record lifecycle в `presenceLinear`, но retained record
  публикуют в Map как логическое присутствие `phase=resident`, `presenceRender=1`.
  Per-entry spatial/asset presence показывает dense datum `trees_candidate_points`;
  retiring fade наземного record является release grace, а не вторым visual fade.
- `TreeChunkRepresentationAdapter` структурно удовлетворяет generic contract:
  Production — три GLTF-tier, Simplified — существующий Legacy Far Proxy,
  Schematic — camera-independent `TreeAuthoredSchematicSource` поверх общего
  `TreeGroundAuthoredLayout`. Schematic source available до production records и
  загрузки GLTF; неподключённый schematic host публикуется disabled с точной причиной.
- `Tree` хранит единственный production Enable. `Chunks · Trees` — обычная вложенная
  Folder без Enable, создаётся один раз первой внутри Tree и изначально полностью
  скрыта. Общий корневой `▦` показывает её раскрытой и повторным нажатием полностью
  скрывает без scroll/focus/flash/navigation и без второго drawer/builder. В header
  находятся `[legend][D][↺][ⓘ]`; второй `▦` и строка `↗ Чанк` внутри запрещены.
  Локальная и центральная проекции монтируют тот же
  `ChunkLayerControl`, а Quick `count` ведёт к его canonical binding. Root Tree не
  дублирует count, chunk D, legend или Representation monitors. Header Reset
  `Chunks · Trees` включает показанный `vertical_lod`, а не оставляет его вне
  сброса spatial-настроек.
- Нижний `TRE` Quick Control меняет тот же `WorldVisualLab.trees` config через `SunFlyFeatureRegistry` и показывает Ground mask, Count, Scale и один opt-in `Trees on Islands`. Island density/cap, LOD/fade и spatial debug остаются в canonical Trees/Chunks GUI; runtime-статистика в Quick Panel не дублируется.

## Trees on IslandField

- `trees.island_surface` является opt-in adapter внутри единственного владельца
  `WorldVisualLab / Trees`. Он не создаёт вторую tree-grid, provider, density map,
  material registry или wind owner.
- Источником XYZ residency, active-camera frustum, Near/Mid/Far, preload и
  `renderFade/renderScale/lodProgress` являются только production records
  `IslandField`. Видимость или материал MorphMesh не участвуют.
- Корни семплируются на аналитическом верху shell. Опциональная плотность читает
  тот же `TreeDensityField` в canonical layout coordinates; Ground Height Mask
  наземной поверхности к островам не применяется.
- Постоянные island-tree roots имеют отдельный малый `max_instances` cap.
  Приоритет идёт camera-visible Near → Mid → Far; preload запрашивает species
  asset, но не создаёт hidden clone. LOD/asset crossfade временно держит не более
  двух GLTF на root, поэтому transient ceiling submitted clones равен
  `2 × max_instances`; `instances`, `submitted` и `transitions` считаются
  отдельно. Общие модели, PBR materials и `WorldWind` uniforms переиспользуются.
- При `island_surface.enabled=false`, выключенном master Trees либо dispose все
  island records, clones и локальный pool освобождаются немедленно. Наземный
  `TreeChunkLodRenderer` и общий Asset Registry при этом не пересобираются.
- Individual tree colliders и authored biome/object editor в этот adapter не
  входят. Непроходимость острова обеспечивает закрытое analytic solid field
  IslandField; отдельная collision-grid деревьев запрещена без измеренной нужды.

## GUI

- Следовать `packages/tp-menu/RULES.ru.md` и `packages/tp-menu/docs/GUI_META_RULES.ru.md`.
- Новые группы получают локальный `Info`.
- Debug-preview обновляется только когда слой включен.
- `~ World ~` показывает владельцев в порядке `World Scale`, `Map`, `SkyBox`, `CloudField`, `Layer`, `Content`, `World Shadows`, затем `Legacy`.
- `Layer` содержит владельцев в порядке `0.1 MorphMesh`, `0.2 Wind`, `0.3 Island`; `Content` содержит `Object`, `Tree`, `Grass` и не создаёт вторых config-владельцев.
- `WorldVisualLab` живёт в `~ World ~ / Legacy / Experimental Layers`, старые частицы — рядом в общем `Legacy`, а production `Tree` монтируется в `~ World ~ / Content / Tree`.
- Пространственные/heavy параметры будущих production-слоёв объявляются общим `ChunkLayerControl` поверх config/apply владельца. Полный builder монтируется локально в визуальной группе и центрально в `Chunks`, а Quick получает только компактные поля; отдельный синхронный config-дубликат запрещён.
- Цвет заголовка обозначает владельца слоя. Зелёный/жёлтый/красный зарезервированы внутри карт и LOD-контролов для Near/Mid/Far.
- `Field Debug` остаётся диагностическим consumer-ом `WorldField`; production-слои не читают его debug geometry или его локальные window/resolution параметры.

## Ручные проверки

- Просить пользователя проверять только после законченного визуального среза.
- Для текущего этапа уже использована проверка 1.
- Следующую проверку просить после realtime/height/space правок или после первого character registry, если cloud surface собирается без ошибок.

## Общие правила визуальных слоёв (2026-07)

`WorldField` остаётся единственным источником chunk-space, высоты и движения мира.
Visual-слои не создают поверх него второй streaming-runtime: постоянные carrier-
сетки отсеиваются фактической камерой, а world-объекты используют существующие
чанки `WorldField`. Rebuild разрешён только по layout key, а не от полёта.
