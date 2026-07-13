import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../base/tweakpane/TweakpaneTools";
import { FIELD_DEBUG_COLORS } from "./FieldDebugColors";

export const FIELD_DEBUG_GUI = {
    folder: "Field Debug",
    accent: "#ffad66",
    chunkLayoutFolder: "Chunk Layout",
} as const;

export const FIELD_DEBUG_CHUNK_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "surface budget",
        desc: "Окно чанков, preload и разрешение поверхности, используемые renderer-ом Field Debug.",
    },
    {
        name: "visibility",
        desc: "Видимость chunk bounds, внутренних sub-chunks и слоёв поверхности для диагностики мира.",
    },
    {
        name: "vector budget",
        desc: "Независимое окно чанков для сбора и отрисовки векторов Field Debug.",
    },
    { name: "surface window", label: "Окно поверхности", desc: "Полная ширина окна debug-surface в чанках.", showInInfo: false },
    { name: "surface resolution", label: "Разрешение поверхности", desc: "Число сегментов debug-surface на один чанк.", showInInfo: false },
    { name: "chunk bounds", label: "Границы чанков", desc: "Показывает внешний контур активных debug-чанков.", showInInfo: false },
    { name: "sub-chunks", label: "Внутренние сектора", desc: "Показывает внутреннее деление каждого field chunk.", showInInfo: false },
    { name: "surface layers", label: "Слои поверхности", desc: "Показывает верхние, центральные и нижние слои carrier-поля.", showInInfo: false },
    { name: "vector window", label: "Окно векторов", desc: "Полная ширина независимого окна vector carrier в чанках.", showInInfo: false },
];

export const FIELD_DEBUG_CHUNK_LEGEND: DebugLegendItem[] = [
    { id: "chunk_bounds", label: "Chunk bounds", description: "Границы активных debug-чанков.", color: FIELD_DEBUG_COLORS.chunkBounds, shape: "line" },
];

export const FIELD_DEBUG_SURFACE_LEGEND: DebugLegendItem[] = [
    { id: "surface_up", label: "Upper layer", description: "Слои выше центральной поверхности.", color: FIELD_DEBUG_COLORS.surfaceUp, shape: "area" },
    { id: "surface_center", label: "Center layer", description: "Центральная поверхность и boundary.", color: FIELD_DEBUG_COLORS.surfaceCenter, shape: "area" },
    { id: "surface_down", label: "Lower layer", description: "Слои ниже центральной поверхности.", color: FIELD_DEBUG_COLORS.surfaceDown, shape: "area" },
];

export const FIELD_DEBUG_VECTOR_LEGEND: DebugLegendItem[] = [
    { id: "gravity", label: "Gravity", description: "Вектор гравитации.", color: FIELD_DEBUG_COLORS.gravity, shape: "line" },
    { id: "flow", label: "Flow", description: "Поток и движение carrier-поля.", color: FIELD_DEBUG_COLORS.flow, shape: "line" },
    { id: "hold", label: "Hold", description: "Возврат героя к рабочему слою.", color: FIELD_DEBUG_COLORS.hold, shape: "line" },
    { id: "drag", label: "Drag", description: "Вязкость и сопротивление среды.", color: FIELD_DEBUG_COLORS.drag, shape: "line" },
    { id: "boundary", label: "Boundary", description: "Реакция на границу поверхности.", color: FIELD_DEBUG_COLORS.boundary, shape: "line" },
    { id: "slope", label: "Slope", description: "Касательная сила вдоль рельефа.", color: FIELD_DEBUG_COLORS.slope, shape: "line" },
    { id: "total", label: "Total", description: "Итоговая сумма debug-векторов.", color: FIELD_DEBUG_COLORS.total, shape: "line" },
];

export const FIELD_DEBUG_FOCUS_LEGEND: DebugLegendItem[] = [
    { id: "focus_bounds", label: "Focus sector", description: "Текущий внутренний sector героя.", color: FIELD_DEBUG_COLORS.focusBounds, shape: "volume" },
    ...FIELD_DEBUG_SURFACE_LEGEND,
    ...FIELD_DEBUG_VECTOR_LEGEND,
];

export const FIELD_DEBUG_ROOT_LEGEND: DebugLegendItem[] = [
    ...FIELD_DEBUG_CHUNK_LEGEND,
    ...FIELD_DEBUG_SURFACE_LEGEND,
    ...FIELD_DEBUG_VECTOR_LEGEND,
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
        legend: [...FIELD_DEBUG_SURFACE_LEGEND, ...FIELD_DEBUG_VECTOR_LEGEND],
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

export const FIELD_DEBUG_FOCUS_MONITORS: MonitorListItem[] = [
    { key: "sector_x", label: "sector_x" },
    { key: "sector_y", label: "sector_y" },
    { key: "sector_z", label: "sector_z" },
    { key: "layer_a", label: "layer_a" },
    { key: "layer_b", label: "layer_b" },
    { key: "phi", label: "phi", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_d", label: "field_d", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "hold_w", label: "hold_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "drag_w", label: "drag_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "support_w", label: "support_w", format: (v: number) => Number(v || 0).toFixed(3) },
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

export const FIELD_DEBUG_CHUNK_MONITORS: MonitorListItem[] = [
    { key: "mesh_chunk_size", label: "mesh_size", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "world_window_size", label: "world_window" },
    { key: "mesh_window_size", label: "mesh_window" },
    { key: "effective_padding", label: "active_pad" },
    { key: "visible_chunk_count", label: "visible_n" },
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
        legend: FIELD_DEBUG_VECTOR_LEGEND.slice(0, 4),
    },
    {
        name: "boundary / slope",
        desc: "`boundary` показывает расстояние до поверхности/границы, `slope` — касательную часть гравитации вдоль рельефа.",
        legend: FIELD_DEBUG_VECTOR_LEGEND.slice(4, 6),
    },
];
