import type { DebugLegendItem, DebugLegendShape } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { DebugGizmoKind, DebugGizmoMeta, DebugGizmoSetMeta } from "./DebugGizmoContracts";
import type { DebugGizmoChannelSource } from "./DebugGizmoStage";

// Автоматическая сборка Tweakpane Debug Contract из декларативной metadata.
// Владелец описывает DebugGizmoSetMeta один раз; отсюда автоматически выводятся:
// - DebugLegendItem[] для addConfigDebugToggle(...) (легенда, каналы, цвета);
// - DebugGizmoChannelSource для DebugGizmoStage (та же маска каналов).
// GUI и renderer читают один и тот же channelModel владельца — правило
// DEBUG_GIZMO_RULES.ru.md: маска хранится в debug-config владельца,
// renderer не зависит от существования GUI, второй state не создаётся.
// Здесь только чистое отображение данных: без Tweakpane runtime, DOM и polling.

const KIND_LEGEND_SHAPES: Readonly<Record<DebugGizmoKind, DebugLegendShape>> = {
    vector: "line",
    phase: "area",
    scalar: "area",
    angle: "line",
    interval: "area",
    point: "point",
    bounds: "volume",
    count: "area",
    path: "line",
};

/** Форма маркера легенды: явная legendShape из metadata либо default по kind. */
export function resolveDebugGizmoLegendShape(meta: DebugGizmoMeta): DebugLegendShape {
    return meta.legendShape ?? KIND_LEGEND_SHAPES[meta.kind] ?? "line";
}

/**
 * Маска каналов stage поверх debug-config владельца.
 * Отсутствующий ключ считается включённым (default on), как в Field Debug.
 */
export function createDebugGizmoChannelSource(
    channelModel: Record<string, unknown>,
): DebugGizmoChannelSource {
    return {
        isEnabled: (channelKey: string) => channelModel[channelKey] !== false,
    };
}

export type DebugGizmoLegendOptions = {
    setMeta: DebugGizmoSetMeta;
    /**
     * Debug-config владельца, где живут channelKey-флаги. Без модели легенда
     * получается некликабельной (описание без каналов) — для read-only групп.
     */
    channelModel?: Record<string, unknown>;
    /** Обычный save/apply владельца; вызывается после записи флага канала. */
    onChange?: () => void;
};

/**
 * Строит DebugLegendItem[] из metadata владельца для addConfigDebugToggle(...).
 * Item-ы, разделяющие один channelKey, получают один общий channel-объект:
 * клик по любой строке меняет один и тот же флаг config, без второго state.
 * Вызывается один раз при создании GUI; per-frame работа отсутствует.
 */
export function createDebugGizmoLegend(options: DebugGizmoLegendOptions): DebugLegendItem[] {
    const { setMeta, channelModel, onChange } = options;
    const channelByKey = new Map<string, DebugLegendItem["channel"]>();
    const items: DebugLegendItem[] = [];

    for (let i = 0; i < setMeta.items.length; i++) {
        const meta = setMeta.items[i];
        let channel: DebugLegendItem["channel"];
        const channelKey = meta.channelKey;
        if (channelKey && channelModel) {
            channel = channelByKey.get(channelKey);
            if (!channel) {
                channel = {
                    isEnabled: () => channelModel[channelKey] !== false,
                    setEnabled: (enabled: boolean) => {
                        channelModel[channelKey] = enabled;
                        onChange?.();
                    },
                };
                channelByKey.set(channelKey, channel);
            }
        }
        items.push({
            id: meta.key,
            label: meta.label ?? meta.key,
            description: meta.description ?? "",
            color: meta.color,
            shape: resolveDebugGizmoLegendShape(meta),
            channel,
        });
    }
    return items;
}
