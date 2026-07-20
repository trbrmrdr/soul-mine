import { ConfigDescriptionItem, DebugLegendItem } from "../../../../base/tweakpane/TweakpaneTools";
import { HERO_MODEL_DEBUG_LEGEND } from "../../Components/Hero/HeroDebugGuiMeta";
import { HERO_LAB_DEBUG_COLORS } from "./HeroLabDebugColors";

export const HERO_LAB_BOUNDS_DEBUG_LEGEND: DebugLegendItem[] = [
    { id: "bounds", label: "Bounds", description: "World-space bounds загруженной модели.", color: HERO_LAB_DEBUG_COLORS.bounds, shape: "volume" },
];

export const HERO_LAB_MODEL_DEBUG_LEGEND = HERO_MODEL_DEBUG_LEGEND;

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
        desc: "Общий для Studio и Motion блок показывает габариты активной модели в world units и метрах относительно канонического MorphMesh World Scale. В Studio Fit меняет character-scoped Model mount.scale; в Motion размеры читаются из live bounds production Hero без второго scale-config.",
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
        desc: "Синяя плоскость и сетка — визуальный эталон Y=0. В Motion та же аналитическая плоскость является surface provider героя, а lab-only floor guard не даёт потерять actor при выключенном Space Field. Это не MorphMesh и не второй production collider.",
    },
    {
        name: "motion placement",
        desc: "В Motion физическая и визуальная поверхность закреплены на Y=0. floor_mode/floor_y/floor_gap используются только в Studio для осмотра модели.",
    },
];

export const HERO_LAB_CAMERA_OWNERSHIP_INFO: ConfigDescriptionItem[] = [
    {
        name: "Inspect / Free",
        desc: "Включает Development Camera и отдаёт ей inspect-ввод: свободный осмотр сцены без управления Hero.",
    },
    {
        name: "Observe & Play",
        desc: "Оставляет Development Camera активной и следующей за персонажем, а gameplay-ввод передаёт production Hero.",
    },
    {
        name: "Hero Play",
        desc: "Одним handoff включает production HeroCamera и передаёт gameplay-ввод тому же Hero. Это стартовый Motion-режим.",
    },
    {
        name: "view_camera",
        desc: "Advanced override: development использует единственную BaseApp Development Camera; hero доступен только в Motion при подключённой production HeroCamera.",
    },
    {
        name: "input_owner",
        desc: "Advanced override: inspect отдаёт ввод Base ControlCamera, hero — production Hero, none явно освобождает обоих владельцев. Несовместимая пара hero view + inspect больше не сохраняется как молчаливый no-input режим.",
    },
    {
        name: "handoff",
        desc: "Переход development → hero проходит через BaseApp handoffDevelopmentCameraToGameplay. Возврат включает Base camera на последней общей pose без второго controller.",
    },
];

export const HERO_LAB_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "mode",
        desc: "Studio — просмотрщик модели: клипы, материалы, студийный свет. Motion — production Hero как в Sun-FlayApp: движение, физика, CharacterAnimationController, HeroCamera. Группы Hero / Space Field / Travel Mode появляются только в Motion. Для creature Motion недоступен: у модели нет CharacterProfile.",
    },
    {
        name: "flat lab ground",
        desc: "Motion получает дешёвую аналитическую поверхность Y=0 с нормалью вверх и нулевым flow. Contact/landing использует штатный Space Field, а независимый lab floor guard сохраняет actor над плоскостью при выключенном поле. MorphMesh, чанки, textures и streaming не создаются.",
    },
    {
        name: "character switch",
        desc: "Смена персонажа в Motion пересоздаёт production Hero с character-scoped конфигом (confHero/confCamera/анимации) под lab namespace. Внутренний селект Hero → Character тоже работает; селект лаборатории следует за ним.",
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
