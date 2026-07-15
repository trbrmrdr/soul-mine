import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import { CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND } from "./CloudFieldSolarPathDebug";

export const CLOUD_FIELD_BOUNDS_DEBUG_COLORS = {
    lod: "#ffd43b",
    far: "#ff4d4f",
} as const;

export const CLOUD_FIELD_BOUNDS_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "cloud_field_lod_distance",
        label: "Shadow / LOD",
        description: "Жёлтый объём показывает номинальную дистанцию LOD-перехода от активной игровой камеры.",
        color: CLOUD_FIELD_BOUNDS_DEBUG_COLORS.lod,
        shape: "volume",
    },
    {
        id: "cloud_field_far_distance",
        label: "Far",
        description: "Красный внешний объём показывает максимальную длину cloud raymarch от активной игровой камеры.",
        color: CLOUD_FIELD_BOUNDS_DEBUG_COLORS.far,
        shape: "volume",
    },
];

export const CLOUD_FIELD_GUI = {
    folder: "CloudField",
    accent: "#ad8cff",
    renderBudgetFolder: "Render budget",
    stateFieldFolder: "Experimental State Field",
    appearanceFolder: "Sky & Cloud Appearance",
    volumeAppearanceFolder: "Cloud volume model (experimental)",
    volumeDayPalette: "Day cloud palette",
    volumeNightPalette: "Night cloud palette",
    volumeUnderside: "Upper volume underside",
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
    mapPreview: "legacy CPU map",
} as const;

export const CLOUD_FIELD_VOLUME_RENDER_SIDES_OPTIONS = {
    Both: "both",
    "From above": "above",
    "From below": "below",
} as const;

export const CLOUD_FIELD_VOLUME_PROFILE_OPTIONS = {
    "Both / inside": "both",
    "Camera above": "above",
    "Camera below": "below",
    "Island only": "island",
} as const;

export const CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS = {
    undersideLift: { min: 0, max: 1, step: 0.01 },
    undersideDensity: { min: 0.25, max: 1, step: 0.01 },
} as const;

export const CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS = {
    world: {
        altitude: { min: -20, max: 50, step: 0.01 },
        height: { min: 0, max: 80, step: 0.01 },
    },
    island: {
        altitude: { min: 0, max: 20, step: 0.01 },
        height: { min: 0.1, max: 80, step: 0.01 },
    },
    haze: { min: 0, max: 1, step: 0.001 },
} as const;

export const CLOUD_FIELD_RENDER_BUDGET_INFO: ConfigDescriptionItem[] = [
    { name: "far distance", label: "Дальность облаков", desc: "Максимальная длина cloud raymarch от активной камеры.", showInInfo: false },
    { name: "shadow / LOD distance", label: "Дальность Shadow / LOD", desc: "Номинальная дистанция перехода плотности и shadow-detail.", showInInfo: false },
    { name: "legacy CPU map", label: "Legacy CPU Map", desc: "Включает старую CPU density-map только для сравнения.", showInInfo: false },
    {
        name: "screen pass",
        desc: "Включает основной cloud-only composer pass. При выключении тучи не маршируются, а исходная сцена и background остаются без изменений.",
    },
    {
        name: "quality / render scale",
        desc: "Quality задаёт 48/72/96 raymarch-шагов, render scale — разрешение только cloud target. Scale 1.0 теперь разрешён и сохраняется, но обрабатывает в 4 раза больше пикселей, чем 0.5, и примерно в 1.78 раза больше, чем 0.75.",
    },
    {
        name: "far / shadow distance",
        desc: "Far ограничивает длину raymarch. Поле shadow distance исторически названо неточно: оно задаёт номинальную дистанцию LOD-перехода density. Оба значения измеряются в World chunks и доступны в world debug.",
        legend: CLOUD_FIELD_BOUNDS_DEBUG_LEGEND,
    },
    {
        name: "bounds debug",
        desc: "D в заголовке Render budget включает полупрозрачные world-space цилиндры: жёлтый LOD/shadow и красный Far. Их высота совпадает с фактическим fly-through или terrain-cleared slab.",
        legend: CLOUD_FIELD_BOUNDS_DEBUG_LEGEND,
    },
    {
        name: "stable baseline",
        desc: "Эти настройки принадлежат исходному стабильному screen-pass. Experimental State Field выключен по умолчанию и при выключении не меняет material или render target baseline.",
    },
    {
        name: "legacy CPU map",
        desc: "Включает только старый CPU preview density-map для сравнения и диагностики; основной screen pass эту карту не использует.",
    },
];

export const CLOUD_FIELD_STATE_INFO: ConfigDescriptionItem[] = [
    { name: "experimental", label: "Экспериментальное поле", desc: "Включает отдельный GPU State Field и experimental material.", showInInfo: false },
    { name: "update rate", label: "Частота обновления", desc: "Частота advection/refill State Field, не частота рендера неба.", showInInfo: false },
    { name: "refill", label: "Восстановление поля", desc: "Скорость возврата rolling state к детерминированному базовому полю.", showInInfo: false },
    {
        name: "experimental",
        desc: "Включает отдельный GPU State Field и отдельный cloud material. При выключении state render targets и experimental material освобождаются, а CloudField полностью возвращается к стабильному screen-pass.",
    },
    {
        name: "resolution / update rate",
        desc: "State Field хранит rolling top-down RGBA8-карту в field-space. Два ping-pong target занимают resolution²×8 байт; update rate задаёт частоту advection/refill, а не частоту финального неба.",
    },
    {
        name: "refill",
        desc: "Скорость возврата rolling coverage/type к детерминированному базовому полю после advection; параметр больше не связан с interaction или следом героя.",
    },
    {
        name: "debug view",
        desc: "Shader-only просмотр состояния: coverage окрашивает macro field зелёным, cloud_type — вариацию типа облачной области синим. Interaction-каналов и следа героя больше нет.",
    },
    {
        name: "debug map / map size",
        desc: "Debug map рисуется напрямую из GPU State Field без readback: зелёный показывает coverage, синий — cloud type; белый сектор — камера, голубой — герой/движение, жёлтый вектор — ветер.",
    },
    {
        name: "camera-centered guard band",
        desc: "Rolling State Field центрируется по активной render-камере, покрывает весь far distance с запасом и смешивается со stable density в защитной полосе; пунктирная граница карты не должна попадать в кадр.",
    },
];

export const CLOUD_FIELD_SKY_TIME_INFO: ConfigDescriptionItem[] = [
    { name: "effective hour", label: "Расчётный час", desc: "Monitor фактического времени, используемого timeline.", fieldHelp: false, showInInfo: false },
    { name: "sun elevation", label: "Высота солнца", desc: "Monitor текущего угла солнца над горизонтом.", fieldHelp: false, showInInfo: false },
    { name: "day factor", label: "Коэффициент дня", desc: "Monitor итогового веса дневного состояния.", fieldHelp: false, showInInfo: false },
    { name: "night factor", label: "Коэффициент ночи", desc: "Monitor итогового веса ночного состояния.", fieldHelp: false, showInInfo: false },
    {
        name: "test day / transition / night",
        desc: "Три тестовых состояния включают experimental sky, останавливают timeline и выставляют manual mix 0 / 0.5 / 1. Повторное включение play автоматически возвращает источник transition в timeline и запускает цикл.",
    },
    {
        name: "experimental sky / timeline enabled",
        desc: "Experimental sky разрешает новый фон внутри CloudField screen-pass. Timeline enabled вычисляет солнечную дугу; при OFF zenith max/apex azimuth из Solar path работают как ручная позиция солнца.",
    },
    {
        name: "hour / play / cycle sec",
        desc: "Hour вручную двигает время 0–24. Play плавно прокручивает сутки, cycle sec задаёт их реальную длительность; runtime-анимация не сохраняет config каждый кадр.",
    },
    {
        name: "sunrise / sunset",
        desc: "Hours задают границы дня, azimuth — независимые направления восхода и заката. Между ними проходит непрерывный Hermite spline через художественную верхнюю точку sun elevation/azimuth; направления не обязаны быть противоположными.",
    },
    {
        name: "twilight width / monitors",
        desc: "Twilight width управляет плавностью сумерек. Мониторы показывают effective hour, elevation и реальные day/night коэффициенты, используемые облаками и фоном.",
    },
];

export const CLOUD_FIELD_SKY_PATH_INFO: ConfigDescriptionItem[] = [
    { name: "sunrise hour", label: "Время восхода", desc: "Час пересечения солнцем горизонта утром.", showInInfo: false },
    { name: "sunset hour", label: "Время заката", desc: "Час пересечения солнцем горизонта вечером.", showInInfo: false },
    { name: "sunrise azim", label: "Азимут восхода", desc: "Горизонтальное направление восхода солнца.", showInInfo: false },
    { name: "sunset azim", label: "Азимут заката", desc: "Горизонтальное направление заката солнца.", showInInfo: false },
    { name: "zenith max", label: "Максимальная высота солнца", desc: "Верхняя точка солнечной дуги над горизонтом.", showInInfo: false },
    { name: "apex azimuth", label: "Азимут верхней точки", desc: "Горизонтальное направление верхней точки солнечной дуги.", showInInfo: false },
    { name: "twilight width", label: "Ширина сумерек", desc: "Диапазон мягкого перехода между дневным и ночным состоянием.", showInInfo: false },
    {
        name: "sunrise / sunset hour",
        desc: "Задают моменты пересечения горизонта. Между ними elevation = sin(day_t × PI) × zenith_max, поэтому подъём и закат остаются плавными при любой длине дня.",
    },
    {
        name: "zenith max / apex azimuth",
        desc: "Zenith max — верхняя предельная высота солнца над горизонтом. Apex azimuth — направление этой верхней точки; при timeline OFF те же значения задают ручную позицию солнца.",
    },
    {
        name: "sunrise / sunset azimuth",
        desc: "Независимые направления восхода и заката соединяются через apex непрерывным Hermite spline и не обязаны находиться на противоположных сторонах.",
    },
];

export const CLOUD_FIELD_SKY_TRANSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "transition source / day → night mix",
        desc: "Manual даёт прямой тестовый бегунок: 0 — день, 1 — ночь. Timeline берёт night factor из SkyTimeState. Это устраняет скрытую зависимость ночи от текущей позиции солнца.",
    },
    {
        name: "sky enabled / night background / background mix",
        desc: "Sky enabled управляет цветным фоном. Night background разрешает ночную часть; звёздный слой новой итерации принадлежит SkyBox, а CloudField продолжает рисовать атмосферу и сияние.",
    },
    {
        name: "safe fallback",
        desc: "При experimental sky OFF дополнительные shader-функции не вызываются, результат CloudField совпадает со стабильным cloud-only composite. Старый Components/SkyBox не используется и не изменяется.",
    },
];

export const CLOUD_FIELD_SKY_DAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "day zenith / horizon",
        desc: "Задают верхний и нижний цвет дневного градиента. Эффект применяется до cloud composite и не меняет density, coverage, шум или форму туч.",
    },
    {
        name: "sunset / sunset strength",
        desc: "Sunset color подмешивается в узкую полосу горизонта через twilight_factor; strength задаёт максимальную долю этого цвета во время восхода и заката.",
    },
];

export const CLOUD_FIELD_SKY_NIGHT_INFO: ConfigDescriptionItem[] = [
    { name: "night horizon", label: "Ночной горизонт", desc: "Цвет нижней части ночного градиента.", showInInfo: false },
    { name: "Cloud stars (legacy)", label: "Cloud Stars (Legacy)", desc: "Старый fallback звёзд, используемый только без активного SkyBox owner.", showInInfo: false },
    { name: "star intensity", label: "Яркость звёзд", desc: "Энергия legacy Cloud stars.", showInInfo: false },
    { name: "star density", label: "Плотность звёзд", desc: "Количество legacy Cloud stars в grid-поле.", showInInfo: false },
    { name: "star scale", label: "Размер звёзд", desc: "Масштаб legacy Cloud stars.", showInInfo: false },
    {
        name: "night zenith / horizon",
        desc: "Отдельная ночная палитра смешивается с дневной через day_night_mix или timeline night_factor и не изменяет параметры самих облаков.",
    },
    {
        name: "stars",
        desc: "CloudField stars сохранён только как legacy fallback. При активном Star volume/Star morph его controls скрыты, renderSkyStars не вызывается, а перенесённый Night grid полностью настраивается в SkyBox.",
    },
];

export const CLOUD_FIELD_SKY_SUN_INFO: ConfigDescriptionItem[] = [
    {
        name: "sun / intensity / size / glow",
        desc: "Солнце — отдельный world-direction эффект CloudField composite. Timeline использует ту же direction для диска и освещения туч; при выходе за камеру или под горизонт расчёт диска пропускается.",
    },
    {
        name: "cloud occlusion",
        desc: "Только возле видимого диска берутся четыре соседних alpha-sample низкоразрешённых туч. Они сглаживают границу перекрытия солнца, не размывая cloud render и не создавая новый render target.",
    },
];

export const CLOUD_FIELD_AURORA_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled / quality",
        desc: "Сияние построено как один непрерывный macro-sheet на сфере. Low/medium/high добавляют 1/2/3 уровня broad/medium/fine продольных прожилок внутри одного силуэта и не создают параллельные повторяющиеся ленты.",
    },
    {
        name: "intensity / speed / scale",
        desc: "Intensity управляет энергией, speed — скоростью tri-noise. Scale работает как world-масштаб: меньшее значение даёт более крупную занавесь. В день, вне вертикальной области sheet или при OFF дорогие detail-вычисления пропускаются.",
    },
    {
        name: "color A / B",
        desc: "Цветовой градиент ближних и дальних слоёв. Through-clouds уже получается из cloud transmittance; отдельный front-overlay намеренно не добавлен, чтобы не создавать второй fullscreen-pass.",
    },
];

export const CLOUD_FIELD_STATE_MONITORS: MonitorListItem[] = [
    { key: "state_enabled", label: "active" },
    { key: "state_resolution", label: "resolution" },
    { key: "state_world_size", label: "world size", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "state_updates", label: "updates" },
    { key: "state_update_ms", label: "update ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "state_update_ms", label: "update graph", view: "graph", min: 0, max: 2 },
    { key: "state_memory_kib", label: "memory KiB", format: (v: number) => Number(v || 0).toFixed(0) },
];

export const CLOUD_FIELD_SCREEN_MONITORS: MonitorListItem[] = [
    { key: "screen_pass_enabled", label: "screen enabled" },
    { key: "screen_mode", label: "mode" },
    { key: "screen_scale", label: "render scale", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "screen_steps", label: "steps" },
    { key: "screen_render_w", label: "render width" },
    { key: "screen_render_h", label: "render height" },
    { key: "screen_depth_ok", label: "scene depth" },
    { key: "screen_cloud_ms", label: "submit ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "screen_cloud_ms", label: "submit graph", view: "graph", min: 0, max: 8 },
];

export const CLOUD_FIELD_ISLAND_MONITORS: MonitorListItem[] = [
    { key: "island_requested", label: "requested" },
    { key: "island_mask_ready", label: "height mask ready" },
    { key: "island_depth_safe", label: "depth-safe cap" },
    { key: "island_available", label: "available" },
    { key: "island_active", label: "active" },
];

export const CLOUD_FIELD_SKY_TIME_MONITORS: MonitorListItem[] = [
    { key: "hour", label: "effective hour", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "sun_elevation", label: "sun elevation", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "day_factor", label: "day factor", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "night_factor", label: "night factor", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "night_factor", label: "night graph", view: "graph", min: 0, max: 1 },
];

export const CLOUD_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает runtime-слой туч. Активный путь — только Screen pass (main); старая carrier/soft-геометрия выключена.",
    },
    {
        name: CLOUD_FIELD_GUI.screenPass,
        desc: "Основной cloud visual: camera/depth shader в field-space. Pass композитит только тучи поверх готовой сцены и не заменяет пиксели без depth, поэтому прозрачные MorphMesh/Grass остаются видимыми.",
    },
    {
        name: "clouds",
        desc: "Выключает только cloud raymarch, но оставляет screen-pass для experimental day/night sky. Если и experimental sky выключен, screen pass можно отключить отдельно для полного нулевого overhead.",
    },
    {
        name: "volume appearance (experimental)",
        desc: "Opt-in цветовая и двусторонняя модель текущего screen-pass. При OFF shader использует точный legacy shading; настройки эксперимента сохраняются, но не меняют вид или стоимость стабильного неба.",
    },
    {
        name: CLOUD_FIELD_GUI.mode,
        desc: "world_clouds запускает игровой cloud-only pass поверх сцены; reference_1_1 показывает locked ShaderToy reference и временно блокирует world-настройки.",
    },
    {
        name: "background sky",
        desc: "SkyBox рисуется первым как дальний background, затем CloudField добавляет объёмные тучи с учётом scene depth. Удалённый Cloud sky (legacy) больше не участвует в render pipeline и не имеет настроек.",
    },
    {
        name: "visible_n / map_size",
        desc: "В screen-only режиме остаются нулями: shader не строит chunk carrier и не пересобирает density-map.",
    },
];

export const CLOUD_FIELD_SCREEN_INFO: ConfigDescriptionItem[] = [
    {
        name: `${CLOUD_FIELD_GUI.screenPass} / depth_ok`,
        desc: "Cloud pass стоит сразу после RenderPass и получает согласованные color+depth сцены; raymarch останавливается на scene depth, включая depth-only proxy прозрачного MorphMesh. depth_ok=false оставляет исходную сцену без облаков.",
    },
    {
        name: CLOUD_FIELD_GUI.mode,
        desc: "world_clouds (source_world) - основной игровой режим: прозрачный cloud-only слой композитится поверх сцены по камере/depth. reference_1_1 (source_reference) - locked эталон ShaderToy fullscreen. Legacy source_clouds/flow/debug мигрируют в source_world.",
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
        name: "altitude / height / terrain clearance",
        desc: "Cloud slab закреплён в world-space: clearance=0 использует bottom=altitude-height*0.5 и разрешает fly-through/дымку у MorphMesh; положительный clearance приподнимает слой над рельефом. Камера никогда не двигает slab за собой.",
    },
    {
        name: `${CLOUD_FIELD_GUI.farDistance} / ${CLOUD_FIELD_GUI.dataWindow} / ${CLOUD_FIELD_GUI.edgeFade}`,
        desc: "Far distance измеряется в World chunks и переводится в world-units через chunkSize. Data window задаёт cloud window вокруг камеры и автоматически расширяется до far distance*2+1, чтобы не резать вид вперёд. Edge fade мягко гасит край окна.",
    },
    {
        name: "frequency / coverage / open_sky",
        desc: "Coverage задаёт плотность массива. open_sky вырезает крупные просветы, через которые виден отдельный background-слой и уже нарисованная сцена.",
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

export const CLOUD_FIELD_PRESET_INFO: ConfigDescriptionItem[] = [
    {
        name: "reference 1:1",
        desc: "Включает locked ShaderToy reference с high quality и render scale 1.0 для визуального сравнения, а не для игрового бюджета.",
    },
    {
        name: "world current",
        desc: "Возвращает основной качественный source_world raymarch и fly-through slab: terrain clearance=0 разрешает дымке пересекаться с MorphMesh и камерой.",
    },
    {
        name: "signed LOD test",
        desc: "Включает экспериментальную signed_lod density-модель и сохраняет новый приподнятый terrain-cleared слой для прямого сравнения с world current.",
    },
    {
        name: "world mobile",
        desc: "Уменьшает render scale, дальность, detail и внутреннее окно, сохраняет fly-through и выключает legacy CPU map.",
    },
];

export const CLOUD_FIELD_STATE_PRESET_INFO: ConfigDescriptionItem[] = [
    {
        name: "balanced v1",
        desc: "Включает source_world, medium quality и GPU State Field 256 px с update rate 20 Hz; это отдельный experimental preset внутри State Field.",
    },
];

export const CLOUD_FIELD_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "altitude / height / haze / terrain clearance",
        desc: "При stable mode эти значения сохраняют baseline. Для Both/Above/Below Altitude и Height задают world-space slab. Для Island Altitude становится зазором под Morph cap, Height — глубиной underside; Haze везде использует общий fog-параметр cloud pass.",
    },
    {
        name: "coverage / open sky / opacity",
        desc: "Coverage поднимает заполнение density, open sky вырезает крупные просветы, opacity переводит плотность каждого march-сегмента в накопленную alpha.",
    },
    {
        name: "wind / wind dir",
        desc: "Wind задаёт скорость сдвига field-space noise, wind dir поворачивает этот сдвиг в плоскости мира и одновременно передаётся experimental state advection.",
    },
    {
        name: "exposure",
        desc: "Масштабирует освещённый цвет облаков перед fog/composite; не меняет их density или расстояние трассировки.",
    },
];

export const CLOUD_FIELD_VOLUME_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "experimental",
        label: "Экспериментальная модель объёма",
        desc: "Включает профили геометрии и сторон текущего cloud raymarch. Палитра вынесена в Sky & Cloud Appearance и остаётся общей для stable/experimental.",
        showInInfo: false,
    },
    {
        name: "profile",
        label: "Профиль объёма",
        desc: "Выбирает отдельные Altitude/Height/Haze и семантику видимости. Значения редактируются в World / appearance и запоминаются для каждого профиля.",
        bullets: [
            "Both / inside — верхний slab виден с обеих сторон и внутри.",
            "Camera above — внешний вид только камерой сверху.",
            "Camera below — внешний вид только камерой снизу.",
            "Island only — включает safety gate островов и оставляет только нижний island volume.",
        ],
        showInInfo: false,
    },
    {
        name: "legacy-safe experiment",
        desc: "При OFF восстанавливаются сохранённые Stable Altitude/Height/Haze и исходный screen-pass. Выбранный experimental профиль сохраняется отдельно и не портит baseline.",
        fieldHelp: false,
    },
    {
        name: "profile visibility cost",
        desc: "Above/Below экономят raymarch только когда камера находится с исключённой стороны. Внутри cloud slab early-out не применяется, поэтому одинаковый FPS внутри слоя является ожидаемым.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_APPEARANCE_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "color response",
        label: "Способ применения палитры",
        desc: "Legacy tint сохраняет прежнюю художественную формулу, True palette использует выбранные Shadow/Body/Light как основу результата. Выбор не включает volume experiment.",
        showInInfo: false,
    },
    {
        name: "single color owner",
        desc: "Все редактируемые цвета CloudField собраны здесь. Stable и experimental cloud render читают одну Day/Night palette; background, солнце и aurora сохраняют свои runtime-поля без второго GUI.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_SUN_COLORS_INFO: ConfigDescriptionItem[] = [
    { name: "sun day", label: "Дневной цвет солнца", desc: "Основной цвет диска и света солнца вне сумерек.", showInInfo: false },
    { name: "sun twilight", label: "Цвет солнца в сумерках", desc: "Цвет, к которому солнце плавно переходит возле восхода и заката.", showInInfo: false },
];

export const CLOUD_FIELD_ISLAND_CLOUDS_INFO: ConfigDescriptionItem[] = [
    {
        name: "requested / available / active",
        desc: "Requested означает выбранный Island mode. Available требует готовую Morph Height Mask и depth-writing cap; Active означает, что shader variant действительно выполняется. Soft preview намеренно блокируется, чтобы underside не протекал поверх поверхности.",
    },
    {
        name: "enabled / mode",
        desc: "Safety gate отдельного island-volume. Upper only сохраняет верхний slab, Upper + Island добавляет нижние острова, Island only оставляет только островной объём.",
    },
    {
        name: "depth / surface gap",
        desc: "Depth задаёт толщину облачного тела под общей Morph/WorldField surface mask; Surface gap отделяет его верхнюю границу от поверхности. При активном Island profile ими управляют видимые профильные Height/Altitude; эти advanced-поля используются режимом Upper + Island из других профилей.",
    },
    {
        name: "density / edge softness / detail",
        desc: "Density масштабирует заполнение, Edge softness сглаживает вертикальную границу, Detail добавляет внутреннюю структуру только внутри занятого island interval.",
    },
    {
        name: "render sides",
        desc: "Below пропускает островной raymarch для камеры выше cap; Both оставляет объём доступным с обеих сторон.",
    },
];

export const CLOUD_FIELD_SKY_PATH_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "radius / sphere opacity",
        desc: "Radius задаёт размер диагностической сферы вокруг активной игровой камеры; opacity влияет только на debug-объём.",
        legend: CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND,
    },
    {
        name: "path width / samples",
        desc: "Path width делает солнечную дугу читаемой в мире, samples задаёт точность построения полного пути без участия в основном render-pass.",
        legend: CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND,
    },
    {
        name: "show sphere / path / marker",
        desc: "Независимо скрывают оболочку, полный spline и текущий маркер. Master D отключает обновление всего world-debug, не стирая выбранные каналы.",
        legend: CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND,
    },
];

export const CLOUD_FIELD_VOLUME_DAY_PALETTE_INFO: ConfigDescriptionItem[] = [
    {
        name: "shadow",
        label: "Цвет тени объёма",
        desc: "Нижняя точка дневного градиента для плотных и слабо освещённых участков облака.",
        showInInfo: false,
    },
    {
        name: "body",
        label: "Основной цвет объёма",
        desc: "Средняя точка дневного градиента и основной цвет тела облака.",
        showInInfo: false,
    },
    {
        name: "light",
        label: "Цвет освещённой кромки",
        desc: "Верхняя точка дневного градиента для участков, обращённых к солнцу.",
        showInInfo: false,
    },
    {
        name: "Shadow → Body → Light",
        desc: "Дневной трёхточечный градиент применяется к рассчитанному коэффициенту освещения после density, но до exposure и fog. В отличие от legacy tint, выбранные цвета являются основой результата.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_VOLUME_NIGHT_PALETTE_INFO: ConfigDescriptionItem[] = [
    {
        name: "shadow",
        label: "Цвет ночной тени",
        desc: "Нижняя точка ночного градиента для плотной части облака.",
        showInInfo: false,
    },
    {
        name: "body",
        label: "Основной ночной цвет",
        desc: "Средняя точка ночного градиента, сохраняющая читаемый синий ambient вместо простого ухода дневного цвета в чёрный.",
        showInInfo: false,
    },
    {
        name: "light",
        label: "Ночная светлая кромка",
        desc: "Верхняя точка ночного градиента для лунной или остаточной атмосферной подсветки.",
        showInInfo: false,
    },
    {
        name: "night blend",
        desc: "Night palette смешивается с Day через фактический night factor или ручной Day / Night transition. Она не управляет звёздами, сиянием и цветом дальнего background.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_VOLUME_UNDERSIDE_INFO: ConfigDescriptionItem[] = [
    {
        name: "underside light",
        label: "Подъём света снизу",
        desc: "Поднимает цвет нижней стороны от глубокой тени к основному цвету палитры, чтобы вид снизу не превращался в однотонную тёмную массу.",
        showInInfo: false,
    },
    {
        name: "underside density",
        label: "Плотность нижней стороны",
        desc: "Масштабирует плотность нижней половины cloud slab в диапазоне 0.25–1, не изменяя altitude, height и верхнюю форму облака.",
        showInInfo: false,
    },
    {
        name: "upper volume underside",
        desc: "Эти controls меняют только нижнюю половину верхнего cloud slab. Они не являются Island underside и не создают второй объём, texture или render pass.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_SHAPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "cloud model",
        desc: "Source использует стабильную density исходного неба; signed LOD включает альтернативную signed-функцию с distance-dependent detail и нужен для сравнительного теста.",
    },
    {
        name: "height soft",
        desc: "Расширяет и сглаживает верхнюю/нижнюю границу cloud slab, чтобы при пересечении высоты не возникала ровная плоскость обрезки.",
    },
    {
        name: "frequency / detail",
        desc: "Frequency задаёт world-масштаб основной формы, detail усиливает высокочастотную внутреннюю структуру и прямо увеличивает shader-работу density.",
    },
];

export const CLOUD_FIELD_LIGHT_INFO: ConfigDescriptionItem[] = [
    { name: "sun_flare", label: "Солнечный flare", desc: "Художественная энергия солнечной вспышки в volume shading.", showInInfo: false },
    {
        name: "mood / light / shadow",
        desc: "Mood меняет исходное художественное состояние, light усиливает прямое освещение, shadow регулирует вклад дополнительного density-сэмпла по направлению солнца.",
    },
    {
        name: "depth bias / dither",
        desc: "Depth bias сдвигает остановку raymarch перед scene depth, dither распределяет low-step banding стабильной noise-текстурой. Haze находится рядом с Altitude/Height и сохраняется по volume profile.",
    },
    {
        name: "sun glow / flare",
        desc: "Управляют художественной солнечной энергией в освещении облаков. Положение и верхняя точка вынесены в SkyTimeState / Solar path и здесь больше не дублируются.",
    },
    { name: "cloud colors", desc: "Shadow/Body/Light принадлежат единственной группе Sky & Cloud Appearance и здесь не дублируются." },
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
