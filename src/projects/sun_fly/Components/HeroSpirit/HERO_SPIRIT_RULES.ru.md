# HeroSpirit: архитектура режимов

## Владелец и переключение

- `HeroSpiritConfig.mode` — единственный владелец solver-пути: `legacy` или `surface_dissolve`.
- `activation.mode` отдельно владеет только огибающей рождения: `flight` сохраняет прежний бинарный gate, `flight_smooth` добавляет wall-time плавность без зависимости от скорости, `flight_speed` дополнительно подмешивает скорость. Он не выбирает solver и не меняет сохранённые параметры Trail.
- `motion_sync.mode` отдельно владеет пространством уже выпущенного Surface Trail: `stylized` сохраняет прежний художественный поток, `world_locked` всегда использует 100% точный frame delta `WorldField`. Сериализованный `world_lock` остаётся только migration-полем и не имеет Tweakpane/Quick Control; Legacy Trail не переводится в новый solver этим переключателем.
- `surface_flow.enabled` остаётся только сериализованным зеркалом для миграции старого `hero_spirit_config_v5`; GUI и Quick Control не меняют его напрямую.
- Старый config без `mode` открывается как `surface_dissolve`, только если прежний `surface_flow.enabled` был включён; иначе остаётся `legacy`.
- В Tweakpane корневой `mode` расположен сразу после `enabled`. Неактивная режимная Folder одновременно `hidden` и `disabled`; её сохранённые числа не стираются.
- Quick Control использует тот же `HeroSpirit.applyQuickPatch(...)`: отдельные сегменты включают solver, `Flight / Smooth / Speed` и `Stylized / World`, а все строки ведут к каноническим целям Tweakpane. Timing-параметры скрыты только в совместимом бинарном `Flight`, а speed-only параметры показываются только в `Speed`.

## Активация и выпуск

- `flight` — совместимый режим для прежних JSON: во время полёта разрешены новые рождения, вне полёта они запрещены. Уже родившиеся частицы продолжают симуляцию до конца lifetime.
- `flight_smooth` держит target равным единице от взлёта до посадки и применяет `start_delay`, wall-time `rise_time`/`fall_time` и одну MotionCurve без speed-density связи.
- `flight_speed` вычисляет `speed_k` по интервалу `speed_range`, а `speed_mix` смешивает его с постоянным Flight baseline: `target = mix(1, speed_k, speed_mix)`. Поэтому `0%` не даёт плотности исчезнуть при замедлении в воздухе, а `100%` сохраняет прежний чистый speed gate. Доступные источники — собственная XYZ-скорость птицы, полная XYZ-скорость и относительная скорость воздуха.
- Огибающая передаётся в GPU как непрерывный `emit = 0..1`. Стабильный rank из seed определяет, какая доля texel рождается; уменьшение `emit` не убивает уже живые частицы и не создаёт мерцающую случайную маску.
- При `start_delay = 0` первое рождение разрешено уже в кадре появления `takingOff/flying`; `rise_time` определяет долю pool, а не добавляет скрытый пустой кадр. Положительный `start_delay` остаётся явственной паузой. При посадке новые рождения прекращаются сразу через flight gate, а материал и видимая оболочка могут мягко завершить fall envelope.
- `generator.start_ramp` применяется только в совместимом бинарном `flight`. В `flight_smooth/flight_speed` первое заполнение pool распределяется по сохранённому `spawn_delay` в wall time; все texel не могут начинать с одного `-0.0001`, иначе возникает стартовый «зонтик» лучей.
- `finish_mode = natural_tail` не меняет GPU-life: после посадки хвост доживает собственный lifetime. `at_landing` начинает общую visibility-envelope по подтверждённому `timeToLanding`, гарантирует нулевую видимость на `landed` и один раз очищает невидимый pool, чтобы он не проявился при быстром повторном взлёте.
- Время удержания simulation после последнего рождения считается в wall time как `lifetime.max / simulator.speed + запас`. При почти нулевой скорости симуляция освобождается безопасно, чтобы старый FBO не оставался навсегда.

## Синхронизация движения

- `stylized` является совместимым default для существующих сохранений. При `external_mix = 1` его прежняя математика потока не меняется.
- `world_locked` доступен только Surface Dissolve. После отделения позиция каждый кадр получает точный `WorldField.getEnvironmentShiftWorld()` delta, переведённый в simulation units. Delta не смешивается ползунком и не умножается повторно на скорость или simulation time.
- Periodic world shift разворачивается по `world_period`; при первом кадре, телепорте, reset и смене motion mode история очищается, поэтому частицы не перескакивают через период.
- До отделения используется относительный воздух `ambient wind - hero velocity relative to WorldField`; после отделения drag стремится к ambient wind. `release_inherit` задаёт только мягкий начальный импульс при переходе, а не постоянное следование птице.
- Рождение Smooth/Speed и Surface-clock идут в wall time; совместимый `Flight` сохраняет прежний simulation-time birth, а lifetime всегда остаётся под `simulator.speed`. В World режиме свободные drag/Curl/guide также идут в wall time, поэтому малая simulation speed не замораживает шлейф в мире. Stylized сохраняет прежний simulation-time поток.
- World Curl сэмплируется в координатах, очищенных от накопленного точного WorldField delta. Частица остаётся в логическом noise-поле, но продолжает свободно течь и после остановки птицы.
- `external_mix = 0..1` масштабирует только внешний MorphMesh wind и будущие внешние воздушные поля. Точный перенос `WorldField` не входит в этот процент: иначе при 0% ветра world-locked частицы снова ехали бы вместе с камерой.
- `movement_mix = 0..1` независимо масштабирует только hero-derived backflow в Surface и Legacy. Он не ослабляет внешний ветер, перенос `WorldField` и явный импульс `release_inherit`.
- Детальный `surface_flow.wind_influence` остаётся художественным коэффициентом Spirit. Итоговый внешний ветер равен общему MorphMesh wind × `external_mix` × локальный Spirit influence.
- Bezier history в `world_locked` переносит все сохранённые точки тем же точным frame delta и не получает старые дополнительные offsets от воздушной скорости.

## Surface Dissolve

- Корневой reset `The Spirit` возвращает спокойный showcase-пресет: плотная Coat-фаза, плавный Peel, небольшие точки с цветом пера и мягкий обратный Trail. Этот reset является эталонным способом получить рабочий baseline перед ручной настройкой.
- Источник строит barycentric anchors на реальных треугольниках перьев, крыльев, корпуса и хвоста. 35% бюджета равномерно распределяется между mesh, остальное — по площади: маленькие крылья и хвост не теряются рядом с крупными feather cards.
- Alpha-mask материала участвует в rejection; пустые зоны feather cards не становятся anchors. Для Bird runtime shader учитывается его фактический контракт `opacity × alphaMap`, без повторного умножения на alpha base map.
- На каждом кадре обновляются skinned position, face normal и UV-derived tangent. В atlas также лежат patch radius и linear albedo точки рождения.
- `coverage_samples` и `source_offset` принадлежат Surface Dissolve отдельно от Legacy `emitter.surface_anchors/surface_offset`; это сохраняет старый пресет и даёт новому режиму рабочие defaults для close-up.
- Drag, внешний ветер, post-release Curl, Bezier strength и длина истории также хранятся в `surface_flow`; скрытые Legacy-поля не влияют на новый solver.
- GPU-цикл — `Coat → Peel → Trail`: точный per-birth wall-clock удерживает частицу на поверхности, затем касательное владение anchor гаснет быстрее нормального clearance и непрерывно передаёт частицу свободному потоку. Timestamp рождения хранится в свободном `velocity.w`, а cycle-seed выводится из него и постоянного texel seed без дополнительного FBO.
- Новый cycle-seed выбирает anchor, tangent/jitter и source color при каждом фактическом respawn; emission rank остаётся постоянным seed texel. Temporal jitter стабилен внутри одной жизни и не мерцает между кадрами.
- В новом режиме `airVelocity` уже является итоговым release-flow. Shader не должен второй раз вычитать скорость героя.
- Траектории: `soft` подавляет неприятную вертикальную инерцию, `balanced` смешивает её с физическим потоком, `physical` использует полный ветер минус скорость птицы.
- Bezier guide начинает wall-time задержку только после полного Peel, затем плавно включается за `trail_seconds` и сохраняет боковой source lane, чтобы крылья не схлопывались сразу в центральную линию.
- После Peel боковая полоса guide вычисляется от текущего положения самой released-частицы, а не от продолжающего махать skinned-anchor. `lane_retention = 1` убирает поперечное стягивание и оставляет только ведение вдоль Trail; `0` разрешает полное сведение к центральной Bezier.
- Скрытые Legacy `emitter.offset_*` и `emitter.follow` не меняют центр Surface guide. Surface использует собственный центр bounds, а Legacy offsets сохраняются только для старого solver.
- Main particle pass остаётся прозрачным. Дополнительный shell draw использует `NoBlending + depthWrite` только возле поверхности, чтобы убрать ошибки сортировки с разных ракурсов. Второго simulation pool/FBO нет.

## Материал и цвет

- `bird_material.mode = unchanged` не заменяет сложный материал птицы и его UV-карты.
- `spirit_dither` создаёт только owned-копию материала; при выключении/удалении исходный material восстанавливается.
- Dither-параметры скрыты и заблокированы при `unchanged`, но их сохранённые значения не стираются.
- Цвет рождения берётся из base map × material color в sampled UV и смешивается с палитрой Spirit через `source_color_mix`.
- Общий bloom проекта предпочтительнее отдельного Spirit bloom. Shell не создаёт отдельный post-pass.

## Облака и глубина

- `cloud_interaction.mode` выбирает только способ композиции с экранным CloudField и не меняет физику `Coat → Peel → Trail`.
- `off` — прежний baseline. Дополнительных Spirit/cloud render target нет, прозрачный Trail остаётся частью обычного `RenderPass`.
- `depth_hash` — малая нагрузка. Детерминированный hash по particle seed делит Trail между main и depth-writing shell без двойной яркости; регулируются только `hash_coverage` и `hash_alpha_cutoff`. Новый RT не создаётся. Путь работает и в `legacy`, и в `surface_dissolve`.
- `depth_composite` — умеренная нагрузка. Main Trail временно исключается из обычной сцены и один раз рисуется в premultiplied color + nearest device-depth Spirit RT. Cloud march за тот же проход пишет total cloud и front cloud в динамический MRT, затем full-resolution composite размещает частицу между ближней и дальней частью объёма.
- Исключение умеренного режима действует только на color output базового `RenderPass`: mesh остаётся доступен shadow pass, а `colorWrite` восстанавливается до Hero camera preview. Изолированный цветовой proxy переиспользует готовую shadow map Environment Sun без второго shadow render, поэтому `shadowDarkness` не меняется между режимами.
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

## Проверка изменений

1. Дождаться успешной пересборки target `sun-fly` в Soulmine Dev Control; сервер самостоятельно не запускать.
2. Проверить оба mode через Quick Control и Tweakpane, включая скрытие/блокировку второй Folder и переход `↗` к корневому mode.
3. В полёте проверить камеру сзади, сбоку, сверху и снизу: shell не должен исчезать или превращаться в тёплую прозрачную дымку.
4. Проверить набор высоты и снижение в `soft`: шлейф остаётся позади птицы и не инвертирует вертикальное движение.
5. Проверить `unchanged` и `spirit_dither`, затем отключение Spirit: material должен восстановиться, тяжёлые FBO/meshes — освободиться.
6. В `Облака / глубина` последовательно проверить `off`, `depth_hash`, `depth_composite`: видны только параметры выбранного режима, а monitors меняются с `0 MiB` на фактические размеры и обратно.
7. Для `depth_composite` включить world clouds и проверить частицу над, под и внутри слоя. Затем выключить clouds и выбрать reference: Trail обязан остаться в обычной сцене, MRT — освободиться, WebGL console — не содержать shader/framebuffer errors.
8. Сравнить `Activation: Flight / Smooth / Speed`: Flight остаётся бинарным, Smooth читает только timing, Speed при `speed_mix = 0%` совпадает с плавным baseline, а при `100%` непрерывно меняет долю рождений от `speed_range`.
9. Для `Natural tail` проверить спокойное доживание lifetime. Для `Finish at landing` проверить плавное исчезновение к контакту и быстрый повторный взлёт без возвращения старого хвоста.
10. Сравнить `Motion Sync: Stylized` и `World locked` на прямом полёте, наборе высоты и снижении. В World нет ползунка силы: точная компенсация остаётся включённой при любых `Movement mix`/`External mix`, а после остановки или поворота released-частицы продолжают свободные wind/Curl/drag.
11. Несколько раз взлететь и дождаться повторных рождений: первое заполнение распределено по `spawn_delay`, нет синхронного зонтика, частицы меняют точки поверхности, а во время Peel перестают повторять дугу махающего крыла.
