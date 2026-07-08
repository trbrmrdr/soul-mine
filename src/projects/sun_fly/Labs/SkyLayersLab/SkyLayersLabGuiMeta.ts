import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const SKY_LAYERS_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "copy JSON",
        desc: "Копирует localStorage этого lab. Конфиг CloudField остается в production-схеме cloud_field_config_v2, но живет в отдельном namespace lab.",
    },
    {
        name: "Cloud field",
        desc: "Основной объект неба: production CloudField + CloudScreenPass. Здесь проверяется chunk/window логика и тяжелый shader screen pass без сферического skybox.",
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
];
