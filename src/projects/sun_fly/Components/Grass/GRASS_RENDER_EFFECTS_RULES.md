# Grass Render Effects Rules

Этот контракт отвечает только за внешний вид уже размещённых травинок: Blade Renderer,
Outline, Grass Wind и цветовые надстройки. Он не владеет root distribution и не пишет
production trail-memory.

Соседние владельцы:

- `GRASS_ROOT_DISTRIBUTION_RULES.md` — canonical roots, Density/Ground masks, LOD и streaming;
- `../../GRASS_TRAIL_RULES.md` — contact producer, trail storage, timings, bend application и seed;
- этот файл — визуальное применение ветра и цвета в Grass material.

## 1. Blade Renderer и Outline

- `Blade Renderer` владеет geometry и одним явным Base Style:
  `Texture`, `Gradient Fill` или `Outline`.
- `Outline` является базовым типом Blade Renderer, а не Color Effect.
- Canonical config пока сохраняет `fill` и `outline.enabled`; UI обязан проецировать
  их в один выбор типа, а не показывать два конфликтующих toggle.
- Неактивные Gradient/Outline controls скрываются, но их значения сохраняются.
- Width и height остаются активными во всех трёх типах.
- Переключение Base Style не меняет roots, interaction atlas или Grass Wind.

### 1.1 Visual Depth A0/A1

- `tree.visual_depth` принадлежит только Grass material/config и не входит в
  root/layout key. Изменение формы, natural edge, texture contrast, root AO или
  side light обновляет uniforms без geometry/chunk rebuild.
- `fast_orientation` — явный A/B: `Off` сохраняет прежний quaternion SLERP,
  `On` использует hemisphere-correct normalized lerp без `acos/sin`. Этот
  переключатель независим от остальных Visual Depth controls.
- Стабильные height/width variation выводятся из уже существующих root-данных.
  Новый random update, кадровая аллокация и отдельный instance seed запрещены.
- Natural edge читает один normalized `Uint8 rootDensity` и меняет только высоту
  на природной effective Density/Ground Mask границе. Chunk, N/M/F, streamed edge
  и camera window никогда не участвуют в height taper.
- Texture contrast, root AO и directional side shading применяются только к Base
  Texture/Gradient до Ambient, Wind Glow, Pressure, Island Influence и Energy.
  Side shading является вычислением существующего Grass shader, а не `Light`,
  shadow map, renderer или дополнительным pass.
- Выключенный shader-эффект обязан завершаться до noise/texture sampling и
  дорогостоящей quaternion/wind работы. `D Off` также не создаёт sampling.
- Ground, Island и legacy fallback используют один shader/material contract.
  Допустимая дополнительная instance memory natural edge — ровно один byte/root.

## 2. Grass Wind

- Canonical художественные параметры живут только в `tree.wind`: `enabled`, Local
  direction/physical speed, phase scale, bend gain, variation, wave scale и smoothing.
  A/B-путь хранится вложенно в `tree.wind.loaded_pose`:
  `enabled`, `max_lean_deg`, `full_lean_speed`, `gust_motion`, `spring`.
- `uTest_1/2/3`, `wind_wave_scale`, `noise_bias` и `flowMul` допускаются только как
  migration aliases и не возвращаются в нормализованный config.
- `Local` сохраняет Grass/Surface вход, `World` читает resolved World Wind, `Blend`
  соединяет их по consumer mix, `Off` даёт нулевую скорость и изгиб.
- В Direct Response physical speed интегрирует непрерывную фазу. В `Loaded Wind Pose`
  physical speed выбирает нагрузку, а скорость художественной фазы ограничена
  `phase_scale`; сильный постоянный ветер не может ускорить tip-noise. Direction,
  speed, bend и wave scale сглаживаются экспоненциально и не входят в root/layout key.
- Wind-domain использует тот же WorldField shift, что и canonical roots. Отдельный
  parallax/world-follow multiplier запрещён: он создаёт скольжение волны по траве.
- При `loaded_pose.enabled = false` `bend_gain` ограничен 60 градусами,
  `variation` меняет только локальную неравномерность, а технический `noise_bias`
  не является художественной настройкой. Этот direct-bend path является рабочим
  базовым откликом при выключенном Loaded Wind Pose.
- Wind Glow использует один цвет и читает динамическую часть уже применённого
  wind envelope. Постоянная loaded-поза сама по себе не вспыхивает; `down_color`,
  `up_color` и `echo` принимаются только как migration aliases и не возвращаются
  в нормализованный config.
- `Loaded Wind Pose` переводит сглаженную physical speed в постоянную нагрузку
  `smoothstep(0, full_lean_speed, speed)`. `max_lean_deg` задаёт абсолютный предел
  до 82 градусов; сильный непрерывный ветер создаёт наклонённое равновесие, а не
  масштабирует всю позу пульсирующим noise.
- `gust_motion` задаёт bounded-диапазон вокруг равновесия. На полной нагрузке
  нижняя граница остаётся положительной: порыв не возвращает траву вертикально и
  не перегибает её против постоянного ветра.
- `spring` использует не более одной детерминированной previous-phase simplex-
  выборки и возвращает травинку к текущему нагруженному равновесию. При `spring = 0`
  эта выборка отсутствует.
- Податливость отдельной травинки выводится только из уже существующих стабильных
  root/height-данных и остаётся в узком диапазоне `0.90..1.08`, чтобы высокий
  наклон не превращал кончики в мерцание. Density, chunk, LOD, camera window,
  новый instance seed и кадровый random запрещены.
- Композиция поз фиксирована:
  `restPose → loaded/direct windPose → mix(windPose, trailPose, contactStrength)`.
  Поэтому уход контакта возвращает траву к текущей ветровой позе, а не к вертикали.

### 2.1 Grass Variation (`tree.variation`)

- Material-only слой поверх размещённой травы: `clumps` (Voronoi по canonical
  root XZ), `micro_wind` (второй масштаб ветра: качка кончиков low+high
  гармоника, поперечная составляющая, «дыхание», бегущая волна, поворот плоскости
  к ветру), `velvet` (псевдообъёмная нормаль жилка/края, нормаль куста,
  half-lambert, блик, бархатный rim, просвечивание, сияние кончиков), `color`
  (три слоя вариации яркости + оттенок куста), `far` (обесцвечивание и подмес
  цвета земли по view depth). Config/normalize/uniforms — `GrassVariationConfig.ts`,
  GUI — `GrassVariationGui.ts` + `GrassVariationGuiMeta.ts`, свет —
  `GrassLightContext.ts`.
- Ни один параметр не входит в root/layout key и не создаёт instance attribute:
  кусты и seed травинки выводятся из canonical root XZ, `offset`, `stretch`,
  `halfRootAngle`; всё применяется uniforms.
- Микроветер читает тот же крупный порыв (`windNoise01`) и уже применённую
  активность ветра (`uWindGlowActivity`): второго wind owner/поля нет; без
  активности блок не делает sin/noise.
- Velvet — вычисление Grass fragment: не Light сцены, не shadow map, не второй
  pass. Свет — `GrassLightContext` (`grass.setLightInput`) или manual азимут/
  возвышение; слои bounded 0..1, screen-композиция, `fade_range` гасит их вдали,
  `tint` подмешивает оттенок травинки. Слой применяется к базовому Texture/
  Gradient до Ambient, Wind Glow, Pressure и Island; Outline его не получает.
- Нормаль и ось ширины проходят те же quaternion-повороты, что позиция
  (direction, yaw кустов/ветра, wind, contact mix), иначе блик расходится с позой.
- Пресеты (`preset`) переписывают пять блоков in-place по образцу `curve_preset`;
  ручная правка → `custom`; master `enabled` пресетом не меняется. `off` гасит
  все блоки одним выбором.
- Uniforms, общие для vertex и fragment (`uVarEnabled`, `uVarVelvetEnabled`),
  объявляются `mediump` во vertex: fragment работает в `precision mediump`.

## 3. Color Effects

Цветовые слои являются надстройками над текущим Blade Renderer и никогда не меняют
геометрию, physics, root layout или production trail:

1. `Ambient Pulse (Legacy)` подмешивается обычным bounded mix к базовому цвету.
2. `Wind Glow` накладывается screen-композицией с коэффициентом `0..1`.
3. `Island Influence` снижается под actual contact:
   `islandVisible = island * (1 - local)`.
4. Pressure/Island сводятся в один bounded-слой и один раз накладываются screen-композицией.

Правила:

- additive-сложение одинаковых цветов выше `1` запрещено;
- каждый слой обязан быть ограничен `0..1` до смешивания;
- выключение одного эффекта не сбрасывает и не перенастраивает остальные;
- `Ambient Pulse` использует собственное время и не называется физическим ветром;
- `Wind Glow` читает динамическую часть resolved Local/World/Blend после smoothing,
  использует один цвет и одну threshold/softness-огибающую. Он не делает phase-echo
  выборок и не переключает цвет на развороте травинки; Wind/Consumer `Off` даёт ноль;
- `Pressure Pulse` имеет два механизма одного owner-config (`pulse.mode`).
  `Press` (default) — состояние: цвет повторяет применённый изгиб (линейно
  отфильтрованный `B`) под гейтом фактического контакта из `A`, поэтому краска
  растёт с `open` и гаснет с `close` синхронно с позой; travel/fade/soft в этом
  режиме не участвуют и скрыты. `Impulse` — событие: разовый конверт по касанию,
  который читает actual-contact `peak/age` из `A`. В обоих режимах predictive
  front из `B` не запускает цвет: без фактического контакта краски нет;
- в `Impulse` тайминги конверта синхронизированы с памятью следа общим
  контрактом связанных чисел: `travel ↔ Timing/open`, `fade ↔ Timing/close`
  (`pulse.travel_link_open` / `pulse.fade_link_close`, по умолчанию включены).
  Ручная правка отвязывает число, `↺` восстанавливает связь; рассинхрон
  «прижимание vs заливка» проверяется графиками `bend applied` / `paint output`
  в Pressure Pulse `ⓘ` — обе кривые собираются с одних и тех же живых текселей;
- `Island Influence` читает готовое поле распространения и не ищет соседние roots в shader.
  `pressure_range.min` — только порог запуска волны. Сила волны ЕДИНАЯ по сессии и
  равна давлению ПЕРВОГО касания (`FLOOR + (1-FLOOR)·pressureK`, `FLOOR` держит слабый
  импульс видимым); итоговая насыщенность = `island.mix × strength`. Пер-кадровое
  давление волну не модулирует (иначе — клеточная мозаика). Заливка равномерна по телу
  (`strength × edge × globalFade`, без гребня), гаснет общим сессионным фейдом, а
  вертикальный reveal корень→кончик остаётся только в 3D-шейдере.

`Pressure Pulse` и `Island Influence` имеют разные цвета. Островной канал является
фоном: `islandVisible = island * (1 - local)`. Материал сводит их в один bounded-слой,
поэтому перекрытие не создаёт яркостный шов, а actual contact имеет приоритет.

## 4. TP-меню

Корневая структура Grass:

- `Blade Renderer` → `Geometry`, явный `Base Style` и только настройки активного типа;
- `Look presets (Образы)` → кнопки-макросы (`GrassLookPresets.ts`), которые
  один раз переписывают `w/h`, цвета, `visual_depth`, `wind`, `wind_glow`,
  `variation` и применяют через `applyRuntimePresetConfig`; состояния не хранят;
- `Variation (Вариативность)` → master `⏻`, `preset`, вложенные `Clumps`,
  `Micro Wind`, `Velvet Light`, `Color Variation`, `Far Simplify` — у каждой
  собственный `⏻`, `ⓘ`, `↺` (см. §2.1);
- Порты наружу (read-only, consumer-ы ничего не пишут в траву): `energySurfacePort`
  (контакт/stamp), `energyTargetPort`, `pulseFrontPort` (`GrassPulseFrontPort.ts` —
  клетки прихода фронта Island Influence; читают розы для роста «волной»),
  `getSmoothedWindDirectionRad()`;
- `Reference Grass (Эталонная трава)` — **не** часть Grass: самостоятельный
  owner `GrassReferenceLayer` (`grass_reference_config`, папка-сосед в Content,
  `⏻` по умолчанию Off, независим от Grass `⏻`): порт r3f-procedural-grass с
  кольцами N/M/F и compute-pass для сравнения вместо/рядом с нашей травой;
  production-траву не меняет (см. `NOTES.ru.md` §2.3);
- `Energy Transfer` → канонические `duration / flow / meet_at` для встречи
  energy-частицы с фронтом окраски травинки;
- `Color Effects` → `Ambient Pulse (Legacy)`, `Wind Glow`, `Pressure Pulse`,
  `Island Influence`;
- `Interaction` → storage/contact/timing/debug;
- `Grass Wind` → только движение травинок от ветра.

`Island Influence` внутри `Color Effects` разделён Section Blade:

- `Propagation` — `radius`, `speed`, `life`;
- `Color Envelope` — `fade_in_time`, `end_falloff_width`, `release_time`;
- `Appearance` — собственные `color`, `mix`;
- `Connectivity & Grid` — production-mask threshold и плотность клеток;
- `Diagnostics` — ленивые runtime-метрики без повторения словаря полей.

Group Info объясняет поток данных и стоимость. Назначение каждого неочевидного control
живёт только в его Field Help; Section Blade имеет собственный локальный Reset.

У каждой самостоятельной сохраняемой группы есть локальный Reset. Header Enable является
единственным каноническим переключателем группы. `D` включает только принадлежащую группе
диагностику и не включает сам эффект.

### 4.1 Energy Transfer

- `tree.energy_transfer` принадлежит Grass. `duration`, `flow` и `meet_at` не
  копируются в EnergyFlow или другой эффект: runtime читает их через
  `GrassEnergySurfacePort`, а чужой GUI ведёт ссылкой в каноническую Folder Grass.
- `flow` имеет только три режима: `tip_to_root`, `root_to_tip`, `meet`.
  `meet_at` читается как нормализованная высота `0 = root, 1 = tip` и показывается
  в GUI только для `meet`.
- Пока Grass shader и world-debug ещё не потребляют transfer, Folder не получает
  ложные Enable или `D`. Добавить их можно только вместе с реальным consumer и
  coverage ledger.
- `GrassEnergySurfacePort` публикуется после production Interaction update и
  содержит resolved radius/softness/pressure, actual stamp strength, позицию,
  скорость и chunk identity. Debug state не является источником этого порта.
- `GrassEnergyTargetPort` выполняет запрос только по retained production chunks,
  пересекающим search radius, и не сканирует roots в обычном frame update.
  Handle использует `(chunkX, chunkZ, candidateIndex, topologyRevision)`, а не
  compact instance index. Resolve детерминированно восстанавливает root и
  проверяет Density × Ground Mask.
- Target-порт заполняет три caller-owned точки без аллокаций: статические
  `rootPosition`, `tipPosition` и выбранную `position`. Для `meet` выбранная
  точка находится на `meet_at`, для остальных режимов — на tip. Точный
  wind/contact-bent tip появится только после выделения общей GLSL-деформации
  Grass; CPU-копия shader-формулы запрещена.

## 5. Debug и производительность

- Существующие Contact Trail и Island Influence каналы остаются в общем Debug Map Dock.
- Тяжёлый Interaction preview plane остаётся отдельным явным debug-режимом; заменять или
  автоматически включать его world-space линиями запрещено.
- World-space Contact Footprint debug переиспользует один набор line geometry/material и
  не создаёт canvas, renderer или update loop.
- Метрики Pressure/Island собираются только при раскрытом локальном Info.
- Выключенный Island Influence освобождает полноразмерную texture и рабочие arrays,
  оставляя только `1x1` fallback.
- Sparse Contact Debug публикуется через стабильный `debugGizmoProvider`: point,
  core/soft bounds, forward/motion vectors и height/speed/pressure/close gauges
  используют только production runtime values. Dense tiles, roots и island records
  остаются WorldLayer/Debug Map backend и не превращаются в пообъектные scene gizmos.
- Contact-датумы разделены между двумя renderer-ами без дублирования. Общий
  scene host рисует sparse линии, reach-цилиндр и заполняемые шкалы; двухцветный
  градиентный Stamp gradient (диск фактической записи, front-сектор цветом
  упреждения) принадлежит `GrassInteractionContactDebugView` и живёт под тем же
  `Contact Footprint D`. Заливка — независимый канал легенды
  (`preview.contact_fill`), выключаемый и из агрегированной легенды корневого
  Grass `D`. После `setDebugGizmoHostAttached(true)` view скрывает только
  продублированные host-ом линии, но не заливку; без host view остаётся полным
  fallback. `D Off` не вызывает sampling surface и не собирает snapshot.
- `GRASS_DEBUG_COVERAGE` хранится рядом с Grass debug metadata и связывает поле,
  production consumer и фактический backend (`gizmo / map / dense`).

## 6. Проверка

- Base Style однозначно выбирает Texture, Gradient Fill или Outline и сохраняет неактивные значения.
- Включение/выключение любого Color Effect не меняет bend и root count.
- Одинаковый цвет Pressure + Island не даёт скачка яркости выше bounded результата.
- `front_fade > 0` может наклонить траву впереди, но Pressure/Island до actual contact там остаются нулевыми.
- Wind и все эффекты не увеличивают Grass layout rebuild counter.
- При Loaded Wind Pose Off работает direct-bend baseline. При On постоянный
  сильный ветер не пересекает нулевой угол, `spring = 0` не делает previous-phase
  sample, а contact release возвращается в loaded windPose.
- При выключенных `D` отсутствуют preview sampling и обновление debug canvas.
- Legacy/Fast orientation сравниваются при одинаковых roots и camera path; draw
  calls, triangles и layout rebuild counter не меняются.
- После `WORLD_SCROLL` width/height/rootDensity того же canonical root остаются
  детерминированными, а natural edge не проявляет границы chunk/LOD/window.
- A1 не добавляет shadow caster, свет, render pass или draw call; p50/p95
  сравниваются с тем же профилем и одинаковым состоянием эффектов.
