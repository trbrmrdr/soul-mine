import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const SKY_BOX_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "morph",
        desc: "Показывает упрощенную MorphMesh-поверхность. В этой лаборатории она нужна как читаемая опора под точкой.",
    },
    {
        name: "probe",
        desc: "Показывает тестовую точку героя и ее debug-векторы. Это временный источник движения для SkyBox.",
    },
    {
        name: "grid",
        desc: "Показывает статичную сетку мира. Она не должна двигаться сама; если она едет, значит включен world scroll.",
    },
];

export const SKY_BOX_PROBE_INFO: ConfigDescriptionItem[] = [
    {
        name: "auto",
        desc: "Автоматическое движение точки. Для ручной отладки выключено по умолчанию.",
    },
    {
        name: "world scroll",
        desc: "Двигает мир под точкой вместо самой точки. Для этой лаборатории выключено: мир должен стоять.",
    },
    {
        name: "speed",
        desc: "Скорость ручного движения от WASD или стрелок. Именно она подается в SkyBox как motion source.",
    },
    {
        name: "height",
        desc: "Высота точки над MorphMesh. Q опускает точку, E поднимает.",
    },
    {
        name: "show vectors",
        desc: "Рисует векторы на точке: input, velocity и sky velocity.",
    },
    {
        name: "vector scale",
        desc: "Масштаб длины debug-векторов. Увеличивай, если направление плохо читается.",
    },
    {
        name: "morph wire",
        desc: "Включает wireframe на MorphMesh прямо из Probe-настроек, чтобы видеть сетку поверхности во время движения точки.",
    },
];

export const SKY_BOX_PROBE_MONITORS: MonitorListItem[] = [
    {
        key: "input_x",
        label: "input x",
        format: (v: number) => Number(v || 0).toFixed(2),
    },
    {
        key: "input_z",
        label: "input z",
        format: (v: number) => Number(v || 0).toFixed(2),
    },
    {
        key: "speed",
        label: "velocity",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
    {
        key: "sky_speed",
        label: "sky speed",
        format: (v: number) => Number(v || 0).toFixed(3),
    },
];
