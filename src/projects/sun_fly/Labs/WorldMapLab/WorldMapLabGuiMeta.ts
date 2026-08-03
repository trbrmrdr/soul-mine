import type {
    ConfigDescriptionItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { WORLD_MAP_LEGEND } from "../../Components/WorldMap/WorldMapGuiMeta";

export const WORLD_MAP_LAB_ACCENT = "#58d9ff";

export const WORLD_MAP_LAB_INFO: ConfigDescriptionItem[] = [
    {
        name: "World Map Lab",
        desc: "Read-only композиция production MorphMesh, Grass, Trees и Hero. Карта читает owner-authored schematic sources и actor/surface state, не создавая второй мир, fake chunks или mirror config.",
        bullets: [
            "Все production-владельцы сохраняют собственные config/apply/save и lifecycle.",
            "Map Off прекращает document/schematic update и render карты, но не меняет enabled владельцев.",
            "BaseApp остаётся единственным владельцем Development Camera и inspect input.",
        ],
    },
    {
        name: "Camera / Input",
        desc: "Map → Editor Mode хранит единственные view camera, input owner и live/paused. Legacy hero camera/input мигрируют один раз и больше не сохраняются.",
    },
    {
        name: "Map legend",
        desc: "Цвета показывают fixed document trace, authored landmarks и actor snapshot; live residency остаётся в owner-local Chunks D.",
        legend: WORLD_MAP_LEGEND,
    },
];

export const WORLD_MAP_LAB_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "representation",
        desc: "proxy скрывает production-модель, full_model_static загружает модель без simulation tick, simulated включает штатные Hero prepare/finish frame.",
        showInInfo: false,
    },
    {
        name: "world_source",
        desc: "morph использует explicit MorphMeshHeroWorldAdapter; neutral использует общий HERO_STATIC_WORLD_CONTEXT без поверхности y=0 и без движения мира.",
        showInInfo: false,
    },
];

export const WORLD_MAP_LAB_RUNTIME_MONITORS: MonitorListItem[] = [
    { key: "representation", label: "representation" },
    { key: "viewCamera", label: "view camera" },
    { key: "inputOwner", label: "input owner" },
    { key: "worldSource", label: "hero world" },
    { key: "heroAsset", label: "hero asset" },
    { key: "surfaceAvailable", label: "surface" },
    { key: "reason", label: "availability" },
];
