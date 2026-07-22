# Physics Field Tasks

Этот файл хранит только живой контракт, текущую приёмку и следующие решения.
История уже выполненных итераций остаётся в `PHYSICS_FIELD_LOG.md`, а подробная
модель — в `PHYSICS_FIELD_ARCHITECTURE.md`.

## Граница ответственности

### Physics Field / мир

Поле владеет всей реакцией среды на тело:

- `FieldSample`: `phi`, normal, gravity, flow, signed boundary и веса поля;
- скоростью границы при `WORLD_SCROLL` и движении фазы мира;
- решением `support / release / contact / grounded`;
- односторонней непроницаемостью, переносом вдоль поверхности и field forces;
- обычной и аварийной коррекцией проникновения;
- будущей физикой surface / air / space через тот же контракт.

### Hero / тело

Hero хранит только собственное состояние и намерения тела:

- массу и собственную скорость;
- input, cruise/inertia, Jump/Double Jump, Glide, Air Lift и Dive;
- `air_capability` и gameplay-latch посадки;
- animation/camera facts как результат уже рассчитанного движения.

Поле не придумывает пользовательский прыжок, а Hero не решает геометрию
границы. Natural release с перегиба не является Jump-событием и не расходует
Double Jump. После release обычная Character physics продолжает сохранённый
импульс; Glide включается только при настоящем снижении и только если capability
это разрешает.

## Канонический runtime-порядок

1. Один раз на кадр читаются input edge и camera intent.
2. Adaptive planner делит принятый frame-time по времени и расстоянию между
   CPU-sample-ами `WorldField`.
3. На каждом подшаге применяется self-motion / world-scroll и берётся свежий
   `FieldSample`.
4. Physics Field определяет одностороннюю опору по свободной траектории тела и
   скорости границы.
5. При support тело получает kinematic carry поверхности; при release Hero
   интегрирует собственную вертикальную скорость и силы capability.
6. `ArcadeFlowResponse` применяет boundary/capture response и возвращает
   post-response contact facts.
7. Gameplay latch фильтрует только посадку/Double Jump; он не заменяет физику
   контакта. Camera, procedural pose и animation завершаются один раз на кадр.

## Текущая реализованная база

- [x] Один `FieldSample` и `SurfaceFieldAdapter` для текущего 2.5D мира.
- [x] `ARCADE_FLOW` как основной response и `NEAR_FIELD` как legacy/fallback.
- [x] `JUMP_ONLY/GLIDE -> BOUNDARY_ONLY`,
  `POWERED_FLIGHT -> CAPTURED_FLOW`.
- [x] В `BOUNDARY_ONLY` нет скрытых support/layer/follow/slope/flow-drag сил
  захвата, но boundary/contact/correction продолжают работать.
- [x] Adaptive substeps для x1/x10, ограниченный hitch budget и единый sampling
  clock без rebuild чанков на каждом подшаге.
- [x] Surface velocity, Follow, Support, Layer, Boundary и grounded считаются
  относительно движущейся границы.
- [x] Мелкое проникновение восстанавливается плавно; глубокое tunnelling имеет
  отдельную emergency correction.
- [x] Position correction не записывается в скорость тела и не создаёт
  кинетическую энергию.
- [x] `resolved_phi` хранит post-correction расстояние без мутации исходного
  sample; Arcade ride target не остаётся внутри непроходимой глубины.
- [x] `Terrain Approach` прогнозирует будущее пересечение с surface clearance и
  поворачивает только self-velocity Hero без position correction и без изменения
  её длины; финальный contact по-прежнему решает `ArcadeFlowResponse`.
- [x] Forecast отделён от guidance: локальный `D` показывает траекторию всегда,
  а сила разрешена только для ручного быстрого Dive и уступает посадке/Jump/Air Lift.

## Закрытый этап: единообразие и стоимость Space Field Debug

- [x] Канонические owner-D сведены к семи отображениям:
  `Core / World Physics / Near / Collider / Capture / Layer hold / Surface follow`;
  detailed active/applied channel-маски не пересекаются между владельцами.
- [x] Локальная и центральная Folder `Field · Legacy Diagnostic` используют
  один builder и один `-field_debug_config`, без mirror-state, второго save-path
  и production/map-owner семантики.
- [x] Оконные и focus-пороги показываются как целые `…, cells` с шагом 1;
  legacy frustum/sub-chunk/fill controls в GUI отсутствуют.
- [x] Общий D-off gate предшествует layout, sampling, history и render update;
  стабильные per-frame counters делают нулевой путь проверяемым.
- [x] Dense sampling жёстко ограничен `sample_node_budget` с сохранением extent;
  requested/sampled/overflow показываются monitor-ами.
- [x] Focus history жёстко ограничена `focus_history_limit` и
  `focus_vector_limit`; entry/vector overflow и drops больше не молчаливы.
- [x] Vector/surface geometry pooled и обновляется по state key; trace использует
  `depthTest: true`, `depthWrite: false`, внешний edge-only объём и одну выбранную
  плотную surface-grid.
- [x] Направление данных остаётся только runtime → debug adapter; `applied` не
  участвует в `FieldSample` или response solver-е.
- [x] В уже запущенном SunFly проверить совместную читаемость Space Field с
  Morph/Wind/Islands и обе GUI-проекции после общей webpack-пересборки.

## Закрытый этап: перенос импульса на перегибе

- [x] Удалить field/contact механику из `HeroMotionSubsteps`; файл снова владеет
  только adaptive planner-ом.
- [x] Перенести pre-integration support и post-correction ride clamp в
  `Physics/ArcadeFlowResponse`.
- [x] Сделать boundary односторонней: поле может остановить проникновение и
  вытолкнуть тело, но не может тянуть его вниз за уходящей поверхностью.
- [x] Для постоянного подъёма/спуска сохранять surface carry без ложного
  отделения из-за pre-carry `phi`.
- [x] На выпуклом перегибе сохранять собственный восходящий `vy`, не заменяя его
  новой нисходящей скоростью поверхности.
- [x] Не создавать terrain-jump, launch latch или специальную Glide-фазу.
- [x] Зафиксировать тестами steady slope, crest release, boundary push,
  correction-without-energy и x10 против десяти reference-шагов.

## Arcade Flow и Near Field: принятое разделение

- `ArcadeFlowResponse` — текущий игровой путь. Его базовая boundary-часть
  отвечает за one-sided contact/release для всех capability.
- `CAPTURED_FLOW` отдельно и явно добавляет `capture/support/follow/layer/slope`;
  эти силы могут вести птицу по потоку и не являются обычной твёрдой опорой.
- `NearFieldResponse` уже содержит tangent gravity/friction, но остаётся legacy.
  Эту механику нельзя второй раз копировать в Hero или в отдельный crest solver.
- `ContactSolver.ts` сейчас только compatibility re-export. Удалять его и
  legacy Near Field можно лишь после runtime A/B и проверки внешних импортов.

## Текущая ручная приёмка

- [ ] На сохранённом профиле сравнить x1 и Boost x10 на длинном подъёме,
  постоянном спуске, выпуклом перегибе и впадине.
- [ ] Повторить в `JUMP_ONLY`, `GLIDE`, `POWERED_FLIGHT`.
- [ ] На перегибе проверить: один release без повторного grounded, сохранённая
  дуга подъёма, затем обычная gravity; Glide начинает работать только на спуске.
- [ ] Проверить, что поверхность не пропускает тело внутрь и emergency correction
  не срабатывает на обычных подшагах.
- [ ] Отдельно различить transform птицы и возможный визуальный стык
  MorphMesh/carrier; не лечить render-стык камерой или Character Glide.
- [ ] При остаточном рывке смотреть `surface_v_y`, `boundary_acc`,
  `follow_acc`, `resolved_phi`, `correction_depth`, `emergency_correction` и
  frame hitch.
- [ ] Для `Terrain Approach` сравнить выключенный/включённый путь при быстром
  Dive: free path пересекает clearance, planned path выходит по касательной,
  `speed_error` остаётся около нуля, а обычный contact не становится emergency.

## Следующие решения после A/B

1. [ ] До подключения закрытых островов в прогноз пути ввести общий read-only
   `FlightPathQuery` с boundary point, normal и velocity; не сводить side/bottom
   границы острова к `sampleHeightWorld`.
2. [ ] Постоянную помощь маршрута мира оформить отдельным `Navigation Guidance`,
   не расширять активацию ручного `Terrain Approach` через AutoMotion.

3. [ ] Решить, нужен ли базовой `BOUNDARY_ONLY` касательный перенос
   gravity/friction из Near Field. Если нужен — добавить его один раз в
   canonical field response до capture-gate, а не в Hero.
4. [ ] Нормализовать `Capture enter/full speed` относительно canonical Cruise
   Speed только после визуальной настройки; текущий crest fix пороги не меняет.
5. [ ] После стабилизации выбрать судьбу `NEAR_FIELD` и compatibility
   `ContactSolver`: оставить диагностическим fallback или удалить вместе с
   legacy migration.
6. [ ] Расширить тот же response на signed/two-sided field без второго solver-а.
7. [ ] Подключать будущие air/space/volume fields через `FieldSample` и тот же
   pipeline тела.
8. [ ] Добавить `FieldParticleDebugRenderer` как отдельный render-object,
   читающий готовые physics facts и не пересчитывающий физику.

## Запрещённые обходы

- Не добавлять отдельный terrain-jump или «подброс от кочки» в Hero.
- Не хранить field support/release в Glide, camera, MorphMesh или animation.
- Не превращать position correction в скорость/импульс.
- Не включать capture-only силы в `JUMP_ONLY/GLIDE` ради маскировки скачка.
- Не создавать второй solver земли рядом с Physics Field response.
- Не менять глобальную chunk/render архитектуру для исправления контакта тела.
