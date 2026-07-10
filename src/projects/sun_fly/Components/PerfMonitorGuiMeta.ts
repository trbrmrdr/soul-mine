import type { ConfigDescriptionItem } from "../../../base/tweakpane/TweakpaneTools";

// Описания метрик панели Perf (phase 0) — TWEAKPANE_INFO_RULES.
export const PERF_MONITOR_INFO: ConfigDescriptionItem[] = [
    {
        name: "frame ms / frame p95",
        desc: "CPU-время кадра draw-цикла: сглаженное среднее и 95-й перцентиль за ~2 сек. Если frame ms << 16.6 — приложение упирается в vsync монитора и FPS выше не поднимется; p95 ловит фризы (rebuild/GC), которых не видно в среднем.",
    },
    {
        name: "draw calls / triangles",
        desc: "Суммарные draw call'ы и треугольники за ВЕСЬ кадр (renderer.info с ручным сбросом — учитываются все прогоны composer). Главные глобальные метрики GPU-нагрузки: draw calls — цена CPU→GPU, triangles — vertex-цена.",
    },
    {
        name: "ms_* (секции)",
        desc: "CPU-время подсистем внутри draw: field_sync (мир для Hero), hero, vcr (VisualChunkRuntime), sky, cloud_field, morph_draw, visual_lab, grass, particles, render (composer submit). Ищите самую жирную секцию — это и есть CPU-потолок.",
    },
    {
        name: "surface_tex_rebuild / morph_rebuild / grass_rebuild",
        desc: "Счётчики тяжёлых пересборок с начала сессии. Должны расти только при пересечении границ чанков или изменении настроек; рост каждый кадр = thrash и источник фризов.",
    },
    {
        name: "surface_tex_ms / surface_tex_kb",
        desc: "Стоимость последней пересборки height-текстуры WorldField и её размер. kb растёт от world ch_size и chunk res; guard клампит сторону текстуры до 2048.",
    },
    {
        name: "grass_atlas_ms / grass_atlas_kb",
        desc: "CPU-время сборки interaction-атласа травы и объём float-заливки в GPU. Сейчас атлас перезаливается каждый кадр (~3 MB) — известный кандидат на оптимизацию.",
    },
    {
        name: "grass_instances / grass_chunks / grass_chunk_instances",
        desc: "Лезвия legacy-режима / число живых chunk-мешей / суммарные лезвия per-chunk режима. При включённом Grass -> Per-chunk legacy-instances должно быть 0.",
    },
    {
        name: "cloud_pass_ms / cloud_pass_scale",
        desc: "CPU-время сабмита облачного raymarch-прохода и фактический масштаб march-RT (0.75 = march на 75% разрешения, композит full-res). scale=1.0 разрешён только лабораторному reference-режиму.",
    },
    {
        name: "vcr_cpu_ms",
        desc: "Стоимость VisualChunkRuntime.beginFrame (frustum-тесты, LOD, fade всех активных чанков). Норма — доли миллисекунды даже на окне 23x23.",
    },
    {
        name: "log snapshot",
        desc: "Копирует все значения панели в буфер как JSON — вставляйте в чат/тикет для сравнения до/после оптимизаций.",
    },
];
