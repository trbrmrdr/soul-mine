import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { HERO_ACTOR_DEBUG_LEGEND } from "./HeroDebugGuiMeta";

export const HERO_ACTOR_PROFILE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Bounds",
        desc: "Канонические размеры персонажа после Model mount. Из них камера строит Actor Exclusion, а Surface contact — объём взаимодействия; это не отдельный collision solver.",
        fieldHelp: false,
    },
    {
        name: "Surface contact",
        desc: "Профиль точки и объёма взаимодействия с surface/grass поверх Bounds. Физика camera collision остаётся в Camera / Collision.",
        fieldHelp: false,
    },
    {
        name: "debug",
        desc: "Главный D включает world-space Bounds & Contact; локальные debug в двух внутренних группах выбирают, какую часть рисовать.",
        legend: HERO_ACTOR_DEBUG_LEGEND,
        fieldHelp: false,
    },
];

export const HERO_ACTOR_BOUNDS_INFO: ConfigDescriptionItem[] = [
    {
        name: "measure model",
        desc: "Считает текущий Box/Sphere загруженной модели с учётом Model mount и сохраняет размеры в character-scope.",
    },
    {
        name: "debug",
        desc: "Показывает Box и Sphere канонических размеров модели. Главный D находится в заголовке Bounds & Contact.",
    },
    { name: "height", desc: "Полная высота измеренного объёма персонажа." },
    { name: "width", desc: "Ширина измеренного объёма по локальной горизонтали." },
    { name: "depth", desc: "Глубина измеренного объёма вдоль направления персонажа." },
    { name: "radius", desc: "Базовый горизонтальный радиус для Surface contact." },
    { name: "sphere_r", desc: "Радиус общей bounds-сферы; Camera Actor Exclusion использует его как исходный размер." },
    { name: "center", desc: "Локальный центр Bounds относительно Hero root." },
];

export const HERO_ACTOR_CONTACT_INFO: ConfigDescriptionItem[] = [
    {
        name: "auto",
        desc: "Использует contact offset этого профиля вместо Legacy contact offset ниже в этой группе.",
    },
    {
        name: "debug",
        desc: "Показывает контактную сферу и вертикальный кокон. Главный D находится в заголовке Bounds & Contact.",
    },
    { name: "offset", desc: "Локальное XYZ-смещение точки surface/grass-контакта относительно героя." },
    { name: "radius_k", desc: "Множитель Bounds radius для ширины контактного следа." },
    { name: "height_k", desc: "Множитель Bounds height для высоты контактного кокона." },
    { name: "pressure_k", desc: "Множитель давления контакта; итог дополнительно учитывает массу героя." },
    { name: "softness_k", desc: "Мягкость края контакта относительно итогового радиуса." },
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
