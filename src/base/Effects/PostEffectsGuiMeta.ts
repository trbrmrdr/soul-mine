import { ConfigDescriptionItem } from "../tweakpane/TweakpaneTools";

export const POST_EFFECTS_INFO: ConfigDescriptionItem[] = [
    {
        name: "order",
        desc: "Scene → Streak → Bloom → Pencil → Aqua → Recolor → Glitch → Output. Отключённые проходы пропускаются composer.",
    },
    {
        name: "storage",
        desc: "Группа сохраняется отдельно для текущего проекта; общий reset возвращает все эффекты и вложенные render budgets к defaults.",
    },
    {
        name: "header power / quick FX",
        desc: "Power в заголовке показывает off/mixed/on. Общий FX временно выключает все проходы и повторным нажатием восстанавливает только ранее активные; Pencil учитывается, но не занимает отдельную кнопку нижней панели.",
    },
];
