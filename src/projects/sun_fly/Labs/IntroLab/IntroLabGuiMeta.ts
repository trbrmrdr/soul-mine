import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const INTRO_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "character",
        desc: "Персонаж, к поверхности которого собираются точки. Смена персонажа перезагружает GLTF и пересобирает target-атрибуты.",
    },
    {
        name: "duration",
        desc: "Полная длительность intro в секундах. Все фазовые границы заданы в нормализованном времени 0..1 от duration.",
    },
    {
        name: "loop",
        desc: "Зацикливает воспроизведение: при достижении duration таймлайн перематывается на начало.",
    },
];

export const INTRO_POINTS_INFO: ConfigDescriptionItem[] = [
    {
        name: "point_count",
        desc: "Количество точек. CPU собирает seed/target атрибуты только при rebuild (смена персонажа или этого значения); движение считает вершинный шейдер.",
    },
    {
        name: "size_min / size_max",
        desc: "Диапазон базового размера точки в px на референсной дистанции: size = mix(min, max, seed.z), дальше перспективное затухание по глубине.",
    },
    {
        name: "pulse",
        desc: "Сила пульсации размера и дыхания на поверхности: множитель 1 + pulse*0.35*sin(t*3.1 + seed). Ноль полностью выключает пульс.",
    },
    {
        name: "D (header)",
        desc: "Debug-кнопка группы: показывает сырые target-точки на поверхности модели зеленым (без анимации).",
    },
];

export const INTRO_PHASES_INFO: ConfigDescriptionItem[] = [
    {
        name: "origin_end",
        desc: "Конец фазы origin: одна точка в центре, остальные рождаются по seed.w внутри этой фазы (spawnK = smoothstep(bornT, bornT+0.05, t)).",
    },
    {
        name: "spread2d_end",
        desc: "Конец 2D-разлета: точки уходят в диск радиуса spread2d_radius в плоскости XY через easeOutCubic.",
    },
    {
        name: "spread3d_end",
        desc: "Конец 3D-фазы: добавляется глубина Z = (seed.z*2-1)*spread3d_depth и включается noise-блуждание.",
    },
    {
        name: "search_end",
        desc: "Конец фазы поиска: орбита вокруг центра (orbit_strength) и стягивание облака к сфере вокруг bounds модели.",
    },
    {
        name: "settle_end",
        desc: "Конец усадки: mix(облако, target, settleK), где settleK стартует с индивидуальной задержкой seed.z и гасит шум.",
    },
    {
        name: "reveal_end",
        desc: "Конец проявления ghost-модели: opacity модели растет smoothstep(settle_end, reveal_end, t).",
    },
    {
        name: "flash_end",
        desc: "Конец вспышки: яркость точек растет с flash_strength, затем альфа растворяется smoothstep(0.3, 1, flashK).",
    },
    {
        name: "монотонность",
        desc: "Границы нормализуются по возрастанию с минимальным зазором 0.005; live-монитор фазы находится в этом же Info.",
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
        name: "noise_amp x/y/z",
        desc: "Амплитуда детерминированного блуждания: сумма sin от sim-времени и фаз seed. Затухает при усадке (умножается на 1-settleK).",
    },
    {
        name: "noise_speed",
        desc: "Скорость блуждания: nt = sim_time * noise_speed. При скраббинге картина полностью воспроизводится, jitter от кадра к кадру отсутствует.",
    },
    {
        name: "orbit_strength",
        desc: "Сколько оборотов вокруг оси Y делает облако в фазе search: угол = orbit*2PI*searchK*(0.25+0.75*seed.x).",
    },
    {
        name: "settle_strength",
        desc: "Резкость усадки на поверхность: степень easing settleK = pow(t, mix(1.7, 0.55, strength)). Больше значение — раньше и мягче прилипание.",
    },
];

export const INTRO_LINES_INFO: ConfigDescriptionItem[] = [
    {
        name: "line_enable",
        desc: "Тонкие линии-связи между случайными (детерминированными) парами точек. Вершины линий двигаются тем же шейдерным путем, что и точки.",
    },
    {
        name: "line_count",
        desc: "Количество сегментов. Пары выбираются seeded-генератором при rebuild, per-frame пересборки geometry нет.",
    },
    {
        name: "line_opacity",
        desc: "Базовая альфа линии; итог умножается на альфу фаз (spawn/dissolve) вершин.",
    },
];

export const INTRO_MODEL_INFO: ConfigDescriptionItem[] = [
    {
        name: "reveal_enable",
        desc: "Включает ghost-модель персонажа. Клон сцены с клонированными материалами: transparent, depthWrite off; оригинальные материалы кэша не трогаются.",
    },
    {
        name: "model_opacity",
        desc: "Максимальная непрозрачность ghost: итоговая = opacity * smoothstep(settle_end, reveal_end, t) * dissolve вспышки.",
    },
    {
        name: "flash_strength",
        desc: "Сила финальной вспышки: множитель яркости точек и небольшой разлет от поверхности перед растворением.",
    },
    {
        name: "D (header)",
        desc: "Debug-кнопка группы: рисует bounding box нормализованной модели.",
    },
];

export const INTRO_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "pause_on_phase",
        desc: "Автопауза таймлайна при входе воспроизведения в выбранную фазу. off — выключено.",
    },
    {
        name: "show targets / bounds",
        desc: "Включаются header-кнопками D у групп Points и Model; состояние хранится в конфиге лаборатории.",
    },
    {
        name: "timeline",
        desc: "Нижний scrubber (папка Timeline): play/pause, seek по секундам, шкала 0..duration. Скраббинг детерминирован.",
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
];
