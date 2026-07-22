import { ConfigDescriptionItem, DebugLegendItem } from "../../../../base/tweakpane/TweakpaneTools";
import { HERO_LAB_DEBUG_COLORS } from "./HeroLabDebugColors";

export const HERO_LAB_BOUNDS_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "bounds", label: "Bounds", description: "World-space bounds Studio asset или текущего animated Motion Hero.", color: HERO_LAB_DEBUG_COLORS.bounds, shape: "volume" },
];

export const HERO_LAB_LIGHT_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "key", label: "Key", description: "Source handle и направление Key light.", color: HERO_LAB_DEBUG_COLORS.lightKey, shape: "point" },
    { id: "fill", label: "Fill", description: "Source handle и направление Fill light.", color: HERO_LAB_DEBUG_COLORS.lightFill, shape: "point" },
    { id: "rim", label: "Rim", description: "Source handle и направление Rim light.", color: HERO_LAB_DEBUG_COLORS.lightRim, shape: "point" },
    { id: "back", label: "Back", description: "Source handle и направление Back light.", color: HERO_LAB_DEBUG_COLORS.lightBack, shape: "point" },
    { id: "target", label: "Target", description: "Target handles всех Studio Lights.", color: HERO_LAB_DEBUG_COLORS.lightTarget, shape: "point" },
];

export const HERO_LAB_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "character",
        desc: "Выбирает asset для проверки. Character entries читают production CharacterProfile; creature entries нужны для медуз и других моделей без игрового профиля.",
    },
    {
        name: "autosave",
        desc: "BaseApp сохраняет pose общей Development Camera. Hero Lab хранит display/lights в lab storage, а mount/material/visual details в character-scoped storage выбранного asset. Экспорт находится в Base → Tools.",
    },
    {
        name: "camera ownership",
        desc: "В Studio камерой, Orbit и WASD владеет BaseApp. В Motion три атомарных действия выбирают согласованную пару камеры и ввода; ручные view/input остаются только Advanced-настройкой.",
    },
    {
        name: "World Scale / Character Size",
        desc: "Общий для Studio и Motion блок показывает габариты активной модели в world units и метрах. В Motion измеряются реальные render-mesh bounds загруженного Hero, но scale автоматически не меняется.",
    },
];

export const HERO_LAB_STUDIO_INFO: ConfigDescriptionItem[] = [
    {
        name: "Studio / Asset Inspector",
        desc: "Изолированный mount/framing выбранной модели. Animation, материалы и свет вынесены в соседний Studio Tools, а общая поверхность — в Scene; все Studio controls скрываются в Motion, чтобы HeroModel не путался с живым production Hero.",
    },
    {
        name: "Frame selected",
        desc: "Явно помещает выбранную Studio-модель в кадр, сохраняя текущее направление обзора. Автоматическое кадрирование управляется frame after load.",
    },
    {
        name: "fitOnLoad",
        label: "Кадрировать после загрузки",
        desc: "После готовности нового asset помещает его в кадр, сохраняя текущее направление обзора.",
        showInInfo: false,
    },
    {
        name: "autoRotate",
        label: "Автовращение модели",
        desc: "Вращает только Studio-модель для осмотра; production Motion Hero и камера не изменяются.",
        showInInfo: false,
    },
    {
        name: "autoRotateSpeed",
        label: "Скорость автовращения",
        desc: "Задаёт скорость и знак вращения Studio-модели вокруг вертикальной оси.",
        showInInfo: false,
    },
];

export const HERO_LAB_REFERENCE_SURFACE_INFO: ConfigDescriptionItem[] = [
    {
        name: "reference surface",
        desc: "Синяя плоскость и сетка используют одну высоту с аналитическим surface sampler героя. Это не MorphMesh и не второй production collider: в Motion персонаж читает обычный Hero world-context этой лаборатории.",
    },
    {
        name: "motion placement",
        desc: "В Motion zero закрепляет поверхность на Y=0, manual y переносит одновременно mesh, grid, sampler и collision guard. below model относится к Studio и в Motion безопасно означает world zero.",
    },
    {
        name: "actor root / visual bottom",
        desc: "Физический Actor Root и нижняя точка GLTF могут не совпадать из-за authored origin и Model mount. Лаборатория не исправляет mount автоматически: положение модели настраивается в Hero → Character → Model mount и проверяется существующими D-гизмо.",
    },
    {
        name: "physics gate",
        desc: "При активных Space Field и Surface Boundary поверхность удерживает Hero. Field Off, Surface Off, boundary_k=0 или полный pass-through разрешают пройти сквозь лабораторный пол; скрытие floor/grid меняет только отображение.",
    },
    {
        name: "floor_mode",
        label: "Режим высоты поверхности",
        desc: "zero использует Y=0; manual y читает floor_y; below model автоматически ставит пол под Studio-модель и в Motion не следует за движущимся Hero.",
        showInInfo: false,
    },
    {
        name: "floor_y",
        label: "Высота поверхности",
        desc: "В режиме manual y задаёт общую мировую высоту визуального пола, grid, аналитического sampler и collision guard.",
        showInInfo: false,
    },
    {
        name: "floor_gap",
        label: "Отступ Studio-пола",
        desc: "Используется только режимом below model в Studio и не смещает Actor Root или Model mount.",
        showInInfo: false,
    },
];

export const HERO_LAB_CAMERA_OWNERSHIP_INFO: ConfigDescriptionItem[] = [
    {
        name: "Inspect / Free",
        desc: "Включает Development Camera, помещает полностью загруженную модель в кадр по её реальным visual bounds и отдаёт камере inspect-ввод.",
    },
    {
        name: "Developer Follow",
        desc: "Development Camera следует за персонажем, а WASD/Shift остаются у камеры: смотреть на актора со стороны, не управляя им. Канонический второй режим по CAMERA_RUNTIME_RULES.",
    },
    {
        name: "Observe & Play",
        desc: "Оставляет Development Camera активной и следующей за персонажем, а gameplay-ввод передаёт production Hero. Advanced-режим: картинка с камеры разработки, клавиши — у героя.",
    },
    {
        name: "Hero Play",
        desc: "Одним handoff включает production HeroCamera и передаёт gameplay-ввод тому же Hero. Это стартовый Motion-режим.",
    },
    {
        name: "Quick CAM View / Debug",
        desc: "View переключается независимо: Game = Hero Camera, Observer = Development Camera вокруг Hero, Off = свободная Development Camera. GPU Preview и World D — отдельные debug-флаги и не меняют владельца scene-camera/input. Отдельной debug-камеры лаборатория не создаёт.",
    },
];

export const HERO_LAB_CAMERA_OWNERSHIP_ADVANCED_INFO: ConfigDescriptionItem[] = [
    {
        name: "view_camera",
        label: "Камера отображения",
        desc: "development использует единственную BaseApp Development Camera; hero доступен только в Motion при подключённой production HeroCamera.",
        showInInfo: false,
    },
    {
        name: "input_owner",
        label: "Владелец ввода",
        desc: "inspect отдаёт ввод Base ControlCamera, hero — production Hero, none явно освобождает обоих владельцев.",
        showInInfo: false,
    },
    {
        name: "ownership contract",
        desc: "Ручной override для диагностики. Несовместимая пара Hero Camera + Inspect нормализуется, чтобы лаборатория не оставалась без активного input owner.",
    },
];

export const HERO_LAB_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "Studio — просмотрщик модели: клипы, материалы, студийный свет. Motion — production Hero как в Sun-FlayApp: движение, физика, CharacterAnimationController, HeroCamera. Группы Hero / Space Field / Travel Mode появляются только в Motion. Для creature Motion недоступен: у модели нет CharacterProfile.",
    },
    {
        name: "flat lab ground",
        desc: "Motion получает дешёвую аналитическую плоскость с настраиваемой высотой, нормалью вверх и нулевым flow. Contact/landing использует штатный Space Field; при выключенной физике плоскость становится pass-through. MorphMesh, чанки, textures и streaming не создаются.",
    },
    {
        name: "debug scope",
        desc: "Hero Motion, Hero Camera, Model mount, Bounds и Studio Lights используют свои канонические D-каналы. Dense Field Debug чанков/узлов не монтируется, потому что flat-lab не создаёт WorldField; это не скрытый выключатель.",
    },
    {
        name: "character switch",
        desc: "Смена персонажа в Motion пересоздаёт production Hero с character-scoped конфигом. После готовности нового render mesh Development Camera один раз кадрирует его по фактическим bounds; внутренний Hero-селект ожидает завершения асинхронной загрузки.",
    },
];

export const HERO_LAB_ANIMATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "role",
        desc: "Роль из CharacterProfile. Если у asset нет профиля, role остаётся только меткой, а выбирать нужно raw clip.",
    },
    {
        name: "clip",
        desc: "Raw AnimationClip из загруженного glTF. Это честный список того, что реально есть в модели.",
    },
    {
        name: "scrub",
        desc: "Нормализованная позиция внутри активного клипа. При paused можно смотреть pose по кадрам.",
    },
];

export const HERO_LAB_MATERIAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "doubleSide / wireframe",
        desc: "Быстрая диагностика проблем с нормалями, альфой и вывернутыми поверхностями.",
    },
    {
        name: "roughness / metalness / emissive",
        desc: "Временные множители материалов только внутри lab. Они помогают оценить текстуры под светом, production profile не меняют.",
    },
];
