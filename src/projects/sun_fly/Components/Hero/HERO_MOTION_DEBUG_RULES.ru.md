# Правила motion-debug и enable-гейтов героя

Этот документ фиксирует стандарт, по которому каждая функция движения героя получает
включатель, world-debug и шкалы. Стандарт применяется автоматически при добавлении
новой функции движения; возвращаться к ручной договорённости не нужно.

## 1. Контракт функции движения

Каждая самостоятельная функция движения (фаза воздуха, помощник, множитель скорости)
обязана иметь четыре элемента:

1. **Header `⏻` Enable** — канонический config-флаг (`enabled`/`*_enabled`) через
   `addConfigEnableBinding(...)`. Выключенная функция даёт **строго нулевой вклад**
   в скорость/позицию: гейт стоит в точке владельца вычисления, а не в GUI.
   Так движение можно проверять по одной функции, как требует изоляция багов.
2. **`D` + канал легенды** — `addConfigDebugToggle(...)` на папке функции со своим
   флагом `conf.debug.motion_*` и `DebugLegendItem` (цвет из `HeroDebugColors.ts`,
   без локальных HEX). Локальный `D` автоматически включает общий `debug.motion`.
3. **Вектор силы** — именованный вектор в `HeroMotionDebug.ts`
   (`createHeroMotionDebugVectors`), заполняется в `HeroMotion._updateDebugVectors`,
   рисуется стрелкой с заполнением. Заполнение стрелки = прогресс фазы по её
   функции плавности (`HeroMotionDebugVectorProgress`).
4. **Шкала** — фазовый прогресс попадает в `HeroMotionDebugPhaseGaugeState`
   (`HeroMotionDebug.ts`) и отображается: тайминг/прогресс — линейкой в стеке
   справа от героя; порог скорости/высоты — сектором вокруг героя или линейкой
   с тиками порогов и маркером текущего значения (эталон — grass height meter).

## 1.1 Ключи, системы координат и стабильность экрана

- **Стабильные ключи.** Ключ debug-вектора (`input`, `gravity`, `total`, …) — контракт: по нему
  живут пул рендерера, каналы легенды и прогресс заполнения. Ключи не переименовываются;
  новый смысл получает новый ключ. Поле `owner` во field-списке — диагностическая
  принадлежность, солвер её не читает.
- **Единая система координат.** Все экспортируемые вектора — world-space значения,
  снятые в одной точке кадра (`_updateDebugVectors`); их углы сравнимы между собой напрямую.
  Локальную ориентацию актора debug показывает явным базисом yaw/pitch/bank (Euler `YXZ`
  визуальной позы) — стрелки `Actor fwd/right/up` в осевых цветах. Для космических
  разворотов читать углы только через этот базис, а не через оси камеры.
- **Экранная стабильность.** Толщина стрелок компенсируется дистанцией камеры
  (базовый множитель + линейный рост с дистанцией, с потолком): вектора читаются
  одинаково на любом зуме и не исчезают на отлёте камеры. Компенсация — свойство
  рендерера, данные векторов не масштабируются.

## 1.2 Тайминги и плавность

Помимо фазовых шкал стек показывает шкалы плавности (канал `motion_cruise`):

- `Turn arc` — знаковая дуга доворота в горизонте: ноль — нос (yaw позы), белая игла —
  desired-направление, цветной тик — направление камеры, окно ±90°;
- `Pitch arc` / `Bank arc` (канал `motion_pose`) — знаковые дуги углов позы в СВОИХ плоскостях:
  тангаж — вертикальная плоскость по курсу (вверх = подъём носа, окно — лимиты `x_up/x_down`,
  маркер — target-угол), крен — фронтальная плоскость поперёк курса (окно — `z_turn_roll`).
  Радиальные шкалы углов не сплющиваются в горизонт: каждая ось вращения читается в плоскости,
  в которой реально играет её анимация;
- `Turn rate` — сглаженная скорость смены курса applied-скорости (полная ≈ 180°/с);
- `Accel` — сглаженное продольное ускорение со знаком (маркер выше/ниже нулевой метки),
  полная шкала ≈ набор max_speed за секунду;
- `State age` — возраст locomotion-режима (сброс при смене idle/start/cruise/brake/landing),
  заполнение за 2 с — видно частые перещёлкивания режимов.

Накопители плавности живут только в debug-состоянии (`_updateDebugSmoothnessState`),
физику не читают на запись и не создают своей копии правил движения.

## 2. Общие примитивы

`src/base/debug/DebugDrawGizmos.ts` — переиспользуемые пул-гизмо для любого проекта:

- `DebugFillArrow` — стрелка силы: тусклое основание (полная длина вектора),
  яркое заполнение по progress 0..1, конус направления;
- `DebugBarGauge` — линейка: подложка, заполнение, белый маркер-указатель, тики порогов;
- `DebugSectorGauge` — обрезанный сектор кольца для порогов 0..1 (горизонтальная укладка):
  заполнение долей дуги (`setDrawRange`, без пересборки геометрии), маркер и тики;
- `DebugArcGauge` — знаковая угловая дуга в ПРОИЗВОЛЬНОЙ плоскости (кватернион):
  окно `[min..max]` радиан вокруг нулевой метки, заполнение растёт от нуля в сторону знака,
  белая игла — текущий угол, цветной маркер — target, тики — опорные углы; геометрия
  пересобирается только при смене окна. Разделение по смыслу: сектор — порог 0..1,
  дуга — угол со знаком; для нового угла в любой системе использовать `DebugArcGauge`,
  а не рисовать плоский сектор.

Инварианты примитивов:

- геометрия создаётся один раз; на кадр меняются только transform/scale/drawRange —
  ноль аллокаций и GC-мусора;
- материалы `depthTest:false`, `renderOrder 990` — debug всегда читается поверх сцены;
- размеры читают общий `Base → DebugDraw` (`line_w`/`vec_scale`), а не локальные копии;
- скрытый gizmo не обновляется (никакой per-frame работы при выключенном debug).

## 3. Рендерер героя

`HeroMotionDebugRenderer.ts` — единственный world-рендерер motion-векторов и шкал героя:

- пул по стабильным ключам: стрелки — по key вектора, линейки и сектора — по key записи;
- один вызов `update(frame)` за кадр из `Hero._syncMotionDebugRenderer`;
- данные читаются только из runtime-состояний `HeroMotion`
  (`getMotionDebugVectors/getMotionDebugVectorProgress/getMotionDebugGaugeState`) —
  debug показывает реальные значения физики, а не удобную копию;
- видимость: общий `Abilities / D` (`conf.debug.motion`) + канальные флаги
  `conf.debug.motion_*`; отдельные шкалы гейтятся флагом своей фазы;
- стек линеек billboard-ится к камере; сектора лежат горизонтально и смотрят по yaw позы;
- при выключенном debug рендерер невидим и не обновляется; `dispose()` в `Hero.dispose`.

### 3.1 Общий host и World Map actor

`HeroMotionDebugGizmo.ts` является read-only projection текущего motion-state в
`DebugGizmoHost`. `HeroMotion` хранит физические вектора без `vec_scale`; общий
stage применяет display scale сам. Legacy `HeroMotionDebugRenderer` получает тот
же физический список и применяет scale только в fallback-render path.

- `Hero.getMotionDebugGizmoProvider()` возвращает стабильный provider для
  централизованной регистрации приложения;
- `Hero.setMotionDebugGizmoHostAttached(true)` запрещает двойной sparse-render,
  но не меняет debug config или channel masks;
- `Hero.getMapActorSnapshot()` возвращает переиспользуемый дешёвый proxy:
  position/orientation/bounds, velocity, heading/control/camera directions;
- Hero не является world-layer и не получает фиктивные chunk records;
- карта не пишет transform обратно в snapshot и не подменяет HeroMotion input.

### Граница со Space Field debug

- `HeroMotionDebugRenderer` показывает собственное управление, фазы и procedural pose героя.
- `FieldDebugSystem` отдельно читает нейтральный `SpaceFieldConsumerDebugState`: текущий `FieldSample`, режим consumer-а и только внешние `gravity / flow / hold / drag / slope / contact` vectors.
- Field snapshot обновляется по запросу Field Debug и не зависит от `Abilities / D`; при этом он остаётся read-only и не участвует в расчёте движения.
- `env`, `effective`, `total velocity` и итоговая позиция героя запрещены в Space Field `applied`: это результаты композиции, а не силы поля. Так debug-цепочка не изображает результат как повторно применённое воздействие.
- Общие gizmo-примитивы и будущий space-контракт могут быть вынесены в `src/base/debug`, но владение runtime-состоянием Hero и Space Field не объединяется.

## 4. Текущие каналы

| Канал | Флаг | Что показывает |
|---|---|---|
| Start/Takeoff | `debug.motion_start` | вектор start, линейка `start_k` |
| Jump (+Air Lift) | `debug.motion_jump` (+`motion_jump_channels`) | вектора jump/jump_camera, линейки `jump_k`/`air_lift_k`; заполнение — по jump/air-lift кривым |
| Dive | `debug.motion_dive` | вектор dive, линейка `dive_k` (время удержания к `dive_t`) |
| Glide | `debug.motion_glide` | вектора glide/gravity/drag, линейка `glide_w` |
| Boost | `debug.motion_boost` | линейка: готовность (`boost_ready_k`) или прогресс `boost_curve` |
| Landing | `debug.motion_landing` | линейка высоты: маркер — текущая высота, тики — `height_range` |
| Cruise/Agility | `debug.motion_cruise` | вектора input/inertia/applied/effective/total, сектор Agility, дуга Turn arc, шкалы Turn rate / Accel / State age |
| Procedural Pose | `debug.motion_pose` | сектор порога скорости Bank activation (`yz_speed_k`), оси актора yaw/pitch/bank, дуги Pitch arc (вертикальная плоскость) и Bank arc (фронтальная) |
| Стек шкал | `debug.motion_gauges` | мастер стека фазовых линеек |

Enable-флаги фаз: `motion.start.enabled`, `jump.enabled`, `jump.air_lift_enable`,
`fall.dive_enabled`, `motion.glide.enabled`, `landing.assist_enabled`,
`animation.auto_landing.enabled`, `boost.enabled`, `motion.agility.enabled`.

## 5. Чек-лист новой функции движения

1. Config: `enabled`-флаг (defaults/apply/normalize в `HeroMotionConfig.ts`),
   гейт нулевого вклада в точке вычисления (`HeroForceStage`/`HeroMotion`).
2. Тип+цвет: вектор в `HeroMotionDebug.ts`, цвет в `HeroDebugColors.ts`,
   legend-item в `HeroDebugGuiMeta.ts`.
3. Прогресс: скаляр фазы в `HeroMotionDebugPhaseGaugeState`, заполнение вектора
   в `HeroMotionDebugVectorProgress` (если у фазы есть тайминг/кривая).
4. Debug-флаг: `conf.debug.motion_<name>` + `addMotionGroupDebugToggle` на папке
   функции; линейка/сектор в `Hero._syncMotionDebugRenderer`.
5. GUI: header `⏻`, `ⓘ` с формулой в `HeroMotionGuiMeta.ts`, монитор значений,
   локальный `↺` (правила `packages/tp-menu/docs/GUI_META_RULES.ru.md`).
6. Обновить таблицу каналов в этом документе.

## 5.1 Surface availability в лабораториях

- Hero читает поверхность и движение мира через `HeroWorldMotionContext`, а не
  через concrete MorphMesh. Production integration создаёт
  `MorphMeshHeroWorldAdapter` в `Components/MorphMesh`; именно он владеет
  WorldField sampling, WORLD_SCROLL и записью `tmpCameraPos`. Hero этот renderer
  не импортирует и не хранит compatibility-port.
- `HERO_STATIC_WORLD_CONTEXT` означает отсутствие поверхности:
  `surface.available=false`, скорость мира равна нулю, sampling/scroll/camera sync
  являются no-op. Это не плоскость `y=0` и не источник фиктивного contact debug.
- При unavailable surface Hero продолжает обычную self-motion/animation
  симуляцию, но surface/contact/terrain-approach vectors равны нулю, grounded
  остаётся false, а Terrain Camera collision имеет availability reason.
- Debug owner не включает сохранённые физические или camera config-флаги ради
  картинки. Подключение настоящего provider-а восстанавливает каналы автоматически.

## 6. Связанные документы

- `../../MOVEMENT_RULES.md` — владение движением, air_capability, World Physics
  («космос»: без физики скорость и инерция не гасятся без input), Agility.
- `packages/tp-menu/docs/GUI_META_RULES.ru.md` — общий Debug Contract (`D`, легенда, каналы, ⏻).
- `HeroCamera.ru.md` — debug камеры живёт отдельно (`HeroCameraDebugRenderer`).
