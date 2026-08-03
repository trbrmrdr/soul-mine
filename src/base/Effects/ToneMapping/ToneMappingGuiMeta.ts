import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const TONE_MAPPING_GUI = {
    folder: "Tone Mapping",
    accent: "#f2b134",
    labels: {
        enabled: "enabled",
        mode: "mode",
        exposure: "exposure",
    },
    modeOptions: {
        "Neutral (Khronos)": "neutral",
        "AgX": "agx",
        "ACES Filmic": "aces",
        "Cineon": "cineon",
        "Reinhard": "reinhard",
    },
} as const;

export const TONE_MAPPING_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает один fullscreen tone-mapping pass последним перед OutputPass. Сжимает накопленный линейный HDR (яркое небо, солнце, bloom/streak) в отображаемый диапазон вместо жёсткого клиппинга в белый.",
    },
    {
        name: "mode",
        desc: "Оператор кривой. Neutral (Khronos PBR) сохраняет насыщенные стилизованные цвета и рекомендуется по умолчанию; AgX даёт мягкий плёночный ролл-офф; ACES — киношный контраст; Cineon — прежний film-look; Reinhard — простое мягкое сжатие. Операторы берутся из самого three, поэтому совпадают с движком.",
    },
    {
        name: "exposure",
        desc: "Экспозиция перед кривой (0..4, аналог renderer.toneMappingExposure). Меньше — темнее, больше — светлее; сам renderer.toneMapping не трогается, поэтому задвоения нет.",
    },
    {
        name: "order",
        desc: "Пасс работает в линейном пространстве и оставляет результат линейным; финальное sRGB-кодирование делает OutputPass. Ставить его перед OutputPass обязательно.",
    },
];

export const TONE_MAPPING_MONITORS: MonitorListItem[] = [
    { key: "exposure", label: "exposure", format: (v) => Number(v || 0).toFixed(2) },
    { key: "renderMs", label: "render ms", format: (v) => Number(v || 0).toFixed(2) },
];
