# Water — правила владельца

Water — самостоятельный runtime-owner водного слоя рядом с землёй. Один config
(`water_config`), один normalize/apply path (`Water.applyConfig()`), один
RawShaderMaterial, один–два draw на кадр (instanced-сетка тайлов + плоское
дальнее кольцо) и одна общая spectral simulation для всех чанков. Замеры и ход
решений — в `NOTES.ru.md`.

## 1. Границы

- Water не импортирует concrete `MorphMesh`, `WorldField`, `WorldWind`, `Hero`,
  `CloudField`. Всё внешнее приходит через порты `WaterContext.ts`:
  `WaterWorldContext` (якорь, field↔world, canonical `chunkSize`, CPU-высота,
  canonical Ground Height Mask, uniforms поля, demand height texture, coverage
  revision), `WaterWindContext`, `WaterContactContext`,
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

1. Источник world-данных — гибрид: геометрия и нормаль берутся из единого
   dli/waves FFT-domain (Gerstner + микроволны — автоматический fallback),
   покрытие — `1 − Ground Height Mask`, глубина — из height texture WorldField.
   Уровень — `surface.level` (world Y).
2. Видимое окно — конечное: ближняя сетка `(2·radius_tiles + 1)²` canonical
   чанков вокруг production focus + дальнее кольцо до `far_extent`. В production
   размер и `(chunkX, chunkZ)` совпадают с WorldField/Grass; `surface.tile_size`
   служит только fallback без world-порта. Пересечение окна сохраняет identity,
   входящий и уходящий периметры одновременно живут до завершения presence.
   Волны гаснут к внутренней границе кольца полосой `wave_fade`.
3. History-window есть только у следа: кольцевой буфер ≤ 32 точек контакта в
   data-field XZ, uniform-массивы, без текстур/RTT. Точка живёт `life_s`.
4. Герой передаёт факт контакта (contact point, направление движения, скорость,
   радиус actor, сила). Вода сама решает, что это касание воды: высота contact
   point над `level` ≤ `touch_height`, inverse Ground Height Mask > 0 (fallback:
   рельеф ниже уровня), скорость ≥ `speed_min`. Телепорт/placement сбрасывает буфер
   (`markHeroPlacementDiscontinuity()` или скачок > `teleport_distance`).
5. Debug — `D` с легендой из реальных channels `debug.channels`: контуры
   нарисованных тайлов (общий chunk-токен near), coverage-culled тайлы в кадре
   (far + крест), точки следа (accent воды), якорь (focus-токен). FFT-текстуры
   runtime-only и не создают debug-каналов или второго owner-а.

## 3. Отсечение и стоимость (обязательное)

- Residency: production focus, а не камера, выбирает canonical окно. Обычный
  переход в соседнюю cell ретаргетит retained records через общий
  `ChunkPresenceLifecycle`; re-entry обратим и не сбрасывает текущую фазу.
  `time | depth | hybrid` и штатная MotionCurve управляют появлением, retirement
  всегда завершается по времени. Телепорт дальше одной cell и смена topology —
  immediate reset. Временный периметр имеет фиксированный reserve и не добавляет
  draw calls.
- Coverage: при включённой canonical маске CPU-кэш берёт максимум воды
  `1 − Ground Height Mask` по `coverage_samples²` точкам на тайл; полностью сухой
  тайл не рисуется. Без маски fallback — минимум высоты относительно
  `level + амплитуда волн + coverage_margin`. Кэш — плотное кольцо M×M без
  аллокаций; неизвестный тайл видим. Смена решётки, travel или mask key сбрасывает
  кэш, `refresh_s` задаёт медленное обновление.
- Frustum: консервативный AABB тайла (спектральная significant height/drift) тестируется по
  единственной `optimizationCamera` owner-update: player/debug-preview — источник
  правды, orbit-camera разработчика и прочие render-pass только наблюдают результат.
- Surface draw: 1 instanced draw тайлов + 1 draw кольца, без отражений сцены,
  depth prepass и второго surface-материала. До main render один global 256²
  dli/waves backend делает 19 проходов; initial spectrum добавляет один проход
  только после Wind/Size. Он не размножается на чанки/камеры и замирает без
  near-чанков в `optimizationCamera`.
- Плавность presence и мягкой Ground Height Mask реализована depth-safe
  world-space coverage dither по undisplaced canonical координате. Это сохраняет
  `depth_write` и не превращает поверхность в сортируемую полупрозрачную сетку;
  дальнее кольцо лежит на 0.002 wu ниже near-чанков во время overlap.
- Surface-фрагмент: одна выборка spectral normal map + след внутри bounding-круга
  + 1 texel рельефа. `count` Gerstner и 3 микроволны работают только в fallback.
- Depth пишется (`depth_write`): screen-облака и spirit видят воду как поверхность
  — иначе CloudScreenPass дорисовал бы небо поверх воды. `polygon_offset −1/−1`
  против z-fighting с пологим берегом на дистанции (near 0.01 / far 20000 без
  log-depth).
- `FrontSide` (`THREE.FrontSide === 0`, cull face 0) — обязательный инвариант.
  Подводная камера не входит в MVP; UI-переключателя double-sided нет.
- Профилировщик (`debug.profiler`): GPU ms через `EXT_disjoint_timer_query_webgl2`
  вокруг FFT и draw'ов воды, CPU ms update/cull, p50/p95 кадра, `Measure A/B` (3 с без
  воды → 3 с с водой). Выключен — нулевая стоимость.
- Master `enabled` по умолчанию `false`; при Off меши невидимы, `update()`
  ничего не считает, demand height texture снят.

## 4. TP-меню

Folder `Water (Вода)`: header `⏻` (master), `ⓘ` с lazy-мониторами (тайлы
нарисовано/всего/frustum/coverage/pending, треугольники, draw calls, точки следа,
источники портов), `↺`, `D` с легендой каналов, `preset` (dropdown), кнопки
`Measure A/B` и `Clear wake`; открытый Folder `Simple Settings` содержит ровно
три физические ручки reference (`Wind`, `Size`, `Choppiness`). Далее Folder
`Surface`, `Waves` (`time_scale`, `direction_deg`, `wind_follow`; Sections Advanced, Wind,
Micro detail), `Color & Light` (`shading` ocean|shallow, Sections Ocean shading,
Body, Sky & Fresnel, Sun, Foam, Distance), `Wake`, `Culling & Budget` (кнопка
Rescan coverage, Section Chunk transition с `mode/time/depth_ch` и штатной
MotionCurve, Sections Coverage, Render с `depth_bias`, Profiler с мониторами).
Каждая группа имеет `↺` и `ⓘ`; русские подписи задаёт
`WaterGuiMeta.ts`. Пресет переписывает блоки in-place, ручная правка → `custom`;
master и `debug` пресетом не меняются. `registerTweakpaneProjectSaveOwner` —
на корневой Folder. Пресеты: `waves_reference` (default), `calm_lake`,
`sea_breeze`, `crystal_shallows`, `storm`, `perf_min`.

## 4a. Вид «как в примере» и масштаб птицы

- Режим `color.shading = ocean` и spectral backend портированы из dli/waves
  (`Resources/waves-master`, MIT; лицензия рядом): fresnel 0.02 + 0.98·(1−N·V)^p,
  sky = fresnel·SKY_HDR, water = (1−fresnel)·ocean_color·SKY_HDR·diffuse,
  цвет = 1−exp(−c·exposure); непрозрачно. SKY_HDR = `sky_color × sky_intensity`
  (manual) или градиент zenith/horizon light-порта × `sky_intensity` (world).
  `waves_reference` ставит Size 250 m, Wind 14.1 m/s под 45°, Choppiness 1.5 и
  точные reference-константы. Первая world-итерация использует 256² вместо
  исходных 512²; алгоритм тот же, следующий quality tier включается после замера.
- `shallow` — прозрачная вода по глубине (shallow/deep/absorption/opacity +
  френель в alpha) для мелководных пресетов.
- Интеграция считает 1 world unit = 1 m: reference-domain 250 m сопоставим с
  шириной v01 ≈ 305 wu, герой ≈ 0.13 wu. FFT displacement не умножается на
  демонстрационный `GEOMETRY_SIZE / SIZE = 8`, потому что demo растягивает один
  период на 2000 m, а проект семплирует период напрямую в canonical field XZ.
- Внутренний ветер (`wind_follow`) по умолчанию выключен: направление и сила
  из `direction_deg`/`wind_speed`; при включении порт World Wind сглаживается 3 с.
  `time_scale 0` замораживает волны и микрорябь (след живёт).

## 5. Проверка

- Включить Water (`⏻`): вода появляется в низинах, скрытых маской земли (v01:
  уровень 0), берег совпадает с рельефом, при полёте не скользит (WORLD_SCROLL и
  автономный дрейф поля).
- `D`: зелёные контуры только у нарисованных тайлов, красные с крестом — coverage
  внутри кадра. При включённом hero debug-preview вращение orbit-camera не меняет
  набор тайлов; вращение игровой камеры меняет frustum. Без preview источником
  становится frame camera. На суше coverage скрывает воду по inverse mask.
- Медленно пересечь границу canonical cell: `чанков появляется/уходит` кратко
  становятся ненулевыми, `presence min` проходит кривую, сплошной резкой полосы
  на воде нет. Остановиться сразу после перехода: `hybrid` завершает появление по
  времени. Вернуться назад до конца fade: тот же record плавно меняет цель без pop.
- В режиме developer orbit двигать только камеру: residency/identity воды и
  счётчики entering/retiring не меняются. Меняться может только frustum-visible.
- Пресеты меняют вид без пересборки; `tile_quads`/`radius_tiles` пересоздают
  геометрию/раскладку без утечек (`renderer.info.memory`).
- След: пролёт над водой на скорости ≥ `speed_min` оставляет кольца/пену, над
  сушей — нет; телепорт не строит мост.
- Профилировщик: `Measure A/B` даёт Δ p50/p95; GPU ms воды на калибровочных
  сценах — см. `NOTES.ru.md`.
- `off`-профиль агента `{"enabled":false}` даёт нулевую стоимость.
