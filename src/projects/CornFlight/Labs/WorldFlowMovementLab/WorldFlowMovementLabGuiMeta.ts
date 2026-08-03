import type {
    ConfigDescriptionItem,
    DebugLegendItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { WorldFlowMovementLabDebugConfig } from "./WorldFlowMovementLabConfig";

export const WORLD_FLOW_MOVEMENT_LAB_GUI_ACCENT = "#78cfff";

export const WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS = {
    worldGraph: "#78cfff",
    chunks: "#5d8cff",
    activeRoute: "#62e6a6",
    candidateRoute: "#ffd166",
    frames: "#ff9f68",
    camera: "#d78cff",
} as const;

export const WORLD_FLOW_SESSION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Session",
        label: "Игра и редактор",
        desc: "Runtime-переключатель не сохраняется в Project JSON: Игра скрывает служебную геометрию, Редактор ставит маршрут на паузу и открывает Timeline.",
        fieldHelp: false,
    },
    {
        name: "Play current state",
        label: "Продолжить игру",
        desc: "Возвращает управление текущему герою без сброса позиции, скорости или маршрута.",
        fieldHelp: false,
    },
    {
        name: "Open Space target",
        label: "Цель: космос",
        desc: "Выбирает свободный полёт. Удержите Q, задайте направление и отпустите — Surface мягко перейдёт в Space.",
        fieldHelp: false,
    },
];

export const WORLD_FLOW_WORLD_INFO: ConfigDescriptionItem[] = [
    {
        name: "World",
        label: "Мир и чанки",
        desc: "Детерминированная ограниченная область, в которой один seed создаёт граф планет и активные чанки.",
        fieldHelp: false,
    },
    { name: "seed", desc: "Целочисленный seed воспроизводимой генерации мира." },
    {
        name: "planetCount",
        label: "Количество планет",
        desc: "Число узлов графа мира; нормализация всегда удерживает диапазон 6–12.",
    },
    {
        name: "bounds.x",
        label: "Полуразмер X",
        desc: "Половина доступного размера процедурного мира вдоль мировой оси X.",
    },
    {
        name: "bounds.y",
        label: "Полуразмер Y",
        desc: "Половина вертикального размера мира; ограничивает высоту размещения планет и космических маршрутов.",
    },
    {
        name: "bounds.z",
        label: "Полуразмер Z",
        desc: "Половина доступного размера процедурного мира вдоль мировой оси Z.",
    },
    {
        name: "chunkSize",
        label: "Размер чанка",
        desc: "Сторона пространственного чанка для активации ближайших планет, маршрутов и препятствий.",
    },
    {
        name: "Regenerate world",
        label: "Перегенерировать мир",
        desc: "Повторно строит граф и чанки из текущего нормализованного config без смены лаборатории.",
        fieldHelp: false,
    },
    {
        name: "Cycle target",
        label: "Следующая цель",
        desc: "Переключает доступную целевую планету, не создавая второй gameplay state.",
        fieldHelp: false,
    },
];

export const WORLD_FLOW_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Motion",
        label: "Единое движение",
        desc: "Три режима читают один kinematic state и передают скорость следующему режиму без обнуления.",
        fieldHelp: false,
    },
    {
        name: "surfaceSpeed",
        label: "Скорость по планете",
        desc: "Целевая линейная скорость вдоль касательной поверхности планеты.",
    },
    {
        name: "transferSpeed",
        label: "Скорость перелёта",
        desc: "Целевая скорость на межпланетном committed spline.",
    },
    {
        name: "spaceSpeed",
        label: "Скорость в космосе",
        desc: "Целевая скорость свободного движения по космическому маршруту.",
    },
    {
        name: "steerResponse",
        label: "Отклик управления",
        desc: "Частота мягкого приближения управляющего вектора к новому вводу; больше — быстрее, но жёстче.",
    },
    {
        name: "Scenario actions",
        label: "Editor preview",
        desc: "Кнопки открывают редакторский preview Surface, Transfer или Space; игровой переход выполняется выбором цели и Q.",
        fieldHelp: false,
    },
];

export const WORLD_FLOW_BOOST_INFO: ConfigDescriptionItem[] = [
    {
        name: "Boost",
        label: "Прицел и выпуск",
        desc: "Параметры Q-прицела меняют только будущий хвост пути и сохраняют уже накопленное движение.",
        fieldHelp: false,
    },
    {
        name: "charge",
        label: "Время заряда",
        desc: "Время в секундах до полного boost; меньшее значение даёт более быстрый заряд.",
    },
    {
        name: "aimBend",
        label: "Изгиб прицела",
        desc: "Максимальный вклад управляющего вектора в изгиб candidate route.",
    },
    {
        name: "asteroidOrbitTurns",
        label: "Обороты вокруг астероида",
        desc: "Число поддерживаемых витков вокруг малого гравитационного узла перед выпуском.",
    },
    {
        name: "release",
        label: "Импульс выпуска",
        desc: "Множитель скорости при фиксации candidate route и выходе из boost.",
    },
];

export const WORLD_FLOW_ROUTE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Route",
        label: "Непрерывный путь",
        desc: "Committed prefix остаётся неизменным, а candidate tail морфируется впереди героя без узла на стыке.",
        fieldHelp: false,
    },
    {
        name: "lookAhead",
        label: "Длина прогноза",
        desc: "Дистанция будущего маршрута, доступная генератору и runtime-предпросмотру.",
    },
    {
        name: "protectedDistance",
        label: "Защищённая дистанция",
        desc: "Участок перед героем, который при редактировании не меняет уже принятое направление и скорость.",
    },
    {
        name: "curvature",
        label: "Кривизна",
        desc: "Допустимая сила изгиба Bezier-пути между текущей касательной и выбранной целью.",
    },
];

export const WORLD_FLOW_CAMERA_INFO: ConfigDescriptionItem[] = [
    {
        name: "Camera",
        label: "Камера маршрута",
        desc: "Одна камера плавно продолжает текущую позу и скорость между Surface, Transfer и Space.",
        fieldHelp: false,
    },
    {
        name: "distance",
        label: "Желаемая дистанция",
        desc: "Продольное отставание камеры от героя до применения жёсткого maxHeroRadius.",
    },
    {
        name: "height",
        label: "Высота",
        desc: "Смещение камеры по локальному up маршрута или поверхности.",
    },
    {
        name: "lookAhead",
        label: "Упреждение фокуса",
        desc: "Сдвиг точки фокуса вперёд по активному маршруту.",
    },
    {
        name: "maxHeroRadius",
        label: "Максимальный радиус от героя",
        desc: "Жёсткий предел позиции камеры относительно героя; distance никогда не выводит её за эту сферу.",
    },
    {
        name: "response",
        label: "Отклик камеры",
        desc: "Частота плавного продолжения позиции и фокуса без финального snap при смене режима.",
    },
];

export const WORLD_FLOW_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "Debug",
        label: "Геометрия редактора",
        desc: "Каждый D включает только свой world-space слой; сворачивание Folder не меняет debug config.",
        fieldHelp: false,
    },
    {
        name: "D",
        desc: "Агрегирующая кнопка родителя включает всё поддерево из off и выключает его из mixed/on.",
        fieldHelp: false,
    },
    {
        name: "↺",
        desc: "Возвращает только видимость debug-слоёв к code defaults, не сбрасывая мир или движение.",
        fieldHelp: false,
    },
];

export type WorldFlowMovementLabDebugMeta = {
    key: keyof WorldFlowMovementLabDebugConfig;
    title: string;
    tooltip: string;
    info: ConfigDescriptionItem[];
    legend: readonly DebugLegendItem[];
};

export const WORLD_FLOW_DEBUG_SECTIONS: WorldFlowMovementLabDebugMeta[] = [
    {
        key: "worldGraph",
        title: "World Graph",
        tooltip: "Show planet nodes and graph links",
        info: [{
            name: "worldGraph",
            label: "Граф мира",
            desc: "Узлы планет и доступные связи детерминированного мира.",
        }],
        legend: [{
            id: "world_flow_world_graph",
            label: "World graph",
            description: "Связи и узлы доступных планет.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.worldGraph,
            shape: "line",
        }],
    },
    {
        key: "chunks",
        title: "Chunks",
        tooltip: "Show active chunk bounds",
        info: [{
            name: "chunks",
            label: "Активные чанки",
            desc: "Границы загруженного пространственного окна вокруг героя.",
        }],
        legend: [{
            id: "world_flow_chunks",
            label: "Chunks",
            description: "Объёмы активных чанков.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.chunks,
            shape: "volume",
        }],
    },
    {
        key: "activeRoute",
        title: "Active Route",
        tooltip: "Show committed hero route",
        info: [{
            name: "activeRoute",
            label: "Принятый путь",
            desc: "Committed prefix, по которому сейчас движется герой.",
        }],
        legend: [{
            id: "world_flow_active_route",
            label: "Active route",
            description: "Фактический принятый путь героя.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.activeRoute,
            shape: "line",
        }],
    },
    {
        key: "candidateRoute",
        title: "Candidate Route",
        tooltip: "Show editable route tail",
        info: [{
            name: "candidateRoute",
            label: "Будущий путь",
            desc: "Редактируемый Q-хвост до его фиксации в active route.",
        }],
        legend: [{
            id: "world_flow_candidate_route",
            label: "Candidate route",
            description: "Предпросмотр ещё не принятого пути.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.candidateRoute,
            shape: "line",
        }],
    },
    {
        key: "frames",
        title: "Route Frames",
        tooltip: "Show tangent, up and right frames",
        info: [{
            name: "frames",
            label: "Базисы маршрута",
            desc: "Tangent/up/right в выбранных samples для проверки непрерывности ориентации.",
        }],
        legend: [{
            id: "world_flow_route_frames",
            label: "Route frames",
            description: "Локальные базисы пути героя.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.frames,
            shape: "line",
        }],
    },
    {
        key: "camera",
        title: "Camera",
        tooltip: "Show camera path, focus and radius",
        info: [{
            name: "camera",
            label: "Путь камеры",
            desc: "Позиция, focus, frustum и ограничивающая сфера maxHeroRadius.",
        }],
        legend: [{
            id: "world_flow_camera",
            label: "Camera",
            description: "Путь, frustum и ограничение камеры.",
            color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.camera,
            shape: "frustum",
        }],
    },
];
