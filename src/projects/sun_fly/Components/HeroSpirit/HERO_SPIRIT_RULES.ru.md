# HeroSpirit: архитектура режимов

## Владелец и переключение

- `HeroSpiritConfig.mode` — единственный владелец solver-пути: `legacy` или `surface_dissolve`.
- `surface_flow.enabled` остаётся только сериализованным зеркалом для миграции старого `hero_spirit_config_v5`; GUI и Quick Control не меняют его напрямую.
- Старый config без `mode` открывается как `surface_dissolve`, только если прежний `surface_flow.enabled` был включён; иначе остаётся `legacy`.
- В Tweakpane корневой `mode` расположен сразу после `enabled`. Неактивная режимная Folder одновременно `hidden` и `disabled`; её сохранённые числа не стираются.
- Quick Control использует тот же `HeroSpirit.applyQuickPatch({ mode })` и каноническую цель `sunfly.spirit.mode`.

## Surface Dissolve

- Корневой reset `The Spirit` возвращает спокойный showcase-пресет: плотная Coat-фаза, плавный Peel, небольшие точки с цветом пера и мягкий обратный Trail. Этот reset является эталонным способом получить рабочий baseline перед ручной настройкой.
- Источник строит barycentric anchors на реальных треугольниках перьев, крыльев, корпуса и хвоста. 35% бюджета равномерно распределяется между mesh, остальное — по площади: маленькие крылья и хвост не теряются рядом с крупными feather cards.
- Alpha-mask материала участвует в rejection; пустые зоны feather cards не становятся anchors. Для Bird runtime shader учитывается его фактический контракт `opacity × alphaMap`, без повторного умножения на alpha base map.
- На каждом кадре обновляются skinned position, face normal и UV-derived tangent. В atlas также лежат patch radius и linear albedo точки рождения.
- `coverage_samples` и `source_offset` принадлежат Surface Dissolve отдельно от Legacy `emitter.surface_anchors/surface_offset`; это сохраняет старый пресет и даёт новому режиму рабочие defaults для close-up.
- Drag, внешний ветер, post-release Curl, Bezier strength и длина истории также хранятся в `surface_flow`; скрытые Legacy-поля не влияют на новый solver.
- GPU-цикл — `Coat → Peel → Trail`: удержание на поверхности, касательное скольжение с clearance, затем мягкое освобождение по общей MotionCurve.
- В новом режиме `airVelocity` уже является итоговым release-flow. Shader не должен второй раз вычитать скорость героя.
- Траектории: `soft` подавляет неприятную вертикальную инерцию, `balanced` смешивает её с физическим потоком, `physical` использует полный ветер минус скорость птицы.
- Bezier guide включается после `guide_delay` и сохраняет боковой source lane, чтобы крылья не схлопывались сразу в центральную линию.
- Main particle pass остаётся прозрачным. Дополнительный shell draw использует `NoBlending + depthWrite` только возле поверхности, чтобы убрать ошибки сортировки с разных ракурсов. Второго simulation pool/FBO нет.

## Материал и цвет

- `bird_material.mode = unchanged` не заменяет сложный материал птицы и его UV-карты.
- `spirit_dither` создаёт только owned-копию материала; при выключении/удалении исходный material восстанавливается.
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
- Spirit RT и второй cloud attachment создаются лениво. При `off`, `depth_hash`, выключении CloudField, затухании пула, release/dispose или смене режима они сразу освобождаются. Общая симуляция и particle geometry остаются единственными.
- Runtime monitors в Folder `Облака / глубина` показывают фактически активный путь, оба размера RT и приблизительную сумму дополнительной GPU-памяти. `depth_dilate = 2` требует 25 depth samples на cloud-пиксель; применять только если radius 1 не закрывает субпиксельные щели.

## Производительность и ограничения

- CPU-цена Surface Dissolve линейна по `coverage_samples`: три animated vertex reads на anchor и upload трёх динамических RGBA32F atlas textures; color atlas обновляется только при rebuild.
- Когда птица не испускает частицы и прежний пул уже погас, surface atlas не обновляется. В Legacy Point material синхронизируется без skinned sampler.
- GPU simulation pool задаётся `simulator.amount` и не увеличивается из-за количества anchors. Shell добавляет один draw выбранной формы частиц, но не новый simulation pass.
- `depth_hash` не выделяет текстур и использует уже существующий shell draw в Surface Dissolve; в Legacy включает этот один дополнительный draw. `depth_composite` добавляет color+Depth16 Spirit RT и один RGBA8 attachment к существующему cloud march, но не запускает второй raymarch. Для сохранения cast shadow исходный Trail остаётся в base pass с `colorWrite = false`, поэтому GPU всё ещё выполняет этот masked particle draw перед отдельными color+depth proxy draws; на максимальном simulation pool это главный компромисс умеренного режима.
- Pairwise particle collision намеренно отсутствует. Пересечение птицы ограничивается tangent motion, outward velocity clamp, clearance и коротким anchor-plane guard.
- `frustumCulled = false` обязателен для particle meshes: FBO-позиции не представлены статическим geometry bounding volume.

## Проверка изменений

1. Дождаться успешной пересборки target `sun-fly` в Soulmine Dev Control; сервер самостоятельно не запускать.
2. Проверить оба mode через Quick Control и Tweakpane, включая скрытие/блокировку второй Folder и переход `↗` к корневому mode.
3. В полёте проверить камеру сзади, сбоку, сверху и снизу: shell не должен исчезать или превращаться в тёплую прозрачную дымку.
4. Проверить набор высоты и снижение в `soft`: шлейф остаётся позади птицы и не инвертирует вертикальное движение.
5. Проверить `unchanged` и `spirit_dither`, затем отключение Spirit: material должен восстановиться, тяжёлые FBO/meshes — освободиться.
6. В `Облака / глубина` последовательно проверить `off`, `depth_hash`, `depth_composite`: видны только параметры выбранного режима, а monitors меняются с `0 MiB` на фактические размеры и обратно.
7. Для `depth_composite` включить world clouds и проверить частицу над, под и внутри слоя. Затем выключить clouds и выбрать reference: Trail обязан остаться в обычной сцене, MRT — освободиться, WebGL console — не содержать shader/framebuffer errors.
