import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const MORPH_MESH_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "role",
        desc: "MorphMesh - визуальный renderer поверхности WorldField. Он строит mesh и material, но не должен владеть физикой удержания героя.",
    },
    {
        name: "space field",
        desc: "Физический response и debug потока должны уходить в Space field. MorphMesh остаётся таким же visual consumer, как трава.",
    },
];

export const MORPH_MESH_DISPLAY_INFO: ConfigDescriptionItem[] = [
    {
        name: "enable",
        desc: "Включает runtime поверхности. Если выключить, MorphMesh освобождает mesh и surface texture.",
    },
    {
        name: "display",
        desc: "flat рисует залитую поверхность, wireframe показывает сетку, hidden оставляет поле активным, но не рисует поверхность.",
    },
    {
        name: "opacity",
        desc: "Прозрачность визуальной поверхности. Значение 0 скрывает mesh, но не выключает WorldField и Space field.",
    },
];

export const MORPH_MESH_SIZE_INFO: ConfigDescriptionItem[] = [
    {
        name: "ch_size",
        desc: "Полный размер окна поверхности в чанках. Это квадрат mesh-чанков вокруг героя, который реально строится и рисуется.",
    },
    {
        name: "ch_size_c",
        desc: "Размер центральной зоны в чанках. Внутри неё используется повышенная детализация center res.",
    },
    {
        name: "center res",
        desc: "Разрешение геометрии центральных чанков. Больше = плотнее сетка около героя и дороже rebuild.",
    },
    {
        name: "outer res",
        desc: "Разрешение внешнего кольца чанков. Обычно ниже center res, чтобы дальняя поверхность была дешевле.",
    },
    {
        name: "center/outer",
        desc: "Сначала строится полный квадрат ch_size, затем внутри него выделяется ch_size_c. На границе используется transition-геометрия.",
    },
];

export const MORPH_MESH_MATERIAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "color",
        desc: "Базовый diffuse-цвет поверхности. Это только материал MorphMesh, не цвет debug-слоёв и не цвет травы.",
    },
    {
        name: "roughness",
        desc: "Шероховатость PBR-материала поверхности. Больше = мягче блик, меньше = более глянцевая поверхность.",
    },
    {
        name: "metalness",
        desc: "Металличность PBR-материала. Для земли обычно держать низко; для stylized/space surface можно поднимать.",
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
