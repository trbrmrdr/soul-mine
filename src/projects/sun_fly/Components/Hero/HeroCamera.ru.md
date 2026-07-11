# HeroCamera: Rider Camera v5

## Цель

Камера работает как оператор, закреплённый на птице, драконе или другом
летающем персонаже:

- пользователь владеет `yaw`, `pitch` и `radius`;
- небольшое движение модели не раскачивает кадр;
- при управляемом и внешнем движении камера следует с разной вязкостью;
- персонаж не может бесконечно вылетать из кадра;
- прыжок и пике двигают camera position и lookAt одним offset;
- поверхность и объём персонажа являются последним safety-слоем;
- Character Motion, Space Field и Camera общаются только через runtime-контракт.

## Порядок кадра

```text
Character / Field motion facts
  -> raw socket (hero position + focus_offset)
  -> Rider Composition (Dead -> Soft -> Hard)
  -> visual focus / lookAt
  -> Spring Arm (yaw, pitch, user radius)
  -> Motion Rig (Lift / Dive / Return)
  -> RIDER_HYBRID collision + Actor Exclusion
  -> final camera + final lookAt
```

В основном пути нет второго поступательного follow после Rider Composition.
Это важно: две последовательно сглаженные позиции создавали отставание, перелёт
и дрожание при возврате. `cam_follow_t` сохранён только в Legacy.

## Границы систем

### Character Motion

Владеет скоростью, прыжком, пике, посадкой, физикой и процедурной позой. В
`HeroCameraMotionState` передаёт только факты:

- `selfVelocity`, `externalVelocity`, `worldVelocity`, `totalVelocity`;
- `controlledMotionK` и `externalMotionK`;
- jump/dive/fall phases и вертикальные сигналы;
- `surfaceK`, `supportK`, `grounded`, `fieldNormal`;
- `poseYaw` для ориентации Rider Composition.

Камера не читает конфиг Character Motion и не меняет персонажа.

### ArcadeFlow / будущий Space Field

Поле двигает только персонажа и заполняет `external*` поля контракта. Оно не
может менять camera transform, focus, Spring Arm или конфиг камеры. Поэтому
будущая замена ArcadeFlow на Space Field не требует менять HeroCamera.

### HeroCamera

Владеет socket, композицией кадра, input, Motion Rig и collision. Размер
персонажа получает отдельным runtime-входом `setActorBounds`; это геометрический
факт модели, а не зависимость от Character-конфига.

## Rider Composition

Save-ключ `rider_anchor` сохранён для совместимости. Объём ориентирован только по
устойчивому yaw героя. Pitch и roll визуальной анимации не наклоняют камеру.

### Dead Zone

`forward / back / side / up / down` задают внутренний объём вокруг anchor:

- `forward/back` идут вдоль направления движения;
- `side` идёт поперёк;
- `up/down` используют мировую вертикаль.

Пока raw socket внутри, anchor стоит. Так отсекается микрокачка физики,
поверхности и анимации.

### Soft Zone

Внешняя граница равна Dead Zone, умноженной на `hard_scale`. Между границами
anchor догоняет край Dead Zone:

- `soft_curve` задаёт рост реакции от внутренней к внешней границе;
- `controlled_follow_t` применяется к управляемому движению;
- `external_follow_t` применяется к полю и другим внешним силам;
- источник смешивается непрерывно, без переключения двух камер;
- `max_step` ограничивает только мягкий участок.

Фактическая скорость героя расширяет допустимый soft-speed, поэтому быстрый
персонаж не может накапливать неограниченный разрыв.

### Hard Zone

Перед внешней границей тот же follow плавно ускоряется от 1x до 8x. После этого
остаточный выход за Hard Zone немедленно переносится в camera anchor: raw socket
не может покинуть внешнюю композиционную рамку. Это camera-only clamp, он никогда
не пишет позицию, скорость или физику персонажа. `max_step` относится только к
Soft Zone.

Таким образом:

```text
Dead = кадр неподвижен
Soft = вязкое операторское следование
Hard = жёсткая граница кадра, двигающая только camera anchor
```

## Spring Arm и input

- `focus_offset` размещает socket у спины/головы конкретной модели;
- `radius` является текущим пользовательским zoom;
- `radius_limits` редактирует `radius_min / radius_max` одним interval;
- `yaw / pitch` задают пользовательскую орбиту;
- `zoom_t` сглаживает изменение zoom;
- `zoom_input.sensitivity / pinch_k` нормализуют wheel/trackpad/touch;
- `orbit_input` сглаживает ручной yaw/pitch и может работать только на touch.

Collision не записывает новые `yaw`, `pitch` или `radius`. После выхода из
препятствия пользовательская орбита существует без накопленного recovery-state.

## Motion Rig

Motion Rig добавляет один и тот же вертикальный offset к camera position и
lookAt:

- `Lift` реагирует на jump, double jump и air lift;
- `Dive` реагирует только на явное пике;
- `Return` возвращает общий offset по `return_t / return_curve`;
- `strength` масштабирует амплитуду активных каналов.

Lift и Dive используют событийную огибающую: в пределах одного события
амплитуда может только нарастать. Поэтому колебание входного сигнала у вершины
не переключает камеру между In и Return. Return начинается один раз и не идёт
против текущей вертикальной скорости: Lift ждёт окончания подъёма, Dive -
окончания быстрого спуска.

Обычное падение после прыжка не включает Dive. Старый `Rig Fall` реагировал на
любой спуск и оставлен выключенным в Legacy. Старый `Rig Ride` также выключен:
внешнее поступательное движение уже обрабатывает Rider Composition, поэтому
второй Ride-контур создавал конкурирующее смещение.

## RIDER_HYBRID collision

Collision выполняется после Spring Arm и Motion Rig и не имеет собственной
плавной камеры. На каждом кадре он проецирует желаемую орбиту в безопасную
позицию:

1. Проверяет endpoint относительно heightfield и Actor Exclusion.
2. Проверяет видимость по лучу от фактического socket, а не от запаздывающего
   Rider anchor.
3. Сначала поднимает камеру по орбите, сохраняя выбранный радиус.
4. Если подъёма недостаточно, сокращает плечо, но не ниже `radius_min`.
5. В невозможной геометрии безопасность имеет приоритет: endpoint поднимается
   над поверхностью и выталкивается из объёма персонажа.

Actor Exclusion использует автоматически измеренные horizontal radius и
half-height текущей модели. В `Collision > Actor Exclusion` можно независимо
настроить локальный центр, XZ/Y scale и XZ/Y padding. Эллипсоид корректирует
только endpoint камеры; он не является collider персонажа.

`PULL_IN` и `LEGACY_LIFT` сохранены только для сравнения и rollback:

- `PULL_IN` может втягивать плечо внутрь пользовательского `radius_min`;
- `pull_out_t` относится только к `PULL_IN`;
- `LEGACY_LIFT` читает response/adopt параметры из Legacy.

Текущее ограничение: world collision использует heightfield. Для деревьев и
произвольной геометрии нужен scene-query adapter со sphere/capsule sweep, но
порядок слоёв камеры останется тем же.

## Debug

- `Rider Composition > D` рисует raw socket, anchor, оси и два объёма:
  внутренний Dead и внешний Hard; пространство между ними является Soft Zone.
- `Spring Arm > D` рисует минимальную и максимальную сферы zoom.
- `Collision > D` рисует desired/safe/final позиции и ray samples.
- `Collision > Actor Exclusion > D` отдельно рисует измеренный эллипсоид модели.
- Сплошная фиолетовая сфера обозначает final camera position; розовая
  wireframe-сфера вокруг тела обозначает Actor Exclusion.
- `debug_draw` выбирает panel-only, world при выключенной камере или world always.
- Debug Preview делает второй render pass только при явном включении.
- Trace включается через `?cameraTrace=1`; последняя строка доступна в
  `document.documentElement.dataset.sunFlyCameraTrace`.

World-debug линии, сферы и оболочки переиспользуются из пула. При выключенных
debug-флагах они скрыты, samples и временные debug-клоны не накапливаются.

## Конфиг и миграция

Текущая схема: `schema_version=5`.

При загрузке старого конфига:

- основная collision strategy становится `RIDER_HYBRID`;
- Rider Composition получает Dead/Soft/Hard параметры;
- старый `Rig Ride` выключается;
- Motion Rig из v4 выключается: Rider Composition становится единственным
  поступательным follower, а Lift/Dive можно включить позже как явный
  художественный слой;
- старые параметры остаются доступными в Legacy, но не участвуют в основном
  runtime-пути.

Конфиг нормализуется и сохраняется character-scoped. Runtime snap при spawn или
загрузке профиля атомарно синхронизирует focus, Spring Arm и camera position;
обычные GUI-правки этого snap не вызывают.

## GUI

```text
Camera
  Socket
  Spring Arm
  Zoom Input
  Orbit Input
  Rider Composition
    Dead Zone
    Soft / Hard Zone
    Response
  Focus Rail
  Motion Rig
    Lift
    Dive
    Return
  Collision
    Actor Exclusion
  Legacy Advanced
```

## Порядок настройки персонажа

1. Выставить `Socket.focus_offset` у спины или головы модели.
2. Настроить `Spring Arm.radius_limits`, текущий radius и pitch.
3. Включить Rider debug и подобрать Dead Zone по допустимой микрокачке.
4. Настроить `hard_scale` и `soft_curve`.
5. Настроить только `controlled_t` и `external_t` под массу персонажа.
6. Проверить Lift/Dive/Return с уже стабильной Rider Composition.
7. Включить `RIDER_HYBRID`, подобрать `margin` на склоне и у земли.
8. Legacy не трогать, пока явно не сравнивается старый режим.
