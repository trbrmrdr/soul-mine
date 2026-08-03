import { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const BLOOM_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает HDR bloom через штатный UnrealBloomPass до стилизующих цветовых эффектов." },
    { name: "strength", desc: "Масштабирует яркость собранного свечения после threshold-prefilter." },
    { name: "radius", desc: "Управляет смешиванием mip-уровней и визуальной шириной свечения." },
    { name: "threshold", desc: "Минимальная HDR-яркость, попадающая в bloom; большее значение оставляет только самые яркие источники." },
    { name: "resolution", desc: "Масштаб внутренних render target относительно composer; уменьшение экономит GPU-время и память." },
];

export const BLOOM_MONITORS: MonitorListItem[] = [
    { key: "resolution", label: "internal size" },
];
