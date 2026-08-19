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
    createRosesRoseDefaults,
    ROSES_LIMITS,
    type RosesPresetName,
} from "./RosesConfig";
import {
    ROSES_COLOR_INFO,
    ROSES_CONTACT_SPAWN_INFO,
    ROSES_CONTACT_SPAWN_MODE_OPTIONS,
    ROSES_GUI,
    ROSES_ROSE_INFO,
    ROSES_WIND_SOURCE_OPTIONS,
    ROSES_LIFECYCLE_INFO,
    ROSES_MOTION_INFO,
    ROSES_PRESET_OPTIONS,
    ROSES_ROOT_INFO,
    ROSES_ROOT_MONITORS,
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
    | "reset.rose"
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

    // ---- Rose (сама роза False Earth): не часть пресета ----
    const roseField = (event?: { last?: boolean }) => {
        runtime.applyConfig();
        if (event?.last === false) return;
        onCommit("field");
    };
    const rose = folder.addFolder({ title: ROSES_GUI.groups.rose.title, expanded: false });
    decorateTweakpaneFolder(rose, ROSES_GUI.groups.rose.accent);
    addConfigDescriptionList({ folder: rose, expanded: false, items: ROSES_ROSE_INFO });
    addConfigResetButton({
        folder: rose,
        target: config.rose as unknown as Record<string, any>,
        getDefaults: () => createRosesRoseDefaults() as unknown as Record<string, any>,
        tooltip: "Reset Rose (значения оригинала False Earth)",
        onReset: () => { refreshAll(); commit("reset.rose"); },
    });
    const RL = ROSES_LIMITS.rose;
    const roseTarget = config.rose as unknown as Record<string, any>;
    bind(rose, roseTarget, "size", RL.size, roseField);
    bind(rose, roseTarget, "mesh", { options: { "auto (LOD по дистанции)": "auto", "high (Rose.glb)": "high", "low (RoseLowPoly.glb)": "low" } }, roseField);
    bind(rose, roseTarget, "lod_distance", RL.lod_distance, roseField);
    bind(rose, roseTarget, "frustum_cull", {}, roseField);
    bind(rose, roseTarget, "look_at", RL.look_at, roseField);
    bind(rose, roseTarget, "slope_align", {}, roseField);
    addConfigSectionBlade({ folder: rose, title: ROSES_GUI.sections.roseWind, accent: ROSES_GUI.groups.rose.accent });
    bind(rose, roseTarget, "sway", RL.sway, roseField);
    bind(rose, roseTarget, "wind_scale", RL.wind_scale, roseField);
    bind(rose, roseTarget, "wind_speed", RL.wind_speed, roseField);
    bind(rose, roseTarget, "wind_strength", RL.wind_strength, roseField);
    addConfigSectionBlade({ folder: rose, title: ROSES_GUI.sections.rosePush, accent: ROSES_GUI.groups.rose.accent });
    bind(rose, roseTarget, "push_radius", RL.push_radius, roseField);
    bind(rose, roseTarget, "push_amount", RL.push_amount, roseField);
    bind(rose, roseTarget, "push_down", RL.push_down, roseField);
    addConfigSectionBlade({ folder: rose, title: ROSES_GUI.sections.roseColor, accent: ROSES_GUI.groups.rose.accent });
    bind(rose, roseTarget, "green", {}, roseField);
    bind(rose, roseTarget, "green2", {}, roseField);
    bind(rose, roseTarget, "hue_shift", RL.hue_shift, roseField);
    bind(rose, roseTarget, "hue_randomness", RL.hue_randomness, roseField);
    bind(rose, roseTarget, "value_randomness", RL.value_randomness, roseField);
    bind(rose, roseTarget, "normal_scale", RL.normal_scale, roseField);
    bind(rose, roseTarget, "noise_scale", { x: RL.noise_scale, y: RL.noise_scale }, roseField);
    bind(rose, roseTarget, "emissive", RL.emissive, roseField);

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
    bind(motion, motionTarget, "wind_full_speed", MO.wind_full_speed);
    bind(motion, motionTarget, "local_direction_deg", MO.local_direction_deg);
    bind(motion, motionTarget, "local_speed", MO.local_speed);
    addConfigSectionBlade({ folder: motion, title: ROSES_GUI.sections.contact, accent: ROSES_GUI.groups.motion.accent });
    bind(motion, motionTarget, "contact_enabled", {});
    bind(motion, motionTarget, "contact_radius_scale", MO.contact_radius_scale);

    syncDisabled();

    return {
        folder,
        refresh: refreshAll,
        dispose: () => {
            folder.dispose();
        },
    };
}
