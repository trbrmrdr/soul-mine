import { ConfigDescriptionItem, MonitorListItem } from "../../../base/tweakpane/TweakpaneTools";

export const FIELD_DEBUG_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает весь debug carrier поля. При выключении update и world-отрисовка debug должны стоить почти ноль.",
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
    },
    {
        name: "wireframe",
        desc: "Показывает полигональную сетку surface layers. Нужен, чтобы читать плотность меша и видеть, где именно проходит carrier поверхности.",
    },
    {
        name: "layers",
        desc: "Количество полигональных слоёв вокруг boundary. Слои сгущаются ближе к середине поля, чтобы near-field читался плотнее.",
    },
    {
        name: "near_h",
        desc: "Физическая ширина активной near-field зоны. Это реальный размер поля, который приходит из `HeroMotion.field.near_h`.",
    },
    {
        name: "extend",
        desc: "Визуальный множитель field thickness относительно `near_h`. Итоговый debug extent считается как `near_h * extend`.",
    },
    {
        name: "surface_op",
        desc: "Прозрачность layered surface carrier. Нужна, чтобы читать поле вместе с основным MorphMesh.",
    },
];

export const FIELD_DEBUG_VECTOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "sample_res",
        desc: "Плотность временной volumetric sample-сетки для nodes и vectors. Это debug sampler, а не полигональность surface chunk-ов.",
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
        desc: "Размер debug nodes временного sample-volume.",
    },
    {
        name: "gravity / flow / boundary / slope",
        desc: "Переключатели sampled каналов поля, которые сейчас нужны для отладки near-field поведения. `axes / nodes / total` временно убраны из активного GUI.",
    },
];
