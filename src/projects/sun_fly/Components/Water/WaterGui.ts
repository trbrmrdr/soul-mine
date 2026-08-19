import type { FolderApi } from "tweakpane";

import {
    addCustomBezierControl,
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    decorateTweakpaneFolder,
    registerTweakpaneProjectSaveOwner,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";

import type { Water } from "./Water";
import {
    applyWaterPreset,
    createWaterConfigDefaults,
    WATER_CONFIG_STORAGE_KEY,
    WATER_LIMITS,
    type WaterConfig,
    type WaterPresetName,
} from "./WaterConfig";
import {
    createWaterDebugLegend,
    WATER_COLOR_INFO,
    WATER_CULL_INFO,
    WATER_GUI,
    WATER_PRESET_OPTIONS,
    WATER_PROFILER_INFO,
    WATER_PROFILER_MONITORS,
    WATER_ROOT_INFO,
    WATER_ROOT_MONITORS,
    WATER_SHADING_OPTIONS,
    WATER_SOURCE_OPTIONS,
    WATER_STREAM_MODE_OPTIONS,
    WATER_SURFACE_INFO,
    WATER_WAKE_INFO,
    WATER_WAVES_INFO,
} from "./WaterGuiMeta";

/** Стабильные navigation-id Water для опционального Quick Control `↗`. */
export const WATER_GUI_TARGETS = {
    waterEnabled: "sunfly.water.enabled",
    waterPreset: "sunfly.water.preset",
    waterLevel: "sunfly.water.level",
    waterDebug: "sunfly.water.debug",
    waterMeasure: "sunfly.water.measure",
} as const;

export type WaterGuiTargetId = typeof WATER_GUI_TARGETS[keyof typeof WATER_GUI_TARGETS];

export type WaterGuiCommitReason =
    | "enable"
    | "preset"
    | "field"
    | "debug"
    | "reset.owner"
    | "reset.surface"
    | "reset.waves"
    | "reset.color"
    | "reset.wake"
    | "reset.cull";

export type AddWaterGuiOptions = {
    parent: FolderApi;
    runtime: Water;
    /** Единственный owner save-path (host пишет storage); builder storage не трогает. */
    onCommit: (reason: WaterGuiCommitReason) => void;
    registerTarget?: (id: WaterGuiTargetId, ancestors: FolderApi[], target: any) => void;
    expanded?: boolean;
};

export type WaterGuiControl = {
    readonly folder: FolderApi;
    refresh(): void;
    dispose(): void;
};

type BindingLike = { disabled: boolean; refresh?: () => void };

/**
 * Единственная GUI-проекция Water. Все изменения проходят через
 * `runtime.applyConfig()` (normalize in-place + uniforms) и один `onCommit`.
 * Header: `⏻` master, `ⓘ` с lazy-мониторами, `↺`, `D` с легендой каналов.
 */
export function addWaterGui({
    parent,
    runtime,
    onCommit,
    registerTarget,
    expanded = false,
}: AddWaterGuiOptions): WaterGuiControl {
    const config = runtime.config;
    const defaults = createWaterConfigDefaults;
    // Storage schema stays normalized/backward-compatible; this projection
    // exposes the three original dli/waves controls in physical units.
    const simpleModel = {
        Wind: config.waves.wind_speed * 10,
        Size: config.waves.size * 500,
        Choppiness: config.waves.steepness * 1.5,
    };
    const syncSimpleModel = () => {
        simpleModel.Wind = config.waves.wind_speed * 10;
        simpleModel.Size = config.waves.size * 500;
        simpleModel.Choppiness = config.waves.steepness * 1.5;
    };
    const folder = parent.addFolder({ title: WATER_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, WATER_GUI.accent);
    registerTweakpaneProjectSaveOwner(folder, { storageKeys: WATER_CONFIG_STORAGE_KEY });
    const bindings: BindingLike[] = [];
    let presetBinding: BindingLike | null = null;
    let streamCurve: ReturnType<typeof addCustomBezierControl> | null = null;
    let applyingPreset = false;

    const syncDisabled = () => {
        const enabled = config.enabled;
        bindings.forEach((binding) => { binding.disabled = !enabled; });
        if (presetBinding) presetBinding.disabled = !enabled;
    };
    const refreshAll = () => {
        syncSimpleModel();
        streamCurve?.sync();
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
    const commit = (reason: WaterGuiCommitReason) => {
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
    /** Поля, меняющие геометрию/раскладку: применяем только финальное значение. */
    const finalField = (event?: { last?: boolean }) => {
        if (event?.last === false) return;
        markCustom();
        commit("field");
    };
    /** Debug-поля не переводят пресет в custom. */
    const debugField = () => {
        commit("debug");
    };

    addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => {
            config.enabled = enabled;
            syncDisabled();
            commit("enable");
        },
        tooltip: "Включает runtime-систему Water: сетку тайлов воды, волны, след и дальнее кольцо",
    });
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: WATER_ROOT_INFO,
        model: runtime.runtimeState as unknown as Record<string, any>,
        monitors: WATER_ROOT_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => defaults() as unknown as Record<string, any>,
        tooltip: "Reset all Water settings (preset waves_reference, system Off)",
        onReset: () => {
            refreshAll();
            commit("reset.owner");
        },
    });
    const debugToggle = addConfigDebugToggle({
        folder,
        model: config.debug as unknown as Record<string, any>,
        key: "enabled",
        tooltip: "Water world debug: контуры нарисованных и скрытых тайлов, точки следа, якорь",
        legend: createWaterDebugLegend(config.debug.channels, debugField),
        onChange: debugField,
    });

    const presetInput = folder.addInput(config, "preset", {
        label: "preset",
        options: WATER_PRESET_OPTIONS,
    }).on("change", (event) => {
        const name = event.value as WaterPresetName;
        applyingPreset = true;
        try {
            applyWaterPreset(config, name);
        } finally {
            applyingPreset = false;
        }
        refreshAll();
        commit("preset");
    });
    presetBinding = presetInput as unknown as BindingLike;
    registerTarget?.(WATER_GUI_TARGETS.waterEnabled, [folder], folder);
    registerTarget?.(WATER_GUI_TARGETS.waterPreset, [folder], presetInput);
    if (debugToggle) registerTarget?.(WATER_GUI_TARGETS.waterDebug, [folder], debugToggle);

    // Явные действия остаются в Folder (RULES tp-menu §9).
    const measureButton = folder.addButton({ title: WATER_GUI.actions.measure });
    measureButton.on("click", () => { runtime.measureAb(3); });
    bindings.push(measureButton as unknown as BindingLike);
    registerTarget?.(WATER_GUI_TARGETS.waterMeasure, [folder], measureButton);
    const clearWakeButton = folder.addButton({ title: WATER_GUI.actions.clearWake });
    clearWakeButton.on("click", () => { runtime.clearWake(); });
    bindings.push(clearWakeButton as unknown as BindingLike);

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

    // ---- Simple Settings: ровно три canonical-ручки reference ----
    const simple = folder.addFolder({ title: WATER_GUI.groups.simple.title, expanded: true });
    decorateTweakpaneFolder(simple, WATER_GUI.groups.simple.accent);
    const bindSimple = (
        key: keyof typeof simpleModel,
        target: "wind_speed" | "size" | "steepness",
        scale: number,
        params: Record<string, number>,
    ) => {
        const input = simple.addInput(simpleModel, key, { label: key, ...params }).on("change", (event) => {
            config.waves[target] = Number(event.value) / scale;
            liveField(event);
        });
        bindings.push(input as unknown as BindingLike);
    };
    bindSimple("Wind", "wind_speed", 10, { min: 1, max: 25, step: 0.1 });
    bindSimple("Size", "size", 500, { min: 100, max: 1000, step: 1 });
    bindSimple("Choppiness", "steepness", 1.5, { min: 0, max: 2.5, step: 0.1 });

    // ---- Surface ----
    const surface = folder.addFolder({ title: WATER_GUI.groups.surface.title, expanded: false });
    decorateTweakpaneFolder(surface, WATER_GUI.groups.surface.accent);
    addConfigDescriptionList({ folder: surface, expanded: false, items: WATER_SURFACE_INFO });
    addConfigResetButton({
        folder: surface,
        target: config.surface as unknown as Record<string, any>,
        getDefaults: () => defaults().surface as unknown as Record<string, any>,
        tooltip: "Reset Water surface & grid",
        onReset: () => { markCustom(); refreshAll(); commit("reset.surface"); },
    });
    const SU = WATER_LIMITS.surface;
    const surfaceTarget = config.surface as unknown as Record<string, any>;
    const levelInput = bind(surface, surfaceTarget, "level", SU.level);
    registerTarget?.(WATER_GUI_TARGETS.waterLevel, [folder, surface], levelInput);
    bind(surface, surfaceTarget, "tile_size", SU.tile_size, finalField);
    bind(surface, surfaceTarget, "tile_quads", SU.tile_quads, finalField);
    bind(surface, surfaceTarget, "radius_tiles", SU.radius_tiles, finalField);
    bind(surface, surfaceTarget, "far_enabled", {});
    bind(surface, surfaceTarget, "far_extent", SU.far_extent, finalField);
    bind(surface, surfaceTarget, "far_quads", SU.far_quads, finalField);
    bind(surface, surfaceTarget, "wave_fade", SU.wave_fade);

    // ---- Waves ----
    const waves = folder.addFolder({ title: WATER_GUI.groups.waves.title, expanded: false });
    decorateTweakpaneFolder(waves, WATER_GUI.groups.waves.accent);
    addConfigDescriptionList({ folder: waves, expanded: false, items: WATER_WAVES_INFO });
    addConfigResetButton({
        folder: waves,
        target: config.waves as unknown as Record<string, any>,
        getDefaults: () => defaults().waves as unknown as Record<string, any>,
        tooltip: "Reset Water waves",
        onReset: () => { markCustom(); refreshAll(); commit("reset.waves"); },
    });
    const WV = WATER_LIMITS.waves;
    const wavesTarget = config.waves as unknown as Record<string, any>;
    bind(waves, wavesTarget, "enabled", {});
    // Физические Wind/Size/Choppiness находятся в Simple Settings без дублей.
    addConfigSectionBlade({ folder: waves, title: WATER_GUI.sections.look, accent: WATER_GUI.groups.waves.accent });
    bind(waves, wavesTarget, "time_scale", WV.time_scale);
    bind(waves, wavesTarget, "direction_deg", WV.direction_deg);
    bind(waves, wavesTarget, "wind_follow", {});
    addConfigSectionBlade({ folder: waves, title: WATER_GUI.sections.advanced, accent: WATER_GUI.groups.waves.accent });
    bind(waves, wavesTarget, "count", WV.count);
    bind(waves, wavesTarget, "amplitude", WV.amplitude);
    bind(waves, wavesTarget, "wavelength", WV.wavelength);
    bind(waves, wavesTarget, "speed", WV.speed);
    bind(waves, wavesTarget, "spread_deg", WV.spread_deg);
    bind(waves, wavesTarget, "octave_ratio", WV.octave_ratio);
    bind(waves, wavesTarget, "amplitude_ratio", WV.amplitude_ratio);
    addConfigSectionBlade({ folder: waves, title: WATER_GUI.sections.wind, accent: WATER_GUI.groups.waves.accent });
    bind(waves, wavesTarget, "wind_amp", WV.wind_amp);
    bind(waves, wavesTarget, "wind_full_speed", WV.wind_full_speed);
    addConfigSectionBlade({ folder: waves, title: WATER_GUI.sections.micro, accent: WATER_GUI.groups.waves.accent });
    bind(waves, wavesTarget, "micro_strength", WV.micro_strength);
    bind(waves, wavesTarget, "micro_scale", WV.micro_scale);
    bind(waves, wavesTarget, "micro_speed", WV.micro_speed);
    bind(waves, wavesTarget, "micro_fade", WV.micro_fade);

    // ---- Color & Light ----
    const color = folder.addFolder({ title: WATER_GUI.groups.color.title, expanded: false });
    decorateTweakpaneFolder(color, WATER_GUI.groups.color.accent);
    addConfigDescriptionList({ folder: color, expanded: false, items: WATER_COLOR_INFO });
    addConfigResetButton({
        folder: color,
        target: config.color as unknown as Record<string, any>,
        getDefaults: () => defaults().color as unknown as Record<string, any>,
        tooltip: "Reset Water colour & light",
        onReset: () => { markCustom(); refreshAll(); commit("reset.color"); },
    });
    const CO = WATER_LIMITS.color;
    const colorTarget = config.color as unknown as Record<string, any>;
    bind(color, colorTarget, "shading", { options: WATER_SHADING_OPTIONS });
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.ocean, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "ocean_color", {});
    bind(color, colorTarget, "sky_color", {});
    bind(color, colorTarget, "sky_intensity", CO.sky_intensity);
    bind(color, colorTarget, "exposure", CO.exposure);
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.body, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "shallow", {});
    bind(color, colorTarget, "deep", {});
    bind(color, colorTarget, "absorption", CO.absorption);
    bind(color, colorTarget, "opacity", CO.opacity);
    bind(color, colorTarget, "shore_fade", CO.shore_fade);
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.sky, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "sky_source", { options: WATER_SOURCE_OPTIONS });
    bind(color, colorTarget, "zenith", {});
    bind(color, colorTarget, "horizon", {});
    bind(color, colorTarget, "fresnel_power", CO.fresnel_power);
    bind(color, colorTarget, "fresnel_strength", CO.fresnel_strength);
    bind(color, colorTarget, "fresnel_alpha", CO.fresnel_alpha);
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.sun, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "sun_source", { options: WATER_SOURCE_OPTIONS });
    bind(color, colorTarget, "sun_azimuth_deg", CO.sun_azimuth_deg);
    bind(color, colorTarget, "sun_elevation_deg", CO.sun_elevation_deg);
    bind(color, colorTarget, "sun_color", {});
    bind(color, colorTarget, "sun_power", CO.sun_power);
    bind(color, colorTarget, "sun_strength", CO.sun_strength);
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.foam, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "foam_enabled", {});
    bind(color, colorTarget, "foam_color", {});
    bind(color, colorTarget, "foam_shore_depth", CO.foam_shore_depth);
    bind(color, colorTarget, "foam_crest", CO.foam_crest);
    bind(color, colorTarget, "foam_intensity", CO.foam_intensity);
    addConfigSectionBlade({ folder: color, title: WATER_GUI.sections.distance, accent: WATER_GUI.groups.color.accent });
    bind(color, colorTarget, "far_fade", CO.far_fade);
    bind(color, colorTarget, "far_color_mix", CO.far_color_mix);

    // ---- Wake ----
    const wake = folder.addFolder({ title: WATER_GUI.groups.wake.title, expanded: false });
    decorateTweakpaneFolder(wake, WATER_GUI.groups.wake.accent);
    addConfigDescriptionList({ folder: wake, expanded: false, items: WATER_WAKE_INFO });
    addConfigResetButton({
        folder: wake,
        target: config.wake as unknown as Record<string, any>,
        getDefaults: () => defaults().wake as unknown as Record<string, any>,
        tooltip: "Reset Water wake",
        onReset: () => { markCustom(); refreshAll(); commit("reset.wake"); },
    });
    const WK = WATER_LIMITS.wake;
    const wakeTarget = config.wake as unknown as Record<string, any>;
    bind(wake, wakeTarget, "enabled", {});
    bind(wake, wakeTarget, "capacity", WK.capacity, finalField);
    bind(wake, wakeTarget, "spacing", WK.spacing);
    bind(wake, wakeTarget, "interval_s", WK.interval_s);
    bind(wake, wakeTarget, "life_s", WK.life_s);
    bind(wake, wakeTarget, "radius_scale", WK.radius_scale);
    bind(wake, wakeTarget, "ring_speed", WK.ring_speed);
    bind(wake, wakeTarget, "ring_wavelength", WK.ring_wavelength);
    bind(wake, wakeTarget, "height", WK.height);
    bind(wake, wakeTarget, "foam", WK.foam);
    bind(wake, wakeTarget, "touch_height", WK.touch_height);
    bind(wake, wakeTarget, "speed_min", WK.speed_min);
    bind(wake, wakeTarget, "speed_full", WK.speed_full);
    bind(wake, wakeTarget, "teleport_distance", WK.teleport_distance);

    // ---- Culling & Budget ----
    const cull = folder.addFolder({ title: WATER_GUI.groups.cull.title, expanded: false });
    decorateTweakpaneFolder(cull, WATER_GUI.groups.cull.accent);
    addConfigDescriptionList({ folder: cull, expanded: false, items: WATER_CULL_INFO });
    addConfigResetButton({
        folder: cull,
        target: config.cull as unknown as Record<string, any>,
        getDefaults: () => defaults().cull as unknown as Record<string, any>,
        tooltip: "Reset Water culling budget",
        onReset: () => { markCustom(); refreshAll(); commit("reset.cull"); },
    });
    const CU = WATER_LIMITS.cull;
    const cullTarget = config.cull as unknown as Record<string, any>;
    addConfigSectionBlade({
        folder: cull,
        title: WATER_GUI.sections.streaming,
        accent: WATER_GUI.groups.cull.accent,
    });
    const streamTarget = config.cull.stream_fade as unknown as Record<string, any>;
    bind(cull, streamTarget, "mode", { options: WATER_STREAM_MODE_OPTIONS });
    bind(cull, streamTarget, "time", CU.stream_time);
    bind(cull, streamTarget, "depth_ch", CU.stream_depth_ch);
    const curveChildStart = cull.children.length;
    streamCurve = addCustomBezierControl({
        folder: cull,
        model: streamTarget,
        presetKey: "curve_preset",
        curveKey: "curve",
        labelPreset: "curve_preset",
        labelCurve: "curve",
        onChange: () => {
            markCustom();
            commit("field");
        },
    });
    bindings.push(...cull.children.slice(curveChildStart) as unknown as BindingLike[]);
    addConfigSectionBlade({
        folder: cull,
        title: WATER_GUI.sections.coverage,
        accent: WATER_GUI.groups.cull.accent,
    });
    bind(cull, cullTarget, "coverage", {});
    bind(cull, cullTarget, "coverage_samples", CU.coverage_samples);
    bind(cull, cullTarget, "coverage_margin", CU.coverage_margin);
    bind(cull, cullTarget, "samples_per_frame", CU.samples_per_frame);
    bind(cull, cullTarget, "refresh_s", CU.refresh_s);
    const rescanButton = cull.addButton({ title: WATER_GUI.actions.rescan });
    rescanButton.on("click", () => { runtime.rescanCoverage(); });
    bindings.push(rescanButton as unknown as BindingLike);
    addConfigSectionBlade({
        folder: cull,
        title: WATER_GUI.sections.render,
        accent: WATER_GUI.groups.cull.accent,
        reset: {
            target: config.render as unknown as Record<string, any>,
            getDefaults: () => defaults().render as unknown as Record<string, any>,
            tooltip: "Reset Water render flags",
            onReset: () => { markCustom(); refreshAll(); commit("field"); },
        },
    });
    const RE = WATER_LIMITS.render;
    const renderTarget = config.render as unknown as Record<string, any>;
    bind(cull, renderTarget, "shore_per_fragment", {}, finalField);
    bind(cull, renderTarget, "depth_bias", RE.depth_bias);
    bind(cull, renderTarget, "depth_write", {});
    bind(cull, renderTarget, "polygon_offset", {});
    bind(cull, renderTarget, "render_order", RE.render_order);
    addConfigSectionBlade({
        folder: cull,
        title: WATER_GUI.sections.profiler,
        accent: WATER_GUI.groups.cull.accent,
        info: {
            items: WATER_PROFILER_INFO,
            model: runtime.profiler.state as unknown as Record<string, any>,
            monitors: WATER_PROFILER_MONITORS,
        },
    });
    bind(cull, config.debug as unknown as Record<string, any>, "profiler", {}, debugField);

    syncDisabled();

    return {
        folder,
        refresh: refreshAll,
        dispose: () => {
            folder.dispose();
        },
    };
}
