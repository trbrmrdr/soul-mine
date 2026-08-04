import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ConfigFieldHelpMeta } from "@soulmine/tp-menu/tweakpane/TweakpaneFieldHelp";
import { BASE_DEBUG_COLORS } from "./BaseDebugColors";

export const BASE_DEBUG_DRAW_LEGEND = [
    {
        id: "world-grid",
        channelKey: "show_grid",
        label: "Grid",
        description: "Мировая координатная сетка",
        color: BASE_DEBUG_COLORS.worldGrid,
        shape: "area" as const,
    },
    {
        id: "world-axes",
        channelKey: "show_axis_lines",
        label: "XYZ",
        description: "Оси X/Y/Z; цвета осей остаются красным, зелёным и синим",
        color: BASE_DEBUG_COLORS.worldAxisX,
        shape: "line" as const,
    },
] as const;

export const BASE_HAND_TRACKING_DEBUG_LEGEND = [
    { id: "hand-video", channelKey: "showVideo", label: "Video", description: "Webcam-кадр под debug-слоями", color: BASE_DEBUG_COLORS.handVideo, shape: "area" as const },
    { id: "hand-points", channelKey: "showLandmarks", label: "Points", description: "21 landmark-точка кисти", color: BASE_DEBUG_COLORS.handLandmarks, shape: "point" as const },
    { id: "hand-skeleton", channelKey: "showSkeleton", label: "Skeleton", description: "Связи между landmark-точками", color: BASE_DEBUG_COLORS.handSkeleton, shape: "line" as const },
    { id: "hand-vectors", channelKey: "showVectors", label: "Vectors", description: "Направления пальцев и управляющие векторы", color: BASE_DEBUG_COLORS.handVectors, shape: "line" as const },
    { id: "hand-diagnostics", channelKey: "showDiagnostics", label: "Status", description: "Статус, latency и выходные оси", color: BASE_DEBUG_COLORS.handDiagnostics, shape: "area" as const },
] as const;

export const BASE_DEBUG_DRAW_INFO: ConfigDescriptionItem[] = [
    {
        name: "Отладочная геометрия",
        desc: "Управляет единым видом вспомогательных линий, векторов и точек проекта. D включает мировую разметку целиком, а строки легенды независимо скрывают сетку и XYZ-оси, не стирая выбранную маску.",
    },
];

export const BASE_DEBUG_DRAW_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    line_w: {
        name: "line_w",
        label: "Толщина линий",
        desc: "Общий множитель mesh/gizmo-линий DebugGizmo и Hero Camera. Нативный WebGL LineBasicMaterial/Three Helper обычно остаётся однопиксельным и требует отдельной миграции на mesh/Line2.",
    },
    vec_scale: {
        name: "vec_scale",
        label: "Масштаб векторов",
        desc: "Общий множитель длины вспомогательных векторов направления, скорости и силы.",
    },
    circle_s: {
        name: "circle_s",
        label: "Размер точек",
        desc: "Общий масштаб кругов и точечных маркеров в debug-отрисовке.",
    },
    show_axes: {
        name: "show_axes",
        label: "Мировая разметка",
        desc: "Master-флаг D для мировой координатной сетки и цветных осей X, Y, Z.",
    },
    show_grid: {
        name: "show_grid",
        label: "Мировая сетка",
        desc: "Канал легенды, который независимо показывает мировую координатную сетку.",
    },
    show_axis_lines: {
        name: "show_axis_lines",
        label: "Мировые оси",
        desc: "Канал легенды, который независимо показывает цветные оси X, Y, Z.",
    },
    axes_size: {
        name: "axes_size",
        label: "Размер разметки",
        desc: "Определяет общий размер мировой сетки и длину координатных осей.",
    },
};

export const BASE_RENDER_QUALITY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Качество рендера",
        desc: "Рабочее разрешение складывается из DPR и масштаба холста. Автоматический режим берёт DPR устройства с ограничением; ручной использует заданное значение. Нижние строки показывают фактический результат.",
    },
];

export const BASE_RENDER_QUALITY_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    pixelRatioMode: {
        name: "pixelRatioMode",
        label: "Режим плотности",
        desc: "Выбирает автоматический DPR устройства или вручную заданную плотность пикселей.",
    },
    maxPixelRatio: {
        name: "maxPixelRatio",
        label: "Предел авто-DPR",
        desc: "Верхняя граница DPR в автоматическом режиме. Ограничивает нагрузку на GPU на экранах высокой плотности.",
    },
    pixelRatio: {
        name: "pixelRatio",
        label: "Ручной DPR",
        desc: "Плотность пикселей, используемая только в ручном режиме.",
    },
    scaleResolution: {
        name: "scaleResolution",
        label: "Масштаб холста",
        desc: "Дополнительный множитель внутреннего разрешения canvas после применения DPR.",
    },
    devicePixelRatio: {
        name: "devicePixelRatio",
        label: "DPR устройства",
        desc: "Плотность пикселей, которую сообщает браузеру текущее устройство или монитор.",
    },
    effectivePixelRatio: {
        name: "effectivePixelRatio",
        label: "Рабочий DPR",
        desc: "Фактический DPR после выбора режима и применения автоматического ограничения.",
    },
    canvasScale: {
        name: "canvasScale",
        label: "Рабочий масштаб",
        desc: "Фактический множитель внутреннего разрешения холста.",
    },
    renderWidth: {
        name: "renderWidth",
        label: "Ширина рендера",
        desc: "Текущая ширина внутреннего render target в пикселях.",
    },
    renderHeight: {
        name: "renderHeight",
        label: "Высота рендера",
        desc: "Текущая высота внутреннего render target в пикселях.",
    },
};

export const BASE_ASSET_PRELOAD_INFO: ConfigDescriptionItem[] = [
    {
        name: "Фоновая загрузка",
        desc: "После запуска сцены может заранее загружать тяжёлые категории ресурсов. Это уменьшает задержки при первом появлении объектов, но увеличивает стартовую нагрузку на сеть и память.",
    },
];

export const BASE_ASSET_PRELOAD_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Фоновая загрузка",
        desc: "Главный переключатель предварительной загрузки ресурсов после запуска проекта.",
    },
    mobile: {
        name: "mobile",
        label: "На мобильных",
        desc: "Разрешает фоновую загрузку на мобильных устройствах, где память и сеть обычно ограничены сильнее.",
    },
    characters: {
        name: "characters",
        label: "Персонажи",
        desc: "Предварительно загружает модели, материалы и текстуры игровых персонажей.",
    },
    creatures: {
        name: "creatures",
        label: "Существа",
        desc: "Предварительно загружает ресурсы дополнительных живых существ сцены.",
    },
    trees: {
        name: "trees",
        label: "Деревья",
        desc: "Предварительно загружает модели и материалы деревьев и связанной растительности.",
    },
};

export const BASE_DEVELOPMENT_CAMERA_INFO: ConfigDescriptionItem[] = [
    {
        name: "Камера разработки",
        desc: "Свободная камера сохраняет положение и может переноситься вместе с главным персонажем. В приложениях с actor capability клавиши ` / ~ / [ / ] / ' переключают управление Camera / Character без смены ракурса.",
    },
];

export const BASE_DEVELOPMENT_CAMERA_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Камера разработки",
        desc: "Переключает игровую камеру в свободный режим разработки.",
    },
    followActor: {
        name: "followActor",
        label: "Следовать за героем",
        desc: "Переносит свободную камеру вместе с главным персонажем, сохраняя выбранный ракурс.",
    },
    captureInput: {
        name: "captureInput",
        label: "Управлять камерой",
        desc: "Передаёт клавиатуру и указатель свободной камере вместо игрового управления.",
    },
    speed: {
        name: "speed",
        label: "Скорость движения",
        desc: "Базовая скорость перемещения свободной камеры клавишами.",
    },
    boost: {
        name: "boost",
        label: "Ускорение Shift",
        desc: "Множитель скорости WASD и wheel zoom при удержании Shift, пока ввод принадлежит Development Camera.",
    },
    focusOnEnable: {
        name: "focusOnEnable",
        label: "Фокус при включении",
        desc: "При включении сразу направляет камеру на главного персонажа.",
    },
    verticalAxis: {
        name: "verticalAxis",
        label: "Вертикальная ось",
        desc: "Выбирает ось подъёма и снижения: мировую, ось камеры или ось персонажа.",
    },
};

export const BASE_HAND_TRACKING_INFO: ConfigDescriptionItem[] = [
    {
        name: "Quick start",
        label: "Быстрый запуск",
        desc: "MediaPipe локально определяет 21 точку кисти. В заголовке группы Enable запускает камеру, D включает отладочное наложение, а Управление рукой отдельно разрешает отправку осей в игру.",
        bullets: [
            "Для первой проверки оставьте «Требовать сохранённый жест» выключенным, покажите открытую ладонь и удерживайте её спокойно 0,22 секунды.",
            "Зафиксированная позиция становится центром: перемещение ладони управляет движением, наклон плоскости ладони — камерой.",
            "D работает как dry-run: показывает точки, neutral, оси и вектор камеры, даже когда команды в игру выключены.",
            "Камера всегда выключается после перезагрузки; выбранный режим джойстика теперь сохраняется и ждёт следующего ручного запуска Tracking.",
        ],
    },
];

export const BASE_HAND_TRACKING_VISION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Vision source",
        label: "Распознавание",
        desc: "Параметры webcam и HandLandmarker. Высокие confidence-пороги могут полностью скрыть руку; локальный ↺ возвращает безопасные исходные значения.",
        bullets: [
            "Одна рука дешевле двух и достаточно для управления.",
            "Зеркало меняет video и экранные landmarks согласованно.",
            "Тяжёлые настройки применяются один раз после отпускания слайдера.",
        ],
    },
];

export const BASE_HAND_TRACKING_OVERLAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "Debug overlay",
        label: "Отладочное отображение",
        desc: "Screen-space слой поверх общего Base renderer. D в заголовке Hand Tracking включает слой независимо от публикации joystick-команд.",
        bullets: [
            "Жёлтый — ожидание/активация, голубой — симуляция, зелёный — управление передаётся в игру, фиолетовая стрелка — фактический yaw/pitch камеры.",
            "Preview расположен слева сверху, чтобы его не закрывала Tweakpane справа.",
            "«Показать видео» можно выключить: точки, скелет и оси останутся видимыми.",
        ],
    },
];

export const BASE_HAND_TRACKING_POSE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Pose snapshot",
        label: "Сохранённый жест",
        desc: "Необязательный пользовательский жест. Нажмите «Сохранить жест», держите выбранную форму пальцев примерно 0,45 секунды, затем включите требование жеста.",
        bullets: [
            "Если шаблона нет, включённое требование жеста не позволит джойстику активироваться — подсказка покажет причину.",
            "«Новый центр» заново фиксирует текущие положение и наклон ладони без перезаписи формы пальцев.",
            "Локальный ↺ удаляет шаблон и возвращает capture/gate к исходным значениям.",
        ],
    },
];

export const BASE_HAND_TRACKING_JOYSTICK_INFO: ConfigDescriptionItem[] = [
    {
        name: "Joystick mapping",
        label: "Настройка джойстика",
        desc: "Центр ладони создаёт moveX/moveZ, а нормаль ладони — look yaw/pitch. Источник зарегистрирован в AppInputRouter как base-hand-tracking с priority 40.",
        bullets: [
            "Ладонь влево/вправо — strafe; выше/ниже neutral — вперёд/назад.",
            "Наклон плоскости ладони влево/вправо и вверх/вниз вращает камеру.",
            "После изменения mapping neutral сбрасывается: снова спокойно удерживайте руку 0,22 секунды. ↺ возвращает рекомендуемый preset.",
            "Прямые команды подъёма/пике пока не назначены: этот Base-source публикует только движение и обзор.",
        ],
    },
];

export const BASE_HAND_TRACKING_DIAGNOSTICS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Runtime diagnostics",
        label: "Диагностика",
        desc: "Живые статусы камеры, распознавания, pose gate и выходных осей. Поле «Подсказка» объясняет следующий шаг и причину отсутствия управления.",
    },
];

export const BASE_HAND_TRACKING_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    trackingEnabled: { name: "trackingEnabled", label: "Распознавание рук", desc: "Запускает или останавливает webcam и распознавание кисти на текущую browser-сессию." },
    debugOverlayEnabled: { name: "debugOverlayEnabled", label: "Отладочное отображение", desc: "Показывает video, landmarks, кости и управляющие векторы поверх активного renderer." },
    joystickEnabled: { name: "joystickEnabled", label: "Управление рукой", desc: "Разрешает hand-source публиковать движение и обзор через общий input router. При выключении D продолжает dry-run без команд игре." },
    requirePose: { name: "requirePose", label: "Требовать сохранённый жест", desc: "Требует совпадения с сохранённой формой пальцев. Если выключено, для быстрой проверки подходит любая уверенно найденная рука." },
    preferredHand: { name: "preferredHand", label: "Управляющая рука", desc: "Выбирает управляющую руку при одновременном распознавании двух кистей." },
    maxHands: { name: "maxHands", label: "Количество рук", desc: "Максимум распознаваемых кистей. Одна рука дешевле; две полезны для debug и будущей двухручной схемы." },
    inferenceHz: { name: "inferenceHz", label: "Частота распознавания", desc: "Максимальная частота распознавания. Render loop и inference не создают очередь кадров." },
    minHandDetectionConfidence: { name: "minHandDetectionConfidence", label: "Порог обнаружения", desc: "Минимальная уверенность первичного обнаружения ладони." },
    minHandPresenceConfidence: { name: "minHandPresenceConfidence", label: "Порог присутствия", desc: "Минимальная уверенность присутствия кисти между последовательными кадрами." },
    minTrackingConfidence: { name: "minTrackingConfidence", label: "Порог tracking", desc: "Минимальная уверенность landmark tracking до повторного полного обнаружения." },
    mirror: { name: "mirror", label: "Зеркало", desc: "Зеркалит video и экранные landmarks согласованно для естественного webcam-управления." },
    facingMode: { name: "facingMode", label: "Выбор камеры", desc: "Предпочтительная фронтальная или внешняя камера, если device id не задан." },
    cameraWidth: { name: "cameraWidth", label: "Ширина камеры", desc: "Желаемая ширина webcam-потока; браузер может выбрать ближайший поддерживаемый режим." },
    cameraHeight: { name: "cameraHeight", label: "Высота камеры", desc: "Желаемая высота webcam-потока." },
    cameraFrameRate: { name: "cameraFrameRate", label: "Частота камеры", desc: "Желаемая частота кадров webcam независимо от inference Hz." },
    showVideo: { name: "showVideo", label: "Показать видео", desc: "Показывает полупрозрачный webcam-кадр под landmarks." },
    showLandmarks: { name: "showLandmarks", label: "Показать точки", desc: "Показывает 21 landmark-точку каждой найденной кисти." },
    showSkeleton: { name: "showSkeleton", label: "Показать скелет", desc: "Рисует связи между 21 landmark кисти." },
    showLandmarkIds: { name: "showLandmarkIds", label: "Показать номера точек", desc: "Подписывает точки индексами MediaPipe для настройки жестов." },
    showVectors: { name: "showVectors", label: "Показать векторы", desc: "Показывает направления пальцев, движение и фактический вектор поворота камеры." },
    showDiagnostics: { name: "showDiagnostics", label: "Показать диагностику", desc: "Показывает статус, latency, частоту inference, match и выходные оси joystick." },
    viewMode: { name: "viewMode", label: "Режим отображения", desc: "Full растягивает координаты webcam на render viewport; Preview оставляет компактную панель." },
    fit: { name: "fit", label: "Вписывание видео", desc: "Contain сохраняет весь webcam-кадр, Cover заполняет viewport с обрезкой." },
    videoOpacity: { name: "videoOpacity", label: "Прозрачность видео", desc: "Прозрачность webcam-изображения под точками." },
    previewWidth: { name: "previewWidth", label: "Ширина preview", desc: "Ширина компактного Preview в CSS-пикселях." },
    minFrames: { name: "minFrames", label: "Кадры для записи", desc: "Минимальное количество стабильных landmark-наборов для pose snapshot." },
    minDurationMs: { name: "minDurationMs", label: "Минимум записи", desc: "Минимальная длительность стабильной записи pose snapshot." },
    maxDurationMs: { name: "maxDurationMs", label: "Таймаут записи", desc: "Время, после которого нестабильный snapshot завершается ошибкой." },
    maxMeanDeviation: { name: "maxMeanDeviation", label: "Допустимый шум", desc: "Максимальный средний разброс нормализованной формы пальцев при записи." },
    enterScore: { name: "enterScore", label: "Порог активации", desc: "Порог совпадения для начала активации сохранённой позиции." },
    exitScore: { name: "exitScore", label: "Порог удержания", desc: "Более мягкий порог удержания уже активной позиции." },
    dwellMs: { name: "dwellMs", label: "Время активации", desc: "Сколько миллисекунд жест должен быть стабилен перед включением joystick." },
    lossGraceMs: { name: "lossGraceMs", label: "Допуск потери", desc: "Короткое окно возврата жеста; управляющие оси при потере всё равно сразу обнуляются." },
    moveRangeX: { name: "moveRangeX", label: "Диапазон движения X", desc: "Экранное смещение ладони от neutral до полного strafe." },
    moveRangeY: { name: "moveRangeY", label: "Диапазон движения Y", desc: "Экранное смещение ладони от neutral до полного движения вперёд/назад." },
    moveDeadzone: { name: "moveDeadzone", label: "Мёртвая зона движения", desc: "Радиальная мёртвая зона вокруг neutral позиции." },
    moveExponent: { name: "moveExponent", label: "Кривая движения", desc: "Степень response-кривой movement joystick." },
    moveResponse: { name: "moveResponse", label: "Сглаживание движения", desc: "Скорость сглаживания выходных осей движения." },
    lookYawRangeRadians: { name: "lookYawRangeRadians", label: "Диапазон yaw", desc: "Наклон ладони до максимальной скорости горизонтального обзора, в радианах." },
    lookPitchRangeRadians: { name: "lookPitchRangeRadians", label: "Диапазон pitch", desc: "Наклон ладони до максимальной скорости вертикального обзора, в радианах." },
    lookDeadzone: { name: "lookDeadzone", label: "Мёртвая зона камеры", desc: "Мёртвая зона наклона ладони вокруг neutral ориентации." },
    lookExponent: { name: "lookExponent", label: "Кривая камеры", desc: "Степень response-кривой camera look." },
    lookResponse: { name: "lookResponse", label: "Сглаживание камеры", desc: "Скорость сглаживания camera look." },
    maxYawRate: { name: "maxYawRate", label: "Скорость yaw", desc: "Максимальная скорость поворота камеры по yaw, радиан в секунду." },
    maxPitchRate: { name: "maxPitchRate", label: "Скорость pitch", desc: "Максимальная скорость поворота камеры по pitch, радиан в секунду." },
    invertMoveX: { name: "invertMoveX", label: "Инвертировать движение X", desc: "Меняет местами движение ладони влево и вправо." },
    invertMoveZ: { name: "invertMoveZ", label: "Инвертировать движение Z", desc: "Меняет местами движение вперёд и назад." },
    invertLookYaw: { name: "invertLookYaw", label: "Инвертировать yaw", desc: "Инвертирует горизонтальное вращение камеры." },
    invertLookPitch: { name: "invertLookPitch", label: "Инвертировать pitch", desc: "Инвертирует вертикальное вращение камеры." },
};

export const BASE_TOUCH_CONTROLS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Сенсорное управление",
        desc: "Общий touch-интерфейс игр и интерактивных лабораторий. В режиме Полёт первый палец управляет движением, в режиме Камера — обзором; второй палец получает оставшуюся роль. Действия остаются видимыми, а режим меняется правой закладкой.",
    },
];

export const BASE_TOUCH_CONTROLS_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    deviceMode: {
        name: "deviceMode",
        label: "Устройство",
        desc: "Auto включает touch-интерфейс только при coarse pointer или доступных touch points. Desktop всегда скрывает его, Touch всегда показывает; размер окна не влияет.",
    },
    mode: {
        name: "mode",
        label: "Первое касание",
        desc: "Полёт назначает первому свободному пальцу движение, Камера — обзор. Второй свободный палец управляет оставшейся системой.",
    },
    joystickSize: {
        name: "joystickSize",
        label: "Размер джойстиков",
        desc: "Диаметр обоих плавающих джойстиков в CSS-пикселях. Центр остаётся точно в точке первого или второго касания.",
    },
    actionButtonSize: {
        name: "actionButtonSize",
        label: "Размер кнопок",
        desc: "Диаметр главной action-кнопки. Takeoff, Dive, Boost и будущие slots масштабируются от этого значения.",
    },
};

export const BASE_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "Base runtime",
        label: "Базовые настройки",
        fieldHelp: false,
        desc: "Общий framework-раздел проекта: камера и фон, сенсорное управление, debug-отрисовка, качество рендера, загрузка, переходы, Dev Reload и инструменты. Эти группы создаёт BaseApp один раз и проекты их не дублируют.",
        bullets: [
            "Все камерные контролы — проекция, Reset 00, Focus/Reset actor, скорость и boost — живут в одной папке Development Camera.",
            "Вложенные группы имеют собственные Info и локальные Reset там, где существует отдельная сохраняемая конфигурация.",
        ],
    },
];

export const BASE_ROOT_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    hasOrthographicCamera: {
        name: "hasOrthographicCamera",
        label: "Проекция камеры",
        desc: "Переключает базовую камеру между ортографической и перспективной проекцией и сразу обновляет размер viewport.",
    },
    backColor: {
        name: "backColor",
        label: "Цвет фона",
        desc: "Задаёт цвет фона Three.js Scene. Это не цвет loader-overlay и не постпроцессинг.",
    },
};

export const BASE_LOADER_INFO: ConfigDescriptionItem[] = [
    {
        name: "Loader phases",
        label: "Фазы загрузки",
        fieldHelp: false,
        desc: "Critical-фаза удерживает центральный loader только для ресурсов, без которых нельзя дать первый управляемый кадр. Background-фаза оставляет компактный индикатор и не блокирует canvas или input.",
        bullets: [
            "Alpha управляет прозрачностью backdrop loader-а, а не прозрачностью canvas или сцены.",
            "Minimum visible задаёт минимальное время видимости loader-а и не задерживает готовность самой сцены.",
            "Loader Fade duration управляет только появлением и скрытием loader/CSS-overlay. Это не финальный handoff перехода между snapshot B и live B.",
            "Fade easing остаётся общей CSS-кривой loader-а, Fade fallback и handoff; отдельную художественную кривую эффекта можно выделить позже.",
            "Auto выбирает Development или Release по ранней release policy; два явных профиля позволяют принудительно тестировать соответствующее представление.",
        ],
    },
];

export const BASE_LOADER_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    profile: {
        name: "profile",
        label: "Профиль представления",
        desc: "Auto читает release policy страницы; Development и Release принудительно включают соответствующие alpha и minimum visible для проверки интерфейса.",
    },
    criticalBackdropOpacity: {
        name: "criticalBackdropOpacity",
        label: "Critical alpha · Development",
        desc: "Прозрачность backdrop критичной фазы в development. Ноль оставляет рабочий canvas полностью видимым.",
    },
    releaseCriticalBackdropOpacity: {
        name: "releaseCriticalBackdropOpacity",
        label: "Critical alpha · Release",
        desc: "Прозрачность backdrop критичной фазы в release, пока не готов обязательный набор ресурсов.",
    },
    backgroundBackdropOpacity: {
        name: "backgroundBackdropOpacity",
        label: "Background alpha",
        desc: "Прозрачность фона компактного индикатора во время некритичной фоновой загрузки; input остаётся доступным.",
    },
    criticalMinimumVisibleMs: {
        name: "criticalMinimumVisibleMs",
        label: "Critical minimum · Development",
        desc: "Минимальное время показа critical-loader в development, в миллисекундах. Не задерживает запуск render loop.",
    },
    releaseCriticalMinimumVisibleMs: {
        name: "releaseCriticalMinimumVisibleMs",
        label: "Critical minimum · Release",
        desc: "Минимальное время показа critical-loader в release, чтобы переход не выглядел случайной короткой вспышкой.",
    },
    fadeDurationMs: {
        name: "fadeDurationMs",
        label: "Длительность Loader Fade",
        desc: "Время CSS Fade самого loader-overlay. Не задаёт outbound, inbound или финальный handoff SITE-перехода.",
    },
    fadeEasing: {
        name: "fadeEasing",
        label: "Общая CSS-кривая Fade",
        desc: "Валидная CSS timing-function для loader-overlay, Fade fallback и handoff, например cubic-bezier(...), ease или linear.",
    },
};

export const BASE_PROJECT_TRANSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Project transition",
        label: "Переход между проектами",
        fieldHelp: false,
        desc: "Launcher удерживает snapshot последнего кадра старого проекта, создаёт новую сцену под ним и затем раскрывает новый кадр выбранным переходом.",
        bullets: [
            "Fade является рабочим и обязательным fallback.",
            "Встроенный Wind dissolve выполняет outbound A→cover и inbound cover→B; подготовка B идёт параллельно outbound.",
            "При потере WebGL context или ошибке shader launcher автоматически применяет Fade.",
        ],
    },
];

export const BASE_PROJECT_TRANSITION_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Переход между проектами",
        desc: "Глобально включает заставку при смене или перезапуске проекта launcher. Настройка относится ко всему сайту, а не к активной сцене.",
    },
    mode: {
        name: "mode",
        label: "Эффект перехода",
        desc: "Выбирает обычный Fade или встроенный Wind dissolve для outbound/inbound с безопасным возвратом к Fade.",
    },
    fadeDurationMs: {
        name: "fadeDurationMs",
        label: "Длительность Fade",
        desc: "Время раскрытия нового проекта и общего fade loader-а, в миллисекундах.",
    },
    fadeEasing: {
        name: "fadeEasing",
        label: "CSS-кривая Fade",
        desc: "Валидная CSS timing-function для Fade, например cubic-bezier(...), ease или linear.",
    },
    minimumCoverMs: {
        name: "minimumCoverMs",
        label: "Минимальное перекрытие",
        desc: "Минимальное время удержания snapshot поверх новой сцены. Помогает избежать короткой вспышки, но не задерживает её подготовку.",
    },
    snapshotScale: {
        name: "snapshotScale",
        label: "Масштаб snapshot",
        desc: "Уменьшает внутреннее разрешение снимка старой сцены. Низкое значение снижает GPU readback и вероятность фриза при переходе.",
    },
    maxDpr: {
        name: "maxDpr",
        label: "Предел DPR snapshot",
        desc: "Ограничивает плотность пикселей переходного снимка независимо от DPR игрового renderer.",
    },
};

export const BASE_SITE_TRANSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "SITE transition timing",
        label: "Тайминг смены проекта",
        fieldHelp: false,
        desc: "Outbound кадра A начинается одновременно с подготовкой проекта B. После завершения outbound полностью закрытый cover удерживается не меньше minimumCoverMs и, если нужно, дольше — до стабильного кадра B. Затем идут inbound и короткий handoff от точного snapshot B к live B.",
        bullets: [
            "Реальная загрузка и Preview load перекрываются с outbound, поэтому их времена не складываются последовательно.",
            "minimumCoverMs отсчитывается после завершения outbound и гарантирует минимальную полностью закрытую фазу; ожидание B может продлить её.",
            "Phase, route и last real показывают текущую фазу, направление source→target и фактический тайминг последней реальной смены проекта.",
            "Эти параметры принадлежат SITE launcher, переживают смену сцены и не входят в Project JSON.",
        ],
    },
];

export const BASE_SITE_TRANSITION_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    outboundMs: {
        name: "outboundMs",
        label: "Уход кадра A",
        desc: "Длительность outbound-фазы от полностью видимого snapshot A до полностью закрытого cover. Фаза стартует параллельно с загрузкой проекта B.",
    },
    minimumCoverMs: {
        name: "minimumCoverMs",
        label: "Минимум полного cover",
        desc: "Минимальное время полностью закрытого cover после outbound. Если стабильный B ещё не готов, hold продолжается до его готовности.",
    },
    inboundMs: {
        name: "inboundMs",
        label: "Проявление кадра B",
        desc: "Длительность inbound-фазы, которая начинается только после минимального cover и готовности стабильного snapshot B.",
    },
    handoffFadeMs: {
        name: "handoffFadeMs",
        label: "Передача в live B",
        desc: "Длительность финального Fade от точного snapshot B к уже готовой live-сцене B. Это не CSS Fade loader-а.",
    },
    phase: {
        name: "phase",
        label: "Текущая фаза",
        desc: "Текущая runtime-фаза реального или preview-перехода: capture, outbound, hold, inbound, handoff либо idle/error.",
    },
    route: {
        name: "route",
        label: "Маршрут проектов",
        desc: "Направление текущей или последней смены проекта в формате source → target; START обозначает холодный старт без кадра A.",
    },
    lastTiming: {
        name: "lastTiming",
        label: "Последний реальный тайминг",
        desc: "Сводка последней реальной смены: настроенные outbound/minimum cover и измеренные load, inbound, handoff и total.",
    },
};

export const LAUNCHER_RUNTIME_SITE_ACCENT = "#55d6ff";

export const BASE_LAUNCHER_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "Launcher Runtime · SITE",
        label: "Общий runtime сайта",
        fieldHelp: false,
        desc: "Глобальный владелец загрузки, переходов и перезапуска активного project bundle. Голубой SITE-акцент означает, что изменения действуют для всего launcher и не сохраняются в JSON текущего проекта.",
        bullets: [
            "SITE LIVE относится к оболочке, которую наблюдает dev:site.",
            "JS BUNDLE означает готовый файл сцены: его исходники не входят в watcher оболочки и собираются отдельно через Dev Control.",
            "Apply automatically применяет уже собранную новую ревизию; это не автоматическая сборка исходников.",
        ],
    },
];

export const BASE_LAUNCHER_RUNTIME_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    shellSource: {
        name: "shellSource",
        label: "Источник оболочки",
        desc: "SITE LIVE означает, что оболочка launcher подключена к dev:site и наблюдается его webpack watcher.",
    },
    projectSource: {
        name: "projectSource",
        label: "Источник сцены",
        desc: "JS BUNDLE — заранее собранный файл; JS NEW — обнаружена новая ревизия; JS ERROR — последняя проверка или применение завершились ошибкой.",
    },
    activeProject: {
        name: "activeProject",
        label: "Активный проект",
        desc: "Проект, bundle которого сейчас выполняется внутри общей оболочки launcher.",
    },
    revision: {
        name: "revision",
        label: "Ревизия bundle",
        desc: "Короткая сигнатура загруженного JS-файла. После ручной сборки Check bundle сравнивает её с новой ревизией.",
    },
    applyMode: {
        name: "applyMode",
        label: "Применение новой сборки",
        desc: "Apply automatically перезапускает активную сцену после обнаружения готовой ревизии; Hold new build оставляет её ожидающей ручного действия. Ни один режим не запускает webpack-сборку.",
    },
    runtimeState: {
        name: "runtimeState",
        label: "Состояние relauncher",
        desc: "Текущий этап проверки bundle, подготовки перехода или перезапуска активной сцены.",
    },
};

export const BASE_LAUNCHER_RELAUNCHER_INFO: ConfigDescriptionItem[] = [
    {
        name: "Scene relauncher",
        label: "Перезапуск активной сцены",
        fieldHelp: false,
        desc: "Проверяет ревизию заранее собранного JS bundle и пересоздаёт только активный проект под общей заставкой, не перезапуская dev:site.",
        bullets: [
            "Check bundle только проверяет файл и не запускает webpack.",
            "Relaunch active принудительно перечитывает активный bundle и пересоздаёт сцену.",
            "Preview transition проверяет внешний вид заставки без смены проекта и без сборки.",
        ],
    },
];

export const BASE_PRESET_TRANSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Preset transition",
        label: "Переход между сохранениями",
        fieldHelp: false,
        desc: "Меняет Project Save внутри уже запущенной сцены без перезагрузки страницы. Перед началом строится полный coverage report; неподдерживаемое поле отклоняет весь вариант до любой runtime-мутации.",
        bullets: [
            "Continuous числа и цвета смешиваются по общей Bezier-кривой.",
            "Boolean/enum переключаются один раз на discreteSwitchAt.",
            "Resolution/count/topology переключаются один раз на rebuildSwitchAt и никогда не интерполируются.",
            "Storage записывается одной транзакцией только после успешного commit.",
        ],
    },
];

export const BASE_PRESET_TRANSITION_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    loadMode: {
        name: "loadMode",
        label: "Режим загрузки варианта",
        desc: "Auto применяет вариант только при полном live coverage; Live задаёт тот же строгий no-reload контракт явно. При неполном coverage оба режима отказывают без частичной сцены.",
    },
    durationMs: {
        name: "durationMs",
        label: "Длительность перехода",
        desc: "Полное время live-смешивания в миллисекундах. Ноль применяет вариант атомарно в текущем frame.",
    },
    discreteSwitchAt: {
        name: "discreteSwitchAt",
        label: "Момент on/off и enum",
        desc: "Нормализованный момент 0..1, когда boolean, string и enum один раз принимают target-значение.",
    },
    rebuildSwitchAt: {
        name: "rebuildSwitchAt",
        label: "Момент тяжёлого commit",
        desc: "Нормализованный момент 0..1 для count, resolution, topology и других полей, требующих rebuild.",
    },
    guiRefreshHz: {
        name: "guiRefreshHz",
        label: "Частота обновления TP-меню",
        desc: "Ограничивает refresh GUI во время перехода. Ноль обновляет TP-меню только после завершения.",
    },
    retargetPolicy: {
        name: "retargetPolicy",
        label: "Новый вариант во время перехода",
        desc: "From current начинает новый переход из текущего смешанного состояния; Rollback сначала возвращает исходный вариант.",
    },
    manualEditPolicy: {
        name: "manualEditPolicy",
        label: "Ручная правка во время перехода",
        desc: "Accept current отменяет переход и принимает текущую сцену как рабочую; Rollback восстанавливает исходный runtime snapshot.",
    },
};

export const BASE_WIND_DISSOLVE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Wind dissolve",
        label: "Ветровое растекание кадра",
        fieldHelp: false,
        desc: "Встроенный SITE-owned WebGL shader растекает старый snapshot и проявляет новый тем же полем шума. Активные игровые renderer-ы на это время стоят на паузе.",
        bullets: [
            "Один fullscreen quad используется и для Preview Studio, и для реальной смены проекта.",
            "Финальный shader-кадр точно совпадает с snapshot B, затем SITE handoff возвращает live canvas.",
            "В SITE длительности outbound/inbound задаёт Timing; lifetimeMs остаётся compatibility-настройкой standalone runtime.",
        ],
    },
];

export const BASE_WIND_DISSOLVE_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Включить shader",
        desc: "Включает встроенный Wind dissolve. При невозможности создать WebGL overlay автоматически используется Fade.",
    },
    speed: {
        name: "speed",
        label: "Скорость растворения",
        desc: "Множитель скорости движения шумового поля внутри общей длительности эффекта.",
    },
    directionDeg: {
        name: "directionDeg",
        label: "Направление ветра",
        desc: "Направление растекания пикселей в градусах от горизонтали.",
    },
    noiseScale: {
        name: "noiseScale",
        label: "Масштаб пятен",
        desc: "Частота шумового поля: меньше — крупные пятна краски, больше — более мелкая структура.",
    },
    turbulence: {
        name: "turbulence",
        label: "Турбулентность",
        desc: "Смешивает прямой фронт ветра с органическим многомасштабным шумом.",
    },
    smear: {
        name: "smear",
        label: "Растягивание",
        desc: "Сдвиг пикселей вдоль ветра во время растворения и обратного проявления.",
    },
    edgeSoftness: {
        name: "edgeSoftness",
        label: "Мягкость края",
        desc: "Ширина мягкой световой границы между старой и новой краской.",
    },
    color: {
        name: "color",
        label: "Световой цвет",
        desc: "Цвет светового края фронта растекания.",
    },
    lifetimeMs: {
        name: "lifetimeMs",
        label: "Standalone lifetime",
        desc: "Compatibility-длительность shader-фазы standalone runtime. В SITE launcher активные outbound/inbound задаются отдельным Timing и это поле не показывается.",
    },
};

export const BASE_TRANSITION_PREVIEW_INFO: ConfigDescriptionItem[] = [
    {
        name: "Preview Studio",
        label: "Сессионный стенд перехода",
        fieldHelp: false,
        desc: "Позволяет проверять фазовый тайминг без сборки: outbound начинается сразу и идёт параллельно с имитацией готовности B, затем выполняются inbound и handoff.",
        bullets: [
            "Snapshot A/B живут только в памяти текущей вкладки и не записываются в localStorage или проект.",
            "Fast, Normal и Slow имитируют готовность B через 1, 3 и 5 секунд; это время перекрывается с outbound.",
            "Timeline явно показывает минимальный полностью закрытый hold: out ∥ load → hold ≥ minimum cover → in → handoff.",
            "Stop preview всегда снимает pause-lease и возвращает live render.",
        ],
    },
];

export const BASE_TRANSITION_PREVIEW_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    loadPreset: {
        name: "loadPreset",
        label: "Готовность B в Preview",
        desc: "Имитирует время до готовности B: Fast 1 s, Normal 3 s, Slow 5 s или Custom. Outbound запускается одновременно и не ждёт эту задержку.",
    },
    simulatedLoadMs: {
        name: "simulatedLoadMs",
        label: "Preview load",
        desc: "Собственное время до готовности B в preview, в миллисекундах. Оно идёт параллельно с outbound и влияет только на возможный hold.",
    },
    pauseScene: {
        name: "pauseScene",
        label: "Пауза live-сцены",
        desc: "Удерживает BaseApp render loop на паузе на всём протяжении preview. Snapshot остаётся стабильным и не расходует GPU на скрытый мир.",
    },
    autoReplay: {
        name: "autoReplay",
        label: "Автоповтор настройки",
        desc: "После изменения параметров dissolve повторяет сохранённый preview с небольшой защитной задержкой.",
    },
    state: {
        name: "state",
        label: "Состояние стенда",
        desc: "Текущий этап захвата, проигрывания или готовности сохранённой пары.",
    },
    adapterStatus: {
        name: "adapterStatus",
        label: "Состояние shader",
        desc: "READY означает встроенный WebGL shader; FALLBACK означает, что текущий запуск безопасно перешёл на Fade.",
    },
    source: {
        name: "source",
        label: "Кадр A",
        desc: "Название проекта, стабильный кадр которого сохранён как начало перехода.",
    },
    target: {
        name: "target",
        label: "Кадр B",
        desc: "Название проекта, стабильный кадр которого сохранён как конец перехода.",
    },
    timeline: {
        name: "timeline",
        label: "Расчётный тайминг",
        desc: "План перекрывающихся фаз: out ∥ preview load → возможный hold → in → handoff.",
    },
    lastTiming: {
        name: "lastTiming",
        label: "Фактический запуск",
        desc: "Фактическая общая длительность последнего preview; разбивка настроенных фаз остаётся в строке timeline.",
    },
    error: {
        name: "error",
        label: "Ошибка или fallback",
        desc: "Последняя причина отказа shader или ошибка preview. Значение не сохраняется и очищается следующим успешным запуском.",
    },
};

export const BASE_DEV_RELOAD_INFO: ConfigDescriptionItem[] = [
    {
        name: "Dev Reload",
        label: "Перезагрузка разработки",
        fieldHelp: false,
        desc: "Управляет только перезагрузкой текущей вкладки после успешной webpack-сборки. Watcher и компиляция продолжают работать в обоих режимах.",
        bullets: [
            "AUTO перезагружает вкладку после наблюдаемой успешной сборки.",
            "LOCKED оставляет страницу работающей и показывает NEW BUILD; режим хранится только в sessionStorage этой вкладки.",
            "Ошибочная сборка никогда не перезагружает страницу. Reload now применяет готовую сборку вручную.",
        ],
    },
];

export const BASE_DEV_RELOAD_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    build: {
        name: "build",
        label: "Состояние сборки",
        desc: "Текущее состояние соединения и последней webpack-сборки: CONNECTING, BUILDING, READY, NEW BUILD или ERROR.",
    },
};

export const BASE_TOOLS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Tools",
        label: "Инструменты проекта",
        fieldHelp: false,
        desc: "Общие диагностические и служебные действия BaseApp. Они не создают второй project config и не запускают dev-server.",
        bullets: [
            "Performance monitor показывает FPS, frame time, память и renderer counters только когда включён.",
            "Copy/Save project JSON работают с текущими сохранёнными настройками активного проекта.",
            "Fullscreen меняет только режим текущей страницы; Delete all Soulmine data требует отдельного подтверждения.",
        ],
    },
];

export const BASE_TOOLS_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    enabled: {
        name: "enabled",
        label: "Монитор производительности",
        desc: "Показывает или скрывает диагностический HUD FPS, frame time, memory и renderer counters.",
    },
    fps: {
        name: "fps",
        label: "Кадры в секунду",
        desc: "Сглаженная оценка частоты кадров по текущему frame time.",
    },
    frameMs: {
        name: "frameMs",
        label: "Время кадра",
        desc: "Сглаженная длительность одного кадра в миллисекундах.",
    },
};

export const PROJECT_SAVES_INFO: ConfigDescriptionItem[] = [
    {
        name: "Project Saves",
        label: "Варианты настроек",
        fieldHelp: false,
        desc: "Показывает JSON-варианты, найденные webpack непосредственно в папке saves активного target. Load применяет изменённые настройки через runtime-owner callbacks без перезагрузки страницы.",
        bullets: [
            "Физические варианты проецируются компактными 01, 02… слева в заголовке Pane; активной отмечается реально загруженная версия, а не только выбранная строка.",
            "Copy current копирует переносимый snapshot без layout Tweakpane и показывает точный путь нового JSON-файла.",
            "Браузер не может молча создать файл внутри src: вставьте JSON по показанному пути и дождитесь обычной успешной пересборки.",
            "Если физических файлов нет, 00 · Code defaults очищает только настройки target и возвращает defaults из кода.",
        ],
    },
];

export const PROJECT_SAVES_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    selected: {
        name: "selected",
        label: "Выбранный вариант",
        desc: "Вариант из локальной папки saves, который будет применён кнопкой Load selected.",
    },
    current: {
        name: "current",
        label: "Загруженный вариант",
        desc: "Последний вариант, применённый в этой вкладке; ручные изменения после загрузки остаются рабочим состоянием.",
    },
};
