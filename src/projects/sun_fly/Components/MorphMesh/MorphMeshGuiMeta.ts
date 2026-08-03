import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { DebugCoverageLedger, DebugGizmoSetMeta } from "../../../../base/debug/DebugGizmoContracts";
import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";

export const MORPH_MESH_SCATTER_GUI = {
    accent: "#b892ff",
} as const;

export const MORPH_MESH_LOD_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "morph_lod_near",
        label: "Near",
        description: "Planned Near/center-зона; в Auto production она использует максимальное разрешение.",
        color: CHUNK_TIER_COLORS.near,
        shape: "area",
    },
    {
        id: "morph_lod_mid",
        label: "Mid",
        description: "Planned Mid-кольцо N/M/F layout; в Auto production оно использует среднее разрешение.",
        color: CHUNK_TIER_COLORS.mid,
        shape: "area",
    },
    {
        id: "morph_lod_far",
        label: "Far",
        description: "Planned Far/outer-зона; в Auto production она использует минимальное разрешение.",
        color: CHUNK_TIER_COLORS.far,
        shape: "area",
    },
];

export const MORPH_MESH_GUI = {
    folder: "MorphMesh",
    accent: "#55b9ff",
    enabled: "enabled",
    surfaceFolder: "Surface Layout",
    cameraFrustum: "player camera frustum",
    nearWindow: "near window",
    midWindow: "mid window",
    farWindow: "far window",
    nearResolution: "near resolution",
    midResolution: "mid resolution",
    farResolution: "far resolution",
} as const;

export const MORPH_MESH_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "role",
        desc: "MorphMesh - визуальный renderer поверхности WorldField. Он строит mesh и material, но не должен владеть физикой удержания героя.",
        fieldHelp: false,
        bullets: [
            "flat — залитая поверхность.",
            "wireframe — сетка геометрии.",
            "hidden — поверхность не рисуется, но WorldField продолжает работать.",
        ],
    },
    {
        name: "space field",
        desc: "Физический response и debug потока должны уходить в Space field. MorphMesh остаётся таким же visual consumer, как трава.",
        fieldHelp: false,
    },
    { name: "MorphMesh enabled", label: "Enable", desc: "Включает renderer поверхности MorphMesh.", fieldHelp: false, showInInfo: false },
    { name: "display type", label: "Type", desc: "Выбирает flat, wireframe или hidden отображение.", fieldHelp: false, showInInfo: false },
    { name: "double side", label: "Double Side", desc: "Рисует материал с обеих сторон поверхности.", fieldHelp: false, showInInfo: false },
    { name: "surface material", label: "Материал поверхности", desc: "Переключает Legacy или Environment PBR pipeline.", showInInfo: false },
    { name: "biome", label: "Biome", desc: "Выбирает набор окружения Temperate или Desert.", fieldHelp: false, showInInfo: false },
    { name: "material theme", label: "Тема материала", desc: "Выбирает согласованный набор terrain-текстур.", showInInfo: false },
];

export const MORPH_MESH_DISPLAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "display",
        desc: "flat рисует залитую поверхность, wireframe показывает сетку, hidden оставляет поле активным, но не рисует поверхность.",
    },
    {
        name: "opacity",
        desc: "Прозрачность визуальной поверхности. Значение 0 скрывает mesh, но не выключает WorldField и Space field.",
    },
];

export const MORPH_MESH_SURFACE_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "connected data",
        desc: "Connected Data — намеренно read-only monitor: MorphMesh сейчас получает высоту и Ground Height Mask только из WorldField. Это не preset и не selector. Выбор появится только после реализации второго реального provider-а и owner apply/save path.",
        fieldHelp: false,
    },
    {
        name: MORPH_MESH_GUI.enabled,
        desc: "Главный feature-toggle MorphMesh. Off освобождает production surface meshes; On создаёт канонический Near/Mid/Far layout.",
    },
    {
        name: "window units",
        desc: "Все window — полная нечётная ширина квадратной зоны в базовых MorphMesh-чанках: world_width = window * base_chunk_size. Контракт гарантирует Near < Mid < Far минимум на одно кольцо чанков; например 5 при chunk size 5 означает квадрат 25×25 world units.",
    },
    {
        name: "resolution units",
        desc: "Resolution — число сегментов на сторону одного чанка. Контракт держит Near >= Mid >= Far; при пересечении ограничивается только редактируемое поле, соседние настройки не меняются.",
    },
    {
        name: MORPH_MESH_GUI.nearWindow,
        desc: "Самостоятельная полная ширина зелёной Near-зоны.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.midWindow,
        desc: "Полный внешний размер жёлтой зоны Mid. Жёлтое кольцо лежит между Near и Mid window.",
        legend: [MORPH_MESH_LOD_LEGEND[1]],
    },
    {
        name: MORPH_MESH_GUI.farWindow,
        desc: "Самостоятельная полная ширина всей красной Far-зоны.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.nearResolution,
        desc: "Самостоятельное максимальное разрешение Near-чанков.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.midResolution,
        desc: "Отдельное разрешение Mid-чанков между Near и Far.",
        legend: [MORPH_MESH_LOD_LEGEND[1]],
    },
    {
        name: MORPH_MESH_GUI.farResolution,
        desc: "Самостоятельное минимальное разрешение Far-чанков.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.cameraFrustum,
        desc: "При On каждый готовый сектор проверяется по camera, которую Hero отдаёт как debug preview, иначе по frame camera. Off оставляет все сектора в draw; движение камеры, time и field offset не вызывают rebuild.",
    },
    {
        name: "LOD debug",
        desc: "Header D показывает полную planned production zoning: зелёный Near, жёлтый Mid, красный Far. Выбранный Representation, frustum, density и production master не вырезают planned-сетку; debug не создаёт render target.",
        legend: MORPH_MESH_LOD_LEGEND,
    },
];

export const MORPH_MESH_SURFACE_LAYOUT_MONITORS: MonitorListItem[] = [
    { key: "mode", label: "active mode" },
    { key: "chunk_size", label: "chunk world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "near_width", label: "near world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "mid_width", label: "mid world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "far_width", label: "far world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "vertical_lod", label: "vertical tier" },
    { key: "altitude_cells", label: "altitude, cells", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const MORPH_MESH_VERTICAL_LOD_INFO: ConfigDescriptionItem[] = [
    {
        name: "Vertical LOD",
        label: "Вертикаль",
        desc: "Общая вертикальная политика surface-слоёв (SurfaceVerticalLodPolicy): |Y-дистанция| героя до поверхности в клетках (амендмент §3.1; камера — только frustum) выбирает tier near/fit/far/off с гистерезисом. Tier понижает пер-band разрешение секторов (fit: Near→Mid, far: все→Far) обычной пересборкой по stateKey; окна и identity секторов не меняются. При off поверхность остаётся на Far-разрешении и не исчезает — дыра в мире хуже низкополигональной земли.",
        fieldHelp: false,
    },
    { name: "near end, cells", label: "Конец полного качества", desc: "До этой высоты сектора строятся штатными разрешениями зон.", showInInfo: false },
    { name: "fit end, cells", label: "Конец среднего", desc: "До этой высоты Near-зона строится Mid-разрешением.", showInInfo: false },
    { name: "far end, cells", label: "Дальняя граница", desc: "Выше все зоны строятся Far-разрешением.", showInInfo: false },
    { name: "hysteresis, cells", label: "Мёртвая зона", desc: "Запас у границ против частой пересборки при зависании на границе.", showInInfo: false },
    { name: "cost", fieldHelp: false, desc: "Стоимость: одна выборка высоты на кадр; пересборка секторов происходит только при смене tier (редко благодаря гистерезису), как при обычной смене разрешения." },
];

export const MORPH_MESH_LAYOUT_MODE_INFO: ConfigDescriptionItem[] = [
    {
        name: "frustum",
        desc: "On не отправляет в draw сектора вне активной render-camera; Off честно отключает и custom, и Three.js frustum culling для сравнения. Records и height-data в обоих режимах сохраняются.",
    },
];

export const MORPH_MESH_SURFACE_RESOLUTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "near_resolution",
        desc: "Сегменты одной Near-ячейки. Это качество carrier mesh, а не размер чанка или плотность объектов.",
    },
    {
        name: "mid_resolution",
        desc: "Сегменты одной Mid-ячейки; ограничиваются между Near и Far для бесшовного перехода.",
    },
    {
        name: "far_resolution",
        desc: "Сегменты одной Far-ячейки. World Map не использует этот PBR mesh и строит отдельную дешёвую проекцию.",
    },
];

export const MORPH_MESH_CHUNK_REPRESENTATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "representation role",
        desc: "Единый редактируемый owner-side selector выбирает реальное представление MorphMesh. Near/Mid/Far пересобирают текущий carrier extent с разрешением выбранной ступени; D продолжает показывать production zoning, а не выбранный test mode.",
        fieldHelp: false,
        bullets: [
            "Auto · Production — штатная Near/Mid/Far раскладка.",
            "Near/Mid/Far — те же sector identities и material path на текущем extent, но одно выбранное resolution.",
            "Map · Schematic Gizmo — дешёвая height/density проекция без PBR; это schematic-стадия, а не LOD 3/4.",
            "Если source или composition host недоступен, requested mode сохраняется, effective mode честно остаётся Auto с причиной.",
            "Selector не меняет границы production layout и не подменяет D-сетку.",
        ],
    },
    {
        name: "representation_mode",
        desc: "Auto сохраняет production zoning. Near, Mid и Far реально пересобирают carrier mesh для сравнения качества и стоимости. Map запрашивает schematic host; если source или host недоступен, effective mode остаётся Auto без потери поверхности.",
        showInInfo: false,
    },
];

export const MORPH_MESH_MATERIAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "color",
        desc: "Базовый diffuse-цвет Legacy material. Environment PBR использует albedo выбранной темы и не наследует этот цвет.",
    },
    {
        name: "roughness",
        desc: "Шероховатость Legacy material. Больше = мягче блик, меньше = более глянцевая поверхность.",
    },
    {
        name: "metalness",
        desc: "Металличность Legacy material. Environment PBR земли остаётся dielectric и использует собственную roughness-настройку.",
    },
];

export const MORPH_MESH_WORLD_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "dTime",
        desc: "-1 означает runtime time. Значение >= 0 фиксирует фазу поверхности для статичного теста формы.",
    },
    {
        name: "amplitude",
        desc: "Высота генерации WorldField. Это меняет и визуальную поверхность, и общий height sampler.",
    },
    {
        name: "frequency",
        desc: "Частота шума поверхности. Больше = холмы чаще и резче; меньше = крупные плавные волны.",
    },
    {
        name: "speed",
        desc: "Carrier-speed поля в X/Z. В WORLD_SCROLL это тестовый способ двигать пространство относительно героя; Space field должен читать это как относительную скорость.",
    },
];

export const MORPH_MESH_SHADER_DETAIL_INFO: ConfigDescriptionItem[] = [
    {
        name: "cameraDens / cameraRad",
        desc: "Legacy shader-параметры плотности/радиуса около камеры. Это визуальная деформация, не физический радиус поля.",
    },
    {
        name: "distortion",
        desc: "uDistortionFrequency/uDistortionStrength управляют шумовым искажением vertex-сцены поверх базового height field.",
    },
    {
        name: "displacement",
        desc: "uDisplacementFrequency/uDisplacementStrength управляют дополнительным displacement-слоем shader-а. Это visual-detail, не источник коллизии.",
    },
];

/** Dense metadata остаётся общей декларацией; текущие backend — LodDebug/DebugMapDock. */
export const MORPH_MESH_SURFACE_WORLD_DEBUG_META: DebugGizmoSetMeta = {
    ownerId: "morph_mesh_surface",
    accent: MORPH_MESH_GUI.accent,
    items: [
        {
            key: "morph_surface_near_layout",
            kind: "path",
            space: "CHUNK_LOCAL",
            anchor: { kind: "chunk_cell" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.near,
            cost: "dense",
            label: "Near layout",
            description: "Запланированная Near-область carrier-секторов MorphMesh.",
            owner: "morph_mesh_surface",
            channelKey: "layout",
            legendShape: "area",
            backendHint: "morph_lod_trace",
        },
        {
            key: "morph_surface_mid_layout",
            kind: "path",
            space: "CHUNK_LOCAL",
            anchor: { kind: "chunk_cell" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.mid,
            cost: "dense",
            label: "Mid layout",
            description: "Запланированная Mid-область carrier-секторов.",
            owner: "morph_mesh_surface",
            channelKey: "layout",
            legendShape: "area",
            backendHint: "morph_lod_trace",
        },
        {
            key: "morph_surface_far_layout",
            kind: "path",
            space: "CHUNK_LOCAL",
            anchor: { kind: "chunk_cell" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.far,
            cost: "dense",
            label: "Far layout",
            description: "Полная внешняя граница carrier-секторов MorphMesh.",
            owner: "morph_mesh_surface",
            channelKey: "layout",
            legendShape: "area",
            backendHint: "morph_lod_trace",
        },
    ],
};

export const MORPH_MESH_SURFACE_COVERAGE_FIELDS = [
    "config.enable",
    "config.shaderMat.display",
    "config.shaderMat.opacity",
    "config.lod.frustum_visibility",
    "config.representation.mode",
    "config.lod.near_window",
    "config.lod.mid_window",
    "config.lod.far_window",
    "config.lod.near_resolution",
    "config.lod.mid_resolution",
    "config.lod.far_resolution",
    "config.lod.vertical_lod.enabled",
    "config.lod.vertical_lod.near_end_cells",
    "config.lod.vertical_lod.fit_end_cells",
    "config.lod.vertical_lod.far_end_cells",
    "config.lod.vertical_lod.hysteresis_cells",
    "config.lod.vertical_lod.smoothing_s",
    "config.lod.debug.enabled",
    "config.lod.debug.height_offset",
    "runtime.surface_records",
    "runtime.frustum_visible_records",
] as const;

export const MORPH_MESH_SURFACE_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: MORPH_MESH_SURFACE_WORLD_DEBUG_META.ownerId,
    entries: [
        { field: "config.enable", consumer: "MorphMesh.setEnabled", datum: null, backend: "legend", status: "active" },
        { field: "config.shaderMat.display", consumer: "MorphMesh._shouldBuildSurfaceMeshes", datum: null, backend: "info", status: "active" },
        { field: "config.shaderMat.opacity", consumer: "MorphMesh._getSurfaceOpacity", datum: null, backend: "info", status: "active" },
        { field: "config.lod.frustum_visibility", consumer: "MorphMesh._syncCameraFrustumVisibility", datum: null, backend: "monitor", status: "active" },
        { field: "config.representation.mode", consumer: "MorphMesh._getForcedRepresentationLodBand / MorphMeshChunkRepresentationAdapter / Sun-FlayApp._syncWorldMapPresentation", datum: null, backend: "info", status: "active" },
        { field: "config.lod.near_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_near_layout", backend: "dense", status: "active" },
        { field: "config.lod.mid_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_mid_layout", backend: "dense", status: "active" },
        { field: "config.lod.far_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_far_layout", backend: "dense", status: "active" },
        { field: "config.lod.near_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
        { field: "config.lod.mid_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
        { field: "config.lod.far_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
        { field: "config.lod.vertical_lod.enabled", consumer: "MorphMesh._syncVerticalLodTier (SurfaceVerticalLodPolicy)", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.vertical_lod.near_end_cells", consumer: "MorphMesh._syncVerticalLodTier (SurfaceVerticalLodPolicy)", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.vertical_lod.fit_end_cells", consumer: "MorphMesh._syncVerticalLodTier (SurfaceVerticalLodPolicy)", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.vertical_lod.far_end_cells", consumer: "MorphMesh._syncVerticalLodTier (SurfaceVerticalLodPolicy)", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.vertical_lod.hysteresis_cells", consumer: "MorphMesh._syncVerticalLodTier (SurfaceVerticalLodPolicy)", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.vertical_lod.smoothing_s", consumer: null, datum: null, backend: "none", status: "unused", note: "Морф применяет tier дискретной пересборкой секторов; мягкость даёт гистерезис, сглаживание веса не потребляется." },
        { field: "config.lod.debug.enabled", consumer: "MorphMesh._syncLodDebug", datum: null, backend: "legend", status: "active" },
        { field: "config.lod.debug.height_offset", consumer: "MorphMeshLodDebug.sync", datum: null, backend: "info", status: "active" },
        { field: "runtime.surface_records", consumer: "MorphMesh._surfaceMeshes", datum: null, backend: "monitor", status: "active" },
        { field: "runtime.frustum_visible_records", consumer: "MorphMesh._syncCameraFrustumVisibility", datum: null, backend: "monitor", status: "active" },
    ],
};

export const MORPH_MESH_SCATTER_WORLD_DEBUG_META: DebugGizmoSetMeta = {
    ownerId: "morph_mesh_scatter",
    accent: MORPH_MESH_GUI.accent,
    items: [
        {
            key: "morph_scatter_near_records",
            kind: "point",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.near,
            cost: "dense",
            label: "Near records",
            description: "Retained scatter records и production points Near.",
            owner: "morph_mesh_scatter",
            channelKey: "records",
            legendShape: "point",
            backendHint: "debug_map_dock:surface-objects",
        },
        {
            key: "morph_scatter_mid_records",
            kind: "point",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.mid,
            cost: "dense",
            label: "Mid records",
            description: "Retained scatter records и production points Mid.",
            owner: "morph_mesh_scatter",
            channelKey: "records",
            legendShape: "point",
            backendHint: "debug_map_dock:surface-objects",
        },
        {
            key: "morph_scatter_preload_records",
            kind: "point",
            space: "MAP_2D",
            anchor: { kind: "map_uv" },
            unit: "world_units",
            color: CHUNK_TIER_COLORS.preload,
            cost: "dense",
            label: "Preload records",
            description: "Retained scatter records и production points внешнего появления.",
            owner: "morph_mesh_scatter",
            channelKey: "records",
            legendShape: "point",
            backendHint: "debug_map_dock:surface-objects",
        },
    ],
};

export const MORPH_MESH_SCATTER_COVERAGE_FIELDS = [
    "environment.enabled",
    "scatter.enabled",
    "scatter.ground_mask_mode",
    "scatter.seed",
    "scatter.rocks",
    "scatter.scrub",
    "scatter.ground_cover",
    "scatter.near_chunks",
    "scatter.mid_chunks",
    "scatter.preload_chunks",
    "scatter.fade_seconds",
    "scatter.rock_per_chunk",
    "scatter.scrub_per_chunk",
    "scatter.cover_per_chunk",
    "scatter.mid_density",
    "scatter.max_slope",
    "scatter.rock_size_m",
    "scatter.scrub_size_m",
    "scatter.cover_size_m",
    "scatter.cast_shadows",
    "scatter.map_debug_enabled",
    "scatter.debug_enabled",
    "scatter.debug_height_offset",
    "runtime.active_chunks",
    "runtime.near_chunks",
    "runtime.mid_chunks",
    "runtime.preload_chunks",
    "runtime.instances",
    "runtime.visible_instances",
    "runtime.transitions",
] as const;

export const MORPH_MESH_SCATTER_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: MORPH_MESH_SCATTER_WORLD_DEBUG_META.ownerId,
    entries: [
        { field: "environment.enabled", consumer: "MorphMeshEnvironmentScatter.update", datum: null, backend: "legend", status: "active" },
        { field: "scatter.enabled", consumer: "MorphMeshEnvironmentScatter.update", datum: null, backend: "legend", status: "active" },
        { field: "scatter.ground_mask_mode", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.seed", consumer: "MorphMeshEnvironmentScatter._createChunkRecord", datum: null, backend: "info", status: "active" },
        { field: "scatter.rocks", consumer: "MorphMeshEnvironmentScatter._createChunkRecord", datum: null, backend: "legend", status: "active" },
        { field: "scatter.scrub", consumer: "MorphMeshEnvironmentScatter._createChunkRecord", datum: null, backend: "legend", status: "active" },
        { field: "scatter.ground_cover", consumer: "MorphMeshEnvironmentScatter._createChunkRecord", datum: null, backend: "legend", status: "active" },
        { field: "scatter.near_chunks", consumer: "MorphMeshEnvironmentScatter._collectDesiredChunks", datum: "morph_scatter_near_records", backend: "map", status: "active" },
        { field: "scatter.mid_chunks", consumer: "MorphMeshEnvironmentScatter._collectDesiredChunks", datum: "morph_scatter_mid_records", backend: "map", status: "active" },
        { field: "scatter.preload_chunks", consumer: "MorphMeshEnvironmentScatter._getSpatialSpawnVisibility", datum: "morph_scatter_preload_records", backend: "map", status: "active" },
        { field: "scatter.fade_seconds", consumer: "MorphMeshEnvironmentScatter._updateTransitions", datum: null, backend: "info", status: "active" },
        { field: "scatter.rock_per_chunk", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.scrub_per_chunk", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.cover_per_chunk", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.mid_density", consumer: null, datum: null, backend: "none", status: "legacy" },
        { field: "scatter.max_slope", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.rock_size_m", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.scrub_size_m", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.cover_size_m", consumer: "MorphMeshEnvironmentScatter._populateChunk", datum: null, backend: "info", status: "active" },
        { field: "scatter.cast_shadows", consumer: "MorphMeshEnvironmentScatter._makeMesh", datum: null, backend: "info", status: "active" },
        { field: "scatter.map_debug_enabled", consumer: "DebugMapDock._renderMap", datum: null, backend: "legend", status: "active" },
        { field: "scatter.debug_enabled", consumer: "MorphMeshEnvironmentScatter._syncPlannedChunkTrace", datum: null, backend: "legend", status: "active" },
        { field: "scatter.debug_height_offset", consumer: "MorphMeshEnvironmentScatter._syncPlannedChunkTrace", datum: null, backend: "info", status: "active" },
        { field: "runtime.active_chunks", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: null, backend: "monitor", status: "active" },
        { field: "runtime.near_chunks", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: "morph_scatter_near_records", backend: "map", status: "active" },
        { field: "runtime.mid_chunks", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: "morph_scatter_mid_records", backend: "map", status: "active" },
        { field: "runtime.preload_chunks", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: "morph_scatter_preload_records", backend: "map", status: "active" },
        { field: "runtime.instances", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: null, backend: "monitor", status: "active" },
        { field: "runtime.visible_instances", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: null, backend: "monitor", status: "active" },
        { field: "runtime.transitions", consumer: "MorphMeshEnvironmentScatter._syncRuntime", datum: null, backend: "monitor", status: "active" },
    ],
};
