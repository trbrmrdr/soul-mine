import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const CLOUD_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает runtime-слой туч. Активный путь — только Screen pass (main); старая carrier/soft-геометрия выключена.",
    },
    {
        name: "screen pass",
        desc: "Screen pass (main) — основной sky visual: camera/depth cloud shader в field-space. Soft layer убран из активного GUI, чтобы не смешивать визуальные пути.",
    },
    {
        name: "legacy sky",
        desc: "Активное игровое небо рисует Cloud field -> Screen pass (main). Cloud sky (legacy) и World Visual Lab -> Cloud anchors (legacy) выключены по умолчанию и нужны только для сравнения/отладки.",
    },
    {
        name: "visible_n / map_size",
        desc: "В screen-only режиме остаются нулями: shader не строит chunk carrier и не пересобирает density-map.",
    },
];

export const CLOUD_FIELD_SCREEN_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled / depth_ok",
        desc: "Screen pass сначала получает color+depth сцены из composer, затем fullscreen shader марширует cloud slab только до scene depth. depth_ok=false означает, что pass graceful fallback-ом показывает исходную сцену без облаков.",
    },
    {
        name: "mode",
        desc: "source_reference - максимально прямой перенос ShaderToy mainImage без world/depth/slab. source_clouds - production-adapt через текущую камеру и depth. debug_density оставлен только для проверки density.",
    },
    {
        name: "presets",
        desc: "reference 1:1 нужен для сравнения с оригиналом. volume balanced/open sun gaps/mobile volume - рабочие production-adapt пресеты.",
    },
    {
        name: "quality / steps / scale",
        desc: "Quality задаёт базовый budget source volume: low=48, medium=72, high=96. Scale снижает только cloud target, не общий canvas, поэтому картинка сцены не ломается.",
    },
    {
        name: "altitude / height",
        desc: "Cloud slab в world-space: bottom=altitude-height*0.5, top=altitude+height*0.5 относительно WorldField origin.y; height_soft делает верх/низ широкими, без ровной обрезанной границы.",
    },
    {
        name: "window_chunks / center_chunks / edge_fade",
        desc: "Размеры screen cloud window в чанках. center_chunks получает более детальный noise, края идут дешевле и мягко исчезают через edge_fade для стабильного FPS.",
    },
    {
        name: "frequency / coverage / open_sky / softness",
        desc: "Coverage задаёт плотность массива, open_sky вырезает крупные просветы под солнце/дальний sky background, softness сглаживает source cloud-body.",
    },
    {
        name: "warp / detail / wind",
        desc: "Domain warp ломает ровные пятна, detail добавляет 3D-структуру внутри slab, wind двигает только внутренний noise/drift без chunk rebuild.",
    },
    {
        name: "opacity / light / shadow / fog",
        desc: "Front-to-back composite: density даёт alpha, gradient sample по sun direction даёт light/shadow ramp, fog подмешивает backColor вдали.",
    },
    {
        name: "depth_bias / debug_view",
        desc: "depth_bias слегка отодвигает отсечение от scene depth. debug_view: final, cloud_only, depth или density для проверки occlusion и самого shader output.",
    },
    {
        name: "dither / edge_fix",
        desc: "Dither теперь берётся из стабильной 1024 noise-карты и не зависит от времени. edge_fix только слегка подчищает low-step край и не должен заливать open_sky просветы.",
    },
    {
        name: "render_w / render_h / cloud_ms",
        desc: "Живой размер cloud render target и CPU-время pass-а за кадр. Это быстрый монитор бюджета, не точный GPU timer.",
    },
];

export const CLOUD_FIELD_MAP_INFO: ConfigDescriptionItem[] = [
    {
        name: "frequency / octaves",
        desc: "Масштаб и детализация procedural density-map. Карта живёт в field-space и едет через WorldField.",
    },
    {
        name: "coverage / softness",
        desc: "Coverage задаёт, сколько облачных зон остаётся после threshold. Softness сглаживает край облака.",
    },
    {
        name: "seed",
        desc: "Сдвиг procedural noise, чтобы получать другую карту без изменения WorldField.",
    },
];

export const CLOUD_FIELD_SOFT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Optional legacy shader-layer: стопка квадов над carrier density-map для дополнительной дымки. Не основной визуал и не замена Screen pass.",
    },
    {
        name: "layers",
        desc: "Количество вертикальных квадов внутри altitude/height. Больше слоёв - объёмнее облако и дороже fill-rate.",
    },
    {
        name: "detail / warp",
        desc: "detail подмешивает shader-FBM к macro density: density * (0.62 + (fbm - 0.5) * detail). warp искажает domain FBM для рваного пушистого края.",
    },
    {
        name: "drift",
        desc: "Скорость внутреннего перетекания detail-noise. Макро-форма остаётся прибитой к field-space и едет вместе с миром.",
    },
    {
        name: "light",
        desc: "Сила дешёвой подсветки: разница density к солнечной стороне карты подмешивает color_mid/color_high.",
    },
    {
        name: "opacity",
        desc: "Прозрачность soft-слоя. Alpha дополнительно гасится edge fade по расстоянию от героя: 1 - smoothstep(fade_inner, fade_outer, dist).",
    },
    {
        name: "soft_builds",
        desc: "Счётчик пересборок geometry soft-слоя. Должен расти только при смене layers/chunk_window, не каждый кадр.",
    },
];

export const CLOUD_FIELD_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "map_res",
        desc: "Legacy density-map не используется активным screen pass и должна оставаться 0.",
    },
    {
        name: "screen_on / screen_scale / screen_steps / depth_ok",
        desc: "Runtime screen pass: включён ли pass, фактический scale/steps, размер render target и доступность DepthTexture для occlusion.",
    },
    {
        name: "screen mode",
        desc: "Проверять нужно screen_mode, screen_scale, screen_steps, render size, depth_ok, cloud_ms и map_ms. map_ms растёт только при debug-preview rebuild, не от screen shader.",
    },
];
