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
        desc: "В Studio камерой, Orbit и WASD владеет BaseApp. При будущем Motion-режиме production HeroCamera становится дополнительной камерой Hero и получает input только после явного handoff.",
    },
];

export const HERO_LAB_CAMERA_OWNERSHIP_INFO: ConfigDescriptionItem[] = [
    {
        name: "view_camera",
        desc: "development использует единственную BaseApp Development Camera. hero доступен только в Motion, когда production HeroCamera подключена как capability героя.",
    },
    {
        name: "input_owner",
        desc: "inspect отдаёт input Base ControlCamera, hero — production Hero, none освобождает оба owner. Одновременный захват запрещён; hero view + inspect input разрешается в none.",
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
        name: "no surface",
        desc: "Motion работает в HERO_STATIC_WORLD_CONTEXT: физической поверхности нет (surface.available=false), floor/grid — только визуальные helpers. Contact/landing и terrain camera collision честно недоступны; движение — свободный полёт по осям. Настоящий surface provider подключается отдельной задачей.",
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
