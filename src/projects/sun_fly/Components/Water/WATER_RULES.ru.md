# Water — правила владельца

Water — самостоятельный runtime-owner водного слоя рядом с землёй. Один config
(`water_config`), один normalize/apply path (`Water.applyConfig()`), один
RawShaderMaterial, один–два draw на кадр (instanced-сетка тайлов + плоское
дальнее кольцо). Замеры и ход решений — в `NOTES.ru.md`.

## 1. Границы

- Water не импортирует concrete `MorphMesh`, `WorldField`, `WorldWind`, `Hero`,
  `CloudField`. Всё внешнее приходит через порты `WaterContext.ts`:
  `WaterWorldContext` (якорь, field↔world, CPU-высота, uniforms высоты, demand
  height texture, ревизия рельефа), `WaterWindContext`, `WaterContactContext`,
  `WaterLightContext`. Каждая заглушка — корректный режим: без рельефа вода
  видна везде на уровне `level`, безветрие, без следа, manual солнце/небо.
- Production-мосты соседей живут в `WaterWorldAdapters.ts` и импортируют только
  типы/структурные срезы: `createMorphMeshWaterWorldContext(morphMesh)`,
  `createWorldWindWaterContext(worldWind, { consumerId })` (по умолчанию consumer
  `grass`, собственного `water` в реестре WorldWind пока нет),
  `createHeroWaterContactContext(hero)`, `createCloudFieldWaterLightContext(cloudField)`
  или `createWaterLightContext({...})`.
- Группа `Water` остаётся в начале координат: vertex shader переводит canonical
  data-field XZ в world (`uWaterFieldOrigin = fieldToWorld(0,0,0)`), высоту
  рельефа берёт через `getPosInMesh` теми же WorldField GLSL-партиалами, что
  трава и розы. Поэтому берег совпадает с MorphMesh без второй карты, а вода
  переживает WORLD_SCROLL и автономный дрейф поля.

## 2. Пять вопросов нового слоя (MOVEMENT_RULES §10)

1. Источник world-данных — гибрид: поверхность процедурная (Gerstner + микроволны
   в нормали), покрытие/глубина — из height texture WorldField (analytic fallback
   вне окна текстуры). Уровень воды — собственный `surface.level` (world Y).
2. Видимое окно — конечное: ближняя сетка (2·radius_tiles)² тайлов вокруг
   production focus + дальнее кольцо до `far_extent`; тайлы снапаются к решётке
   `tile_size` в data-field XZ, волны гаснут к границе сетки полосой `wave_fade`
   (граница ближней сетки и внутренний край кольца — одна прямая линия, шва нет).
3. History-window есть только у следа: кольцевой буфер ≤ 32 точек контакта в
   data-field XZ, uniform-массивы, без текстур/RTT. Точка живёт `life_s`.
4. Герой передаёт факт контакта (contact point, направление движения, скорость,
   радиус actor, сила). Вода сама решает, что это касание воды: высота contact
   point над `level` ≤ `touch_height`, рельеф под точкой ниже уровня, скорость
   ≥ `speed_min`. Телепорт/placement сбрасывает буфер
   (`markHeroPlacementDiscontinuity()` или скачок > `teleport_distance`).
5. Debug — `D` с легендой из реальных channels `debug.channels`: контуры
   нарисованных тайлов (общий chunk-токен near), coverage-culled тайлы в кадре
   (far + крест), точки следа (accent воды), якорь (focus-токен). Текстур нет.

## 3. Отсечение и стоимость (обязательное)

- Coverage: CPU-выборки высоты `coverage_samples²` на тайл; тайл с минимумом выше
  `level + амплитуда волн + coverage_margin` не рисуется. Кэш — плотное кольцо
  M×M без аллокаций, заполняется от центра наружу в бюджете `samples_per_frame`;
  неизвестный тайл считается видимым; ревизия рельефа порта и смена решётки
  сбрасывают кэш, `refresh_s` — медленное обновление.
- Frustum: AABB тайла (± дрейф Gerstner по XZ, ± амплитуда по Y) против шести
  плоскостей фактической render-камеры в `onBeforeRender` первого меша воды в
  данном render pass — hero preview / карта получают свой набор тайлов.
- Draw: 1 instanced draw тайлов (компактный instance-буфер `iTile`) + 1 draw
  кольца. Никаких RTT, отражений сцены, depth prepass, второго материала.
- Фрагмент: `count` Gerstner + 3 микроволны (гаснут по дистанции) + след внутри
  bounding-круга + 1 texel рельефа (`shore_per_fragment`; вне окна текстуры —
  интерполяция вершины, analytic fallback на фрагмент запрещён).
- Depth пишется (`depth_write`): screen-облака и spirit видят воду как поверхность
  — иначе CloudScreenPass дорисовал бы небо поверх воды. `polygon_offset −1/−1`
  против z-fighting с пологим берегом на дистанции (near 0.01 / far 20000 без
  log-depth).
- Профилировщик (`debug.profiler`): GPU ms через `EXT_disjoint_timer_query_webgl2`
  вокруг draw'ов воды, CPU ms update/cull, p50/p95 кадра, `Measure A/B` (3 с без
  воды → 3 с с водой). Выключен — нулевая стоимость.
- Master `enabled` по умолчанию `false`; при Off меши невидимы, `update()`
  ничего не считает, demand height texture снят.

## 4. TP-меню

Folder `Water (Вода)`: header `⏻` (master), `ⓘ` с lazy-мониторами (тайлы
нарисовано/всего/frustum/coverage/pending, треугольники, draw calls, точки следа,
источники портов), `↺`, `D` с легендой каналов, `preset` (dropdown), кнопки
`Measure A/B` и `Clear wake`; Folder `Surface`, `Waves` (Section Look — три
ручки примера dli/waves `size`/`wind_speed`/`steepness`(choppiness) плюс
`time_scale`, `direction_deg`, `wind_follow`; затем Sections Advanced, Wind,
Micro detail), `Color & Light` (`shading` ocean|shallow, Sections Ocean shading,
Body, Sky & Fresnel, Sun, Foam, Distance), `Wake`, `Culling & Budget` (кнопка
Rescan coverage, Sections Render с `depth_bias`, Profiler с мониторами). Каждая группа имеет `↺` и `ⓘ`; русские подписи задаёт
`WaterGuiMeta.ts`. Пресет переписывает блоки in-place, ручная правка → `custom`;
master и `debug` пресетом не меняются. `registerTweakpaneProjectSaveOwner` —
на корневой Folder. Пресеты: `calm_lake` (default), `sea_breeze`,
`crystal_shallows`, `storm`, `perf_min`.

## 4a. Вид «как в примере» и масштаб птицы

- Режим `color.shading = ocean` (default) повторяет формулу dli/waves
  (`Resources/waves-master`, MIT; формулы, не код): fresnel 0.02 + 0.98·(1−N·V)^p,
  sky = fresnel·SKY_HDR, water = (1−fresnel)·ocean_color·SKY_HDR·diffuse,
  цвет = 1−exp(−c·exposure); непрозрачно, мягкий берег только у кромки. SKY_HDR
  = `sky_color × sky_intensity` (manual) или градиент zenith/horizon light-порта
  × `sky_intensity` (world). Отклонение от примера одно и задокументировано в
  NOTES: `diffuse = 0.35 + 0.65·(N·sun)`, потому что солнце сцены ходит по небу.
- `shallow` — прозрачная вода по глубине (shallow/deep/absorption/opacity +
  френель в alpha) для мелководных пресетов.
- Все world-unit параметры пресетов заданы под масштаб v01 (радиус героя ≈ 0.13
  wu, камера ≈ 0.8 wu): длина базовой волны ≈ 1 wu (`wavelength × size`), шаг
  вершин `tile_size / tile_quads` ≤ ⅛ этой длины, `shore_fade`/`foam_shore_depth`
  в сантиметрах, не в метрах. Меняя масштаб мира — менять `size`, а не набор.
- Внутренний ветер (`wind_follow`) по умолчанию выключен: направление и сила
  из `direction_deg`/`wind_speed`; при включении порт World Wind сглаживается 3 с.
  `time_scale 0` замораживает волны и микрорябь (след живёт).

## 5. Проверка

- Включить Water (`⏻`): вода появляется в низинах, скрытых маской земли (v01:
  уровень 0), берег совпадает с рельефом, при полёте не скользит (WORLD_SCROLL и
  автономный дрейф поля).
- `D`: зелёные контуры только у нарисованных тайлов, красные с крестом — coverage
  внутри кадра; при повороте камеры счётчики frustum меняются, при подъёме над
  сушей — coverage.
- Пресеты меняют вид без пересборки; `tile_quads`/`radius_tiles` пересоздают
  геометрию/раскладку без утечек (`renderer.info.memory`).
- След: пролёт над водой на скорости ≥ `speed_min` оставляет кольца/пену, над
  сушей — нет; телепорт не строит мост.
- Профилировщик: `Measure A/B` даёт Δ p50/p95; GPU ms воды на калибровочных
  сценах — см. `NOTES.ru.md`.
- `off`-профиль агента `{"enabled":false}` даёт нулевую стоимость.
