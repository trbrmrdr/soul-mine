import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const CLOUD_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает runtime-слой туч. При выключении слой не обновляет карту, mesh и preview.",
    },
    {
        name: "mesh / preview",
        desc: "mesh показывает тучи в мире, preview показывает ту же density-map в левом нижнем углу.",
    },
    {
        name: "D",
        desc: "Header-кнопка debug preview для canvas-карты Cloud field. Состояние сохраняется в cloud_field_config.preview_enabled.",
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

export const CLOUD_FIELD_RENDER_INFO: ConfigDescriptionItem[] = [
    {
        name: "chunk_window / outer_res",
        desc: "chunk_window задаёт ширину облачного окна в чанках. outer_res задаёт плотность blobs на внешних чанках.",
    },
    {
        name: "center_window / center_res",
        desc: "Центральное окно повышенного качества, как у MorphMesh: больше деталей рядом с героем, меньше стоимость на краях.",
    },
    {
        name: "edge_fade",
        desc: "Ширина мягкого затухания у границы окна в чанках. Новые clouds появляются из малого масштаба, а не вспыхивают сферой.",
    },
    {
        name: "altitude / height",
        desc: "Базовая высота облаков и вертикальный разброс. Это визуальный слой; физика будет подключаться отдельным CloudFieldResponse.",
    },
    {
        name: "surface_follow",
        desc: "Насколько облачный слой повторяет высоту земли. 0 = плоскость неба, 1 = полностью относительно поверхности.",
    },
    {
        name: "radius_min / radius_max",
        desc: "Размер замкнутых cloud blobs, которые строятся из той же density-map.",
    },
    {
        name: "lobes / lobe_spread / lobe_jitter",
        desc: "Одна density-точка может порождать несколько смещённых lobes. Так туча становится аморфным кластером, а не одиночной сферой.",
    },
    {
        name: "wireframe",
        desc: "Отладочный режим сетки cloud blobs. Полезен, чтобы видеть форму instanced spheres и плотность carrier-а.",
    },
];

export const CLOUD_FIELD_CLUSTER_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Экспериментальный merged proxy временно выключен как paused path: текущая версия даёт стыки и моргание.",
    },
    {
        name: "cluster_res / threshold",
        desc: "cluster_res задаёт сетку поиска связных областей density. threshold отделяет облако от пустоты.",
    },
    {
        name: "min_cells / max_count",
        desc: "min_cells отсекает мелкий шум, max_count ограничивает количество кластеров в одном окне.",
    },
    {
        name: "segments / padding",
        desc: "segments задаёт детализацию proxy-формы, padding расширяет кластер вокруг найденной области.",
    },
    {
        name: "vertical / wireframe",
        desc: "vertical управляет толщиной тучи по Y. wireframe показывает реальную простоту merged mesh.",
    },
];

export const CLOUD_FIELD_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "map_res",
        desc: "Разрешение DataTexture/preview. Эта карта является source-data для debug preview.",
    },
    {
        name: "preview_size",
        desc: "Размер canvas preview в левом нижнем углу экрана.",
    },
    {
        name: "map_builds / mesh_builds / capacity_n",
        desc: "Счётчики пересборки source-карты, instanced mesh и текущая ёмкость mesh. capacity_n растёт от window/res/lobes.",
    },
    {
        name: "cluster_n / cluster_v",
        desc: "Количество найденных cloud clusters и вершин в экспериментальном merged mesh.",
    },
    {
        name: "preview_builds / preview_draws",
        desc: "preview_builds растёт только при изменении карты, preview_draws рисует готовую карту и маркер с ограниченной частотой.",
    },
];
