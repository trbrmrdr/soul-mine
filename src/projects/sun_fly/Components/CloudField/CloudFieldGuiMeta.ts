import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const CLOUD_FIELD_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает runtime-слой туч. При выключении слой не обновляет карту, mesh и preview.",
    },
    {
        name: "volume mesh / soft layer / debug blobs",
        desc: "Три роли: Volume mesh (main) - основной визуальный объём облака; Soft layer - optional shader softness поверх; debug blobs - проверка carrier points. Все читают одну field-space density-map.",
    },
    {
        name: "legacy sky",
        desc: "Cloud field - активный игровой слой неба. Cloud sky (legacy) и World Visual Lab -> Cloud anchors (legacy) выключены по умолчанию и не должны включаться вместе с volume mesh вне debug.",
    },
    {
        name: "preview",
        desc: "Canvas preview в левом нижнем углу показывает ту же density-map, которую читают volume/blobs, и маркер героя.",
    },
    {
        name: "visible_n / map_size",
        desc: "Живые данные слоя: сколько blobs реально видно и размер видимого окна карты в world units.",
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

export const CLOUD_FIELD_VOLUME_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "field_mesh - основной цельный cloud volume: top/bottom листы по chunk-window из той же density-map, на нулевой density листы смыкаются. debug_lobes - отладочный instanced-режим из sphere-lobes.",
    },
    {
        name: "quality",
        desc: "Performance preset: low = 2 октавы noise без gradient light, medium = 3 октавы + 1 light sample (default), high = 4 октавы. Меняет только shader-циклы, не геометрию.",
    },
    {
        name: "res",
        desc: "Сэмплов density-сетки на чанк для field_mesh. Вершины = (window*res+1)^2 * 2 листа; rebuild только при смене chunk-center/res.",
    },
    {
        name: "puff / noise / edge_soft",
        desc: "puff - живое дыхание толщины листов (vertex FBM). noise - масштаб fragment domain-warp detail. edge_soft - мягкость alpha-края: smoothstep(0.045, 0.045+soft, density*detail).",
    },
    {
        name: "opacity / light / fog",
        desc: "Прозрачность, сила density-gradient подсветки (разница density к солнечной стороне карты; ramp color_low/mid/high) и atmosphere tint к дальней границе окна (цвет из backColor).",
    },
    {
        name: "hero_r_fallback / hero_r_k / hero_wake",
        desc: "Радиус wake = габарит модели героя * hero_r_k; если модель не загружена - hero_r_fallback. hero_wake - сила локального утоньшения/разрежения оболочки. Только uniforms, без пересборки mesh. Живое значение: wake_r.",
    },
    {
        name: "wireframe / solid_debug / bounds_debug",
        desc: "wireframe показывает реальную сетку volume mesh (field_mesh или lobes). solid_debug - непрозрачный рендер без alpha, чтобы видеть геометрию. bounds_debug - границы окна объёма и оранжевая сфера wake героя.",
    },
    {
        name: "lobe_segments",
        desc: "Детализация базовой сферы только для режима debug_lobes.",
    },
    {
        name: "volume_builds / vertices / triangles / chunks / n",
        desc: "volume_builds растёт по одному на смену chunk-center, не каждый кадр. vertices/triangles - реальный размер geometry, chunks - окно в чанках, volume_n - 1 shell для field_mesh или число lobes.",
    },
];

export const CLOUD_FIELD_SOFT_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Optional shader-пасс поверх Volume mesh: стопка квадов над той же density-map для дополнительной дымки. Не основной визуал и не замена объёма.",
    },
    {
        name: "layers",
        desc: "Количество вертикальных квадов внутри диапазона Render/height. Больше слоёв - объёмнее облако и дороже fill-rate.",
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

export const CLOUD_FIELD_RENDER_INFO: ConfigDescriptionItem[] = [
    {
        name: "carrier",
        desc: "Render-параметры — общий carrier-контракт: chunk_window/altitude/height/radius/lobes читают и debug blobs, и основной Volume mesh.",
    },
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
        desc: "Ширина мягкого затухания в чанках. Fade считается в shader от непрерывной позиции героя: scale/alpha гарантированно 0 на расстоянии viewHalf - 0.5 chunk, поэтому смена chunk-center не мигает.",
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
        name: "map_builds / mesh_builds / volume_builds / soft_builds",
        desc: "Счётчики пересборок карты, debug blobs, volume mesh и soft-геометрии. map/mesh/volume растут по одному на смену chunk-center, soft — только при смене layout. Рост каждый кадр = баг.",
    },
    {
        name: "volume_vertices / volume_chunks / volume_n / capacity_n",
        desc: "Живой размер volume mesh: вершины, окно в чанках, видимые lobes; capacity_n — ёмкость instanced-буферов blobs/volume от window/res/lobes.",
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
