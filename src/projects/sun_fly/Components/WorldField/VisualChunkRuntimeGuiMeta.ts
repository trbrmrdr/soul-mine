import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

// Описания панели Visual runtime (proto) — TWEAKPANE_INFO_RULES.
export const VISUAL_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает пер-кадровый расчёт видимости чанков (frustum/LOD/fade/seed). Слои-потребители (per-chunk трава) без него не работают. Стоимость — vcr_cpu_ms в Perf-панели, доли миллисекунды.",
    },
    {
        name: "debug draw",
        desc: "Оверлей сетки чанков в мире: зелёный = near, жёлтый = mid, оранжевый = far, тёмно-красный = вне окна/за фрустумом. Яркость линии = fade чанка. Полезно, чтобы видеть, что именно culling отсекает.",
    },
    {
        name: "inner_ch",
        desc: "Окно полной детализации в чанках (нечётное, клампится к world ch_size). Чанки внутри окна имеют fade=1; это референсное окно самого runtime — слои (трава) задают своё через собственный ch_size.",
    },
    {
        name: "fade_ch",
        desc: "Ширина fade-полосы в чанках за inner-окном: fade = smoothstep по Chebyshev-дистанции. Объекты в полосе плавно уменьшаются/растворяются, а не появляются скачком.",
    },
    {
        name: "near_ch / mid_ch",
        desc: "Границы LOD-колец по дистанции в чанках от центра: <=near_ch — near (полный шейдер), <=mid_ch — mid, дальше — far. Потребители режут фичи и плотность по этим кольцам.",
    },
    {
        name: "hysteresis",
        desc: "Анти-мигание на границе фрустума, в чанках: видимый чанк проверяется расширенным bounding box и выключается ПОЗЖЕ, чем включается. 0 = выключено, чанки могут мерцать при повороте камеры.",
    },
    {
        name: "мониторы",
        desc: "active — все чанки окна мира; visible — прошли frustum и fade>0; culled = active - visible; near/mid/far — разбивка видимых по LOD; cpu ms — стоимость beginFrame (EMA).",
    },
];

export const VISUAL_RUNTIME_MONITORS: MonitorListItem[] = [
    { key: "visible", label: "visible", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "culled", label: "culled", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "cpu_ms", label: "cpu_ms", view: "graph", min: 0, max: 1 },
];
