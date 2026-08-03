import type { Pane } from "tweakpane";
import { plugins } from "../../../../libs-extend/plugin-essentials-main/src";

const configuredPanes = new WeakSet<object>();

/**
 * Подключает тот же кастомный набор essentials, который использует Soulmine.
 * Host вызывает helper сразу после создания Pane, до добавления interval/fps blades.
 */
export function registerTPMenuEssentials(pane: Pane): void {
    if (configuredPanes.has(pane)) return;
    pane.registerPlugin({ plugins });
    configuredPanes.add(pane);
}
