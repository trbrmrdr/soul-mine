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
    onChange: (event?: { last?: boolean }) => void;
};

export type ChunkWindowBandGui = {
    refresh: () => void;
    bindings: readonly any[];
};

const normalizeOuterWindow = (value: unknown, min: number, max: number) => {
    const parsed = Number(value);
    const fallback = Math.max(1, Math.round(min));
    const rounded = Number.isFinite(parsed) ? Math.round(parsed) : fallback;
    const odd = rounded % 2 === 0 ? rounded + 1 : rounded;
    return Math.max(min, Math.min(max, odd));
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

    const readOuterWindows = () => definitions.map((definition) => normalizeOuterWindow(
        definition.getOuterWindow(),
        definition.min,
        definition.max,
    ));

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
            binding.disabled = definition.disabled?.() === true;
            binding.refresh?.();
        });
    };

    definitions.forEach((definition) => {
        const key = definition.band;
        model[key] = normalizeOuterWindow(definition.getOuterWindow(), definition.min, definition.max);
        const binding = folder.addInput(model, key, {
            label: definition.title,
            min: definition.min,
            max: definition.max,
            step: definition.step ?? 2,
        }).on("change", (event) => {
            definition.setOuterWindow(normalizeOuterWindow(model[key], definition.min, definition.max));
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
