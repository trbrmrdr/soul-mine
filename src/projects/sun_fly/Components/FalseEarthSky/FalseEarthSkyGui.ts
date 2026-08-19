import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    decorateTweakpaneFolder,
    type ConfigDescriptionItem,
    type MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";

import type { FalseEarthSky } from "./FalseEarthSky";
import { createFalseEarthSkyDefaults, FALSE_EARTH_SKY_LIMITS } from "./FalseEarthSkyConfig";

export const FALSE_EARTH_SKY_GUI = {
    folder: "False Earth Sky (Небо оригинала)",
    accent: "#9fb8ff",
    sections: {
        background: "Starmap (Карта звёзд)",
        stars: "Stars (Звёзды)",
    },
} as const;

const group = (name: string, desc: string, bullets: readonly string[] = []): ConfigDescriptionItem => ({ name, desc, bullets, fieldHelp: false });
const field = (name: string, label: string, desc: string): ConfigDescriptionItem => ({ name, label, desc, bullets: [], showInInfo: false });

export const FALSE_EARTH_SKY_INFO: ConfigDescriptionItem[] = [
    group(
        "False Earth Sky",
        "Тестовый слой неба оригинала False Earth: вращающаяся equirect-карта звёзд (NASA Deep Star Maps 2020, ktx2 4k) на куполе вокруг камеры + 500 мерцающих звёзд-точек на полусфере. Самостоятельный слой: наш SkyBox не трогает; рисуется первым без глубины.",
        [
            "Карта грузится KTX2Loader (basis-транскодер в public/assets/basis) при первом включении; Leva оригинала: intensity 0.1, speed 1.5, axis (0.2, 1, 0).",
            "Звёзды: радиус 190, слой rim 0.95..1, размер 0.5, цвет #bbd0f5, hue 0.1, мерцание 4 — как Stars.tsx.",
            "Ассеты и лицензия — public/assets/sky/false-earth/LICENSE.txt.",
        ],
    ),
    field("enabled", "включено", "Карта звёзд рисуется."),
    field("intensity", "яркость", "Яркость карты звёзд (оригинал 0.1)."),
    field("speed", "вращение", "Скорость вращения неба вокруг оси (оригинал 1.5)."),
    field("axis", "ось", "Ось вращения неба."),
    field("count", "звёзд", "Число звёзд-точек (rebuild)."),
    field("radius", "радиус", "Радиус полусферы звёзд, world units."),
    field("rim", "слой", "Доля радиуса, с которой начинается слой звёзд."),
    field("scale", "размер", "Размер звезды, world units."),
    field("color", "цвет", "Базовый цвет звёзд."),
    field("hue_variation", "разброс оттенка", "Hue-разброс по seed."),
    field("blink_speed", "мерцание", "Скорость мерцания."),
];

export const FALSE_EARTH_SKY_MONITORS: MonitorListItem[] = [
    { key: "map_source", label: "карта · факт" },
    { key: "stars", label: "звёзд" },
];

export type AddFalseEarthSkyGuiOptions = {
    parent: FolderApi;
    runtime: FalseEarthSky;
    onCommit: () => void;
    expanded?: boolean;
};

export function addFalseEarthSkyGui({ parent, runtime, onCommit, expanded = false }: AddFalseEarthSkyGuiOptions) {
    const config = runtime.config;
    const folder = parent.addFolder({ title: FALSE_EARTH_SKY_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, FALSE_EARTH_SKY_GUI.accent);
    const bindings: Array<{ disabled: boolean }> = [];
    const syncDisabled = () => { bindings.forEach((binding) => { binding.disabled = !config.enabled; }); };
    const commit = () => { runtime.applyConfig(); onCommit(); };
    const fieldChange = (event?: { last?: boolean }) => {
        runtime.applyConfig();
        if (event?.last === false) return;
        onCommit();
    };
    addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => { config.enabled = enabled; syncDisabled(); commit(); },
        tooltip: "Небо оригинала False Earth (карта звёзд + мерцающие звёзды)",
    });
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: FALSE_EARTH_SKY_INFO,
        model: runtime.runtimeState as unknown as Record<string, any>,
        monitors: FALSE_EARTH_SKY_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => createFalseEarthSkyDefaults() as unknown as Record<string, any>,
        tooltip: "Reset False Earth Sky",
        onReset: () => { (folder as any).refresh?.(); syncDisabled(); commit(); },
    });
    const bind = (target: Record<string, any>, key: string, params: Record<string, any>) => {
        const input = folder.addInput(target, key, { label: key, ...params }).on("change", fieldChange);
        bindings.push(input as unknown as { disabled: boolean });
        return input;
    };
    const L = FALSE_EARTH_SKY_LIMITS;
    addConfigSectionBlade({ folder, title: FALSE_EARTH_SKY_GUI.sections.background, accent: FALSE_EARTH_SKY_GUI.accent });
    const bg = config.background as unknown as Record<string, any>;
    bind(bg, "enabled", {});
    bind(bg, "intensity", L.background.intensity);
    bind(bg, "speed", L.background.speed);
    bind(bg, "axis", { x: L.background.axis, y: L.background.axis, z: L.background.axis });
    addConfigSectionBlade({ folder, title: FALSE_EARTH_SKY_GUI.sections.stars, accent: FALSE_EARTH_SKY_GUI.accent });
    const stars = config.stars as unknown as Record<string, any>;
    bind(stars, "enabled", {});
    bind(stars, "count", L.stars.count);
    bind(stars, "radius", L.stars.radius);
    bind(stars, "rim", L.stars.rim);
    bind(stars, "scale", L.stars.scale);
    bind(stars, "color", {});
    bind(stars, "hue_variation", L.stars.hue_variation);
    bind(stars, "blink_speed", L.stars.blink_speed);
    bind(stars, "intensity", L.stars.intensity);
    syncDisabled();
    return { folder, refresh: () => { (folder as any).refresh?.(); syncDisabled(); }, dispose: () => folder.dispose() };
}
