import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";

export const WORLD_TRANSITION_GUI = {
    folder: "World Transition",
    accent: "#84d9ff",
} as const;

export const WORLD_TRANSITION_DEBUG_COLORS = {
    surface: "#ffd166",
    upper: "#66ddff",
    volume: "#b493ff",
    focus: "#ffffff",
} as const;

export const WORLD_TRANSITION_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "opt-in proof",
        label: "Мягкое подключение",
        desc: "По умолчанию Off: нет preview/debug draw, нет sampleHeight и текущий мир не меняется. Enable включает только отдельный owner перехода.",
    },
    {
        name: "single owner",
        label: "Один state owner",
        desc: "Режимы surface / transition / upper и их blend хранятся в одном автомате. Он не создаёт второй RAF, renderer или WorldField.",
    },
    {
        name: "future hook",
        label: "Gameplay port",
        desc: "Внешний gameplay вызывает requestUpper/requestSurface. Color Energy остаётся владельцем энергии и не переносится внутрь визуального preview.",
    },
];

export const WORLD_TRANSITION_TIMING_INFO: ConfigDescriptionItem[] = [
    {
        name: "duration_s",
        desc: "Длительность одного перехода. Вес upper меняется по smootherstep; при обратном запросе blend продолжает без скачка.",
    },
    {
        name: "enter / return",
        desc: "Порог автоматического запроса измеряется в базовых 3D cells от sampled surface до птицы. Разные пороги дают hysteresis режиму мира.",
    },
];

export const WORLD_TRANSITION_LOD_INFO: ConfigDescriptionItem[] = [
    {
        name: "Near / Fit / Far / Off",
        desc: "Вертикальный tier зависит от высоты птицы над реальной поверхностью. Базовый размер WorldField cell никогда не меняется.",
    },
    {
        name: "hysteresis_cells",
        desc: "Мёртвая зона вокруг границ tier предотвращает дрожание. Большой скачок может пройти несколько tier за один кадр.",
    },
    {
        name: "lod_surface_weight",
        desc: "Непрерывный порт будущего surface-shell consumer: 1 до Fit, плавно к 0 на Far. Текущий MorphMesh этим proof не мутируется.",
    },
];

export const WORLD_TRANSITION_PREVIEW_INFO: ConfigDescriptionItem[] = [
    {
        name: "preview fragment",
        desc: "Одна прозрачная плоскость показывает будущий upper stratum вокруг текущей 3D cell. Это не второй terrain и не отдельная сцена.",
    },
    {
        name: "height / size",
        desc: "Высота и нечётный XZ-размер задаются в неизменных base cells WorldField.",
    },
];

export const WORLD_TRANSITION_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "surface",
        label: "Surface",
        description: "Нижняя граница локального 3D volume",
        color: WORLD_TRANSITION_DEBUG_COLORS.surface,
        shape: "line",
    },
    {
        id: "upper",
        label: "Upper",
        description: "Верхняя граница локального 3D volume",
        color: WORLD_TRANSITION_DEBUG_COLORS.upper,
        shape: "line",
    },
    {
        id: "volume",
        label: "Volume",
        description: "Вертикальные рёбра proof-volume",
        color: WORLD_TRANSITION_DEBUG_COLORS.volume,
        shape: "volume",
    },
    {
        id: "focus",
        label: "Focus cell",
        description: "Ось текущей 3D cell птицы",
        color: WORLD_TRANSITION_DEBUG_COLORS.focus,
        shape: "line",
    },
];

export const WORLD_TRANSITION_MONITORS: MonitorListItem[] = [
    { key: "mode", label: "mode" },
    { key: "direction", label: "direction" },
    { key: "progress", label: "progress", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "upper_weight", label: "upper", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "surface_lod", label: "surface LOD" },
    { key: "lod_surface_weight", label: "LOD weight", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "altitude_world", label: "altitude", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "altitude_cells", label: "altitude cells", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "base_cell_size", label: "base cell", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "focus_cell_x", label: "cell X" },
    { key: "focus_cell_y", label: "cell Y" },
    { key: "focus_cell_z", label: "cell Z" },
];
