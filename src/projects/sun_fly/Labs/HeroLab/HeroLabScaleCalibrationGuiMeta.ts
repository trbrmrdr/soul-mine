import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

const groupInfo = (desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name: "Назначение",
    desc,
    bullets,
    fieldHelp: false,
});

const fieldInfo = (name: string, label: string, desc: string): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    showInInfo: false,
});

export const HERO_LAB_SCALE_CALIBRATION_INFO: ConfigDescriptionItem[] = [
    groupInfo(
        "Калибрует character-scoped Model mount по единому физическому масштабу лаборатории.",
        [
            "Bounds измеряются после текущих position, rotation и scale модели.",
            "В Motion тот же блок может читать live bounds production Hero через runtime-only source без второго config.",
            "Fit меняет только существующий HeroModel mount.scale; второй scale не создаётся.",
            "Для внешнего read-only source Fit недоступен; включить его может только canonical apply callback владельца Hero.",
            "meters / world unit читается из MorphMesh World Scale; лаборатория не создаёт второго владельца масштаба.",
            "Камера, коллизии, движение и production world config не изменяются.",
        ],
    ),
    fieldInfo("reference_enabled", "Показать эталон", "Показывает рядом с моделью эталон выбранной физической длины."),
    fieldInfo("reference_size_m", "Размер эталона", "Физическая длина эталона; для быстрой проверки удобно задавать 0.1 м или 1 м."),
    fieldInfo("principal_dimension", "Главный габарит", "Выбирает world-space height, width или depth, по которому вычисляется Fit."),
    fieldInfo("target_size_m", "Целевой размер", "Желаемый физический размер выбранного главного габарита."),
];
