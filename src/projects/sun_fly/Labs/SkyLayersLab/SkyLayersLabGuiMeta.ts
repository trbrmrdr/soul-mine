import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const SKY_LAYERS_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "copy JSON",
        desc: "Копирует localStorage этого lab. Конфиг CloudField использует стабильный production-ключ cloud_field_config, но живет в отдельном namespace lab.",
    },
    {
        name: "SkyBox / CloudField",
        desc: "Интеграционная сцена использует production SkyBox, CloudField и CloudScreenPass. Здесь проверяется порядок background → stars → clouds без загрузки Hero, Grass и остальных игровых систем.",
    },
    {
        name: "Development Camera",
        desc: "Камерой, Orbit и WASD/Space/Ctrl владеет BaseApp. Lab не создаёт собственные input listeners, camera config или runtime tools.",
    },
    {
        name: "World chunks",
        desc: "Тот же WorldField, который кормит CloudField field-space. Настройки чанков сохраняются локально для lab и не затрагивают главный проект.",
    },
];

export const SKY_LAYERS_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Base helpers",
        desc: "Axes, grid, render quality и camera controls настраиваются в Base и не дублируются в lab config.",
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

export const SKY_LAYERS_PROBE_INFO: ConfigDescriptionItem[] = [
    {
        name: "camera source",
        desc: "BaseApp Development Camera является единственным владельцем Orbit и WASD/Space/Ctrl. Перенос её target используется как world velocity для production SkyBox motion source.",
    },
    {
        name: "anchor",
        desc: "fixed_world держит Cloud/WorldField в мире и подходит для OrbitControls. follow_probe переносит origin за камерой-пробой и нужен для проверки бесконечного пролета.",
    },
];

export const SKY_LAYERS_RUNTIME_MONITORS: MonitorListItem[] = [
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
