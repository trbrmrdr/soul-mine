# GpuRouteParticlePool: профильный контракт

`GpuRouteParticlePool` — переиспользуемый визуальный carrier аналитических
частиц. Он не является gameplay-owner, не хранит энергию/награду и не знает о
конкретном Hero, Grass, чанках, Tweakpane или Project Save.

## Владение и подключение

- Единственный production-вход — узкий `GpuRouteParticleSourcePort`.
- Источник заполняет caller-owned `GpuRouteParticleFrame`; замена typed arrays и
  покадровые JS-объекты запрещены.
- Без source используется честный no-op port. Недоступный source скрывает draw и
  публикует `unavailableReason`, но не вызывает ошибку приложения.
- Project adapter переводит собственную state machine в generic-фазы
  `WAKE / TO_TARGET / AT_TARGET / TO_COLLECTOR / COLLECTED`.
- Base runtime не импортирует проектные config, GUI, save и debug owners. Каждый
  проект владеет их адаптерами и вызывает `applyConfig()` после commit.

## Память и GPU-представление

- CPU хранит не более 128 абстрактных routes в трёх маленьких RGBA Float
  `DataTexture`; texture arrays создаются один раз на topology.
- Все видимые частицы находятся в одном `THREE.Points` draw. JS-объект на
  частицу, position/velocity FBO и texture asset для маски запрещены.
- Budget нормализуется минимум до `routeCapacity * 2`: половина pool принадлежит
  route lane, поэтому каждый логический route slot всегда имеет хотя бы одну
  визуальную точку даже в вручную уменьшенном config.
- Статический attribute одной частицы содержит deterministic seeds, route slot и
  lane. `Math.random()` и покадровая перестройка attributes запрещены.
- Четыре lane являются диапазонами одного pool:
  `route / collector / halo / burst`. Lane handle означает ссылку на диапазон, а
  не копию частиц и не второй runtime.
- Обычный `AT_TARGET` проходит source→target. `routeMeta.w = 0..1` включает
  two-sided convergence: deterministic половины идут от двух концов к общей
  точке; отрицательное значение означает обычный маршрут.
- Координаты frame локальны относительно `GpuRouteParticlePool`. Для world-space
  adapter крепит pool к scene/world-root с единичным transform либо сам переводит
  точки в локальный frame.

## Lifecycle и стоимость Off

- Fresh config по умолчанию выключен.
- `enabled = false` освобождает geometry, material и все DataTexture; draw calls и
  upload bytes равны нулю.
- Topology пересоздаётся только при изменении `budget` или `routeCapacity`.
  Цвета, размеры и motion-параметры меняют существующие uniforms.
- Недоступный source или пустой frame дают нулевой draw, не создавая запасной
  renderer-loop.
- `dispose()` идемпотентен, освобождает все GPU-ресурсы, отсоединяет source и
  удаляет Group из parent.
- Runtime не меняет render target, XR, autoClear, camera или renderer ownership.

## Покадровый контракт

- `update()` и source `writeFrame()` не выделяют JS-объекты, массивы или строки.
- Frame arrays очищаются и переиспользуются; три существующие DataTexture лишь
  получают `needsUpdate`.
- Source capacity обязана быть конечной, неотрицательной и не больше настроенной
  `routeCapacity`.
- Burst timing принадлежит source: pool получает готовые progress/strength и не
  списывает gameplay-ресурс самостоятельно.

## Проверка

- Pure packing проверяется без WebGL: одинаковые budget/capacity всегда дают
  одинаковые seed/lane/route-slot attributes; все четыре lane непусты при
  допустимом минимальном budget.
- Проверяются endpoints обычного segment и two-sided meet при progress `0/1`.
- Проверяются no-op source, source-capacity overflow, empty frame, toggle Off/On,
  topology rebuild только по budget/capacity и повторный `dispose()`.
- Runtime-проверка выполняется в существующем проектном target: ровно один draw
  при видимом содержимом, ноль при Off/empty, отсутствие renderer-state leak и
  console/WebGL ошибок после reload.
