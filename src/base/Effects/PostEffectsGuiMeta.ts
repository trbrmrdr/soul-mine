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
];
