# HeroCamera: текущая модель и план

## Что уже сделано

- Камера строится от цепочки точек взгляда: `rawFocus -> visualFocus -> lookAtFocus`.
- `rawFocus = hero.pos + focus_offset`, это сырая точка персонажа.
- `visualFocus` сглаживает движение фокуса отдельно по XZ и Y, чтобы поток/земля не дёргали камеру каждый кадр.
- `lookAtFocus` добавляет временную вертикальную реакцию только при реальном движении вверх/вниз, без постоянного `aim_up` в обычном полёте.
- Debug-камера/frustum - только отдельная отрисовка состояния камеры; она не подменяет реальную scene camera.
- Debug orbit больше не отдельная настройка: при выключенной HeroCamera любой включённый camera/follow/focus/collision debug двигает debug/scene камеру вместе с `visualFocus` и смотрит в `lookAtFocus`.
- Камера разделена на базовую орбиту и collision-слой.
- `adopt_t` меняет внутренний orbit anchor, а не напрямую пользовательский `yaw/pitch/radius`; ручной поворот стартует от текущей видимой safe-камеры.
- Collision-математика вынесена в `HeroCameraCollision.ts`, чтобы `HeroCamera.ts` не разрастался дальше.
- В `Follow` есть `radius`, `radius_min` и `radius_max`.
- `radius_min` и `radius_max` рисуются полупрозрачными сферами, когда раскрыт `Camera > Follow`.
- Старый `collision_prior` как отдельный флаг убран из рабочего конфига и GUI.
- `Collision` разделён на две активные части:
  - `surface` проверяет саму позицию камеры относительно поверхности.
  - `ray` проверяет луч `focus -> camera` на пересечение с terrain.
- `margin` применяется только к позиции камеры: нижний уровень считается от поверхности под текущей позицией камеры.
- `ray` не имеет margin-отступа и проверяет только пересечение самого луча с surface.
- `PULL_TO_FOCUS` и `ray_fallback` удалены, потому что они путали схему и тянули камеру к минимальному радиусу.
- `cam_follow_t` теперь тянет финальную камеру к уже посчитанному safe target через damping-state.
- Базовая орбита и collision работают от `visualFocus`, а финальный `camera.lookAt` смотрит в `lookAtFocus`.
- Старый `cam_curve` скрыт из GUI: base/orbit больше не делает отдельный lerp, чтобы не было двойного сглаживания.
- `collision_response_t` сглаживает сам collision target через damping-state, чтобы ступеньки поверхности не дёргали camera2 напрямую.
- Старый `collision_response_curve` скрыт из GUI и сохранён только в конфиге для совместимости.
- `collision_adopt_t` работает как линейное время принятия collision-камеры: за это время процент адаптации идёт от `0` до `1`.
- Добавлен `debug_draw_mode`:
  - `PANEL_ONLY` - только GUI-мониторы.
  - `WORLD_WHEN_CAMERA_OFF` - world debug только при выключенной hero-camera.
  - `WORLD_ALWAYS` - world debug всегда.
- В ray debug оставлена отрисовка sample-точек, точки поверхности и линии от sample к surface.
- В collision debug добавлены радиусы:
  - `r0` - сырая Camera 0, которую запросил оператор.
  - `r1` - surface-safe Camera 1.
  - `r_lift` - orbit-clear кандидат очистки луча.
  - `r_ray` - выбранная raw ray-камера.
- `r2` - финальная Camera 2 после radius clamp.
- Старый `Force Follow` удалён из GUI/runtime: реакция камеры на прыжок, падение и будущие внешние ускорения живёт в `Camera > Focus`.
- В diagnostics оставлен `view_angle`, чтобы видеть угловой рывок кадра без отдельного focus-state и лишнего графика скачка фокуса.

## Главная логика

`enable` управляет только игровой камерой:

- `enable=true` - работает игровая камера со слоями focus, follow, collision и adopt.
- `enable=false` - работает внешняя базовая камера проекта.
- `enable=false` и включённый debug - debug/scene камера держит текущую дистанцию до `visualFocus`, смотрит в `lookAtFocus` и вращается вокруг героя.
- debug-камера остаётся независимой world-отрисовкой и не двигает реальную камеру.

Неверная схема:

```text
raw orbit проваливается под землю
final camera остаётся safe
потом поверхность исчезает
final camera резко возвращается к накопленной плохой raw orbit
```

Правильная схема:

```text
raw orbit camera0
-> collision constraints
-> collision-safe target
-> collision_response_t сглаживает safe target
-> collision_adopt_t адаптирует внутренний anchor/base-orbit
-> cam_follow_t тянет финальную камеру к safe target
-> lookAt смотрит в `lookAtFocus`
-> final camera
```

То есть если collision включён, рабочее состояние больше не должно копить нижнюю/невалидную орбиту. Сырая Camera 0 может рисоваться в debug как запрос пользователя, но финальная камера должна двигаться только к safe-камере.

## Сжатые правила камеры

- Камера строится как операторный стек, а не как набор прямых правок позиции.
- Каждый слой камеры возвращает target/state, а реальная камера двигается только через финальный smooth/operator.
- Пользовательская орбита `yaw / pitch / radius` принадлежит только пользователю, GUI и явному capture camera.
- Collision, adopt, focus reaction, debug и field response не должны писать в пользовательские `yaw / pitch / radius` в обычном runtime.
- `adopt_t` не двигает финальную камеру напрямую, а адаптирует внутренний anchor/base-orbit к safe-орбите.
- Hard clamp/projection нужен как safety math, но он должен происходить до финального flow.
- Если clamp виден глазами как скачок, это ошибка порядка операторов.

Правильный порядок:

```text
User Orbit
-> Base Anchor
-> Focus Radius Reaction
-> Jump Grip Offset
-> Collision Projection
-> Collision Response
-> Collision Adopt Memory
-> Final Safety Projection
-> Final Camera Flow
```

## Damping

- Общий damping-helper живёт отдельно от камеры и должен переиспользоваться другими реакциями пространства.
- Damping хранит `current`, `velocity`, `target`, `smoothTime`, `delta`.
- Damping нужен для focus reaction, collision response, final camera flow, ударов, потоков и реакций пространства.
- Damping не нужен для чистой геометрии, debug-отрисовки и разового расчёта safe target.
- Final damping velocity нельзя обнулять только потому, что камера почти догнала target: target героя движется каждый кадр, и такой snap даёт заикание.
- Исключение: при выходе из collision constraint можно обнулить вертикальную составляющую final damping velocity, если она уже направлена в сторону нового вертикального target. Это убирает накопленный провал камеры после горы, не ломая горизонтальный follow.
- Такое же исключение действует для `collision_response` velocity: при release нельзя тащить накопленную вертикальную скорость в сторону нового нижнего target, иначе камера после горы выглядит как самостоятельный рывок вниз.
- Пока collision response активен или только что отпущен, финальный `cam_follow_t` не должен быть быстрее половины `collision_response_t`. Иначе слишком маленький `cam_follow_t` почти напрямую показывает release/drop, обходя сглаживание collision-слоя.
- `response_curve` не должна применяться к микрошагу каждого кадра, иначе ease-in кривые превращаются в залипание.
- Если нужен художественный профиль реакции, он должен управлять целевым событием или амплитудой, а не ломать физику damping.

## Collision adopt

`collision_adopt_t` не работает как жёсткий таймер "подождали и сразу приняли safe-камеру" и не работает как экспоненциальный магнит.

Правильная модель:

- Пока collision давит на камеру, базовое orbit-состояние постепенно адаптируется к safe-состоянию.
- Процент адаптации считается линейно: `phase = elapsed / collision_adopt_t`.
- Collision target может двигаться каждый кадр, но `phase` не сбрасывается.
- Если collision длился мало времени, базовая орбита адаптируется чуть-чуть и камера мягко вернётся назад.
- Если collision длился долго, базовая орбита оператора почти полностью станет safe-состоянием.
- Когда герой съезжает с горы, камера не должна падать в старую глубокую позицию.

## Timing

Минимальная схема без раздувания кода:

- `cam_follow_t` - базовая скорость слежения внутренней orbit-камеры за collision-safe target.
- `focus.xz_t` - сглаживание `visualFocus` по горизонтали.
- `focus.self_y_t` - fallback сглаживания Y для self-движения.
- `focus.rise_y_t / fall_y_t` - отдельное сглаживание Y при подъёме и падении.
- `focus.world_y_t` - сглаживание Y, когда героя несёт поток/поверхность, а не явный self input.
- `focus.ground_y_t` - сглаживание Y рядом с землёй, где поверхность даёт мелкие ступеньки.
- `focus.y_deadzone` - мёртвая зона вертикального фокуса без self-сигнала.
- `focus.vertical_signal_t` - сглаживание входной вертикальной скорости перед lookAt/radius реакцией.
- `focus.vertical_t / vertical_hold_t / vertical_release_t / vertical_curve` - вход, удержание и мягкое отпускание реакции lookAt/radius на вертикальную скорость.
- `focus.jump_enable` - выключенный по умолчанию jump-слой, который работает только от прыжкового сигнала motion.
- `focus.jump_signal_t / jump_release_t` - вход и выход jump-слоя.
- `focus.jump_focus_y_max / jump_camera_y_max / jump_radius_out_max` - максимальные временные offsets для точки взгляда, подъёма камеры и отъезда камеры назад.
- `collision_response_t` - скорость реакции самой collision-камеры на новый safe target; хранится как offset от focus, чтобы не тормозить движение героя.
- `cam_curve` и `collision_response_curve` - legacy-конфиги, сейчас не показываются в GUI и не управляют runtime.
- `collision_adopt_t` - линейное время принятия safe-орбиты внутренним `orbit anchor`; пользовательские `radius/yaw/pitch` обновляются от anchor только при явном ручном вводе камеры.

Не надо заводить отдельное время на каждую debug-камеру. Это быстро сделает систему неуправляемой.

## Focus

`Camera > Focus` нужен, чтобы земля и поток не управляли кадром так же резко, как ручной взлёт/пике.

- `rawFocus` - сырая точка героя с `focus_offset`.
- `visualFocus` - сглаженная точка, вокруг которой строятся orbit/collision.
- `lookAtFocus` - точка взгляда финальной камеры и debug-camera.
- `rise_y_t` применяется при положительном `motionState.selfVelocity.y`, `fall_y_t` - при отрицательном.
- `self_y_t` остаётся fallback-настройкой для self Y.
- `world_y_t` применяется, когда Y пришёл от поля/потока/поверхности через `motionState.worldVelocity.y`.
- `ground_y_t` применяется ниже `ground_h` над поверхностью.
- `vertical_deadzone` отсекает мелкие вертикальные колебания птицы.
- `vertical_full_v` задаёт скорость, на которой вертикальная реакция становится полной.
- `vertical_signal_t` сглаживает сырой вертикальный input, чтобы jump-импульс не дёргал камеру каждый кадр.
- `vertical_t` и `vertical_curve` задают вход реакции.
- `vertical_hold_t` удерживает текущую реакцию короткое время после пропажи вертикального сигнала.
- `vertical_release_t` задаёт мягкое отпускание реакции, чтобы после резкой остановки падения камера не останавливалась мгновенно.
- `rise_focus_y` и `fall_focus_y` сдвигают `lookAtFocus` при подъёме/падении; при нулевой вертикальной скорости эффект возвращается к нулю.
- `rise_radius_in` и `fall_radius_in` временно подтягивают камеру внутрь по радиусу, но не перезаписывают пользовательский `radius`.
- `jump_enable` включает отдельную реакцию только на Space/air jump. Поток, поверхность и просто большая высота над землёй не запускают её без `motionState.jumpActive`.
- `jump_height_full` задаёт высоту, на которой диагностический `jump_k` становится полным.
- `jump_focus_y_max`, `jump_camera_y_max`, `jump_radius_out_max` задают максимальные временные смещения. Они применяются только к lookAt/final target и не записываются в `radius/pitch`.
- `jump_release_t` должен быть заметно мягче, чем вход, чтобы при посадке камера не схлопывалась мгновенно.
- `auto_pitch_floor` поднимает слишком низкий `pitch`, когда включены `collision.enable` и `collision.surface`.
- Минимальный pitch считается как `asin((collision.margin + focus.pitch_clearance - focus_offset.y) / radius)`, затем clamp в общий диапазон pitch.

Практический смысл: у земли можно сделать `ground_y_t` и `world_y_t` медленнее, чем `self_y_t`, а прыжок успокоить через более высокий `rise_y_t`. Падение лучше отпускать через `vertical_hold_t / vertical_release_t`, чтобы камера доезжала по инерции после резкого торможения.

Для быстрого сравнения со старым поведением: поставить `rise_y_t = self_y_t`, `fall_y_t = self_y_t`, `vertical_signal_t = 0`, `vertical_hold_t = 0`, `vertical_release_t = vertical_t`.

## Focus debug

В `Camera > Focus` есть debug toggle `D`.

World-отрисовка:

- красная точка - `rawFocus`;
- зелёная точка - `visualFocus`;
- жёлтая точка - `lookAtFocus`;
- зелёная линия - от сырого фокуса к сглаженному;
- жёлтая линия - от сглаженного фокуса к точке взгляда;
- голубой/синий/белый векторы - `selfVelocity`, `worldVelocity`, `totalVelocity`.
- оранжевые векторы - jump-grip смещение lookAt и вертикальное смещение камеры.
- графики `motion_raw_y`, `motion_y`, `motion_k`, `motion_hold`, `look_y_offset`, `radius_in` показывают, когда включилась вертикальная реакция, как она сгладилась и какой эффект дала.
- графики `height_h`, `jump_active`, `jump_h`, `jump_grip_h`, `jump_k`, `jump_focus_y`, `jump_camera_y`, `jump_radius_out` показывают, какая высота прыжка пришла из motion и какие offsets реально применяются камерой.

Когда `Camera.enable=false` и включён debug, debug/scene camera тоже смотрит в `lookAtFocus`, поэтому можно сравнивать то, что рисуется, с тем, куда реально должен смотреть игровой кадр.

## Debug margin

Отрисовка collision margin:

- точка ray sample на луче;
- точка поверхности под sample;
- линия от ray sample до поверхности;
- цвет sample:
  - safe - sample выше поверхности;
  - blocked - sample ниже поверхности.

Сам ray всегда проверяется на пересечение, но без отступа. Расчёт "на сколько камера выше земли" живёт отдельно и относится только к позиции камеры относительно поверхности под камерой.

## Debug draw mode

Когда hero-camera включена, вся отрисовка debug-линий внутри этой же камеры плохо читается.

Режим отображения:

- `PANEL_ONLY` - только GUI-мониторы, без world debug.
- `WORLD_WHEN_CAMERA_OFF` - полная world-отрисовка только когда hero-camera выключена.
- `WORLD_ALWAYS` - принудительно рисовать world debug всегда.

По умолчанию нужен `WORLD_WHEN_CAMERA_OFF`.

## Следующий план работы

1. Проверить в игре, что при включённом collision финальная камера идёт к safe-камере через `cam_follow_t`.
2. Проверить, что raw Camera 0 может показывать запрос ниже поверхности только как debug, но рабочая камера не возвращается к ней скачком.
3. Настроить `collision_response_t`: большее значение должно гасить секторные скачки поверхности без `response_curve`.
4. Настроить `collision_adopt_t`: маленькое значение быстрее принимает safe-орбиту, большое значение медленнее принимает её.
5. Если ray всё ещё ловит лишние холмы, править именно геометрию проверки луча, а не возвращать margin на ray.
6. После стабилизации вынести world debug draw из `HeroCamera.ts` в отдельный `HeroCameraDebugDraw.ts`.

## Главный принцип

Камера не должна возвращаться к невалидной позиции.

Если collision включён, валидная камера - это safe-камера. Все плавности должны работать между валидными состояниями, а не между валидным и проваленным состоянием.
