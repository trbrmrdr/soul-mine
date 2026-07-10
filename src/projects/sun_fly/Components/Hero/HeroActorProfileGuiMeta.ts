import type { ConfigDescriptionItem, MonitorListItem } from "../../../../base/tweakpane/TweakpaneTools";
import { HERO_ACTOR_DEBUG_LEGEND } from "./HeroDebugGuiMeta";

export const HERO_ACTOR_PROFILE_INFO: ConfigDescriptionItem[] = [
    {
        name: "measure bounds",
        desc: "Считает текущий Box/Sphere загруженной модели с учётом mount scale/rotation/position и сохраняет результат в character-scope.",
    },
    {
        name: "auto",
        desc: "Если включено, contactOffset actor-profile заменяет legacy dpos для surface interaction point. Сам actor-режим травы включается отдельно в Grass -> Interaction -> mode.",
    },
    {
        name: "radius/height scale",
        desc: "Художественные множители поверх измеренных размеров модели: ширина следа и высота кокона взаимодействия.",
    },
    {
        name: "pressure/softness",
        desc: "Множитель давления и мягкость края контакта. Масса нормализована так, чтобы текущая птица не усиливала trail резким скачком.",
    },
    {
        name: "debug",
        desc: "Рисует bounds модели, контактную сферу и вертикальный кокон actor-profile в world-space.",
        legend: HERO_ACTOR_DEBUG_LEGEND,
    },
];

export const HERO_ACTOR_PROFILE_MONITORS: MonitorListItem[] = [
    { key: "height", label: "actor_h", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "width", label: "actor_w", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "depth", label: "actor_d", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "radius", label: "actor_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "sphereRadius", label: "sphere_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolvedRadius", label: "contact_r", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolvedHeight", label: "contact_h", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolvedPressure", label: "pressure", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "resolvedSoftness", label: "softness", format: (v: number) => Number(v || 0).toFixed(3) },
];
