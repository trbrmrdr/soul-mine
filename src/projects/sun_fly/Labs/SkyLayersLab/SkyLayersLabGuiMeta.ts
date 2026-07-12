import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const SKY_LAYERS_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "copy JSON",
        desc: "Копирует localStorage этого lab. Конфиг CloudField остается в production-схеме cloud_field_config_v2, но живет в отдельном namespace lab.",
    },
    {
        name: "SkyBox / CloudField",
        desc: "Интеграционная сцена использует production SkyBox, CloudField и CloudScreenPass. Здесь проверяется порядок background → stars → clouds без загрузки Hero, Grass и остальных игровых систем.",
    },
    {
        name: "World chunks",
        desc: "Тот же WorldField, который кормит CloudField field-space. Настройки чанков сохраняются локально для lab и не затрагивают главный проект.",
    },
];

export const SKY_LAYERS_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "axes / grid",
        desc: "Локальные helpers для ориентации в сцене. Они не входят в production-объект и нужны только для проверки направления поля.",
    },
    {
        name: "background",
        desc: "Цвет clear/background сцены и fogColor, который передается в CloudScreenPass.",
    },
];

export const SKY_LAYERS_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed",
        desc: "Скорость WorldField. CloudScreenPass берет fieldShift из WorldField, поэтому движение совпадает с production pipeline.",
    },
    {
        name: "amplitude / frequency",
        desc: "Параметры WorldField для карты и debug-чанков. Форма облаков настраивается в папке Cloud field.",
    },
];

export const SKY_LAYERS_FLIGHT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Lab-only fly probe: WASD двигают камеру вперед/назад/в стороны, Q/E или Ctrl/Space двигают вниз/вверх. Его world velocity передается в SkyBox как production motion source; персонаж не создается.",
    },
    {
        name: "anchor",
        desc: "fixed_world держит Cloud/WorldField в мире и подходит для OrbitControls. follow_probe переносит origin за камерой-пробой и нужен для проверки бесконечного пролета.",
    },
    {
        name: "boost",
        desc: "Shift временно умножает speed/vertical_speed для быстрого пролета через объем.",
    },
];

export const SKY_LAYERS_RUNTIME_MONITORS: MonitorListItem[] = [
    {
        key: "fps",
        label: "fps",
        format: (v: number) => Number(v || 0).toFixed(0),
    },
    {
        key: "frameMs",
        label: "frame_ms",
        format: (v: number) => Number(v || 0).toFixed(2),
    },
    {
        key: "depthOk",
        label: "depth",
    },
    {
        key: "cloudMs",
        label: "cloud_ms",
        format: (v: number) => Number(v || 0).toFixed(2),
    },
    {
        key: "screenWidth",
        label: "screen_w",
        format: (v: number) => Number(v || 0).toFixed(0),
    },
    {
        key: "screenHeight",
        label: "screen_h",
        format: (v: number) => Number(v || 0).toFixed(0),
    },
    {
        key: "activeChunks",
        label: "chunks",
        format: (v: number) => Number(v || 0).toFixed(0),
    },
    {
        key: "probeX",
        label: "probe_x",
        format: (v: number) => Number(v || 0).toFixed(1),
    },
    {
        key: "probeY",
        label: "probe_y",
        format: (v: number) => Number(v || 0).toFixed(1),
    },
    {
        key: "probeZ",
        label: "probe_z",
        format: (v: number) => Number(v || 0).toFixed(1),
    },
];
