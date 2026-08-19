import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    decorateTweakpaneFolder,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";

import {
    applyGrassReferencePreset,
    createGrassReferenceDefaults,
    GRASS_REFERENCE_LIMITS,
    GRASS_REFERENCE_RING_IDS,
    type GrassReferencePresetName,
} from "./GrassReferenceConfig";
import {
    GRASS_REFERENCE_COLOR_INFO,
    GRASS_REFERENCE_CONTACT_INFO,
    GRASS_REFERENCE_GUI,
    GRASS_REFERENCE_IMPACT_INFO,
    GRASS_REFERENCE_LIGHTING_INFO,
    GRASS_REFERENCE_PERFORMANCE_INFO,
    GRASS_REFERENCE_PLACEMENT_INFO,
    GRASS_REFERENCE_PRESET_OPTIONS,
    GRASS_REFERENCE_RING_MONITORS,
    GRASS_REFERENCE_RINGS_INFO,
    GRASS_REFERENCE_ROOT_INFO,
    GRASS_REFERENCE_ROOT_MONITORS,
    GRASS_REFERENCE_SHAPE_INFO,
    GRASS_REFERENCE_WIND_INFO,
} from "./GrassReferenceGuiMeta";
import type { GrassReferenceLayer } from "./GrassReferenceLayer";

export type GrassReferenceGuiCommitReason = "enable" | "preset" | "field" | "rebuild" | "reset" | "sync";

export const GRASS_REFERENCE_GUI_TARGETS = {
    root: "sunfly.grass-reference",
    enabled: "sunfly.grass-reference.enabled",
    preset: "sunfly.grass-reference.preset",
} as const;
export type GrassReferenceGuiTargetId = typeof GRASS_REFERENCE_GUI_TARGETS[keyof typeof GRASS_REFERENCE_GUI_TARGETS];

export type AddGrassReferenceGuiOptions = {
    parent: FolderApi;
    runtime: GrassReferenceLayer;
    /** Единственный owner save-path (host пишет storage); builder storage не трогает. */
    onCommit: (reason: GrassReferenceGuiCommitReason) => void;
    registerTarget?: (id: GrassReferenceGuiTargetId, ancestors: FolderApi[], target: any) => void;
    ancestors?: FolderApi[];
    expanded?: boolean;
};

export type GrassReferenceGuiControl = {
    readonly folder: FolderApi;
    refresh(): void;
    dispose(): void;
};

type BindingLike = { disabled: boolean; refresh?: () => void };

/**
 * Единственная GUI-проекция Grass Reference Layer. Все изменения проходят через
 * `runtime.applyConfig()` (normalize in-place + uniforms) и один `onCommit`.
 */
export function addGrassReferenceGui({
    parent,
    runtime,
    onCommit,
    registerTarget,
    ancestors = [],
    expanded = false,
}: AddGrassReferenceGuiOptions): GrassReferenceGuiControl {
    const config = runtime.config;
    const runtimeState = runtime.runtimeState;
    const defaults = createGrassReferenceDefaults;
    const folder = parent.addFolder({ title: GRASS_REFERENCE_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, GRASS_REFERENCE_GUI.accent);
    const bindings: BindingLike[] = [];
    let presetBinding: BindingLike | null = null;
    let applyingPreset = false;

    const syncDisabled = () => {
        bindings.forEach((binding) => { binding.disabled = !config.enabled; });
        if (presetBinding) presetBinding.disabled = !config.enabled;
    };
    const refreshAll = () => {
        (folder as any).refresh?.();
        syncDisabled();
    };
    const markCustom = () => {
        if (applyingPreset) return;
        if (config.preset !== "custom") {
            config.preset = "custom";
            (presetBinding as any)?.refresh?.();
        }
    };
    const commit = (reason: GrassReferenceGuiCommitReason) => {
        runtime.applyConfig();
        onCommit(reason);
    };
    const fieldChange = (event?: { last?: boolean }) => {
        // input — живой uniform-apply; storage только на последнем change.
        markCustom();
        runtime.applyConfig();
        if (event?.last === false) return;
        onCommit("field");
    };
    const rebuildChange = (event?: { last?: boolean }) => {
        if (event?.last === false) return;
        markCustom();
        commit("rebuild");
    };

    const enableToggle = addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => {
            config.enabled = enabled;
            syncDisabled();
            commit("enable");
        },
        tooltip: "Показывает эталонную траву r3f-procedural-grass отдельным слоем; независим от Grass ⏻",
    });
    registerTarget?.(GRASS_REFERENCE_GUI_TARGETS.root, ancestors, folder);
    registerTarget?.(GRASS_REFERENCE_GUI_TARGETS.enabled, [...ancestors, folder], enableToggle ?? folder);
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: GRASS_REFERENCE_ROOT_INFO,
        model: runtimeState as unknown as Record<string, any>,
        monitors: GRASS_REFERENCE_ROOT_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => defaults() as unknown as Record<string, any>,
        tooltip: "Reset Reference Grass (preset r3f_default, Off)",
        onReset: () => { refreshAll(); commit("reset"); },
    });
    const presetInput = folder.addInput(config, "preset", {
        label: "preset",
        options: GRASS_REFERENCE_PRESET_OPTIONS,
    }).on("change", (event) => {
        applyingPreset = true;
        try {
            applyGrassReferencePreset(config, event.value as GrassReferencePresetName);
        } finally {
            applyingPreset = false;
        }
        refreshAll();
        commit("preset");
    });
    presetBinding = presetInput as unknown as BindingLike;
    registerTarget?.(GRASS_REFERENCE_GUI_TARGETS.preset, [...ancestors, folder], presetInput);

    const bind = (
        host: FolderApi,
        target: Record<string, any>,
        field: string,
        params: Record<string, any>,
        onChange: (event?: { last?: boolean }) => void = fieldChange,
    ) => {
        const input = host.addInput(target, field, { label: field, ...params }).on("change", onChange);
        bindings.push(input as unknown as BindingLike);
        return input;
    };
    const blockFolder = (
        key: keyof typeof GRASS_REFERENCE_GUI.groups,
        info: typeof GRASS_REFERENCE_PLACEMENT_INFO,
        target: Record<string, any>,
        getDefaults: () => Record<string, any>,
        monitors?: { model: Record<string, any>; items: typeof GRASS_REFERENCE_RING_MONITORS },
    ) => {
        const meta = GRASS_REFERENCE_GUI.groups[key];
        const block = folder.addFolder({ title: meta.title, expanded: false });
        decorateTweakpaneFolder(block, meta.accent);
        addConfigDescriptionList({
            folder: block,
            expanded: false,
            items: info,
            model: monitors?.model,
            monitors: monitors?.items,
            lazyMonitors: monitors ? true : undefined,
        });
        addConfigResetButton({
            folder: block,
            target,
            getDefaults,
            tooltip: `Reset ${meta.title}`,
            onReset: () => { markCustom(); refreshAll(); commit("rebuild"); },
        });
        return block;
    };
    const L = GRASS_REFERENCE_LIMITS;
    const cfg = config as unknown as Record<string, any>;

    // ---- Placement ----
    const placementTarget = {
        get offset() { return config.offset; },
        set offset(value: any) { config.offset = value; },
        get follow_anchor() { return config.follow_anchor; },
        set follow_anchor(value: boolean) { config.follow_anchor = value; },
        get slope_align() { return config.slope_align; },
        set slope_align(value: boolean) { config.slope_align = value; },
    } as unknown as Record<string, any>;
    const placement = blockFolder("placement", GRASS_REFERENCE_PLACEMENT_INFO, placementTarget, () => {
        const d = defaults();
        return { offset: d.offset, follow_anchor: d.follow_anchor, slope_align: d.slope_align };
    });
    bind(placement, cfg, "offset", { x: L.offset, y: L.offset, z: L.offset });
    bind(placement, cfg, "follow_anchor", {});
    bind(placement, cfg, "slope_align", {});

    // ---- Rings N/M/F ----
    const ringsTarget = {
        get rings() { return config.rings; },
        get ring_fade() { return config.ring_fade; },
        set ring_fade(value: number) { config.ring_fade = value; },
    } as unknown as Record<string, any>;
    const rings = blockFolder("rings", GRASS_REFERENCE_RINGS_INFO, ringsTarget, () => {
        const d = defaults();
        return { rings: d.rings, ring_fade: d.ring_fade };
    });
    const syncButton = rings.addButton({ title: GRASS_REFERENCE_GUI.actions.syncFromGrass });
    syncButton.on("click", () => {
        if (!runtime.syncRingsFromGrass()) return;
        refreshAll();
        onCommit("sync");
    });
    bindings.push(syncButton as unknown as BindingLike);
    bind(rings, cfg, "ring_fade", L.ring_fade);
    for (const ringId of GRASS_REFERENCE_RING_IDS) {
        const ringConfig = config.rings[ringId];
        addConfigSectionBlade({ folder: rings, title: GRASS_REFERENCE_GUI.rings[ringId], accent: GRASS_REFERENCE_GUI.groups.rings.accent });
        bind(rings, ringConfig as any, "enabled", { label: `${ringId} · enabled` }, rebuildChange);
        bind(rings, ringConfig as any, "radius", { ...L.ring.radius, label: `${ringId} · radius` }, rebuildChange);
        bind(rings, ringConfig as any, "density", { ...L.ring.density, label: `${ringId} · density` }, rebuildChange);
        bind(rings, ringConfig as any, "segments", { ...L.ring.segments, label: `${ringId} · segments` }, rebuildChange);
        addConfigDescriptionList({
            folder: rings,
            title: `ⓘ ${ringId} · monitors`,
            attachToFolderHeader: false,
            expanded: false,
            items: [],
            model: runtimeState.rings[ringId] as unknown as Record<string, any>,
            monitors: GRASS_REFERENCE_RING_MONITORS,
            lazyMonitors: true,
        });
    }

    // ---- Shape & Clump ----
    const shapeTarget = {
        get shape() { return config.shape; },
        get clump() { return config.clump; },
    } as unknown as Record<string, any>;
    const shape = blockFolder("shape", GRASS_REFERENCE_SHAPE_INFO, shapeTarget, () => {
        const d = defaults();
        return { shape: d.shape, clump: d.clump };
    });
    addConfigSectionBlade({ folder: shape, title: GRASS_REFERENCE_GUI.sections.blade, accent: GRASS_REFERENCE_GUI.groups.shape.accent });
    bind(shape, config.shape as any, "height", L.shape.height);
    bind(shape, config.shape as any, "width", L.shape.width);
    bind(shape, config.shape as any, "bend", L.shape.bend);
    bind(shape, config.shape as any, "randomness", { x: L.shape.randomness, y: L.shape.randomness, z: L.shape.randomness });
    bind(shape, config.shape as any, "base_width", L.shape.base_width);
    bind(shape, config.shape as any, "tip_thin", L.shape.tip_thin);
    bind(shape, config.shape as any, "thickness", L.shape.thickness);
    addConfigSectionBlade({ folder: shape, title: GRASS_REFERENCE_GUI.sections.clump, accent: GRASS_REFERENCE_GUI.groups.shape.accent });
    bind(shape, config.clump as any, "size", L.clump.size);
    bind(shape, config.clump as any, "radius", L.clump.radius);
    bind(shape, config.clump as any, "type_trend_scale", L.clump.type_trend_scale);
    addConfigSectionBlade({ folder: shape, title: GRASS_REFERENCE_GUI.sections.angle, accent: GRASS_REFERENCE_GUI.groups.shape.accent });
    bind(shape, config.clump as any, "center_yaw", L.clump.center_yaw);
    bind(shape, config.clump as any, "blade_yaw", L.clump.blade_yaw);
    bind(shape, config.clump as any, "clump_yaw", L.clump.clump_yaw);

    // ---- Color & Normal ----
    const colorTarget = {
        get color() { return config.color; },
        get normal() { return config.normal; },
    } as unknown as Record<string, any>;
    const color = blockFolder("color", GRASS_REFERENCE_COLOR_INFO, colorTarget, () => {
        const d = defaults();
        return { color: d.color, normal: d.normal };
    });
    addConfigSectionBlade({ folder: color, title: GRASS_REFERENCE_GUI.sections.color, accent: GRASS_REFERENCE_GUI.groups.color.accent });
    bind(color, config.color as any, "tip", {});
    bind(color, config.color as any, "base", {});
    bind(color, config.color as any, "blade_seed_range", L.color.seed_range);
    bind(color, config.color as any, "clump_internal_range", L.color.seed_range);
    bind(color, config.color as any, "clump_seed_range", L.color.seed_range);
    bind(color, config.color as any, "ao_power", L.color.ao_power);
    bind(color, config.color as any, "ground", {});
    bind(color, config.color as any, "noise_freq", { x: L.color.noise_freq, y: L.color.noise_freq });
    bind(color, config.color as any, "noise_remap", L.color.noise_remap);
    bind(color, config.color as any, "dist_fade", L.color.dist_fade);
    addConfigSectionBlade({ folder: color, title: GRASS_REFERENCE_GUI.sections.normal, accent: GRASS_REFERENCE_GUI.groups.color.accent });
    bind(color, config.normal as any, "mid_soft", L.normal.mid_soft);
    bind(color, config.normal as any, "rim_pos", L.normal.rim_pos);
    bind(color, config.normal as any, "rim_soft", L.normal.rim_soft);
    bind(color, config.normal as any, "clump_normal_dist", L.normal.clump_normal_dist);

    // ---- Lighting ----
    const lighting = blockFolder("lighting", GRASS_REFERENCE_LIGHTING_INFO, config.lighting as any, () => defaults().lighting as any);
    bind(lighting, config.lighting as any, "mode", { options: { "fe_env (HDR False Earth + PBR)": "fe_env", "own (своё освещение)": "own", "scene (лампы сцены)": "scene" } });
    addConfigSectionBlade({ folder: lighting, title: GRASS_REFERENCE_GUI.sections.light, accent: GRASS_REFERENCE_GUI.groups.lighting.accent });
    bind(lighting, config.lighting as any, "light_source", { options: { manual: "manual", world: "world" } });
    bind(lighting, config.lighting as any, "light_azimuth_deg", L.lighting.light_azimuth_deg);
    bind(lighting, config.lighting as any, "light_elevation_deg", L.lighting.light_elevation_deg);
    bind(lighting, config.lighting as any, "light_color", {});
    bind(lighting, config.lighting as any, "back_light", L.lighting.back_light);
    addConfigSectionBlade({ folder: lighting, title: GRASS_REFERENCE_GUI.sections.own, accent: GRASS_REFERENCE_GUI.groups.lighting.accent });
    bind(lighting, config.lighting as any, "own_sky", {});
    bind(lighting, config.lighting as any, "own_ground", {});
    bind(lighting, config.lighting as any, "own_ambient", L.lighting.own_ambient);
    bind(lighting, config.lighting as any, "own_sun", L.lighting.own_sun);
    bind(lighting, config.lighting as any, "own_specular", L.lighting.own_specular);
    bind(lighting, config.lighting as any, "own_shininess", L.lighting.own_shininess);
    addConfigSectionBlade({ folder: lighting, title: GRASS_REFERENCE_GUI.sections.material, accent: GRASS_REFERENCE_GUI.groups.lighting.accent });
    bind(lighting, config.lighting as any, "roughness", L.lighting.roughness);
    bind(lighting, config.lighting as any, "metalness", L.lighting.metalness);
    bind(lighting, config.lighting as any, "env_map_intensity", L.lighting.env_map_intensity);
    bind(lighting, config.lighting as any, "emissive", {});

    // ---- Hero contact ----
    const contact = blockFolder("contact", GRASS_REFERENCE_CONTACT_INFO, config.contact as any, () => defaults().contact as any);
    bind(contact, config.contact as any, "enabled", {});
    bind(contact, config.contact as any, "radius_scale", L.contact.radius_scale);
    bind(contact, config.contact as any, "push", L.contact.push);
    bind(contact, config.contact as any, "flatten", L.contact.flatten);

    // ---- Impact waves ----
    const impact = blockFolder("impact", GRASS_REFERENCE_IMPACT_INFO, config.impact as any, () => defaults().impact as any);
    const impactButton = impact.addButton({ title: GRASS_REFERENCE_GUI.actions.impactAtAnchor });
    impactButton.on("click", () => { runtime.spawnImpactWaveAtAnchor(); });
    bindings.push(impactButton as unknown as BindingLike);
    bind(impact, config.impact as any, "enabled", {});
    bind(impact, config.impact as any, "from_contact", {});
    bind(impact, config.impact as any, "contact_threshold", L.impact.contact_threshold);
    bind(impact, config.impact as any, "cooldown_s", L.impact.cooldown_s);
    bind(impact, config.impact as any, "min_distance", L.impact.min_distance);
    bind(impact, config.impact as any, "radius", L.impact.radius);
    bind(impact, config.impact as any, "lifetime_s", L.impact.lifetime_s);
    bind(impact, config.impact as any, "push", L.impact.push);
    bind(impact, config.impact as any, "glow", L.impact.glow);
    bind(impact, config.impact as any, "glow_color", {});

    // ---- Wind ----
    const wind = blockFolder("wind", GRASS_REFERENCE_WIND_INFO, config.wind as any, () => defaults().wind as any);
    bind(wind, config.wind as any, "follow_grass_wind", {});
    bind(wind, config.wind as any, "direction_deg", L.wind.direction_deg);
    bind(wind, config.wind as any, "speed", L.wind.speed);
    bind(wind, config.wind as any, "strength", L.wind.strength);
    bind(wind, config.wind as any, "scale", L.wind.scale);
    bind(wind, config.wind as any, "facing", L.wind.facing);
    bind(wind, config.wind as any, "sway_freq", L.wind.sway_freq);
    bind(wind, config.wind as any, "sway_strength", L.wind.sway_strength);
    bind(wind, config.wind as any, "distance", L.wind.distance);

    // ---- Performance ----
    const performance = blockFolder("performance", GRASS_REFERENCE_PERFORMANCE_INFO, config.performance as any, () => defaults().performance as any);
    bind(performance, config.performance as any, "lod", L.performance.lod);
    bind(performance, config.performance as any, "cull", L.performance.cull);
    bind(performance, config.performance as any, "compensation", L.performance.compensation);
    bind(performance, config.performance as any, "distance_from", { options: { "anchor (от героя)": "anchor", "camera (от камеры, как оригинал)": "camera" } });

    syncDisabled();
    return {
        folder,
        refresh: refreshAll,
        dispose: () => folder.dispose(),
    };
}
