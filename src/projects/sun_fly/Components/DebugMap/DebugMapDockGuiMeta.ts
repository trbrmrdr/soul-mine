import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const DEBUG_MAP_DOCK_INFO: ConfigDescriptionItem[] = [
    {
        name: "Назначение",
        desc: "Собирает карты World, Grass, Cloud и Hero Camera в один dock без перекрывающихся независимых overlay.",
        fieldHelp: false,
        bullets: [
            "Stack — карты располагаются вертикально.",
            "Tabs — показывается выбранная вкладка.",
            "Overlay — выбранные карты совмещаются в одном viewport.",
            "Tree Density и Tree LOD включаются своими D у владельца или через Quick Control / DBG и накладываются на эту же World-панель.",
        ],
    },
    { name: "dock enabled", label: "Enable", desc: "Включает весь Debug Map Dock.", fieldHelp: false, showInInfo: false },
    { name: "World / Morph", label: "Карта World / Morph", desc: "Показывает карту WorldField и MorphMesh LOD.", showInInfo: false },
    { name: "Ground Height Mask", label: "Высотная маска земли", desc: "Добавляет ту же Height Alpha маску, которую MorphMesh и Grass используют для видимости и размещения.", showInInfo: false },
    { name: "Grass density", label: "Плотность травы", desc: "Добавляет density-map Grass в world-панель.", showInInfo: false },
    { name: "Hero camera panel", label: "Панель камеры героя", desc: "Показывает render preview Hero Camera.", showInInfo: false },
    { name: "Cloud state", label: "Состояние облаков", desc: "Показывает experimental Cloud State Field и автоматически включает его источник.", showInInfo: false },
    { name: "overlay opacity", label: "Прозрачность Overlay", desc: "Прозрачность верхней карты в Overlay mode.", showInInfo: false },
    { name: "legend", label: "Легенда", desc: "Показывает условные обозначения world-map.", showInInfo: false },
    { name: "World map Hz", label: "Частота World Map", desc: "Ограничивает частоту CPU-обновления world-map независимо от render FPS.", showInInfo: false },
];
