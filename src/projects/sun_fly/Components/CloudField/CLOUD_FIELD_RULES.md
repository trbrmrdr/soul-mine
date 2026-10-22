# CloudField

`CloudField` — единственный владелец экранных облаков, дневного/ночного неба и
солнечной траектории SunFly. Финальная композиция остаётся одним
`CloudScreenPass`; experimental State Field использует уже существующий bounded
ping-pong update pass. Island adapter не добавляет texture/pass и не создаёт
собственный spatial/chunk runtime поверх `WorldField`/`IslandField`.

## Режимы и возврат к стабильному виду

- Стабильный screen-pass не удаляется. При выключенном volume experiment он
  использует сохранённые stable `altitude / height / haze` и прежний алгоритм
  raymarch без experimental variant, Island и camera-demand culling.
- Экспериментальная геометрия верхнего slab хранит отдельные
  `altitude / height / haze` и не перезаписывает stable-настройки.
- Единственный выбор состава — `Upper only / Upper + Island / Island only`.
  Camera Above/Below и отдельные геометрические профили не возвращаются.
- Upper и Island имеют по одному независимому набору `altitude / height / haze`.
  `Upper + Island` использует оба набора одновременно и не хранит третий
  дублирующий профиль. Для Island `altitude` означает положительный отступ вниз
  от production height surface, а `height` — толщину объёма под ней.
- В Tweakpane оба слоя собраны в одной организационной группе `Cloud layers`:
  `Upper sky` хранит верхнюю геометрию и общие параметры cloud field, `Islands` —
  только собственную геометрию, distribution и shape. Перегруппировка не создаёт
  второй config или shader-path.
- Island является отдельным opt-in shader interval. Выключение общего volume
  experiment полностью возвращает прежний результат screen-pass.

## Tweakpane-контракт Cloud Intervals

- Корневая Folder `CloudField` остаётся единственным production owner и содержит
  единственный `⏻`; header имеет `[⏻][▦][ⓘ][↺]`. Общий `▦` показывает раскрытой
  и полностью скрывает повторным нажатием одну заранее созданную, физически первую
  и изначально полностью скрытую normal Folder `Cloud Intervals`; scroll/focus/
  flash/navigation и локальная реализация toggle запрещены. `CloudField` сохраняет
  `spatialType = fullscreen_field`: fake chunks и Near/Mid/Far окна запрещены.
- Обычная вложенная Folder `Cloud Intervals` имеет в header
  `[legend][D][↺][ⓘ]`. Легенда слева от `D` описывает настоящий
  `screen_bounds_debug`; fake residency/LOD palette не создаётся. `D` управляет
  только этим каналом; внутренней строки `D · trace`, второго `▦`, строки
  `↗ Чанк`, второго drawer и Enable нет.
- Содержимое `Cloud Intervals` идёт в порядке `Upper / Island demand`, `Camera
  visibility`, `Quality`, `Representation`. Representation читает
  `CloudFieldChunkRepresentationAdapter`, показывает точную недоступность стадии
  и не создаёт selector или preview/force mode.
- Локальный Reset `Cloud Intervals` сбрасывает только demand/spatial параметры
  интервалов и не сбрасывает палитру, sky-time, material, весь CloudField или
  production Enable.

## Island underside

- `shape variant` переключает два корпуса внутри того же Island interval:
  `Cloud body (V1)` сохраняет прежнюю billow-плотность без изменений,
  `Tapered island (V2)` строит закреплённый в field-space более цельный корпус.
  Старый save без поля всегда получает V1.
- V2 не экструдирует каждый занятый XZ на одинаковую глубину. Его локальная
  толщина зависит от непрерывной occupancy, `underside taper` и крупного
  стабильного XZ-шума; поэтому край сужается, а общей плоской нижней границы нет.
  `edge softness` в V2 означает только узкий ray-step anti-alias, а не широкий
  cloud feather.
- Для binary Ground Height Mask V1 продолжает читать финальный `step`, а V2
  использует то же production mask-значение перед `step`, чтобы не превращать
  каждый texel в вертикальный столб. `full_surface` не имеет островного контура:
  в V2 он остаётся сплошной перевёрнутой поверхностью с неодинаковой толщиной.
- V2 выбирается uniform-ом в существующем shader variant и не создаёт второй
  material-pass, render target, текстуру, карту или state. Для освещения он
  использует аналитический высотный shade вместо повторного полного cloud-density
  sample; точный выигрыш проверяется по `cloud ms` в одинаковом кадре.

- Island читает production `WorldField.heightTexture` независимо от
  `MorphMesh Display`, Legacy/PBR material, opacity и наличия видимого mesh.
  CloudField не создаёт вторую CPU-карту, render target, texture upload или
  cloud chunks.
- Источник распределения выбирается только внутри CloudField:
  `cloud_height` применяет собственный диапазон/порог к общей height texture;
  `world_height_mask` повторяет опубликованный `WorldField Ground Height Mask`;
  `full_surface` принимает всё доступное окно высот без островного вырезания.
- `WorldField.heightTexture` живёт по shared consumer demand. MorphMesh и
  CloudField регистрируют спрос независимо; выключение/скрытие визуального Morph
  не освобождает texture, пока она нужна Island.
- Cloud demand привязан к включённому World data и запросу Island, а не к
  мгновенному числу active chunks. Короткое пустое окно при перестройке не должно
  освобождать и тут же пересоздавать texture или давать один пустой кадр.
- Проверка границ height texture и Ground Height Mask выполняется до дорогого
  noise/raymarch. За пределами texture window выборка отклоняется или плавно
  гасится; clamp-повтор края запрещён.
- Верхний slab и Island underside трассируются как независимые интервалы и
  композитятся ближний-к-дальнему. При overlap верхний слой владеет общей частью,
  а обе непересекающиеся Island-части сохраняются. Нельзя маршировать overlap
  дважды или соединять слои через пустое пространство.
- Видимая depth-writing Morph cap улучшает occlusion, но является только
  диагностикой и не определяет доступность Island. Доступность зависит от
  height texture и, только для `world_height_mask`, от production mask.
- Если выбранный source недоступен, `Island only` выдаёт пустой cloud buffer и
  не маскируется обычным верхним slab.

## Цвет и свет

- CloudField хранит одну каноническую дневную/ночную cloud palette. Stable и
  experimental shader paths читают её, а старые `color_low / mid / high`
  используются только для миграции сохранений.
- Цвета облаков не принадлежат режиму `Upper / Island`: одна палитра применяется
  ко всем типам.
- GUI цветов разделён на `Day sky` и `Night sky`: дневная группа содержит cloud
  palette, background/sunset и sun colors, ночная — cloud palette, background и
  aurora colors. Это две проекции одного канонического color owner, а не копии
  для Upper и Island.
- CloudField является владельцем направления, видимого цвета и интенсивности
  солнца. Тот же runtime передаётся MorphMesh; второй ручной азимут/высота/цвет
  в World Shadows не создаётся.
- MorphMesh владеет `DirectionalLight`, shadow map и shadow camera только как
  потребитель CloudField sun runtime. Его GUI настраивает тени, не солнечную
  траекторию.

## SkyTime и debug

- Один `evaluateCloudFieldSkyTime(...)` задаёт направление shader-солнца,
  MorphMesh light, marker и solar spline. Альтернативная debug-формула запрещена.
- World debug показывает сферу вокруг героя, толстую полную 24-часовую
  траекторию и marker текущего часа. Геометрия пути пересобирается только при
  изменении его параметров; при выключенном `D` нет per-frame rebuild.
- Все новые controls следуют `packages/tp-menu/docs/GUI_META_RULES.ru.md`: production Enable
  находится только в header корневого `CloudField`, а `Cloud Intervals` содержит
  `[legend][D][↺][ⓘ]` с независимым channel и Reset in-place.

## Производительность

### Island flow obstacles в State Field

- `state_field.island_obstacles_enabled` — отдельный opt-in consumer production
  IslandField records. Стабильный screen-pass и прежний State Field полностью
  сохраняются при Off; переход obstacle source active -> inactive один раз
  сбрасывает старую rolling history, чтобы временная дырка не оставалась в
  baseline. Пустой текущий slab не считается выключением source.
- В существующем RGBA8 ping-pong `R/G` остаются coverage/cloud type, `B` хранит
  текущую island occupancy, `A` — внешнюю flow-band. Новая texture, CPU readback
  и дополнительный render-pass запрещены; память State Field не увеличивается.
- Shader обрабатывает постоянный bounded loop максимум из восьми эллипсов.
  Consumer читает production Near/Mid/Far records с `renderFade > 0` и уходящий
  Far -> Preload до общего fade=0; новый Preload начинает с fade=0 и не создаёт
  obstacle. Отбор не зависит от camera-frustum mesh allocation. Records
  фильтруются по каноническому vertical shell/cloud slab и State Field window,
  затем bounded scratch выбирает строго ближайшие к центру окна без покадровой
  сортировки/GC; `renderScale` участвует в bounds/footprint.
- IslandField использует unwrapped layout-space, а облака — procedural
  field-space. Каждый obstacle обязан пройти `layout record → world → field`,
  иначе WORLD_SCROLL или автономная phase оторвёт cloud gap от видимого shell.
- Это 2.5D визуальное обтекание: внутри проекции coverage вычитается, во внешней
  полосе advection отклоняется по касательной. Оно не заменяет 3D SDF/fluid и не
  обещает отдельное поведение над верхом и под низом острова.
- Debug view/map читает те же production `B/A` каналы: оранжевый показывает
  реальную occupancy. Отдельная debug simulation или карта запрещена.

- В experimental path Upper и Island имеют независимые padded world-space AABB.
  Они проверяются по frustum активной игровой камеры; камера внутри bounds всегда
  сохраняет interval, отсутствие камеры работает fail-open.
- Включение interval происходит сразу, выключение задерживается на `150 ms`,
  чтобы пограничное движение камеры не вызывало моргание. Если оба interval вне
  demand, пропускается дорогой cloud raymarch, но sky/sun/stars/aurora composite
  продолжает работать.
- Island даёт дополнительную экономию, когда height mask оставляет мало занятых
  пикселей и bounds/mask отбрасываются до noise. `full_surface` этой occupancy-
  экономии не даёт.
- Island не создаёт собственную вторую карту: shader variant и uniforms почти
  бесплатны, а `WorldField.heightTexture` переиспользуется. Но если MorphMesh её
  больше не держит, CloudField становится единственным consumer и намеренно
  сохраняет общий ресурс в памяти. Для окна `489²` это примерно `0.91 MiB` GPU
  RGBA8 и `1.82 MiB` CPU backing arrays; при предельном `2049²` — около `16 MiB`
  GPU и `32 MiB` CPU. После выключения последнего consumer ресурс освобождается.
- Debug sphere/path и Island experiment выключены по умолчанию. Они не должны
  менять stable pixel path, аллоцировать кадр-за-кадром или запускать CPU readback.

## Общие GLSL-партиалы в march-шейдере

- `partials/perlin3d.glsl` не определяет `permute`/`taylorInvSqrt`: их обязан дать
  владелец шейдера. `CloudScreenPass.inlineMarchWorldPartials` инжектирует обе функции
  перед партиалом; удалять их или подключать `MorphMesh/header.glsl` целиком нельзя
  (дубли uniform-ов). Вариант с `CLOUD_ISLANDS` без них не компилируется и даёт
  полностью чёрный экран (дефект 22.10.2026).
- Любая ошибка компиляции march/composite материала обязана проверяться через
  `renderer.info.programs[*].diagnostics` и консоль `THREE.WebGLProgram` при приёмке:
  fullscreen pass с несобранной программой маскирует всю сцену, а не только облака.
- Quick `CLD` имеет три режима: `off` (pass выключен), `sky` (небо/aurora без марша
  облаков, `screen_clouds_enabled = false`) и `clouds`. Отсутствие облаков при живом
  фоне — это режим `sky`, а не поломка.
