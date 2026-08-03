import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const GLITCH_GUI = {
    folder: "Glitch",
    accent: "#ff4f87",
    labels: {
        enabled: "enabled",
        block: "block",
        drift: "drift",
        jitter: "jitter",
        jump: "jump",
        shake: "shake",
    },
} as const;

export const GLITCH_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает один fullscreen video-glitch pass перед OutputPass; если все интенсивности равны нулю, pass автоматически пропускается.",
    },
    {
        name: "block",
        desc: "Переставляет 32 px экранные блоки по псевдослучайным сегментам; сила нелинейно преобразуется как block³.",
    },
    {
        name: "drift",
        desc: "Сдвигает зелёный канал синусоидально по строкам и создаёт цветовое рассогласование каналов.",
    },
    {
        name: "jitter",
        desc: "Сдвигает только строки, у которых случайный сигнал превысил порог 1.001 - jitter × 1.2.",
    },
    {
        name: "jump",
        desc: "Плавно смешивает исходную вертикальную UV-координату с циклическим scroll, скорость которого зависит от jump.",
    },
    {
        name: "shake",
        desc: "Добавляет единый для кадра горизонтальный сдвиг, обновляемый временным seed.",
    },
];

export const GLITCH_MONITORS: MonitorListItem[] = [
    { key: "seed", label: "frame seed", format: (v) => String(Math.round(Number(v) || 0)) },
    { key: "jumpPhase", label: "jump phase", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render graph", view: "graph", min: 0, max: 4 },
];
