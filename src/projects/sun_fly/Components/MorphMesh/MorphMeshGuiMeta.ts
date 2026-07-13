import type { ConfigDescriptionItem, DebugLegendItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";

export const MORPH_MESH_LOD_COLORS = {
    near: "#36d66b",
    mid: "#ffd84a",
    far: "#ff5a52",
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
