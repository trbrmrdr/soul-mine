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

export const PLANET_SURFACE_INFO = [
    { name: "speed", label: "Крейсерская скорость", desc: "Автоматическая линейная скорость непосредственно по сферической поверхности." },
    { name: "minSpeed", label: "Минимальная скорость", desc: "Нижний предел скорости при торможении клавишей S." },
    { name: "maxSpeed", label: "Максимальная скорость", desc: "Верхний предел скорости при ускорении клавишей W." },
    { name: "acceleration", label: "Разгон", desc: "Плавность набора скорости к maxSpeed." },
    { name: "braking", label: "Торможение", desc: "Плавность возврата к minSpeed при отрицательном throttle." },
    { name: "altitude", label: "Стартовая высота", desc: "Начальная высота героя над номинальной поверхностью планеты." },
    { name: "minAltitude", label: "Минимальная высота", desc: "Нижняя граница полёта над поверхностью." },
    { name: "maxAltitude", label: "Максимальная высота", desc: "Верхняя граница локального полёта до выхода в космос." },
    { name: "altitudeSpeed", label: "Скорость высоты", desc: "Скорость изменения высоты от Space/ArrowUp и Ctrl/ArrowDown." },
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
    { name: "Route Preview", label: "Маршрут Q", desc: "Начинается из текущей позиции и касательной скорости героя.", legend: FLIGHT_CORRIDOR_ROUTE_PREVIEW_LEGEND },
] as const;

export const SPACE_CORRIDOR_INFO = [
    { name: "speed", label: "Космическая скорость", desc: "Автоматическая скорость вдоль spline после отрыва от поверхности." },
    { name: "radiusX", label: "Ширина corridor", desc: "Допустимое быстрое уклонение u в космосе." },
    { name: "radiusY", label: "Высота corridor", desc: "Допустимое быстрое уклонение v в космосе." },
    { name: "impulse", label: "Сила уклонения", desc: "Скорость набора локального отклонения." },
    { name: "response", label: "Отклик уклонения", desc: "Затухание локальной скорости без изменения macro-route." },
    { name: "macroSteering", label: "Изгиб macro-route", desc: "Медленная составляющая input, меняющая будущий путь." },
    { name: "captureRadius", label: "Радиус захвата", desc: "Зона мягкого входа в поверхность целевой планеты." },
    { name: "captureAssist", label: "Помощь захвата", desc: "Доля автоматической коррекции к landing route." },
] as const;

export const CAMERA_PROFILE_INFO = [
    { name: "distance", label: "Дистанция", desc: "Продольное расстояние камеры от героя в этом игровом состоянии." },
    { name: "height", label: "Высота", desc: "Смещение камеры вдоль локального up текущего маршрута или поверхности." },
    { name: "lateral", label: "Боковое смещение", desc: "Смещение вдоль локального right для бокового или 2.5D ракурса." },
    { name: "lookAhead", label: "Упреждение", desc: "Сдвиг focus вперёд по направлению движения героя." },
    { name: "fov", label: "Поле зрения", desc: "FOV камеры только этого состояния." },
    { name: "damping", label: "Плавность", desc: "Экспоненциальное сглаживание позиции, focus, up и FOV этого состояния." },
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

export const SPACE_CORRIDOR_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => [
    "corridor_volume", "corridor_rings", "corridor_centerline", "corridor_hero_path", "corridor_input_vector",
    "corridor_capture_gate", "corridor_landing_frame",
].includes(item.id));

export const CAMERA_DEBUG_LEGEND = FLIGHT_CORRIDOR_DEBUG_LEGEND.filter((item) => [
    "corridor_camera_path", "corridor_camera_frustum", "corridor_occlusion_clear", "corridor_occlusion_blocked",
].includes(item.id));
