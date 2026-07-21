# World Visual Lab Progress

Этот файл нужен как постоянная точка восстановления контекста по большой задаче визуального тестового слоя.
Если чат потеряется, продолжать нужно отсюда и из `WORLD_VISUAL_LAB_RULES.md`.

## Цель

- [ ] Сделать отдельную включаемую тестовую группу для визуальных гипотез мира.
- [ ] Не ломать текущую работу камеры, героя и физики поверхности.
- [ ] Использовать существующий `WorldField` как источник пространства, высоты, чанков и общего движения.
- [ ] Подготовить основу для облаков, звезд, пуха, медуз/рыб/кита, новых деревьев и будущих field-surface слоев.
- [ ] Держать настройки каждого слоя отдельно и сохранять их через `options`.

## Правила работы

- [x] Работать в отдельной зоне `Components/WorldVisualLab`.
- [x] Основная физика героя пока не должна читать новые визуальные слои.
- [x] Визуальные слои должны выключаться общим `enabled`.
- [x] Rebuild делать только при изменении layout/config key, не каждый кадр.
- [x] Проверки у пользователя просить редко: целевой лимит 2-3 ручные проверки на большой этап.

## Сделано

- [x] Изучена текущая архитектура `sun_fly`.
- [x] Подтверждено, что `WorldField` уже общий слой для земли, травы, частиц, деревьев, героя и debug.
- [x] Подтверждено, что деревья сейчас живут в `Threes`, а дополнительные ассеты есть в `public/assets/sun_fly/three` и `three_yf`.
- [x] Подтверждено, что `Particle` и `Grass` уже читают shared uniforms поля.
- [x] Создан базовый `WorldVisualLab`.
- [x] Подключен `WorldVisualLab` в `Sun-FlayApp`.
- [x] Добавлен первый visual debug-прототип.
- [x] Добавлены `WorldVisualLabConfig.ts` и `WorldVisualLabGuiMeta.ts` по правилу `Config + GuiMeta`.
- [x] Первый срез проверен через `npm run build`: webpack compiled successfully.
- [x] Первый ручной тест пройден: GUI работает, cloud anchors / float dust видны и регулируются.
- [x] Добавлена видимая cloud surface, чтобы облака читались как форма, а не только точки.
- [x] Cloud anchors и float dust получили мягкую point texture.
- [x] Второй срез проверен через `npm run build`: webpack compiled successfully.
- [x] Исправлено realtime-применение GUI: нормализация больше не заменяет вложенные объекты конфига.
- [x] Проверена отдельная размерность visual space; позже заменена на chunk-window модель.
- [x] Для cloud/dust добавлены диапазоны высоты `min_h / max_h`.
- [x] Cloud surface получила alpha patches через shader, чтобы не выглядеть одной сплошной простыней.
- [x] Третий технический срез проверен через `npm run build`: webpack compiled successfully.
- [x] Cloud surface переведена на fragment-shader FBM/noise вместо горбатой геометрии.
- [x] Добавлены cloud shader настройки: `noise_s`, `speed`, `cover`, `soft`, `detail`, `warp`.
- [x] Float dust получил shader-дрифт и более заметное движение в пределах visual space.
- [x] Shadertoy `XslGRr` использован как визуальный ориентир; код реализован своим упрощенным FBM-шейдером без копирования shader source.
- [x] Четвертый технический срез проверен через `npm run build`: webpack compiled successfully.
- [x] Найдены локальные noise ассеты: `public/assets/cloud-noise.png`, `color-noise.png`, `noise.png`.
- [x] Добавлены generated texture channels для clouds: `uCloudNoise` и `uCloudDither`.
- [x] Cloud shader переведен на texture-channel 3D noise, pseudo-volume layers, dither, light/shadow derivative.
- [x] Добавлены настройки `steps`, `light`, `shadow`, `edge`.
- [x] Пятый технический срез проверен через `npm run build`: webpack compiled successfully.
- [x] Float dust переведен на fixed-count wrapped sampling: частицы больше не улетают группой за край visual space.
- [x] Float dust переведен на индивидуальные shader-particles: разные размеры, цвета, энергия, подъем и реакция на героя.
- [x] `WorldVisualLab` получает позицию и скорость героя из `Sun-FlayApp`.
- [x] Энергетический срез проверен через `npm run build`: webpack compiled successfully.
- [x] Реакция dust разделена на proximity-light и speed-ionization.
- [x] Добавлены отдельные размеры `near_sz` и `ion_sz`.
- [x] Proximity/ionization срез проверен через `npm run build`: webpack compiled successfully.
- [x] Проверены GLTF-ссылки деревьев и медуз: missing texture refs не найдены.
- [x] Деревья получили outer fade band: полный scale внутри `ch_size`, плавный scale 0..1 в `fade_ch`.
- [x] Добавлены `Threes -> fade_ch` и `Threes -> root_y`.
- [x] Добавлены медузы как отдельный выключенный visual block `World Visual Lab -> Jellyfish`.
- [x] Подключены `purple_jellyfish` и `moon_jellyfish`; анимации обнаружены и запускаются циклично.
- [x] Tree/Jellyfish срез проверен через `npm run build`: webpack compiled successfully.
- [x] Cloud/Dust/Jellyfish получили независимые chunk-window настройки размерности.
- [x] `Space.follow_flow` оставлен общим флагом flow-interaction для всех visual layers.
- [x] Замедлены дефолтные `clouds.speed`, `dust.drift`, `jellyfish.speed/bob/flow` и поворот медуз.
- [x] Срез независимых размерностей проверен через `npm run build`: webpack compiled successfully.
- [x] Медузы получили отдельный material pass: optimized transparency по умолчанию и `physical_glass` для тяжелой проверки стекла.
- [x] Добавлены realtime-настройки `opacity`, `alpha`, `depth_w`, `glass` для Jellyfish.
- [x] Проверены материалы Purple/Moon Jellyfish и добавлен фикс по конкретным именам материалов без настройки инверсии.
- [x] Медузы теперь пересчитывают высоту от текущей земли каждый кадр и не должны проходить сквозь поверхность.
- [x] Cloud/Dust/Jellyfish переведены на общую chunk-window модель: `ch_size` + `fade_ch`.
- [x] Внешняя fade-граница теперь скейлит/гасит тучи, dust particles и медуз как деревья на краю мира.
- [x] Cloud/Dust/Jellyfish больше не должны пересоздавать layout только из-за движения `MorphMesh`.
- [x] Удалены legacy `width` настройки из `WorldVisualLabConfig` и GUI; размерность осталась только через chunk-window.
- [x] Добавлен первый срез `Trees -> Scale calibration lab`: единый физический `m / unit`, эталонные ячейки, model bounds, подписи, выбранное дерево с соседями и сетка уже откалиброванных видов.
- [x] Добавлен каталог 10 локальных tree GLTF с измеренной native height и сохранёнными per-species настройками `height`, `individual`, `gen min/max`, `root`, `enabled`, `calibrated`.
- [x] Соседние tree assets загружаются последовательно с приоритетом выбранного вида; ещё не загруженные виды сразу показывают эталонную loading-ячейку.
- [x] Runtime получил optional `species scale`, выключенный по умолчанию для обратной совместимости старых пресетов.
- [x] Исправлен independent animation root у tree clones и сохранён `speciesId`, чтобы общий scale больше не стирал калибровку вида.

## Последняя реализация

Дата: 2026-07-21

- Tree scale slice (по запросу пользователя «банальный прямой скейл»):
  - production-масштаб стал прямым: `scale × scale_soulmine` (нативные юниты GLTF) и `scale × scale_seedthree` (модели в метрах, дефолт 0.3);
  - скрытое деление SeedThree на `meters_per_world_unit` (давало ×10) и seedthree-исключение метрического root offset удалены из `resolveTreeRuntimeScale`/`_resolveRootOffset`; метрика калибровки работает только при явном `species scale`;
  - добавлена пространственная кайма `fade_band_ch` (чанки у внешнего края Far, от непрерывного центра окна `-flowOffset`): присутствие = временной fade × кайма, край больше не хлопает при входе/выходе чанков;
  - LOD-crossfade переведён на grow-through: уходящая модель держит полный масштаб, пока входящая растёт (раньше обе скейлились одновременно — «пинч» читался как моргание);
  - чанки, оставшиеся пустыми из-за исчерпанного бюджета `count`, пересеиваются при освобождении бюджета (сброс `_emptyRecordIds`), лес больше не скапливается позади полёта;
  - GUI: `scale soulmine`/`scale seedthree` в Tree, `Edge Band, chunks` в Edge Transition (локально и в `Chunks`), help в GuiMeta.

## Текущий план

- [x] Первый срез: базовая группа `WorldVisualLab`, GUI, cloud anchors и float dust.
- [x] Второй срез: псевдо-поверхность облаков с noise/maxima и debug anchors.
- [x] Третий срез: дополнительные floating creatures без изменения героя; подключены медузы.
- [x] Четвертый срез: первый tree fade/root pass и material pass для медуз.
- [ ] Пятый срез: высотный переход atmosphere/space/stars без влияния на физику.
- [x] Tree calibration slice: comparison grid и per-species physical scale presets.
- [x] Tree distribution slice: deterministic `WorldField` chunk records, единый count budget, clear radius и CPU density sampler с live-regeneration по layout key.
- [x] Tree LOD runtime slice: окна 3×3/5×5/7×7/9×9, retained records, невидимый Preload, time-based fade-out вышедших чанков, настоящая статичная GLTF в Mid/Far, optional legacy proxy, 2D map debug и 3D ground chunk/candidate debug, независимый от загрузки GLTF.
- [x] Tree edge appearance slice: удалена видимая preload-заглушка; поздняя загрузка вида больше не пересобирает лес, а прикрепляется к стабильной identity с asset fade; curve и времена появления/ухода/LOD доступны только в canonical GUI, а Quick TRE ведёт к нему.
- [x] Island Trees slice: opt-in adapter использует XYZ records/fade/frustum IslandField, общий Tree Density/GLTF/PBR/WorldWind и отдельный bounded root budget без второй grid/provider системы; Quick TRE содержит только Enable и переход в canonical Island Surface GUI.
- [x] Tree distance slice: Near/Mid/Far расширены до радиуса 40, WorldField data window — до 97×97 с texture-budget guard; пустые Tree cells больше не создают тысячи пустых Groups, а runtime-статистика удалена из компактного TRE Quick Panel.
- [ ] Tree asset LOD slice: заменить статичный full-geometry Mid fallback на отдельные упрощённые GLTF/SeedThree LOD1/LOD2 assets и художественные impostor textures.

## Ручные проверки

- [x] Проверка 1: группа появляется в GUI, включается/выключается, проект продолжает работать.
- [ ] Проверка 2: realtime GUI работает для `inner_ch`, `fade_ch`, `min_h`, `max_h`, `compact`, `surface`, `surf_op`, `noise_s`, `cover`, `soft`, `detail`, `warp`, `steps`, `light`, `shadow`, `edge`.
- [ ] Проверка 3: `Threes -> fade_ch/root_y` работает плавно; `World Visual Lab -> Jellyfish` включается, скейлится на границе `fade_ch`, `opacity/alpha/depth_w/glass` меняют вид без сильного мигания, а медузы остаются над землей.

## Последняя реализация

Дата: 2026-07-17

- Island ecosystem:
  - Trees получили отдельный opt-in `island_surface`, аналитические roots на верхней shell и Near/Mid/Far placement из IslandField;
  - Preload только подготавливает species assets; выключение освобождает records/clones/pool, не перестраивая наземный лес;
  - canonical GUI содержит density/cap и lazy runtime monitors; Quick TRE только включает consumer и ведёт к владельцу настроек;
  - `max_instances` ограничивает постоянные roots, а LOD/asset crossfade имеет явный transient ceiling 2×.
- Ручная проверка ещё требуется: отсутствие pop на Far→Preload, поздняя замена asset, alignment с движущимся IslandField и освобождение при Off.

## Предыдущая реализация

Дата: 2026-07-06

- Cloud surface / стабильность:
  - noise-паттерн cloud surface больше не сэмплится от локальных координат окна: во fragment добавлен `uFlowOffset` из `WorldField.getFieldShiftWorld()`, паттерн прибит к field-space и едет вместе с миром (окно движется через облако, а не облако «генерируется» на краях);
  - cloud surface стала плоской shader-подложкой на центре `min_h/max_h`: убран горбатый terrain-вид и per-frame пересборка высот всей сетки (`sampleHeightWorld` + `computeBoundingSphere` на каждый кадр);
  - debug-anchors по-прежнему следуют за surface каждый кадр, но без `computeBoundingSphere` (у Points выставлен `frustumCulled = false`);
  - dust тоже избавлен от per-frame `computeBoundingSphere`.
- Роли слоёв:
  - основным слоем неба выбран `CloudField` (`Cloud field -> Soft layer`): это gameplay-carrier по MOVEMENT_RULES 4.1, его карта живёт в field-space и её же показывает честный preview;
  - clouds в World Visual Lab остаются экспериментальной подложкой для гипотез.
- Проверка:
  - `npm run build` прошёл успешно.

## Более ранняя реализация

Дата: 2026-04-29

- Chunk-window / fade:
  - `Cloud anchors`, `Float dust`, `Jellyfish` получили общую модель размерности: `inner_ch` = внутренняя зона полного размера, `fade_ch` = внешняя chunk-граница появления/ухода;
  - legacy `width` удален из config/defaults/normalize/runtime;
  - `compact` сжимает слой внутри выбранного chunk-окна;
  - layout key больше не зависит от `morphMesh.position`, чтобы слои не пересоздавались при полете;
  - cloud anchors получают edge-fade через vertex color;
  - cloud surface получает `uInnerWidth` и shader-fade по внешней границе;
  - dust получил `aWindowFade`: в fade-зоне меняются alpha и point size;
  - jellyfish сохраняет `baseScale` и каждый кадр ставит scale по fade-зоне, как у деревьев.
- Земля / movement:
  - cloud heights теперь пересчитываются от `WorldField.sampleHeightWorld` при движении;
  - dust и jellyfish уже пересчитывают surface height каждый кадр;
  - flow/wrap применяются внутри outer chunk-window, а не через бесконечное смещение контейнера.
- Проверка:
  - `tsc --noEmit | rg 'WorldVisualLab|WorldVisualLabConfig|WorldVisualLabGuiMeta|Threes|Three.ts|AssetLoader_sf|Sun-FlayApp'` не нашел ошибок в нашем срезе.
  - `npm run build` прошел успешно.
  - grep по legacy world-unit настройкам размерности не нашел оставшихся config/GUI ссылок.
  - `_dropLegacyConfigKeys()` удаляет старые сохраненные поля из `options` при следующем сохранении World Visual Lab.

## Предыдущая реализация

Дата: 2026-04-29

- Медузы / материалы:
  - Purple Jellyfish: `JF_skin_out`, `JF_skin_in` прозрачные с alpha diffuse; `JF_heart` RGB без alpha;
  - Moon Jellyfish: `JF_skin_in`, `JF_skin_out`, `JF_skin_arms`, `JF_skin_tentacles` прозрачные; bump texture была подключена как normal map;
  - для `JF_skin_*` отключаются PBR/normal maps, которые давали ломаный свет и вид вывернутой поверхности;
  - side больше не является настройкой: `skin_out` = front, `skin_in` = back, `arms/tentacles` = double with single-pass;
  - renderOrder выставляется по материалу: inner -> heart -> arms/tentacles -> outer;
  - `JF_heart` сделан мягче через opacity scale, но без попытки трактовать его как alpha texture;
  - `physical_glass` сохранен как тяжелый диагностический режим, но он тоже использует material policy.
- Медузы / земля:
  - при создании считается нижняя точка модели после scale;
  - `min_h/max_h` теперь воспринимаются как высота нижней точки медузы над sampled surface;
  - каждый кадр медуза заново sample-ит `WorldField` под текущими X/Z и clamp-ится выше земли.
- GUI:
  - `Jellyfish -> opacity`;
  - `Jellyfish -> alpha`;
  - `Jellyfish -> depth_w`;
  - `Jellyfish -> glass`.
- Проверка:
  - `tsc --noEmit | rg 'WorldVisualLab|Threes|Three.ts|AssetLoader_sf|Sun-FlayApp'` не нашел ошибок в нашем срезе.
  - `npm run build` прошел успешно.

## Предыдущая реализация

Дата: 2026-04-29

- Размерности:
  - этот старый world-unit подход удален текущим срезом;
  - debug bounds учитывает максимальную ширину и высоту включенных chunk-window слоев.
- Flow:
  - `Space.follow_flow` остается единым переключателем flow-interaction;
  - flow-вектор теперь берется один раз за кадр и передается слоям из `WorldVisualLab.update`;
  - отдельных `follow_flow` toggles в группах нет;
  - у медуз `flow` остается только силой реакции, а не отдельным включателем.
- Скорости:
  - дефолтный `dust.drift` снижен, чтобы dust не переориентировался слишком быстро;
  - дефолтные `jellyfish.speed`, `bob`, `flow` снижены;
  - постоянный поворот GLTF-медуз замедлен.
- Проверка:
  - `tsc --noEmit | rg 'WorldVisualLab|Sun-FlayApp'` не нашел ошибок в нашем срезе;
  - `npm run build` прошел успешно.

## Предыдущая реализация

Дата: 2026-04-29

- Деревья:
  - старый edge-scale учитывал в основном X и мог неправильно вести себя при полете по Z/диагонали;
  - теперь fade считается по X/Z от края outer window;
  - `ch_size` задает full-scale область;
  - `fade_ch` добавляет outer band, где scale плавно идет 0..1;
  - `scale` и `root_y` применяются на update.
- Ассеты:
  - проверены `VEGETATION_TREE`, дополнительные `three`, `three_yf`, Purple/Moon Jellyfish;
  - missing texture refs не найдены;
  - у Purple Jellyfish есть `move_1..move_4`;
  - у Moon Jellyfish есть `move_1..move_3`, `spin_1`, `spin_2`.
- Медузы:
  - добавлены в `AssetLoader_sf.creature_map`;
  - добавлен блок `World Visual Lab -> Jellyfish`;
  - настройки: `enabled`, `purple`, `moon`, `count`, `min_h/max_h`, `spread`, `scale`, `speed`, `bob`, `flow`;
  - текущий герой/птичка не затрагиваются.
- Риск:
  - `npm run build` прошел успешно, но занял около 98 секунд после добавления GLTF медуз;
  - если runtime загрузка станет тяжелой, следующий шаг - lazy-load медуз отдельно от общего `AssetLoader_sf.load`.

## Предыдущая реализация

Дата: 2026-04-29

- Реакция частиц разделена на два режима:
  - `near` - если герой рядом, частицы становятся светлее и чуть крупнее, но не разлетаются;
  - `ion` - если герой быстро влетает в радиус, частицы меняют цвет, разлетаются и поднимаются.
- Добавлены параметры:
  - `near_l` - сила холодной подсветки рядом;
  - `near_sz` - увеличение размера только от близости;
  - `ion_sz` - увеличение размера от ионизации.
- `react`, `burst`, `rise` теперь работают от speed-ionization, а не от простой близости.

## Предыдущая реализация

Дата: 2026-04-29

- Float dust стал energy-particle слоем:
  - per-particle `aSeed`, `aSize`, `aEnergy`, `aColor`;
  - индивидуальная цветовая палитра;
  - теплые вспышки при реакции;
  - подъем вверх через `rise`;
  - отталкивание от героя через `react_radius`, `react_strength`, `burst_strength`;
  - реакция усиливается от скорости героя.
- Добавлены GUI параметры:
  - `react_r`;
  - `react`;
  - `burst`;
  - `rise`;
  - `color`.
- `Sun-FlayApp` передает в `WorldVisualLab.update(...)` позицию героя и `getSkyMotionVelocity()`.
- Частицы остаются fixed-count и wrapped внутри текущего visual window.

## Wrapped particles реализация

Дата: 2026-04-29

- Исправлено поведение частиц:
  - `Float dust` больше не двигается как улетающая группа;
  - количество частиц остается фиксированным;
  - позиции пересчитываются каждый кадр внутри текущего visual window;
  - flow поля применяется через wrap в пределах visual volume;
  - частицы не должны пропадать за краем, а возвращаются в пространство.

## Realtime/space реализация

Дата: 2026-04-29

- Исправлено realtime-применение:
  - `saveConfig()` теперь нормализует config in-place;
  - GUI больше не теряет ссылки на `space`, `clouds`, `dust`;
  - параметры геометрии помечают layout dirty и перестраивают слой.
- Добавлен `Space`:
  - `width` - размер visual lab в world units, отдельно от chunk window;
  - `follow_flow` - мягкая привязка visual layers к движению поля.
- Cloud layer:
  - `height / height_var` заменены на `min_h / max_h`;
  - `surface` теперь перестраивается при переключении;
  - cloud surface использует vertex alpha patches через shader.
- Float dust:
  - `min_h / max_h`;
  - `spread` внутри общего visual space.
- Cloud shader:
  - форма теперь считается во fragment shader через value-noise FBM, domain warp, cover и softness;
  - геометрия остается легкой подложкой, а не главным источником формы;
  - это ближе к Shadertoy-подходу, но без дорогого volumetric raymarch на этом этапе.
- Texture channels:
  - `uCloudNoise` - generated 256x256 RGBA DataTexture как LUT для 3D noise;
  - `uCloudDither` - generated 64x64 RGBA DataTexture для jitter по pseudo-volume layers;
  - локальные `public/assets/cloud-noise.png`, `color-noise.png`, `noise.png` найдены, но пока не используются, чтобы не зависеть от формата ассетов.
- Pseudo-volume:
  - shader делает до 7 density samples на fragment;
  - `steps` регулирует число слоев;
  - `light/shadow` дают дешевую directional derivative подсветку;
  - это все еще world-plane approximation, не screen-space raymarcher.
- Dust shader:
  - добавлен shader-level drift;
  - CPU-обновление пока оставлено для привязки высоты к `WorldField.sampleHeightWorld`.
- Новые defaults сделаны ниже и компактнее: облака начинаются ближе к земле, чтобы не нужно было высоко взлетать.

## Cloud surface реализация

Дата: 2026-04-29

- Cloud layer теперь состоит из двух уровней:
  - `Cloud anchors` - мягкие debug/maxima точки.
  - `Cloud surface` - полупрозрачная шумовая поверхность над sampled surface из `WorldField`.
- Добавлены параметры `surface`, `surface_res`, `surf_op`.
- Cloud surface строится через `BufferGeometry`, обновляется по layout key, не каждый кадр.
- `Float dust` и anchors получили круглую canvas texture.
- Новые visual layers все еще не влияют на `HeroMotion`, физику, collision и камеру.
- Ручная проверка нужна в запущенном проекте: включить `World Visual Lab -> enable`, затем `Cloud anchors -> surface`.

## Первая реализация

Дата: 2026-04-29

- Добавлена папка `src/projects/sun_fly/Components/WorldVisualLab`.
- Добавлен выключенный по умолчанию `WorldVisualLab`.
- В GUI добавлен раздел `World Visual Lab`.
- Первый слой `Cloud anchors` строит легкие `Points` над sampled surface из `WorldField`.
- Второй слой `Float dust` строит объемные `Points` над поверхностью и мягко смещает их по field flow.
- Debug показывает bounds текущего visual lab окна.
- Новые visual layers пока не влияют на `HeroMotion`, физику, collision и камеру.
- Ручная проверка нужна только в запущенном проекте: включить `World Visual Lab -> enable` и посмотреть, появляются ли cloud anchors / float dust.

## Что осталось после текущего среза

- [ ] Сделать cloud layer ближе к будущему field-surface: хранить debug values `phi`, `push_v`, `density`, `boundary_w`.
- [ ] Перенести dust height-follow в GPU/texture sampling, чтобы не обновлять positions на CPU.
- [ ] Разбить cloud layer на несколько independent cloud cells/layers, а не одну большую область.
- [ ] Сделать настоящий bounded volume/raymarch mode как отдельный optional quality preset.
- [ ] Добавить возможность использовать найденные noise assets вместо generated channels, если визуально они лучше.
- [ ] Добавить `Characters` registry и подключить первые floating assets: whale, purple jellyfish, moon jellyfish.
- [ ] Для персонажей сделать per-character config: model, enabled, count, scale, mount, height band, flow follow, animation.
- [x] Добавить `Tree Lab`: выбор моделей, эталонные/model bounds, индивидуальная высота/root, selected neighbors и calibrated grid.
- [x] Подключить общий `WorldField Ground Height Mask` как первый distribution carrier для Grass, Surface Objects и Trees; собственные Density Map остаются независимыми и могут перемножаться с ним.
- [ ] Показывать tree chunk candidates и Near/Mid/Far/Preload на `World / Morph / Grass`, включая live-regeneration при изменении seed/density/height/slope без движения карты.
- [x] Ввести runtime tree pool: один раз загруженные species GLTF переиспользуются при движении WorldField, уходят через настраиваемый seamless scale/fade и не создаются заново за камерой; Preload не удерживает скрытые clones.
- [ ] Подключить дополнительные generated tree species из SeedThree как второй provider того же tree catalog, не создавая отдельную систему чанков.
- [ ] Добавить `Space/Stars`: высотный blend atmosphere -> stars без влияния на физику.
- [ ] После персонажей попросить ручную проверку производительности.
