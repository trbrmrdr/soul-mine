# HeroCamera: Bone Socket + Dual Spring Rig v9

## Цель

Камера имитирует оператора, который летит за птицей или сидит на драконе:

- фокус удерживает персонажа в кадре;
- позиция оператора движется тяжелее и независимо от фокуса;
- пользователь владеет `yaw`, `pitch` и `radius`;
- камера не пишет transform, скорость или физику персонажа;
- collision является последним safety-слоем;
- дополнительные jump/dive/field-эффекты можно проверять по одному.

## Основной pipeline

```text
Character / Space Field
  -> CameraTargetFrame (фактическая позиция и motion facts)
  -> raw socket (object origin либо одна authored bone + focus_offset)
  -> Focus Spring -> focus point

raw socket + yaw/pitch/radius
  -> свободный endpoint Spring Arm
  -> Operator Spring -> operator point
  -> optional Controlled / External motion
  -> Collision (raw socket -> operator point)
  -> final camera

focus point + optional motion offset
  -> final lookAt
```

`Focus Spring` и `Operator Spring` являются двумя экземплярами одного
математического helper-а, но не используют общий state. Это две разные точки с
разными радиусами и вязкостью.

В основном пути нет Rider Composition, Focus Rail, Aim damping, Body Follower и
второго final follow. Они сохранены только как rollback-путь при выключенном
`spring_rig.enable`.

## Владение систем

### Character Motion

Владеет вводом, скоростью, прыжком, пике, посадкой, физикой и позой. Он передаёт
камере факты через `HeroCameraMotionState`, но не знает параметры камеры.

### Space Field / Arcade Flow

Двигает только персонажа и заполняет external-факты контракта. Поле не может
писать camera transform, focus, operator или camera config. Поэтому замена
Arcade Flow не требует переделывать базовые пружины.

### HeroCamera

Владеет socket, ручной орбитой, двумя пружинами, художественными camera-only
offset-ами, единым Actor Volume, collision и debug. Actor Volume читает только
фактические root/bone frames модели и не становится владельцем transform.

Жёсткий инвариант: Camera никогда не ограничивает движение героя. Любая сфера
камеры ограничивает только ошибку своей camera-point.

## Socket

По умолчанию `socket_bone=""`: `focus_offset` строится от логического `posHero`,
а XZ-смещение вращается только устойчивым `poseYaw`. Это прежний безопасный
`Object origin`, доступный до загрузки GLTF.

Опционально `socket_bone` хранит id ровно одной кости. В этом режиме позиция и
локальные оси socket следуют фактической визуальной pose выбранной кости, а
`focus_offset` становится её дополнительным локальным смещением в world units.
Один вычисленный raw socket является общим источником для Focus Spring,
Operator target и collision ray.

Камера, экранный picker и editable helper читают один world-frame кости. Он
включает authored animation, Model Mount, procedural `Heading & Bank`,
`Vertical speed → Pitch` и surface-align родителей модели. Поэтому видимая
кость и socket больше не расходятся при падении или наклоне поверхности.
`Object origin` остаётся отдельным стабильным fallback и не получает эти
визуальные наклоны.

Локальный `Socket D` лениво регистрирует adapter в единственном
`BaseApp.editableTransformHost`; `HeroCameraSocketEditor` не создаёт свой host
или input owner. Кнопка `⌖` возле `focus_offset` включает
`move + framed-local-offset`: общий codec двигает proxy и пересчитывает только
`focus_offset`; bone/skin не изменяются. При наведении на ось блокируются input,
follow и reset камеры. Только во время drag блокируется gameplay input,
фиксируются полный visual root модели и render-camera, но HeroMotion, physics и
world simulation продолжают кадр. Значение нормализуется и применяется live без
storage, затем сохраняется один раз на отпускании; Focus/Operator springs
продолжают прежний runtime state без snap. Выключенный `D` не создаёт
`TransformControls`, не resolve-ит frame и не обновляет editor, а один только
включённый `D` ничего не ставит на паузу.

При spawn, загрузке профиля или `teleported=true` весь runtime state снапается.
Обычное движение всегда проходит через пружины.

Визуальная модель не является обязательным camera anchor. Логические `posHero`
и Object-origin socket существуют до загрузки GLTF. Неприсутствующая выбранная
кость временно и без изменения save возвращает Object-origin fallback; поздняя
загрузка модели сама по себе не снапает и не перезапускает камеру. Полный snap
разрешён при spawn, телепорте, явной смене runtime-mode, загрузке профиля либо
явном выборе другой кости пользователем.

Procedural Pose `Heading & Bank` и `Vertical speed → Pitch` изменяют только
transform визуальной модели и не добавляются в логический `posHero`. Поэтому
`Object origin` остаётся стабильным. Явно выбранный bone socket, напротив,
осознанно читает итоговый bone world-frame вместе с этими parent transforms;
в Focus/Operator они попадают ровно один раз через raw socket.

`HeroCamera` активируется синхронно в `Hero.init`. Для нового или разреженного
save `Camera.enable=true`; сохранённое явное значение пользователя сохраняется.
Загрузка модели уточняет доступность bone frames, но не меняет authored
Actor Volume, orbit, focus или operator.

## Actor Volume

`Actor Exclusion` хранит одну ориентированную форму: `center_offset`,
`rotation_offset`, `radius{x,y,z}`. Это camera-only эллипсоид; он выталкивает
только endpoint оператора и никогда не перемещает героя, кость или skin.

При `bone_volume.enable=false` authored transform считается в root-frame
модели. При включении `start_bone/end_bone` midpoint двух костей становится
origin, направление Start→End — локальной Y-осью. Недостающий roll берётся из
root-frame всей модели: authored twist отдельной кости не скручивает объём.
Радиусы остаются ручными и не меняются от расстояния между костями. Если кость
ещё не загрузилась или выбор неполон, та же форма остаётся на root-frame:
отдельного fallback-конфига и второй collision-ветки нет.

При включении/выключении `bone follow`, выборе, замене или очистке любой кости
текущие world center/rotation формы сначала фиксируются, а затем пересчитываются
в локальные offsets нового Root/Bones frame. Поэтому уже настроенный bound не
телепортируется при переключении и после него следует обеим костям.

Кнопки `⌖` возле `center_offset`, `rotation_offset` и `radius_xyz` подключают к
одному app-scoped `TransformControls` соответственно
`move + framed-local-offset`, `rotate + local-euler` и
`scale + xyz-extents`. Одновременно активен только один adapter, включая Socket.
Proxy пересчитывается обратно в local source-frame; skeletal/model source не
мутируется. Оси Move совпадают с canonical base-frame, Rotate работает в
локальном rotation-frame, Scale — в итоговом ориентированном frame объёма. При
hover оси блокируются camera input/follow/reset; во время drag дополнительно
блокируется gameplay input и фиксируется visual pose. Значение меняется live без
записи в storage, а commit выполняется один раз на pointerup.

## Две bounded spring

Обе пружины являются критически затухающими: они не должны перелетать target и
раскачиваться вокруг него.

### Focus Spring

- target: raw socket персонажа;
- value: итоговая точка взгляда;
- `smooth_t`: вязкость взгляда;
- `max_lag`: максимальная дистанция focus от target.

Focus обычно быстрее Operator, чтобы персонаж оставался в кадре.

### Operator Spring

- target: свободный endpoint Spring Arm от raw socket;
- value: позиция оператора до collision;
- `smooth_t`: вес позиции камеры;
- `max_lag`: максимальное отставание оператора.

Target оператора считается от raw socket, а не от уже запаздывающего focus.
Поэтому две пружины независимы и не создают каскад двойной задержки.

### Что означает сфера

Сфера не является Dead Zone. Пружина работает непрерывно и внутри сферы. Радиус
задаёт только предел ошибки:

```text
lag <= max_lag  -> обычная критически затухающая пружина
lag > max_lag   -> camera-point ставится на границу, наружная скорость убирается
```

Касательная скорость сохраняется, поэтому точка может плавно скользить по
границе. Transform персонажа при этом не меняется.

## Spring Arm и input

- `radius_limits` ограничивает пользовательский zoom;
- `radius` хранит выбранную дистанцию;
- `yaw / pitch` задают орбиту;
- `zoom_t` сглаживает wheel/pinch;
- `orbit_input` сглаживает ручной yaw/pitch.

### Hero control frame

Hero Camera может быть источником горизонтального frame для `CAMERA_LEVEL` и
`CAMERA_3D`, но не меняет смысл осей по capability:

```text
forward = F
right = (-F.z, 0, F.x)
W = +forward
D = +right
```

`forward/right` всегда горизонтальны, нормализованы и ортогональны. Один и тот
же знак `A/D` используется в `JUMP_ONLY`, `GLIDE` и `POWERED_FLIGHT`.

Дополнительно frame содержит полный `viewForward` и семантические
`viewPitchMin/viewPitchMax` (вверх положительный). Они нужны только opt-in
`HeroMotion / Camera control / Directional Camera 3D`: HeroMotion переводит
безопасный orbit-pitch в независимый flight-pitch. Hero Camera не добавляет
скорость герою и не выбирает между `LEGACY` и `DIRECTIONAL`.

В `FREE_ORBIT` камера продолжает свободно вращаться, но источником `F` является
собственный heading `HeroMotion`, а не camera yaw. Сборка intent остаётся той
же: side-only input уже движущегося героя сохраняет его forward-компоненту и не
снапает движение на 90 градусов; side-only input из покоя не создаёт
искусственный forward.

Камера только предоставляет frame. Решение о сохранении forward, запрете
powered-backward и итоговой скорости остаётся у `HeroMotion`.

Input smoothing идёт до Operator target. Его выключение в Camera Lab снапает
runtime anchor к текущему input, поэтому повторное включение не даёт скачка.

### Runtime mode и композиция кадра

У самого Hero Camera два runtime ownership-состояния:

- `game` — рассчитанные focus/operator/collision записываются в активную camera;
- `observer` — риг продолжает рассчитываться, но scene-camera ему не принадлежит.

Пользовательский Quick CAM поверх общего `CameraCoordinator` показывает
`Game / Observer / Off`. В `Observer` единственная BaseApp Development Camera
следует за стабильным логическим `posHero`; socket bone, `focus_offset`,
procedural pose и внутренние пружины Hero Camera в её actor anchor не входят.
`Off` использует ту же Development Camera без follow. Локальные OrbitControls,
keyboard listeners и второй DevelopmentCameraController запрещены.
HeroCameraDebugRenderer никогда не пишет transform внешней scene-camera: у неё
остаётся один владелец.

`Game / Observer / Off` определяет только view (`hero / follow / free`). Отдельная
runtime-команда `Camera / Character` (`` ` / ~ / [ / ] / ' ``) выбирает input
owner в development-view. Поэтому свободный ракурс с управляемым Hero остаётся
`Off + Character`, а не превращается визуально в Observer. В Hero Play input
всегда зафиксирован на Hero.

### Lab ownership и input

- `viewCamera = development | hero` выбирает только активный ракурс.
- `inputOwner = inspect | hero | none` независимо выбирает владельца управления.
- Production Hero публикует `cameraOwnershipCapability`; lab coordinator вызывает
  её вместе с Base camera handoff, а не меняет внутренние пружины напрямую.
- Hero input имеет режимы `disabled / external / interactive`. `disabled` не
  опрашивает router и не держит DOM input; `external` читает только общий router;
  `interactive` использует переданный Base Keyboard и production camera input.
- Если Keyboard не передан, Hero не создаёт fallback `document keydown/keyup`.
  Поэтому inspect и Hero не могут одновременно захватить WASD.

`FREE_ORBIT` не является выключением камеры: это только frame управления
персонажем, независимый от camera yaw. `Debug Preview` и `Camera D` также не
являются runtime-mode и включаются отдельно от `Game / Observer / Off`.

Временная композиция игрового кадра сдвигает raw socket в плоскости Camera
Right/Up до обеих пружин. Development Observer использует общий Base pan/reset
contract и собственного character-relative composition offset не хранит.
Игровое смещение runtime-only и сбрасывается при смене режима, загрузке
config/profile и телепорте.

## Touch, iPad и viewport

- Mouse orbit использует Pointer Events и хранит конкретный `pointerId`.
- Когда контекстный `TouchControls` активен, он является единственным владельцем
  gameplay-touch. Общий режим `FLIGHT / CAMERA` определяет, получает ли первый
  свободный pointer движение или камеру; второй получает оставшуюся роль.
  `BaseHero` touch-drag и Spring Arm touch-pinch в этом режиме выключены; mouse
  drag и wheel продолжают работать.
- После второго быстрого touch один pointer может получить отдельного владельца
  `composition`. Его screen-delta проходит через `AppInputRouter` независимо от
  movement/look и сдвигает только временную композицию Hero Camera.
- Camera joystick является rate-stick: отклонение от точки собственного касания
  непрерывно преобразуется в `yaw/pitch × delta` до `AppInputRouter.sample()`.
  Начало одной сессии один раз синхронизирует orbit anchor, а отпускание сохраняет
  результат один раз, поэтому input smoothing не пересинхронизируется каждый кадр.
- Action-pointer никогда не становится camera-pointer. Disabled action тоже
  поглощает touch и не пропускает его к canvas.
- Проверка интерактивного HUD выполняется через общий `InputExclusionRegistry`, а
  геометрия Debug Map/Quick/TwinPeek — через `GameHudRoot` touch-obstacles: одного
  `stopPropagation()` недостаточно для capture-listener и карты с
  `pointer-events:none`.
- Координаты input нормализуются через фактический `canvas.getBoundingClientRect()`,
  а не через `window.innerWidth/innerHeight`.
- `BaseApp` обновляет renderer по canvas/ResizeObserver и общему
  `VisualViewportState`; `GameHudRoot` является единственным fixed-root и
  получает offset/size iOS `visualViewport` и safe-area.
- Камера работает до загрузки модели и не должна зависеть от `model.visible`,
  состояния loader или наличия частиц героя.
- SunFly передаёт canvas как `interactionTarget`; старый generic `lookTarget` и
  pinch-контракт удалены, чтобы второго владельца touch-камеры не существовало.

## Camera Lab

Camera Lab не создаёт альтернативную камеру. Он только пропускает стадии одного
pipeline и при bypass синхронизирует их state со входом.

Surface collision читает `HeroWorldMotionContext.surface`, а не concrete
MorphMesh. При `surface.available=false` collision/focus-ground runtime-ветка
диагностически недоступна, но сохранённые `collision.enable/strategy` не меняются.
Подключение production `MorphMeshHeroWorldAdapter` возвращает тот же solver без
миграции config; запись `MorphMesh.tmpCameraPos` остаётся обязанностью integration
adapter, а не Hero/HeroCamera.

Базовый порядок проверки:

1. `input_smoothing`;
2. `focus_spring`;
3. `operator_spring`;
4. `controlled_motion`;
5. `external_motion`;
6. `collision`.

Дефолт v9: Object origin, обе пружины и collision включены, Controlled и
External выключены.
Так базовую механику можно настроить без старых jump/field-таймеров.

## Controlled и External motion

Это необязательные camera-only эффекты после базовых пружин:

- Controlled включает Lift/Dive от подтверждённого движения героя;
- External включает Ride от внешнего поля;
- одинаковый offset применяется к operator и focus;
- выключенные оба канала немедленно сбрасывают общий offset и velocity/state.
- каналы взаимоисключающие: подтверждённые Dive или естественный Fall имеют
  приоритет над остаточным Lift, а завершившийся подъём не удерживается одним
  visual release-сигналом; Return включается только когда нового активного
  вертикального состояния нет.

Один input-intent не двигает камеру: например, заблокированный поверхностью
`Ctrl` без фактического снижения персонажа не опускает камеру.

## Collision

Collision выполняется после Operator Spring. `collision.strategy` применяется
одинаково при включённом Spring Rig и в rollback-пути:

1. `RIDER_HYBRID`: сохраняет длину плеча подъёмом; если это невозможно,
   сокращает плечо до ближайшей безопасной точки; затем применяет safety.
2. `PULL_IN`: сохраняет направление focus->camera и только сокращает плечо.
   Вход в препятствие мгновенный, выход восстанавливается через `pull_out_t`.

Луч начинается в фактическом raw socket текущего кадра, endpoint берётся после
Operator Spring. Пользовательский `radius_min` ограничивает zoom, но не мешает
collision временно сократить плечо. Actor Exclusion остаётся жёсткой границей
camera endpoint и не позволяет safety-точке войти в ориентированный Actor Volume.

Для `RIDER_HYBRID` raw endpoint ниже heightfield считается причиной collision,
а не готовой точкой после вертикального clamp. Solver сначала ищет lift с той
же длиной плеча, затем pull-in; итоговый endpoint обязан оставаться не ниже
`surface height + collision margin`. Поэтому восстановление не компенсирует
сначала подземную глубину, а затем дополнительный подъём Hybrid.

Hybrid решает этот endpoint в каноническом пространстве
`cameraFocus → operatorPoint`, до добавления `VerticalRig.offset`. Safe-точка
сразу записывается в `orbitPosPhys / posPhys` и в состояние Operator Spring;
Focus Spring при этом не снапается. При lift либо safety/Actor fallback
безопасная ориентация принимается только в runtime-anchor Spring Arm без
изменения пользовательского radius; при pull radius и сохранённая настройка
orbit остаются прежними. Художественный offset добавляется только к
render-camera и render-focus. Финальный render safety
остаётся страховкой для отрицательного offset, но не скрывает подземное
состояние рычага.

Полный `raySamples` применяется к direct-проверке и финальной проверке найденной
точки. Внутренний поиск lift/pull использует ограниченную coarse-сетку и не
вычисляет normal для каждой точки луча; если coarse-поиск пропустил тонкое
препятствие, выполняется bounded full-resolution fallback. Это сохраняет safety,
но не позволяет первому constrained-кадру у земли заблокировать input длинным
синхронным перебором.

Collision не переписывает сохранённые `yaw / pitch / radius`, transform или
физику персонажа. Исключение — `RIDER_HYBRID`: lift принимает безопасную
runtime-ориентацию Spring Arm, а constrained endpoint снапает только Operator
Spring. Это убирает скрытый подземный camera-state; Focus Spring остаётся
неприкосновенным. Финальная ground/Actor Exclusion проверка исправляет только
render camera point текущего кадра.

Текущий world solver работает по heightfield. Для деревьев и произвольной
геометрии позже нужен scene-query adapter со sphere/capsule sweep, но порядок
pipeline не меняется.

## Debug и TwinPeek

Debug разделён по владельцам:

- `Focus Spring > D`: target, focus point, lag и сфера max lag;
- `Operator Spring > D`: target, operator point, lag и сфера max lag;
- `Spring Arm > D`: пользовательские min/max radius;
- `Collision > D`: desired/lift/pull/safe/final и ray samples;
- `Actor Exclusion > D`: ориентированный объём, source-оси и bone endpoints,
  закрытые только для camera endpoint.

Строки легенды являются рабочими channel-toggle: каждая строка читает и меняет
свой `debug.channels.*`, а renderer не обновляет выключенный канал. `Debug
Preview` синхронизирует отдельную GPU-camera независимо от world debug; он не
переключает runtime-mode и не получает управление внешней camera.

Локальный `D` использует общие цветовые токены с легендой TwinPeek. Родительский
`D` агрегируется общей системой и не дублируется feature-кодом.

`Socket` и `Actor Exclusion / Bone Volume` используют один transient SVG-picker
в существующем `GameHudRoot`. Main показывает центральную структурную цепь,
All — весь скелет. Режимы и target (Socket/Start/End) взаимоисключающие;
повторный клик закрывает picker. Клик заменяет ровно выбранный target, активная
кость подсвечена зелёным. `Object origin` очищает Socket, Start/End имеют
собственный Clear. Скрытый picker не обходит скелет и не участвует в frame
update; отдельную camera, canvas, DOM input owner или полный список Tweakpane
он не создаёт.

`socket_bone` регистрируется как custom serializable value у Folder Clipboard:
его нет в виде второго list-input, но Folder JSON переносит выбор вместе с
`focus_offset`. Quick CAM показывает выбранную кость только read-only и даёт
`↗` к канонической папке Socket.

`Pause animation` доступна только при открытом picker и замораживает только
skeletal mixer модели в текущей позе. Hero Motion, мир, физика и обе камеры не
останавливаются. Закрытие picker, смена/уничтожение Hero всегда снимают эту
runtime-паузу; она не сохраняется в `confCamera`.

Collision не выводит числовые monitor/graph в GUI: его диагностика существует
только как world geometry с channel-toggle в легенде. Мониторы пружин остаются
`lazy`; world mesh/line/sphere не создаются, пока соответствующий `D` выключен.

`?cameraTrace=1` добавляет в `[HeroCamera][focus_trace]` отдельный объект
`spring_rig` и диапазоны/пики обеих пружин. Без URL/debug/diagnostics trace не
ведёт кадровый буфер.

## Конфиг и миграция

Текущая схема: `schema_version=9`.

Новые группы:

```text
spring_rig
  enable
  focus: radius, smooth_t, debug
  operator: radius, smooth_t, debug

camera_lab
  enable
  input_smoothing
  focus_spring
  operator_spring
  controlled_motion
  external_motion
  collision

socket_bone: string ("" = Object origin)

collision.actor_exclusion
  enable
  center_offset: Vector3
  rotation_offset: Vector3 (radians, XYZ)
  radius: Vector3 (X width, Y height, Z length)
  bone_volume
    enable
    start_bone
    end_bone
  debug
```

Save v8 и старше один раз переводит Actor Exclusion из
`radius_xz_k/radius_y_k + padding` в абсолютные `radius{x,y,z}`, а прежний
центр bounds — в `center_offset` root-frame. Удалённые Actor-поля больше не
записываются. Остальные Legacy camera-слои сохраняются: выключение
`spring_rig.enable` возвращает прежний путь для сравнения. Объекты вложенного
config обновляются in-place. Старые `LEGACY_LIFT`, `collision_response_t`,
`adopt_mode`, `collision_adopt_t` и `debug_draw_mode` больше не входят в
runtime-конфиг; номер схемы из-за этой чистки не повышается.

## Рабочий GUI

```text
Camera
  Socket
    selected_bone (read-only)
    Main bones / All bones / Pause animation / Object origin
  Spring Arm
  Input
  Spring Rig
    Focus Spring
    Operator Spring
    Camera Lab
  Collision
    Actor Exclusion
      center / rotation / radius
      ⌖ возле center / rotation / radius: Move / Rotate / Scale
      Bone Volume: Start / End picker
```

При активном Spring Rig старые `Rider Composition`, `Aim`, `Focus Rail`,
`Motion Rig` и `Legacy Advanced` скрыты, чтобы настройка не разрасталась.

## Порядок настройки персонажа

1. Оставить `Object origin` либо открыть `Main bones`/`All bones` и выбрать одну
   кость на птице; затем уточнить `Socket.focus_offset`.
2. Настроить `Spring Arm.radius_limits`, radius, yaw и pitch.
3. Оставить в Camera Lab только Base без Controlled/External.
4. Настроить Focus Spring по удержанию персонажа в кадре.
5. Настроить Operator Spring по ощущению массы.
6. Проверить collision на земле, склоне и близком zoom.
7. Включить Controlled и настроить Lift/Dive.
8. После готового Space Field включить External.
