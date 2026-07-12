import { Vector3 } from "three";

import type { Lights } from "../../../../base/Lights";
import { subscribeConfigEnableToggles, syncConfigEnableToggles } from "../../../../base/tweakpane/TweakpaneTools";
import type { CurvePresetName } from "../../../../base/tweakpane/MotionCurve";
import type { PostEffectsController } from "../../../../base/Effects/PostEffectsController";
import type { CloudField } from "../CloudField/CloudField";
import type { DebugMapDock, DebugMapDockConfig } from "../DebugMap/DebugMapDock";
import type Grass from "../Grass/Grass";
import type { Hero } from "../Hero/Hero";
import type { HeroCameraRuntimeMode } from "../Hero/HeroCamera";
import type { HeroFlightControlMode } from "../Hero/HeroMotionTypes";
import type { HeroSpirit } from "../HeroSpirit/HeroSpirit";
import type { MorphMesh, MorphMeshSurfaceDisplayMode } from "../MorphMesh/MorphMesh";
import type { SkyBox, SkyBoxVolumeConfigPatch } from "../SkyBox";
import type {
    SkyBoxColorMode,
    SkyBoxInterval,
    SkyBoxRenderType,
    SkyBoxStarSource,
    SkyBoxTrailPathMode,
} from "../SkyBoxConfig";
import {
    revealSunFlyQuickControlTarget,
    type SunFlyQuickControlRevealMode,
    type SunFlyQuickControlTargetId,
} from "./SunFlyQuickControlNavigation";

export type CloudQuickMode = "off" | "sky" | "clouds";

export type SunFlyFeatureSnapshot = {
    cameraMode: HeroCameraRuntimeMode;
    flightControlMode: HeroFlightControlMode;
    lights: boolean;
    spirit: boolean;
    skyBox: boolean;
    skyBoxType: SkyBoxRenderType;
    skyBoxColor: SkyBoxColorMode;
    skyBoxStarSource: SkyBoxStarSource;
    skyBoxCount: number;
    skyBoxWarpShare: number;
    skyBoxEffectSpeedRange: SkyBoxInterval;
    skyBoxEffectRiseTime: number;
    skyBoxEffectFallTime: number;
    skyBoxEffectCurvePreset: CurvePresetName;
    skyBoxTrailPathMode: SkyBoxTrailPathMode;
    skyBoxTrailLengthMax: number;
    skyBoxStreakWidth: number;
    skyBoxGlow: number;
    skyBoxHistoryTime: number;
    skyBoxWaveAmplitudeRange: SkyBoxInterval;
    skyBoxCurrentSpeed: number;
    skyBoxCruiseSpeed: number;
    skyBoxBoostSpeed: number;
    skyBoxEffect: number;
    cloudMode: CloudQuickMode;
    morphMesh: boolean;
    morphDisplay: MorphMeshSurfaceDisplayMode;
    grass: boolean;
    grassDensityMap: boolean;
    debugMaps: {
        enabled: boolean;
        world: boolean;
        grass: boolean;
        cloud: boolean;
        cloudAvailable: boolean;
        heroCamera: boolean;
        size: number;
        updateHz: number;
    };
    effects: {
        any: boolean;
        bloom: boolean;
        bloomStrength: number;
        aqua: boolean;
        streak: boolean;
        streakIntensity: number;
        recolor: boolean;
        recolorOpacity: number;
        glitch: boolean;
    };
};

type SunFlyFeatureSources = {
    hero: () => Hero | null;
    lights: () => Lights | null;
    spirit: () => HeroSpirit | null;
    skyBox: () => SkyBox | null;
    cloudField: () => CloudField | null;
    debugMapDock: () => DebugMapDock | null;
    morphMesh: () => MorphMesh | null;
    grass: () => Grass | null;
    effects: () => PostEffectsController | null;
};

export class SunFlyFeatureRegistry {
    private readonly _listeners = new Set<() => void>();
    private readonly _skyVelocity = new Vector3();
    private readonly _skyMotionLimits = { cruiseSpeed: 0, boostSpeed: 0 };
    private readonly _unsubscribeEnableSync: () => void;
    private readonly _unsubscribeHeroControlMode: () => void;

    constructor(private readonly _sources: SunFlyFeatureSources) {
        this._unsubscribeEnableSync = subscribeConfigEnableToggles(() => this._emit());
        this._unsubscribeHeroControlMode = this._sources.hero()?.subscribeFlightControlMode(
            () => this._emit(),
        ) ?? (() => undefined);
    }

    subscribe(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    dispose() {
        this._unsubscribeEnableSync();
        this._unsubscribeHeroControlMode();
        this._listeners.clear();
    }

    snapshot(): SunFlyFeatureSnapshot {
        const hero = this._sources.hero();
        const lights = this._sources.lights();
        const spirit = this._sources.spirit();
        const skyBox = this._sources.skyBox();
        const cloud = this._sources.cloudField();
        const morph = this._sources.morphMesh();
        const grass = this._sources.grass();
        const effects = this._sources.effects();
        const debugMapDock = this._sources.debugMapDock();
        const skyVolume = skyBox?.config.sky.volume;
        const skyRuntime = skyBox?.getStarRuntime();
        const skyInputScale = Math.max(0, Number(skyVolume?.inputScale) || 0);
        this._skyVelocity.set(0, 0, 0);
        this._skyMotionLimits.cruiseSpeed = 0;
        this._skyMotionLimits.boostSpeed = 0;
        hero?.getSkyMotionVelocity(this._skyVelocity);
        hero?.getSkyMotionLimits(this._skyMotionLimits);
        const heroSkySpeed = this._skyVelocity.length() * skyInputScale;
        const heroCruiseSpeed = Math.max(0, this._skyMotionLimits.cruiseSpeed) * skyInputScale;
        const heroBoostSpeed = Math.max(heroCruiseSpeed, this._skyMotionLimits.boostSpeed * skyInputScale);
        const cameraMode = hero?.getCameraRuntimeMode() ?? "observer";
        const cloudMapAvailable = cloud?.config.enabled === true;
        const cloudMode: CloudQuickMode = !cloud?.config.enabled || !cloud.config.screen_enabled
            ? "off"
            : cloud.config.screen_clouds_enabled ? "clouds" : "sky";

        return {
            cameraMode,
            flightControlMode: hero?.getFlightControlMode() ?? "CAMERA_LEVEL",
            lights: lights?.isEnabled() === true,
            spirit: spirit?.config.enabled === true,
            skyBox: skyBox ? skyBox.config.sky.enabled !== false : false,
            skyBoxType: skyBox?.config.sky.type ?? "original",
            skyBoxColor: skyVolume?.colorMode ?? "mixed",
            skyBoxStarSource: skyVolume?.starSource ?? "night_grid",
            skyBoxCount: skyVolume?.count ?? 6000,
            skyBoxWarpShare: skyVolume?.warpShare ?? 0.45,
            skyBoxEffectSpeedRange: { ...(skyVolume?.effectSpeedRange ?? { min: 0.08, max: 2.2 }) },
            skyBoxEffectRiseTime: skyVolume?.effectRiseTime ?? 1.2,
            skyBoxEffectFallTime: skyVolume?.effectFallTime ?? 1.2,
            skyBoxEffectCurvePreset: skyVolume?.effectCurvePreset ?? "ease_in_out",
            skyBoxTrailPathMode: skyVolume?.trailPathMode ?? "straight",
            skyBoxTrailLengthMax: skyVolume?.trailLengthRange.max ?? 120,
            skyBoxStreakWidth: skyVolume?.streakWidth ?? 1,
            skyBoxGlow: skyVolume?.glow ?? 1.25,
            skyBoxHistoryTime: skyVolume?.historyTime ?? 1.1,
            skyBoxWaveAmplitudeRange: { ...(skyVolume?.waveAmplitudeRange ?? { min: 0.01, max: 0.055 }) },
            skyBoxCurrentSpeed: hero ? heroSkySpeed : skyRuntime?.speed_scaled ?? 0,
            skyBoxCruiseSpeed: hero ? heroCruiseSpeed : skyRuntime?.cruise_speed ?? 0,
            skyBoxBoostSpeed: hero ? heroBoostSpeed : skyRuntime?.boost_speed ?? 0,
            skyBoxEffect: skyRuntime?.effect ?? 0,
            cloudMode,
            morphMesh: morph?.config.enable === true,
            morphDisplay: morph?.getSurfaceDisplayMode() ?? "hidden",
            grass: grass?.config.tree.enabled !== false,
            grassDensityMap: grass?.config.tree.camera_tiles.density_map.enabled === true,
            debugMaps: {
                enabled: debugMapDock?.config.enabled === true,
                world: debugMapDock?.config.world_enabled === true,
                grass: debugMapDock?.config.grass_enabled === true,
                cloud: cloudMapAvailable
                    && cloud?.config.state_field.enabled === true
                    && cloud.config.state_field.debug_map_enabled === true,
                cloudAvailable: cloudMapAvailable,
                heroCamera: debugMapDock?.config.camera_enabled === true && cameraMode === "debug",
                size: debugMapDock?.config.size ?? 184,
                updateHz: debugMapDock?.config.update_hz ?? 5,
            },
            effects: {
                any: effects ? [
                    effects.config.bloom,
                    effects.config.pencil,
                    effects.config.aqua,
                    effects.config.streak,
                    effects.config.recolor,
                    effects.config.glitch,
                ].some((config) => config.enabled === true) : false,
                bloom: effects?.config.bloom.enabled === true,
                bloomStrength: effects?.config.bloom.strength ?? 0,
                aqua: effects?.config.aqua.enabled === true,
                streak: effects?.config.streak.enabled === true,
                streakIntensity: effects?.config.streak.intensity ?? 0,
                recolor: effects?.config.recolor.enabled === true,
                recolorOpacity: effects?.config.recolor.fill.opacity ?? 0,
                glitch: effects?.config.glitch.enabled === true,
            },
        };
    }

    setCameraMode(mode: HeroCameraRuntimeMode) {
        this._sources.hero()?.setCameraRuntimeMode(mode);
        this._changed();
    }

    setFlightControlMode(mode: HeroFlightControlMode) {
        this._sources.hero()?.setFlightControlMode(mode);
    }

    setLights(enabled: boolean) {
        this._sources.lights()?.setEnabled(enabled);
        this._changed();
    }

    setSpirit(enabled: boolean) {
        this._sources.spirit()?.setEnabled(enabled);
        this._changed();
    }

    setSkyBoxEnabled(enabled: boolean) {
        const skyBox = this._sources.skyBox();
        skyBox?.setEnabled(enabled);
        if (!enabled) {
            const cloud = this._sources.cloudField();
            if (cloud) {
                cloud.config.enabled = true;
                cloud.config.screen_enabled = true;
                cloud.config.screen_clouds_enabled = false;
                cloud.config.sky.experimental_enabled = true;
                cloud.config.sky.enabled = true;
                cloud.config.sky.stars_enabled = true;
                cloud.applyGuiConfig();
            }
        }
        this._changed();
    }

    setSkyBoxType(type: SkyBoxRenderType) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.setRenderType(type);
        this._changed();
    }

    setSkyBoxColor(colorMode: SkyBoxColorMode) {
        this._applySkyBoxVolume({ colorMode });
    }

    setSkyBoxStarSource(starSource: SkyBoxStarSource) {
        this._applySkyBoxVolume({ starSource });
    }

    setSkyBoxCount(count: number) {
        this._applySkyBoxVolume({ count: Math.round(count) });
    }

    setSkyBoxWarpShare(warpShare: number, commit = true) {
        this._applySkyBoxVolume({ warpShare }, commit);
    }

    setSkyBoxEffectSpeedRange(effectSpeedRange: SkyBoxInterval, commit = true) {
        this._applySkyBoxVolume({ effectSpeedRange: { ...effectSpeedRange } }, commit);
    }

    setSkyBoxEffectRiseTime(effectRiseTime: number, commit = true) {
        this._applySkyBoxVolume({ effectRiseTime }, commit);
    }

    setSkyBoxEffectFallTime(effectFallTime: number, commit = true) {
        this._applySkyBoxVolume({ effectFallTime }, commit);
    }

    setSkyBoxEffectCurvePreset(effectCurvePreset: CurvePresetName) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.setEffectCurvePreset(effectCurvePreset);
        this._changed();
    }

    fitSkyBoxActivationToHero() {
        if (this._sources.skyBox()?.fitActivationSpeedToMotionLimits(true)) this._changed();
    }

    setSkyBoxTrailPathMode(trailPathMode: SkyBoxTrailPathMode) {
        this._applySkyBoxVolume({ trailPathMode });
    }

    setSkyBoxTrailLengthMax(trailLengthMax: number, commit = true) {
        const currentMin = this._sources.skyBox()?.config.sky.volume.trailLengthRange.min ?? 0;
        this._applySkyBoxVolume({
            trailLengthRange: {
                min: Math.min(currentMin, trailLengthMax),
                max: trailLengthMax,
            },
        }, commit);
    }

    setSkyBoxStreakWidth(streakWidth: number, commit = true) {
        this._applySkyBoxVolume({ streakWidth }, commit);
    }

    setSkyBoxGlow(glow: number, commit = true) {
        this._applySkyBoxVolume({ glow }, commit);
    }

    setSkyBoxHistoryTime(historyTime: number, commit = true) {
        this._applySkyBoxVolume({ historyTime }, commit);
    }

    setSkyBoxWaveAmplitudeRange(waveAmplitudeRange: SkyBoxInterval, commit = true) {
        this._applySkyBoxVolume({ waveAmplitudeRange: { ...waveAmplitudeRange } }, commit);
    }

    setCloudMode(mode: CloudQuickMode) {
        const cloud = this._sources.cloudField();
        if (!cloud) return;
        cloud.config.enabled = mode !== "off";
        cloud.config.screen_enabled = mode !== "off";
        cloud.config.screen_clouds_enabled = mode === "clouds";
        if (mode === "sky") {
            cloud.config.sky.experimental_enabled = true;
            cloud.config.sky.enabled = true;
        }
        cloud.applyGuiConfig();
        this._changed();
    }

    setMorphEnabled(enabled: boolean) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        morph.config.enable = enabled;
        morph.applyEnabledChange();
        this._changed();
    }

    setMorphDisplay(mode: MorphMeshSurfaceDisplayMode) {
        const morph = this._sources.morphMesh();
        if (!morph) return;
        if (!morph.config.enable) {
            morph.config.enable = true;
            morph.applyEnabledChange();
        }
        morph.setSurfaceDisplayMode(mode);
        this._changed();
    }

    setGrass(enabled: boolean) {
        this._sources.grass()?.setEnabled(enabled);
        this._changed();
    }

    setGrassDensityMap(enabled: boolean) {
        this._sources.grass()?.setDensityMapEnabled(enabled);
        this._changed();
    }

    revealQuickControlTarget(
        target: SunFlyQuickControlTargetId,
        mode: SunFlyQuickControlRevealMode = "reveal",
    ) {
        return revealSunFlyQuickControlTarget(target, mode);
    }

    setDebugMapsEnabled(enabled: boolean) {
        this._sources.debugMapDock()?.applyConfig({ enabled });
        this._changed();
    }

    setDebugWorldMap(enabled: boolean) {
        this._applyDebugMapConfig({
            world_enabled: enabled,
            ...(enabled ? { enabled: true } : {}),
        });
    }

    setDebugGrassMap(enabled: boolean) {
        this._applyDebugMapConfig({
            grass_enabled: enabled,
            ...(enabled ? { enabled: true } : {}),
        });
    }

    setDebugCloudMap(enabled: boolean) {
        const cloud = this._sources.cloudField();
        if (!cloud || (enabled && !cloud.config.enabled)) return;
        cloud.config.state_field.debug_map_enabled = enabled;
        if (enabled) cloud.config.state_field.enabled = true;
        cloud.saveConfig();
        if (enabled) this._sources.debugMapDock()?.applyConfig({ enabled: true });
        this._changed();
    }

    setDebugHeroCameraMap(enabled: boolean) {
        const hero = this._sources.hero();
        this._sources.debugMapDock()?.applyConfig({
            camera_enabled: enabled,
            ...(enabled ? { enabled: true } : {}),
        });
        if (enabled) {
            hero?.setCameraRuntimeMode("debug");
        } else if (hero?.getCameraRuntimeMode() === "debug") {
            hero.setCameraRuntimeMode("observer");
        }
        this._changed();
    }

    setDebugMapSize(size: number) {
        this._applyDebugMapConfig({ size });
    }

    setDebugMapUpdateHz(updateHz: number) {
        this._applyDebugMapConfig({ update_hz: updateHz });
    }

    setEffectEnabled(name: "bloom" | "aqua" | "streak" | "recolor" | "glitch", enabled: boolean) {
        const effects = this._sources.effects();
        if (!effects) return;
        effects.config[name].enabled = enabled;
        effects.saveAndSync();
        this._changed();
    }

    setEffectsEnabled(enabled: boolean) {
        const effects = this._sources.effects();
        if (!effects) return;
        effects.setEnabled(enabled);
        this._changed();
    }

    setEffectValue(name: "bloomStrength" | "streakIntensity" | "recolorOpacity", value: number) {
        const effects = this._sources.effects();
        if (!effects) return;
        if (name === "bloomStrength") effects.config.bloom.strength = value;
        if (name === "streakIntensity") effects.config.streak.intensity = value;
        if (name === "recolorOpacity") effects.config.recolor.fill.opacity = value;
        effects.saveAndSync();
        this._changed();
    }

    private _applySkyBoxVolume(patch: SkyBoxVolumeConfigPatch, commit = true) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.applyVolumeConfigPatch(patch, commit);
        if (commit) this._changed();
    }

    private _applyDebugMapConfig(patch: Partial<DebugMapDockConfig>) {
        this._sources.debugMapDock()?.applyConfig(patch);
        this._changed();
    }

    private _changed() {
        syncConfigEnableToggles();
    }

    private _emit() {
        this._listeners.forEach((listener) => listener());
    }
}
