import {
    FLIGHT_CORRIDOR_DEBUG_LEGEND,
    FLIGHT_CORRIDOR_ROUTE_PREVIEW_LEGEND,
} from "./Debug";

export const CORRIDOR_EDITOR_INFO = [
    { name: "Editor", label: "Редактор", desc: "Бесконечная сцена без HUD, смерти и заставки; runtime активен сразу." },
    { name: "timeScale", label: "Скорость времени", desc: "Общий множитель времени; режим Q дополнительно применяет slowTimeScale." },
    { name: "smokeOpacity", label: "Плотность дыма", desc: "Прозрачность фонового атмосферного слоя." },
    { name: "smokeDepth", label: "Глубина дыма", desc: "Размер области фоновых частиц вокруг планет." },
    { name: "smokeSpeed", label: "Скорость дыма", desc: "Вращение фонового слоя для чтения движения камеры." },
] as const;

export const EDITOR_SESSION_INFO = [
    { name: "enabled", label: "Inspector", desc: "Runtime-only editor session; не добавляется в project JSON и не создаёт второго героя." },
    { name: "paused", label: "Pause", desc: "Останавливает simulation delta, но оставляет render, Tweakpane и Development Camera активными." },
    { name: "timeline", label: "Timeline", desc: "Показывает общий нижний scrubber; seek двигает только preview камеры и героя." },
    { name: "scenario", label: "Scenario", desc: "Выбирает контекст Inspector без телепорта канонического gameplay state." },
    { name: "inspectAnchor", label: "Inspect anchor", desc: "Фокус общей Development Camera: герой, virtual camera, планета или route sample." },
    { name: "cameraMode", label: "Camera mode", desc: "Временно выбирает live camera evaluator для настройки профиля; Auto следует gameplay state." },
] as const;

export const WORLD_GRID_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => (
    item.id === "space_chunk_grid"
));

export const WORLD_GRID_INFO = [
    { name: "chunkSize", label: "Размер чанка", desc: "Единая мировая мера сектора; сетка привязана к целым world-coordinate, а не к камере." },
    { name: "chunkRadiusXZ", label: "Радиус XZ", desc: "Число соседних чанков редакторской проекции по горизонтали." },
    { name: "chunkRadiusY", label: "Радиус Y", desc: "Число соседних чанков редакторской проекции по вертикали." },
    { name: "spaceGrid", label: "World grid", desc: "Показывает неизменную chunk-сетку; в runtime она только переставляется на новый anchor.", legend: WORLD_GRID_LEGEND },
] as const;

export const FLIGHT_MODE_INFO = [
    { name: "Planet Flight", label: "Полёт по планете", desc: "Замкнутая сферическая поверхность с автоматическим движением и мягким выбором локального сектора." },
    { name: "Transfer Tunnel", label: "Межпланетный тоннель", desc: "Восемь читаемых секторов вокруг committed spline и игровая камера строго сзади героя." },
    { name: "Open Space", label: "Открытый космос", desc: "Свободный corridor после выхода или промаха, астероидная центрифуга и отдельная chase-камера." },
    { name: "mouseEnabled", label: "Управление мышью", desc: "X включает drag мышью; touch остаётся активным всегда, а Tweakpane никогда не захватывает игровой input." },
    { name: "sectorAssist", label: "Притяжение к сектору", desc: "Скорость мягкого перехода к выбранной зоне тоннеля или открытого космоса." },
    { name: "sectorDeadzone", label: "Мёртвая зона", desc: "Минимальная величина analog-вектора до выбора одного из восьми секторов." },
    { name: "sectorHysteresis", label: "Удержание сектора", desc: "Дополнительный угол в градусах, предотвращающий дрожание на границе соседних секторов." },
    { name: "sectorCooldown", label: "Пауза переключения", desc: "Минимальное время между сменами соседних секторов." },
    { name: "routeResponse", label: "Отклик Route Edit", desc: "Скорость мягкого движения target будущего маршрута в режиме E." },
    { name: "releaseResponse", label: "Возврат", desc: "Скорость затухания локальной или route-цели после отпускания управления." },
    { name: "routeEdit", label: "Route Edit", desc: "E или secondary touch переключает медленное редактирование только будущего защищённого хвоста маршрута." },
] as const;

export const PLANET_ENVIRONMENT_INFO = [
    { name: "palettePreset", label: "Палитра", desc: "Глобальная схема editor; стартовый светлый preset Default." },
    { name: "currentPreset", label: "Активная планета", desc: "Тип поверхности текущей планеты." },
    { name: "nextPreset", label: "Следующая планета", desc: "Тип поверхности целевой планеты." },
    { name: "currentRadius", label: "Радиус активной", desc: "Радиус mesh и сферической навигации активной планеты." },
    { name: "nextRadius", label: "Радиус следующей", desc: "Радиус mesh и landing-поверхности целевой планеты." },
    { name: "distance", label: "Расстояние между планетами", desc: "Фактическая дистанция центров; route перестраивается от текущей позиции." },
    { name: "rotationSpeed", label: "Вращение суши", desc: "Скорость terrain обеих активных планет; применяется без пересоздания mesh." },
    { name: "waterRotationSpeed", label: "Вращение моря", desc: "Независимая скорость водной оболочки; применяется сразу." },
] as const;

export const PLANET_SURFACE_INFO = [
    { name: "speed", label: "Крейсерская скорость", desc: "Автоматическая линейная скорость непосредственно по сферической поверхности." },
    { name: "minSpeed", label: "Минимальная скорость", desc: "Нижний предел автоматической скорости поверхности." },
    { name: "maxSpeed", label: "Максимальная скорость", desc: "Верхний предел автоматической скорости поверхности." },
    { name: "acceleration", label: "Разгон", desc: "Плавность набора скорости к maxSpeed." },
    { name: "braking", label: "Торможение", desc: "Плавность возврата к minSpeed при отрицательном throttle." },
    { name: "altitude", label: "Стартовая высота", desc: "Начальная высота героя над номинальной поверхностью планеты." },
    { name: "minAltitude", label: "Минимальная высота", desc: "Нижняя граница полёта над поверхностью." },
    { name: "maxAltitude", label: "Максимальная высота", desc: "Верхняя граница локального полёта до выхода в космос." },
    { name: "altitudeSpeed", label: "Скорость высоты", desc: "Скорость изменения высоты от W/Space/ArrowUp и S/Ctrl/ArrowDown." },
    { name: "altitudeResponse", label: "Плавность высоты", desc: "Сглаживание вертикальной скорости после нажатия и отпускания." },
    { name: "turnRate", label: "Скорость поворота", desc: "Максимальная угловая скорость изменения направления по касательной сфере." },
    { name: "turnResponse", label: "Плавность поворота", desc: "Скорость накопления и затухания steering от A/D." },
    { name: "previewDistance", label: "Длина surface preview", desc: "Длина пути по сфере, используемая camera/debug preview." },
    { name: "longitudeSegments", label: "Меридианы", desc: "Количество меридианов мировой debug-сетки планеты." },
    { name: "latitudeSegments", label: "Параллели", desc: "Количество параллелей мировой debug-сетки планеты." },
] as const;

export const AIM_BOOST_INFO = [
    { name: "slowTimeScale", label: "Замедление Q", desc: "Множитель времени в Planet Aim и Space Aim; движение не обнуляется." },
    { name: "boostChargeRate", label: "Набор boost", desc: "Скорость накопления импульса при открытом Q." },
    { name: "boostMin", label: "Минимальный boost", desc: "Начальная сила отрыва при включении Q." },
    { name: "boostMax", label: "Максимальный boost", desc: "Верхний предел силы запуска и departure handles." },
    { name: "steering", label: "Наведение маршрута", desc: "Насколько input изгибает будущий межпланетный spline." },
    { name: "routeDistance", label: "Дальность маршрута", desc: "Ограничение длины управляющих handles preview." },
    { name: "routeSamples", label: "Точки preview", desc: "Число активных колец в заранее выделенном RoutePreviewMesh." },
    { name: "surfaceContinuationDistance", label: "Продолжение по сфере", desc: "Длина геодезической дуги, продолжающей фактическое движение перед отрывом." },
    { name: "departureBlendDistance", label: "Длина отрыва", desc: "Расстояние мягкого перехода от surface arc к космической части пути." },
    { name: "departureLift", label: "Высота отрыва", desc: "Наружный подъём departure-участка над исходной планетой." },
    { name: "cruiseLift", label: "Высота перелёта", desc: "Дополнительный вынос середины маршрута от оси между планетами." },
    { name: "arrivalBlendDistance", label: "Длина захода", desc: "Расстояние выравнивания маршрута с касательной целевой планеты." },
    { name: "landingContinuationDistance", label: "Продолжение посадки", desc: "Длина будущей surface-дуги, задающей точную landing tangent." },
    { name: "protectedDistance", label: "Защищённый путь", desc: "Часть активного маршрута перед героем, которую macro-steering не может перестраивать." },
    { name: "joinGuardDistance", label: "Защита стыка", desc: "Минимальный радиус продолжения текущего направления: внутри него новый маршрут не создаёт узлов и не меняет уже идущий spline." },
    { name: "routeEditResponse", label: "Плавность morph", desc: "Частота critically-damped morph только редактируемых control points будущего хвоста." },
    { name: "routeEditMaxPointSpeed", label: "Лимит morph", desc: "Максимальная world-space скорость одной control point; не позволяет будущей трубе дёрнуться." },
    { name: "Route Preview", label: "Маршрут Q", desc: "Начинается из текущей позиции и касательной скорости героя.", legend: FLIGHT_CORRIDOR_ROUTE_PREVIEW_LEGEND },
] as const;

export const SPACE_CORRIDOR_INFO = [
    { name: "speed", label: "Скорость тоннеля", desc: "Автоматическая скорость вдоль committed межпланетного spline." },
    { name: "radiusX", label: "Ширина corridor", desc: "Допустимое быстрое уклонение u в космосе." },
    { name: "radiusY", label: "Высота corridor", desc: "Допустимое быстрое уклонение v в космосе." },
    { name: "impulse", label: "Сила уклонения", desc: "Скорость набора локального отклонения." },
    { name: "response", label: "Отклик уклонения", desc: "Затухание локальной скорости без изменения macro-route." },
    { name: "macroSteering", label: "Изгиб macro-route", desc: "Медленная составляющая input, меняющая будущий путь." },
    { name: "captureRadius", label: "Радиус захвата", desc: "Зона мягкого входа в поверхность целевой планеты." },
    { name: "captureAssist", label: "Помощь захвата", desc: "Доля автоматической коррекции к landing route." },
    { name: "tunnelLookAhead", label: "Длина видимого тоннеля", desc: "Длина gameplay-сетки впереди героя; меняется сразу без перестройки маршрута." },
    { name: "tunnelOpacity", label: "Яркость тоннеля", desc: "Прозрачность восьми sector-rails и поперечных колец." },
] as const;

export const OPEN_SPACE_INFO = [
    { name: "speed", label: "Скорость космоса", desc: "Автоматическая скорость свободного полёта после выхода или промаха." },
    { name: "radiusX", label: "Ширина пространства", desc: "Диапазон мягкого sector-стрейфа по локальному right." },
    { name: "radiusY", label: "Высота пространства", desc: "Диапазон мягкого sector-стрейфа по локальному up." },
    { name: "asteroidCount", label: "Количество астероидов", desc: "Активное число экземпляров из заранее выделенного InstancedMesh." },
    { name: "asteroidSpread", label: "Разброс астероидов", desc: "Радиус астероидной центрифуги вокруг пути героя." },
    { name: "asteroidDepth", label: "Глубина поля", desc: "Продольная длина повторяемого астероидного поля." },
    { name: "centrifugeSpeed", label: "Скорость центрифуги", desc: "Скорость орбитального движения астероидов вокруг локальной оси полёта." },
] as const;

export const CAMERA_PROFILE_INFO = [
    { name: "distance", label: "Дистанция", desc: "Продольное расстояние камеры от героя в этом игровом состоянии." },
    { name: "maxHeroRadius", label: "Максимальный радиус от героя", desc: "Жёсткий предел расстояния от камеры до героя после overview, сглаживания и safety-коррекции; камера не может выйти за эту сферу." },
    { name: "height", label: "Высота", desc: "Смещение камеры вдоль локального up текущего маршрута или поверхности." },
    { name: "lateral", label: "Боковое смещение", desc: "Смещение вдоль локального right для бокового или 2.5D ракурса." },
    { name: "lookAhead", label: "Упреждение", desc: "Сдвиг focus вперёд по направлению движения героя." },
    { name: "fov", label: "Поле зрения", desc: "FOV камеры только этого состояния." },
    { name: "damping", label: "Плавность", desc: "Экспоненциальное сглаживание позиции, focus, up и FOV этого состояния." },
    { name: "focusResponse", label: "Отклик фокуса", desc: "Скорость независимой пружины точки, на которую смотрит камера." },
    { name: "focusMaxLag", label: "Лаг фокуса", desc: "Максимальное допустимое отставание focus от героя или центра кадра." },
    { name: "operatorResponse", label: "Отклик оператора", desc: "Скорость пружины корпуса камеры." },
    { name: "operatorMaxLag", label: "Лаг оператора", desc: "Максимальное отставание корпуса от рассчитанной безопасной pose." },
    { name: "transitionDuration", label: "Время перехода", desc: "Единый smootherstep position/lookAt/up/FOV при смене типа камеры." },
    { name: "framingPadding", label: "Запас кадра", desc: "Дополнительное свободное место вокруг героя и планет в Aim/Transfer." },
    { name: "heroFramingRadius", label: "Радиус героя", desc: "Размер зоны интереса героя в общем Aim/Transfer кадре." },
] as const;

export const CAMERA_GLOBAL_INFO = [
    { name: "occlusionMargin", label: "Запас от планет", desc: "Дополнительный радиус сфер при проверке перекрытий." },
    { name: "sideHysteresis", label: "Удержание стороны", desc: "Штраф смены стороны камеры вокруг оси планет." },
] as const;

export const CAPTURE_MISS_INFO = [
    { name: "decisionDistance", label: "Дистанция решения", desc: "Расстояние до landing frame, на котором проверяется захват или промах." },
    { name: "maxApproachAngle", label: "Допустимый угол", desc: "Максимальный угол между фактической скоростью и landing tangent для захвата." },
    { name: "maxLateralSpeed", label: "Боковая скорость", desc: "Максимальная поперечная скорость, которую capture assist ещё может безопасно погасить." },
    { name: "assistResponse", label: "Плавность захвата", desc: "Скорость мягкого сведения локального offset и frame к поверхности." },
    { name: "completionDistance", label: "Точность посадки", desc: "Остаточная дистанция до surface anchor для завершения capture." },
    { name: "missContinuationDistance", label: "Продолжение промаха", desc: "Длина нового космического участка после неудачного capture без teleport." },
    { name: "forceNextMiss", label: "Тестовый промах", desc: "Одноразово отправляет следующий корректный вход в ветку miss для проверки непрерывности." },
] as const;

export const SURFACE_GRID_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => [
    "planet_surface_grid", "corridor_hero_path", "corridor_input_vector",
].includes(item.id));

export const SURFACE_MOTION_INFO = [
    { name: "motion", label: "Путь и input", desc: "Показывает фактический путь героя и локальный управляющий вектор.", legend: SURFACE_GRID_LEGEND },
] as const;

export const SPACE_CORRIDOR_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => [
    "corridor_volume", "corridor_rings", "corridor_centerline", "corridor_hero_path", "corridor_input_vector",
    "corridor_capture_gate", "corridor_landing_frame",
].includes(item.id));

export const CAMERA_DEBUG_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => [
    "corridor_camera_path", "corridor_camera_frustum", "corridor_occlusion_clear", "corridor_occlusion_blocked",
].includes(item.id));
