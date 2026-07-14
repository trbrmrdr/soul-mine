import type { ConfigDescriptionItem } from "./tweakpane/TweakpaneTools";
import type { ConfigFieldHelpMeta } from "./tweakpane/TweakpaneFieldHelp";

export const BASE_DEBUG_DRAW_INFO: ConfigDescriptionItem[] = [
    {
        name: "Отладочная геометрия",
        desc: "Управляет единым видом вспомогательных линий, векторов и точек проекта. Мировая разметка включает сетку и цветные оси; размер разметки задаёт их общий масштаб.",
    },
];

export const BASE_DEBUG_DRAW_FIELDS: Record<string, ConfigFieldHelpMeta> = {
    line_w: {
        name: "line_w",
        label: "Толщина линий",
        desc: "Общая толщина линий для debug-отрисовки, если конкретная система не задаёт собственное значение.",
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
        desc: "Одновременно показывает или скрывает мировую координатную сетку и цветные оси X, Y, Z.",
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
        desc: "Свободная камера сохраняет положение и может переноситься вместе с главным персонажем. Игровая камера при этом не изменяется и возвращается после выключения режима.",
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
        desc: "Множитель скорости при удержании Shift.",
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

export const BASE_TOUCH_CONTROLS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Сенсорное управление",
        desc: "Общий touch-интерфейс игр и интерактивных лабораторий. В режиме Полёт первый палец управляет движением, в режиме Камера — обзором; второй палец получает оставшуюся роль. Действия остаются видимыми, а режим меняется правой закладкой.",
    },
];

export const BASE_TOUCH_CONTROLS_FIELDS: Record<string, ConfigFieldHelpMeta> = {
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
