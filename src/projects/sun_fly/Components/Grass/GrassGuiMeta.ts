import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";
import { GRASS_DENSITY_QUALITY_OPTIONS } from "./GrassDensityMap";
import { GRASS_TRAIL_LIMITS } from "./GrassTrailConfig";
import { GRASS_VISUAL_TOKENS } from "./GrassVisualTokens";

// Цвета тиров — только общие токены (Единообразие owner-групп); локальные
// HEX-дубли запрещены.
export const GRASS_CAMERA_TILES_DEBUG_COLORS = {
    near: CHUNK_TIER_COLORS.near,
    mid: CHUNK_TIER_COLORS.mid,
    far: CHUNK_TIER_COLORS.far,
} as const;

export const GRASS_PULSE_SPREAD_DEBUG_COLORS = {
    gap: [5, 7, 10] as const,
    passable: [70, 76, 82] as const,
    reachable: [82, 145, 103] as const,
    seed: [255, 255, 255] as const,
    frontier: [45, 226, 255] as const,
    active: [202, 72, 255] as const,
};

export const GRASS_PULSE_CONTACT_DEBUG_COLORS = {
    trail: [45, 143, 255] as const,
    pressure: [255, 183, 70] as const,
    fresh: [255, 255, 255] as const,
    output: [202, 72, 255] as const,
};

export const GRASS_INTERACTION_CONTACT_DEBUG_COLORS = {
    core: "#24d7ff",
    soft: "#ffb746",
    actor: "#ffffff",
    reach: "#ca48ff",
    contact: "#ff4d4f",
    forward: "#35d05b",
    front: "#3ef0c8",
    height: "#9b7bff",
    pressureBack: "#4b5057",
    pressure: "#ff5f7a",
} as const;

export const GRASS_INTERACTION_CONTACT_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    { id: "grass_contact_core", label: "Core", description: "Кольцо полной силы записи: внутри min_radius давление равно 1.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core, shape: "volume" },
    { id: "grass_contact_soft", label: "Soft edge", description: "Кольцо нулевой силы: между Core и этим кольцом сила спадает smoothstep-ом по min_edge (softness).", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.soft, shape: "volume" },
    { id: "grass_contact_actor", label: "Actor", description: "Радиус Hero Actor Profile и текущая высота низа actor над землёй.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.actor, shape: "line" },
    { id: "grass_contact_reach", label: "Height reach", description: "Цилиндр радиуса и высоты min_reach_h, внутри которого контакт записывает pressure; шкалы высоты и давления рядом показывают текущее заполнение.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.reach, shape: "volume" },
    { id: "grass_contact_forward", label: "Forward", description: "Направление, которое записывается в trail.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.forward, shape: "line" },
    { id: "grass_contact_front", label: "Front fade", description: "Зона упреждающего фронта speed × front_fade перед героем: давление здесь разгорается заранее.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.front, shape: "area" },
    { id: "grass_contact_pressure_fill", label: "Stamp gradient", description: "Градиентный диск фактической силы записи на земле, как falloff-кисть в редакторах террейна: розовое тело следа (ядро → мягкий край) и бирюзовый сектор упреждения по ходу движения — направление вперёд/в стороны читается по цвету. Кликабельный канал; scatter-шум и повторные проходы поверх не показываются.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure, shape: "area" },
    { id: "grass_contact_pressure_gauge", label: "Pressure", description: "Текущий stamp force; две засечки показывают начало и полную силу цветовой реакции.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure, shape: "line" },
];

export const GRASS_INTERACTION_PULSE_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    { id: "grass_contact_trail", label: "Trail", description: "Production trail-memory и фактическая сила применения изгиба.", color: "#2d8fff", shape: "area" },
    { id: "grass_contact_pressure", label: "Pressure", description: "Сохранённый peak давления в production trail atlas.", color: "#ffb746", shape: "area" },
    { id: "grass_contact_fresh", label: "Fresh", description: "Свежий контакт, который может стать seed нового островного эффекта.", color: "#ffffff", shape: "point" },
    { id: "grass_contact_output", label: "Pulse", description: "Фактический выход короткого локального Pressure Pulse.", color: "#ca48ff", shape: "area" },
];

export const GRASS_INTERACTION_ISLAND_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    { id: "grass_island_passable", label: "Mask", description: "Production Density × Ground Mask, по которой разрешено распространение.", color: "#464c52", shape: "area" },
    { id: "grass_island_reachable", label: "Island", description: "Связная область, достижимая от текущего seed в пределах radius/life.", color: "#529167", shape: "area" },
    { id: "grass_island_seed", label: "Seed / Reach", description: "Свежий контакт и его кольца: radius, полная сила, внешний spatial falloff и фактический reach.", color: "#ffffff", shape: "point" },
    { id: "grass_island_frontier", label: "Front", description: "Следующие клетки production-фронта распространения.", color: "#2de2ff", shape: "line" },
    { id: "grass_island_active", label: "Output", description: "Текущая интенсивность, которую читает шейдер травы.", color: "#ca48ff", shape: "area" },
];

export const GRASS_CAMERA_TILES_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "grass_camera_tiles_near",
        label: "Near",
        description: "Полная planned-зона Near (геометрия 10 сегментов). При включённой вертикали тем же цветом рисуется рамка Y-границы near end.",
        color: GRASS_CAMERA_TILES_DEBUG_COLORS.near,
        shape: "area",
    },
    {
        id: "grass_camera_tiles_mid",
        label: "Mid",
        description: "Полная planned-зона Mid, независимо от frustum и density (5 сегментов). Тем же цветом — рамка Y-границы fit end.",
        color: GRASS_CAMERA_TILES_DEBUG_COLORS.mid,
        shape: "area",
    },
    {
        id: "grass_camera_tiles_far",
        label: "Far",
        description: "Полная planned-зона Far, включая пустые клетки (2 сегмента). Тем же цветом — рамка Y-границы far end; прозрачность рамок падает с высотой.",
        color: GRASS_CAMERA_TILES_DEBUG_COLORS.far,
        shape: "area",
    },
];

export const GRASS_GUI = {
    folder: "Grass",
    accent: GRASS_VISUAL_TOKENS.accent,
    enabled: "enabled",
    bladeRenderFolder: "Blade Renderer",
    energyTransferFolder: "Energy Transfer",
    surfaceLayoutFolder: "Surface Layout",
    renderWindow: "render window",
    centerWindow: "center window",
    borderBlend: "border blend",
    cameraTiles: "camera tiles",
    cameraTilesExperimental: "experimental N/M/F",
    organicRoots: "organic roots",
    cameraTilesMidWindow: "mid window",
    nearWindow: "near window",
    farWindow: "far window",
    nearPerChunk: "near / chunk",
    midPerChunk: "mid / chunk",
    farPerChunk: "far / chunk",
    centerPerChunk: "center / chunk",
    outerPerChunk: "outer / chunk",
    transitionBlend: "transition blend, ch",
} as const;

/**
 * Единственный UI-descriptor компактной Grass-проекции Quick Controls.
 * Quick не придумывает собственные labels/ranges; production GUI использует
 * те же канонические limits из Grass config.
 */
export const GRASS_QUICK_FIELDS = {
    islandSurfaceEnabled: { label: "Grass on Islands" },
    distribution: {
        label: "Distribution",
        options: [[false, "All"], [true, "Density"]] as const,
    },
    groundMask: {
        label: "Ground mask",
        options: [["off", "Off"], ["replace", "Height"], ["multiply", "Height×Density"]] as const,
    },
    densityQuality: {
        label: "Quality",
        options: Object.entries(GRASS_DENSITY_QUALITY_OPTIONS)
            .map(([label, value]) => [value, label] as const),
    },
    effects: { label: "Effects" },
    windEnabled: { label: "Grass Wind" },
    pressurePulseEnabled: { label: "Pressure Pulse" },
    islandInfluenceEnabled: { label: "Island Influence" },
    windGlowEnabled: { label: "Wind Glow" },
    windLocalSpeed: { label: "Local speed", min: 0, max: 20, step: 0.01 },
    windBendGain: { label: "Bend, rad", min: 0, max: Math.PI / 3, step: 0.001 },
    pressurePulseMix: { label: "Pressure mix", ...GRASS_TRAIL_LIMITS.pulseMix },
    islandInfluenceRadius: { label: "Island radius", ...GRASS_TRAIL_LIMITS.islandRadius },
    islandInfluenceSpeed: { label: "Island speed", ...GRASS_TRAIL_LIMITS.islandSpeed },
    islandInfluenceMix: { label: "Island mix", ...GRASS_TRAIL_LIMITS.islandMix },
} as const;

export const GRASS_ROOT_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает весь Grass runtime: наземные и островные instance layers, interaction и художественные реакции. При выключении настройки сохраняются для следующего включения." },
    { name: "Distribution", fieldHelp: false, desc: "Определяет, где разрешены canonical roots: собственная Density Map может дополнительно пересекаться с общей Height Alpha поверхности." },
    { name: "Chunk Layout", fieldHelp: false, desc: "Управляет одним Grass-owned окном Near/Mid/Far, плотностью на чанк, frustum visibility и мягким streaming/LOD переходом." },
    { name: "Blade Renderer", fieldHelp: false, desc: "Настраивает геометрию одной травинки и её базовый Texture, Gradient или Outline вид без изменения распределения roots." },
    { name: "Energy Transfer", fieldHelp: false, desc: "Хранит канонический тайминг и направление будущей встречи energy-частицы с окраской травинки. Остальные эффекты переходят сюда по ссылке и не копируют эти значения." },
    { name: "Interaction / Wind", fieldHelp: false, desc: "Interaction хранит bounded след контакта, Grass Wind читает локальный или общий World Wind. Оба слоя используют уже размещённые roots и не создают второй мир." },
    { name: "performance", fieldHelp: false, desc: "Главная стоимость GPU — submitted instances × сегменты Near/Mid/Far. CPU и память зависят от candidate roots, Density compaction, interaction atlas и временных streaming records." },
];

export const GRASS_DISTRIBUTION_INFO: ConfigDescriptionItem[] = [
    { name: "Density Map", fieldHelp: false, desc: "Grass-owned бесшовная карта сначала прореживает candidate roots внутри активного chunk-window." },
    { name: "Ground Height Mask", fieldHelp: false, desc: "Опционально заменяет или пересекает Density Map с общей Height Alpha MorphMesh/WorldField. Отображение MorphMesh на эту маску не влияет." },
    { name: "data flow", fieldHelp: false, desc: "Обе маски работают до GPU allocation. Debug-карты только показывают production-данные и не создают второй config или вторую density texture." },
];

export const GRASS_BLADE_RENDERER_INFO: ConfigDescriptionItem[] = [
    { name: "render path", fieldHelp: false, desc: "Настройки одной инстансированной травинки. Geometry меняет её размер, Base Style выбирает один базовый material path; распределение и chunk identity остаются прежними." },
];

export const GRASS_ENERGY_TRANSFER_INFO: ConfigDescriptionItem[] = [
    {
        name: "contract",
        fieldHelp: false,
        desc: "Grass владеет фазой передачи энергии внутрь одной травинки. EnergyFlow и будущие эффекты читают эти значения через read-only surface port; их GUI показывает только ссылку на эту каноническую Folder.",
    },
    {
        name: "render state",
        fieldHelp: false,
        desc: "На этом этапе группа публикует контракт и target metadata, но ещё не меняет Grass shader. Поэтому отдельные Enable и D появятся только вместе с реальным render/debug consumer.",
    },
    {
        name: "duration",
        label: "Длительность переноса",
        desc: "Время в секундах, за которое фронт окраски проходит выбранный участок травинки после прибытия energy-частицы.",
        showInInfo: false,
    },
    {
        name: "flow",
        label: "Направление заливки",
        desc: "Выбирает движение фронта: от кончика к корню, от корня к кончику либо встречу частицы и окраски в одной точке.",
        bullets: [
            "Tip → Root — частица приходит к кончику, фронт идёт вниз.",
            "Root → Tip — фронт поднимается к кончику и совпадает с приходом частицы.",
            "Meet — частица и фронт сходятся в meet_at.",
        ],
        showInInfo: false,
    },
    {
        name: "meet_at",
        label: "Точка встречи",
        desc: "Нормализованная высота встречи в режиме Meet: 0 — корень, 1 — кончик травинки.",
        showInInfo: false,
    },
];

export const GRASS_SHAPE_INFO: ConfigDescriptionItem[] = [
    { name: "blade_w", desc: "Ширина одной травинки до шейдерных изгибов." },
    { name: "blade_h", desc: "Базовая высота одной травинки до ветра, контакта и LOD-переходов." },
];

export const GRASS_VISUAL_DEPTH_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает A1-разнообразие формы, natural edge и дешёвую внутреннюю светотень. Root identity, LOD и chunk lifecycle не меняются." },
    { name: "fast_orientation", desc: "A/B алгоритма ориентации. On — дешёвый hemisphere-correct NLERP; Off — прежний quaternion SLERP. Переключатель работает независимо от Visual Depth enabled." },
    { name: "height_scale", desc: "Интервал стабильного множителя высоты. Значение детерминировано seed конкретного root и не меняется при WORLD_SCROLL." },
    { name: "width_scale", desc: "Интервал стабильного множителя ширины, декоррелированный от высоты без нового instance attribute." },
    { name: "natural_edge", desc: "Уменьшает только высоту на природной Density × Ground Mask границе. Технические LOD/chunk/window границы не участвуют." },
    { name: "density_range", desc: "Интервал retained effective density, в котором natural edge плавно переходит от min_height к полной высоте." },
    { name: "min_height", desc: "Минимальная доля высоты травинки на самом слабом природном краю." },
    { name: "texture_contrast", desc: "Контраст уже существующей texture detail без второй выборки текстуры." },
    { name: "root_ao", desc: "Сила мягкого затемнения нижней части Texture/Gradient blade до цветовых эффектов." },
    { name: "ao_height", desc: "Нормализованная высота, на которой заканчивается затемнение корня." },
    { name: "side_light", desc: "Сила дешёвой world-stable боковой светотени по ориентации плоскости. Это shader shading, не второй Light и не shadow pass." },
    { name: "light_direction", desc: "Горизонтальное направление художественного бокового света в градусах; не меняет канонический свет MorphMesh." },
];

export const GRASS_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    { name: "type", desc: "Явно выбирает один базовый вид: Texture, Gradient Fill или Outline. Неактивные настройки скрываются, но их значения сохраняются." },
    { name: "bottom", desc: "Нижний цвет градиентной заливки травы." },
    { name: "top", desc: "Верхний цвет градиентной заливки травы." },
];

export const GRASS_OUTLINE_INFO: ConfigDescriptionItem[] = [
    { name: "outline_w", desc: "Толщина линии окантовки по alpha-маске травинки." },
    { name: "outline", desc: "Основной цвет контура." },
    { name: "glow", desc: "Цвет свечения вдоль контура. Используется поверх обычного цвета окантовки." },
];

export const GRASS_RENDER_MODES_INFO: ConfigDescriptionItem[] = [
    { name: "Ambient Pulse (Legacy)", desc: "Самостоятельная декоративная цветовая волна. Она не является контактом с ветром и использует собственное непрерывное время." },
    { name: "Wind Glow", desc: "Подсветка реальной фазы ветрового изгиба: фронт волны красит кончики в down_color, обратный склон — в up_color." },
    { name: "Pressure Pulse", desc: "Локальная контактная заливка читает production trail/pressure, но меняет только цвет травинки." },
    { name: "Island Influence", desc: "Распространяет свой фоновый цвет по связной Density × Ground Mask. Реальный Pressure Contact имеет приоритет в зоне перекрытия." },
    { name: "mix order", fieldHelp: false, desc: "Сначала к Blade Renderer подмешивается Ambient, затем Wind Glow. Pressure и Island сводятся в один bounded-слой с приоритетом локального контакта, поэтому стык не удваивает яркость." },
];

export const GRASS_ANIMATION_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает старую ambient-анимацию поверх травы или окантовки. Она не зависит от World Wind и не обозначает физический контакт." },
    { name: "color", desc: "Цвет анимируемого свечения." },
    { name: "mix", desc: "Сила подмешивания анимационного цвета к текущему виду травы." },
    { name: "dur", desc: "Длительность одной волны анимации." },
    { name: "pause", desc: "Пауза между волнами анимации." },
    { name: "soft", desc: "Мягкость фронта анимационной волны." },
    { name: "scatter", desc: "Неровность и шумность распространения анимации по полю." },
];

export const GRASS_WIND_GLOW_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает подсветку фактически применённого изгиба resolved Grass Wind. Яркость и неравномерность повторяют текущий наклон травинок; Wind/Consumer Off даёт ноль." },
    { name: "down / up", desc: "Цвет текущего изгиба: down используется, пока давление растёт, up — когда тот же изгиб отпускает травинку обратно." },
    { name: "mix", desc: "Сила подмешивания подсветки к текущему рендеру травы или outline." },
    { name: "threshold", desc: "Минимальная относительная сила текущего изгиба, с которой появляется подсветка. Больше значение оставляет только самые согнутые травинки фронта." },
    { name: "soft", desc: "Мягкость проявления вокруг threshold и перехода между цветами down/up." },
    { name: "echo", desc: "Расстояние по wind phase для определения направления изменения: прижимает ветер травинку или она возвращается. На яркость текущего наклона не влияет." },
    { name: "tip", desc: "С какой высоты травинки начинается подсветка. 0 красит почти всю травинку, 0.7-0.9 оставляет только кончики." },
];

export const GRASS_INTERACTION_PULSE_INFO: ConfigDescriptionItem[] = [
    { name: "enable", desc: "Включает цветовую реакцию только на фактический контакт коллайдера. Predictive front может заранее наклонить траву, но не красит её." },
    {
        name: "sync",
        fieldHelp: false,
        desc: "Синхрон «прижимание ↔ заливка». Режим Press синхронен по построению: краска повторяет применённый изгиб. В режиме Impulse travel по умолчанию связан с Timing/open, fade — с Timing/close; ручная правка числа отвязывает его, ↺ возвращает связь, ↗ ведёт к источнику. Графики bend applied и paint output ниже показывают обе кривые в одной точке контакта.",
    },
    {
        name: "mode",
        label: "Механизм закраски",
        desc: "Выбирает, чем управляется цвет контакта.",
        bullets: [
            "Press — состояние: краска ровно повторяет, насколько трава прижата сейчас (растёт с open, гаснет с close). pressure задаёт порог и полную силу; travel/fade/soft не участвуют и скрыты",
            "Impulse — событие: разовый конверт по касанию, заливка проходит от кончика вниз за travel и гаснет за fade",
            "в обоих режимах красится только фактический контакт — зона упреждения впереди не краснеет",
        ],
    },
    { name: "color / mix", desc: "Собственный цвет контактной заливки и сила его подмешивания. В Outline цвет проходит только по видимой окантовке, в Fill — по всей травинке." },
    {
        name: "travel",
        label: "Проход заливки",
        desc: "Время, за которое заливка проходит от кончика к основанию травинки. По умолчанию связан с Timing/open, чтобы краска входила с той же скоростью, что изгиб.",
    },
    {
        name: "fade",
        label: "Затухание заливки",
        desc: "Время затухания после завершения прохода. По умолчанию связан с Timing/close, чтобы краска не исчезала раньше, чем трава поднимется.",
    },
    { name: "soft", desc: "Мягкость вертикальной границы заливки вдоль стебля." },
    { name: "pressure", desc: "Интервал силы: min начинает цветовую реакцию, max даёт полную. Он одинаково управляет локальным Pulse и силой seed для Island Influence." },
    { name: "D", desc: "Включает карту Contact Trail в общем Debug Map Dock. Цветовые строки легенды независимо скрывают trail, pressure, fresh seed и фактический output." },
    { name: "pressure contract", fieldHelp: false, desc: "Рост сохранённого pressure ведёт заливку от кончика вниз уже во время контакта. После выхода из контакта age завершает проход и запускает собственное затухание." },
];

export const GRASS_INTERACTION_PULSE_MONITORS: MonitorListItem[] = [
    { key: "pulse_enabled", label: "enabled", view: "graph", min: 0, max: 1 },
    { key: "pulse_peak", label: "source peak", view: "graph", min: 0, max: 1 },
    { key: "pulse_pressure_k", label: "pressure k", view: "graph", min: 0, max: 1 },
    { key: "pulse_age", label: "source age", view: "graph", min: 0, max: 4 },
    { key: "pulse_fill", label: "fill", view: "graph", min: 0, max: 1 },
    { key: "pulse_bend_applied", label: "bend applied", view: "graph", min: 0, max: 1 },
    { key: "pulse_output", label: "paint output", view: "graph", min: 0, max: 1 },
    { key: "pulse_pixels", label: "source px", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
];

export const GRASS_INTERACTION_ISLAND_INFO: ConfigDescriptionItem[] = [
    {
        name: "system",
        fieldHelp: false,
        desc: "Свежий production-контакт запускает цветовую волну по связной Density × Ground Mask. Она меняет только материал травы и не ограничивает героя, trail или геометрию.",
    },
    {
        name: "composition",
        fieldHelp: false,
        desc: "Island Influence является фоновым слоем: в реально придавленной траве приоритет остаётся у локального Pressure Pulse, поэтому цвета не складываются выше допустимой яркости.",
    },
    {
        name: "cost",
        fieldHelp: false,
        desc: "CPU-фронт работает событийно до 30 Hz. При выключении полноразмерное поле и texture освобождаются, остаётся только 1×1 fallback.",
    },
];

export const GRASS_INTERACTION_ISLAND_PROPAGATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "propagation",
        fieldHelp: false,
        desc: "Фронт идёт по реальному пути связной маски. Его максимальная дальность равна min(radius, speed × life).",
    },
    { name: "radius", showInInfo: false, desc: "Максимальная дальность цветовой волны от seed в world units. Параметр не влияет на движение героя и форму травы." },
    { name: "speed", showInInfo: false, desc: "Скорость продвижения фронта по связным клеткам в world units/sec. Больше значение быстрее зажигает удалённые участки." },
    { name: "life", showInInfo: false, desc: "Временной предел распространения фронта. Если speed × life меньше radius, именно life раньше остановит волну." },
];

export const GRASS_INTERACTION_ISLAND_ENVELOPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "envelope",
        fieldHelp: false,
        desc: "Временная огибающая управляет появлением и уходом каждой клетки, а edge fade отдельно уменьшает максимальную силу у внешней границы волны.",
    },
    { name: "fade_in", label: "Появление", showInInfo: false, desc: "Линейное время разгорания клетки после прихода фронта. Убирает мгновенную вспышку на первом кадре контакта." },
    { name: "edge_fade", label: "Внешний градиент", showInInfo: false, desc: "Ширина внешнего пространственного пояса в world units. Внутри него достижимая максимальная яркость линейно падает от полной до нулевой." },
    { name: "release", label: "Уход", showInInfo: false, desc: "Линейное время исчезновения клетки после завершения её появления и прохода заливки от кончика к основанию." },
];

export const GRASS_INTERACTION_ISLAND_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "appearance",
        fieldHelp: false,
        desc: "Собственный цвет и общий коэффициент слоя применяются после spatial/time envelope; локальный Pressure Pulse сохраняет приоритет.",
    },
    { name: "color", fieldHelp: true, showInInfo: false, desc: "Цвет фоновой островной волны до смешивания с локальным Pressure Pulse." },
    { name: "mix", showInInfo: false, desc: "Максимальная сила подмешивания Island Influence к текущему Blade Renderer." },
];

export const GRASS_INTERACTION_ISLAND_DIAGNOSTICS_INFO: ConfigDescriptionItem[] = [
    {
        name: "runtime",
        fieldHelp: false,
        desc: "Метрики создаются только пока открыт этот Info. D и его легенда отдельно управляют production mask, reachable area, seed, frontier и фактическим shader output в Debug Map Dock.",
    },
];

export const GRASS_INTERACTION_ISLAND_SPREAD_MONITORS: MonitorListItem[] = [
    { key: "spread_enabled", label: "enabled", view: "graph", min: 0, max: 1 },
    { key: "spread_circles", label: "circles", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_seed_cells", label: "seed cells", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_reachable_cells", label: "reachable", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_active_cells", label: "active cells", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_frontier_cells", label: "frontier", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_max_output", label: "max output", view: "graph", min: 0, max: 1 },
    { key: "spread_update_ms", label: "update ms", view: "graph", min: 0, max: 8 },
];

export const GRASS_INTERACTION_ISLAND_SPACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "space",
        fieldHelp: false,
        desc: "Связность читает production Density × Ground Mask. Окно карты наследуется от Interaction / Space / ch_size; кнопка ↗ ведёт к этому владельцу.",
    },
    { name: "connect", showInInfo: false, desc: "Порог проходимости effective Density × Ground Mask. Повышение значения разрывает слабые перешейки; нулевые разрывы волна не пересекает." },
    {
        name: "cells_ch",
        label: "Клеток на чанк",
        showInInfo: false,
        desc: "Плотность клеток карты волны на один чанк окна. 0 = авто: берётся samples_per_chunk из Density Map.",
        bullets: [
            "итоговое разрешение = чанки окна × клетки, потолок 256",
            "потолок уменьшает клетки-на-чанк, сохраняя кратность чанку — иначе сдвиг окна стирал бы волну",
        ],
    },
];

export const GRASS_INTERACTION_ISLAND_SPACE_MONITORS: MonitorListItem[] = [
    { key: "spread_window_world", label: "window wu", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "spread_resolution", label: "resolution", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "spread_cell_world", label: "cell world", format: (v: number) => Number(v || 0).toFixed(4) },
    { key: "spread_radius", label: "radius", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "spread_reach_world", label: "reach wu", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "spread_full_reach_world", label: "full color wu", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "spread_mask_coverage", label: "mask coverage", view: "graph", min: 0, max: 1 },
];

export const GRASS_INTERACTION_INFO = {
    root: [
        { name: "enable", desc: "Включает trail-memory и применение следа к траве." },
        { name: "contract", desc: "Grass всегда читает Hero Actor Profile, когда герой публикует размеры контакта. Для других actors без профиля автоматически остаётся базовый Contact Footprint; отдельного Legacy mode больше нет." },
    ] as ConfigDescriptionItem[],
    space: [
        { name: "atlas compose", fieldHelp: false, desc: "Сборка атласа всегда инкрементальная (Dirty Chunks): CPU очищает и пересобирает только занятые/изменившиеся тайлы, при неподвижном пустом окне работа нулевая. Приёмка A/B пройдена — RGBA идентичен эталонному Full Atlas, переключателя больше нет; в Three r169 GPU upload DataTexture остаётся полным." },
        { name: "ch_size", desc: "Размер окна памяти trail вокруг героя. Больше окно дольше удерживает длинный хвост." },
        { name: "resolution", desc: "Разрешение debug/trail-карты. Больше значение даёт чище след, но тяжелее память и sampling." },
    ] as ConfigDescriptionItem[],
	shape: [
		{ name: "Contact Footprint", desc: "Общая форма записи следа. min_radius, min_edge и min_reach_h задают нижнюю границу, а Hero Actor Profile может сделать контакт больше." },
		{ name: "min_radius / scatter", desc: "Минимальный радиус полной силы и стабильная вариация контактной маски." },
		{ name: "min_radius", label: "Радиус ядра", desc: "Минимальный радиус полной силы записи; Hero Actor Profile может увеличить его.", showInInfo: false },
		{ name: "scatter", label: "Вариация края", desc: "Стабильный текстельный шум радиуса — «рваный» живой край вместо идеального круга.", showInInfo: false },
		{
			name: "min_edge",
			label: "Мягкость края",
			desc: "Ширина пояса спада силы за радиусом в world units: внутри min_radius сила 1, дальше smoothstep до нуля на min_radius + min_edge. Это «hardness» кисти как в редакторах террейна: чем шире пояс относительно радиуса, тем мягче ложится и закрашивается след.",
			bullets: [
				"жёсткая кисть: min_edge ≈ 0.1–0.3 × min_radius — след со штампованной границей",
				"мягкая кисть: min_edge ≈ 0.7–1.0 × min_radius — плавное растекание в стороны",
				"градиент виден в Contact Footprint D: кольцо Core → кольцо Soft edge и заливка Stamp gradient между ними",
			],
		},
		{
			name: "front_fade",
			label: "Упреждение фронта",
			desc: "Время разгорания переднего края (сек). Зона speed × front_fade перед героем начинает пригибаться заранее, поэтому фронт не вспыхивает резко даже на большой скорости: длина зоны растёт вместе со скоростью, а время разгорания остаётся постоянным.",
			bullets: [
				"0 — упреждение выключено, край входит только через мягкость min_edge и время open",
				"больше значение — длиннее плавная зона перед героем и заметнее «предчувствие» травы",
				"на месте зона исчезает: без скорости упреждать нечего",
			],
		},
		{ name: "c_back", label: "Ширина центра", desc: "Ширина центрального канала classic-следа. Меньше значение сильнее разводит траву в стороны." },
		{ name: "spread / thin", desc: "Вторая вариация формы. При росте скорости сильнее раскрывает след влево и вправо и сужает центр." },
		{ name: "spread", label: "Разлёт в стороны", desc: "Сила скоростной вариации следа: трава расходится влево и вправо от хода движения.", showInInfo: false },
		{ name: "thin", label: "Узость центра", desc: "Заужает центральный канал расходящейся вариации следа.", showInInfo: false },
		{ name: "min_reach_h", label: "Высота реакции", desc: "Минимальная высота входа pressure. На этой высоте сила 0, у поверхности сила 1; масштаб Actor применяется до сравнения с этой нижней границей." },
		{ name: "pressure", label: "Сила записи", desc: "Базовая сила записи trail-memory. Итоговый stamp дополнительно учитывает высоту контакта и Actor pressure_k; world-debug показывает уже рассчитанный результат." },
		{ name: "max_tilt", label: "Макс. наклон", desc: "Максимальный угол итоговой примятой позы травинки. Он не меняет trail-memory, radius или pressure, а только визуальное применение сохранённого следа." },
		{ name: "D", desc: "Один master контактной отладки: двухцветный диск Stamp gradient рисует Grass, а кольца, цилиндр высоты реакции, вектора и заполняемые шкалы — общий Debug Gizmo host (датумы не дублируются). Кликабельная строка легенды Stamp gradient выключает заливку отдельно — в том числе из агрегированной легенды у корневого D всей Grass." },
    ] as ConfigDescriptionItem[],
    actor: [
        { name: "Actor Auto", desc: "Автонастройка от Hero Actor Profile. Размеры героя объединяются с нижними границами Contact Footprint, поэтому малый actor-collider не выключает видимое пригибание травы." },
        { name: "radius_k / height_k", desc: "Масштабирует измеренные ширину и высоту actor-contact. Высота поверхности берётся в фактической точке контакта впереди героя." },
        { name: "pressure_k / edge_k", desc: "Глобальный gain силы и мягкости края записи. Обычно достаточно трогать только эти четыре actor-поля." },
        { name: "resolved", desc: "resolved_* и overlap ниже показывают реальные значения, которыми этот кадр пишет trail." },
    ] as ConfigDescriptionItem[],
	response: [
		{
			name: "open",
			label: "Время входа",
			desc: "Время мягкого набора новой силы. Больше значение медленнее пригибает новую траву, но не продлевает уже записанный след.",
			bullets: [
				"симптом «трава ложится рывком при подходе»: увеличь open до 0.35–0.6",
				"вход дополнительно сглаживает front_fade: зона упреждения уже пригибает траву до прихода полного контакта",
				"итоговый вход виден в Stamp gradient: диск показывает форму, а open — скорость её проявления во времени",
			],
		},
		{
			name: "turn",
			label: "Время разворота",
			desc: "Время разворота сохранённого направления при смене движения или повороте на месте.",
			bullets: [
				"симптом «трава дёргается при повороте»: увеличь turn до 0.8–1.2",
				"направление разворачивается угловой интерполяцией; сила при этом не сбрасывается",
			],
		},
		{ name: "close", label: "Время восстановления", desc: "Время визуального восстановления после последнего касания. Cleanup получает внутренний хвост и не обрывает последний texel одновременно с fade." },
		{ name: "speed", label: "Порог скорости формы", desc: "Интервал скорости, по которому считается speed_k = smoothstep(min, max, speed). Именно speed_k смешивает classic и split-вариации." },
    ] as ConfigDescriptionItem[],
	debug: [
		{ name: "D", desc: "Включает существующий 3D preview-plane, реальные границы trail-чанков и height meter. Contact Footprint D и 2D Contact/Island карты остаются независимыми." },
		{ name: "mix_dbg / mix / trail_only", desc: "Debug-only override: фиксирует процент применения и позволяет смотреть чистую trail-позу без ветра. Эти поля не меняют записанную карту." },
        { name: "plane_h", desc: "Высота debug-plane над поверхностью. Увеличивай, если плоскость пересекается с рельефом." },
        { name: "opacity", desc: "Прозрачность debug-plane." },
        { name: "view", desc: "applied показывает реальную силу влияния на траву; direction — направление; stored/age/time_left/raw нужны для диагностики trail-memory." },
        { name: "dbg_h / dbg_h_k", desc: "Текущая высота героя над поверхностью и линейный коэффициент применения pressure от r_height до земли." },
        { name: "dbg_speed / dbg_spd_k / dbg_force / dbg_hold", desc: "Живые значения скорости, speed-blend, итоговой силы stamp и stationary hold-режима." },
        { name: "field/carry logs", desc: "Числа ниже показывают две конкурирующие системы координат. field_* — запись trail, carrier_* — применение к траве. Если local_* уплывают при стоянии на месте, найден доменный сдвиг." },
        { name: "root/center drift", desc: "root_delta_* = разница между visual flow и trail root shift. center_delta_* = разница между старой и новой формулой центра окна. Если одна из длин растёт вместе с движением, найден источник scale-сдвига." },
        { name: "window ratio", desc: "grass_win / trail_win показывает, не возникает ли скрытый scale из-за разных размеров окна травы и trail-окна." },
        { name: "height meter", desc: "При включенном Interaction Debug рядом с героем рисуется world-space meter от земли до активной высоты реакции. Он показывает, какой участок высоты уже включает pressure." },
    ] as ConfigDescriptionItem[],
} as const;

export const GRASS_INTERACTION_SPACE_MONITORS: MonitorListItem[] = [
    { key: "atlas_requested_resolution", label: "requested res", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_resolution", label: "effective res", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_chunk_resolution", label: "res / chunk", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_retained_chunks", label: "retained chunks", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_visible_chunks", label: "visible chunks", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_dirty_chunks", label: "updated tiles", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_pixels_written", label: "CPU pixels", format: (v: number) => String(Math.max(0, Math.round(Number(v) || 0))) },
    { key: "atlas_upload_kb", label: "GPU upload, KiB", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "atlas_compose_ms", label: "compose ms", view: "graph", min: 0, max: 8 },
];

export const GRASS_RESPONSE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "speed_k", view: "graph", min: 0, max: 1 },
];

export const GRASS_SHAPE_GRAPH_MONITORS: MonitorListItem[] = [
    { key: "height_above", label: "h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "h_k", view: "graph", min: 0, max: 1 },
    { key: "height_overlap", label: "overlap", view: "graph", min: -1, max: 3 },
    { key: "grass_react_h", label: "grass_h", view: "graph", min: 0, max: 3 },
    { key: "resolved_radius", label: "radius", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_softness", label: "soft", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_pressure", label: "press", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "front_len", label: "front", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const GRASS_DEBUG_INFO_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "dbg_speed", view: "graph", min: 0, max: 6 },
    { key: "speed_blend", label: "dbg_spd_k", view: "graph", min: 0, max: 1 },
    { key: "height_above", label: "dbg_h", view: "graph", min: 0, max: 3 },
    { key: "height_factor", label: "dbg_h_k", view: "graph", min: 0, max: 1 },
    { key: "actor_bottom_h", label: "actor_bottom", view: "graph", min: 0, max: 3 },
    { key: "actor_height", label: "actor_h", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "actor_radius", label: "actor_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "actor_pressure", label: "actor_p", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_radius", label: "res_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_softness", label: "res_soft", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolved_pressure", label: "res_p", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "grass_react_h", label: "grass_h", view: "graph", min: 0, max: 3 },
    { key: "height_overlap", label: "overlap", view: "graph", min: -1, max: 3 },
    { key: "stamp_force", label: "dbg_force", view: "graph", min: 0, max: 1 },
    { key: "static_hold", label: "dbg_hold", view: "graph", min: 0, max: 1 },
    { key: "contact_field_x", label: "field_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "contact_field_z", label: "field_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "mesh_field_x", label: "mesh_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "mesh_field_z", label: "mesh_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_field_x", label: "win_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_field_z", label: "win_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_x", label: "flow_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_z", label: "flow_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "carrier_contact_x", label: "carry_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "carrier_contact_z", label: "carry_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_legacy_x", label: "ctr_old_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_legacy_z", label: "ctr_old_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_carrier_x", label: "ctr_new_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_carrier_z", label: "ctr_new_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_legacy_x", label: "loc_old_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_legacy_z", label: "loc_old_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_carrier_x", label: "loc_new_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_carrier_z", label: "loc_new_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "interaction_root_x", label: "trail_root_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "interaction_root_z", label: "trail_root_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_x", label: "root_dx", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_z", label: "root_dz", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "root_delta_len", label: "root_d", view: "graph", min: 0, max: 20 },
    { key: "center_delta_x", label: "ctr_dx", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_delta_z", label: "ctr_dz", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "center_delta_len", label: "ctr_d", view: "graph", min: 0, max: 20 },
    { key: "grass_window", label: "grass_win", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "trail_window", label: "trail_win", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "window_ratio", label: "win_k", format: (v: number) => Number(v || 0).toFixed(4) },
];

export const GRASS_WIND_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "Включает художественный wind-adapter травы. Consumer mode в World Wind выбирает источник, а этот флаг разрешает или полностью останавливает изгиб и Wind Glow." },
    { name: "source contract", fieldHelp: false, desc: "Local сохраняет художественный Morph/Grass вход; World использует resolved World Wind; Blend соединяет их по consumer mix. Legacy масштабирует bend_gain, Loaded Wind Pose читает итоговую physical speed." },
    { name: "pose contract", fieldHelp: false, desc: "Loaded Wind Pose отделяет постоянную ветровую нагрузку от порывов: сильный непрерывный ветер удерживает траву в наклонённом равновесии, а контакт героя остаётся отдельной финальной позой." },
    { name: "world lock", fieldHelp: false, desc: "Процедурная волна всегда использует тот же WorldField shift, что и корни. Удалённый flow_follow больше не может скользить относительно травы." },
];

export const GRASS_WIND_LOCAL_INFO: ConfigDescriptionItem[] = [
    { name: "local_direction_deg", label: "Локальное направление", desc: "Направление Local-входа в градусах: 0 идёт по +X, 90 — по +Z. Активный Morph Environment / Surface Legacy Wind может заменить его только в Local/Blend." },
    { name: "local_speed", label: "Локальная скорость", desc: "Физическая скорость Local-входа в world units/sec. В World она не участвует; в Blend передаётся World Wind как локальная ветка." },
];

export const GRASS_WIND_LOADED_POSE_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", label: "Loaded Wind Pose", desc: "A/B-переключатель нового отклика. Off сохраняет прежний direct-bend и старые Elastic Return настройки без изменения результата." },
    { name: "max lean, deg", label: "Максимальный наклон", desc: "Предельный угол ветровой позы в градусах. Значение ограничено 82°, чтобы верх травинки не проходил через землю." },
    { name: "full lean speed", label: "Скорость полного наклона", desc: "Физическая скорость ветра, при которой постоянная нагрузка почти достигает Max Lean. Ниже неё используется плавный smoothstep." },
    { name: "gust motion", label: "Движение порывов", desc: "Ширина движения вокруг нагруженного равновесия. Даже при 1 сильный непрерывный ветер не возвращает траву полностью вертикально." },
    { name: "spring", label: "Упругость", desc: "Сила одного ограниченного возвратного импульса после спада локального порыва. Возврат идёт к текущей ветровой позе, а не к вертикали." },
    { name: "composition", fieldHelp: false, desc: "Высота и стабильный root-вариант автоматически меняют податливость отдельных травинок. Density, chunk, LOD и camera window в отклик не входят." },
    { name: "cost", fieldHelp: false, desc: "Режим использует существующую world-stable noise-выборку; Spring выше нуля добавляет одну previous-phase выборку. Новых texture, pass, draw call и CPU-state нет." },
];

export const GRASS_WIND_LEGACY_RESPONSE_INFO: ConfigDescriptionItem[] = [
    { name: "bend, rad", label: "Изгиб", desc: "Базовый угол отклонения в радианах. Итоговый угол жёстко ограничен 60°, поэтому сильный World Wind больше не переворачивает травинку." },
    { name: "variation", label: "Неравномерность", desc: "0 даёт одинаковый изгиб всему фронту, 1 полностью использует локальную simplex-вариацию. Это безопасная замена технического noise_bias." },
    { name: "compatibility", fieldHelp: false, desc: "Эта группа используется только при Loaded Wind Pose Off и сохраняет поведение старых Project Save." },
];

export const GRASS_WIND_ELASTIC_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", label: "Elastic Return", desc: "Экспериментальный A/B-слой возврата. Off сохраняет прежний прямой изгиб и не выполняет дополнительную noise-выборку; старые пресеты всегда открываются с Off." },
    { name: "elasticity", label: "Упругость", desc: "Сила короткого перегиба против направления ветра после спада локального порыва. 0 убирает перегиб, 1 даёт самый заметный возврат." },
    { name: "damping", label: "Затухание", desc: "Гашение возврата. 0 даёт более широкий и живой импульс, 1 быстро возвращает травинку к обычному ветровому изгибу." },
    { name: "cost", fieldHelp: false, desc: "On добавляет одну детерминированную simplex-выборку в vertex shader. Новых texture, pass, draw call, CPU-state или root/chunk rebuild нет." },
];

export const GRASS_WIND_ADVANCED_INFO: ConfigDescriptionItem[] = [
    { name: "wave, window", label: "Размер волны", desc: "Размер пространственной волны относительно окна травы. Больше значение даёт широкие спокойные фронты, меньше — частые локальные изменения." },
    { name: "response, s", label: "Отклик", desc: "Время экспоненциального сглаживания направления, физической скорости, силы изгиба и размера волны. 0 применяет новое значение сразу." },
    { name: "phase", label: "Фаза", desc: "Дополнительный художественный множитель скорости shader-фазы. Он не меняет физическую скорость World Wind." },
];

export const GRASS_CHUNK_INTERACTION_ATLAS_INFO: ConfigDescriptionItem[] = [
    { name: "atlas compose", fieldHelp: false, desc: "Атлас собирается всегда инкрементально (Dirty Chunks): только занятые/изменившиеся тайлы. Приёмка A/B пройдена, переключателя нет; Full Atlas остался внутренним эталоном тестов." },
    { name: "Trail Window, ch", desc: "Размер окна сохраняемого следа вокруг carrier в WorldField-чанках." },
    { name: "Atlas Resolution", desc: "Полное разрешение карты следа. Влияет на CPU compose, upload и память, но не на плотность Grass roots." },
];

export const GRASS_CHUNK_LAYOUT_MODE_INFO: ConfigDescriptionItem[] = [
    { name: "N / M / F Layout", desc: "Переключает Center/Outer на полноценные Near/Mid/Far зоны без создания второго Grass owner." },
    {
        name: "camera tiles",
        desc: "Frustum submission — постоянный инвариант (приёмка 2026-07-21): тайлы всегда отсекаются активной игровой камерой, identity и плотность от этого не меняются. Переключателя нет; ключ в сейвах — только совместимость.",
        fieldHelp: false,
    },
    {
        name: "organic roots",
        desc: "Canonical WorldField identity roots, Density Map и streaming всегда включены (приёмка 2026-07-21). Старый R2 seed остаётся в коде внутренним эталоном тестов, не пользовательским режимом.",
        fieldHelp: false,
    },
];

export const GRASS_CHUNK_POPULATION_INFO: ConfigDescriptionItem[] = [
    { name: "Near / Chunk", desc: "Candidate budget одного Near-чанка максимального качества." },
    { name: "Mid / Chunk", desc: "Candidate budget одного Mid-чанка среднего качества." },
    { name: "Far / Chunk", desc: "Candidate budget одного Far-чанка минимального качества. Density/Height masks могут уменьшить фактический submitted total; общий hard cap остаётся единым." },
];

export const GRASS_CHUNK_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Representation",
        label: "Отображение",
        desc: "Read-only декларация реально существующих представлений Grass для chunk-панели и карты мира. Строки ниже — состояние descriptor-а, а не переключатель: у Grass нет force/preview-режима с собственным apply/save path, поэтому selector честно не создаётся.",
        fieldHelp: false,
    },
    {
        name: "production",
        desc: "Blade renderer: instanced-травинки legacy-окна или camera tiles поверх общих uniforms WorldField. PBR не используется.",
        showInInfo: false,
    },
    {
        name: "simplified",
        desc: "Реальный пониженный путь: те же canonical roots, где Mid/Far зоны рисуют стабильный префикс с меньшим per-chunk бюджетом и alpha coverage blend. Доступен только в раскладке N / M / F; отдельной упрощённой модели у травы нет.",
        showInInfo: false,
    },
    {
        name: "schematic",
        desc: "Density-плоскость из существующего CPU-сэмплера GrassDensityField.sample: без второй texture и без шейдерного пути. Стадия становится доступной, когда composition root подключит schematic host карты; до этого причина недоступности показывается честно.",
        showInInfo: false,
    },
    {
        name: "cost",
        desc: "Descriptor обновляется дёшево: строки пересобираются только при смене состояния, стадии не создают mesh, texture или update-loop.",
        fieldHelp: false,
    },
];

export const GRASS_CHUNK_VERTICAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "Vertical LOD",
        label: "Вертикаль",
        desc: "Общая вертикальная политика surface-слоёв (SurfaceVerticalLodPolicy): высота камеры над фактической поверхностью в клетках чанка выбирает стабильный tier near/fit/far/off с гистерезисом. Подлёт растворяет только добавочные roots поверх стабильного префикса (identity не пересеивается, rebuild нет); выше far-границы слой перестаёт рисоваться, но буферы и streaming сохраняются для мгновенного возврата. Работает в tile-раскладке (N/M/F или Camera Tiles); legacy-окно получает только полное выключение. Островная трава живёт своей политикой записей.",
        fieldHelp: false,
    },
    { name: "near end, cells", label: "Конец полного качества", desc: "До этой высоты (в клетках чанка над поверхностью) трава рисуется в полном качестве.", showInInfo: false },
    { name: "fit end, cells", label: "Конец среднего", desc: "До этой высоты действует средний вес; дальше плотность плавно падает к нулю на far.", showInInfo: false },
    { name: "far end, cells", label: "Конец видимости", desc: "На этой высоте плотность доходит до нуля и слой выключается (tier off).", showInInfo: false },
    { name: "hysteresis, cells", label: "Мёртвая зона", desc: "Запас у каждой границы против мигания tier при зависании на границе.", showInInfo: false },
    {
        name: "smoothing, s",
        label: "Затяжка перехода",
        desc: "Временнóе сглаживание применённого веса: при быстром подъёме или снижении плотность догоняет цель экспоненциально за это время, и каждая травинка успевает пройти свою alpha-рампу — вместо смены «травы в другую траву» в кадр пересечения границы. 0 = мгновенно. Слой гаснет (off) только когда сглаженный вес дошёл до нуля.",
        showInInfo: false,
    },
    { name: "cost", fieldHelp: false, desc: "Стоимость: один uniform и одна выборка высоты на кадр; пересборка буферов не выполняется. При off draw-стоимость травы ноль." },
];

export const GRASS_CHUNK_STREAM_INFO: ConfigDescriptionItem[] = [
    { name: "Driver", desc: "Time, Depth или Hybrid выбирает источник линейного progress только для входящего/выходящего внешнего края." },
    { name: "Time, s", desc: "Длительность time-driven появления и ухода внешнего края." },
    { name: "Depth, ch", desc: "Глубина движения входящего края внутрь окна. MotionCurve применяется один раз после вычисления progress." },
];

export const GRASS_CHUNK_LOD_TRANSITION_INFO: ConfigDescriptionItem[] = [
    {
        name: "Blend, ch",
        label: "Внутренние границы",
        desc: "Пространственная ширина перехода ТОЛЬКО внутренних границ Near↔Mid и Mid↔Far. Внешний край окна этой настройкой не управляется — для него отдельный Outer Edge Fade. Stable roots не пересеиваются; меняется только coverage дополнительных roots.",
    },
    {
        name: "Outer Edge Fade, ch",
        label: "Растворение внешнего края",
        desc: "Ширина полосы (в чанках), на которой плотность Far-зоны спадает до нуля к внешней границе окна — вместо резкой «стены» травы, видимой сверху. Использует ту же curve и тот же alpha-coverage механизм, что внутренние переходы; 0 возвращает резкий край.",
    },
    { name: "curve4", desc: "Форма пространственного LOD-перехода; применяется и к внутренним границам, и к растворению внешнего края. Она не является вторым покадровым fade." },
];

export const GRASS_CHUNK_LEGACY_INFO: ConfigDescriptionItem[] = [
    { name: "Legacy Blend", desc: "Совместимый Center/Outer border blend. Используется только когда новый N/M/F layout выключен; при активном N/M/F вся секция скрыта (правило legacy-блоков) и удалится вместе с legacy-путём." },
];

export const GRASS_INTERACTION_PREVIEW_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    { id: "grass_interaction_preview", label: "Trail preview", description: "Выбранный view production trail atlas на world-space плоскости.", color: "#2d8fff", shape: "area" },
    { id: "grass_interaction_grid", label: "Chunk grid", description: "Границы active trail chunks и окна памяти.", color: "#6de8ff", shape: "line" },
    { id: "grass_interaction_height", label: "Height response", description: "Заполнение текущей высотной реакции pressure.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core, shape: "line" },
    { id: "grass_interaction_height_marker", label: "Actor height", description: "Текущая высота actor над production surface.", color: GRASS_INTERACTION_CONTACT_DEBUG_COLORS.actor, shape: "line" },
];

export const GRASS_WIND_MONITORS: MonitorListItem[] = [
    { key: "source", label: "source" },
    { key: "pose_mode", label: "pose mode" },
    { key: "direction_deg", label: "direction", format: (v: number) => `${Number(v || 0).toFixed(1)}°` },
    { key: "physical_speed", label: "physical speed", view: "graph", min: 0, max: 4 },
    { key: "wind_load", label: "wind load", view: "graph", min: 0, max: 1 },
    { key: "equilibrium_deg", label: "equilibrium", format: (v: number) => `${Number(v || 0).toFixed(1)}°` },
    { key: "bend_strength", label: "bend strength", view: "graph", min: 0, max: 1.45 },
    { key: "phase", label: "phase", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const GRASS_CAMERA_TILES_INFO: ConfigDescriptionItem[] = [
    { name: GRASS_GUI.renderWindow, label: "Окно рендера", desc: "Полная ширина внешней Center/Outer зоны в WorldField-чанках.", showInInfo: false },
    { name: GRASS_GUI.centerWindow, label: "Центральное окно", desc: "Полная ширина центральной зоны полного качества.", showInInfo: false },
    { name: GRASS_GUI.centerPerChunk, label: "Center на чанк", desc: "Candidate budget травинок на один центральный чанк.", showInInfo: false },
    { name: GRASS_GUI.outerPerChunk, label: "Outer на чанк", desc: "Candidate budget травинок на один внешний fallback-чанк.", showInInfo: false },
    { name: GRASS_GUI.nearWindow, label: "Окно Near", desc: "Полная ширина Near-зоны максимального качества.", showInInfo: false },
    { name: GRASS_GUI.cameraTilesMidWindow, label: "Окно Mid", desc: "Полная ширина Mid-зоны среднего качества.", showInInfo: false },
    { name: GRASS_GUI.farWindow, label: "Окно Far", desc: "Полная ширина Far-зоны минимального качества.", showInInfo: false },
    { name: GRASS_GUI.nearPerChunk, label: "Near на чанк", desc: "Candidate budget травинок на один Near-чанк.", showInInfo: false },
    { name: GRASS_GUI.midPerChunk, label: "Mid на чанк", desc: "Candidate budget травинок на один Mid-чанк.", showInInfo: false },
    { name: GRASS_GUI.farPerChunk, label: "Far на чанк", desc: "Candidate budget травинок на один Far-чанк.", showInInfo: false },
    {
        name: GRASS_GUI.organicRoots,
        desc: "Включает canonical WorldField roots: identity задаётся field chunk x/z и root index, Density/height/LOD используют её же, а render tile служит только culling-контейнером. Off возвращает предыдущий R2 tile-wrap для безопасного A/B.",
    },
    {
        name: GRASS_GUI.cameraTiles,
        desc: "Включает только оптимизацию фактической камерой: из уже настроенного layout рисуются прошедшие frustum-test плитки. N/M/F без Camera Tiles показывает тот же tile-layout целиком, без смены количества и позиций.",
    },
    {
        name: GRASS_GUI.cameraTilesExperimental,
        desc: "Независимо выбирает структуру травы. Off — Center/Outer с center/outer per chunk; On — Near/Mid/Far с независимыми окнами, плотностями и геометрией 10/5/2 сегмента.",
    },
    {
        name: "window units",
        desc: "Near/Mid/Far window — полная нечётная ширина квадратной зоны в базовых WorldField-чанках. Изменение окна каскадно сохраняет near <= mid <= far; фактическая ширина ограничена общим окном WorldField и отражается в zone chunks.",
    },
    {
        name: GRASS_GUI.borderBlend,
        desc: "В Center/Outer задаёт ширину появления добавочной плотности. С Organic Roots On отдельные blades растут через smoothstep; Off возвращает прежнюю полосу физически укороченной травы.",
    },
    {
        name: "instances / chunk",
        desc: "Редактируется candidate budget на canonical WorldField-чанк зоны. Density Map CPU-компактизирует его до фактического draw total, показанного в monitors.",
    },
    {
        name: "memory safety",
        desc: "Перед любой аллокацией общий layout ограничивается 500000 инстансов. Повреждённые сохранённые значения нормализуются при загрузке; серия drag/wheel правок объединяется в одну пересборку после завершения ввода.",
    },
    {
        name: "Near / Mid / Far",
        desc: "Near использует 10 сегментов, Mid — 5, Far — 2. Все зоны читают prefix одной canonical последовательности (field chunk x/z, root index): Far входит в Mid, Mid входит в Near, а Density Map только удаляет identities.",
        legend: GRASS_CAMERA_TILES_DEBUG_LEGEND,
    },
    {
        name: GRASS_GUI.transitionBlend,
        desc: "Пространственная ширина Near↔Mid и Mid↔Far в чанках. Общий canonical prefix остаётся на месте и полного размера; только дополнительные roots проявляются через alpha coverage по LOD MotionCurve. Таймер здесь не используется.",
    },
    {
        name: "stream mode / time / depth",
        desc: "Внешний край render window использует отдельный stream-fade. Time завершает появление по wall time, Depth — по прохождению чанка внутрь окна, Hybrid берёт более готовый из двух сигналов. Результат один раз преобразуется общей MotionCurve.",
    },
    {
        name: "LOD curve / curve4",
        desc: "Общая MotionCurve преобразует нормализованное пространственное положение внутри transition blend. Она не применяется повторно к покадровому шагу и не двигает существующие roots.",
    },
    {
        name: "field stream / frustum",
        desc: "Движение поля не входит в layout key. Canonical chunks движутся общей фазой MorphMesh; при пересечении клетки сохраняется пересечение окна, вышедший край освобождается до allocation, а новый край использует независимый stream-fade. Camera Tiles меняет только frustum visibility.",
    },
];

export const GRASS_ISLAND_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Island Surface",
        desc: "Отдельный Grass-owned adapter размещает корни только на аналитической верхней оболочке IslandField. Он не читает видимость MorphMesh и не создаёт вторую карту высот.",
    },
    {
        name: "island_grass_enabled",
        label: "Трава на островах",
        desc: "Включает только островную траву. Обычная наземная Grass и сами острова от этого флага не пересобираются и не меняются.",
    },
    {
        name: "island_density_scale",
        label: "Плотность травы на островах",
        desc: "Множитель Near/Mid/Far candidate budget на площадь конкретного острова. Корни используют стабильную последовательность, поэтому изменение LOD не пересеивает всю поверхность.",
    },
    {
        name: "island_use_density_map",
        label: "Общая карта плотности",
        desc: "До создания island instance buffers прореживает корни той же production Grass Density Map. Настройки карты и seed остаются только в Grass / Density Map; отдельная island texture не создаётся.",
    },
    {
        name: "island_interaction_enabled",
        label: "Прямой контакт",
        desc: "Сгибает траву только на ближайшей верхней оболочке текущей XYZ-записи. Контакт использует размеры и силу Grass Interaction, но не читает общий XZ trail-atlas, поэтому острова друг над другом не влияют друг на друга.",
    },
    {
        name: "island_edge_inset",
        label: "Отступ от края",
        desc: "Не размещает корни у самого силуэта. Увеличивай, если высокая трава визуально проходит сквозь боковую оболочку при взгляде снизу.",
    },
    {
        name: "island_max_instances",
        label: "Лимит инстансов",
        desc: "Жёсткий отдельный бюджет canonical roots островной травы. Allocation сохраняется при стриминге и идёт Near -> Mid -> Far; camera-visible записи приоритетнее prepared offscreen. На коротком LOD-crossfade один retiring buffer временно даёт до 2× submitted instances без провала густоты; это видно отдельным monitor.",
    },
    {
        name: "visibility contract",
        desc: "Островная трава наследует активную игровую камеру, IslandField Near/Mid/Far, общий fade/scale и depth закрытой оболочки. Снизу целая запись дополнительно отключается только когда камера гарантированно ниже острова.",
    },
    {
        name: "interaction contract",
        desc: "2D trail/pulse atlas намеренно остаётся отключён: у него нет высоты и record key. Direct Contact — лёгкая реакция текущего кадра без сохраняемого следа; persistent island trail потребует отдельной bounded record-keyed памяти.",
    },
];

export const GRASS_DENSITY_MAP_INFO: ConfigDescriptionItem[] = [
    { name: "enabled", desc: "До создания GPU buffers отбрасывает candidate roots по непрерывной field-space noise map. Raw noise кэшируется по WorldField-чанкам и не пересчитывается для каждого root при пересечении границы." },
    { name: "quality", desc: "Число samples на один WorldField-чанк: Low 2, Balanced 4, High 8, Ultra 16. Между samples используется билинейная выборка; Balanced — основной производительный режим." },
    { name: "patch size, chunks", label: "Размер пятен", desc: "Размер крупных пятен карты в WorldField-чанках. Большее значение создаёт более широкие поля и просветы без привязки к render-tile границам." },
    { name: "coverage", desc: "Приблизительная доля поверхности с травой. Per chunk остаётся candidate cap; фактическое accepted total после карты видно в monitors." },
    { name: "edge softness", label: "Мягкость края пятен", desc: "Ширина мягкого края noise-mask. На краю stable density rank прореживает roots без резкой линии." },
    { name: "Density Seed", desc: "Стабильный вариант карты. Одинаковые настройки и seed всегда дают одинаковое распределение." },
    { name: "World / Morph map", desc: "Отдельный флаг Grass Density включает зелёный слой в существующем DebugMapDock. Chunk D управляет независимой 3D-трассировкой; отдельный overlay и второй WebGL context не создаются." },
];

export const GRASS_GROUND_MASK_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "Off сохраняет прежнее распределение. Replace использует только общую Height Alpha маску WorldField. Multiply пересекает её с собственной Grass Density Map.",
    },
    {
        name: "source",
        desc: "Источник — MorphMesh Terrain Alpha с Alpha source = Height. Main opacity поверхности в размещении травы не участвует.",
    },
    {
        name: "performance",
        desc: "Маска читает уже существующие height-чанки. Candidate roots отбрасываются до GPU allocation; во время полёта пересчитывается только входящий край окна.",
    },
];

export const GRASS_CAMERA_TILES_MONITORS: MonitorListItem[] = [
    { key: "mode", label: "active mode" },
    { key: "layout_mode", label: "layout" },
    { key: "renderer_mode", label: "renderer" },
    { key: "layout_state", label: "layout state" },
    { key: "chunk_world", label: "chunk world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "near_chunks", label: "near chunks", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "mid_chunks", label: "mid chunks", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "far_chunks", label: "far chunks", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "near_instances", label: "near total", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "mid_instances", label: "mid total", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "far_instances", label: "far total", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "near_tile_range", label: "near/tile min..max" },
    { key: "mid_tile_range", label: "mid/tile min..max" },
    { key: "far_tile_range", label: "far/tile min..max" },
    { key: "requested_instances", label: "requested", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "budget_cap", label: "safety cap", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "budget_limited", label: "cap active" },
    { key: "root_layout", label: "root source" },
    { key: "transition_blend_ch", label: "blend, ch", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "transition_blend_world", label: "blend world", view: "graph", min: 0, max: 30 },
    { key: "instances", label: "total instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "visible_instances", label: "visible instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "visible_near_instances", label: "visible near", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "visible_mid_instances", label: "visible mid", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "visible_far_instances", label: "visible far", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "tiles", label: "tiles", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "visible_tiles", label: "visible tiles", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "vertical_lod", label: "vertical tier" },
    { key: "altitude_cells", label: "altitude, cells", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "vertical_detail", label: "vertical detail", view: "graph", min: 0, max: 1 },
    { key: "rebuilds", label: "rebuilds", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "stream_updates", label: "field edge updates", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "stream_active", label: "stream active", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "stream_k", label: "edge k", view: "graph", min: 0, max: 1 },
];

export const GRASS_ISLAND_SURFACE_MONITORS: MonitorListItem[] = [
    { key: "island_grass_records", label: "island grass records", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_visible_records", label: "island visible records", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_instances", label: "island instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_resident_instances", label: "resident buffer instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_visible_instances", label: "island visible instances", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_requested_instances", label: "island requested", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_budget_limited", label: "island cap active" },
    { key: "island_grass_rebuilds", label: "island rebuilds", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "island_grass_buffer_kb", label: "instance memory, KiB", format: (v: number) => Number(v || 0).toFixed(1) },
];
