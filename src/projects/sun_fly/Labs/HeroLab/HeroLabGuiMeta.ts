import { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const HERO_LAB_SCENE_INFO: ConfigDescriptionItem[] = [
    {
        name: "character",
        desc: "Выбирает asset для проверки. Character entries читают production CharacterProfile; creature entries нужны для медуз и других моделей без игрового профиля.",
    },
    {
        name: "fit",
        desc: "Подгоняет камеру под текущие bounds модели после mount scale/rotation/position.",
    },
    {
        name: "copy profile patch",
        desc: "Пишет в console JSON-патч с текущим hero_confModel.mount и списком animation clips, чтобы переносить настройки в CharacterProfile.",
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
