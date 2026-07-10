import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import { CLOUD_FIELD_LOD_ZONE_COLORS } from "./CloudFieldLodZones";

export const CLOUD_FIELD_GUI = {
    folder: "CloudField",
    accent: "#ad8cff",
    chunkLayoutFolder: "Chunk Layout",
    enabled: "enabled",
    screenPass: "screen pass",
    mode: "render mode",
    quality: "quality",
    renderScale: "render scale",
    centerWindow: "center window",
    lodDistance: "lod distance",
    farDistance: "far distance",
    dataWindow: "data window",
    edgeFade: "edge fade",
    mapPreview: "map preview",
} as const;

export const CLOUD_FIELD_CHUNK_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "render budget",
        desc: "Качество screen pass и масштаб рендера проекции CloudField.",
    },
    {
        name: "spatial budget",
        desc: "Окно world-чанков, центральная зона, LOD-дистанция камеры, дальняя граница и edge fade CloudField.",
    },
    {
        name: "ownership",
        desc: "Это canonical chunk-секция CloudField. В Chunks показывается тот же builder и config, а не отдельно поддерживаемый список.",
    },
];

export const CLOUD_FIELD_LOD_LEGEND: DebugLegendItem[] = [
    {
        id: "cloud_lod_near",
        label: "Near",
        description: "Ближние cloud-сэмплы от активной игровой камеры: исходный шаг и полная доступная тень.",
        color: CLOUD_FIELD_LOD_ZONE_COLORS.near,
        shape: "volume",
    },
    {
        id: "cloud_lod_mid",
        label: "Mid",
        description: "Средние cloud-сэмплы: увеличенный шаг raymarch и уменьшенная стоимость self-shadow.",
        color: CLOUD_FIELD_LOD_ZONE_COLORS.mid,
        shape: "volume",
    },
    {
        id: "cloud_lod_far",
        label: "Far",
        description: "Дальние cloud-сэмплы до far distance: самый крупный шаг и минимальная тень.",
        color: CLOUD_FIELD_LOD_ZONE_COLORS.far,
        shape: "volume",
    },
];

export const CLOUD_FIELD_LOD_INFO: ConfigDescriptionItem[] = [
    {
        name: "experimental",
        desc: "Включает отдельный экспериментальный Near/Mid/Far shader path только для world_clouds. При выключении CloudScreenPass выбирает исходный стабильный material без LOD-кода и без экспериментального debug tint.",
    },
    {
        name: "near_end / mid_end / far distance",
        desc: "Границы считаются от активной игровой камеры вдоль world-ray: near=[0, near_end), mid=[near_end, mid_end), far=[mid_end, screen far distance]. GUI хранит границы в World chunks, runtime monitor показывает world-units.",
        legend: CLOUD_FIELD_LOD_LEGEND,
    },
    {
        name: "mid_step / far_step",
        desc: "Множители к текущему adaptive localStep: experimentalStep = stableLocalStep * zoneStepScale. Значение больше 1 уменьшает количество дальних raymarch-сэмплов, но может потерять тонкие формы.",
        legend: [CLOUD_FIELD_LOD_LEGEND[1], CLOUD_FIELD_LOD_LEGEND[2]],
    },
    {
        name: "mid_shadow / far_shadow",
        desc: "Множители self-shadow: effectiveShadow = screen_shadow * zoneShadowScale. Ноль полностью пропускает дополнительный light-density sample в этой зоне.",
        legend: [CLOUD_FIELD_LOD_LEGEND[1], CLOUD_FIELD_LOD_LEGEND[2]],
    },
    {
        name: "D / debug-map adapter",
        desc: "Header D окрашивает фактически накопленные cloud-сэмплы Near/Mid/Far. CloudFieldDebugMapAdapter отдельно отдаёт камеру, field-center, границы и те же color tokens, но сам не создаёт карту или render target.",
        legend: CLOUD_FIELD_LOD_LEGEND,
    },
];

export const CLOUD_FIELD_LOD_MONITORS: MonitorListItem[] = [
    { key: "lod_experimental", label: "experimental" },
    { key: "lod_near_world", label: "near world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "lod_mid_world", label: "mid world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "lod_far_world", label: "far world", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const CLOUD_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает runtime-слой туч. Активный путь — только Screen pass (main); старая carrier/soft-геометрия выключена.",
    },
    {
        name: CLOUD_FIELD_GUI.screenPass,
        desc: "Основной sky visual: camera/depth cloud shader в field-space. Его настройки находятся прямо в CloudField; лишней единственной подпапки Screen pass нет.",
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
        name: `${CLOUD_FIELD_GUI.screenPass} / depth_ok`,
        desc: "Screen pass сначала получает color+depth сцены из composer, затем fullscreen shader марширует cloud slab только до scene depth. depth_ok=false означает, что pass graceful fallback-ом показывает исходную сцену без облаков.",
    },
    {
        name: CLOUD_FIELD_GUI.mode,
        desc: "world_clouds (source_world) - основной игровой режим: сцена видна, облака композитятся поверх по камере/depth. reference_1_1 (source_reference) - locked эталон ShaderToy fullscreen. Legacy source_clouds/flow/debug мигрируют в source_world.",
    },
    {
        name: "presets",
        desc: "reference 1:1 - эталон оригинала. world current - стабильный source вариант. signed LOD test - альтернативная density-модель. world mobile - бюджетный preset.",
    },
    {
        name: "mood / exposure / wind_dir",
        desc: "Только для source_world: mood - аналог ShaderToy mouse_y (настроение неба/солнца), exposure - яркость облаков, wind_dir - направление ветра в градусах (wind задаёт скорость).",
    },
    {
        name: `${CLOUD_FIELD_GUI.quality} / steps / ${CLOUD_FIELD_GUI.renderScale}`,
        desc: "Quality задаёт базовый budget source volume: low=48, medium=72, high=96. Scale снижает только cloud target, не общий canvas, поэтому картинка сцены не ломается.",
    },
    {
        name: "altitude / height",
        desc: "Cloud slab в world-space: bottom=altitude-height*0.5, top=altitude+height*0.5 относительно WorldField origin.y; height_soft делает верх/низ широкими, без ровной обрезанной границы.",
    },
    {
        name: `${CLOUD_FIELD_GUI.farDistance} / ${CLOUD_FIELD_GUI.dataWindow} / ${CLOUD_FIELD_GUI.edgeFade}`,
        desc: "Far distance измеряется в World chunks и переводится в world-units через chunkSize. Data window задаёт cloud window вокруг камеры и автоматически расширяется до far distance*2+1, чтобы не резать вид вперёд. Edge fade мягко гасит край окна.",
    },
    {
        name: "frequency / coverage / open_sky",
        desc: "Coverage задаёт плотность массива. open_sky вырезает крупные просветы; если background тёмный, просвет тоже будет тёмным.",
    },
    {
        name: `detail / wind / ${CLOUD_FIELD_GUI.centerWindow}`,
        desc: "cloud_model переключает source density и signed_lod. Detail добавляет внутреннюю source-noise структуру. Center window держит полную детализацию около камеры, дальше detail мягче для стабильного горизонта.",
    },
    {
        name: "mood / colors / fog",
        desc: "Mood задаёт reference-настроение, exposure и light поднимают яркость, shadow_color/cloud_color/sun_color подмешиваются в source_world, fog подмешивает backColor вдали.",
    },
    {
        name: "depth_bias",
        desc: "depth_bias слегка отодвигает отсечение от scene depth, чтобы тучи не спорили с геометрией сцены.",
    },
    {
        name: "dither",
        desc: "Dither берётся из стабильной 1024 noise-карты и сглаживает low-step marching без временного шума.",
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
