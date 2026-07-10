# HeroCamera: текущая архитектура

## Цель

Камера работает как подвес оператора на птице или драконе:

- пользователь задаёт `yaw / pitch / radius`;
- точка крепления следует за персонажем, но не повторяет микрокачку физики;
- прыжок, пике и внешнее поле могут художественно сдвигать весь подвес;
- поверхность может только сократить плечо камеры, но не меняет фокус и углы;
- Character Motion, Field и Camera не читают конфиги друг друга.

## Порядок кадра

```text
HeroMotion facts
  -> raw socket (hero position + focus_offset)
  -> Rider Frame comfort volume
  -> visual focus / lookAt
  -> user Spring Arm (yaw, pitch, zoom radius)
  -> base camera lag (cam_follow_t)
  -> Motion Rig translation (Lift / Dive / Ride)
  -> collision PULL_IN (final geometry post-process)
  -> render camera + lookAt
```

Motion Rig двигает camera и lookAt одним offset. Collision проверяет уже
подвинутую конструкцию, поэтому Dive не может вернуть safe-камеру в землю.

## Границы систем

### Character Motion

Владеет скоростями, прыжком, падением, управлением, контактом и физикой.
Камера ничего из этого не меняет. В `HeroCameraMotionState` Character отдаёт:

- `selfVelocity / worldVelocity / totalVelocity`;
- `controlledMotionK` - вес явного jump/dive/input;
- `externalMotionK / externalVerticalSpeed` - подхват внешнего поля;
- `surfaceK / supportK / grounded / fieldNormal`;
- `externalVelocity / externalLiftAcceleration`;
- jump/dive/fall phases и jump event;
- `poseYaw / posePitch` для локального frame персонажа.

### ArcadeFlow / будущий Space Field

Владеет только внешними силами и поддержанием поверхности. Сейчас ArcadeFlow
заполняет нейтральные `external*` поля контракта. Space Field должен заполнять
тот же контракт; импортировать HeroCamera или её конфиг нельзя.

### HeroCamera

Владеет socket, framing, input, follow, cinematic rig и collision. Камера
читает только финальную позу и контракт движения, но не настройки Character или
Field.

## Rider Frame

Save-ключ пока называется `rider_anchor` для совместимости. Runtime-модель -
ориентированный Rider Frame:

- `forward / back` - длина зоны вдоль yaw птицы;
- `side` - поперечный радиус;
- `up / down` - отдельные вертикальные радиусы;
- `controlled_follow_t` - follow при явном действии игрока;
- `external_follow_t` - более вязкий follow от поля/поверхности;
- `max_step` - максимальная скорость anchor, units/sec;
- `enable` полностью отключает новый слой и возвращает Legacy Focus;
- `debug` рисует продольную трубу, raw socket, anchor, gap и оси птицы.

Поперечное сечение трубы - эллипс `side x up/down`. Пока socket внутри зоны,
anchor стоит. При выходе работает edge-follow: anchor доезжает только до границы
зоны, поэтому после остановки нет дополнительного возвратного движения.

Frame наследует только устойчивый yaw. Pitch/roll модели намеренно не
наследуются: визуальная анимация птицы не должна наклонять горизонт камеры.

## Spring Arm и input

- `focus_offset` - socket конкретной модели;
- `radius` - выбранный пользователем zoom;
- `radius_min / radius_max` - только границы ручного zoom;
- `yaw / pitch` - пользовательская орбита;
- `cam_follow_t` - lag свободной камеры за Rider Frame;
- `zoom_t` - скорость догона нового zoom radius;
- `zoom_input.sensitivity / pinch_k` - одинаковая шкала Mac и touch;
- `orbit_input.mode=TOUCH_ONLY` оставляет сглаживание только на iPhone/touch.

Collision имеет право временно стать ближе `radius_min`. Он никогда не
перезаписывает пользовательский `radius`.

## Motion Rig

Save-ключ `vertical_rig`, в GUI группа `Motion Rig`:

- `Lift` реагирует только на jump/double jump/air lift;
- `Dive` реагирует только на явный Ctrl/down intent;
- `Ride` реагирует на `externalMotionK / externalVerticalSpeed`;
- `Return` возвращает единый offset к нулю;
- `strength` масштабирует амплитуду всех рабочих каналов;
- `Advanced Signal` - сохранённый сглаженный jump signal камеры;
- `Legacy Fall` реагирует на любой спуск и по умолчанию выключен.

Обычное падение после прыжка не включает Dive. `fall_enable` оставлен только для
сравнения старого поведения и находится в `Legacy Advanced`.

## Collision

### PULL_IN (основной)

Модель соответствует spring arm игровых камер:

1. Сначала считается свободная camera с обычным `cam_follow_t`.
2. Проверяется отрезок от финального focus до финальной camera.
3. При первом пересечении длина плеча сокращается по тому же направлению.
4. Вход выполняется сразу: камера не сглаживается сквозь terrain.
5. После освобождения длина плавно возвращается через `pull_out_t`.

PULL_IN не меняет `yaw`, `pitch`, `focus`, `lookAt` или сохранённый zoom. Поэтому
при сходе с горы камера не запрокидывается вверх и не смотрит в землю. У земли
орбитальный input продолжает работать: при необходимости плечо просто
сокращается к socket.

Рабочие параметры:

- `enable`;
- `strategy=PULL_IN`;
- `surface` - проверка конечной позиции;
- `arm sweep` - проверка всего плеча;
- `margin` - радиус probe относительно локальной нормали heightfield;
- `arm samples` - грубые samples перед бинарным уточнением;
- `pull_out_t` - восстановление длины плеча.

### LEGACY_LIFT

Старый solver сохраняется для сравнения. Он ищет более высокий pitch и использует
`collision_response_t`, `adopt_mode`, `collision_adopt_t`. Эти параметры видны
только в `Legacy Advanced` и не читаются стратегией PULL_IN.

Текущее ограничение: collision использует heightfield `WorldField`. Для деревьев
и будущих произвольных объектов нужен отдельный scene-query adapter (sphere/capsule
sweep), но порядок Spring Arm менять не потребуется.

## Focus Rail и Legacy

При включённом Rider Frame рабочая стабилизация положения находится в Rider
Frame. Focus Rail оставляет общий вертикальный signal и lookAt reaction.

В `Legacy Advanced` находятся:

- старый pixel stability / Y anchor / mode timings;
- artistic aim offsets и advisory pitch floor;
- Legacy Fall;
- Legacy return curve;
- Legacy collision response/adopt.

Legacy-параметры не должны использоваться для настройки PULL_IN + Rider Frame.

## Конфиг и миграция

`schema_version=3`. HeroCamera читает сырой `confCamera`, нормализует его сама и
сразу сохраняет чистую новую схему. Это устраняет разное поведение браузеров из-за
подмешивания новых defaults в старый JSON.

Spawn и загрузка профиля выполняют отдельный `snapRuntime`: focus, свободный
Spring Arm и его damp-скорость атомарно переходят в новую систему координат.
Snap подтверждается на первом рассчитанном физическом кадре, потому что surface
contact может уточнить высоту героя уже после конструктора.
Обычные правки GUI этот snap не вызывают и сохраняют непрерывность движения.

Миграция v1/v2 -> v3:

- collision strategy становится `PULL_IN`;
- Rider Frame включается;
- `deadzone_xz/y_up/y_down` переводятся в `forward/back/side/up/down`;
- Legacy `fall_enable` выключается;
- старые jump `follow_k/y_max/in_t` читаются как Lift;
- неизвестные legacy-ключи больше не пересохраняются рядом с новой схемой.

Все новые слои имеют `enable` или strategy switch. Для старого поведения:

- выключить `Rider Frame`;
- выбрать `Collision > LEGACY_LIFT`;
- при необходимости включить конкретные Legacy-блоки вручную.

## GUI

```text
Camera
  Socket
  Spring Arm
  Input
    Zoom input
    Orbit input
  Rider Frame
  Focus Rail
  Motion Rig
    Lift
    Dive
    Ride
    Advanced Signal
  Collision
  Legacy Advanced
```

Collision специально плоский: в нём нет вложенных папок из одного параметра.

## Debug и производительность

- Rider Frame debug рисуется только при `Rider Frame > D`.
- Collision samples создаются только при видимом collision debug.
- Debug preview делает второй render pass только когда preview явно включён,
  HeroCamera выключена и world debug видим.
- Trace включается через `?cameraTrace=1` или camera/focus/collision diagnostics.
- Последняя агрегированная строка доступна в
  `document.documentElement.dataset.sunFlyCameraTrace`.
- При выключенном debug trace и временные debug Vector3 не накапливаются.

## Порядок настройки персонажа

1. Выставить `Socket.focus_offset` у спины/головы модели.
2. Настроить `Spring Arm radius/min/max` и стартовый pitch.
3. Включить Rider Frame debug и выставить размеры объёма по модели.
4. Настроить только `controlled_t`, `external_t`, `cam_follow_t`.
5. Проверить jump/dive с `Motion Rig.strength=0`, затем добавить Lift/Dive/Ride.
6. Включить `PULL_IN`, подобрать `margin` и `pull_out_t` на склоне и у земли.
7. Legacy-папку не трогать, пока явно не сравнивается старый режим.
