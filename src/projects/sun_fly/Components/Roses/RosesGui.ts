import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    decorateTweakpaneFolder,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";

import type { Roses } from "./Roses";
import {
    applyRosesPreset,
    createRosesConfigDefaults,
    ROSES_LIMITS,
    createRosesVatDefaults,
    type RosesConfig,
    type RosesPresetName,
} from "./RosesConfig";
import {
    ROSES_COLOR_INFO,
    ROSES_CONTACT_SPAWN_INFO,
    ROSES_CONTACT_SPAWN_MODE_OPTIONS,
    ROSES_GUI,
    ROSES_SOURCE_OPTIONS,
    ROSES_VAT_INFO,
    ROSES_VAT_WIND_SOURCE_OPTIONS,
    ROSES_WIND_SOURCE_OPTIONS,
    ROSES_LIFECYCLE_INFO,
    ROSES_MOTION_INFO,
    ROSES_PRESET_OPTIONS,
    ROSES_ROOT_INFO,
    ROSES_ROOT_MONITORS,
    ROSES_SHAPE_INFO,
    ROSES_SPAWN_INFO,
} from "./RosesGuiMeta";

/** Стабильные navigation-id Roses для опционального Quick Control `↗`. */
export const ROSES_GUI_TARGETS = {
    rosesEnabled: "sunfly.roses.enabled",
    rosesPreset: "sunfly.roses.preset",
    rosesBurst: "sunfly.roses.burst",
} as const;

export type RosesGuiTargetId = typeof ROSES_GUI_TARGETS[keyof typeof ROSES_GUI_TARGETS];

export type RosesGuiCommitReason =
    | "enable"
    | "preset"
    | "field"
    | "capacity"
    | "reset.owner"
    | "reset.spawn"
    | "reset.contact_spawn"
    | "reset.lifecycle"
    | "reset.shape"
    | "reset.color"
    | "reset.motion";

export type AddRosesGuiOptions = {
    parent: FolderApi;
    runtime: Roses;
    /** Единственный owner save-path (host пишет storage); builder storage не трогает. */
    onCommit: (reason: RosesGuiCommitReason) => void;
    registerTarget?: (id: RosesGuiTargetId, ancestors: FolderApi[], target: any) => void;
    expanded?: boolean;
};

export type RosesGuiControl = {
    readonly folder: FolderApi;
    refresh(): void;
    dispose(): void;
};

type BindingLike = { disabled: boolean; refresh?: () => void };

/**
 * Единственная GUI-проекция Roses. Все изменения проходят через
 * `runtime.applyConfig()` (normalize in-place + uniforms) и один `onCommit`.
 */
export function addRosesGui({
    parent,
    runtime,
    onCommit,
    registerTarget,
    expanded = false,
}: AddRosesGuiOptions): RosesGuiControl {
    const config = runtime.config;
    const defaults = createRosesConfigDefaults;
    const folder = parent.addFolder({ title: ROSES_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, ROSES_GUI.accent);
    const bindings: BindingLike[] = [];
    let presetBinding: BindingLike | null = null;
    let applyingPreset = false;

    const syncDisabled = () => {
        const enabled = config.enabled;
        bindings.forEach((binding) => { binding.disabled = !enabled; });
        if (presetBinding) presetBinding.disabled = !enabled;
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
    const commit = (reason: RosesGuiCommitReason) => {
        runtime.applyConfig();
        onCommit(reason);
    };
    /** input — дешёвый live apply (uniforms), storage только на последнем change. */
    const liveField = (event?: { last?: boolean }) => {
        runtime.applyConfig();
        if (event?.last === false) return;
        markCustom();
        onCommit("field");
    };
    /** capacity пересоздаёт пул: применяем только финальное значение. */
    const capacityField = (event?: { last?: boolean }) => {
        if (event?.last === false) return;
        markCustom();
        commit("capacity");
    };

    addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => {
            config.enabled = enabled;
            syncDisabled();
            commit("enable");
        },
        tooltip: "Включает runtime-систему Roses: пул роз, посев, рост и увядание",
    });
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: ROSES_ROOT_INFO,
        model: runtime.runtimeState as unknown as Record<string, any>,
        monitors: ROSES_ROOT_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => defaults() as unknown as Record<string, any>,
        tooltip: "Reset all Roses settings (preset meadow_roses, system Off)",
        onReset: () => {
            refreshAll();
            commit("reset.owner");
        },
    });

    const presetInput = folder.addInput(config, "preset", {
        label: "preset",
        options: ROSES_PRESET_OPTIONS,
    }).on("change", (event) => {
        const name = event.value as RosesPresetName;
        applyingPreset = true;
        try {
            applyRosesPreset(config, name);
        } finally {
            applyingPreset = false;
        }
        refreshAll();
        commit("preset");
    });
    presetBinding = presetInput as unknown as BindingLike;
    registerTarget?.(ROSES_GUI_TARGETS.rosesEnabled, [folder], folder);
    registerTarget?.(ROSES_GUI_TARGETS.rosesPreset, [folder], presetInput);

    // Явные действия остаются в Folder (RULES tp-menu §9): burst и очистка пула.
    const burstButton = folder.addButton({ title: ROSES_GUI.actions.burst });
    burstButton.on("click", () => { runtime.spawnBurstAtAnchor(); });
    bindings.push(burstButton as unknown as BindingLike);
    registerTarget?.(ROSES_GUI_TARGETS.rosesBurst, [folder], burstButton);
    const clearButton = folder.addButton({ title: ROSES_GUI.actions.clear });
    clearButton.on("click", () => { runtime.clearAll(); });
    bindings.push(clearButton as unknown as BindingLike);

    const bind = (
        host: FolderApi,
        target: Record<string, any>,
        field: string,
        params: Record<string, any>,
        onChange: (event?: { last?: boolean }) => void = liveField,
    ) => {
        const input = host.addInput(target, field, { label: field, ...params }).on("change", onChange);
        bindings.push(input as unknown as BindingLike);
        return input;
    };

    // ---- Source: процедурная роза или VAT-розы False Earth ----
    // Источник геометрии — не часть пресета: сам выбор не сбрасывает preset в custom.
    const sourceInput = folder.addInput(config, "source", { label: "source", options: ROSES_SOURCE_OPTIONS })
        .on("change", () => { runtime.applyConfig(); onCommit("field"); });
    bindings.push(sourceInput as unknown as BindingLike);
    const vatField = (event?: { last?: boolean }) => {
        runtime.applyConfig();
        if (event?.last === false) return;
        onCommit("field");
    };
    const vat = folder.addFolder({ title: ROSES_GUI.groups.vat.title, expanded: false });
    decorateTweakpaneFolder(vat, ROSES_GUI.groups.vat.accent);
    addConfigDescriptionList({ folder: vat, expanded: false, items: ROSES_VAT_INFO });
    addConfigResetButton({
        folder: vat,
        target: config.vat as unknown as Record<string, any>,
        getDefaults: () => createRosesVatDefaults() as unknown as Record<string, any>,
        tooltip: "Reset False Earth VAT (значения оригинала)",
        onReset: () => { refreshAll(); runtime.applyConfig(); onCommit("field"); },
    });
    const VL = ROSES_LIMITS.vat;
    const vatTarget = config.vat as unknown as Record<string, any>;
    bind(vat, vatTarget, "size", VL.size, vatField);
    bind(vat, vatTarget, "mesh", { options: { "auto (LOD по дистанции)": "auto", "high (Rose.glb)": "high", "low (RoseLowPoly.glb)": "low" } }, vatField);
    bind(vat, vatTarget, "lod_distance", VL.lod_distance, vatField);
    bind(vat, vatTarget, "look_at", VL.look_at, vatField);
    bind(vat, vatTarget, "slope_align", {}, vatField);
    addConfigSectionBlade({ folder: vat, title: ROSES_GUI.sections.vatWind, accent: ROSES_GUI.groups.vat.accent });
    bind(vat, vatTarget, "wind_source", { options: ROSES_VAT_WIND_SOURCE_OPTIONS }, vatField);
    bind(vat, vatTarget, "sway", VL.sway, vatField);
    bind(vat, vatTarget, "wind_scale", VL.wind_scale, vatField);
    bind(vat, vatTarget, "wind_speed", VL.wind_speed, vatField);
    bind(vat, vatTarget, "wind_strength", VL.wind_strength, vatField);
    addConfigSectionBlade({ folder: vat, title: ROSES_GUI.sections.vatPush, accent: ROSES_GUI.groups.vat.accent });
    bind(vat, vatTarget, "push_radius", VL.push_radius, vatField);
    bind(vat, vatTarget, "push_amount", VL.push_amount, vatField);
    bind(vat, vatTarget, "push_down", VL.push_down, vatField);
    addConfigSectionBlade({ folder: vat, title: ROSES_GUI.sections.vatColor, accent: ROSES_GUI.groups.vat.accent });
    bind(vat, vatTarget, "green", {}, vatField);
    bind(vat, vatTarget, "green2", {}, vatField);
    bind(vat, vatTarget, "hue_shift", VL.hue_shift, vatField);
    bind(vat, vatTarget, "hue_randomness", VL.hue_randomness, vatField);
    bind(vat, vatTarget, "value_randomness", VL.value_randomness, vatField);
    bind(vat, vatTarget, "normal_scale", VL.normal_scale, vatField);
    bind(vat, vatTarget, "noise_scale", { x: VL.noise_scale, y: VL.noise_scale }, vatField);
    bind(vat, vatTarget, "emissive", VL.emissive, vatField);

    // ---- Spawn ----
    const spawn = folder.addFolder({ title: ROSES_GUI.groups.spawn.title, expanded: false });
    decorateTweakpaneFolder(spawn, ROSES_GUI.groups.spawn.accent);
    addConfigDescriptionList({ folder: spawn, expanded: false, items: ROSES_SPAWN_INFO });
    addConfigResetButton({
        folder: spawn,
        target: config.spawn as unknown as Record<string, any>,
        getDefaults: () => defaults().spawn as unknown as Record<string, any>,
        tooltip: "Reset Roses spawn & pool",
        onReset: () => { markCustom(); refreshAll(); commit("reset.spawn"); },
    });
    const SP = ROSES_LIMITS.spawn;
    const spawnTarget = config.spawn as unknown as Record<string, any>;
    bind(spawn, spawnTarget, "capacity", SP.capacity, capacityField);
    bind(spawn, spawnTarget, "ambient_enabled", {});
    bind(spawn, spawnTarget, "target_count", SP.target_count);
    bind(spawn, spawnTarget, "radius", SP.radius);
    bind(spawn, spawnTarget, "despawn_radius", SP.despawn_radius);
    bind(spawn, spawnTarget, "spawn_interval_s", SP.spawn_interval_s);
    bind(spawn, spawnTarget, "spawn_batch", SP.spawn_batch);
    bind(spawn, spawnTarget, "min_spacing", SP.min_spacing);
    bind(spawn, spawnTarget, "mask_threshold", SP.mask_threshold);
    bind(spawn, spawnTarget, "burst_count", SP.burst_count);
    bind(spawn, spawnTarget, "burst_radius", SP.burst_radius);

    // ---- Grass touch growth ----
    const contactSpawn = folder.addFolder({ title: ROSES_GUI.groups.contactSpawn.title, expanded: false });
    decorateTweakpaneFolder(contactSpawn, ROSES_GUI.groups.contactSpawn.accent);
    addConfigEnableToggle({
        folder: contactSpawn,
        getEnabled: () => config.contact_spawn.enabled,
        setEnabled: (enabled) => {
            config.contact_spawn.enabled = enabled;
            markCustom();
            commit("field");
        },
        tooltip: "Рост роз от касания травы (Grass energy surface port)",
    });
    addConfigDescriptionList({ folder: contactSpawn, expanded: false, items: ROSES_CONTACT_SPAWN_INFO });
    addConfigResetButton({
        folder: contactSpawn,
        target: config.contact_spawn as unknown as Record<string, any>,
        getDefaults: () => defaults().contact_spawn as unknown as Record<string, any>,
        tooltip: "Reset Grass touch growth",
        onReset: () => { markCustom(); refreshAll(); commit("reset.contact_spawn"); },
    });
    const CS = ROSES_LIMITS.contact_spawn;
    const contactSpawnTarget = config.contact_spawn as unknown as Record<string, any>;
    bind(contactSpawn, contactSpawnTarget, "mode", { options: ROSES_CONTACT_SPAWN_MODE_OPTIONS });
    addConfigSectionBlade({ folder: contactSpawn, title: ROSES_GUI.sections.wave, accent: ROSES_GUI.groups.contactSpawn.accent });
    bind(contactSpawn, contactSpawnTarget, "wave_chance", CS.wave_chance);
    bind(contactSpawn, contactSpawnTarget, "wave_min_strength", CS.wave_min_strength);
    addConfigSectionBlade({ folder: contactSpawn, title: ROSES_GUI.sections.touch, accent: ROSES_GUI.groups.contactSpawn.accent });
    bind(contactSpawn, contactSpawnTarget, "pressure_threshold", CS.pressure_threshold);
    bind(contactSpawn, contactSpawnTarget, "radius_scale", CS.radius_scale);
    bind(contactSpawn, contactSpawnTarget, "count", CS.count);
    bind(contactSpawn, contactSpawnTarget, "min_distance", CS.min_distance);
    bind(contactSpawn, contactSpawnTarget, "cooldown_s", CS.cooldown_s);
    bind(contactSpawn, contactSpawnTarget, "pool_share", CS.pool_share);

    // ---- Lifecycle (section) ----
    addConfigSectionBlade({
        folder,
        title: ROSES_GUI.sections.lifecycle,
        accent: ROSES_GUI.accent,
        info: { items: ROSES_LIFECYCLE_INFO },
        reset: {
            target: config.lifecycle as unknown as Record<string, any>,
            getDefaults: () => defaults().lifecycle as unknown as Record<string, any>,
            tooltip: "Reset Roses lifecycle",
            onReset: () => { markCustom(); refreshAll(); commit("reset.lifecycle"); },
        },
    });
    const LC = ROSES_LIMITS.lifecycle;
    const lifecycleTarget = config.lifecycle as unknown as Record<string, any>;
    bind(folder, lifecycleTarget, "delay_s", LC.delay_s);
    bind(folder, lifecycleTarget, "grow_s", LC.grow_s);
    bind(folder, lifecycleTarget, "hold_s", LC.hold_s);
    bind(folder, lifecycleTarget, "die_s", LC.die_s);

    // ---- Shape (section) ----
    addConfigSectionBlade({
        folder,
        title: ROSES_GUI.sections.shape,
        accent: ROSES_GUI.accent,
        info: { items: ROSES_SHAPE_INFO },
        reset: {
            target: config.shape as unknown as Record<string, any>,
            getDefaults: () => defaults().shape as unknown as Record<string, any>,
            tooltip: "Reset Roses shape",
            onReset: () => { markCustom(); refreshAll(); commit("reset.shape"); },
        },
    });
    const SH = ROSES_LIMITS.shape;
    const shapeTarget = config.shape as unknown as Record<string, any>;
    bind(folder, shapeTarget, "size", SH.size);
    bind(folder, shapeTarget, "stem_height", SH.stem_height);
    bind(folder, shapeTarget, "open_deg", SH.open_deg);
    bind(folder, shapeTarget, "wilt_droop_deg", SH.wilt_droop_deg);
    bind(folder, shapeTarget, "wilt_bend", SH.wilt_bend);

    // ---- Color & Light ----
    const color = folder.addFolder({ title: ROSES_GUI.groups.color.title, expanded: false });
    decorateTweakpaneFolder(color, ROSES_GUI.groups.color.accent);
    addConfigDescriptionList({ folder: color, expanded: false, items: ROSES_COLOR_INFO });
    addConfigResetButton({
        folder: color,
        target: config.color as unknown as Record<string, any>,
        getDefaults: () => defaults().color as unknown as Record<string, any>,
        tooltip: "Reset Roses colour & light",
        onReset: () => { markCustom(); refreshAll(); commit("reset.color"); },
    });
    const CO = ROSES_LIMITS.color;
    const colorTarget = config.color as unknown as Record<string, any>;
    addConfigSectionBlade({ folder: color, title: ROSES_GUI.sections.petals, accent: ROSES_GUI.groups.color.accent });
    bind(color, colorTarget, "petal_base", {});
    bind(color, colorTarget, "petal_edge", {});
    bind(color, colorTarget, "hue_variation", CO.hue_variation);
    addConfigSectionBlade({ folder: color, title: ROSES_GUI.sections.stem, accent: ROSES_GUI.groups.color.accent });
    bind(color, colorTarget, "stem", {});
    bind(color, colorTarget, "leaf", {});
    bind(color, colorTarget, "wilt_darken", CO.wilt_darken);
    addConfigSectionBlade({ folder: color, title: ROSES_GUI.sections.light, accent: ROSES_GUI.groups.color.accent });
    bind(color, colorTarget, "light_source", { options: { manual: "manual", world: "world" } });
    bind(color, colorTarget, "light_azimuth_deg", CO.light_azimuth_deg);
    bind(color, colorTarget, "light_elevation_deg", CO.light_elevation_deg);
    bind(color, colorTarget, "light_color", {});
    bind(color, colorTarget, "diffuse", CO.diffuse);
    bind(color, colorTarget, "backlight", CO.backlight);
    addConfigSectionBlade({ folder: color, title: ROSES_GUI.sections.glow, accent: ROSES_GUI.groups.color.accent });
    bind(color, colorTarget, "rim_glow", CO.rim_glow);
    bind(color, colorTarget, "rim_power", CO.rim_power);
    bind(color, colorTarget, "glow_color", {});
    bind(color, colorTarget, "glow_wave", CO.glow_wave);

    // ---- Wind & Contact ----
    const motion = folder.addFolder({ title: ROSES_GUI.groups.motion.title, expanded: false });
    decorateTweakpaneFolder(motion, ROSES_GUI.groups.motion.accent);
    addConfigDescriptionList({ folder: motion, expanded: false, items: ROSES_MOTION_INFO });
    addConfigResetButton({
        folder: motion,
        target: config.motion as unknown as Record<string, any>,
        getDefaults: () => defaults().motion as unknown as Record<string, any>,
        tooltip: "Reset Roses wind & contact",
        onReset: () => { markCustom(); refreshAll(); commit("reset.motion"); },
    });
    const MO = ROSES_LIMITS.motion;
    const motionTarget = config.motion as unknown as Record<string, any>;
    addConfigSectionBlade({ folder: motion, title: ROSES_GUI.sections.wind, accent: ROSES_GUI.groups.motion.accent });
    bind(motion, motionTarget, "wind_enabled", {});
    bind(motion, motionTarget, "wind_source", { options: ROSES_WIND_SOURCE_OPTIONS });
    bind(motion, motionTarget, "wind_sway", MO.wind_sway);
    bind(motion, motionTarget, "wind_full_speed", MO.wind_full_speed);
    bind(motion, motionTarget, "wind_freq", MO.wind_freq);
    bind(motion, motionTarget, "local_direction_deg", MO.local_direction_deg);
    bind(motion, motionTarget, "local_speed", MO.local_speed);
    addConfigSectionBlade({ folder: motion, title: ROSES_GUI.sections.contact, accent: ROSES_GUI.groups.motion.accent });
    bind(motion, motionTarget, "contact_enabled", {});
    bind(motion, motionTarget, "contact_radius_scale", MO.contact_radius_scale);
    bind(motion, motionTarget, "contact_push", MO.contact_push);
    bind(motion, motionTarget, "contact_flatten", MO.contact_flatten);

    syncDisabled();

    return {
        folder,
        refresh: refreshAll,
        dispose: () => {
            folder.dispose();
        },
    };
}
