import type { ConfigDescriptionItem } from "../../../base/tweakpane/TweakpaneTools";

export const SKY_BOX_GUI = {
    folder: "SkyBox",
    accent: "#6ee7ff",
} as const;

export const SKY_BOX_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Показывает дальнюю BackSide-сферу streak-фона; при выключении mesh скрывается и update не меняет shader uniforms.",
    },
    {
        name: "glow / saturation",
        desc: "Glow масштабирует энергию линий до tone mapping, saturation усиливает цветовое разделение procedural streak-поля.",
    },
    {
        name: "count / length / width",
        desc: "Count задаёт частоту линий в shader-space, length и width меняют их продольный и поперечный профиль без изменения скорости движения.",
    },
];

export const SKY_BOX_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed",
        desc: "Базовая скорость накопления shader time; ноль замораживает streak-поле, но не выключает его render cost.",
    },
    {
        name: "angle",
        desc: "Поворачивает направление streak-линий в градусах относительно базовой экранной ориентации.",
    },
];

export const SKY_BOX_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero",
        desc: "Подмешивает к углу и времени разницу между фактическим движением Hero/WorldField и базовой скоростью мира; не перемещает сам sky sphere.",
    },
    {
        name: "glow delta",
        desc: "Максимальная добавка glow от нормализованной горизонтальной скорости героя.",
    },
    {
        name: "speed delta",
        desc: "Масштаб signed forward-реакции shader time: движение вперёд замедляет или ускоряет streak-поток без смены world speed.",
    },
];
