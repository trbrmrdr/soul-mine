# CornFlight Corridor Lab — рабочий контекст v0.6

Канонические правила gameplay, маршрута и камеры находятся в
`FLIGHT_CORRIDOR_GAME_RULES.ru.md`. Этот файл хранит текущий прогресс, причины
исправлений и чеклист проверки. При расхождении действует документ правил.

## Target лаборатории

- Dev Control target: `corn-flight-corridor-lab`.
- URL: `http://localhost:3337/labs/corn-flight-corridor/`.
- Команда пользователя: `npm run dev:corn-flight-corridor`.
- Source root: `src/projects/CornFlight/Labs/FlightCorridorLab`.
- Bundle: `public/labs/corn-flight-corridor/corn-flight-corridor-lab.js`.
- Storage config: `flight_corridor_lab_config_v3`.
- Seed profile: `three-flight-modes-v3.2`.

Долгоживущий сервер запускает и перезапускает пользователь. Изменения внутри
лаборатории пересобирают target 3337; изменения общего CornFlight/base ожидаемо
затрагивают все target, которые импортируют общий код.

## Почему предыдущий вариант выглядел неиграбельным

Аудит подтвердил не одну ошибку параметров, а смешение ответственностей:

- `spaceCruise` одновременно означал transfer-тоннель, промах и открытый космос;
  отдельного третьего опыта не существовало;
- gameplay camera всегда просила planner вместить две полные планеты, поэтому
  fit-distance подавлял `Space Chase distance` и отбрасывал камеру на тысячи
  units от самолёта;
- camera slider менял config, но результат тут же перекрывался overview planner;
- candidate route мог пересобираться по таймеру даже без изменения input, что
  делало preview похожим на teleport;
- route-настройки вне aim не перестраивали активное будущее от текущей позиции;
- pointer на корневом контейнере мог считать drag Tweakpane игровым input;
- mouse и keyboard имели разные значения вертикальной оси, а `W/S` ещё были
  throttle;
- debug-флаги были включены по умолчанию, поэтому игровые visuals терялись в
  сетках, rails, frustum и camera path;
- планетарное вращение было слишком быстрым и не имело понятного live-control.

Поэтому правка только чисел не могла решить проблему. В v0.3 разделены опыт,
камера, route invalidation, input и debug.

## Реализовано в v0.3

### Три игровых опыта

- `planetCruise` — замкнутая поверхность планеты.
- `tunnelCruise` — целевой transfer с восемью rails и кольцами секторного тоннеля.
- `spaceCruise` — открытый космос с расширенным локальным полем и центрифугой
  low-poly астероидов.
- В `Three Flight Modes` добавлены явные входы `1 / 2 / 3` для настройки.
- В верхнем игровом overlay виден активный опыт `PLANET / TUNNEL / SPACE`.

### Непрерывные переходы

- Вход и в тоннель, и в открытый космос проходит через `takeoff` длительностью
  `0.72 s`.
- Takeoff начинается из фактической camera pose и hero position/tangent.
- Промах строит open-space continuation от текущей позиции и скорости.
- Конец open-space участка достраивается без teleport.
- Capture сохраняет landing position/tangent и возвращает в `planetCruise`.

### Единое управление

- `A/D` или стрелки влево/вправо задают горизонтальную ось.
- `W/ArrowUp/Space` и `S/ArrowDown/Ctrl` задают вертикальную ось.
- `W/S` больше не управляют throttle; автоскорость принадлежит опыту.
- В тоннеле и космосе input выбирает ближайший из восьми секторных направлений,
  а `sectorAssist` мягко притягивает `u/v` к цели.
- `X` включает/выключает mouse drag; touch всегда включён.
- Keyboard, mouse и touch имеют arbitration активного источника.
- Tweakpane, help и form controls исключены из pointer gameplay.

### `Q` и route

- `Q down` включает slow-time и candidate preview; `Q up` выполняет commit.
- `Q` работает из planet, tunnel и open-space cruise.
- Candidate пересчитывается только при изменении input/boost выше epsilon.
- Live route change перестраивает candidate либо будущий active route из
  текущей world pose и переносит скорость.
- Active и candidate sampler остаются разными объектами.

### Камеры

- Добавлен allocation-free `CorridorChaseCameraRig`.
- Surface, Tunnel и Open Space имеют отдельные chase-профили.
- Gameplay chase строится непосредственно из hero frame и сразу читает live
  `distance/height/lateral/lookAhead/FOV/damping`.
- Visibility planner больше не определяет gameplay camera: он остаётся для
  world-debug camera rail/frustum/rays; aim-overview использует отдельный
  аналитический framing двух планет.
- После direct pose выполняется только safety/occlusion correction относительно
  сфер планет.
- Takeoff и capture используют общий плавный pose blend без последнего snap.

### Visual и Tweakpane

- `CorridorSectorTunnelRender` переиспользует dynamic buffers для восьми rails.
- `SpaceCentrifugeRender` переиспользует один `InstancedMesh` и детерминированные
  asteroid slots; поле закреплено на centerline, поэтому локальный стрейф героя
  действительно позволяет уклоняться от астероидов.
- Planet distance, rotation и water rotation получили понятные live-controls.
- Camera, motion, route и visual изменения разделены по scope, чтобы camera
  slider не перестраивал планету и surface grid.
- Все world-debug defaults выключены.
- Системные `Base` и `Tools` сохранены: они принадлежат framework и не являются
  устаревшими локальными группами Corridor Lab.

## Реализовано в v0.4

### Управление без инверсии и единые action edges

- `FlightCorridorInputFrameMapper` переводит общий экранный вектор
  `right/up` в фактические локальные `right/up` героя через текущую игровую
  камеру. Знаки больше не исправляются отдельными минусами для keyboard, mouse
  или touch и не переворачиваются при смене стороны камеры.
- `Q` и primary touch используют один hold/release action: press начинает Aim и
  boost, release один раз подтверждает маршрут.
- `E` и secondary touch используют один edge и переключают Route Edit.
- Между источниками действует нейтральный барьер и grace-период: отпускание
  мыши не сбрасывает удерживаемую клавиатуру и наоборот.
- Mouse simulation у touch-контроллера отключена; `X` управляет только desktop
  drag, настоящий touch остаётся доступным.

### Восемь секторов и мягкое редактирование маршрута

- `SectorField` хранит независимые local/route targets, deadzone, угловой
  hysteresis и cooldown между секторами.
- `RouteEditController` меняет только будущий хвост после
  `currentDistance + protectedDistance`.
- `RouteMorphController` ограничивает скорость каждой control point, сохраняет
  граничную касательную и выполняет один batch-rebuild sampler за dirty frame.
- Rebase активного маршрута проецирует фактические world position/velocity в
  новый frame и не обнуляет `u/v`, боковые скорости и macro state.

### Единая virtual camera и редактор сцены

- `CorridorCameraDirector` каждый кадр строит production pose
  `raw → focus/operator springs → planet safety → final` для Surface, Tunnel,
  Open Space, Aim, Transfer и Capture.
- При смене mode предыдущая `final` pose становится точным началом единого
  smootherstep-перехода; внутренний max-lag spring больше не даёт однокадровый
  скачок к новой камере.
- `Transfer Overview Camera` имеет отдельный canonical profile и коротко
  кадрирует героя с двумя планетами, после чего передаёт кадр Tunnel/Open Space
  chase без snap.
- Development Camera остаётся внешним observer: игровая камера продолжает
  вычисляться, а возврат использует мягкий handoff к актуальной pose.
- Camera debug использует тот же evaluator и отдельную preview-camera для
  raw/safety/final rails и frustum; render-camera редактора не подменяется.
- `Corridor Inspector` даёт runtime-only Pause, Play, Step, Timeline, Scenario,
  Inspect Anchor и Camera Mode. Pause останавливает simulation delta, но не
  render, Tweakpane и общую Development Camera.
- Настройки camera profile читаются каждый кадр и не требуют route rebuild.

### World debug

- Добавлена стабильная space chunk grid, привязанная к целым world-coordinate.
- Размер чанка и радиусы редакторской проекции находятся в `World Chunk Grid`;
  структурная перестройка происходит только на финальном commit.
- World grid и camera layers по умолчанию выключены и включаются только своим
  локальным `D`.

### Автоматическая проверка v0.4

- `FlightCorridorMath.test.js`: 9 deterministic tests для input frame, sector
  signs, protected route morph, world-state rebase, camera safety, mode
  transition и observer handoff.
- `npm run build:corn-flight-corridor`: production webpack build проходит.
- Проверка уже запущенного `http://localhost:3337/labs/corn-flight-corridor/`:
  старт без console errors, `E` меняет `data-route-edit`, кнопки Tunnel/Open
  Space меняют настоящий runtime experience, Pause и нижний Timeline работают
  через один owner, Transfer Scenario показывает обе планеты, camera
  distance/height применяются без перезапуска; console warnings/errors нет.

## Реализовано в v0.5 — общий World Flow

### Переиспользуемое ядро без графики

- Добавлен `src/base/world-flow`: стабильный `WorldFlowMotionState`, граф regions,
  edges и anchors, quintic Hermite `C2` evaluator и фазовый Timeline.
- Ядро не знает о CornFlight, renderer, input, Tweakpane и конкретных mesh. Его
  можно подключить к другому визуальному проекту через project adapter.
- Surface, transfer tunnel и open space публикуют один state с position,
  velocity, acceleration, frame, orientation, angular velocity и local state.

### Непрерывные границы движения

- `CorridorMotionController` и `PlanetSurfaceNavigator` получили явные методы
  adoption. На границе переносится фактическая world position/velocity, а не
  приблизительная стартовая точка и не только scalar speed.
- Capture синхронизирует скорость через controller API; route → surface сначала
  публикует точный boundary snapshot, затем принимает его surface solver.
- `Airplane` разделяет presentation и world transform: propeller/pilot обновляются
  без второго writer позиции или quaternion самолёта.

### Одна камера и один evaluator

- Mode transition и возврат из Development Camera используют один quintic
  Hermite `C2` residual относительно живой baseline новой камеры.
- В первом кадре сохраняются фактические pose/velocity/acceleration; в последнем
  переход присоединяется к уже движущемуся Camera Director без скрытой остановки
  и последнего snap.
- Удалены неиспользуемые `CorridorChaseCameraRig` и
  `CorridorVisibilityCameraPlanner`; gameplay camera имеет одного владельца.

### Автоматическая и браузерная проверка v0.5

- `WorldFlowCore.test.js`: 6/6.
- `WorldFlowTrajectory.test.js`: 6/6.
- `FlightCorridorMath.test.js`: 13/13, включая exact `C2` camera boundaries,
  moving-baseline handoff и adoption состояния между domain-solvers.
- Production webpack target `corn-flight-corridor-lab`: сборка проходит.
- На уже запущенном `http://localhost:3337/labs/corn-flight-corridor/` проверены
  Planet → Tunnel → Planet и Open Space, наличие героя/планеты/астероидного поля,
  live camera input и возврат тестового distance к исходному `430`.
- Runtime ошибок нет; остаётся известное webpack-предупреждение динамического
  MediaPipe import и предупреждение размера production bundle.

## Реализовано в v0.6 — bounded camera и защищённый C2 route join

### Камера

- Каждый camera profile получил live `maxHeroRadius` с локальным reset и Info.
- Overview, focus/operator dynamics, planet safety, mode transition и возврат из
  Development Camera завершаются одним hero-relative hard guard.
- Переход большого радиуса в малый использует монотонную quintic envelope без
  clamp-jump первого кадра; debug рисует фактическую границу текущего кадра.

### Маршрут

- `ProtectedRouteContinuationSegment` сохраняет точные стартовые P/V/A и не
  создаёт внутренних узлов.
- `ProtectedRouteCorridorSampler` объединяет этот C2-префикс и suffix semantic
  route в один sampler; motion, тоннель, live debug и Timeline больше не
  переключаются в точке join.
- `joinGuardDistance` работает live и не допускает новый join рядом с героем.
- Route Edit и capture используют явное отображение composite distance в
  semantic distance; длина composite обновляется вместе с редактируемым route.
- Кривизна join берётся по исходящей ветке и очищается от продольной компоненты.

### Проверка v0.6

- `FlightCorridorMath.test.js`: 19/19.
- `ProtectedRouteContinuation.test.js`: 7/7.
- Production webpack target `corn-flight-corridor-lab`: сборка проходит.
- Browser runtime не проверен: пользовательский target
  `http://localhost:3337/labs/corn-flight-corridor/` в момент проверки был
  остановлен; второй dev-сервер не запускался.

## Ручная проверка пользователем после v0.5

1. Открыть `http://localhost:3337/labs/corn-flight-corridor/` и убедиться, что
   стартует `PLANET`, самолёт виден, debug-сетки выключены.
2. Проверить `A/D`, `W/S`, стрелки, Space/Ctrl: экранные right/up не должны быть
   инвертированы ни на поверхности, ни в тоннеле, ни в космосе.
3. В `Surface Camera` менять distance, height и lookAhead: кадр должен меняться
   во время drag без перезапуска и без скачка к overview.
4. Нажать `2 · Тоннель к другой планете`: проверить плавные `0.72 s`, заднюю
   камеру, восемь rails и управление всеми диагоналями.
5. Во время тоннеля удержать `Q`, изменить candidate, отпустить `Q`: самолёт не
   должен переноситься в начало route.
6. Нажать `E`, изменить направление и выключить `E`: защищённый участок рядом с
   героем остаётся на месте, будущий хвост движется плавно без мерцания mesh.
7. Нажать `3 · Открытый космос`: проверить широкие сектора, астероидную центрифугу
   и отдельную Open Space Camera.
8. Включить mouse через `X`, проверить drag; выключить `X` и проверить, что
   keyboard/touch продолжают работать без резкого сброса вектора.
9. Менять tunnel/open-space radius, visual density, camera distance и planet
   rotation: результат должен быть виден live.
10. В `Corridor Inspector` нажать Pause, включить Timeline и двигать scrubber:
    настоящий герой не телепортируется; Development Camera остаётся управляемой.
11. Включить один `D`: должен появиться только debug выбранной группы. Выключить
   его и убедиться, что сцена снова остаётся чистой.
12. Проверить capture и принудительный miss: capture возвращает на поверхность,
   miss продолжает управляемый открытый космос.
13. Отдельно открыть Classic/Planetary и убедиться, что их поведение не изменилось.

## Следующая содержательная итерация

После прохождения этого чеклиста можно переносить gameplay content на общую
секторную систему:

- бонусы и препятствия в координаты surface либо `distance/u/v`;
- враги и стрельбу с sector-aware auto-aim;
- разные биомы планет;
- генерацию следующих planet clusters;
- столкновения и награды в asteroid field.

До завершения ручной проверки нельзя маскировать проблемы камеры или маршрута
добавлением нового контента.

## Инварианты работы

- Git-операции выполняет пользователь.
- Dev-сервером владеет пользователь.
- Телепорты между опытами запрещены.
- Gameplay и debug buffers переиспользуются.
- Дополнительные monitors не добавляются без запроса.
- Classic и Planetary не меняются из Corridor Lab.
