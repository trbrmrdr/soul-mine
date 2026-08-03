import {
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ChunkLayerField } from "./ChunkLayerControl";
import { CHUNK_TRACE_HERO_PROBE_ALPHA } from "./ChunkTierColors";

/**
 * Additive presentation-only copy of an owner's chunk window around Hero.
 * Coordinates use the same parent-local frame as the primary trace anchor.
 */
export type ChunkTraceHeroProbeInput = {
    enabled: boolean;
    /** Invalid ProductionFocus hides the probe without mutating requested state. */
    valid: boolean;
    centerX: number;
    centerY: number;
    centerZ: number;
    /** Multiplies the source material opacity; no geometry rebuild. */
    opacityScale?: number;
};

/**
 * One-shot config migration: a new explicit boolean always wins; otherwise
 * legacy Grid Anchor `hero` becomes the additive probe request.
 */
export const normalizeChunkTraceHeroProbe = (
    value: unknown,
    legacyGridAnchor: unknown,
    fallback = false,
): boolean => {
    if (typeof value === "boolean") return value;
    return legacyGridAnchor === "hero" ? true : fallback;
};

export const createChunkTraceHeroProbeField = (args: {
    model: Record<string, any>;
    key: string;
    onChange: (event?: { last?: boolean }) => void;
    disabled?: () => boolean;
    disabledReason?: () => string;
}): ChunkLayerField => ({
    id: "debug_hero_probe",
    label: "Hero Probe (Решётка у героя)",
    model: args.model,
    key: args.key,
    kind: "boolean",
    disabled: args.disabled,
    disabledReason: args.disabledReason,
    onChange: args.onChange,
});

export const CHUNK_TRACE_HERO_PROBE_INFO: ConfigDescriptionItem = {
    name: "Hero Probe",
    label: "Решётка у героя",
    desc: "Добавляет возле canonical Hero бледную проекцию настоящего chunk-window текущего владельца. Основной world/content trace остаётся на месте; probe переиспользует его геометрию и меняет только transform и прозрачность.",
    bullets: [
        "Surface-owner показывает плоскую XZ-сетку на высоте Hero; существующие Focus Cell, колонна и Vertical LOD остаются world-презентацией владельца.",
        "Volume-owner показывает полное XYZ-окно. Wind передаёт отдельное residency-окно и сохраняет фиксированный Y своих Ground/Mid/Sky regions.",
        "Probe не читает и не создаёт residency, records, seeds, lifecycle или production instances.",
        "Без валидного ProductionFocus probe скрыт; выбранное значение owner config сохраняется.",
    ],
    showInInfo: false,
};

const finiteOrZero = (value: number) => (
    Number.isFinite(Number(value)) ? Number(value) : 0
);

const clampOpacityScale = (value: number | undefined) => {
    const numeric = Number(value);
    return Number.isFinite(numeric)
        ? Math.max(0, Math.min(1, numeric))
        : CHUNK_TRACE_HERO_PROBE_ALPHA;
};

/**
 * One additive draw projection sharing the source BufferGeometry. It owns only
 * a small material copy so the probe can have independent opacity/depth state.
 */
export class ChunkTraceHeroProbeProjection extends Group {
    readonly lines: LineSegments;
    private readonly _material: LineBasicMaterial;
    private readonly _source: LineSegments;

    constructor(source: LineSegments, name: string) {
        super();
        this.name = name;
        this._source = source;
        const sourceMaterial = source.material;
        if (!(sourceMaterial instanceof LineBasicMaterial)) {
            throw new Error(`${name}: Hero Probe requires LineBasicMaterial`);
        }
        this._material = sourceMaterial.clone();
        this._material.name = `${name}:Material`;
        this.lines = new LineSegments(source.geometry, this._material);
        this.lines.name = `${name}:Lines`;
        this.lines.frustumCulled = false;
        this.lines.renderOrder = source.renderOrder;
        this.lines.userData.bloom = false;
        this.add(this.lines);
        this.visible = false;
    }

    update(
        input: ChunkTraceHeroProbeInput | null | undefined,
        primaryCenterX: number,
        primaryCenterY: number,
        primaryCenterZ: number,
    ) {
        if (!input || input.enabled !== true || input.valid !== true || !this._source.visible) {
            this.visible = false;
            return;
        }

        this.visible = true;
        this.position.set(
            finiteOrZero(input.centerX) - finiteOrZero(primaryCenterX),
            finiteOrZero(input.centerY) - finiteOrZero(primaryCenterY),
            finiteOrZero(input.centerZ) - finiteOrZero(primaryCenterZ),
        );
        this._material.copy(this._source.material as LineBasicMaterial);
        this._material.name = `${this.name}:Material`;
        this._material.transparent = true;
        this._material.opacity *= clampOpacityScale(input.opacityScale);
        this.lines.renderOrder = this._source.renderOrder;
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        // Geometry belongs to the primary trace and is intentionally shared.
        this._material.dispose();
        this.removeFromParent();
    }
}
