# HeroSpirit: архитектура режимов

## Владелец и переключение

- `HeroSpiritConfig.mode` — владелец рождения и Surface-фазы: `legacy` или `surface_dissolve`.
- `trail_solver.mode` независимо выбирает только post-Peel движение Surface-частиц: `legacy`, `spirit` или `volume_flow`. Режимы используют один и тот же pool, position/velocity FBO и render path; переключение не создаёт второй эффект и не стирает настройки других вариантов.
- `activation.mode` отдельно владеет только огибающей рождения: `flight` сохраняет прежний бинарный gate, `flight_smooth` добавляет wall-time плавность без зависимости от скорости, `flight_speed` дополнительно подмешивает скорость. Он не выбирает solver и не меняет сохранённые параметры Trail.
- `motion_sync.mode` независимо выбирает профиль движения и пространство выпущенного Surface Trail: `stylized` сохраняет прежний художественный локальный поток, `world_locked` — прежний прямой world-поток, `stylized_world` объединяет художественный поток с компенсацией frame delta `WorldField`. `world_lock = 0..1` задаёт только долю пространственной компенсации и не масштабирует собственную velocity, Curl или ветер.
- `surface_flow.enabled` остаётся только сериализованным зеркалом для миграции старого `hero_spirit_config_v5`; GUI и Quick Control не меняют его напрямую.
- Старый config без `mode` открывается как `surface_dissolve`, только если прежний `surface_flow.enabled` был включён; иначе остаётся `legacy`.
- В Tweakpane каноническая Folder живёт в `Hero / Эффекты / The Spirit`, а корневой `mode` расположен сразу после `enabled`. Неактивная режимная Folder одновременно `hidden` и `disabled`; её сохранённые числа не стираются.
- Quick Control использует тот же `HeroSpirit.applyQuickPatch(...)` и показывает только рабочее ядро: режим эффекта, post-Peel solver, три варианта пространства, Surface-траекторию, интервал скорости `Flight + Speed`, GPU amount, Emission density и переключатели FXAA/Motion Blur. World hold, release/handoff, Curl, attraction, ветер, lifetime и внешний вид остаются в подробном Tweakpane; каждая Quick-строка ведёт к точному каноническому input.
- Канонический fresh/reset baseline хранится в `createHeroSpiritConfig()`. `hero_spirit_config_v5` является first-class runtime owner Project Save: старый вариант без ключа получает этот code baseline, а вариант с ключом применяется через `HeroSpirit.applyRuntimeConfig()` без перезагрузки страницы. Локальная рабочая копия выбранного слота остаётся пользовательским override до явного reset.

## Активация и выпуск

- `flight` — совместимый режим для прежних JSON: во время полёта разрешены новые рождения, вне полёта они запрещены. Уже родившиеся частицы продолжают симуляцию до конца lifetime.
- `flight_smooth` держит target равным единице от взлёта до посадки и применяет `start_delay`, wall-time `rise_time`/`fall_time` и одну MotionCurve без speed-density связи.
- `flight_speed` вычисляет строгий `speed_k` по интервалу `speed_range`: ниже min он равен нулю, внутри интервала растёт, выше max равен единице. `speed_mix` меняет только форму внутри интервала: `target = speed_k × mix(1, speed_k, speed_mix)`, поэтому никакое значение mix не открывает генератор ниже min. Доступные источники — собственная XYZ-скорость птицы, полная XYZ-скорость и относительная скорость воздуха.
- Огибающая передаётся в GPU как непрерывный `emit = 0..1`. Стабильный rank из seed определяет, какая доля texel рождается; уменьшение `emit` не убивает уже живые частицы и не создаёт мерцающую случайную маску.
- При `start_delay = 0` первое рождение разрешено уже в кадре появления `takingOff/flying`; `rise_time` определяет долю pool, а не добавляет скрытый пустой кадр. Положительный `start_delay` остаётся явственной паузой. При посадке новые рождения прекращаются сразу через flight gate, а материал и видимая оболочка могут мягко завершить fall envelope.
- `generator.start_ramp` применяется только в совместимом бинарном `flight`. В `flight_smooth/flight_speed` первое заполнение pool распределяется от нулевого кадра по `spawn_delay` в настоящем wall time и не замедляется `emission_rate`; все texel не могут начинать с одного `-0.0001`, иначе возникает стартовый «зонтик» лучей. `emission_rate` масштабирует только паузу повторных циклов после смерти.
- `finish_mode = natural_tail` не меняет GPU-life: после посадки хвост доживает собственный lifetime. `at_landing` начинает общую visibility-envelope по подтверждённому `timeToLanding`, гарантирует нулевую видимость на `landed` и один раз очищает невидимый pool, чтобы он не проявился при быстром повторном взлёте.
- Время удержания simulation после последнего рождения считается в wall time как `lifetime.max / simulator.speed + запас`. При почти нулевой скорости симуляция освобождается безопасно, чтобы старый FBO не оставался навсегда.

## Синхронизация движения

- `stylized` является локальным художественным кадром, но current hero velocity применяется только до/во время Peel. Уже отделившаяся частица получает лишь свою сохранённую velocity, Curl и внешний ветер.
- `world_locked` доступен только Surface Dissolve. После отделения позиция каждый кадр получает `WorldField.getEnvironmentShiftWorld()` delta, переведённый в simulation units и один раз умноженный на `world_lock`. При 1 это точная world-компенсация, при 0 локальное следование, промежуточное значение даёт частичную фиксацию без подмены физической скорости.
- `stylized_world` выполняет те же soft/physical/balanced расчёты и художественный Bezier-drift, что `stylized`, но переносит released history точной world delta, включает world-stable Curl coordinates и одноразовый `release_inherit`. Старые `stylized` и `world_locked` не переопределяются.
- Periodic world shift разворачивается по `world_period`; при первом кадре, телепорте, reset и смене motion mode история очищается, поэтому частицы не перескакивают через период.
- До отделения используется относительный воздух `ambient wind - hero velocity relative to WorldField`; после отделения drag стремится к ambient wind. `release_inherit` задаёт только мягкий начальный импульс при переходе, а не постоянное следование птице.
- Рождение Smooth/Speed и Surface-clock идут в wall time; совместимый `Flight` сохраняет прежний simulation-time birth, а lifetime всегда остаётся под `simulator.speed`. Новые `spirit/volume_flow` используют собственные wall-time integration и noise clock и в Stylized, и в World, поэтому малая lifetime-speed не замораживает вихри. Только совместимый Legacy Stylized сохраняет прежний simulation-time поток.
- World Curl сэмплируется в координатах, очищенных от накопленного точного WorldField delta. Частица остаётся в логическом noise-поле, но продолжает свободно течь и после остановки птицы.
- `external_mix = 0..1` масштабирует только внешний MorphMesh wind и будущие внешние воздушные поля. Точный перенос `WorldField` не входит в этот процент: иначе при 0% ветра world-locked частицы снова ехали бы вместе с камерой.
- `movement_mix = 0..1` независимо масштабирует только hero-derived backflow в Surface и Legacy. Он не ослабляет внешний ветер, перенос `WorldField` и явный импульс `release_inherit`.
- Детальный `surface_flow.wind_influence` остаётся художественным коэффициентом Spirit. Итоговый внешний ветер равен общему MorphMesh wind × `external_mix` × локальный Spirit influence.
- Bezier history в `world_locked` переносит все сохранённые точки той же долей frame delta. В Stylized направляющая может дрейфовать только с released external wind и не получает current hero-backflow.

## Surface Dissolve

- Корневой reset `The Spirit` возвращает спокойный showcase-пресет: плотная Coat-фаза, плавный Peel, небольшие точки с цветом пера и мягкий обратный Trail. Этот reset является эталонным способом получить рабочий baseline перед ручной настройкой.
- Источник строит barycentric anchors на реальных треугольниках перьев, крыльев, корпуса и хвоста. 35% бюджета равномерно распределяется между mesh, остальное — по площади: маленькие крылья и хвост не теряются рядом с крупными feather cards.
- Alpha-mask материала участвует в rejection; пустые зоны feather cards не становятся anchors. Для Bird runtime shader учитывается его фактический контракт `opacity × alphaMap`, без повторного умножения на alpha base map.
- На каждом кадре обновляются skinned position, face normal и UV-derived tangent. В atlas также лежат patch radius и linear albedo точки рождения.
- `coverage_samples` и `source_offset` принадлежат Surface Dissolve отдельно от Legacy `emitter.surface_anchors/surface_offset`; это сохраняет старый пресет и даёт новому режиму рабочие defaults для close-up.
- Surface-настройки до полного Peel, внешний ветер и длина истории остаются в `surface_flow`. Старые `trail_drag`, `trail_curl_force`, `guide_strength`, `guide_delay` и `lane_retention` доступны только при `trail_solver.mode = legacy`; они скрыты и не влияют на The Spirit/Volume Flow.
- GPU-цикл — `Coat → Peel → Trail`: точный per-birth wall-clock удерживает частицу на поверхности, затем касательное владение anchor гаснет быстрее нормального clearance и непрерывно передаёт частицу свободному потоку. Timestamp рождения хранится в свободном `velocity.w`, а cycle-seed выводится из него и постоянного texel seed без дополнительного FBO.
- Новый cycle-seed выбирает anchor, tangent/jitter и source color при каждом фактическом respawn; emission rank остаётся постоянным seed texel. Temporal jitter стабилен внутри одной жизни и не мерцает между кадрами.
- В новом режиме `airVelocity` уже является итоговым release-flow. Shader не должен второй раз вычитать скорость героя.
- Траектории: `soft` подавляет неприятную вертикальную инерцию, `balanced` смешивает её с физическим потоком, `physical` использует полный ветер минус скорость птицы.
- В Legacy Bezier guide начинает wall-time задержку только после полного Peel, затем плавно включается за `trail_seconds` и сохраняет боковой source lane, чтобы крылья не схлопывались сразу в центральную линию.
- Только в Legacy боковая полоса guide вычисляется от текущего положения самой released-частицы, а не от продолжающего махать skinned-anchor. `lane_retention = 1` убирает поперечное стягивание и оставляет только ведение вдоль Trail; `0` разрешает полное сведение к центральной Bezier.
- Скрытые Legacy `emitter.offset_*` и `emitter.follow` не меняют центр Surface guide. Surface использует собственный центр bounds, а Legacy offsets сохраняются только для старого solver.
- Main particle pass остаётся прозрачным. Дополнительный shell draw использует `NoBlending + depthWrite` только возле поверхности, чтобы убрать ошибки сортировки с разных ракурсов; вне `depth_hash` его `colorWrite` выключен, поэтому lifecycle-цвет не рисуется дважды. Второго simulation pool/FBO нет.

## Post-Peel Trail Solver

- `legacy` сохраняет прежнюю persistent velocity: drag к воздушному потоку, Curl как ускорение и Bezier spring. Это rollback для старых пресетов, а не эталон нового эффекта.
- `spirit` переносит динамику `edankwan/The-Spirit`: все released-частицы сэмплируют одно общее трёхоктавное 4D Curl-поле без индивидуального spatial seed-offset. Curl является целевой скоростью, а не ускорением, повторно интегрируемым через `delta²`.
- Spirit-attractor направлен к возрастному центру сохранённой Trail-history только во время `handoff`. Его ownership плавно исчезает к концу передачи, поэтому зрелый хвост не поворачивает вслед за новой траекторией птицы; внутри `attraction_inner` сила полная и затухает до `attraction_outer`.
- `volume_flow` переносит семантику `dli/flow`: положительный `base_flow` один раз добавляется вдоль фактического backflow через `releaseStep`, затем `desired velocity = released external wind + coherent Curl`. В нём нет постоянного чтения общей Trail-direction, центрального attractor, lane spring или legacy drag.
- `handoff_time` непрерывно передаёт скорость фактического схода с пера новому полю; `response` задаёт wall-time скорость схождения к desired velocity. При нулевом response сохраняется release-скорость.
- `noise_time_scale` является отдельным wall-time clock и не зависит от `simulator.speed` или lifetime. `persistence_start/end` меняют долю мелких октав по возрасту частицы.
- Во время Coat/Peel новый путь использует то же когерентное поле, проецированное на касательную пера. После полного Peel поверхностный sample выключается и выполняется released sample; одна частица не вычисляет два трёхоктавных Curl одновременно.
- `world_locked` очищает noise-coordinate от накопленной доли WorldField shift, но не фиксирует velocity: Curl и ветер продолжают двигать частицу в мире, а Volume release impulse уже хранится в её собственной velocity.
- Реализация использует существующие два position и два velocity target, один velocity pass и один position pass. Перенесены solver-семантика и лицензии MIT, но не тяжёлый `dli/flow` half-angle renderer с GPU-sort и 128 slices.

## Материал и цвет

- `bird_material.mode = unchanged` не заменяет сложный материал птицы и его UV-карты.
- `spirit_dither` создаёт только owned-копию материала; при выключении/удалении исходный material восстанавливается.
- Dither-параметры скрыты и заблокированы при `unchanged`, но их сохранённые значения не стираются.
- Цвет рождения берётся из base map × material color в sampled UV. Alpha color-atlas является validity bit: если CPU не смог прочитать mapped texture, shader использует палитру профиля, а не белый fallback.
- `rendering.profiles` отдельно хранит Custom, Spirit, Fire и Ice. Переключение Style восстанавливает собственные color/emissive/shape/size/opacity каждого профиля, не перезаписывая остальные.
- `rendering.lifecycle` — единственный владелец визуального времени после физического Peel: `reveal`, `source_to_primary`, `primary_to_fade`, `size_transition`, `fade_out`, source mix, surface opacity и start/end size scale. Физика начинает движение сразу; задерживается только видимость шлейфа.
- Main color, shadow depth и motion proxy используют один `visualState.glsl`, поэтому скрытая/маленькая частица не оставляет прежнюю полную тень или motion ghost. Старые `surface_flow.start_size/source_color_mix/shell_opacity` остаются только синхронизированными schema-11 зеркалами.
- Main color и cloud color proxy являются emissive/unlit pass и не подключаются к `WebGLLights`: цвет, texture-atlas и lifecycle сохраняются, а cast shadow остаётся за отдельным depth material. Scene-dependent `directionalLightShadows` запрещены в color pass, потому что основная и offscreen Scene имеют разные light-state.
- Общий bloom проекта предпочтительнее отдельного Spirit bloom. Shell не создаёт отдельный post-pass.

## Облака и глубина

- `cloud_interaction.mode` выбирает только способ композиции с экранным CloudField и не меняет физику `Coat → Peel → Trail`.
- `off` — прежний baseline. Дополнительных Spirit/cloud render target нет, прозрачный Trail остаётся частью обычного `RenderPass`.
- `depth_hash` — малая нагрузка. Детерминированный hash по particle seed делит Trail между main и depth-writing shell без двойной яркости; регулируются только `hash_coverage` и `hash_alpha_cutoff`. Новый RT не создаётся. Путь работает и в `legacy`, и в `surface_dissolve`.
- `depth_composite` — умеренная нагрузка. Main Trail временно исключается из обычной сцены и один раз рисуется в premultiplied color + nearest device-depth Spirit RT. Cloud march за тот же проход пишет total cloud и front cloud в динамический MRT, затем full-resolution composite размещает частицу между ближней и дальней частью объёма.
- Исключение умеренного режима действует только на color output базового `RenderPass`: mesh остаётся доступен штатному shadow pass, а `colorWrite` восстанавливается до Hero camera preview. Изолированный цветовой proxy не подключается к `WebGLLights` и не сэмплирует shadow mask повторно: это исключает несовместимый light-state между основной и offscreen Scene.
- Цветовой и depth proxy не разделяют с main/depth materials ни один uniform-wrapper. Перед каждым proxy-render синхронизируются только live-значения HeroSpirit; light/shadow uniforms остаются неактивными и не загружаются. Renderer не должен перепривязать main wrappers к другому WebGLRenderState, иначе основной `RenderPass` получит неполный `directionalLightShadows` и упадёт на `shadowIntensity`.
- Для умеренного режима показываются только `composite_scale`, `depth_dilate`, `occlusion_strength` и `depth_bias`. Неактивные поля одновременно `hidden` и `disabled`; локальный reset возвращает `off` и эталонные значения.
- Умеренный путь включается только при WebGL2, `CloudField.screen_clouds_enabled`, `source_world` и живых Spirit-частицах. В reference, XR, WebGL1, при выключенных облаках или отсутствующих частицах main Trail автоматически возвращается в обычный render без исчезновения.
- `depth_hash` и `depth_composite` являются сохранённым выбором пользователя, но фактически активируются только при доступном world-cloud pass. В `CLD Sky`, `CLD Off`, reference и отключённом Cloud screen оба режима временно переходят в `off`, не стирая сохранённый выбор и не оставляя depth-writing shell без потребителя.
- Spirit RT и второй cloud attachment создаются лениво. При `off`, `depth_hash`, выключении CloudField, затухании пула, release/dispose или смене режима они сразу освобождаются. Общая симуляция и particle geometry остаются единственными.
- Runtime monitors в Folder `Облака / глубина` показывают фактически активный путь, оба размера RT и приблизительную сумму дополнительной GPU-памяти. `depth_dilate = 2` требует 25 depth samples на cloud-пиксель; применять только если radius 1 не закрывает субпиксельные щели.
- Composer и Spirit composite используют 24-bit depth. При уменьшенном `composite_scale` Point proxy масштабирует `gl_PointSize` вместе с RT, чтобы цвет и depth сохраняли одинаковый footprint.
- При процедурной замене дальнего фона Cloud Sky сохраняет уже смешанный с base color вклад прозрачного Spirit как foreground delta. Это не добавляет draw call или RT и не меняет volumetric depth-composite.

## Производительность и ограничения

- CPU-цена Surface Dissolve линейна по `coverage_samples`: три animated vertex reads на anchor и upload трёх динамических RGBA32F atlas textures; color atlas обновляется только при rebuild.
- Когда птица не испускает частицы и прежний пул уже погас, surface atlas не обновляется. В Legacy Point material синхронизируется без skinned sampler.
- GPU simulation pool задаётся `simulator.amount` и не увеличивается из-за количества anchors. Shell добавляет один draw выбранной формы частиц, но не новый simulation pass.
- `depth_hash` не выделяет текстур и использует уже существующий shell draw в Surface Dissolve; в Legacy включает этот один дополнительный draw. `depth_composite` добавляет color+Depth24 Spirit RT и один RGBA8 attachment к существующему cloud march, но не запускает второй raymarch. Для сохранения cast shadow исходный Trail остаётся в base pass с `colorWrite = false`, поэтому GPU всё ещё выполняет этот masked particle draw перед отдельными color+depth proxy draws; на максимальном simulation pool это главный компромисс умеренного режима.
- Pairwise particle collision намеренно отсутствует. Пересечение птицы ограничивается tangent motion, outward velocity clamp, clearance и коротким anchor-plane guard.
- `frustumCulled = false` обязателен для particle meshes: FBO-позиции не представлены статическим geometry bounding volume.
- Новая огибающая активации и посадочная visibility считаются на CPU один раз за кадр и не добавляют render pass. Один и тот же коэффициент управляет цветом и стабильным particle-seed coverage в shadow/depth-composite/motion passes, поэтому исчезающий хвост не оставляет полной тени или motion ghost. `speed_mix`, `movement_mix` и `world_locked` используют uniform существующих simulation/material passes; новых FBO, draw call или чтения GPU→CPU нет.
- Выбор Trail solver является uniform-веткой одного velocity shader. The Spirit/Volume Flow не добавляют simulation pass, texture или draw call; основной ALU-риск — один трёхоктавный Curl на живую частицу. Surface и released-фазы взаимоисключают свои Curl samples, поэтому новый путь не удваивает эту стоимость.
- Spirit post-pass выделяет feature-owned ресурсы лениво: при одном FXAA нужен только один full-size work RT; motion target/line geometry существуют в рабочем размере только при Motion Blur, half-size blur RT — только при Bloom, второй work RT — только при двух и более активных этапах. Выключение feature сжимает его RT до `1×1` и освобождает motion geometry. Composer depth создаётся для Spirit только при Motion Blur; независимо его могут запросить Cloud pass или глобальный Pencil.

## Проверка изменений

1. Дождаться успешной пересборки target `sun-fly` в Soulmine Dev Control; сервер самостоятельно не запускать.
2. Проверить оба root mode и три Trail solver через Quick Control/Tweakpane: Legacy-поля доступны только в rollback, Attraction только в The Spirit, Base flow только в Volume Flow; каждая Quick-строка `↗` открывает канонический input.
3. В полёте проверить камеру сзади, сбоку, сверху и снизу: shell не должен исчезать или превращаться в тёплую прозрачную дымку.
4. Проверить набор высоты и снижение в `soft`: шлейф остаётся позади птицы и не инвертирует вертикальное движение.
5. Проверить `unchanged` и `spirit_dither`, затем отключение Spirit: material должен восстановиться, тяжёлые FBO/meshes — освободиться.
6. В `Облака / глубина` последовательно проверить `off`, `depth_hash`, `depth_composite`: видны только параметры выбранного режима, а monitors меняются с `0 MiB` на фактические размеры и обратно.
7. Для `depth_composite` включить world clouds и проверить частицу над, под и внутри слоя. Затем выключить clouds и выбрать reference: Trail обязан остаться в обычной сцене, MRT — освободиться, WebGL console — не содержать shader/framebuffer errors.
8. Сравнить `Activation: Flight / Smooth / Speed`: Flight остаётся бинарным, Smooth читает только timing, Speed ниже `speed_range.min` всегда даёт ноль при любом `speed_mix`; 0% даёт линейный, 100% — квадратичный рост внутри интервала.
9. Для `Natural tail` проверить спокойное доживание lifetime. Для `Finish at landing` проверить плавное исчезновение к контакту и быстрый повторный взлёт без возвращения старого хвоста.
10. Сравнить `Stylized Local`, `Stylized World` и `World Direct` на прямом полёте, наборе высоты и снижении. В обоих World-вариантах проверить `World hold = 0 / 0.5 / 1`: меняется только пространственный перенос, а после остановки или поворота released-частицы продолжают собственные wind/Curl/velocity и не разворачиваются всем хвостом.
11. Несколько раз взлететь и дождаться повторных рождений: первое заполнение распределено по `spawn_delay`, нет синхронного зонтика, частицы меняют точки поверхности, а во время Peel перестают повторять дугу махающего крыла.
12. Сравнить `The Spirit` и `Volume Flow` при одинаковых Curl scale/strength/time: соседние released-частицы должны сохранять общие завитки в полёте и после остановки, без радиальных прямых лучей; Spirit использует attractor только на handoff, Volume получает одноразовый release flow и дальше свободно течёт.
13. В `Отрисовка` проверить все Style, затем интервалы lifecycle: физическая траектория не должна меняться, а main/depth/motion исчезают и меняют размер синхронно. При недоступной texture readback не должно появляться белого шлейфа.
14. По отдельности включить FXAA, Motion Blur и Bloom и сравнить renderer memory. При выключенном Motion Blur не должно быть full-size motion RT/line grid или требования composer scene depth.
