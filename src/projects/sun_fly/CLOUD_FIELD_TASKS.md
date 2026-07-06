# Cloud Field Tasks

## Активный этап: первый runtime-слой туч

- [x] Добавить отдельный `CloudField` как world-data слой поверх общего `WorldField`.
- [x] Не смешивать `CloudField` с `CloudSkyBox`:
  - `CloudSkyBox` остаётся дальним фоном;
  - `CloudField` является gameplay-carrier для будущих проходимых облаков, планет и гравитационных колодцев.
- [x] Добавить procedural density-map в field-space:
  - `R` preview-канала показывает terrain-height;
  - `G` показывает cloud density;
  - `B` показывает edge/boundary weight;
  - `A` пока непрозрачный служебный канал.
- [x] Добавить screen-preview в левом нижнем углу:
  - preview показывает ту же карту, которую использует `CloudField`;
  - красный маркер показывает позицию героя в field-space;
  - preview выключается вместе с `CloudField`.
- [x] Добавить первый визуальный mesh:
  - chunked `InstancedMesh` замкнутых ellipsoid blobs;
  - позиции и цвета берутся из той же density-map;
  - слой сдвигается через `WorldField.getFieldShiftWorld()`.
- [x] Добавить GUI `Cloud field`:
  - `enabled / mesh / preview`;
  - `Map`: `frequency / octaves / coverage / softness / seed`;
  - `Render`: `chunk_window / chunk_res / altitude / height / radius / opacity / colors`;
  - `Debug`: `map_res / preview_size`.
- [x] Убрать постоянную CPU-перерисовку preview:
  - source-картинка preview кэшируется по `CloudFieldMap.state_key`;
  - каждый frame рисуется готовая карта и маркер, без прохода по всем пикселям;
  - `Debug` показывает `map_builds / mesh_builds / preview_builds / preview_draws`.
- [x] Убрать видимый chunk-snap на карте и cloud mesh:
  - source-карта строится с padding-чанком вокруг видимого окна;
  - pixel-grid выравнивается по `samples_per_chunk`, чтобы соседние окна совпадали по старым данным;
  - preview показывает viewport вокруг героя, а не snapped source целиком;
  - cloud mesh использует глобальный hash от field-cell, а не локальные `ix / iz` окна.
- [x] Добавить первый визуальный контроль формы cloud mesh:
  - `wireframe` для проверки instanced spheres;
  - `center_window / center_res` как локальное качество рядом с героем;
  - `outer_res` как плотность внешних чанков;
  - `edge_fade` как мягкое появление/исчезновение у границы окна;
  - `lobes / lobe_spread / lobe_jitter` как аморфная туча из нескольких lobes.
- [x] Добавить экспериментальный `Cluster mesh` отдельно от debug blobs:
  - `debug blobs` остаются старым instanced carrier-отображением;
  - `Cluster mesh` ищет связные области в density-map;
  - найденные точки схлопываются в несколько low-poly proxy-мешей внутри одного `BufferGeometry`;
  - `cluster_wireframe` показывает реальную простоту merged proxy;
  - `cluster_n / cluster_v` показывают количество кластеров и вершин.
- [x] Поставить `Cluster mesh` на паузу перед следующим проходом:
  - текущий proxy визуально даёт стыки, несоответствия и моргание прозрачных оболочек;
  - `cluster_enabled` принудительно нормализуется в `false`;
  - код оставлен как экспериментальная заготовка, но активная сцена возвращена к стабильной карте/preview/debug blobs.
- [x] Проверить production-сборку после первого прохода.

## Этап: мягкий визуальный слой (2026-07-06)

- [x] Найдена причина мигания на краях и при смене chunk-center:
  - edge fade blobs запекался в instance-матрицы относительно snapped chunk-center, поэтому при смене центрального чанка fade-полоса скачком сдвигалась на целый chunk;
  - fade доходил до края окна `viewHalf`, а контент с передней стороны гарантирован только до `viewHalf - 0.5 chunk` от героя, поэтому новые ряды входили с fade > 0.
- [x] Edge fade переведён на shader:
  - blobs: `onBeforeCompile` у `MeshBasicMaterial`, scale инстанса гасится по `1 - smoothstep(fade_inner, fade_outer, dist)` от непрерывной field-позиции героя (`uFadeCenter` обновляется каждый кадр);
  - `fade_outer = viewHalf - 0.5 * chunk`, поэтому новые blobs всегда входят из нуля;
  - из mesh-key убраны `edge_fade_chunks / opacity / wireframe` (runtime-параметры), rebuild остаётся только на смену chunk-center и geometry-параметров.
- [x] Добавлен `Soft layer` как основной визуальный путь вместо debug blobs:
  - стопка квадов (`soft_layers`) внутри `altitude ± height/2`, geometry пересобирается только при смене layers/chunk_window (`soft_builds`);
  - макро-форма читается из той же field-space `CloudFieldMap` DataTexture (канал G), деталь — собственный value-noise FBM + domain warp во fragment (без копирования Shadertoy source);
  - deталь дрейфует через `soft_drift`, макро-облако прибито к field-space и едет через `WorldField.getFieldShiftWorld()`;
  - подсветка — дешёвая разница density к солнечной стороне карты (`soft_light`, цвета `color_low/mid/high`);
  - тот же continuous edge fade, что и у blobs.
- [x] `debug blobs` по умолчанию выключены (`mesh_enabled: false` в defaults), но остаются доступным debug-путём; cluster mesh не тронут и остаётся paused.
- [x] GUI: папка `Soft layer` (`enabled/layers/detail/warp/drift/light/opacity`) с локальным `ⓘ` и монитором `soft_builds`; `soft_builds` добавлен и в `Debug`; обновлены описания `edge_fade`, root info и debug counters в `CloudFieldGuiMeta`.

## Этап: chunked volumetric cloud mesh (2026-07-06)

- [x] Направление уточнено: основной результат — объёмное облако в мире, а не flat plane/backdrop.
  - `Soft layer` понижен до optional shader-пасса (`soft_enabled: false` по умолчанию, рисуется после volume);
  - `debug blobs` остаются carrier/debug-режимом;
  - основной слой — новый `Volume mesh` (`volume_enabled: true` по умолчанию).
- [x] Добавлен `CloudFieldVolumeMesh` (`Components/CloudField/CloudFieldVolumeMesh.ts`):
  - chunked `InstancedMesh` lobes по тому же carrier-обходу, что и debug blobs: та же `sampleCloudField2D` density, тот же hash от глобальной field-cell, то же chunk-window/center-window;
  - объём по Y: lobes живут в `altitude ± height`, вертикальный масштаб от `vertical_scale` и density; герой пролетает сквозь облако между lobes;
  - аморфная форма: vertex FBM-displacement (`volume_puff`) + fragment rim/noise soft edge (`volume_edge_soft`, `volume_noise`) — собственный 3D value-noise, без Shadertoy source и без текстур;
  - rebuild геометрии только при смене chunk-center/layout/config (state key); per-frame — только uniforms: time, hero field pos, fade center, colors;
  - edge fade — continuous от field-позиции героя (те же fade-параметры, что у blobs): lobe схлопывается в центр у границы окна, без flicker при смене chunk-center.
- [x] Hero interaction visual (без gameplay-физики):
  - uniforms `uHero` (field x/z + local y), `uHeroRadius`, `uHeroWake`;
  - в радиусе героя вершины отжимаются наружу (displacement) и alpha локально разрежается (thinning/дырка);
  - пересборки mesh при этом нет.
- [x] Debug/GUI:
  - папка `Volume mesh`: `enabled/segments/puff/noise/edge_soft/opacity/light` + `hero_radius/hero_wake` за separator;
  - в локальном `ⓘ` monitors: `volume_builds / volume_vertices / volume_chunks / volume_n`; они же добавлены в `Debug`;
  - `visible_n` теперь показывает сумму видимых инстансов включённых carrier-слоёв (volume + blobs);
  - описания в GuiMeta явно разделяют роли: volume mesh = основной объём, soft layer = optional softness, debug blobs = проверка carrier points;
  - preview продолжает показывать ту же field-space density-map, которую читает volume mesh.

## Этап: field_mesh — цельный cloud volume + sky ownership (2026-07-06)

- [x] Sky ownership: `CloudField` — активный игровой слой неба.
  - `CloudSkyBox` помечен `Cloud sky (legacy)`, default off (как и был);
  - `WorldVisualLab -> Cloud anchors (legacy)`, default off (`clouds.enabled === true` в normalize);
  - в root-`ⓘ` CloudField добавлен пункт `legacy sky` о том, что legacy-слои не включаются вместе с volume mesh вне debug.
- [x] `volume_mode: "field_mesh" | "debug_lobes"`, default `field_mesh`:
  - `field_mesh` — цельная 2.5D cloud shell по chunk-window: верхний и нижний grid-листы, толщина/форма из той же `sampleCloudField2D` density; на нулевой density листы смыкаются, край закрыт без skirt;
  - geometry хранит field-x/z + baked `aDensity/aVariation/aSurface/aSheet`; вся форма по Y (altitude/height/profile/follow/puff/wake) считается в vertex shader из uniforms — эти параметры крутятся без rebuild;
  - rebuild только при смене chunk-center/res/map-key (`volume_builds` не растёт каждый кадр);
  - `debug_lobes` — прежний instanced sphere-режим, оставлен для отладки carrier-а.
- [x] Shader в духе Protean Clouds (референс nimitz, CC BY-NC-SA — только идеи, код свой, без fullscreen raymarch):
  - domain-warped 2D FBM detail поверх macro density из карты;
  - density-gradient lighting: разница density к солнечной стороне карты + top/bottom sheet shading;
  - color ramp `color_low/mid/high` + atmosphere/fog tint (`volume_fog`, цвет из `backColor`) к дальней границе окна;
  - медленный drift детали, macro прибит к field-space.
- [x] Performance budget:
  - `volume_quality: low | medium | high` — только shader-циклы: 2/3/4 октавы FBM, gradient light sample с medium;
  - default-слои: volume on, soft off, blobs off, legacy off — один полупрозрачный shell (2 листа, ~2k верт при window 3/res 10) вместо сотен сфер, overdraw резко ниже.
- [x] Hero wake без магии:
  - радиус = габарит модели героя (`Hero.getCloudInteractionRadius()` -> `HeroModel.getBoundingRadius()`, лениво по scale) * `hero_radius_k`; `hero_radius` остался fallback;
  - радиус передаётся из `Sun-FlayApp` третьим аргументом `cloudField.update(...)`;
  - `bounds_debug` показывает границы окна объёма и оранжевую wireframe-сферу wake; live `wake_r` в `ⓘ`.
- [x] Debug volume mesh: `volume_wireframe` (реально показывает сетку field_mesh/lobes), `volume_solid_debug` (непрозрачный рендер + depthWrite), `volume_bounds_debug`; monitors `volume_builds / volume_vertices / volume_triangles / volume_chunks / volume_n` в `ⓘ` и `Debug`.

## Что важно для следующих этапов

- `CloudField` не должен создавать отдельную систему движения мира.
- Все координаты карты живут в field-space и должны подчиняться `WorldField.fieldOffset / speed / phase`.
- Mesh тучи не является физическим collider-ом.
- Физика должна подключаться через будущий `sampleCloudField(posWorld)` / `CloudFieldResponse`, а не через raycast по облачному mesh.
- Preview/debug не должен пересобирать пиксели каждый кадр. Если проседает FPS, первым делом смотреть счётчики `map_builds`, `mesh_builds`, `preview_builds`.
- Визуальный слой может пересобирать source-окно чанками, но экранный viewport и mesh не должны прыгать при смене chunk-center.
- Внешняя граница cloud carrier-а не должна читаться как место генерации. Новые blobs обязаны входить через `edge_fade`, а форма тучи должна собираться кластером lobes.
- `Cluster mesh` является экспериментальным visual proxy. Физика поля должна продолжать читать density-field, а не геометрию proxy-меша.
- Следующий визуальный проход лучше начинать не с transparent merged shells, а с более простого proxy + shader soft-edge/noise, чтобы не ловить sorting seams.

## Следующий этап после визуальной проверки

- [ ] Сделать явный `sampleCloudField(posWorld)`:
  - `density`;
  - `edge_w`;
  - `inside_w`;
  - `normal / gradient`;
  - `gravity_v`;
  - `flow_v`.
- [ ] Подключить `CloudFieldResponse` к `HeroMotion` как мягкое проходимое поле:
  - `boundary_k = 0`;
  - `pass_through = 1`;
  - `gravity_well_k`;
  - `tangent_boost_k`;
  - `drag_k`.
- [ ] Добавить debug-вектора для cloud response:
  - направление к границе/центру;
  - касательное ускорение;
  - итоговый force vector.
