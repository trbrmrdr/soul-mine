# Правила движения пространства, персонажа и слоёв среды

Этот файл является главным контрактом по движению в `sun_fly`.

Он нужен не только для травы, а для всех будущих слоёв:
- поверхность;
- воздух;
- вода;
- космос;
- любые неоднородности среды;
- любые history/trail/debug-поля.

Главная идея:
- мы можем менять источник данных среды;
- можем заменять procedural-генерацию на внешние карты;
- можем добавлять новые слои;
- но базовая схема движения персонажа и пространства должна оставаться одной и той же.

## 1. Главные инварианты проекта

Есть два независимых контракта:

- обычная gameplay-физика и raw compatibility travel используют существующий
  `HERO_MOVE / WORLD_SCROLL`; в ветке `WORLD_SCROLL` двигается layout мира
  относительно Hero;
- явное редактирование позиции использует только absolute canonical
  `Move Hero in World` (§1.2.1). Оно двигает Hero, минует raw travel и не
  порождает `WORLD_SCROLL`.

Код обычной travel-ветки:

- вход движения: [`Hero.prepareFrame`](./Components/Hero/Hero.ts);
- прокрутка мира: [`MorphMesh.applyScroll`](./Components/MorphMesh/MorphMesh.ts);
- изменение world-state: [`WorldField.applyScroll`](./Components/WorldField/WorldField.ts);
- получение визуального сдвига: [`WorldField.getFieldShiftWorld`](./Components/WorldField/WorldField.ts).

Жёсткое правило:

- слой не придумывает собственную альтернативную систему движения мира;
- travel-слой опирается на общий `fieldOffset / phase / getFieldShiftWorld()`;
- placement-слой опирается на единственную canonical→local проекцию и один
  `ProductionFocus`, а не эмулирует travel;
- изменение любого из двух контрактов сначала делается в его composition-root,
  а не локально в одном consumer-е.

## 1.1 Carrier-speed пространства как скорость взаимодействия

В проекте есть два разных источника относительного движения:

- собственная скорость героя от ручного input, `Hero / Auto Motion` и inertia;
- скорость carrier-а пространства: `MorphMesh / WorldField speed`.

Для физики поля это оба валидные источники относительного движения. Если герой визуально стоит на месте, но `Morph Mesh Speed` двигает поверхность под ним, field-response обязан считать, что герой входит в поток с этой относительной скоростью.

Жёсткое правило:
- `WorldField.speed / FieldSample.flow_v` участвует в `effectiveMoveVelocity`, animation/debug и `ARCADE_FLOW speed_w / capture_w / follow`;
- carrier-speed не должен записываться обратно в `_appliedMoveVelocity` как собственная скорость героя;
- иначе скорость мира будет прибавлена два раза: сначала как движение поля, потом как скорость тела.

Практический тест:
- для автополёта без клавиатуры включить `Hero / Auto Motion`;
- для проверки carrier-flow можно не нажимать движение птицы и включить `MorphMesh / WorldField speed`;
- в `ARCADE_FLOW` должны расти `rel_speed / speed_w / capture_w` от собственной скорости героя или от carrier-flow;
- `follow_acc` должен реагировать на гору, потому что поверхность или сам герой создают относительное движение под точкой героя.

## 1.2 Владение Character Motion и Space Field

`Character motion` (GUI-группа `Hero / Abilities`) отвечает только за собственную модель движения героя.
Структура GUI героя: `Character → Camera → Camera control → Abilities`; внутри `Air movement phases`
фазы собраны как `Takeoff & Jump` (Start + Jump), `Air Lift`, `Dive`, `Glide`, `Landing`
(`Landing Assist` + `Landing Prediction`, бывший Automatic Landing). У каждой фазы есть header `⏻`:
выключенная фаза даёт строго нулевой вклад в движение. Составные части:
- `Start` — нулевая стадия старта: `speed_curve` напрямую ведёт собственную горизонтальную скорость от нуля до `Cruise / base_speed`, а `Jump / jump_1_h`, `jump_up_t`, `jump_1_curve` независимо задают вертикальный подъём;
- `Cruise` — после завершения Start накапливает и сбрасывает собственную горизонтальную скорость между `base_speed` и `max_speed`;
- `Boost` — временно умножает уже рассчитанную Cruise-скорость и не является отдельной базовой скоростью;
- `Agility` (`Cruise Speed / Agility`) — манёвренность от скорости: масштабирует только поворотную (поперечную курсу) составляющую отклика, время поворота = acc/dec_time × lerp(response_mul, curve(smoothstep(speed_range, self_speed))); прямолинейный разгон/торможение остаются на базовых acc/dec_time; медленная птица вертлявая, быстрая — инертная;
- `Air capability` — один режим возможностей героя: `JUMP_ONLY`, `GLIDE` или `POWERED_FLIGHT`;
- `Glide` — зависящее от собственной горизонтальной скорости ослабление падения без запоминания высоты и без создания подъёма;
- `Jump/Dive` — вертикальные команды игрока.

`Character Motion / Procedural Pose` оставляет только реально используемые
визуальные каналы: `Heading & Bank`, `Vertical speed → Pitch`, surface guards и
`Reverse Brake Pose`. Отдельный speed-based `Forward` удалён: физической
скоростью уже владеют `Start / Cruise / Boost`, а камера читает стабильный
`CameraTargetFrame` и не догоняет transform визуальной модели.

`Character Motion / Procedural Pose / Heading & Bank` имеет два режима источника Yaw:

- `INTENT` сохраняет прежнюю реакцию на быстрый desired/effective-вектор;
- `MOTION_SYNC` ведёт Yaw по собственной сглаженной `_moveVelocity`, поэтому
  разворот корпуса совпадает с фактическим изменением направления движения;
- в `MOTION_SYNC` Z-bank отдельно читает быстрый turn intent и может начать
  крен до завершения разворота корпуса;
- оба режима изменяют только визуальную позу модели. Они не меняют velocity,
  transform героя, Space Field или Hero Camera.

`Space field` отвечает за среду:
- корневой `field.enabled` является master-gate только для применения среды к герою:
  при `false` отключаются gravity/passive drag, Collider, Surface Arcade, terrain guidance,
  surface landing prediction и carrier-вклад, но sampling/debug остаются доступны, а
  self velocity, inertia, Jump, Air Lift, Dive, Boost и выбранные настройки не очищаются;
- высоту/толщину поля `field_h`;
- независимый gate `World Physics`: при выключении gravity и пассивная gravity-derived
  вертикальная реакция равны нулю, но Jump/Air Lift/Dive и выбранный Collider продолжают работать;
  дополнительно выключенный World Physics означает «космос»-скольжение: в воздухе без какой-либо
  команды собственная горизонтальная скорость и инерция героя не гасятся; любая нажатая команда
  (включая торможение назад с нулевым desired) и контакт с землёй гасят скорость обычными acc/dec_time;
- режим `COLLIDER_ONLY`: тот же односторонний boundary solver без `capture_w`,
  layer hold, surface follow, slope и flow drag;
- режим `ARCADE_FLOW`: Collider плюс явно включаемые `Capture`, `Layer hold` и `Surface follow`;
- режим `NEAR_FIELD`: только сохранённый legacy-путь для сравнения старых профилей;
- кривую влияния поля по высоте;
- захват потока `capture_w`;
- слой поверхности `ride_phi`;
- follow/slope/boundary реакции формы.

Правило:
- Space Field не меняет transform героя через debug или GUI; response выбирается одним
  `field.controller`, а отдельные runtime-блоки используют canonical header Enable;
- Physics/debug не импортируют Hero: consumer отдаёт нейтральный
  `SpaceFieldConsumerDebugState`, а отсутствующий provider трактуется как нулевой input;
- `Field Debug` принадлежит папке `Space Field`; root/child `D` и channel-легенда управляют
  сохранёнными world-debug флагами, выключенный root не выполняет sampling/render work;
- glide не должен притворяться удержанием поверхности или высоты;
- Surface arcade response не должен задавать собственную скорость героя;
- MorphMesh/WorldField speed участвует в относительной скорости поля, но не записывается обратно в self velocity героя.

Практическая диагностика:
- если птица медленнее падает при скорости, смотреть `Abilities / Air movement phases / Glide / glide_w`; сам Glide не должен поднимать птицу или возвращать её к прошлой высоте;
- если птицу ведёт сама гора/поверхность, смотреть `Space field / Surface arcade response / Capture / capture_w`, `Surface follow / follow_acc`, `Layer hold / layer_acc`, `ride_d`;
- если камера дёргается при фактически ровном движении героя, сначала изолировать `Camera / Spring Rig / Camera Lab`: Base-пружины, затем Controlled, External и Collision по одному;
- Character Motion и Space Field передают камере только фактический `CameraTargetFrame`; ни одна из этих систем не пишет focus/operator, а камера никогда не ограничивает transform или скорость героя;
- Camera Collision читает поверхность независимо и не наследует `field.enabled`: отключение
  Space Field освобождает героя, но не создаёт скрытой связи с camera-only solver-ом;
- сферы Focus/Operator Spring ограничивают только camera-lag. Выход персонажа за сферу ускоряет/ограничивает camera-point, но не возвращает персонажа внутрь.

## 1.2.1 Canonical Hero Placement и legacy Debug Map travel

Основная пользовательская команда размещения — `SunFlyApp.moveHeroInWorld(...)`.
Она принимает абсолютную canonical-world XYZ-цель и является единственным
composition-root путём для `World Recipe`, Quick `⌖ HERO` и основной Hero-команды
Debug Map.

Жёсткий контракт placement:

- один `HeroPlacementEditor` использует только `BaseApp.editableTransformHost`;
  его proxy во всех Scene/Map/Camera видах всегда находится в local/render `L`
  ровно на `hero.posHero`; canonical `C` вычисляется один раз только на границе
  команды `moveHeroInWorld(...)`;
- включение/выключение `⌖ HERO` или `⌖ START` не меняет camera pose, Orbit target,
  view/input owner и не запускает/retarget-ит Map flight. `Focus actor`, Reset,
  double-click и Map On/Off остаются отдельными явными camera-командами;
- placement напрямую проецирует canonical target в текущий local/render frame.
  Он не проходит через `HeroDebugTravelQueue`, speed limiter, physics-substep
  spatial budget или старый remainder, не меняет `world_motion`/`R` и никогда не
  вызывает `WORLD_SCROLL` ни из placement delta, ни из contact-correction, пока
  active/terminal placement pin владеет позицией;
- Hero синхронно удерживается точно в target на input и на отдельном
  editor/placement tick. Поэтому одинаковый контракт работает в Live и в Paused
  при simulation delta `0`; surface/contact sampling и production owners получают
  актуальную позицию в том же кадре;
- во время drag наружу публикуется только ограниченная наблюдаемая drag velocity.
  Она не становится self/physics velocity. На release placement pending равен
  нулю, XZ/Y placement velocity и физическая инерция обнулены, а обычные gravity
  и contact могут продолжиться со следующего advancing simulation frame.
  Terminal pin держит точный target один live-кадр, а при simulation delta `0` —
  до реального возобновления симуляции; camera-derived vertical intent также
  обнуляется и не может стать post-release Y-инерцией;
- Current Hero и authored `world_recipe.hero_start` — две разные точки.
  Current Hero drag не изменяет recipe и storage. `Hero Start` редактируется
  отдельным mutually-exclusive adapter-ом того же
  `BaseApp.editableTransformHost`: live-фаза меняет только recipe в памяти,
  drag-end сохраняет его одной транзакцией. Два adapter-а никогда не attach-ятся
  одновременно;
- явные команды `Move Hero to start` и `Set start from current Hero` являются
  единственными путями копирования между runtime Hero и authored Start;
- после финального Hero solve приложение один раз строит `ProductionFocus` из
  canonical позиции Hero и передаёт его Morph, Grass, Objects, Trees, Islands и
  Wind. Observer-camera остаётся только источником frustum/visibility;
- дальний placement отмечает discontinuity у следовых/retained owners: Grass не
  соединяет старую и новую точки ложным pressure trail, а Objects/Trees не
  накапливают цепочку outgoing generations;
- Map Document остаётся фиксированным canonical authored-документом; его общий
  render-parent применяет только `layoutScrollOffset = -R`, без второго масштаба.
  Marker и placement proxy остаются в `L`, поэтому их canonical адрес совпадает
  с документом после единственного преобразования `C = L + R`. Документ не
  ограничивает мир.
  Hero может выйти за его края; production render-window и owner residency обязаны
  продолжить генерацию вокруг `ProductionFocus`.

Старые raw `HERO_MOVE` / `WORLD_SCROLL` остаются отдельным compatibility travel
инструментом в collapsed `Legacy Travel Modes`. Для него `DebugMapDock` по-прежнему
не является владельцем физики: dock выдаёт временную XZ-дельту, `HeroMotion`
исполняет её через обычную simulation/queue, большая дельта расходуется по speed
и substep budget, а cancel/flush атомарно охватывают dock-stage и Hero remainder.
Этот legacy путь не используется и не рекламируется как основное перемещение Hero.

Канонические Tweakpane-группы идут в порядке
`Space Field → Travel Mode → World Recipe → Chunks → Hero → ~ World ~`.
`follow_target` Debug Map отвечает только за центр viewport. Legacy runtime reset
гасит pointer/pending input, возвращает Hero в config spawn, обнуляет unwrapped
travel-offset мира и заново центрирует карту, не сбрасывая production-конфиги и
автономные фазы среды.

## 1.3 Hero / air_capability: прыжок, планирование и полёт

Воздушные возможности героя задаёт одно каноническое поле `air_capability`. Runtime не должен собирать режим из независимых `can_fly`, Flight Support и Altitude Hold.

Режимы:

- `JUMP_ONLY` — наземный прыжок, один воздушный Double Jump до следующей реальной посадки и явный Dive/Ctrl для быстрого падения; герой может двигаться назад и не получает скрытой воздушной поддержки; в Surface Arcade участвует как `BOUNDARY_ONLY`;
- `GLIDE` — всё из `JUMP_ONLY` плюс только Character Glide: чем выше собственная горизонтальная скорость внутри `speed_range`, тем сильнее уменьшается падение; Glide не запоминает высоту, не возвращает к ней и не меняет нисходящую скорость на подъём; в Surface Arcade также участвует как `BOUNDARY_ONLY`;
- `POWERED_FLIGHT` — Glide плюс Air Lift/повторный подъём, вертикальное управление от камеры, near-ground Landing Assist, автоматический forward при старте с места и reverse brake без полёта назад; в Surface Arcade участвует как `CAPTURED_FLOW`.

Участие Hero в `ARCADE_FLOW` задаётся явной политикой, а не новым solver-ом:

- `BOUNDARY_ONLY` сохраняет sample поля, границу, контакт, grounded и численную коррекцию проникновения, но всегда обнуляет `capture_w` и не включает Arcade `support / layer / follow / slope / flow_drag`;
- `CAPTURED_FLOW` использует полную цепочку `speed_w -> capture_w -> flow_w` и её реакции `support / layer / follow / slope / flow_drag`;
- общий `field.drag_k` остаётся свойством среды и не подменяется capability-логикой; запрет выше относится к capture-зависимому Arcade `flow_drag`;
- при переходе из `POWERED_FLIGHT` в `JUMP_ONLY/GLIDE` захват и powered-only runtime-state должны сбрасываться сразу, без хвоста `release_t` и без изменения накопленной горизонтальной скорости героя;
- `Space/Ctrl` в `JUMP_ONLY/GLIDE` не двигают `ride_phi`: `Space` остаётся edge-командой Jump/Double Jump, а `Ctrl` запускает только собственный Dive героя и не создаёт скрытый layer-control;
- `ride_phi` и вертикальные команды слоя принадлежат только `CAPTURED_FLOW`/`POWERED_FLIGHT`.

Общие правила прыжка:

- наземный прыжок и Double Jump меняют вертикальный импульс, но сохраняют собственную горизонтальную скорость, cruise, inertia и направление;
- в `JUMP_ONLY` и `GLIDE` один Double Jump доступен в любой момент после отрыва и до реальной посадки, а не только в коротком jump-window;
- один и тот же launch-contact не должен сразу вернуть `grounded` и заново разрешить Double Jump: после старта latch блокирует launch/upward-кадры и снимается на следующем устойчивом контакте без движения вверх, обычно после фактического отделения; нулевой или погашенный импульс не должен навечно блокировать `grounded`;
- численная коррекция проникновения в поверхность может работать при активном latch, но не имеет права считаться новой посадкой;
- прыжок уже движущегося героя не перезапускает горизонтальную Start-стадию; автоматический набор forward разрешён только `POWERED_FLIGHT` при старте почти с нулевой скорости.
- вертикальные состояния взаимоисключающие: явный Dive отменяет остаток активной jump/Air Lift curve и сразу становится владельцем вертикального движения; обычный отпуск Air Lift всегда доигрывает настроенный visual release, а естественная гравитация не обрывает его;
- procedural vertical pose и animation state читают один resolved action signal: Jump/Air Lift дают положительную фазу, явный Dive и активный Camera 3D control — соответствующую управляемую фазу. Обычное падение под гравитацией без команды не считается Dive и возвращает позу к нейтрали через `x_out`; при смене Rise ↔ управляемый Fall используется вход новой фазы без промежуточного return;
- `takingOff` удерживается в течение стартового animation window, а однокадровым событием остаётся `leftGround`. Поэтому ранний Space, принятый до готовности GLTF-анимаций, не теряет takeoff-клип после загрузки модели.

Правила `GLIDE`:

- вес Glide считается только от собственной горизонтальной скорости героя, а не от carrier-speed мира и не от скорости камеры;
- Glide может компенсировать часть гравитации и демпфировать падение, но без отдельного подъёмного input не создаёт положительную вертикальную скорость;
- Altitude Hold, запоминание высоты, legacy release/decay и post-jump settle не входят в канонический runtime;
- удержание слоя поверхности остаётся ответственностью `Space field / Surface arcade response`, а не Glide.

`Terrain Approach` является вложенным guidance-слоем Glide, а не новым contact solver:

- он читает `WorldField` вперёд по относительному XZ-пути, но меняет только собственный вектор скорости Hero;
- при будущем пересечении с clearance он заранее поворачивает self-velocity к касательной рельефа и сохраняет её длину; Cruise, Boost, gravity и drag остаются владельцами величины скорости;
- набранная в пикировании вертикальная скорость может перейти в горизонтальное движение или подъём вдоль склона и в `GLIDE`, без создания дополнительной энергии;
- управляющая коррекция разрешена только для ручного быстрого `Dive/Ctrl`; естественное падение, AutoMotion, Landing Assist, Jump и Air Lift не могут её включить;
- локальный debug `D` может строить прогноз при любом текущем движении, но forecast не является input и при заблокированном guidance не меняет скорость Hero;
- planner не пишет позицию, grounded, contact, camera или surface response; окончательная непроницаемость остаётся у `ArcadeFlowResponse`;
- при выключенных `Terrain Approach` и его локальном `D` прогноз не сэмплируется и прежний Glide-path не меняется;
- подробная приёмка и debug-каналы: `Components/Hero/HERO_TERRAIN_APPROACH_RULES.ru.md`.

Правила `POWERED_FLIGHT`:

- `Space` запускает takeoff, Air Lift или повторный подъём по состоянию `HeroMotion`;
- общий для всех capability `Ctrl/down` запускает Dive и не гасит cruise, boost, self forward speed или inertia; только `POWERED_FLIGHT` дополнительно получает near-ground Landing Assist;
- `Camera control / mode` имеет один источник состояния во всех air-capability: `CAMERA_LEVEL` и `CAMERA_3D` используют yaw камеры, `FREE_ORBIT` полностью отвязывает горизонтальное направление героя от камеры; высоту от pitch `CAMERA_3D` добавляет только в `POWERED_FLIGHT`;
- `Camera control / camera_3d_model` обязан оставаться явным rollback-контрактом: отсутствие поля в старом save означает `LEGACY`; `LEGACY` выполняет прежние horizontal + vertical формулы и читает прежние flat-поля без миграции в новую модель;
- `DIRECTIONAL` является opt-in моделью: полный XYZ target имеет одну длину Cruise/Boost speed, а pitch только перераспределяет её между horizontal и Y; `neutral_pitch`, `pitch_deadzone`, `flight_pitch_range`, `pitch_curve` и `response_t` принадлежат только этой модели;
- в `DIRECTIONAL` нейтральный forward является powered velocity target и может удерживать level flight; Jump/Air Lift/Dive/Ctrl имеют приоритет и на время своего импульса полностью блокируют directional vertical controller;
- Hero Camera передаёт полный `viewForward` и семантические пределы orbit-pitch, но не владеет физикой: преобразование safe orbit range в независимый flight-pitch и итоговая скорость остаются в `HeroMotion`;
- в `FREE_ORBIT` mouse/touch/right-stick продолжают вращать обычную Hero Camera вокруг focus, а WASD считаются в frame собственного heading героя; heading хранит `HeroMotion` и обновляет только из собственной сглаженной `_moveVelocity`, без camera yaw, visual pose, surface flow и environment; Spring Rig и collision остаются общими;
- forward + camera pitch задаёт vertical target только в `CAMERA_3D`, но не запускает Start/Takeoff с земли и не заменяет Space/Ctrl; в `LEGACY` это отдельная скорость, в `DIRECTIONAL` — Y-проекция единого XYZ target;
- `Landing Assist` предугадывает и смягчает посадку по высоте/вертикали, но не является скрытым horizontal brake;
- явная остановка живёт в `Shift+назад` / reverse brake и ограничивает скорость до нуля, без полёта назад;
- посадочная анимация включается по prediction/contact условиям посадки, а не от самого факта удержания `Ctrl/down`.

Правила горизонтального control frame для всех трёх capability:

- `W` всегда означает `forward = F`, а `D` всегда означает `right = (-F.z, 0, F.x)`; обе оси горизонтальны, нормализованы и ортогональны;
- знак `A/D` не зависит от `air_capability`, `CAMERA_LEVEL`, `CAMERA_3D` или `FREE_ORBIT`;
- в `CAMERA_LEVEL/CAMERA_3D` источником `F` является горизонтальный forward Hero Camera, в `FREE_ORBIT` — сохранённый собственный heading героя;
- в `FREE_ORBIT` боковой input уже движущегося героя добавляет side к текущему forward и не делает мгновенный поворот на 90 градусов;
- боковой input из покоя не добавляет выдуманный forward: герой начинает чистое боковое движение относительно собственного heading;
- `POWERED_FLIGHT` по-прежнему не летит назад: `S` является brake/reverse brake; `JUMP_ONLY/GLIDE` могут двигаться назад, но используют те же оси.

Практический тест:

- в `JUMP_ONLY` после прыжка доступен ровно один Double Jump даже после истечения старого jump-window; повторное касание того же launch-frame его не переоткрывает;
- в `JUMP_ONLY` `capture_w / flow_w / support / layer / follow / slope / flow_drag` остаются нулевыми даже внутри активного Arcade-поля; поверхность по-прежнему даёт контакт и не пропускает тело сквозь непроходимую границу;
- в `GLIDE` при росте self-speed падение смягчается, но герой без нового импульса никогда не начинает набирать высоту;
- в `GLIDE` изменение скорости влияет только на Character Glide и не включает захват Surface Arcade;
- любой прыжок на скорости сохраняет горизонтальный импульс и не начинает разгон заново;
- во всех трёх capability проверить одинаковый знак `A/D`; в `FREE_ORBIT` side-only на ходу сохраняет forward, а side-only из покоя не создаёт forward;
- во всех трёх capability `Ctrl/down` запускает быстрый Dive, сохраняя направление и набранную горизонтальную скорость; в `JUMP_ONLY/GLIDE` при этом `ride_phi`, capture и Landing Assist остаются выключены;
- `Shift+Ctrl` снижает птицу без стопа, пока нет `назад`;
- `Shift+назад` останавливает горизонтальную скорость и может привести к посадке;
- активный boost не ломается от `Ctrl/down`, но может мягко уйти при явной остановке `Shift+назад`.

Touch-команды Hero:

- основной action отправляет один edge `Primary`; в `JUMP_ONLY/GLIDE` это Jump или единственный Double Jump, в `POWERED_FLIGHT` — Takeoff/Air Lift/Ascend по состоянию `HeroMotion`;
- `Dive` доступен во всех трёх capability, является удерживаемой собственной вертикальной командой вниз и не подменяет powered-only Landing Assist или horizontal brake;
- `Boost` отправляет отдельный edge и запускается только когда owner движения сообщает готовность;
- подпись, `enabled`, active-state и progress каждой кнопки берутся из `HeroMotionHudState`; touch-слой не повторяет capability, jump, cooldown или boost-ready формулы;
- в общем режиме `FLIGHT` первый свободный touch создаёт movement joystick и задаёт только горизонтальные `moveX/moveZ`, второй создаёт camera rate-stick; в режиме `CAMERA` порядок ролей обратный;
- touch по постоянной action-кнопке остаётся action и не создаёт movement/camera joystick; недоступная кнопка поглощает pointer, но не отправляет команду;
- actions постоянно видимы сверху, пока touch HUD включён. Правая mode-закладка меняет только порядок `FLIGHT / CAMERA`, а не `Level / 3D / Free`, и при переключении нейтрализует активные pointer.

Отложенный следующий этап:

- сглаживание движения на экстремальных скоростях, substeps для `ARCADE_FLOW/Space Field` и устранение стыков при быстром carrier-scroll не входят в этап `air_capability`;
- этапы 2–5 высокой скорости начинаются только после фиксации правды capability/control frame: измерение разрыва, substeps, перенос `ride_phi/contact`, затем раздельная проверка физического скачка и визуального стыка carrier-а;
- следующий этап должен сначала измерить разрыв по `delta-time`, contact/field response и world-scroll, а не добавлять скрытую коррекцию в Glide или камеру.

## 1.4 Runtime HUD для игровых переключателей

Tweakpane остаётся редактором параметров, но часто используемые игровые режимы должны иметь внешний HUD-переключатель и hotkey.

Правило:
- у приложения один `AppInputRouter` и один `GameHudRoot`; Touch/XR являются зарегистрированными source router, legacy Keyboard SunFly пока читается напрямую, а Quick Controls, Motion HUD и Touch Controls монтируются ролями в общий HUD-root;
- touch-интерфейс является переиспользуемым объектом `src/base/input/TouchControls`, а SunFly adapter только связывает generic actions с `HeroMotion`;
- AUTO-режим включается для touch/coarse-pointer и при телефонном/iPad resize браузера; расположение учитывает `visualViewport`, safe area и зарегистрированные HUD obstacles;
- каждый pointer принадлежит ровно одному владельцу: movement joystick, camera joystick или action. Роль не меняется до release; HUD pointer не должен одновременно вращать или масштабировать камеру;
- в dual-stick режиме `BaseHero` не владеет touch-drag, а `HeroCameraSpringArm` не владеет touch-pinch; mouse drag и wheel остаются активны;
- размеры обоих joystick и action-кнопок берутся из canonical `Base / Touch Controls (Сенсорное управление)`, а не из Hero/SunFly-копии;
- touch mode-закладка меняет canonical `BaseOptions.base.touchControls.mode`, а Tweakpane и HUD сохраняют его через обычный project options path;
- у переключателя должна быть видимая кнопка на сайте и hotkey, указанный прямо на кнопке;
- hotkey не должен срабатывать, когда пользователь печатает в input/textarea/select/contenteditable;
- HUD-индикаторы только читают runtime-state и не дублируют физическую логику;
- если индикатор показывает готовность boost/режима, он читает готовый runtime monitor вроде `boost_ready_k`, а не пересчитывает правила запуска заново;
- boost-индикатор должен показывать визуальную готовность/заполнение, а не сам факт `require_ready=false`; если speed/ready почти нулевые, он остаётся почти прозрачным;
- Tweakpane `Info` рядом с соответствующей группой должен упоминать внешний HUD/hotkey, чтобы было понятно, почему значение меняется вне панели.

Текущие HUD-элементы:
- `CAM / Control (Управление)` в нижнем `SunFlyQuickControls` выбирает `Level / 3D / Free`, а `Q` циклически переключает те же три значения через HeroMotion config;
- `PHY` переключает канонический `World Physics`, а внутри выбирает только `Surface Arcade / Collider Only` через существующий `field.controller`; отдельного physics-config в HUD нет;
- при `Free` camera orbit остаётся активным, но её yaw/pitch не попадают в управляющий frame персонажа;
- status-плитка boost слева только показывает `boost_ready_k`, активный boost и текущую self-speed; отдельная touch-кнопка `Boost (Ускорение)` отправляет action владельцу движения, но не повторяет проверку готовности.
- touch actions используют English primary и Russian reminder в скобках: `Takeoff (Взлёт)`, `Jump (Прыжок)`, `Double Jump (Двойной прыжок)`, `Ascend (Подъём)`, `Dive (Пике)`, `Boost (Ускорение)`.

## 2. Главная цепочка обновления

Обычный gameplay/travel кадр:

1. Игрок даёт ввод.
2. `Hero` превращает ввод в физический `move`.
3. `HERO_MOVE` меняет local/render позицию Hero; legacy `WORLD_SCROLL` передаёт
   `move` в `morphMesh.applyScroll(move)`.
4. `WorldField` обновляет общий navigation/layout state, фазу и текстуры поля.
5. После финального Hero solve один `ProductionFocus` передаётся всем production
   owners; слои показывают поверхность, траву, деревья, частицы, воду и воздух в
   собственных bounded окнах.

Placement кадр начинается раньше этой цепочки: `moveHeroInWorld` синхронно
задаёт absolute target и placement pin, после чего тот же Hero solve/contact и
тот же единственный `ProductionFocus` выполняются в текущем кадре. Placement
delta не проходит через пункт 3 raw travel-ветки.

Точка сборки слоёв:
- [`Sun-FlayApp.draw`](./Sun-FlayApp.ts#L476-L485)

Жёсткое правило:
- новый слой подключается в общий draw/update pipeline;
- новый слой не должен жить на отдельном рендер-цикле;
- новый слой не должен обновлять свой "мир" отдельно от `WorldField`.

## 3. Три типа координат

В проекте надо всегда различать три разных пространства.

### 3.1 Логические world-координаты

Это реальные координаты объектов и запросов среды.

Примеры:
- `hero.posHero`;
- запрос высоты/нормали;
- будущие запросы плотности воздуха, глубины воды, космической пыли.

Опорный код:
- [`WorldField._getFieldPosition`](./Components/WorldField/WorldField.ts#L573-L588)

Правило:
- любые внешние карты и любые procedural-поля должны уметь отвечать на запрос из world-позиции.

### 3.2 Видимое локальное окно слоя

Это окно, в котором слой реально рисуется сейчас.

Примеры:
- трава считает корни через [`grass/vertex.glsl`](./Components/shaders/grass/vertex.glsl#L99-L101);
- там используется `sm_path(offset + uFlowOffset, halfWindow)`.

Правило:
- видимое локальное окно может быть циклическим;
- в нём удобно держать инстансы, когда объекты бесконечно "едут" через один и тот же набор частиц/травинок/деревьев;
- это окно не равно логическому миру.

### 3.3 Окно памяти или history-окно

Это отдельная карта для эффектов с памятью:
- trail;
- следы;
- волны воздействия;
- локальные деформации;
- погодные или средовые следы;
- будущие interaction-поля для воды/воздуха/космоса.

Пример:
- [`GrassInteractionField.update`](./Components/Grass/GrassInteractionField.ts)

Правило:
- history-окно может быть больше видимого окна слоя;
- history-окно не обязано быть циклическим;
- debug-preview обязан показывать именно это окно, а не что-то "похожее".

## 4. Как должны жить слои среды

Все будущие слои должны строиться по одному шаблону.

Шаблон слоя:
- слой получает базовое движение из `WorldField`;
- слой сам решает, как именно визуализировать свои данные;
- слой может иметь своё видимое окно;
- слой может иметь своё history-окно;
- слой может иметь свой источник данных среды.

### 4.1 CloudField как первый слой неба

`CloudField` является gameplay-слоем среды, а не skybox-эффектом.

Правило:
- `CloudField` читает `WorldField.fieldOffset / speed / getFieldShiftWorld()`;
- density-map туч живёт в field-space;
- screen-preview обязан показывать ту же карту, которую читает `CloudField`;
- визуальный mesh тучи не является collider-ом;
- физика туч должна подключаться через sampler/response поля, а не через raycast по mesh.

`CloudSkyBox` остаётся дальним фоном и не должен получать gameplay-физику.

Что менять можно:
- как выглядит карта;
- как она генерируется;
- procedural это или внешний asset;
- сколько окон есть у слоя;
- как слой реагирует на героя;
- как устроен debug.

Что менять нельзя:

- единый navigation/layout контракт `WorldField` для raw travel;
- смысл compatibility-ветки `WORLD_SCROLL`;
- единый canonical Hero address и один `ProductionFocus` для placement и
  streaming consumers;
- границу между direct placement и raw travel: placement не должен возвращаться
  в `HeroDebugTravelQueue` или `MorphMesh.applyScroll`.

## 5. Правила для карт среды

В будущем карта среды может быть:
- полностью procedural в коде;
- shader-generated;
- собрана из texture-asset;
- собрана из нескольких texture-asset;
- загружена отдельно и редактироваться вне кода.

Жёсткое правило:
- смена источника карты не должна требовать смены логики движения мира;
- карта обязана подчиняться тем же world-координатам;
- карта не должна сэмплиться от камеры, экрана или произвольного локального UV, если она описывает именно мир.

Правильная модель:
- сначала есть world-position;
- потом есть преобразование world-position в координаты поля;
- потом есть сэмпл procedural-логики или внешней карты;
- потом есть визуализация конкретного слоя.

Неправильная модель:
- сначала рисуем красивый noise/texture;
- а потом пытаемся "подогнать" персонажа и мир под неё.

## 6. Правила для взаимодействия героя со слоями

Жёсткое правило:
- в слой передаётся не весь `Hero`, а только данные взаимодействия.

Сейчас для травы:
- в [`Sun-FlayApp.draw`](./Sun-FlayApp.ts#L479-L483) передаётся `hero?.getGrassInteractionState() ?? null`.
- это стабильный world-контракт героя:
- `position` = точка контакта слоя в мире;
- `forward` = forward самого героя, а не камеры;
- `up` = текущий surface up героя.

В будущем это может быть:
- позиция контакта;
- forward/ориентация контакта;
- несколько точек контакта;
- радиус;
- объём;
- нормаль;
- флаг наличия контакта;
- `null`, если контакта со слоем нет.

Правило:
- если герой летит над травой и не касается её, трава должна получить `null`, а не пытаться угадывать это внутри шейдера;
- поворот orbit-камеры не должен менять trail вообще;
- trail-слой не имеет права сам вычислять forward из камеры;
- точно так же потом будут работать вода, воздух и космос: слой получает факт взаимодействия, а не ищет героя сам.

## 7. Правила для history/trail/interactions

Это особенно важно, потому что такие эффекты чаще всего ломаются от путаницы координат.

Для trail и любых будущих history-слоёв:
- новый штамп взаимодействия ставится в локальной точке слоя;
- старый кадр переносится на `delta world-shift`;
- память эффекта живёт в своём history-окне;
- history-окно не должно завязываться на `Hero`-group;
- history-окно не должно циклически повторяться, если это ломает физический смысл следа.

Текущий пример:
- [`GrassInteractionField.ts`](./Components/Grass/GrassInteractionField.ts)

Правило:
- если след ушёл за край history-окна, он пропадает;
- если нужна более длинная память, увеличивается окно или уменьшается затухание;
- если нужна почти бесконечная память, надо делать tiled/clipmap/history-grid, а не возвращать wrap.

## 8. Правила для debug

Debug должен показывать правду о слое.

Правило:
- debug-plane всегда должен быть привязан к той же texture, которую реально читает слой;
- debug-plane должен иметь тот же размер окна, что и поле, которое он показывает;
- debug не должен рисовать "удобную картинку", если реальный слой читает другое пространство.

Текущий пример:
- [`GrassInteractionField._syncPreview`](./Components/Grass/GrassInteractionField.ts)

## 9. Правила конфигурации

Настройки должны жить рядом со слоем, который ими владеет.

Пример для травы:
- конфиг interaction: [`Grass.config.tree.interaction`](./Components/Grass/Grass.ts)
- GUI interaction: [`Grass.initGUI`](./Components/Grass/Grass.ts)

Жёсткое правило:
- если параметр описывает trail/debug/history/bending травы, он живёт в `Grass`;
- если параметр описывает только движение героя, он живёт в `Hero`;
- нельзя хранить настройки слоя внутри `Hero` только потому, что герой его триггерит.

## 10. Как добавлять новые слои surface/air/water/space

Перед добавлением нового слоя нужно ответить на пять вопросов.

1. Какой у слоя источник world-данных:
   procedural, texture, гибрид?

2. Какой у слоя видимый window:
   циклический или конечный?

3. Нужен ли слою history-window:
   следы, волны, деформация, turbulence-memory?

4. Что именно передаёт герой:
   точку, объём, радиус, нормаль, `null`?

5. Как выглядит debug:
   какую texture он показывает и какого она размера?

Если на эти пять вопросов нет ответа, слой ещё не готов к встраиванию.

## 11. Запрещённые паттерны

- Нельзя делать отдельную систему скролла мира внутри конкретного слоя.
- Нельзя прибивать history-поле к `Hero`-group или к камере.
- Нельзя лечить координатные баги ручными смещениями в debug-plane, если неправилен сам space-transform.
- Нельзя смешивать world-координаты, видимое локальное окно и history-окно в одну и ту же переменную "для удобства".
- Нельзя менять источник карты среды так, чтобы пришлось переписывать базовую схему движения мира.

## 12. Короткая памятка на будущее

- Если что-то "едет не туда", сначала проверять не шейдер, а цепочку `Hero -> MorphMesh.applyScroll -> WorldField`.
- Если debug не совпадает с визуальным эффектом, значит debug показывает не то окно или не ту texture.
- Если эффект с памятью внезапно появляется с противоположной стороны, значит в системе остался wrap.
- Если новый слой сложно встроить, почти всегда проблема в том, что не разделены `world`, `visible window` и `history window`.
