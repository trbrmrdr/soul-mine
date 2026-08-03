import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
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

export const CLOUD_FIELD_INTERVALS_INFO: ConfigDescriptionItem[] = [
    {
        name: "Cloud Intervals",
        desc: "CloudField — fullscreen_field: вместо чанковых окон два независимых demand-интервала Upper и Island с padded AABB по активной камере.",
        bullets: [
            "Включение интервала мгновенное, выключение отложено на 150 ms (edge transition).",
            "Мониторы показывают живой screen-runtime pass; ложных Near/Mid/Far зон у облаков нет.",
        ],
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Representation (Стадии вида)",
        desc: "Только для чтения: декларация представлений CloudField для обычной группы Cloud Intervals и карты мира; runtime она не переключает.",
        bullets: [
            "Production — полноэкранный raymarch интервалов Upper/Island.",
            "Simplified — тот же проход с пониженными screen_scale/steps (качество, не LOD).",
            "Schematic — недоступен: настоящего bounded authored climate/weather source ещё нет, поэтому карта не рисует fake Cloud geometry.",
            "maximumSupportedLodCount = 1: LOD-ступеней у облаков нет, force/preview не является реальной возможностью.",
        ],
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_GUI = {
    folder: "☁ CloudField",
    accent: "#ad8cff",
    renderBudgetFolder: "Render budget",
    stateFieldFolder: "Experimental State Field",
    appearanceFolder: "Sky & cloud colors",
    volumeAppearanceFolder: "Cloud layers",
    upperSkyFolder: "Upper sky",
    islandsFolder: "Islands (experimental)",
    daySkyFolder: "Day sky",
    nightSkyFolder: "Night sky",
    cloudPaletteSection: "Cloud palette",
    volumeUnderside: "Upper volume underside",
    enabled: "enabled",
    screenPass: "screen pass",
    mode: "render mode",
    quality: "quality",
    renderScale: "render scale",
    farDistance: "far distance",
} as const;

export const CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS = {
    undersideLift: { min: 0, max: 1, step: 0.01 },
    undersideDensity: { min: 0.25, max: 1, step: 0.01 },
} as const;

export const CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS = {
    world: {
        altitude: { min: -20, max: 50, step: 0.01 },
        height: { min: 0, max: 80, step: 0.01 },
    },
    haze: { min: 0, max: 1, step: 0.001 },
} as const;

export const CLOUD_FIELD_RENDER_BUDGET_INFO: ConfigDescriptionItem[] = [
    { name: "far distance", label: "Дальность облаков", desc: "Максимальная длина cloud raymarch от активной камеры.", showInInfo: false },
    { name: "shadow / LOD distance", label: "Дальность Shadow / LOD", desc: "Номинальная дистанция перехода плотности и shadow-detail.", showInInfo: false },
    { name: "shader view", label: "Диагностика shader", desc: "Final показывает итог; Cloud only, Depth и Density включают читаемые диагностические представления и временно отключают camera-frustum skip.", showInInfo: false },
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
        desc: "Shader-only просмотр состояния: coverage окрашивает macro field зелёным, cloud_type — тип синим, obstacles — фактическую production occupancy оранжевым. След героя здесь не хранится.",
    },
    {
        name: "debug map",
        desc: "Debug map рисуется напрямую из GPU State Field без readback: зелёный показывает coverage, синий — cloud type, оранжевый — Island occupancy; белый сектор — камера, голубой — герой/движение, жёлтый вектор — ветер. Размер, zoom и центр задаёт общий Debug Map Dock.",
    },
    {
        name: "camera-centered guard band",
        desc: "Rolling State Field центрируется по активной render-камере, покрывает весь far distance с запасом и смешивается со stable density в защитной полосе; пунктирная граница карты не должна попадать в кадр.",
    },
];

export const CLOUD_FIELD_STATE_ISLAND_FLOW_INFO: ConfigDescriptionItem[] = [
    {
        name: "island flow",
        label: "Обтекание островов",
        desc: "Opt-in 2.5D adapter читает ближайшие production records IslandField, пересекающие cloud slab, вырезает coverage внутри shell-проекции и отклоняет advection без второй texture или нового render-pass.",
    },
    {
        name: "island cap",
        label: "Лимит препятствий",
        desc: "Ограничивает постоянный shader-loop значением 1–8; сначала выбираются ближайшие к окну State Field острова.",
    },
    {
        name: "flow padding",
        label: "Полоса обтекания",
        desc: "Расширяет внешнюю полосу тангенциального отклонения относительно канонического footprint острова.",
    },
    {
        name: "flow strength",
        label: "Сила обтекания",
        desc: "Управляет вычитанием cloud coverage и силой поворота потока; при нуле adapter не меняет State Field.",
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
    { name: "day zenith", label: "Дневной зенит", desc: "Верхний цвет дневного градиента background.", showInInfo: false },
    { name: "day horizon", label: "Дневной горизонт", desc: "Нижний цвет дневного градиента background.", showInInfo: false },
    { name: "sunset", label: "Цвет заката", desc: "Цвет полосы восхода и заката у горизонта.", showInInfo: false },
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
    { name: "night zenith", label: "Ночной зенит", desc: "Цвет верхней части ночного градиента.", showInInfo: false },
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
    { name: "color A", label: "Первый цвет сияния", desc: "Первый цвет градиента северного сияния.", showInInfo: false },
    { name: "color B", label: "Второй цвет сияния", desc: "Второй цвет градиента северного сияния.", showInInfo: false },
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

export const CLOUD_FIELD_STATE_ISLAND_FLOW_MONITORS: MonitorListItem[] = [
    { key: "state_obstacles", label: "submitted obstacles", format: (v: number) => Number(v || 0).toFixed(0) },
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
    { key: "upper_camera_visible", label: "upper in camera" },
    { key: "cloud_march_culled", label: "march skipped" },
];

export const CLOUD_FIELD_ISLAND_MONITORS: MonitorListItem[] = [
    { key: "island_requested", label: "requested" },
    { key: "island_mask_ready", label: "source ready" },
    { key: "island_depth_safe", label: "visual depth cap" },
    { key: "island_available", label: "available" },
    { key: "island_active", label: "active" },
    { key: "island_camera_visible", label: "in camera" },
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
        desc: "Включает runtime-слой туч. Активный путь — только Screen pass (main); старая carrier/soft-геометрия удалена.",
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
        desc: "Уменьшает render scale, дальность, detail и внутреннее окно, сохраняя fly-through.",
    },
];

export const CLOUD_FIELD_STATE_PRESET_INFO: ConfigDescriptionItem[] = [
    {
        name: "balanced v1",
        desc: "Включает source_world, medium quality и GPU State Field 256 px с update rate 20 Hz; это отдельный experimental preset внутри State Field.",
    },
];

export const CLOUD_FIELD_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    { name: "upper altitude", label: "Высота Upper", desc: "Положение верхнего cloud slab в world-space. В Island only значение сохраняется, но слой не маршируется.", showInInfo: false },
    { name: "upper height", label: "Толщина Upper", desc: "Вертикальная толщина только верхнего cloud slab.", showInInfo: false },
    { name: "upper haze", label: "Дымка Upper", desc: "Дистанционное смешивание с fog-color только для Upper interval.", showInInfo: false },
    {
        name: "upper geometry / terrain clearance",
        desc: "Upper Altitude/Height/Haze принадлежат только верхнему slab. Island хранит отдельные Altitude/Height/Haze; Upper + Island использует оба набора без третьего профиля.",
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
        desc: "Включает экспериментальный shader объёма и Island layer. Палитра остаётся общей для stable/experimental, а выбор слоя выполняется одним Mode внутри Island clouds.",
        showInInfo: false,
    },
    {
        name: "legacy-safe experiment",
        desc: "При OFF восстанавливаются сохранённые Stable Altitude/Height/Haze и исходный screen-pass. Experimental геометрия сохраняется отдельно и не портит baseline.",
        fieldHelp: false,
    },
    {
        name: "automatic visibility",
        desc: "Upper и Island проверяются отдельно по фрустуму активной игровой камеры. Это автоматическая оптимизация и не требует ручных Camera Above/Below профилей.",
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
        desc: "Все редактируемые цвета CloudField собраны здесь и разделены на Day sky и Night sky. Upper sky и Islands читают одну общую cloud palette; отдельной копии цветов у слоёв нет.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_DAY_SKY_COLORS_INFO: ConfigDescriptionItem[] = [
    {
        name: "day sky colors",
        desc: "Дневная группа объединяет общую палитру облаков, цвет дальнего дневного background и цвета солнца. Эти значения одинаково применяются к Upper sky и Islands.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_NIGHT_SKY_COLORS_INFO: ConfigDescriptionItem[] = [
    {
        name: "night sky colors",
        desc: "Ночная группа объединяет общую палитру облаков, цвет дальнего ночного background и цвета aurora. Эти значения одинаково применяются к Upper sky и Islands.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_SUN_COLORS_INFO: ConfigDescriptionItem[] = [
    { name: "sun day", label: "Дневной цвет солнца", desc: "Основной цвет диска и света солнца вне сумерек.", showInInfo: false },
    { name: "sun twilight", label: "Цвет солнца в сумерках", desc: "Цвет, к которому солнце плавно переходит возле восхода и заката.", showInInfo: false },
];

export const CLOUD_FIELD_ISLAND_CLOUDS_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", label: "Island experiment", desc: "Включает только Island layer. При OFF сохранённый Island-only mode безопасно возвращается к Upper.", showInInfo: false },
    { name: "mode", label: "Состав облачных слоёв", desc: "Upper only использует Upper geometry, Island only — Island geometry, Upper + Island включает оба независимых набора.", showInInfo: false },
    { name: "island altitude", label: "Высота Island", desc: "Положительное значение опускает верхнюю границу Island ниже height surface; это относительный altitude, а не положение MorphMesh.", showInInfo: false },
    { name: "island height", label: "Толщина Island", desc: "Вертикальная толщина облачного тела вниз от Island altitude.", showInInfo: false },
    { name: "island haze", label: "Дымка Island", desc: "Дистанционное смешивание с fog-color только для Island interval; Upper haze не меняет.", showInInfo: false },
    {
        name: "requested / available / active",
        desc: "Requested означает выбранный Island mode. Available зависит от выбранного production height-source, но не от Hidden/Wire/PBR режима MorphMesh. Visual depth cap остаётся только диагностикой перекрытия.",
        fieldHelp: false,
    },
    {
        name: "enabled / mode",
        desc: "Enable включает отдельный island-volume. Upper only сохраняет верхний slab, Upper + Island добавляет острова, Island only оставляет только островной объём.",
        fieldHelp: false,
    },
    {
        name: "independent layer geometry",
        desc: "Upper и Island хранят отдельные Altitude/Height/Haze. Комбинированный режим читает оба набора и не создаёт третью копию настроек.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_ISLAND_SHAPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "shape variant",
        label: "Модель корпуса Island",
        desc: "Cloud body V1 полностью сохраняет прежний мягкий объём; Tapered island V2 строит более цельный сужающийся корпус без общей плоской нижней границы.",
        showInInfo: false,
    },
    {
        name: "underside taper",
        label: "Сужение нижней части",
        desc: "Только для V2: связывает локальную толщину корпуса с плавной occupancy-маской и крупным XZ-шумом. 0 приближает форму к экструзии, 1 сильнее сужает края и разрывает общий нижний срез.",
        showInInfo: false,
    },
    { name: "density", label: "Плотность Island", desc: "Масштаб заполнения островного корпуса после height-mask.", showInInfo: false },
    {
        name: "edge softness",
        label: "Сглаживание края Island",
        desc: "В V1 задаёт широкую мягкую верхнюю и нижнюю границу. В V2 ограничено узким anti-alias швом около одного raymarch-шага и не создаёт бархатную оболочку.",
        showInInfo: false,
    },
    {
        name: "detail",
        label: "Детализация Island",
        desc: "В V1 управляет billow/noise-октавами. В V2 добавляет только мелкую неоднородность цельного корпуса, не меняя production height-mask.",
        showInInfo: false,
    },
    {
        name: "single screen-pass variant",
        desc: "V2 выбирается uniform-ом внутри существующего Island interval: новая текстура, render target, material-pass или отдельная карта не создаются. V1 остаётся безопасным fallback для старых save.",
        fieldHelp: false,
    },
];

export const CLOUD_FIELD_ISLAND_DISTRIBUTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "source",
        desc: "Cloud height mask использует общую WorldField height texture, но собственный независимый порог CloudField. World height mask повторяет общий Height mask Morph/Grass. Full height surface нужен для диагностики и не вырезает островки.",
        showInInfo: false,
    },
    { name: "height min", label: "Минимум height-mask", desc: "Нижняя точка нормализации общей WorldField height texture для собственного Cloud mask.", showInInfo: false },
    { name: "height max", label: "Максимум height-mask", desc: "Верхняя точка нормализации общей WorldField height texture для собственного Cloud mask.", showInInfo: false },
    { name: "invert", label: "Инверсия height-mask", desc: "Меняет выбранные возвышенности и впадины местами.", showInInfo: false },
    { name: "cutoff", label: "Порог островов", desc: "Определяет границу занятых texel после нормализации высоты.", showInInfo: false },
    { name: "softness", label: "Мягкость height-mask", desc: "Сглаживает порог островов без второй texture или render target.", showInInfo: false },
    {
        name: "height min / max / invert",
        desc: "Диапазон переводит высоту поверхности в 0–1. Invert меняет выбранные возвышенности и впадины местами. Эти controls видимы только для Cloud height mask.",
        fieldHelp: false,
    },
    {
        name: "cutoff / softness",
        desc: "Cutoff определяет границу островов, Softness сглаживает её без второй texture, render target или зависимости от материала MorphMesh.",
        fieldHelp: false,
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
        desc: "Depth bias сдвигает остановку raymarch перед scene depth, dither распределяет low-step banding стабильной noise-текстурой. Upper Haze хранится со Stable/Experimental geometry, Island Haze — в собственном слое.",
    },
    {
        name: "sun glow / flare",
        desc: "Управляют художественной солнечной энергией в освещении облаков. Положение и верхняя точка вынесены в SkyTimeState / Solar path и здесь больше не дублируются.",
    },
    { name: "cloud colors", desc: "Shadow/Body/Light принадлежат единственной группе Sky & Cloud Appearance и здесь не дублируются." },
];
