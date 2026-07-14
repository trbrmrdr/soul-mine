# CornFlight Corridor Lab — игровой и камерный контракт V3 / v0.3

Этот документ фиксирует текущий контракт третьей версии «Полёта туда».
Он является источником истины для gameplay, маршрута, камер, Tweakpane и debug.
Ход реализации и результаты ручной проверки остаются в `WORK_LOG.ru.md`.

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

В v0.3 не входят стрельба, враги, награды и финальная генерация биомов. Они
подключаются только после стабилизации трёх опытов, камер и управления.

Classic и Planetary остаются референсами для сравнения. V3 не меняет их runtime.

## 2. Один канонический state героя

На любом этапе герой имеет один state:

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
- Продолжительность перехода v0.3 — `0.72 s` simulation time.
- Вес камеры меняется через `smootherstep(0, 0.72)` от фактической текущей pose
  к chase-профилю выбранного опыта.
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
- primary action общего Touch Controls выполняет короткий aim/commit.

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

Обязательны два route-объекта:

- `activeRoute` — единственный источник фактического движения;
- `candidateRoute` — редактируемый preview во время `Q`.

Candidate не подменяет active route до commit. Перестройка активного будущего
маршрута начинается из фактической позиции и переносит world velocity; она не
сбрасывает героя в начало sampler.

Межпланетный путь сохраняет пять смысловых частей:

1. surface continuation;
2. departure blend;
3. cruise;
4. arrival blend;
5. surface capture.

Стыки обязаны совпадать по позиции и первой производной. Preview и игровые
rails обновляют существующие typed arrays; per-frame создание geometry, material
и временных Vector3 в горячем цикле запрещено.

## 6. Камеры v0.3

### 6.1 Chase является hero-relative

Обычный gameplay в трёх опытах использует прямую pose из локального frame героя:

`camera = hero - tangent * distance + up * height + right * lateral`

`lookAt = hero + tangent * lookAhead`

У каждого опыта свой live-профиль:

- `Surface Camera`;
- `Tunnel Chase Camera`;
- `Open Space Camera`.

Профиль содержит `distance`, `height`, `lateral`, `lookAhead`, `fov`, `damping`.
Эти значения читаются каждый кадр, поэтому slider должен немедленно менять
кадр без перегенерации маршрута и без перезапуска проекта.

### 6.2 Aim overview и роль camera planner

Visibility planner не управляет gameplay-камерой. Он используется только для
camera rail, frustum, visibility rays и другого world-debug.

Широкий `Planet Aim` / `Space Aim` строится отдельным аналитическим framing по
bounding sphere героя и двух планет, сохраняет ближайшую сторону фактической
камеры и учитывает перекрытие правой части canvas панелью настроек.

Только aim-overview может кадрировать героя и обе планеты целиком. Обычные
`Tunnel Chase` и `Open Space` не увеличивают дистанцию до fit-distance двух сфер,
иначе камера снова превращается в далёкий общий план.

После прямой chase-pose выполняется лёгкая safety-коррекция:

- камера выталкивается из safety-сфер планет;
- проверяется луч от камеры к герою;
- при перекрытии выбирается минимальный боковой обход с hysteresis;
- сторона не меняется без реального выигрыша видимости.

### 6.3 Переходы

- `Planet Aim` и `Space Aim` плавно смешивают текущую chase-pose с overview.
- `takeoff` за `0.72 s` смешивает фактическую стартовую pose с нужной chase-pose.
- `capture` смешивает `Capture Camera` с точной `Surface Camera` посадки.
- Position, lookAt, up и FOV используют общий вес перехода; независимые таймеры
  для этих частей запрещены.

Development Camera остаётся общей системой `BaseApp`. Она получает актуальные
anchor/up героя и блокирует gameplay input только на время собственного захвата.

Ручной touch-look применяется отдельным post-rig после выбранной Surface,
Tunnel, Open Space, Aim или Capture pose. Перед следующим обновлением проектной
камеры post-rig восстанавливает базовые position/up, поэтому пользовательский
orbit не меняет camera damping, переходы и visibility planner.

## 7. Визуальные владельцы опытов

- `PlanetSurfaceNavigator` — поверхность и касательный frame.
- `CorridorSectorTunnelRender` — восемь rails и кольца transfer-тоннеля.
- `SpaceCentrifugeRender` — pooled `InstancedMesh` астероидов открытого космоса.
- `CorridorMotionController` — непрерывные `u/v`, скорости и sector assist.
- `CorridorChaseCameraRig` — allocation-free hero-relative pose и blend.
- `CorridorVisibilityCameraPlanner` — только aim-overview и debug-планирование.
- `FlightCorridorLabExtension` — координация state, route, visual и camera.

Production `CornFlightApp` продолжает владеть renderer, самолётом, планетами,
палитрой, эффектами и lifecycle. Лаборатория не копирует эти системы.

## 8. Live Tweakpane

Проектные группы находятся между системными `Base` и `Tools`. `Base` и `Tools`
не удаляются и не копируются: render quality, preload, Development Camera,
fullscreen, JSON и performance tools принадлежат framework.

Главные группы v0.3:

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

Все группы следуют `TWEAKPANE_INFO_RULES.md`: локальные `ⓘ`, `D`, legend и `↺`.
Дополнительные monitors не добавляются без отдельного запроса пользователя.

## 9. Debug

Все world-debug флаги по умолчанию выключены. Игровые visuals тоннеля и
астероидов не считаются debug и остаются частью соответствующего опыта.

Доступный world-debug:

- surface grid и локальный frame;
- active/candidate hero route;
- capture gate и landing frame;
- camera overview rail, frustum и visibility rays;
- input/motion vectors.

При выключенном `D` debug geometry не обновляется. Debug не может менять
фактический gameplay state.

## 10. Инварианты готовности v0.3

- Три опыта различимы визуально и доступны через `Three Flight Modes`.
- `planetCruise → takeoff → tunnelCruise → capture → planetCruise` проходит без
  teleport героя и camera snap.
- Промах переводит героя в управляемый `spaceCruise`, а не останавливает игру.
- Во всех трёх опытах герой управляется одной восьминаправленной схемой.
- `X` меняет только mouse input; touch остаётся доступным.
- Настройки текущей камеры и визуального поля видны в тот же кадр.
- Chase-камера остаётся рядом с героем; planner не превращает её в overview.
- Смена route сохраняет текущие позицию, tangent и world velocity.
- Выключенный debug не обновляет свои buffers.
- Classic и Planetary работают без изменения поведения.
- Dev-сервером и Git управляет пользователь.
