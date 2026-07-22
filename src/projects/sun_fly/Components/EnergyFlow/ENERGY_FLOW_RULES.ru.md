# EnergyFlow: gameplay и particle-проекция

`EnergyFlow` — единственный CPU-owner логической энергии между contact Hero,
Grass target-ами и общим GPU-представлением светлячков. Он не является
вторым `HeroSpirit`, не создаёт объект на визуальную частицу и не импортирует
concrete Hero, Grass, MorphMesh или WorldField.

## Config и владение значениями

- Storage key: `energy_flow_config`.
- Актуальная схема: `schema_version = 2`.
- Production `enabled` по умолчанию `false`.
- Config нормализуется in-place: вложенные ссылки не заменяются после создания
  будущих Tweakpane bindings.
- `timing.route_duration_s` — canonical interval EnergyFlow `{ min, max }`.
  Длительность конкретного маршрута выбирается детерминированно по cluster ID.
- Touch radius, raw contact pressure/active threshold не принадлежат EnergyFlow;
  runtime читает только фактическую силу уже разрешённого production stamp:
  они приходят готовым кадровым срезом через `EnergyFlowContactPort`.
- Blade transfer duration, направление `tip_to_root/root_to_tip/meet` и `meetAt`
  принадлежат Grass и приходят через `EnergyFlowGrassTargetPort`. Зеркальные
  EnergyFlow-поля для этих параметров запрещены.
- `particles` — project-owned конфигурация одной GPU-проекции. Её
  `routeCapacity` не хранится: оно всегда выводится из `clusters.capacity`.
- `charge.boost_cost` принадлежит EnergyFlow. Hero спрашивает разрешение и
  выполняет атомарное списание через action port; второй mirror-cost запрещён.

Связанные GUI-проекции должны использовать canonical Tweakpane links/navigation
к Folder настоящего владельца, а не копировать значения и callbacks.

## Логические скопления

- CPU capacity ограничен диапазоном `32…128`.
- Все записи находятся в preallocated structure-of-arrays typed buffers.
- Identity активной записи: `(chunkX, chunkZ, clusterIndex)`; её unsigned hash
  используется только как deterministic seed, а не заменяет тройку identity.
- Grass target: `(chunkX, chunkZ, candidateIndex, topologyRevision)`. Compact
  instance index не является identity.
- `assignment.nearest_pool_size` выбирает одну цель из ограниченного пула
  ближайших accepted roots по stable cluster seed. Так скопления распределяются
  без случайности кадра и без occupancy-объекта на каждую травинку.
- Runtime проходит состояния:
  `waiting → waking → assigning → transit_to_blade → blade_transfer →
  credit_to_bird → collected → recovery`.
- `credit_to_bird` является ещё не начисленной доставкой к птице. Gameplay charge
  увеличивается ровно один раз при завершении этой фазы, на переходе в
  `collected`, а не при выходе из `blade_transfer`.
- При выключенном production owner `update()` не опрашивает ни один port и не
  продвигает локальное время. Маленький CPU-store остаётся выделенным.

## Порты

- `EnergyFlowContactPort.readContact(out)` пишет в caller-owned snapshot и не
  выделяет объекты на кадр.
- `EnergyFlowGrassTargetPort.findTarget(request, out)` является bounded query;
  полный покадровый scan всех roots запрещён.
- Target заполняет caller-owned `rootPosition`, `tipPosition` и выбранную
  `position`. EnergyFlow хранит все три точки в SoA; `readCluster` копирует
  endpoints только в предоставленные consumer-ом Vector3 и не создаёт их сам.
- `resolveTarget(handle, out)` обязан быть O(1) и проверять topology revision;
  активные route/transfer/return обновляют endpoints этим handle при chunk/world
  shift, не выполняя повторный nearest scan. Если root и tip сместились на один
  общий delta, это presentation-перенос `WORLD_SCROLL`: захваченный source
  переносится на тот же delta, чтобы форма world-привязанного маршрута не
  растягивалась. Несогласованное изменение endpoints считается деформацией
  травинки и source не двигает.
- Для обоих портов есть честные no-op реализации. Без provider система не падает:
  contact не создаёт clusters, отсутствующая target-система приводит assigning к
  recovery через штатный timeout.

## Particle projection

- Переиспользуемый carrier определён общим контрактом
  `src/base/particles/GPU_ROUTE_PARTICLE_POOL_RULES.ru.md`. Он не импортирует
  SunFly и может подключаться к другим эффектам/проектам через свой source port.
- `EnergyFlowParticleSource` — единственный SunFly adapter. Он переводит
  `WAKING/ASSIGNING → WAKE`, `TRANSIT_TO_BLADE → TO_TARGET`,
  `BLADE_TRANSFER → AT_TARGET`, `CREDIT_TO_BIRD → TO_COLLECTOR`,
  `COLLECTED → COLLECTED`; `WAITING/RECOVERY` ничего не рисуют.
- `tip_to_root` проходит tip→root, `root_to_tip` — root→tip, `meet` сводит две
  детерминированные половины к Grass-owned `meetAt`. Это визуальный маршрут по
  статической оси production blade; точный wind-bent tip требует общего Grass
  shader helper и не аппроксимируется отдельной CPU-физикой.
- Route, collector, charge halo и boost burst являются lane одного
  `GpuRouteParticlePool`, а не копиями и не отдельными симуляциями. При видимом
  содержимом это один `THREE.Points` draw.
- Bird pose приходит через узкий pose port. Принятый Hero boost публикуется одним
  стабильным event snapshot; `eventId` запускает burst один раз. Particle renderer
  никогда не разрешает boost и не списывает энергию.
- Project Save хранит только config. Typed route textures, cluster states,
  accumulated charge и burst progress являются runtime-state и не сохраняются.

## Режимы подключения

- Самодостаточный visual carrier: base pool + любой source port; без source он
  честно даёт zero draw и `unavailableReason`.
- Самодостаточный EnergyFlow owner: допускает отсутствие Grass/Hero и использует
  no-op ports без падения. Это режим лаборатории и изолированных тестов.
- Полный игровой эффект требует три composition-связи: Grass contact/target,
  Hero collector pose и Hero energy action. Только composition root знает все три
  объекта; ни один owner не импортирует concrete consumer/provider.
- EnergyFlow не является chunk layer и не создаёт память на чанк. Он хранит до
  128 stable handles уже retained Grass chunks; retirement переводит route через
  штатный reassignment/recovery.

## Debug

- Metadata и snapshot используют общий `DebugGizmoHost`; отдельный renderer-loop
  и overlay запрещены.
- Локальные persisted D принадлежат шести группам:
  `Capture / Clusters / Assignment / Routes / Blade Transfer / Charge`.
- Отдельного root debug-поля в config нет. Parent/root D агрегируется общей
  Tweakpane-иерархией и не становится вторым state.
- Provider включён только если хотя бы один local D активен. Выключенная группа
  не заполняет свои данные; когда выключены все D, host не вызывает snapshot.
- Sparse world debug имеет жёсткий budget 8 logical clusters. Визуальные GPU-
  частицы никогда не становятся отдельными gizmo.
- Полные dense поля в дальнейшем принадлежат DebugMapDock, не sparse stage.

## Проверка изменений

- Pure/base: deterministic packing, segment endpoints, two-sided meet, no source,
  capacity overflow, Off/On, topology rebuild и idempotent dispose.
- Gameplay: wake только от production contact, bounded target assignment, три
  направления blade transfer, видимый return до credit и exactly-once charge.
- Integration: Grass/Hero отсутствуют по отдельности; Project Save round-trip;
  смена cluster capacity; недостаточный/достаточный boost charge; один burst на
  один eventId; WORLD_SCROLL и retirement target-а.
- Runtime выполняется на уже запущенном пользовательском SunFly target через
  изоляционный `agent_profile`: Grass + MorphMesh + EnergyFlow включены, тяжёлые
  несвязанные подсистемы выключены. Агент не запускает и не перезапускает сборку.
- Acceptance: console/WebGL без новых ошибок, routes видимы, `drawCalls ≤ 1`,
  Off/empty дают zero draw/upload, GUI Info показывает runtime counters, а
  включённые sparse D остаются согласованы с теми же logical clusters.
