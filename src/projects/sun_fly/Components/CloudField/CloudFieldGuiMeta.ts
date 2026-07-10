import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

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
        name: "quality / steps / scale",
        desc: "Quality задаёт базовый budget source volume: low=48, medium=72, high=96. Scale снижает только cloud target, не общий canvas, поэтому картинка сцены не ломается.",
    },
    {
        name: "altitude / height",
        desc: "Cloud slab в world-space: bottom=altitude-height*0.5, top=altitude+height*0.5 относительно WorldField origin.y; height_soft делает верх/низ широкими, без ровной обрезанной границы.",
    },
    {
        name: "far_chunks / window_chunks / edge_fade",
        desc: "far_chunks измеряется в World chunks и переводится в world-units через chunkSize. window_chunks задаёт cloud window вокруг камеры и автоматически расширяется до far_chunks*2+1, чтобы не резать вид вперёд. edge_fade мягко гасит край окна.",
    },
    {
        name: "frequency / coverage / open_sky",
        desc: "Coverage задаёт плотность массива. open_sky вырезает крупные просветы; если background тёмный, просвет тоже будет тёмным.",
    },
    {
        name: "detail / wind",
        desc: "cloud_model переключает source density и signed_lod. Detail добавляет внутреннюю source-noise структуру. center_chunk_window держит полную детализацию около камеры, дальше detail мягче для стабильного горизонта.",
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

export const CLOUD_HERO_WAKE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Главный выключатель wake-поля героя. Off сбрасывает текстуру следа, не запускает CPU decay/stamp и отдаёт screen pass strength=0.",
    },
    {
        name: "strength",
        desc: "Сила выреза следа: множитель плотности туч = 1 - wake * strength. При 1 плотность на оси следа режется полностью — иначе в полупрозрачной дымке тоннель неразличим. 0 выключает wake-поле целиком (CPU/GPU не тратятся).",
    },
    {
        name: "radius",
        desc: "Минимальный базовый радиус следа в world-единицах. Итоговый радиус = max(радиус героя, radius) * radius_k — физический размер птицы (~0.2) слишком мал для облаков с фичами 15-30 units, поэтому база задаётся здесь. Смотреть monitor radius_world.",
    },
    {
        name: "radius_k",
        desc: "Множитель радиуса: во сколько раз тоннель шире базы. Default 2.2 * 2.5 = 5.5 world (размер около чанка). Увеличивать, если след «зарастает» краями раймарша.",
    },
    {
        name: "push",
        desc: "«Расталкивание»: облачный узор выдавливается к краям тоннеля (domain warp по градиенту следа) — после пролёта видны раздвинутые тучи с валиками по бокам, а не просто дырка. 0 = только вырез. Цена: 4 доп. сэмпла маленькой текстуры, только пока след жив.",
    },
    {
        name: "debug tint",
        desc: "«Цветной дым» для проверки хвоста: текущий радиус вокруг героя не красится, чтобы было видно именно уже пройденный путь за спиной. Для текущего радиуса используй D-preview с кольцом.",
    },
    {
        name: "close",
        desc: "Время растворения следа, сек. Формула: fade = exp(-age / (close/3)) — след почти исчезает за close секунд. Управляет тем, как долго виден пройденный путь за спиной.",
    },
    {
        name: "wind drift",
        desc: "След хранится в cloud-anchored координатах: CPU вычитает ветровой дрейф time*wind*8*dir — тот же, что двигает облачный узор в шейдере. Поэтому вырез едет вместе с тучами, а не отстаёт от них.",
    },
    {
        name: "vertical gate",
        desc: "След пишется только когда герой внутри облачного слоя: vertical_k = 1 - smoothstep(height/4, height/2 + radius*2, |heroY - altitude|). Monitor vertical_k показывает 0 вне слоя, 1 в его центре.",
    },
    {
        name: "D (header)",
        desc: "World-preview: плоскость с wake-текстурой над облачным слоем (виден путь и его растворение, как у травы) + бирюзовое кольцо радиуса героя. При выключенном D ничего не создаётся и не обновляется.",
    },
];

export const CLOUD_HERO_WAKE_MONITORS: MonitorListItem[] = [
    { key: "radius_world", label: "radius_world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "vertical_k", label: "vertical_k", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "stamping", label: "stamping", format: (v: number) => (v > 0.5 ? "yes" : "no") as any },
    { key: "strength_max", label: "strength_max", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "strength_max", label: "fade graph", view: "graph", min: 0, max: 1 },
];
