import type { FolderApi } from "tweakpane";

import { CHUNK_TIER_COLORS } from "./ChunkTierColors";
import "./ChunkWindowGui.scss";

export type ChunkWindowBand = "active" | "near" | "mid" | "far" | "preload";
export type ChunkWindowDimensions = 2 | 3;

export type ChunkWindowBandDefinition = {
    band: ChunkWindowBand;
    title: string;
    dimensions?: ChunkWindowDimensions;
    getOuterWindow: () => number;
    setOuterWindow: (outerWindow: number) => void;
    min: number;
    max: number;
    step?: number;
    getInnerWindow?: () => number;
    disabled?: () => boolean;
    /** Точная причина disabled-состояния (tooltip строки). */
    disabledReason?: () => string;
    onChange: (event?: { last?: boolean }) => void;
};

/**
 * Единая причина disabled-поля inert-зоны в Window Bands: зона показывается в
 * D-trace контрактом единых 4 зон, но runtime-тира у владельца нет.
 */
export const CHUNK_WINDOW_INERT_BAND_REASON =
    "Зона отсутствует в runtime владельца; зарезервирована контрактом появления объектов";

export type ChunkWindowBandGui = {
    refresh: () => void;
    bindings: readonly any[];
};

const oddWindowBounds = (min: number, max: number) => {
    const roundedMin = Math.max(1, Math.ceil(min));
    const roundedMax = Math.max(roundedMin, Math.floor(max));
    const minOdd = roundedMin % 2 === 0 ? roundedMin + 1 : roundedMin;
    const maxOdd = roundedMax % 2 === 0 ? roundedMax - 1 : roundedMax;
    return maxOdd >= minOdd
        ? { min: minOdd, max: maxOdd }
        : { min: minOdd, max: minOdd };
};

const normalizeOuterWindow = (value: unknown, min: number, max: number) => {
    const bounds = oddWindowBounds(min, max);
    const parsed = Number(value);
    const fallback = bounds.min;
    const rounded = Number.isFinite(parsed) ? Math.round(parsed) : fallback;
    const clamped = Math.max(bounds.min, Math.min(bounds.max, rounded));
    const odd = clamped % 2 === 0
        ? (clamped + 1 <= bounds.max ? clamped + 1 : clamped - 1)
        : clamped;
    return Math.max(bounds.min, Math.min(bounds.max, odd));
};

export const formatChunkWindow = (
    value: number,
    dimensions: ChunkWindowDimensions = 2,
) => Array.from({ length: dimensions }, () => Math.round(value)).join("×");

/**
 * Единая проекция LOD-границ: редактируется только правая граница, а левая
 * всегда вычисляется из предыдущей зоны. Runtime/config остаются у владельца.
 */
export function addChunkWindowBandGui(
    folder: FolderApi,
    definitions: readonly ChunkWindowBandDefinition[],
): ChunkWindowBandGui {
    const model: Record<string, number> = {};
    const bindings: any[] = [];
    const suffixMaxWindows = definitions.map((_, index) => definitions
        .slice(index)
        .reduce((limit, definition) => (
            Math.min(limit, oddWindowBounds(definition.min, definition.max).max)
        ), Number.POSITIVE_INFINITY));

    const readOuterWindows = () => {
        let previousOuter = 0;
        return definitions.map((definition, index) => {
            const declaredInner = index === 0
                ? normalizeOuterWindow(
                    definition.getInnerWindow?.() ?? 1,
                    1,
                    definition.max,
                )
                : previousOuter;
            const outer = normalizeOuterWindow(
                Math.max(definition.getOuterWindow(), declaredInner),
                definition.min,
                suffixMaxWindows[index],
            );
            previousOuter = outer;
            return outer;
        });
    };

    const writeMonotonicOuterWindows = (changedIndex: number, requested: number) => {
        const current = readOuterWindows();
        const definition = definitions[changedIndex];
        const inner = changedIndex === 0
            ? normalizeOuterWindow(definition.getInnerWindow?.() ?? 1, 1, definition.max)
            : current[changedIndex - 1];
        let previousOuter = normalizeOuterWindow(
            Math.max(requested, inner),
            definition.min,
            suffixMaxWindows[changedIndex],
        );
        definition.setOuterWindow(previousOuter);
        for (let index = changedIndex + 1; index < definitions.length; index++) {
            const next = definitions[index];
            previousOuter = normalizeOuterWindow(
                Math.max(next.getOuterWindow(), previousOuter),
                next.min,
                suffixMaxWindows[index],
            );
            next.setOuterWindow(previousOuter);
        }
    };

    const refresh = () => {
        const outerWindows = readOuterWindows();
        definitions.forEach((definition, index) => {
            const key = definition.band;
            const outerWindow = outerWindows[index];
            const innerWindow = index === 0
                ? definition.getInnerWindow?.() ?? 0
                : outerWindows[index - 1];
            model[key] = outerWindow;
            const binding = bindings[index];
            if (!binding) return;
            const dimensions = definition.dimensions ?? 2;
            binding.label = `${definition.title} · ${innerWindow === 0 ? "0" : formatChunkWindow(innerWindow, dimensions)}→${formatChunkWindow(outerWindow, dimensions)}`;
            const disabled = definition.disabled?.() === true;
            binding.disabled = disabled;
            const element = binding.element;
            if (element instanceof HTMLElement) {
                const reason = disabled ? (definition.disabledReason?.() ?? "").trim() : "";
                if (reason) element.title = reason;
                else if (definition.disabledReason) element.removeAttribute("title");
            }
            binding.refresh?.();
        });
    };

    definitions.forEach((definition, definitionIndex) => {
        const key = definition.band;
        model[key] = normalizeOuterWindow(definition.getOuterWindow(), definition.min, definition.max);
        const binding = folder.addInput(model, key, {
            label: definition.title,
            min: definition.min,
            max: definition.max,
            step: definition.step ?? 2,
        }).on("change", (event) => {
            writeMonotonicOuterWindows(definitionIndex, model[key]);
            definition.onChange(event);
            refresh();
        });
        binding.element?.classList.add("sunfly-chunk-window-band", `sunfly-chunk-window-band--${definition.band}`);
        if (definition.band === "near"
            || definition.band === "mid"
            || definition.band === "far"
            || definition.band === "preload") {
            binding.element?.style.setProperty(
                "--sunfly-chunk-band-color",
                CHUNK_TIER_COLORS[definition.band],
            );
        }
        bindings.push(binding);
    });

    refresh();
    return { refresh, bindings };
}

export const chunkRadiusToOuterWindow = (radius: number) => Math.max(0, Math.round(radius)) * 2 + 1;

export const chunkOuterWindowToRadius = (outerWindow: number) => Math.max(0, Math.round((outerWindow - 1) * 0.5));
