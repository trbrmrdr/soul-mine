import type {
    ConfigDescriptionItem,
    DebugLegendItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type {
    ChunkLayerField,
    ChunkLayerSection,
} from "./ChunkLayerControl";
import type { SurfaceVerticalLodConfig } from "./SurfaceVerticalLodPolicy";

export type SurfaceVerticalLodDebugBinding = {
    model: Record<string, any>;
    key: string;
    tooltip: string;
    legend: readonly DebugLegendItem[];
    onChange: (enabled: boolean) => void;
};

export type SurfaceVerticalLodSmoothingCapability = {
    /** True only when the owner applies smoothing_s in its production path. */
    applied: boolean;
    /** Unsupported owners may hide the field or keep it disabled with a reason. */
    hidden?: boolean;
    unavailableReason?: string;
};

export type CreateSurfaceVerticalLodSectionOptions = {
    config: SurfaceVerticalLodConfig;
    debug: SurfaceVerticalLodDebugBinding;
    info: readonly ConfigDescriptionItem[];
    getDefaults: () => SurfaceVerticalLodConfig;
    onChange: (event?: { last?: boolean }) => void;
    onReset: () => void;
    resetTooltip: string;
    smoothing: SurfaceVerticalLodSmoothingCapability;
    quickEnable?: boolean;
};

/**
 * Canonical Vertical LOD Folder for surface_shell owners.
 *
 * The returned section binds directly to the owner config and debug model.
 * It does not create a mirror config, runtime policy, or second save path.
 */
export function createSurfaceVerticalLodSection({
    config,
    debug,
    info,
    getDefaults,
    onChange,
    onReset,
    resetTooltip,
    smoothing,
    quickEnable = false,
}: CreateSurfaceVerticalLodSectionOptions): ChunkLayerSection {
    const model = config as unknown as Record<string, any>;
    const fields: ChunkLayerField[] = [
        {
            id: "vertical_enabled",
            label: "Enabled",
            model,
            key: "enabled",
            kind: "boolean",
            onChange,
            quick: quickEnable,
        },
        {
            id: "vertical_near_end",
            label: "Near End, cells",
            model,
            key: "near_end_cells",
            min: 0,
            max: 64,
            step: 1,
            onChange,
            tierColor: "near",
        },
        {
            id: "vertical_fit_end",
            label: "Fit End, cells",
            model,
            key: "fit_end_cells",
            min: 0,
            max: 128,
            step: 1,
            onChange,
            tierColor: "mid",
        },
        {
            id: "vertical_far_end",
            label: "Far End, cells",
            model,
            key: "far_end_cells",
            min: 0,
            max: 256,
            step: 1,
            onChange,
            tierColor: "far",
        },
        {
            id: "vertical_hysteresis",
            label: "Hysteresis, cells",
            model,
            key: "hysteresis_cells",
            min: 0,
            max: 4,
            step: 0.05,
            onChange,
        },
    ];

    if (!smoothing.hidden) {
        fields.push({
            id: "vertical_smoothing",
            label: "Smoothing, s",
            model,
            key: "smoothing_s",
            min: 0,
            max: 5,
            step: 0.05,
            disabled: smoothing.applied ? undefined : () => true,
            disabledReason: smoothing.applied
                ? undefined
                : () => smoothing.unavailableReason
                    ?? "Owner does not apply temporal Vertical LOD smoothing",
            onChange,
        });
    }

    return {
        id: "vertical_lod",
        title: "Vertical LOD (Вертикаль)",
        foldable: true,
        headerEnableFieldId: "vertical_enabled",
        debug,
        info,
        reset: {
            target: model,
            // Reset секции возвращает пороги/hysteresis/smoothing к дефолтам,
            // но СОХРАНЯЕТ текущий enabled: сброс master-гейта в false выглядел
            // как «LOD не работает» и не является ожиданием локального ↺.
            getDefaults: () => ({ ...getDefaults(), enabled: model.enabled }),
            onReset,
            tooltip: resetTooltip,
        },
        fields,
    };
}
