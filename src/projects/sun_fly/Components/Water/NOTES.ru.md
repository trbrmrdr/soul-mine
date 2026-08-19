# Water — рабочие заметки (2026-08-17)

Заметки к задаче «вода отдельным слоем рядом с землёй»: что взято из анализа
Codex, какие решения приняты и почему, замеры цены кадра, что осталось
интегратору. Устойчивый контракт — в `WATER_RULES.ru.md`; здесь — ход мысли.

## 0. Статус первой world-итерации (2026-08-19)

Ниже сохранён исторический ход ранних решений и замеров. Текущий canonical
контракт — в `WATER_RULES.ru.md`; если старые пункты ниже спорят с этим разделом,
действует текущий контракт.

- Water зарегистрирована в `Sun-FlayApp`; `update` получает ту же единственную
  `optimizationCamera`, что Grass/Morph. Culling больше не зависит от камер
  отдельных render-pass: hero debug-preview — источник правды, orbit-camera
  разработчика только наблюдает.
- Покрытие воды теперь канонически равно `1 − Ground Height Mask` на CPU и GPU.
  При выключенной маске остаётся fallback по высоте. Полностью сухие фрагменты
  отбрасываются до дорогого шейдинга; след создаётся и ослабляется той же маской.
- `FrontSide`/cull face 0 и frustum закреплены как инварианты, поэтому ложные
  toggles `double_sided` и `frustum` удалены из config и TP-меню; текущая schema = 3.
- Добавлен реальный Three.js-порт dli/waves: initial spectrum, непрерывная phase
  texture, spectrum/choppiness, Stockham FFT, displacement и normal map. Первая
  world-итерация — Float32 256² (19 проходов видимого кадра), один global backend
  на все чанки; 512² остаётся измеряемым quality tier после визуальной приёмки.
- `waves_reference` теперь задаёт исходные физические значения: Size 250 m,
  Wind 14.1 m/s под 45°, Choppiness 1.5, OCEAN_COLOR, SKY_COLOR × 12.8,
  EXPOSURE 0.35 и reference sun/diffuse. Gerstner — только автоматический fallback.
- В этой итерации приложение намеренно не запускалось; выполнены только
  статические проверки. Старые runtime-цифры ниже нельзя считать замером новой
  маски/камеры/reference-пресета.

## 1. Что выписано из задачи Codex 019ffdbc «Проанализировать интеграцию воды»

Codex (2026-08-14) прочитал правила, `MOVEMENT_RULES §10` (пять вопросов нового
слоя), `GRASS_TRAIL_RULES`, `GroundHeightMask`, `Sun-FlayApp` (ProductionFocus)
и исходники `dli/waves` (MIT). Выводы, взятые за основу:

- Отдельного владельца воды нет; `WorldField` уже публикует высоту и Ground
  Height Mask с одинаковой CPU/GPU-семантикой, а в `v01` маска режет рельеф около
  `Y = 0` — вода естественно занимает эти низины без второй карты.
- `dli/waves` — не материал, а спектральная FFT-симуляция: 21 offscreen-проход
  512² на кадр, ~32 MiB float-текстур, ~130k треугольников, свой WebGL-контекст,
  без берегов, без wake. Оценка Codex: +3–8 ms desktop / +8–20 ms integrated в
  исходном виде; 256² half-float — +2–5 / +5–12; Gerstner без RTT — +0.5–2 /
  +1.5–4 ms. Рекомендация: первый релиз — `WaterField` на height/mask
  инфраструктуре, Gerstner-волны, компактный wake отдельно от Grass; FFT — второй,
  измеряемый уровень.
- След нельзя брать из `GrassInteractionField`: высота контакта там — над землёй,
  а нужна над водой; вода не должна замолкать при выключенной траве; grass atlas
  RGBA32F перезаливается целиком при каждом `needsUpdate` (~6.6 MB/кадр на v01).
  Правильно — переиспользовать producer-факты Hero и хранить историю в воде
  (кольцевой буфер 24–64 точек), а не текстуру.
- Ограничение видения: полноценная вода с плаванием и подводным слоем — нецель
  прототипа (`GAME_VISION.ru.md`); визуальная поверхность, берег и след ему не
  противоречат.
- Порядок реализации и A/B: Water Off → Surface On → Wake On; standalone + `v01`,
  затем изолированный профиль; бюджет — поверхность ≤ 1.5–2 ms desktop, wake ≤
  0.5–1 ms, без steady-frame allocations, полная сцена ≤ +10 % p95.

## 2. Что сделано и что откуда взято

Файлы `Components/Water/`: `Water.ts` (owner-Group), `WaterConfig.ts` (типы,
лимиты, 5 пресетов, normalize/in-place, applyPreset), `WaterContext.ts` (порты
мир/ветер/контакт/свет со stub-ами), `WaterWorldAdapters.ts` (мосты
MorphMesh/WorldWind/Hero/CloudField структурными срезами, как у Roses),
`WaterMaterial.ts` (RawShaderMaterial + WorldField GLSL-партиалы, shared spectral
uniforms и Gerstner fallback), `WaterSpectralSimulation.ts` (единый FFT backend),
`shaders/spectral/*` (порт compute shaders), `WaterTiles.ts` (instanced-сетка, дальнее кольцо,
coverage-кэш, frustum), `WaterWake.ts` (кольцевой буфер следа → uniform-массивы),
`WaterProfiler.ts` (GPU timer query, CPU ms, p50/p95, A/B), `WaterDebugView.ts`
(D-контуры), `WaterGui.ts`, `WaterGuiMeta.ts`, `shaders/water_common.glsl`,
`shaders/water.vert.glsl`, `shaders/water.frag.glsl`, `index.ts`,
`WATER_RULES.ru.md`, `bench/` (сборка bench-бандла и console-монтирование для
замера до регистрации).

Спектральный код и GLSL адаптированы из `Resources/waves-master/` David Li под
Three.js и canonical field проекта; лицензия MIT сохранена в
`LICENSE.dli-waves.txt`. Формула ocean-шейдинга и константы reference также
сохранены. Gerstner fallback основан на формулах GPU Gems 1 гл. 1. Сценарные
RTT-отражения `three/examples/Water.js` не используются.

### 2.1 Решения

- **Уровень и покрытие.** Вода — горизонтальная поверхность на `surface.level`
  (world Y, по умолчанию 0). Где рельеф выше уровня и виден — он сам закрывает
  воду depth-тестом; где ниже — вода видна с глубиной `y − getPosInMesh(xz)`.
  Никакой второй карты «где вода»: покрытие следует из рельефа. Инверсия
  Ground Height Mask (идея Codex) не понадобилась: маска — рецепт alpha
  MorphMesh, а не контракт высоты, и её отдельное чтение дало бы вторую копию
  формулы (их уже три: Grass, WorldWind, MorphMesh).
- **Одна сетка + кольцо вместо LOD-каскада.** Тайлы одного разрешения вокруг
  снапнутого якоря + плоское дальнее кольцо, у которого внутренний край равен
  границе сетки, а волны гаснут к границе полосой `wave_fade` — стык бесшовный без
  skirts/stitching (обе стороны — прямая на уровне воды). Дальний LOD — это и
  есть кольцо (без волн, без следа). Затухание считается от несглаженного якоря
  по Чебышёву с концом `R − size/2`, поэтому snap решётки не даёт скачка.
- **Culling.** Coverage: CPU-минимум высоты по тайлу (k² выборок, кэш-кольцо
  M×M без аллокаций, бюджет выборок за кадр, неизвестный тайл рисуется);
  frustum: AABB тайла против фактической render-камеры в `onBeforeRender` первого
  меша воды в render pass (hero preview / карта получают свои наборы; для
  мониторов берётся самый широкий pass кадра). Three-culling мешей отключён.
- **Depth write включён.** Композер рисует screen-облака после RenderPass по
  depth: без записи глубины CloudScreenPass дорисовал бы небо поверх воды в
  низинах (там depth = far). polygonOffset −1/−1 против z-fighting с пологим
  берегом на дистанции (камера near 0.01 / far 20000, log-depth нет).
- **Глубина на фрагмент** по той же height texture (`shore_per_fragment`):
  чёткий берег независимо от плотности вершин; вне окна текстуры — вершинная
  интерполяция (analytic fallback на фрагмент — 5 perlin3d — недопустимо дорог).
  Guard «внутри окна» повторяет проверку `get_one_pos`, а не адресацию атласа.
- **Wake** — кольцевой буфер ≤ 32 точек в data-field XZ, uniform-массивы, каждая
  точка — расходящийся гауссов волновой пакет (высота + аналитическая нормаль) и
  пятно пены, гашение (1−age/life)². Shader считает след только внутри
  bounding-круга живых точек (`uWakeBounds`). Контакт — тот же
  `getGrassInteractionState()` Hero через порт; касание воды вода решает сама
  (высота над `level`, рельеф под точкой ниже уровня, скорость).
- **Профилировщик встроен в owner**: `EXT_disjoint_timer_query_webgl2` вокруг
  каждого draw воды (begin/end в onBeforeRender/onAfterRender), CPU ms
  update/cull, кольцо 120 кадров → p50/p95, `Measure A/B` (3 с вода скрыта → 3 с
  видна, без записи в config). Всё выключено при `debug.profiler = false`.
- **Пресеты** по образцу Roses/`curve_preset`: `calm_lake` (default),
  `sea_breeze`, `crystal_shallows`, `storm`, `perf_min`; выбор переписывает
  блоки in-place, ручная правка → `custom`; master и `debug` пресетом не
  меняются. Master `enabled` по умолчанию `false`.
- **Precision:** обе стадии начинаются с `precision highp float; precision highp
  int;` (общие uniforms обязаны совпадать по точности; у Roses/Grass это ловили
  link error).
- **WorldWind consumer.** Собственного `water` consumer в реестре нет (правка
  `WorldWindConfig` вне владения); адаптер использует `grass` (как Roses),
  `consumerId` — опция; при `enabled=false` у WorldWind ветер считается локальным.
- **WorldLayerSnapshot / Chunks не публикуется** (v1): вода — не chunk-aware
  owner (нет `ChunkLayerControl`, нет retained records), это отдельная задача
  интегратора, если карта/Chunks должны видеть воду. Пользователь 2026-08-17
  отложил чанковую интеграцию явно («слишком большая работа»).

### 2.1a Вторая итерация: «как в примере» (2026-08-17, после отзыва)

Отзыв: вода — «полупрозрачный белый квадрат», меш «маленький/грубый», волны
«космически быстро» для масштаба птицы, вода «едет» вместе с ветром, нет ручек
примера (choppiness/wind/size). Что изменено и почему:

- **Три ручки примера сверху папки Waves** (`Look`): `size` — множитель длин и
  амплитуд всего набора и микроволн (как «Size» dli/waves; 1 = базовые
  `wavelength/amplitude/micro_scale`, 0.3 ≈ масштаб птицы), `wind_speed` —
  множитель амплитуд (как «Wind speed»; спектр примера ∝ V, у нас линейно),
  `steepness` = choppiness (Q Gerstner). Плюс `time_scale` — множитель угловых
  частот волн и микроряби (0 — поле замирает, след живёт) и `direction_deg`,
  `wind_follow`. Прежние параметры ушли в секцию `Advanced` (count, wavelength,
  amplitude, speed, spread, ratios, wind_amp, wind_full_speed) и `Micro`.
  Фазовая скорость по-прежнему по дисперсии c ∝ √L: уменьшение `size` само
  замедляет волны (при size 0.3 базовая волна 1.05 wu идёт 0.39 wu/s при
  time_scale 0.6 — период 2.7 с; физически для 0.39 м было бы 2.1 wu/s, но
  визуально это «космически быстро»).
- **Внутренний ветер выключаем.** `wind_follow` по умолчанию `false` во всех
  пресетах: направление и сила берутся только из `direction_deg/wind_speed`.
  При включении сглаживание порта поднято 0.6 → 3 с, чтобы поле волн не
  «ехало» за каждым порывом World Wind. Пользователь отметил, что World Wind
  пока нестабилен.
- **Режим шейдинга `color.shading = ocean | shallow`.** `ocean` (default) —
  формула примера: непрозрачная вода (`opacity` 1), `ocean_color` (#0d223d =
  linear (0.004, 0.016, 0.047)), `sky_color × sky_intensity` (#88e0ff × 12.8 =
  (3.2, 9.6, 12.8) — ровно SKY_COLOR примера, у `sea_breeze`; у `calm_lake`
  6 — камера птицы смотрит на воду под скользящими углами, где френель → 1 и
  небо 12.8 даёт почти белый горизонт), `exposure` 0.35. Одно отклонение:
  `diffuse = 0.35 + 0.65·(N·sun)` вместо `clamp(N·sun)` — у примера солнце
  фиксировано на 35°, у нас ходит по небу CloudField, при 16° тело воды гасло
  бы (пол даёт ≈ 0.53, как в примере). При `sky_source = world` HDR-небо =
  градиент zenith/horizon light-порта × `sky_intensity` (день/ночь). `shallow`
  — прежняя прозрачная вода по глубине (для `crystal_shallows`).
- **Масштаб птицы в пресетах.** Тайл 5 wu/16 квадов (шаг 0.31 wu) при длине
  волны ≈ 1 wu давал 3 квада на волну — «грубый меш». Теперь `tile_size 2.5`,
  `tile_quads 24` (шаг 0.104 wu, ≥ 8 квадов на самую длинную волну и ≈ 2 на
  самую короткую из четырёх — она читается нормалью, не геометрией),
  `radius_tiles 6` (сетка 15 wu; амплитуда 0.015 wu дальше 15 wu субпиксельна
  с камеры птицы — там плоское кольцо), `wave_fade 4`. Треугольники сетки:
  144 × 24² × 2 = 166 k (было 256 × 512 = 131 k) — на видимые тайлы после
  culling с камеры птицы приходится 20–50 из 144. `shore_fade 0.35 → 0.08`,
  `foam_shore_depth 0.25 → 0.06`, `micro_fade (6, 30) → (3, 12)`: при радиусе
  героя 0.13 wu прежние метровые полосы делали всю воду «мелководьем» с пеной.
- **Дальнее кольцо без мерцания.** `render.depth_bias` — прибавка к мягкому
  берегу на единицу дистанции камеры (`shoreFade = shore_fade + depth_bias·d`):
  вдали мелководье растворяется раньше, чем плоскость воды начинает
  z-fighting с пологим рельефом (near 0.01/far 20000 без log depth). Блик солнца
  гаснет вместе с `far_fade` (иначе субпиксельные нормали дают «искры»).
  Пользователь выключил `far_enabled` «чтобы глазами не ломало» — после
  `depth_bias` стоит включить обратно и проверить.
- Не сделано в этой итерации: LOD-каскад тайлов (плотная геометрия только у
  камеры) — если 166 k треугольников окажутся дороги, дешевле всего второй
  instanced-меш с грубой геометрией для внешнего кольца тайлов; FFT-спектр
  примера — только по явному решению (см. §6).

### 2.2 Замер: как

Регистрации в `Sun-FlayApp.ts` нет (не моё владение), поэтому вода
монтировалась в **уже запущенную** сцену пользователя из browser console
(`bench/console-mount.js` + `bench/webpack.bench.cjs` → `tmp/agent-profiles/
claude-water-bench.js`; `three` берётся harvest-ом конструкторов из живой сцены,
GLSL-партиалы — те же файлы). Порты — те же production-адаптеры, что получит
интегратор. Никаких правок вне `Components/Water/`, никаких записей в storage.
Замер: JS-кадр p50/p95 (`app.delta`), GPU всего кадра (timer query вокруг
`composer.render`), GPU самих draw'ов воды (профилировщик owner-а), draw calls /
треугольники (`renderer.info` со сбросом раз в кадр). Порядок и команды —
`bench/README.ru.md`.

Ловушки headless-прогона (стоили большей части времени, записаны, чтобы не
повторять):

- Скрытый pane браузера даёт viewport 0×0 → canvas 1×1, FOV 0.07°: числа
  бессмысленны. Нужен `resize_window` + `app.onWindowResize()` (в bench —
  `__waterBench.resize()`), проверять `canvas` в строке `[WaterBench] mounted`.
- `getQueryParameter` — синхронный round-trip в GPU-процесс: опрос десятков
  висящих query за кадр блокировал main thread на секунды. Теперь и профилировщик,
  и bench опрашивают только самые старые query (≤ 6 за кадр) и `flush` после
  `endQuery`; профилировщик в bench включается только на время замера.
- Без present результаты timer query приходят пачками с задержкой десятков
  кадров; p50/p95 из десятков образцов, а не сотен.
- Чужая успешная пересборка перезагружает вкладку (AUTO): bench ставит
  `sessionStorage.__soulmine_dev_reload_gate_locked__ = true` (LOCKED только в
  своей вкладке); при чужой сборке с ошибкой свежая вкладка не стартует
  (`SUNFLY STARTUP ERROR`), ждать `build: ok`.
- `forceRaf=1` (Worker-тикер ~16 ms) держит loop в скрытой вкладке; JS-p50 кадра
  упирается в тик и не является мерой стоимости; GPU-time — прямая мера.
- Снимок кадра: `toDataURL` WebGL-canvas в скрытой вкладке блокирует;
  `__waterBench.shotMain()` читает `composer.readBuffer` (half float → sRGB).

## 3. Замеры

Условия: target пользователя 3379, изолированный профиль
`tmp/agent-profiles/claude-water-bench.json` (герой + Morph, остальное Off; hero
camera preview Off), Chrome-pane Claude (WebGL2, ANGLE Metal, MacBook), viewport
1280×720, DPR 1, dev-камера над сценой (вся ближняя сетка 80 wu в кадре, вода
занимает бо́льшую часть экрана — худший ракурс), `?forceRaf=1`. Машина под
нагрузкой (load average 20–45: параллельные Codex/webpack), поэтому цифры —
порядок величины, а не финальные; окно 4 с на фазу, GPU-timer запросы
приходят пачками (см. выше). Замер 2026-08-17 12:0x MSK.

| Вариант | Тайлов / треуг. воды | GPU кадра p50 / p95, ms | GPU draw'ов воды p50 / p95, ms (образцов) | CPU update / cull, ms |
|---|---|---|---|---|
| baseline (вода скрыта) | 0 / 0 | 1.93 / 3.44 | — | — |
| calm_lake (16 quads, 4 волны, wake, foam) | 249–252 / 130k | 3.65 / 7.08 | 3.22 / 9.47 (44) | 0.09 / 0.03 |
| perf_min (8 quads, 2 волны, без wake/foam) | 96–99 / 13.4k | 4.21 / 9.91 (шум) | 3.77 / 9.80 (49) | 0.07 / 0.05 |
| storm (24 quads, 8 волн) | 256 / 297k | 1.51 / 2.99 (шум) | 1.95 / 5.29 (40) | 0.12 / 0.14 |
| sea_breeze (16 quads, 6 волн) | 253 / 132k | 2.01 / 3.41 | 2.37 (1) | 0.06 / 0.16 |

Дополнительно (тот же профиль, 800×450, дев-камера, hero preview включён —
второй проход сцены удваивает draw'ы воды): GPU draw'ов воды EMA 0.8–1.8 ms при
1–5 видимых тайлах (низкая hero-камера) и 2.4–4.7 ms при всех 256 тайлах в
кадре; draw calls кадра 1277–1586 без воды, +2 с водой; тайлы, отсечённые
frustum: 250–253 из 256 при hero-камере, 0–8 при камере сверху; coverage: 0–8
из 256 (в этой области мира рельеф в основном ниже уровня + margin).

Выводы по стоимости:

- CPU пренебрежим: update 0.02–0.2 ms, cull 0.01–0.16 ms (256 тайлов, AABB ×
  6 плоскостей + coverage-кэш), пиков аллокаций нет.
- GPU: порядок +1.5–2.5 ms на кадр при 1280×720 в худшем ракурсе (вся сетка в
  кадре, вода на большей части экрана, два прохода сцены). Стоимость
  фрагментная: perf_min (13k треугольников) не дешевле calm_lake (130k) —
  вершины не лимит; лимит — заливка экрана (Gerstner на фрагмент + texel рельефа
  + микроволны + френель). Значит, для экономии в первую очередь `micro_strength`
  → 0, `shore_per_fragment` → off, меньше `far_extent`, а не `tile_quads`.
- Разброс p95 (7–10 ms) — GPU-контенция машины (WindowServer, второй Chrome,
  Codex), а не вода: у baseline p95 тоже 3.4 против p50 1.9.
- В бюджет Codex («лёгкая поверхность ≤ 1.5–2 ms desktop, wake ≤ 0.5–1 ms»)
  укладывается по порядку величины; точные p50/p95 нужно перемерить встроенным
  профилировщиком (`Water → Culling & Budget → Profiler`, `Measure A/B`) в
  **видимой** вкладке на standalone + `v01` — это осталось интегратору (см. §5).

Что подтверждено численно (без картинки): якорь ↔ field ↔ world сходится
(round-trip 0), сетка снапается вокруг героя, frustum-cull даёт 0/256 при камере
сверху и 250+/256 при низкой hero-камере, coverage-кэш заполняется в бюджете
(pending → 0 за ~1 с), height source = `height texture` (атлас), контакт героя
над водой пишет след (`wake=20`, `contact=active`), при `level = −0.5` вода
остаётся только в самых глубоких ямах, при `level = 0` — в низинах внутри
ближнего окна MorphMesh (зелёные/розовые пятна на диагностических цветах),
дальнее кольцо за окном height texture рисуется (полоса у горизонта).

## 4. Что интегратору зарегистрировать (файлы вне моего владения)

1. `RuntimeConfig/SunFlyStorageKeys.ts`: `water: "water_config"` (константа
   `WATER_CONFIG_STORAGE_KEY` в `Components/Water` равна ей).
2. `Sun-FlayApp.ts` (по образцу EnergyFlow/Roses):
   ```ts
   import { Water, WATER_CONFIG_STORAGE_KEY, createWaterConfigDefaults, addWaterGui,
       createMorphMeshWaterWorldContext, createWorldWindWaterContext,
       createHeroWaterContactContext, createCloudFieldWaterLightContext } from './Components/Water';
   // _make_object():
   this.water = new Water({
       config: options.Read(WATER_CONFIG_STORAGE_KEY, createWaterConfigDefaults(), true),
       world: this.morph_mesh ? createMorphMeshWaterWorldContext(this.morph_mesh) : null,
       wind: this.worldWind ? createWorldWindWaterContext(this.worldWind) : null,
       contact: this.hero ? createHeroWaterContactContext(this.hero) : null,
       light: this.cloudField ? createCloudFieldWaterLightContext(this.cloudField) : null,
   });
   this.mainGroup.add(this.water);            // группа остаётся в (0,0,0)
   // draw(): после update hero/morph/wind, до super.draw():
   this.water?.update(ownerFrameDelta, frameElapsed);
   // рядом с grass/morph markHeroPlacementDiscontinuity():
   this.water?.markHeroPlacementDiscontinuity();
   // dispose(): this._waterGui?.dispose(); this.water?.dispose();
   ```
   Отсечение вода делает сама в `onBeforeRender` (камера pass), отдельный вызов в
   `beforeMainSceneRender` не нужен.
3. GUI: `this._waterGui = addWaterGui({ parent: <surfaceContentFolder / рядом с
   Grass>, runtime: this.water, onCommit: () => options.Set(WATER_CONFIG_STORAGE_KEY,
   this.water!.config), registerTarget: (id, ancestors, target) =>
   registerSunFlyQuickControlTarget(id, { root: options.gui, ... }) })`. Внутри —
   `⏻`, `ⓘ` с lazy-мониторами, `↺`, `D` с легендой, preset, кнопки Measure A/B /
   Clear wake, группы Surface/Waves/Color & Light/Wake/Culling & Budget;
   `registerTweakpaneProjectSaveOwner` уже вызван на корневой Folder.
4. `RuntimeConfig/SunFlyPresetAdapters.ts`: adapter `sunfly.water`
   (`normalize: normalizeWaterConfigInPlace(overlayDefinedProjectSaveConfig(
   createWaterConfigDefaults(), value))`, `apply/rollback: water.applyConfig()`,
   `defaultCapability: "discrete"`; `surface.tile_quads`, `surface.far_quads`,
   `surface.radius_tiles`, `wake.capacity` можно объявить `rebuild`).
5. `saves/ProjectSaveCatalog.ts`: `prepared[WATER_CONFIG_STORAGE_KEY] ??=
   JSON.stringify(createWaterConfigDefaults());` — legacy saves без ключа
   получают code default (вода Off).
6. `AGENTS.md` карта storage-ключей: `| Вода | water_config | {"enabled":false} |`;
   `tmp/agent-profiles/example-minimal.json`: off-патч `"water_config": {"enabled": false}`.
7. `PROJECT_RULES.ru.md`: строка про `Components/Water` и ссылка на
   `Components/Water/WATER_RULES.ru.md`.
8. Опционально: `WorldWindConfig.ts` — consumer `water` (сейчас адаптер читает
   `grass`); Quick Control `WTR` через `SunFlyFeatureRegistry` с целями
   `WATER_GUI_TARGETS`; `WorldLayerSnapshot` для Chunks/Map.
9. `.gitignore`: ничего — bench-бандл пишется в уже ignored `tmp/agent-profiles/`.

## 5. Проверки

Проверка в браузере (target пользователя 3379, свой Chrome-pane, профиль
`claude-water-bench`, монтирование из console по `bench/README.ru.md`):

- shader `Water:SurfaceMaterial` компилируется и линкуется без diagnostics
  (`renderer.info.programs`, оба варианта define `WATER_SHORE_PER_FRAGMENT`);
- вода рисуется одним instanced draw тайлов + одним draw кольца (draw calls
  кадра +2), instanceCount = число видимых тайлов, отсечение отвечает на камеру
  (см. §3), height source = атлас, coverage-кэш заполняется в бюджете;
- пресеты `calm_lake/perf_min/storm/sea_breeze` переключаются на лету
  (`applyWaterPreset` + `applyConfig`), смена `tile_quads`/`radius_tiles`
  пересоздаёт геометрию без ошибок, `far_enabled`, `depth_write`,
  `polygon_offset`, `shore_per_fragment` переключаются;
- след: при пролёте героя над водой пишутся точки (`wake_points` до 20,
  `contact=active`), над сушей — `над сушей`, буфер стареет по `life_s`;
- профилировщик и A/B работают (`EXT_disjoint_timer_query_webgl2` доступен),
  D-контуры создаются лениво (288 вершин на 36 тайлов) и обновляются.

Не проверено визуально до конца (скрытый pane; ср. §2.2): что вода заполняет
именно «пропуски-космос» пользовательской сцены `v01` (в изолированном профиле
около героя рельеф в основном выше 0, вода видна в ямах и в дальней полосе);
основной standalone с физическим `v01` (полная сцена: трава, облака, ветер,
post-effects) и полная приёмка `?tweakpaneAudit=1`, Quick target/dispose, Reset
in-place, сохранение после reload — всё это требует регистрации из §4 и
видимой вкладки. Порядок для интегратора: включить `⏻`, если воды не видно —
двигать `surface.level` (маска земли v01 режет около 0; в мониторах `ⓘ` видно
tiles visible/coverage), затем `D` для контуров и `Measure A/B` для цены.

Дополнительные проверки кода: `npx tsc --noEmit` — 17 базовых ошибок
(`Editor.ts`, `Spline.ts`, `node_modules`) + чужие незавершённые
`GrassReference*.ts`, в `Components/Water/**` ошибок нет; bench-бандл собирается
webpack'ом без ошибок; сборка target пользователя моими файлами не затронута
(ничто их не импортирует).

### 5.1 Проверка второй итерации (2026-08-17)

Проверено в своём Chrome-pane (профиль `claude-water-look` — полная дефолтная
сцена + `water_config.enabled`, `forceRaf=1`; снимки через readback
`composer.readBuffer`, потому что pane скрыт и не компонует кадры):

- shader компилируется без diagnostics в обоих режимах шейдинга и с/без
  `WATER_SHORE_PER_FRAGMENT`; ручки `size/wind_speed/steepness/time_scale`
  меняют uniforms без перекомпиляции (`applyConfig`), `time_scale 0` замораживает
  волны и микрорябь; `wind_follow off` — `wind_source: local`, направление
  постоянно;
- с камеры птицы (1.6 wu над уровнем, 3 wu до воды, ≈ 28° вниз) вода в режиме
  ocean — непрозрачная сине-стальная с читаемыми волнами ≈ 1 wu и рябью, без
  белого квадрата; при `sky_intensity 12.8` горизонт почти белый (как в примере
  на дальнем крае плоскости), при 6–8 глубже синий; сверху (14 wu) вода тёмно-
  синяя, как в примере при крутом взгляде;
- сетка 2.5 wu/24 квада: 144 тайла, после culling с камеры птицы видно 20–50
  (frustum + coverage), 2 draw calls; ошибок в console нет;
- разовое наблюдение: при одном ракурсе (камера 1.6 wu, взгляд вдоль −Z) на
  воде виден вертикальный шов — слева серее (мелководье), справа синее — на
  границе, похожей на край окна height texture / чанка (per-fragment глубина
  ↔ вершинная). Воспроизвести повторно не удалось (мир дрейфует под камерой);
  если пользователь увидит — переключить `render.shore_per_fragment` для
  локализации и сообщить координаты.
- Не проверено: пресеты «трава/облака/PBR-рельеф» пользователя (в моём профиле
  bundled-дефолты дают wireframe/flat legacy рельеф и чёрное небо), Quick WTR,
  сохранение через PresetAdapters (не зарегистрировано).

Инструмент проверки вне владения: `tmp/agent-profiles/claude-water-look.json`
(ignored). Замечено попутно: трава растёт и под водой (Grass не знает про
`surface.level`) — интегратору решать, нужна ли маска воды у Grass/Roses.

## 6. Не сделано / идеи

- FFT 512² как исходный quality tier — включать только после A/B 256² на целевых
  GPU; текущая первая интеграция уже использует тот же алгоритм в 256².
- Отражение реальной сцены (planar/SSR) — не делать: дороже FFT; небо считается
  аналитически из light-порта.
- Wake как GPU-карта 128²/256² с ping-pong (взаимное наложение колец) — если
  кольцевой буфер ≤ 32 точек окажется мал.
- Подводная камера (туман, преломление) — вне scope; поверхность остаётся
  `FrontSide`/cull face 0 по render-инварианту проекта.
- Runtime уже использует canonical records и общий `ChunkPresenceLifecycle`, но
  публикация `WorldLayerSnapshot`/`Chunks · Water`, Quick `WTR` и отдельный
  `WorldWind` consumer `water` остаются следующей интеграционной итерацией.

## 7. Canonical chunks и плавная зона (2026-08-19)

Причина резкой границы была не во frustum: прежняя вода пересобирала весь
instance-буфер бинарно при `round(anchor / tile_size)`, поэтому новый край
появлялся за один кадр. Камера при этом уже использовалась корректно только для
AABB-culling, но сама сетка имела собственный размер 2.5 wu и не совпадала с
canonical chunkSize травы/MorphMesh.

Первая runtime-итерация после отзыва:

- окно воды теперь `(2R+1)²`, берет `WorldField.chunkConfig.chunkSize` через
  узкий порт и использует те же центрированные `(chunkX, chunkZ)`, что
  `GrassCameraTileRenderer`; `surface.tile_size` — fallback для lab без мира;
- пересечение окна сохраняет стабильные records, входящий и уходящий периметры
  сосуществуют в том же instanced draw; transition reserve ограничен одним
  диагональным периметром, длинный телепорт и смена topology дают immediate reset;
- lifecycle общий с Grass: reversible target, release только после нулевого
  presence. В config schema 3 добавлены `time | depth | hybrid`, `time`,
  `depth_ch` и штатная MotionCurve. Default — hybrid, 0.42 с, 1 chunk,
  `ease_out`;
- `iPresence` не уменьшает обычную alpha при включённом depthWrite. Near-чанк
  проявляется стабильным world-space coverage dither по исходной field-позиции;
  тот же путь применяет мягкую inverse Ground Height Mask. Far-ring находится
  на 0.002 wu ниже, поэтому остаётся непрерывным фоном в transition-пикселях;
- `optimizationCamera` по-прежнему влияет только на frustum AABB. Production
  focus определяет residency; developer orbit не может породить/удалить chunk;
- добавлены мониторы entering/retiring/presence min/canonical chunk. CPU остаётся
  O(records) без аллокаций, draw calls по-прежнему 1 near + 1 far; временно растёт
  только число instance/треугольников внешнего периметра.

Grass проверена по коду: её canonical roots уже центрированы внутри тех же
chunk IDs, вход/выход использует `ChunkPresenceLifecycle`, а последний край
имеет независимый `edge_fade_ch` (v01: 1.5 chunk) через ту же LOD curve. Поэтому
менять grass shader в этой итерации не требуется; если в живом v01 всё ещё видна
резкая полоса, нужно проверить фактические значения `edge_fade_ch`,
`stream_fade` и профильный overlay, а не добавлять второй fade.

Остаётся после визуальной приёмки: опубликовать Water как `WorldLayerSnapshot`,
зарегистрировать `Chunks · Water`, измерить 256² A/B и только затем сравнить с
512². Расхождение алгоритма с dli/waves устранено; ожидаемые остаточные различия
теперь идут от камеры/масштаба мира, 256² resolution, береговой маски и света сцены.
