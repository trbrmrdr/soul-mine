import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";

export const DEBUG_MAP_DOCK_INFO: ConfigDescriptionItem[] = [
    {
        name: "Назначение",
        desc: "Собирает CPU- и GPU-карты в один dock, показывает их доступность и не создаёт второй WebGL context или GPU readback.",
        fieldHelp: false,
        bullets: [
            "Stack — каждая включённая карта получает собственную панель.",
            "Tabs — показывается одна включённая доступная карта; недоступные вкладки остаются видимыми с причиной в tooltip.",
            "Overlay — одна Cloud State или Hero Camera служит GPU-базой, а включённые CPU-карты накладываются сверху.",
            "Tree Density, Tree LOD, Wind Density и Wind Vectors читают реальные D-каналы владельцев. DebugMapDock не хранит их дублирующие debug-флаги.",
        ],
    },
    { name: "dock enabled", label: "Enable", desc: "Включает весь Debug Map Dock.", fieldHelp: false, showInInfo: false },
    { name: "layout", label: "Компоновка", desc: "Выбирает независимые панели Stack, одну карту Tabs или совмещение Overlay.", showInInfo: false },
    { name: "active map / GPU base", label: "Активная карта / GPU-база", desc: "В Tabs выбирает единственную карту, а в Overlay — не более одной GPU-базы Cloud State или Hero Camera.", showInInfo: false },
    { name: "World / Morph", label: "Карта World / Morph", desc: "Включает самостоятельную CPU-карту WorldField, MorphMesh LOD, Hero и Camera.", showInInfo: false },
    { name: "Ground Height Mask", label: "Высотная маска земли", desc: "Включает самостоятельную карту production Height Alpha; при выключенном источнике вкладка показывает причину недоступности.", showInInfo: false },
    { name: "Grass density", label: "Плотность травы", desc: "Разрешает самостоятельную Grass Density карту; её реальный render дополнительно требует активный Density Map D владельца.", showInInfo: false },
    { name: "Hero camera panel", label: "Панель камеры героя", desc: "Разрешает GPU-preview Hero Camera без дополнительного WebGL context.", showInInfo: false },
    { name: "Cloud state", label: "Состояние облаков", desc: "Меняет реальный debug_map_enabled Cloud State Field, а не копию состояния внутри Dock.", showInInfo: false },
    { name: "map size", label: "Размер карты", desc: "Задаёт общий квадратный размер всех CPU- и GPU-панелей.", showInInfo: false },
    { name: "overlay opacity", label: "Прозрачность Overlay", desc: "Задаёт прозрачность CPU-карт над выбранной GPU-базой.", showInInfo: false },
    { name: "World map Hz", label: "Частота CPU-карт", desc: "Ограничивает общую частоту CPU-обновления карт независимо от render FPS.", showInInfo: false },
];
