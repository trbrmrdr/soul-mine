import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import { INTRO_LAB_DEBUG_COLORS } from "./IntroLabDebugColors";

export const INTRO_POINTS_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "targets", label: "Targets", description: "Сырые target-точки на поверхности модели.", color: INTRO_LAB_DEBUG_COLORS.targets, shape: "point" },
];

export const INTRO_MODEL_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "model_bounds", label: "Model bounds", description: "Bounding box нормализованной модели.", color: INTRO_LAB_DEBUG_COLORS.modelBounds, shape: "volume" },
];

export const INTRO_PHASE_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "phase_start", label: "Start bounds", description: "Стартовый объём выбранной фазы.", color: INTRO_LAB_DEBUG_COLORS.phaseStartBounds, shape: "volume" },
    { id: "phase_end", label: "End bounds", description: "Конечный объём выбранной фазы.", color: INTRO_LAB_DEBUG_COLORS.phaseEndBounds, shape: "volume" },
];

export const INTRO_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "character",
        desc: "Персонаж, к поверхности которого собираются точки. Смена персонажа перезагружает GLTF и пересобирает target-атрибуты.",
    },
    {
        name: "duration",
        desc: "Полная длительность intro в секундах. Фазы заданы interval-моделью start/end в нормализованном времени 0..1.",
    },
    {
        name: "loop",
        desc: "Зацикливает воспроизведение: при достижении duration таймлайн перематывается на начало.",
    },
];

export const INTRO_POINTS_INFO: ConfigDescriptionItem[] = [
    {
        name: "point_count",
        desc: "Количество точек. CPU собирает seed/target/spawnRank атрибуты только при rebuild; движение считает вершинный шейдер.",
    },
    {
        name: "size_min / size_max",
        desc: "Глобальные размеры заменены phase point min/max в папке Phases. Первые birth-rank точки дополнительно увеличиваются birthSizeBoost.",
    },
    {
        name: "pulse",
        desc: "Сила пульсации размера и дыхания на поверхности. Ноль полностью выключает пульс.",
    },
    {
        name: "D (header)",
        desc: "Debug-кнопка группы: показывает сырые target-точки на поверхности модели зеленым.",
        legend: INTRO_POINTS_DEBUG_LEGEND,
    },
];

export const INTRO_PHASES_INFO: ConfigDescriptionItem[] = [
    {
        name: "edit stage / play only",
        desc: "edit stage выбирает фазу для кнопок seek/prev/next и bounds cubes. play only ремапит playback внутрь interval выбранной фазы для изолированного просмотра.",
    },
    {
        name: "preview edit stage",
        desc: "Быстро ставит play only на текущую edit stage и перематывает к началу. enable selected only выключает остальные фазы, enable all phases возвращает общий проход.",
    },
    {
        name: "enabled / interval / ease",
        desc: "Каждая фаза хранится как start/end interval в конфиге, а в GUI редактируется одним interval input. ease задает локальную кривую 0..1.",
    },
    {
        name: "point size",
        desc: "Interval размера точек внутри конкретной фазы. min/max редактируются одной строкой через interval input.",
    },
    {
        name: "bounds start / bounds end",
        desc: "XYZ-объемы распределения выбранной фазы. Они редактируются одной строкой через Point3d input; bounds cubes показывает start/end кубы в сцене.",
        legend: INTRO_PHASE_DEBUG_LEGEND,
    },
    {
        name: "randomness / pulse",
        desc: "randomness смешивает surface-space распределение с кубическим random. Для graph/settle держите ниже, чтобы ребра не пересекались. pulse задает фазовую пульсацию размера.",
    },
    {
        name: "birth",
        desc: "Birth использует aSpawnRank: сначала одна крупная точка, затем 2, затем 6, затем остальные до birthFullAt. Расхождение в этой стадии управляется bounds/pulse у фазы birth.",
    },
    {
        name: "graph",
        desc: "Graph interval открывает line alpha. Геометрия линий строится из target/model-space соседей и движется тем же шейдерным путем, что и точки.",
    },
];

export const INTRO_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "spread2d_radius",
        desc: "Радиус 2D-диска разлета: r = radius * sqrt(seed.y) дает равномерную плотность по площади.",
    },
    {
        name: "spread3d_depth",
        desc: "Полуглубина 3D-облака по Z в фазе spread3d.",
    },
    {
        name: "noiseAmp / noiseFrequency",
        desc: "3D-векторы амплитуды и частоты детерминированного блуждания. В GUI показаны x/y/z поля, но конфиг хранит единые объекты.",
    },
    {
        name: "orbit_strength",
        desc: "Сколько оборотов вокруг оси Y делает облако в фазе search.",
    },
    {
        name: "settle_strength",
        desc: "Резкость усадки на поверхность: больше значение — раньше и мягче прилипание.",
    },
];

export const INTRO_LINES_INFO: ConfigDescriptionItem[] = [
    {
        name: "lineMode",
        desc: "off выключает линии; random оставлен для сравнения; nearest/surfaceNearest строят пары ближайших соседей в target/model space.",
    },
    {
        name: "lineMaxDistance / lineNeighbors",
        desc: "Ограничение длины ребра и число соседей на точку. surfaceNearest сортирует короткие ребра и ограничивает degree, чтобы убрать дальние перетяжки.",
    },
    {
        name: "early_strength",
        desc: "Ранняя видимость сетки до graph-фазы. Ребра уже двигаются с точками, но проявляются мягко.",
    },
    {
        name: "line_opacity / line_intensity",
        desc: "Альфа и яркость линий. Яркость вынесена отдельно, чтобы короткий surface-граф читался без удлинения ребер.",
    },
];

export const INTRO_MODEL_INFO: ConfigDescriptionItem[] = [
    {
        name: "reveal_enable",
        desc: "Включает ghost-модель персонажа. Клон использует ту же pose.modelMatrix, что и target sampling.",
    },
    {
        name: "revealAnimationRole / revealPoseTime01",
        desc: "Роль анимации и нормализованное время позы. Та же поза применяется перед target sampling и к reveal-клону через AnimationMixer.",
    },
    {
        name: "mount source / pose center",
        desc: "mount source позволяет явно выбрать last.json/profile/localStorage. pose center = heroRoot сохраняет game-like root/mount позицию; boundsCenter центрирует по модели.",
    },
    {
        name: "flash_strength",
        desc: "Сила финальной белой вспышки: множитель яркости точек и небольшой разлет от поверхности перед растворением.",
    },
    {
        name: "D (header)",
        desc: "Debug-кнопка группы: рисует bounding box нормализованной модели.",
        legend: INTRO_MODEL_DEBUG_LEGEND,
    },
];

export const INTRO_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "pause_on_phase",
        desc: "Автопауза таймлайна при входе воспроизведения в выбранную фазу. off — выключено.",
    },
    {
        name: "mountSource",
        desc: "Источник mount: localStorage character/global, raw saves/last.json, profile.configSeed или fallback.",
    },
    {
        name: "warnings",
        desc: "samplingWarning/revealPoseWarning показывают fallback для skinned sampling или не найденный animation clip.",
    },
];

export const INTRO_PHASE_MONITORS: MonitorListItem[] = [
    {
        key: "phase",
        label: "phase",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "phase_t",
        label: "phase_t",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "t01",
        label: "t01",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "t01",
        label: "t01 graph",
        view: "graph",
        min: 0,
        max: 1,
    },
];

export const INTRO_DEBUG_MONITORS: MonitorListItem[] = [
    {
        key: "phase",
        label: "phase",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "points",
        label: "points",
        format: (v: number) => String(Math.round(Number(v) || 0)),
    },
    {
        key: "sim_t",
        label: "sim_t",
        format: (v: number) => Number(v || 0).toFixed(2),
    },
    {
        key: "mountSource",
        label: "mountSource",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "mountPosition",
        label: "mountPosition",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "mountRotation",
        label: "mountRotation",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "mountScale",
        label: "mountScale",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "revealClip",
        label: "revealClip",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "mountSourceMode",
        label: "mountSourceMode",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "poseCenterMode",
        label: "poseCenterMode",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "samplingWarning",
        label: "samplingWarning",
        format: (v: any) => String(v ?? ""),
    },
    {
        key: "revealPoseWarning",
        label: "revealPoseWarning",
        format: (v: any) => String(v ?? ""),
    },
];
