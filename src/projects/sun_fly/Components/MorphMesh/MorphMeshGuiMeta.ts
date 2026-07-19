import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import type { DebugCoverageLedger, DebugGizmoSetMeta } from "../../../../base/debug/DebugGizmoContracts";

export const MORPH_MESH_LOD_COLORS = {
    near: "#36d66b",
    mid: "#ffd84a",
    far: "#ff5a52",
} as const;

export const MORPH_MESH_SCATTER_COLORS = {
    near: "#48ff7a",
    mid: "#ffcf4a",
    preload: "#9a72ff",
} as const;

export const MORPH_MESH_LOD_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "morph_lod_near",
        label: "Near",
        description: "Чанки Near/center с максимальным разрешением поверхности.",
        color: MORPH_MESH_LOD_COLORS.near,
        shape: "area",
    },
    {
        id: "morph_lod_mid",
        label: "Mid",
        description: "Experimental-кольцо Mid с отдельным средним разрешением.",
        color: MORPH_MESH_LOD_COLORS.mid,
        shape: "area",
    },
    {
        id: "morph_lod_far",
        label: "Far",
        description: "Чанки Far/outer с минимальным разрешением поверхности.",
        color: MORPH_MESH_LOD_COLORS.far,
        shape: "area",
    },
];

export const MORPH_MESH_GUI = {
    folder: "MorphMesh",
    accent: "#55b9ff",
    enabled: "enabled",
    surfaceFolder: "Surface Layout",
    experimental: "experimental Near/Mid/Far",
    cameraFrustum: "player camera frustum",
    renderWindow: "render window",
    centerWindow: "center window",
    centerResolution: "center resolution",
    outerResolution: "outer resolution",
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
        name: MORPH_MESH_GUI.enabled,
        desc: "Главный feature-toggle MorphMesh. Off освобождает surface meshes и texture; On заново создаёт активный Center/Outer или Near/Mid/Far layout.",
    },
    {
        name: MORPH_MESH_GUI.experimental,
        desc: "Выбирает независимый topology-блок: off использует Center/Outer fallback, on использует отдельные Near/Mid/Far windows и resolutions. Это не главный enable MorphMesh и не streaming-система.",
    },
    {
        name: "window units",
        desc: "Все window — полная нечётная ширина квадратной зоны в базовых MorphMesh-чанках: world_width = window * base_chunk_size. Experimental гарантирует Near < Mid < Far минимум на одно кольцо чанков; например 5 при chunk size 5 означает квадрат 25×25 world units.",
    },
    {
        name: "resolution units",
        desc: "Resolution — число сегментов на сторону одного чанка. Experimental держит Near >= Mid >= Far; при пересечении ограничивается только редактируемое поле, соседние настройки не меняются.",
    },
    {
        name: MORPH_MESH_GUI.renderWindow,
        desc: "Fallback-only: полный внешний размер Center/Outer поверхности. Не меняет experimental Far.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.centerWindow,
        desc: "Fallback-only: полный размер центральной зоны. Не меняет experimental Near.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.nearWindow,
        desc: "Experimental-only: самостоятельная полная ширина зелёной Near-зоны.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.midWindow,
        desc: "Experimental-only: полный внешний размер жёлтой зоны Mid. Жёлтое кольцо лежит между near window и mid window.",
        legend: [MORPH_MESH_LOD_LEGEND[1]],
    },
    {
        name: MORPH_MESH_GUI.farWindow,
        desc: "Experimental-only: самостоятельная полная ширина всей красной Far-зоны.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.centerResolution,
        desc: "Fallback-only: разрешение центрального чанка.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.outerResolution,
        desc: "Fallback-only: разрешение внешних чанков.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.nearResolution,
        desc: "Experimental-only: самостоятельное максимальное разрешение Near-чанков.",
        legend: [MORPH_MESH_LOD_LEGEND[0]],
    },
    {
        name: MORPH_MESH_GUI.midResolution,
        desc: "Experimental-only: отдельное разрешение Mid-чанков между Near и Far.",
        legend: [MORPH_MESH_LOD_LEGEND[1]],
    },
    {
        name: MORPH_MESH_GUI.farResolution,
        desc: "Experimental-only: самостоятельное минимальное разрешение Far-чанков.",
        legend: [MORPH_MESH_LOD_LEGEND[2]],
    },
    {
        name: MORPH_MESH_GUI.cameraFrustum,
        desc: "Каждый готовый сектор проверяется по camera, которую Hero отдаёт как debug preview, иначе по frame camera. Проверка меняет только visible; движение камеры, time и field offset не вызывают rebuild.",
    },
    {
        name: "LOD debug",
        desc: "Header D показывает непересекающиеся полупрозрачные чанки, прошедшие player-camera visibility: зелёный Near/center, жёлтый Mid, красный Far/outer. В fallback жёлтая зона отсутствует; debug не создаёт render target.",
        legend: MORPH_MESH_LOD_LEGEND,
    },
];

export const MORPH_MESH_SURFACE_LAYOUT_MONITORS: MonitorListItem[] = [
    { key: "mode", label: "active mode" },
    { key: "chunk_size", label: "chunk world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "near_width", label: "near world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "mid_width", label: "mid world", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "far_width", label: "far world", format: (v: number) => Number(v || 0).toFixed(2) },
];

export const MORPH_MESH_LAYOUT_MODE_INFO: ConfigDescriptionItem[] = [
    {
        name: "lod_enabled",
        desc: "Переключает только topology поверхности между legacy Center/Outer и Near/Mid/Far. WorldField и сохранённые параметры обоих режимов не удаляются.",
    },
    {
        name: "frustum",
        desc: "Не отправляет в draw готовые сектора вне активной render-camera. Records и height-data при этом сохраняются.",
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
        desc: "Блок показывает доказуемые способы отображения одного MorphMesh owner-а. Он не переключает production runtime и не выдаёт planned D-сетку за LOD.",
        fieldHelp: false,
        bullets: [
            "Production Mesh — реальные sector meshes: максимум три LOD-ступени (индексы 0…2).",
            "Simplified Mesh — те же identities и material path с меньшим Mid/Far resolution, а не отдельная модель.",
            "Map Gizmo — дешёвые height/density samples без PBR, texture owner и второго Morph lifecycle.",
        ],
    },
    {
        name: "production_lod",
        desc: "Read-only активная topology и число используемых ступеней относительно реального максимума 3.",
        showInInfo: false,
    },
    {
        name: "mesh_representation",
        desc: "Read-only текущий production display: solid carrier, wireframe или hidden. Материал Legacy/PBR на число LOD не влияет.",
        showInInfo: false,
    },
    {
        name: "map_representation",
        desc: "Read-only schematic evidence карты: WorldField height/density gizmo без production PBR mesh.",
        showInInfo: false,
    },
];

export const MORPH_MESH_LEGACY_LAYOUT_INFO: ConfigDescriptionItem[] = [
    {
        name: "legacy_window",
        desc: "Полное внешнее окно старого Center/Outer режима. Не меняет сохранённые Near/Mid/Far значения.",
    },
    {
        name: "legacy_center",
        desc: "Полное центральное окно старого режима с отдельным разрешением.",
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
            color: MORPH_MESH_LOD_COLORS.near,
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
            color: MORPH_MESH_LOD_COLORS.mid,
            cost: "dense",
            label: "Mid layout",
            description: "Запланированная Mid-область experimental carrier-секторов.",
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
            color: MORPH_MESH_LOD_COLORS.far,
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
    "config.surface.ch_size",
    "config.surface.ch_size_c",
    "config.surface.centerResolution",
    "config.surface.outerResolution",
    "config.lod.enabled",
    "config.lod.frustum_visibility",
    "config.lod.near_window",
    "config.lod.mid_window",
    "config.lod.far_window",
    "config.lod.near_resolution",
    "config.lod.mid_resolution",
    "config.lod.far_resolution",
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
        { field: "config.surface.ch_size", consumer: "MorphMesh._getRenderWindowSize", datum: "morph_surface_far_layout", backend: "dense", status: "active" },
        { field: "config.surface.ch_size_c", consumer: "MorphMesh._getCenterWindowSize", datum: "morph_surface_near_layout", backend: "dense", status: "active" },
        { field: "config.surface.centerResolution", consumer: "MorphMesh._rebuildSurfaceMeshes", datum: null, backend: "info", status: "active" },
        { field: "config.surface.outerResolution", consumer: "MorphMesh._rebuildSurfaceMeshes", datum: null, backend: "info", status: "active" },
        { field: "config.lod.enabled", consumer: "MorphMesh._getActiveDebugLodLayout", datum: null, backend: "legend", status: "active" },
        { field: "config.lod.frustum_visibility", consumer: "MorphMesh._syncCameraFrustumVisibility", datum: null, backend: "monitor", status: "active" },
        { field: "config.lod.near_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_near_layout", backend: "dense", status: "active" },
        { field: "config.lod.mid_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_mid_layout", backend: "dense", status: "active" },
        { field: "config.lod.far_window", consumer: "createMorphMeshLodLayout", datum: "morph_surface_far_layout", backend: "dense", status: "active" },
        { field: "config.lod.near_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
        { field: "config.lod.mid_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
        { field: "config.lod.far_resolution", consumer: "MorphMesh._appendSurfaceSector", datum: null, backend: "info", status: "active" },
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
            color: MORPH_MESH_SCATTER_COLORS.near,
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
            color: MORPH_MESH_SCATTER_COLORS.mid,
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
            color: MORPH_MESH_SCATTER_COLORS.preload,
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
