# Grass Variation + Roses — рабочие заметки (2026-08-17)

Заметки к задаче «трава перестаёт быть однородной»: что выяснено из исследования
False Earth, что и почему взято, как устроено, что осталось интегратору.
Устойчивые контракты — в `GRASS_RENDER_EFFECTS_RULES.md` (§2.1, §4) и
`../Roses/ROSES_RULES.ru.md`; здесь — ход мысли и решения.

## 1. Что выписано из задачи Codex 019ffd5a «Изучить траву и эффекты False Earth»

Codex (2026-08-14) сравнил живое демо и `main` двух репозиториев Ming-Jyun Hung
(оба MIT): [false-earth](https://github.com/momentchan/false-earth) (WebGPU/TSL,
трава 1024×1024 candidates + compute, VAT-розы, cosmic beams) и
[r3f-procedural-grass](https://github.com/momentchan/r3f-procedural-grass)
(WebGL-предшественник, только трава, формулы Ghost of Tsushima). Выводы, которые
принял за основу:

- У нас уже сильнее размещение (`Density × Ground Mask`, стабильные roots, N/M/F,
  streaming) и след (actor-контакт, persistent trail). Слабее — «оптика»: цвет
  почти не знает угла травинки к камере и свету, поэтому сильный ветер меняет
  силуэт, но не рождает «бархатную волну».
- «Разное отражение» там — не карта и не физика, а: изгиб + разворот травинки
  по ветру, деформированная нормаль через материал, PBR/HDR, high-frequency
  flutter только на кончиках, Voronoi-кластеры, Bloom/DoF. Shadow map у их травы
  выключены (`castShadow=false`) — «тени ветра» это нормали и AO.
- Что переносить (по Codex): (1) двухмасштабный ветер — крупная волна + мелкая
  качка кончиков с поперечной составляющей; (2) velvet lighting в текущем
  материале — деформированная нормаль, view-dependent sheen/specular, backlight,
  без нового pass/shadow; (3) Voronoi-кластеры поверх canonical roots (три уровня
  поворота, диапазоны высота/ширина/изгиб, псевдотолщина); (4) три слоя вариации
  цвета + ослабление шума вдали; (5) VAT-lifecycle цветов grow/hold/die через
  instanced attributes, ring pool, spawn по событию, две LOD; (6) событийная схема
  `Impact → Grass pulse + Flower spawn`; (7) опциональный контакт цветов
  (обволакивание capsule, а не коллайдеры).
- Что не переносить: полный WebGPU runtime травы, compute-pass каждый кадр,
  «LOD со складыванием вершин», второй wind owner/density map, character
  controller, sky (наше объёмнее). Астронавт — CGTrader, использовать нельзя;
  ассеты роз/HDR/starmap — только после инвентаризации.
- Оценка Codex: качественная вариация травы 1–2 недели; трава + капли + рост
  цветов + контакт как вертикальный срез 4–7 недель.

## 2. Что сделано и что откуда взято

Источники лежат в `Resources/r3f-procedural-grass-main.zip` (67 KB, целиком) и
`Resources/false-earth-main.zip` (56 MB — исходники и ассеты роз/HDR/аудио, БЕЗ
`public/models/*` и текстур скафандра астронавта: README запрещает их
использование без лицензии). Распакованные копии в `Resources/` не держать: в
`tsconfig.json` нет `include`, и `.tsx` источники попадали в общий `tsc`
(433 ошибки вместо 17 базовых). Лицензии — `LICENSE.momentchan-r3f-procedural-grass.txt`
и `LICENSE.momentchan-false-earth.txt` рядом с кодом Grass и Roses, с указанием,
какие именно формулы адаптированы (файлы не копировались).

### 2.1 Grass Variation (`tree.variation`)

Файлы: `GrassVariationConfig.ts` (типы, лимиты, пресеты, normalize, in-place
assign, uniforms create/apply), `GrassVariationGuiMeta.ts`, `GrassVariationGui.ts`
(builder Folder `Variation (Вариативность)`), `GrassLightContext.ts` (light-port),
правки `GrassConfig.ts` (поле `variation`), `Grass.ts` (~30 строк: identity
блока в `_normalizeConfig`, uniforms в `initWeed`, apply в `update`,
`setLightInput`, монтирование GUI после Blade Renderer), `GrassGuiNavigation.ts`
(две `↗`-цели), GLSL `shaders/grass/vertex.glsl` и `fragment.glsl` (блоки
`Grass Variation`).

Пять блоков с собственным `⏻`, общий master `⏻` и `preset`:

| Блок | Откуда | Как встроено |
|---|---|---|
| Clumps | r3f `grassComputeShader.glsl`: Voronoi 3×3, per-clump height/width/bend, три уровня yaw | считается во vertex shader из canonical root XZ (`tOffset`), без instance attribute; hash с периодом 512 клеток; height/width множат `bladeHeightScale/WidthScale`, bend множит `windBendAngle`, `edge_fade` опускает травинки у края |
| Micro Wind | r3f/False Earth `applyWindSway`: low+high гармоника, cross-wind, gust breathing, travelling wave; `applyWindFacing` | смещение `windPosition` кончика ∝ `frc²`, амплитуда = flutter × высота × активность ветра × (0.35..1 по крупному `windNoise01`) — второе поле ветра не создаётся; facing поворачивает `restPosition` (ближайшей гранью) |
| Velvet Light | r3f `grassFragment.glsl`: midrib/rim нормаль, clump normal, backlight; False Earth: AO→roughness | нормаль и ось ширины проходят те же quaternion-повороты, что позиция (direction, yaw, wind, contact); half-lambert + Blinn-Phong + sheen `pow(1-N·V, p)` + backlight; screen-композиция bounded слоёв; свет из `GrassLightContext` или manual азимут/возвышение |
| Color Variation | r3f: bladeSeed/clumpSeed/inner ranges | три множителя + hue rotate по seed куста; blade seed из существующих `offset/stretch/halfRootAngle` (новых attribute нет) |
| Far Simplify | r3f: distFade desaturate + mixToGround | по view depth (`-mvPosition.z`), не по LOD |

Решения, принятые по браузерной проверке (профиль `claude-grass-variation`,
target 3379):

- Первый прогон дал белёсую пелену вдали: sheen/backlight под скользящими углами
  суммируются, а screen почти белого света обесцвечивает зелень. Добавлены
  `velvet.fade_range` (световые слои гаснут по view depth 12→40) и `velvet.tint`
  (световой слой подкрашивается оттенком травинки, 0.6), дефолты meadow смягчены
  (sheen 0.22, specular 0.1, backlight 0.15, diffuse 0.4).
- Master `enabled` по умолчанию `false` (по решению пользователя после первого
  просмотра: результат «не тот»): без клика трава бит-в-бит прежняя, строка
  `gl_Position` не менялась, все ветки за `uVarEnabled`. Пресет `off` гасит все
  пять блоков одним выбором.
- Uniform `uVarWindActivity` берётся из уже вычисленного `uWindGlowActivity`
  (нагрузка Loaded Pose или нормированный direct bend): единственный источник
  активности, без второй wind-логики.
- Precision: uniforms, общие для стадий (`uVarEnabled`, `uVarVelvetEnabled`),
  объявлены `mediump` во vertex, чтобы совпасть с `precision mediump` fragment
  (иначе link error, как было у `uRoseTime`).
- Все три варианта defines (legacy / CAMERA_TILE / ISLAND_SURFACE) компилируются
  и линкуются (проверено WebGL2 на странице). MAX_VARYING_VECTORS 30, добавлено
  4 vec4 varying.
- Пресеты — по образцу `curve_preset`: выбор переписывает блоки in-place, ручная
  правка любого поля → `custom`; master пресетом не меняется.

### 2.2 Roses (`Components/Roses/`)

Файлы: `Roses.ts` (owner-Group), `RosesConfig.ts`, `RosesContext.ts` (порты мир/
ветер/контакт/свет со stub-ами), `RosesGeometry.ts` (процедурная роза),
`RosesMaterial.ts` (RawShaderMaterial + WorldField GLSL), `shaders/roses.vert|frag.glsl`,
`RosesGui.ts`, `RosesGuiMeta.ts`, `RosesWorldAdapters.ts` (мосты MorphMesh/WorldWind/
Hero/свет по образцу `GrassEnergyFlowAdapter`), `index.ts`, `ROSES_RULES.ru.md`,
`LICENSE.momentchan-false-earth.txt`.

- Взято из False Earth: lifecycle delay→grow→hold→die с per-seed длительностями,
  ring-pool спавн и burst по точке, push/flatten от actor, fresnel + бегущая
  волна emissive, качание верхушки ∝ высота × ветер. Не взято: VAT-текстуры и
  меши роз (ассеты не инвентаризованы), compute LOD routing.
- Роза процедурная (стебель из двух лент, два листа, бутон, 15 лепестков в трёх
  кольцах в закрытой позе; ~172 вершины, ~150 треугольников). Раскрытие/увядание
  — вращение частей вокруг per-vertex оси через pivot во vertex shader.
- Позиции — canonical data-field XZ порта мира, высота — на GPU через
  `getPosInMesh` (те же партиалы, что трава): розы стоят на живом рельефе и
  переживают WORLD_SCROLL. Проверено в браузере: при полёте птицы розы остаются
  на месте, world = field + `dataFieldToWorldPosition(0,0)`.
- Master `enabled` по умолчанию `false` (новая система в мире; включает
  пользователь/пресет мира). Пресеты: `meadow_roses`, `dense_bed`, `night_neon`,
  `wild_white`, `burst_only`.
- «Среди травы»: `sampleSpawnMask` порта = Ground Height Mask × effective Grass
  density (адаптер `createMorphMeshRosesWorldContext(morphMesh, { grass })`).

### 2.3 Grass Reference Layer (`grass_reference_config`) — эталон отдельным слоем

По замечанию пользователя («эффект вообще не тот» → «сделать траву отдельным
объектом», затем «отдельным слоем, чтобы выключить одну и включить другую,
с кольцами N/M/F и оптимизацией») собран прямой порт r3f-procedural-grass
**самостоятельным owner-ом**: `GrassReferenceLayer.ts` (Group в mainGroup рядом с
Grass, свой ⏻/storage key/update), `GrassReferenceConfig.ts` (кольца, пресеты,
`applyGrassReferenceRingsFromGrassBudgets`), `GrassReferenceGui.ts`,
`GrassReferenceGuiMeta.ts`, `shaders/grass/reference_compute.glsl` (compute-pass),
`reference_vertex.glsl`, `reference_fragment.glsl`. Из Grass вынесен целиком:
`gras_config` больше не содержит `tree.reference`, Grass ⏻ и Reference ⏻
независимы — можно выключить нашу траву и смотреть эталон вместо неё.

- Где: TP-меню → `~ World ~` → Content → папка **`Reference Grass (Эталонная
  трава)`** рядом с Grass; ⏻ в заголовке (по умолчанию Off), `preset`
  (`r3f_default` = Leva-дефолты оригинала, один патч 20 м/41 травинок на м²;
  `three_rings` — три кольца 12.5/25/60 м; `dense_low`, `tall_sparse`,
  `night_soft`), `Placement → offset` (x/z рядом, y выше/ниже рельефа),
  `Rings N/M/F` (на кольцо: enabled/radius/density/segments; `ring_fade`;
  кнопка **Sync rings from Grass** — радиусы = половина окон `ch_size_c /
  mid_ch_size / ch_size`, плотность = `*_per_chunk / chunk²`, cull/LOD/fade
  раздвигаются под дальнее кольцо; в ⓘ кольца — grid/травинок/треугольников/шаг/cap).
- Кольца: три вложенных annulus-а вокруг якоря `GrassWorldContext.getAnchorPosition`
  (production focus/герой); каждое — своя instanced-сетка (`grid = 2·radius·√density`,
  cap 512² = 262 144 травинок; монитор `capped`) и свой compute-pass; presence
  кольца гаснет на границах на `ring_fade`; Voronoi/hash считаются по data-field,
  поэтому узор кустов непрерывен между кольцами и не ползёт при WORLD_SCROLL
  (origin snap-ится к шагу своей сетки). Сегменты травинки на кольцо (14/8/4)
  — как LOD-профили False Earth.
- Compute-pass как в оригинале (шаг C): `ShaderMaterial` GLSL3 в
  `WebGLRenderTarget({count: 4})` размером grid×grid (float, fallback half float
  без `EXT_color_buffer_float`): texel = травинка → (height, width, bend, type),
  (toCenter, presence, clumpSeed), (facing01, bladeHash, windStrength, groundY),
  (terrainNormal.xz, ringPresence). Voronoi 3×3, fbm ветра, поворот к ветру и
  три выборки высоты WorldField делаются один раз на травинку; vertex shader
  читает четыре `texelFetch` по `gl_InstanceID` (instance-атрибутов нет) и
  считает только Bezier/качание/LOD-складывание/cull/псевдотолщину. Vertex-цена
  упала примерно в 10–20 раз против первого патча (там всё считалось на каждую
  из 30 вершин).
- Освещение — `MeshStandardMaterial` сцены через `onBeforeCompile` (spot/ambient
  и `scene.environment`, если есть): заменены chunks `beginnormal_vertex`
  (вся геометрия травинки), `begin_vertex`, `defaultnormal_vertex`, `project_vertex`,
  `worldpos_vertex` (позиции в мире, матрица родителя игнорируется), во fragment
  — `color_fragment` (цвет r3f) и `normal_fragment_begin` (нормаль освещения во
  view space, к камере). Roughness/metalness/envMapIntensity/emissive — из
  config; в оригинале был HDR + вращающийся DirectionalLight, поэтому при
  metalness 0.5 без окружения трава темнее — крутить `Lighting`. Light-port —
  первый включённый Scene Light (App `_createSceneSunLightSource`).
- Ветер: `follow_grass_wind` берёт `grass.getSmoothedWindDirectionRad()`
  (null, если Grass или его ветер выключены → свой `direction_deg`, факт в ⓘ).
- fbm2/utility r3f-gist в архиве отсутствуют (submodule) — заменены 4 октавами
  нашего `snoise` и своими rotate2D/rotateAxis/remap.
- Стоимость: сумма grid² по кольцам × segments × 2 треугольника + три маленьких
  compute-прохода; `three_rings` ≈ 30k + 15k + 15k травинок. Дальше cull.max
  травинки прореживаются до нуля — для дальних колец `Performance → cull`
  раздвигать (пресет three_rings и Sync это делают).
- Вторая итерация по отзыву пользователя (2026-08-17, «не похожа на оригинал,
  симметрична кусками, трясётся при движении, зависит от нашего света»):
  - `Lighting → mode: own` (дефолт) — собственное освещение в шейдере
    (hemisphere небо/земля + wrap-diffuse солнце + Blinn-Phong блик), вставлено
    перед `<opaque_fragment>` и переписывает `outgoingLight`; не зависит от
    Scene Lights/AmbLight, ближе к HDR + DirectionalLight оригинала. `scene` —
    прежний MeshStandardMaterial. `light_source` дефолт `manual` (азимут 135°/40°).
  - Hash-период 512 м (`refWrap`) для всех hash-входов compute и jitter vertex:
    в оригинале координаты внутри 20-метрового патча, у нас data-field сотни
    метров — sin-hash в fp32 деградировал (одинаковые повороты «кусками»).
  - LOD-складывание — непрерывный `mix` по всему диапазону `lod` вместо
    бинарного `step` (при движении камеры травинки на границе LOD щёлкали).
    Оставшиеся кандидаты тряски — cull-прореживание (по камере, как в оригинале)
    и `thickness` (view-dependent); диагностика: `follow_anchor` off,
    `lod`/`cull` далеко, `thickness` 0.
  - `Hero Contact (Изгиб от героя)`: порт актёра (тот же
    `getGrassInteractionState`, что у травы/роз) → uniform `uRefContact`
    (XZ, радиус × scale, сила = pressure или высота над поверхностью); в vertex
    травинки в радиусе отклоняются от героя (`push`, ∝ t²·height) и приминаются
    (`flatten`). Монитор «контакт · факт».
- Третья итерация («моргает туда-сюда при движении, густо слева — редко справа»):
  - **Причина мигания найдена и устранена**: hash-и травинки считались от
    непрерывной координаты `rootField = origin + gridOffset + jitter`; при
    каждом snap origin та же физическая травинка получала root с ошибкой fp32
    ~1e-4, а `fract(sin(x·43758))` превращал её в совершенно другие
    высоту/ширину/поворот → мигание на каждом шаге сетки. Теперь root =
    `cellIndex·spacing + jitter(cellIndex)`, где `uRefOriginCell` и индексы
    сетки — точные целые (uniform целых значений), а все per-blade hash-и —
    целочисленный PCG (`refCellHash`) от индекса клетки / id Voronoi-клетки.
    Проверено readback-ом compute-текстур: при сдвиге origin на 5×4 клеток все
    четыре текстуры бит-в-бит совпадают для одинаковых физических клеток
    (при фиксированном направлении ветра). `refWrap` 512 м остался только для
    Voronoi-координат.
  - `Performance → distance_from: anchor` (дефолт) — cull, растворение, clump
    normal и затухание ветра считаются от героя, а не от камеры: с дальней
    dev-камерой прореживание по камере давало «густо с одной стороны, редко с
    другой» относительно героя (кольца при этом центрированы на герое —
    проверено: anchor = production focus = позиция героя). LOD-складывание —
    всегда по камере. `camera` — как в оригинале.

### 2.4 Roses ← Grass touch (`contact_spawn`)

Схема Codex/False Earth «impact → закраска травы → рост цветов → увядание»:
`Roses/RosesGrassSpawnAdapter.ts` (`RosesGrassContactSpawner`) читает тот же
`grass.energySurfacePort`, что EnergyFlow (точка, радиус, фактический production
stamp закраски `strength`), и при stamp ≥ `pressure_threshold` вызывает
`roses.spawnBurst(x, z, radius·radius_scale, count)` вдоль пути контакта — не
чаще `cooldown_s`, не ближе `min_distance` к прошлому burst-у, пока живых роз
меньше `pool_share`·capacity. Дальше розы живут обычным lifecycle grow → hold →
die (увядание = «снова закрашиваются»). Папка Roses → `Grass Touch Growth (Рост
от касания травы)` со своим ⏻; мониторы `трава · порт`, `burst-ов от касания`.
Grass ничего не знает о розах: связь только через уже существующий порт.

Вторая итерация (отзыв «розы в 5 раз больше птицы, растут просто вокруг, не
волной»):

- Масштаб: `size` всегда масштабировал бутон/лепестки/листья/толщину стебля
  (лепесток 0.5 × size), стебель — отдельно `stem_height`; дефолт 0.8–1.25 давал
  головку ~1 м. Новые дефолты: `size` 0.28–0.4 (головка 14–20 см), `stem_height`
  0.5–0.8; подписи GUI уточнены («масштаб бутона»).
- «Растут вокруг» — это `Spawn → ambient_enabled` (постоянный посев 96 роз в
  кольце 2–26 м); для роста только от касания его нужно выключить (или пресет
  `burst_only`).
- `contact_spawn.mode`: `wave` (дефолт) — по фронту закраски Island Influence:
  Grass публикует read-only `pulseFrontPort` (`GrassPulseFrontPort.ts` поверх
  `GrassPulsePropagationField.forEachArrivedBetween(since, until, visit)` —
  клетки, куда волна дошла за интервал, сила = запись × edge-профиль);
  адаптер раз в 0.08 с обходит новые клетки, с вероятностью `wave_chance`
  сеет розу (`spawnAtField`, jitter внутри клетки, `min_spacing`, `pool_share`);
  требует Grass → Interaction → Pressure Pulse → Island Influence (монитор
  называет причину). `touch` — прежние burst-ы в точке контакта.
- `motion.wind_source`: `local` (дефолт) — собственное качание False Earth по
  `local_direction_deg/local_speed`, `world` — World Wind порта.
- Проверено в браузере: порт фронта отдаёт клетки (0.625 м) с приходом волны,
  адаптер сеет по ним (54 розы за первый тик при chance 0.12 на 556 клеток),
  `spawnAtField` уважает маску и spacing.

### 2.5 Look presets (`Grass → Look presets (Образы)`)

По просьбе «комплексная настройка пресетами, без больших кусков кода»:
`GrassLookPresets.ts` — три кнопки-образа в корне Grass, каждая один раз
переписывает набор production-полей `tree.w/h`, `color_b/color_t`,
`visual_depth`, `wind` (bend/variation/wave/Loaded Pose), `wind_glow` и блок
`variation`, затем `applyRuntimePresetConfig(paths)` + save + refresh GUI.
Образы: `SunFly default` (назад к дефолтам, Variation off), `False Earth`
(тонкие тёмно-зелёные травинки, тяжёлый наклон с Loaded Pose, без Wind Glow,
Variation velvet_wind + кусты + спокойный микроветер — блик уходит, когда
травинка гнётся), `Ghost of Tsushima / r3f` (выше, кустами, жёлто-зелёная,
Wind Glow гребнем, wild_clumps + velvet). Плотность и Interaction не трогают;
сохраняемого состояния нет (явные действия по правилам TP-меню); что именно
переписано — в ⓘ и `GRASS_LOOK_PRESETS[*].paths`.

## 3. Регистрация (сделано интегратором по разрешению пользователя)

Пользователь разрешил «делать без хаков, как советуешь», поэтому регистрация
выполнена в общих файлах (минимально, по образцу EnergyFlow):

- `RuntimeConfig/SunFlyStorageKeys.ts`: `grassReference: "grass_reference_config"`,
  `roses: "roses_config"`.
- `Sun-FlayApp.ts`: создание `GrassReferenceLayer` и `Roses` после EnergyFlow
  (порты: `_grassWorldContext`, MorphMesh/WorldWind/Hero адаптеры роз,
  `_createSceneSunLightSource()` — первый включённый Scene Light как «солнце»,
  `getGrassWindDirectionRad`, `getGrassBudgets` = `_readGrassBudgetsForReference()`),
  `mainGroup.add`, `update` после `grass.update` (`grassReference.update(renderer,
  delta, elapsed)`, `roses.update`, `_rosesSpawner.update`), GUI-папки в Content
  рядом с Grass (`addGrassReferenceGui`, `addRosesGui`, `onCommit → options.Set`),
  dispose, скрытие в World Map, `_rosesSpawner.reset()` при телепорте героя.
- `RuntimeConfig/SunFlyPresetAdapters.ts`: adapters `sunfly.grass-reference`
  и `sunfly.roses` (`discrete`, normalize через overlay + in-place normalize,
  apply/rollback = `applyConfig()`).
- `saves/ProjectSaveCatalog.ts`: defaults обоих ключей для старых Project Save.
- Grass: `getSmoothedWindDirectionRad()` (публичный getter для consumer-ов).

- `AGENTS.md`: карта storage-ключей дополнена (`grass_reference_config`,
  `roses_config` — оба Off по умолчанию).

Осталось по желанию: off-патчи в `tmp/agent-profiles/example-minimal.json`
(не нужны — дефолт Off), строка про `Components/Roses` в `PROJECT_RULES.ru.md`,
Quick Control цели, `SunFlyPresetCapabilities` для `continuous` полей. Grass Variation регистрации не требует (часть
`gras_config`); light-port Grass (`setLightInput`) не подключён — Velvet Light
работает от manual азимута.

## 4. Проверки

Проверка в браузере (target пользователя 3379, профиль
`tmp/agent-profiles/claude-grass-variation.json`: трава + World Wind, остальное
выключено): shader `Grass:CameraTileSurface` компилируется без diagnostics;
A/B `variation.enabled` off/on на паузе кадра — однородная зелень против
вариации яркости/поворотов/микрокачки; пресеты `wild_clumps` (кусты с
прогалинами), `night_glow` (сияние кончиков), `off`/`meadow` — переключаются из
select TP-меню, значение пишется в `Sun-Flay-gras_config`; ручная правка
`cell_size` → `custom`; русские подписи полей проставились автоматически.
Roses проверены временным хуком (удалён): пул 384→512, ambient 120 роз среди
травы, burst 48, `night_neon`, шейдер без diagnostics после фикса precision.

Не проверено: основной standalone с физическим `v01` (по AGENTS.md сначала он —
профиль с `ch_size` дефолтов не репрезентативен по масштабу/памяти); Grass on
Islands визуально (только компиляция варианта); Roses в production-композиции
(нужна регистрация из §3); стоимость кадра на полной сцене.

Дополнительные проверки кода: `npx tsc --noEmit` — 17 базовых ошибок
(`Editor.ts`, `Spline.ts`, `node_modules`), новых нет; сборка target `ok`.

Проверка слоёв (2026-08-17, профиль `claude-grass-variation`, пане браузера,
кадры вручную `app.draw`): программы `Grass:ReferenceCompute:*` и
`Grass:ReferenceLayer:*` компилируются без diagnostics и делятся одним
program на три кольца; `three_rings` = 145k травинок / 2.3M треугольников /
3 draw calls, кадр (CPU+`gl.finish`) 21 мс против 12 мс без слоя на этой
машине; Grass ⏻ off + Reference ⏻ on — виден только эталон, обратно — только
наша трава; «Sync rings from Grass» даёт 12.5/22.5/77.5 м при 134/59/12.6 на м²
(дальнее кольцо упирается в cap 512² → монитор `capped`, ≈466k травинок —
наши бюджеты в разы плотнее r3f). Roses: `Roses:PoolMaterial` без diagnostics,
burst у якоря 48, рост от касания сработал сам (герой стоит на траве, stamp
1.00 → 1 burst / 10 роз, монитор «трава · порт»). Watcher webpack после
переименования файлов держал устаревшие ts-loader ошибки — помог перезапуск
target через Dev Control (`POST /api/target/restart`).

## 5. False Earth — исходники, розы, что НЕ взято, план (2026-08-17)

Исходники теперь лежат распакованными рядом (git clone, не перекачивать):
`Resources/false-earth` (main + submodule `packages/three-core` с VAT-хелперами,
165 MB: `public/vat`, `public/textures`, `public/models` (астронавт — CGTrader,
в проект НЕ копировать), `public/audio`, HDR/starmap) и `Resources/r3f-procedural-grass`.
Оба добавлены в `tsconfig.exclude` (TSX/TSL под vite не должны попадать в наш
typecheck) и в `.gitignore`; старые zip удалены. Запуск оригинала: `npm i && npm run dev`
в `Resources/false-earth` (HTTPS, WebGPU).

### 5.1 Ассеты роз (public/vat, public/textures/Rose)

- `Rose.glb` (242 KB, LOD0 ≤ 5 м) и `RoseLowPoly.glb` (95 KB, дальше 5 м) — mesh
  с vertex-color маркировкой частей (лепесток 0.7 / стебель 0 / лист 1), UV0
  под текстуры лепестка, UV1 — адрес вершины в VAT-текстуре.
- VAT (Unity-раскладка): `Rose_pos.exr` (720×671 float, 142 кадра, padding 2,
  7.7 MB) + `Rose_nrm.png` (oct-encoded нормали); LowPoly — 576×331 (3 MB).
  Кадр 0..1 = раскрытие бутона; lifecycle FE: delay → grow (0→1) → keep (1) →
  die (1→0, анимация назад).
- Текстуры: `Rose_Petal_Diff` (png 10 MB / ktx2 6 MB), `Rose_Petal_Normal`
  (png/ktx2), `Rose_Outline` (png/ktx2, затемняет края), `Rose_Petal_Translucent.png`,
  `Rose_Petal_rough invert.png`, `flower_edge.png`. Лицензия MIT + attribution
  автору (пользователь договаривается отдельно).

### 5.2 Как розы устроены в FE (`src/components/Rose`, `packages/three-core/src/vat`)

- Спавн: событие `beam:hit` (удар космического луча) → `spawn(pos, 256, radius)`
  в GPU-пул (atomic ring index); никакого спавна от контакта персонажа нет —
  персонаж только толкает розы и траву. Наш аналог impact — контакт/фронт закраски.
- Update-compute: age по seed-длительностям (Leva: grow 2–5, keep 2–5, die 2–5),
  frame по фазе, frustum/radius cull, LOD-routing в два draw-буфера.
- Материал (`MeshStandardNodeMaterial`): VAT-позиция и нормаль по UV1+frame,
  scale 8–20 (их единицы), поворот по seed с 20 % довороту к персонажу в 3 м,
  наклон по нормали рельефа, **качание** — сдвиг частей выше 8 см на
  `windDir × windStrength(fbm) × 0.2` (плавная волна, не осцилляция),
  **толчок** — в радиусе 1 м от персонажа сдвиг от него на до 0.4 м и вниз
  (`smoothstep(1, 0.2, dist)`), плавно и без дрожи; цвет лепестка из текстуры ×
  outline × шум, hue-shift по seed и глобальный, стебель/лист — шум между двумя
  зелёными; normal map; emissive — fresnel + бегущая волна; fade при progress > 0.8.

### 5.3 Что я НЕ взяла из оригинала (честный список)

- Розы: сам mesh и VAT-анимация (у нас процедурная роза), текстуры лепестков /
  outline / normal map, hue-shift по текстуре, доворот к персонажу, модель
  качания (сдвиг по полю ветра) и модель толчка (гладкий radial push, у нас
  сила зависела от pressure и дрожала), два LOD-меша, GPU-cull.
  Взято: lifecycle grow/hold/die, ring-pool, fresnel + волна emissive, идея
  «impact → рост».
- Трава: в production-траву — только Variation (кусты/микроветер/velvet/цвет);
  в эталон — весь compute/материал r3f + из FE PCG-hash и целочисленный grid
  index (после бага с миганием), push персонажа, LOD-сегменты 14/8/4.
  Не взято: indirect draw buffers (WebGPU), terrain FBM (у нас WorldField).
- Совсем не трогала: cosmic beams (источник impact), их post FX (Bloom/DoF/SMAA
  — у нас свои), audio (шаги/поле/волна), персонаж, HDR-окружение (вместо него
  режим own у эталона), starmap.

### 5.4 План (предложение)

1. **VAT-розы FE как источник в нашем owner Roses** (`source: procedural |
   false_earth_vat`, тест): копия ассетов в `public/assets/roses/false-earth/`
   (glb + exr + nrm.png + png-текстуры; ktx2 позже, когда появится KTX2Loader в
   пайплайне), `EXRLoader`/`GLTFLoader`/`TextureLoader` (есть в three r169),
   геометрия из GLB (position/uv/uv1/color) + наши instance-атрибуты
   (`iField/iSeed/iTiming`), vertex: frame из timing (grow 0→1 / hold 1 / die 1→0),
   VAT-позиция и oct-нормаль, scale, yaw + доворот к герою, наклон по рельефу,
   качание FE по полю ветра (`wind_source` local/world), толчок FE (radial,
   плавный, от позиции героя, не от pressure), высота через `getPosInMesh`;
   fragment: petal texture × outline × noise, стебель/лист зелёные, hue-shift,
   normal map, наш свет (half-lambert + backlight) + fresnel/wave emissive.
   LOD: сначала один mesh на выбор (`vat_mesh: high | low`), потом routing по
   дистанции. Оценка: 1–1.5 дня. LICENSE-файл рядом уже есть (false-earth).
2. **Процедурные розы — сразу**: качание стебля Bezier по ветру и толчок как в
   FE (по расстоянию до героя, сглаженный, без pressure) — 2–3 часа; уберёт
   «фризит и дёргается».
3. Позже: звук (шаги по траве/поле — `public/audio`), beams как источник impact,
   переход на другие растения (тот же VAT-путь: любой mesh + pos/nrm текстуры
   с meta.json — конвейер FE/Unity VAT).

### 5.5 Сделано по плану «полностью повторить оригинал» (2026-08-17, вечер)

- **VAT-розы False Earth** — `Roses` получил `source: procedural | false_earth_vat`
  (дефолт VAT): `RosesVatAssets.ts` (GLTFLoader/EXRLoader(HalfFloat)/TextureLoader,
  кэш модуля, `maxHeightUnits` из EXR), `shaders/roses_vat.vert|frag.glsl`,
  `createRosesVatMaterial` (uniform-объекты общие с процедурным материалом),
  два LOD-меша поверх тех же instance-атрибутов пула (LOD-полоса по дистанции
  до камеры в vertex, `vat.mesh auto|high|low`, `lod_distance`), блок GUI
  `False Earth VAT (Розы оригинала)`. Ассеты — `public/assets/roses/false-earth/`
  (35 MB png/exr/glb + LICENSE); ktx2 позже.
  Порт vatMaterial.ts: кадр VAT из нашего lifecycle (grow 0→1, hold 1, die
  назад), oct-нормали, масштаб `size` в метрах (VAT-ед. → метры через max Y),
  yaw по seed + доворот к герою (20 % в 3 м), наклон по рельефу, качание
  верхней части по fbm-полю ветра (`wind_source local`) или нагрузке World Wind,
  плавный radial push героя (`push_radius/amount/down`), petal texture × outline
  × noise, hue/value-shift по seed (`hue_shift 0.5` = Leva оригинала — на розовой
  png-текстуре даёт голубовато-белые розы; 0 — цвет текстуры), normal map,
  наш half-lambert + просвечивание, fresnel + бегущая волна, затухание в конце.
  Ловушки, найденные при проверке: (1) строки VAT читаются как `1 - uv1.y`
  (иначе стебли наверху, а одна вершина попадает в мусорный texel −23 →
  «трубы» через всю сцену); (2) `snoise` во fragment должен быть highp (в
  mediump — NaN → вся роза жёлтая); (3) вершины GLB лежат в нуле — позиция
  целиком из VAT (storeDelta=false); (4) `flipY` PNG-нормалей — дефолт three,
  как в оригинале.
- **Контакт роз как в FE**: сила = близость героя к земле (не production
  pressure), позиция/сила сглаживаются (0.12 с) — без «фриза».
- **Эталонная трава = False Earth**: пресет `false_earth` (дефолт слоя) —
  Leva-значения grassControls.ts: 164 травинки/м², LOD 15/5/2 сегментов до
  5/20 м, thickness 0.1, кусты 1.5 м с clumpYaw 2.7, tip #2e698c, ветер
  strength 4.5/scale 0.1/speed 0.35/facing 1, push 0.4/flatten 0.05, roughness
  0.35/metalness 0.5/env 0.5; `Lighting → mode: fe_env` — MeshStandardMaterial
  с PMREM их HDR (`public/assets/env/false-earth/potsdamer_platz_1k_nb.hdr`,
  CC0 Poly Haven) — это и есть «фотореалистичность» оригинала; `own` и `scene`
  остались. **Impact-волны** (`Impact Waves`): порт `createWaveLogic` — до 8
  волн в data-field, кольцо толкает травинки наружу и зажигает кончики
  (emissive × height² × crackle-noise × 5, цвет #61ffef); рождаются касанием
  героя (порог/cooldown/мин. сдвиг) и кнопкой «Impact wave at anchor».
  Стоимость дефолта: 541k травинок / 4.2M треугольников (мониторы).
- Не сделано: звёзды (starmap ktx2 — отдельный слой, отдельная задача), звук,
  персонаж, лучи как источник (их роль — касание героя и фронт закраски).

### 5.6 Чистка и слои (2026-08-19)

- **Процедурная роза удалена полностью**: `RosesGeometry.ts`, `roses.vert|frag.glsl`,
  поле `source`, блоки `shape`/цвета лепестков/`wind_sway/freq`/`contact_push/flatten`;
  `RosesMaterial.ts` теперь = общие uniforms + VAT-материал LOD-мешей. Блок
  `vat` переименован в `rose` (старые сохранения читаются). Пресет `false_earth`
  (дефолт): розы только от касания/волны закраски, lifecycle 2–5 с как в Leva.
- **Розы вне камеры**: раньше все живые розы считались целиком; теперь
  `rose.frustum_cull` (дефолт on) — clip-space тест корня в vertex shader до
  выборки VAT (как cull в compute оригинала, запас 2, ближе 5 м всегда) + LOD-полоса;
  `despawn_radius` снимает далёкие. Мир (трава) отсекается по CPU на чанках —
  розы теперь тоже не рисуются вне камеры.
- **False Earth Sky** (`Components/FalseEarthSky`, ключ `false_earth_sky_config`,
  Off): купол с их картой звёзд (NASA 2020 4k ktx2 через KTX2Loader +
  basis-транскодер в `public/assets/basis`) вращается вокруг оси + 500 мерцающих
  звёзд-точек на полусфере (Stars.tsx); папка `False Earth Sky (Небо оригинала)`
  в ~ World ~; следует за камерой, рисуется первым без глубины, SkyBox не трогает.
- Не сделано: лучи (CosmicBeams ≈ 500 строк TSL: instanced лучи с шумом в
  отдельной сцене + композит в post; у нас их роль играют касание/фронт), звук
  (`public/audio`: поле, волна, шаги — у птицы шагов нет; three.Audio + пара
  one-shot на impact/волну).

## 6. Не сделано / идеи

- Grass: `far` использует view depth, а не N/M/F LOD-бюджеты; при желании
  связать с `uNearHalf/uMidHalf`. Псевдотолщина (view-dependent tilt) не
  переносилась: наши травинки — плоские полосы с alpha-map, эффект тонкий.
- Roses: LOD (дальние розы упростить до бутона), petal-частицы при сильном
  контакте, Impact carrier — по плану Codex следующими шагами; спавн только
  CPU-throttled, при `capacity` 2048 проверка `min_spacing` O(N²)-ish на tick.
- Effects/**: ничего не менялось намеренно — «сияние» реализовано bounded
  emissive-слоями в материалах травы и роз; общий Bloom (`src/base/Effects`)
  подхватывает их без отдельного pass, отдельный grass-glow pass не нужен.
