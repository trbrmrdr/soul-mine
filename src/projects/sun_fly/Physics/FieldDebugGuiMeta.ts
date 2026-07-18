import type {
    ConfigDescriptionItem,
    DebugLegendItem,
} from "../../../base/tweakpane/TweakpaneTools";
import { FIELD_DEBUG_COLORS } from "./FieldDebugColors";

export const FIELD_DEBUG_GUI = {
    accent: "#ffad66",
} as const;

export const FIELD_DEBUG_CHUNK_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "surface budget",
        desc: "Окно чанков, preload и разрешение поверхности, используемые renderer-ом Field Debug.",
    },
    {
        name: "vector budget",
        desc: "Независимое окно чанков для сбора и отрисовки векторов Field Debug.",
    },
    { name: "surface window", label: "Окно поверхности", desc: "Полная ширина окна debug-surface в чанках.", showInInfo: false },
    { name: "surface resolution", label: "Разрешение поверхности", desc: "Число сегментов debug-surface на один чанк.", showInInfo: false },
    { name: "chunk bounds", label: "Границы чанков", desc: "Показывает внешний контур активных debug-чанков.", showInInfo: false },
    { name: "sub-chunks", label: "Внутренние сектора", desc: "Показывает внутреннее деление каждого field chunk.", showInInfo: false },
    { name: "vector window", label: "Окно векторов", desc: "Полная ширина независимого окна vector carrier в чанках.", showInInfo: false },
];

export const FIELD_DEBUG_CHUNK_LEGEND: DebugLegendItem[] = [
    { id: "chunk_bounds", label: "Chunk bounds", description: "Границы активных debug-чанков.", color: FIELD_DEBUG_COLORS.chunkBounds, shape: "line" },
    { id: "sub_chunks", label: "Sub-chunks", description: "Внутренние сектора активных debug-чанков.", color: FIELD_DEBUG_COLORS.subChunkBounds, shape: "line" },
];

export const FIELD_DEBUG_SURFACE_LEGEND: DebugLegendItem[] = [
    { id: "surface_up", label: "Upper layer", description: "Слои выше центральной поверхности.", color: FIELD_DEBUG_COLORS.surfaceUp, shape: "area" },
    { id: "surface_layers", label: "Surface layers", description: "Единый канал всех слоёв поверхности; центральный слой показывает boundary.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "area" },
    { id: "surface_down", label: "Lower layer", description: "Слои ниже центральной поверхности.", color: FIELD_DEBUG_COLORS.surfaceDown, shape: "area" },
];

export const FIELD_DEBUG_VECTOR_LEGEND: DebugLegendItem[] = [
    { id: "nodes", label: "Sample nodes", description: "Точки volumetric sampling поля.", color: FIELD_DEBUG_COLORS.nodeOutside, shape: "point" },
    { id: "gravity", label: "Gravity", description: "Вектор гравитации.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
    { id: "flow", label: "Flow", description: "Поток и движение carrier-поля.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "hold", label: "Hold", description: "Возврат героя к рабочему слою.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "drag", label: "Drag", description: "Вязкость и сопротивление среды.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
    { id: "boundary", label: "Boundary", description: "Реакция на границу поверхности.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
    { id: "slope", label: "Slope", description: "Касательная сила вдоль рельефа.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
];

export const FIELD_DEBUG_FOCUS_LEGEND: DebugLegendItem[] = [
    { id: "focus_bounds", label: "Focus sector", description: "Текущий внутренний sector героя.", color: FIELD_DEBUG_COLORS.focusBounds, shape: "volume" },
    { id: "focus_surface", label: "Focus surface", description: "Подсвечивает поверхность около текущего sector-а.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "area" },
    { id: "focus_field_vectors", label: "Field vectors", description: "Усиливает sampled field-векторы около consumer-а.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "focus_consumer_vectors", label: "Consumer vectors", description: "Показывает runtime-векторы героя или другого consumer-а.", color: FIELD_DEBUG_COLORS.total, shape: "line" },
];

export const FIELD_DEBUG_CORE_LEGEND: DebugLegendItem[] = [
    ...FIELD_DEBUG_CHUNK_LEGEND,
    { id: "surface_layers", label: "Planned surface", description: "Диагностические слои поверхности из существующих chunk-данных.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "area" },
    { id: "nodes", label: "Active samples", description: "Ограниченная budget-ом сетка существующего field sampler-а.", color: FIELD_DEBUG_COLORS.nodeOutside, shape: "point" },
];

export const FIELD_DEBUG_WORLD_PHYSICS_LEGEND: DebugLegendItem[] = [
    { id: "gravity", label: "Active gravity", description: "Sampled-вектор гравитации в диагностическом объёме.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
    { id: "applied_gravity", label: "Applied gravity", description: "Фактически прочитанный consumer-ом вектор гравитации.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
];

export const FIELD_DEBUG_NEAR_LEGEND: DebugLegendItem[] = [
    { id: "hold", label: "Active near hold", description: "Sampled legacy hold внутри поля.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "applied_hold", label: "Applied near hold", description: "Фактическая legacy hold-реакция consumer-а.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "drag", label: "Active near drag", description: "Sampled legacy drag внутри поля.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
    { id: "applied_drag", label: "Applied near drag", description: "Фактическая legacy drag-реакция consumer-а.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
];

export const FIELD_DEBUG_COLLIDER_LEGEND: DebugLegendItem[] = [
    { id: "boundary", label: "Active boundary", description: "Sampled граница поверхности.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
    { id: "applied_boundary", label: "Applied contact", description: "Фактические penetration/boundary/contact-векторы consumer-а.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
];

export const FIELD_DEBUG_CAPTURE_LEGEND: DebugLegendItem[] = [
    { id: "flow", label: "Active flow", description: "Sampled carrier-flow поля.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "applied_flow", label: "Applied capture", description: "Фактически принятый consumer-ом carrier/capture flow.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
];

export const FIELD_DEBUG_LAYER_LEGEND: DebugLegendItem[] = [
    { id: "hold", label: "Active hold", description: "Sampled возврат к рабочему слою.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "applied_hold", label: "Applied hold", description: "Фактическая normal/hold-реакция consumer-а.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
];

export const FIELD_DEBUG_FOLLOW_LEGEND: DebugLegendItem[] = [
    { id: "flow", label: "Active follow", description: "Sampled flow поверхности.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "slope", label: "Active slope", description: "Sampled касательная рельефа.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
    { id: "drag", label: "Active drag", description: "Sampled damping поверхности.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
    { id: "applied_flow", label: "Applied follow", description: "Фактический follow-вектор consumer-а.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "applied_slope", label: "Applied slope", description: "Фактическая slope-реакция consumer-а.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
    { id: "applied_drag", label: "Applied drag", description: "Фактическая drag-реакция consumer-а.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
];

export const FIELD_DEBUG_ROOT_LEGEND: DebugLegendItem[] = [
    ...FIELD_DEBUG_CHUNK_LEGEND,
    ...FIELD_DEBUG_SURFACE_LEGEND,
    ...FIELD_DEBUG_VECTOR_LEGEND,
    ...FIELD_DEBUG_FOCUS_LEGEND,
];

export const FIELD_DEBUG_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает весь debug carrier поля. При выключении update и world-отрисовка debug должны стоить почти ноль.",
        legend: FIELD_DEBUG_ROOT_LEGEND,
    },
];

export const FIELD_DEBUG_FOCUS_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает режим чтения текущей ситуации героя: активный sector/chunk, ближайшие field layers и локально влияющие vectors.",
    },
    {
        name: "surface_r / vector_r",
        desc: "Радиусы focus-системы в единицах внутренних sector-ов. `surface_r` подсвечивает sector-патчи на surface, `vector_r` усиливает ближайшие vector sectors.",
    },
    {
        name: "layer / vectors / hero_vecs",
        desc: "Подсвечивает nearby field vectors около героя и добавляет overlay реальных runtime-векторов героя `gravity / slope / boundary / contact / flow`.",
        legend: FIELD_DEBUG_FOCUS_LEGEND.slice(1),
    },
    {
        name: "sector_box / vec_thick",
        desc: "Переключает box текущего внутреннего sector-а и управляет толщиной active/result vectors, чтобы текущая ситуация читалась без белого шумного патча.",
        legend: [FIELD_DEBUG_FOCUS_LEGEND[0]],
    },
    {
        name: "dim",
        desc: "`dim` управляет, насколько сильно приглушаются дальние carrier-элементы вне текущего focus-радиуса.",
    },
    {
        name: "fade_t",
        desc: "Время мягкого затухания недавно пройденных internal sectors. Это память focus-debug, а не изменение физики поля.",
    },
    {
        name: "surf_op",
        desc: "Прозрачность sector-overlay поверх surface layers. Нужна, чтобы отдельно настраивать читаемость текущего слоя поля без изменения прозрачности всего carrier-а.",
    },
];

export const FIELD_DEBUG_CHUNK_INFO: ConfigDescriptionItem[] = [
    {
        name: "mesh_size",
        desc: "Размер одного mesh chunk field debug. Он читается из общей chunk-системы проекта и должен совпадать с базовым world chunk size.",
    },
    {
        name: "chunk_res",
        desc: "Полигональность одного debug render chunk. Управляет плотностью меша field surface, но не влияет на sampling vectors/nodes.",
    },
    {
        name: "mesh_chunks",
        desc: "Сколько chunk-ов постоянно занимает сам field debug объект. 1 = один центральный chunk, 3 = окно 3x3, 5 = окно 5x5.",
    },
    {
        name: "preload",
        desc: "Сколько chunk-слоёв field debug может сдвинуть за переход из центра. Значение ограничивается доступным радиусом текущего `mesh_chunks`.",
    },
    {
        name: "chunk / sub_chunks",
        desc: "Показывает внешний blockfield carrier и его внутреннее деление. Это spatial debug окна, а не сама физика поля.",
        legend: FIELD_DEBUG_CHUNK_LEGEND,
    },
];

export const FIELD_DEBUG_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "surface",
        desc: "Включает layered surfaces поля. Каждый render chunk строится тем же типом полигональной геометрии, что и `MorphMesh`, но с собственным debug resolution.",
        legend: FIELD_DEBUG_SURFACE_LEGEND,
    },
    {
        name: "wireframe",
        desc: "Показывает полигональную сетку surface layers. Нужен, чтобы читать плотность меша и видеть, где именно проходит carrier поверхности.",
    },
    {
        name: "layers",
        desc: "Количество полигональных слоёв по полной толщине поля. Это плотность carrier-а: слои равномерно распределяются между нижней и верхней границей.",
    },
    {
        name: "field_h / near_h",
        desc: "`field_h` является основной высотой/толщиной активного поля. `near_h` пока остаётся legacy-алиасом для debug carrier-а и берётся из того же значения.",
    },
    {
        name: "extend",
        desc: "Визуальный множитель field thickness относительно `field_h`. `extend = 0` означает базовый физический размер без дополнительного растяжения, дальше `half_h = field_h * extend`, а полная толщина читается в `thickness = half_h * 2`.",
    },
    {
        name: "half_h / thickness",
        desc: "`half_h` показывает полуразмах от boundary до верхнего/нижнего слоя. `thickness` показывает полную толщину carrier-а, а `step_h` — мировой шаг между соседними слоями при текущем числе `layers`.",
    },
    {
        name: "surface_op",
        desc: "Прозрачность layered surface carrier. Нужна, чтобы читать поле вместе с основным MorphMesh.",
    },
];

export const FIELD_DEBUG_VECTOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "sample_res",
        desc: "Плотность volumetric sample-сетки внутри одного vector chunk-а. Итоговая плотность по всему окну считается как `sample_res * vector_chunks`.",
    },
    {
        name: "vector_chunks",
        desc: "Сколько world-sized vector chunk-ов занимает vector carrier. Surface и vectors могут иметь разные окна, но оба читаются из одного общего center/sector.",
    },
    {
        name: "vec_scale",
        desc: "Длина рисуемых векторов поля после умножения на sampled силы `gravity / flow / boundary / slope / total`.",
    },
    {
        name: "vec_band",
        desc: "Ограничивает векторы near-boundary зоной `abs(phi) <= vec_band`. Помогает видеть силы около героя, а не во всём объёме carrier-а.",
    },
    {
        name: "point_size",
        desc: "Размер debug nodes sample-volume. Цвет nodes показывает попадание в поле: cyan = `field_w`, purple = `flow_w`, yellow = `hold_w / normal_w`.",
    },
    {
        name: "nodes",
        desc: "Показывает sample-точки поля. В ARCADE_FLOW область показывает потенциальную толщину поля, а фактический захват смотри по focus `flow_w / normal_w` и hero-векторам.",
    },
    {
        name: "gravity / flow / hold / drag",
        desc: "`flow` показывает carrier-flow и ARCADE surface-follow, `hold` показывает возврат к runtime-слою `ride_phi`, `drag` — вязкость среды.",
        legend: FIELD_DEBUG_VECTOR_LEGEND.filter((item) => ["gravity", "flow", "hold", "drag"].includes(item.id)),
    },
    {
        name: "boundary / slope",
        desc: "`boundary` показывает расстояние до поверхности/границы, `slope` — касательную часть гравитации вдоль рельефа.",
        legend: FIELD_DEBUG_VECTOR_LEGEND.filter((item) => item.id === "boundary" || item.id === "slope"),
    },
];
