import { ConfigDescriptionItem, DebugLegendItem } from "../../../../base/tweakpane/TweakpaneTools";
import { WORLD_VISUAL_LAB_DEBUG_COLORS } from "./WorldVisualLabDebugColors";

export const WORLD_VISUAL_LAB_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "bounds", label: "Bounds", description: "Общий world-space box активных visual layers.", color: WORLD_VISUAL_LAB_DEBUG_COLORS.bounds, shape: "volume" },
];

export const WORLD_VISUAL_LAB_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает общие экспериментальные слои Cloud/Dust; отдельные GLTF-блоки могут работать по своему enabled.",
    },
    {
        name: "debug",
        desc: "Показывает технические якоря и границы тестовых visual layers.",
        legend: WORLD_VISUAL_LAB_DEBUG_LEGEND,
    },
    {
        name: "D",
        desc: "Header-кнопка debug preview для тех же технических якорей. Состояние сохраняется в world_visual_lab_config.debug.",
    },
];

export const WORLD_VISUAL_LAB_SPACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow_flow",
        desc: "Общий флаг flow-interaction для всех visual layers, без отдельных per-layer toggles.",
    },
];

export const WORLD_VISUAL_LAB_CLOUD_INFO: ConfigDescriptionItem[] = [
    {
        name: "legacy",
        desc: "Экспериментальный legacy-слой, default off. Активное игровое небо рисует Cloud field Screen pass; этот блок включать только для сравнения/отладки.",
    },
    {
        name: "inner_ch / fade_ch",
        desc: "`inner_ch` - окно полного масштаба, `fade_ch` - внешняя chunk-граница плавного появления/ухода.",
    },
    {
        name: "count",
        desc: "Количество cloud anchors в текущем окне; это debug/maxima точки, а не основная форма облака.",
    },
    {
        name: "surface",
        desc: "Плоская shader-подложка на центре min_h/max_h: форма облака идёт из FBM/noise во fragment, noise-паттерн прибит к field-space через uFlowOffset и едет вместе с миром.",
    },
    {
        name: "surface_res",
        desc: "Плотность сетки cloud surface; rebuild только при изменении layout-параметров, per-frame пересборки высот нет.",
    },
    {
        name: "noise",
        desc: "Texture-channel FBM параметры shader: scale, speed, cover, soft, detail, warp, steps.",
    },
    {
        name: "min_h / max_h",
        desc: "Диапазон высоты облачного слоя над sampled surface; помогает опускать слой ближе для тестов.",
    },
    {
        name: "compact",
        desc: "Сжимает слой внутри chunk-окна: 1.0 - весь размер, меньше - компактнее.",
    },
];

export const WORLD_VISUAL_LAB_DUST_INFO: ConfigDescriptionItem[] = [
    {
        name: "count",
        desc: "Количество легких объемных частиц в visual lab.",
    },
    {
        name: "inner_ch / fade_ch",
        desc: "Dust volume живет в chunk-окне: полный размер внутри `inner_ch`, плавный alpha/size в `fade_ch`.",
    },
    {
        name: "min_h / max_h",
        desc: "Диапазон высоты объема частиц над sampled surface.",
    },
    {
        name: "compact",
        desc: "Сжимает particle volume внутри chunk-окна.",
    },
    {
        name: "drift",
        desc: "Сила мягкого CPU-дрифта частиц относительно flow поля.",
    },
    {
        name: "react_r / react",
        desc: "Радиус реакции и сила ионизации от быстрого движения героя.",
    },
    {
        name: "burst / rise",
        desc: "Разлет и вертикальный подъем включаются от ионизации, а не от простой близости.",
    },
    {
        name: "color_mix",
        desc: "Насыщенность индивидуальной цветовой палитры частиц.",
    },
    {
        name: "near_light",
        desc: "Мягкая светлая подсветка частиц рядом с героем без разлета и горячей вспышки.",
    },
    {
        name: "near_size / ion_size",
        desc: "Отдельное увеличение размера от близости и от быстрой ионизации.",
    },
];

export const WORLD_VISUAL_LAB_JELLYFISH_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает медуз как отдельный visual block; текущий герой и птичка не затрагиваются.",
    },
    {
        name: "purple / moon",
        desc: "Выбор GLTF-моделей: Purple Striped Jellyfish и Moon Jellyfish.",
    },
    {
        name: "inner_ch / fade_ch",
        desc: "Окно генерации медуз в чанках; во внешней границе медузы скейлятся из 0 в полный размер и обратно.",
    },
    {
        name: "min_h / max_h",
        desc: "Диапазон высоты нижней точки медузы относительно sampled surface; отрицательные значения опускают ниже поверхности.",
    },
    {
        name: "min_size / max_size",
        desc: "Диапазон итогового размера GLTF-медуз; конкретный размер выбирается на rebuild для каждой медузы.",
    },
    {
        name: "compact",
        desc: "Сжимает группу медуз внутри chunk-окна.",
    },
    {
        name: "flow / bob / speed",
        desc: "Мягкое следование полю, вертикальное плавание и скорость встроенной GLTF-анимации.",
    },
    {
        name: "opacity / alpha",
        desc: "Прозрачность и alpha cutoff; side/render order фиксируются автоматически по материалам модели.",
    },
    {
        name: "physical_glass",
        desc: "Тяжелый MeshPhysicalMaterial-режим для проверки стеклянного вида; может тормозить.",
    },
];

export const WORLD_VISUAL_LAB_TREE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает деревья как visual-only слой внутри World Visual Lab; на героя и поле физики не влияет.",
    },
    {
        name: "inner_ch / fade_ch",
        desc: "Деревья используют то же chunk-окно: полный масштаб внутри `inner_ch`, плавное появление и уменьшение в `fade_ch`.",
    },
    {
        name: "compact",
        desc: "Сжимает распределение деревьев внутри chunk-окна, как у других visual layers.",
    },
    {
        name: "root_y",
        desc: "Вертикальная поправка корня дерева относительно sampled surface.",
    },
    {
        name: "species scale",
        desc: "Применяет к runtime-деревьям индивидуальные физические высоты и диапазоны generation scale из Scale calibration lab. Выключено по умолчанию для совместимости со старыми пресетами.",
    },
    {
        name: "Scale calibration lab",
        desc: "Selected + neighbors показывает текущее дерево и соседние виды; Calibrated grid собирает отмеченные calibrated деревья в одинаковых эталонных ячейках. Жёлтый box — выбранная ячейка, голубой — эталон, зелёный model bounds — настроенный вид, розовый — ещё не настроенный.",
    },
    {
        name: "m / unit",
        desc: "Физический контракт масштаба мира. Для колибри длиной около 10 см стартовое значение 0.1 означает 10 см на одну world unit.",
    },
    {
        name: "gen min / gen max",
        desc: "Детерминированный диапазон изменения размера экземпляров при будущей чанковой генерации; лабораторный образец показывает номинальную высоту без случайного разброса.",
    },
];
