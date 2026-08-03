# CornFlight Corridor Lab — reference-only контракт V3 / v0.5

Этот документ сохраняет исторический контракт замороженной третьей версии
«Полёта туда». Он является источником истины только при диагностике самой V3 и не
задаёт новые механики: активная следующая итерация принадлежит
`../WorldFlowMovementLab/WORLD_FLOW_MOVEMENT_LAB_RULES.ru.md`. Ход прежней
реализации и результаты ручной проверки остаются в `WORK_LOG.ru.md`.

## 1. Граница версии

V3 состоит из трёх явно читаемых игровых опытов внутри одного непрерывного
runtime:

1. `planetCruise` — полёт по замкнутой поверхности планеты;
2. `tunnelCruise` — управляемый перелёт по секторному тоннелю к другой планете;
3. `spaceCruise` — открытый космос с более широким манёвром и центрифугой
   астероидов.

Это не три отдельных приложения и не три копии самолёта. У них общие герой,
world state, input, route frame, камера, renderer и lifecycle. Лабораторные
кнопки `2 / 3` входят в нужный опыт с сохранением текущей позиции, направления
и скорости. Кнопка `1` — явно подписанный editor-reset на поверхность и не
является частью игрового бесшовного цикла.

В v0.5 не входят стрельба, враги, награды и финальная генерация биомов. Они
подключаются только после стабилизации трёх опытов, камер и управления.

`routeEdit`, `aim/boost`, editor pause и Timeline являются overlay-состояниями,
а не новыми игровыми опытами. Они не создают копию героя, world state или
camera controller. Preview-герой и preview-камера принадлежат только Inspector
и никогда не подменяют канонический gameplay state.

Classic и Planetary остаются референсами для сравнения. V3 не меняет их runtime.

## 2. Один канонический state героя

На любом этапе герой имеет один `WorldFlowMotionState`, опубликованный проектным
adapter после активного domain-solver:

- `position` — мировая позиция;
- `velocity` и `speed` — мировая скорость и её продольный модуль;
- `tangent` — направление движения;
- `up` и `right = up × tangent` — устойчивый локальный frame;
- `orientation` — quaternion из этого frame;
- `u/v` и их скорости — локальное отклонение от центрального маршрута;
- `routeDistance` — пройденная длина активного маршрута.

При смене опыта следующий controller принимает фактический state предыдущего.
Запрещено восстанавливать героя из приблизительной стартовой точки либо
переносить его к другой планете телепортом.

На стыке непрерывны как минимум:

- позиция;
- касательная и локальный верх;
- линейная скорость;
- `u/v` либо их корректный world-space перенос;
- camera pose, target и FOV.

Surface и Corridor controllers могут хранить локальные solver-переменные, но
render, camera, route, Inspector и debug читают единый опубликованный snapshot.
Самолёт имеет одного writer мирового transform; его propeller/pilot presentation
может обновляться отдельно и не имеет права менять world pose.

## 3. Состояния runtime

### `planetCruise`

- Герой автоматически летит по всей сфере, а не по одной фиксированной окружности.
- Позиция строится как
  `planetCenter + surfaceNormal * (surfaceRadius(normal) + altitude)`.
- `surfaceRadius` читается из фактического procedural terrain.
- Управление меняет касательный курс и высоту, сохраняя автодвижение.
- Surface grid является debug-проекцией меридианов и параллелей; mesh-тоннель
  вокруг планеты не создаётся.

### `planetAim`

- Удержание `Q` включает slow-time и route preview.
- Текущие `position`, `velocity` и surface tangent остаются началом candidate route.
- Input управляет направлением будущего departure, а не перемещает активный route.
- Отпускание `Q` подтверждает candidate и запускает межпланетный тоннель.

### `takeoff`

- Один переход используется и для входа в тоннель, и для входа в открытый космос.
- Продолжительность перехода v0.5 — `0.72 s` simulation time.
- Камера сохраняет фактические position, velocity и acceleration и через общий
  quintic Hermite `C2` residual мягко присоединяется к живому chase-профилю
  выбранного опыта. Новая baseline продолжает двигаться во время handoff.
- Герой начинает маршрут из текущей позиции и сохраняет начальную касательную;
  резкий поворот к центру spline запрещён.

### `tunnelCruise`

- Это целевой межпланетный маршрут с landing metadata и возможным capture.
- Восемь rails и поперечные кольца показывают локальные секторы тоннеля.
- Автодвижение идёт вдоль committed macro-route; input меняет `u/v` и мягко
  притягивает героя к выбранному сектору.
- При недопустимом входе в capture-gate маршрут без teleport продолжается в
  `spaceCruise`.

### `spaceCruise`

- Это отдельный опыт открытого космоса, а не другое имя transfer-тоннеля.
- Маршрут продолжается от текущих `position/tangent/up` и может достраиваться
  вперёд по steering без изменения уже пройденного участка.
- Поперечное пространство шире тоннеля.
- Детерминированные low-poly астероиды вращаются и дрейфуют вокруг локального
  route frame, образуя центрифугу; это gameplay field, а не world-debug.
- Достижение конца текущего участка достраивает следующий участок без teleport.

### `spaceAim`

- Доступен и из `tunnelCruise`, и из `spaceCruise`.
- Удержание `Q` создаёт отдельный candidate route от фактического текущего кадра.
- Отпускание `Q` подтверждает межпланетный маршрут и через `takeoff` переводит
  героя в `tunnelCruise`.
- Отмена возвращает именно в тот опыт, из которого был открыт aim.

### `capture`

- Начинается только после проверки расстояния, угла, скорости и локального
  отклонения в capture-gate.
- Capture assist мягко сводит `u/v`, не заменяя world state заранее рассчитанной
  entry-позой.
- Arrival заканчивается surface position/tangent новой планеты.
- Камера тем же непрерывным shot входит в `Surface Camera` новой планеты.

### `miss`

- Служебная ветка результата capture, а не четвёртый игровой опыт.
- Промах строит continuation из фактической pose и переводит героя в открытый
  космос.
- Автоматическое притягивание к последней точке планеты запрещено.

## 4. Единое управление

### 4.1 Восьминаправленный локальный вектор

У всех трёх опытов один input-вектор в локальном frame героя:

- `A / ArrowLeft` — влево;
- `D / ArrowRight` — вправо;
- `W / ArrowUp / Space` — вверх;
- `S / ArrowDown / Ctrl` — вниз;
- одновременное нажатие двух осей даёт четыре диагонали.

Итого доступны восемь направлений вокруг центрального сектора. В тоннеле и
открытом космосе угол вектора квантуется к ближайшему из восьми секторов, после
чего spring-response мягко ведёт героя к секторной цели. На планете этот же
вектор преобразуется в касательный steering и изменение высоты.

`W/S` больше не являются throttle. Продольная скорость остаётся автоматической
и задаётся профилем текущего опыта. Это исключает конфликт между клавиатурой,
мышью и touch.

Семантика analog-вектора экранная: вправо и вверх всегда означают движение
вправо и вверх в текущем игровом кадре. После единственного `inputRouter.sample()`
вектор переводится через фактические screen-right/screen-up игровой камеры в
локальные `right/up` героя. Поэтому задняя, боковая и довернутая touch-камера не
инвертируют управление. Добавлять независимые минусы для keyboard/mouse/touch
запрещено.

### 4.2 Mouse и touch

- `X` включает или выключает drag-управление мышью; состояние сохраняется в
  config и видно в `Three Flight Modes`.
- `FlightCorridorLabInput` регистрирует keyboard/mouse как desktop-source общего
  `AppInputRouter`; собственного touch pointer-router у Corridor нет.
- Touch всегда доступен через общий `TouchControls` и использует тот же
  нормализованный локальный вектор. В `FLIGHT` первый pointer управляет полётом,
  в `CAMERA` — обзором; второй pointer получает оставшуюся роль.
- Общие touch-actions переводятся проектным adapter в quick route и aim/commit,
  а их доступность определяется текущим corridor state.
- Tweakpane, help, кнопки и form controls не могут захватить gameplay pointer.
- Keyboard, mouse и touch не складываются: последняя реально активная analog
  source владеет вектором до отпускания и короткого release grace.
- Blur, потеря visibility и захват Development Camera очищают held/edge input.
- `CornFlightApp` вызывает `inputRouter.sample()` ровно один раз до gameplay
  update; extension получает уже готовый стабильный snapshot.

### 4.3 `Q` aim

- `keydown Q` начинает slow-time, boost и candidate preview;
- удержание меняет candidate только при изменении input/boost выше epsilon;
- `keyup Q` подтверждает candidate;
- `Enter` остаётся лабораторной командой явного commit;
- удержание primary action общего Touch Controls полностью повторяет `Q`:
  press начинает aim, hold заряжает boost, release выполняет один commit;
- короткий tap сохраняет оба монотонных edge и выполняет минимальный aim/commit.

### 4.4 `E` Route Edit

- `E` и secondary action общего Touch Controls переключают один runtime-флаг
  `routeEdit` без key repeat;
- в normal mode analog управляет локальными `u/v` героя;
- в `routeEdit` тот же analog медленно меняет future target и editable tail,
  а локальные `u/v` плавно затухают без сброса;
- при удержании `Q` analog редактирует только `candidateRoute`;
- `routeEdit` доступен в `planetCruise`, `tunnelCruise`, `spaceCruise` и временно
  disabled в `takeoff`, `capture`, `miss` с видимой причиной;
- захват Development Camera нейтрализует axes/actions и ставит edge-barrier:
  искусственный release при блокировке не может подтвердить маршрут.

Preview использует заранее выделенную `BufferGeometry`: меняются позиции
существующего массива и `drawRange`, а geometry/material не пересоздаются.

## 5. Маршрут и секторное пространство

Sampler по пройденной длине возвращает:

- `position`, `tangent`, `up`, `right`;
- quaternion orientation;
- `radiusU/radiusV`;
- capture и landing metadata.

Положение героя в тоннеле и космосе:

`hero = position + right * u + up * v`

Frame строится parallel transport, а не из постоянного `worldUp`. Знак `right/up`
между соседними samples не должен самопроизвольно меняться.

Обязательны четыре состояния маршрута:

- `activeRoute` — semantic-план landing/capture и редактируемого будущего;
- `activeFlightRoute` — единственный runtime sampler фактического движения:
  защищённый C2-префикс и suffix `activeRoute` без переключения в точке join;
- `candidateRoute` — редактируемый preview во время `Q`.
- `desiredRoute` — геометрическая цель `routeEdit`;
- `workingRoute` — плавно сходящийся к desired путь, из которого обновляется
  только непройденный editable tail.

Candidate не подменяет active route до commit. Перестройка активного будущего
маршрута начинается из фактической позиции и переносит world velocity; она не
сбрасывает героя в начало sampler.

При любой смене route/domain фактические `position/velocity/acceleration`
World Flow являются стартовой C2-границей. Первый join нового route находится
не ближе `joinGuardDistance`: внутри этой сферы нет промежуточных anchors,
скрытого rebase и второго runtime sampler. C2-префикс входит в исходящую ветку
semantic route по точным position/tangent/frame. Motion, тоннель, live debug и
Timeline читают один `activeFlightRoute`; route edit и capture thresholds
используют явное отображение его distance в semantic distance.

Маршрут делится на `consumed | protected | editable tail`. Участок до
`routeDistance + protectedDistance` не меняется. Стык protected/editable обязан
сохранять позицию и первую производную; `u/v`, `u/v velocity`, world velocity и
macro state при morph/rebase не обнуляются. Control points меняются in-place,
а arc-length и parallel-transport buffers пересчитываются максимум один раз за
dirty render frame.

Межпланетный путь сохраняет пять смысловых частей:

1. surface continuation;
2. departure blend;
3. cruise;
4. arrival blend;
5. surface capture.

Стыки обязаны совпадать по позиции и первой производной. Preview и игровые
rails обновляют существующие typed arrays; per-frame создание geometry, material
и временных Vector3 в горячем цикле запрещено.

## 6. Камеры v0.4

### 6.1 Chase является hero-relative

Обычный gameplay в трёх опытах использует прямую pose из локального frame героя:

`camera = hero - tangent * distance + up * height + right * lateral`

`lookAt = hero + tangent * lookAhead`

У каждого опыта свой live-профиль:

- `Surface Camera`;
- `Tunnel Chase Camera`;
- `Open Space Camera`.
- `Transfer Overview Camera` для общего кадра начала межпланетного перехода;
- отдельные `Planet Aim`, `Space Aim` и `Capture Camera`.

Профиль содержит pose, focus/operator response и max lag, единое время перехода,
жёсткий `maxHeroRadius`, а для Aim/Transfer — framing padding и hero framing radius.
Эти значения читаются каждый кадр, поэтому slider должен немедленно менять
кадр без перегенерации маршрута и без перезапуска проекта.

### 6.2 Aim overview и роль camera planner

Visibility planner не управляет gameplay-камерой. Он используется только для
camera rail, frustum, visibility rays и другого world-debug.

Широкий `Planet Aim` / `Space Aim` строится отдельным аналитическим framing по
bounding sphere героя и двух планет, сохраняет ближайшую сторону фактической
камеры и учитывает перекрытие правой части canvas панелью настроек.

Только aim-overview и короткий transfer-overview могут кадрировать героя и обе
планеты целиком. Обычные
`Tunnel Chase` и `Open Space` не увеличивают дистанцию до fit-distance двух сфер,
иначе камера снова превращается в далёкий общий план.

После прямой chase-pose выполняется лёгкая safety-коррекция:

- камера выталкивается из safety-сфер планет;
- проверяется луч от камеры к герою;
- при перекрытии выбирается минимальный боковой обход с hysteresis;
- сторона не меняется без реального выигрыша видимости.

После overview, dynamics, mode/handoff transition и planet safety применяется
последний hero-relative guard. Camera position не выходит за фактический
`maxHeroRadius`, focus остаётся внутри собственного hero-relative предела, а на
границе удаляется только наружная радиальная производная. При смене профиля
радиус переходит монотонной C2-envelope: первый кадр сохраняет уже показанную
pose, последний строго достигает нового значения. Debug-сфера показывает
именно фактическую envelope текущего кадра.

### 6.3 Переходы

- `Planet Aim` и `Space Aim` плавно смешивают текущую chase-pose с overview.
- `takeoff` за `0.72 s` смешивает фактическую стартовую pose с
  `Transfer Overview`, затем мягко передаёт кадр нужной chase-pose.
- `capture` смешивает `Capture Camera` с точной `Surface Camera` посадки.
- Position, lookAt, up и FOV используют один `C2` residual evaluator; независимые
  таймеры и отдельные easing-функции для этих частей запрещены.
- В первой и последней точке непрерывны pose, velocity и acceleration. Переход
  не обнуляет скорость камеры и не делает скрытую остановку перед новым rig.

Development Camera остаётся общей системой `BaseApp`. Она получает актуальные
anchor/up героя и блокирует gameplay input только на время собственного захвата.

Даже при включённой Development Camera Corridor продолжает вычислять virtual
gameplay camera. Runtime, Timeline, camera rail, marker и frustum используют один
camera pose evaluator. Development Camera является только внешним observer и не
подменяет расчёт игровой камеры. Frustum строится отдельной preview-camera, а не
из observer-camera.

Camera pipeline фиксирован:

`route/hero sample → desired pose → focus/operator response → planet safety → visibility correction → final pose`.

Путь камеры является производным от пути героя. Независимый camera spline,
который может потерять героя или зайти за планету, запрещён. Для occlusion
выбирается минимальный боковой обход с hysteresis; source/target planets и герой
кадрируются согласно phase-priority. Выход из Development Camera использует
мягкий handoff от observer pose к актуальной gameplay pose.

## 6.4 Editor Session и Timeline

- Pause останавливает simulation delta, но не render loop, Tweakpane,
  Development Camera и Inspector;
- нижний Timeline меняет тот же owner state, что и Tweakpane Pause/Play, поэтому
  gameplay input не может остаться активным при остановленной simulation;
- Play/Step/Timeline используют отдельный preview clock;
- scrub двигает preview hero/camera и не телепортирует настоящего героя;
- одинаковый normalized time всегда даёт одинаковую preview pose независимо от
  направления scrub;
- Inspector читает production snapshots и не вычисляет вторую route/camera
  модель;
- pause, playhead, scenario и inspect anchor являются runtime-only и не входят в
  project JSON.

Ручной touch-look применяется отдельным post-rig после выбранной Surface,
Tunnel, Open Space, Aim или Capture pose. Перед следующим обновлением проектной
камеры post-rig восстанавливает базовые position/up, поэтому пользовательский
orbit не меняет camera damping, переходы и visibility planner.

## 7. Визуальные владельцы опытов

- `PlanetSurfaceNavigator` — поверхность и касательный frame.
- `CorridorSectorTunnelRender` — восемь rails и кольца transfer-тоннеля.
- `SpaceCentrifugeRender` — pooled `InstancedMesh` астероидов открытого космоса.
- `CorridorMotionController` — непрерывные `u/v`, скорости и sector assist.
- `FlightCorridorWorldFlowAdapter` — единственный publisher world-space
  кинематики surface, transfer и open space.
- `CorridorCameraDirector` — единственный владелец virtual gameplay camera,
  safety/visibility correction, mode transition и observer handoff.
- `CorridorCameraPoseResidualTransition` — общий `C2` переход относительно живой
  camera baseline; отдельный legacy chase-rig/planner запрещён.
- `FlightCorridorLabExtension` — координация state, route, visual и camera.

Production `CornFlightApp` продолжает владеть renderer, самолётом, планетами,
палитрой, эффектами и lifecycle. Лаборатория не копирует эти системы.

## 8. Live Tweakpane

Проектные группы находятся после единого framework-раздела `Base`. `Base` и его
дочерние `Loader & transitions`, `Dev Reload` и `Tools` не удаляются и не
копируются: render quality, preload, Development Camera, fullscreen, JSON и
performance tools принадлежат framework.

Главные группы v0.5:

- `Three Flight Modes` — mouse `X`, sector assist и вход в три опыта;
- `Planet Environment` — палитра, планеты, радиусы, расстояние и вращение;
- `Planet Surface` — движение по сфере и `Surface Camera`;
- `Aim & Boost` — slow-time и candidate route;
- `Transfer Tunnel` — размеры/скорость/видимость тоннеля и его камера;
- `Open Space` — размеры поля, астероиды, центрифуга и open-space камера;
- `Capture & Safety` — capture и camera safety.

Контракт изменения:

- дешёвый slider/input применяет runtime-значение в тот же кадр;
- camera settings меняют pose без route rebuild;
- visual settings меняют существующие материалы/instances/buffers;
- route settings перестраивают candidate либо только будущую часть активного
  route из текущей world pose;
- storage записывается на финальный commit;
- тяжёлые структурные поля, например число линий surface grid, могут выполнить
  rebuild только на commit, но значение GUI обновляется live.

Все группы следуют `packages/tp-menu/docs/GUI_META_RULES.ru.md`: локальные `ⓘ`,
`D`, legend и `↺`.
Дополнительные monitors не добавляются без отдельного запроса пользователя.

Tweakpane является единственной canonical config-проекцией. Inspector/Timeline
может быть второй runtime-проекцией, но не получает mirror-config и вызывает тот
же owner `applyPatch(patch, commit)`. Дешёвый `input` обновляет preview в тот же
кадр без storage, финальный `change` нормализует и сохраняет. Seed, topology,
resolution и chunk size перестраиваются только на commit.

## 9. Debug

Все world-debug флаги по умолчанию выключены. Игровые visuals тоннеля и
астероидов не считаются debug и остаются частью соответствующего опыта.

Доступный world-debug:

- surface grid и локальный frame;
- active/candidate hero route;
- capture gate и landing frame;
- camera overview rail, frustum и visibility rays;
- input/motion vectors.
- consumed/protected/editable части route, knots и handles;
- virtual camera raw/safe/final rail, body, focus и frustum;
- tunnel sectors, space chunks и реальные planet surface cells.

При выключенном `D` debug geometry не обновляется. Debug не может менять
фактический gameplay state.

## 10. Инварианты готовности v0.5

- Три опыта различимы визуально и доступны через `Three Flight Modes`.
- `planetCruise → takeoff → tunnelCruise → capture → planetCruise` проходит без
  teleport героя и camera snap.
- Промах переводит героя в управляемый `spaceCruise`, а не останавливает игру.
- Во всех трёх опытах герой управляется одной восьминаправленной схемой.
- `X` меняет только mouse input; touch остаётся доступным.
- Настройки текущей камеры и визуального поля видны в тот же кадр.
- Chase-камера остаётся рядом с героем; Director не превращает её в overview.
- Смена route/domain сохраняет текущие position, tangent, world velocity и
  camera derivatives.
- Выключенный debug не обновляет свои buffers.
- Classic и Planetary работают без изменения поведения.
- Dev-сервером и Git управляет пользователь.
