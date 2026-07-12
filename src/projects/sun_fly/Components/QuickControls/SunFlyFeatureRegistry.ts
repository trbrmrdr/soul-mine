import type { Lights } from "../../../../base/Lights";
import { subscribeConfigEnableToggles, syncConfigEnableToggles } from "../../../../base/tweakpane/TweakpaneTools";
import type { PostEffectsController } from "../../../../base/Effects/PostEffectsController";
import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import type { Hero } from "../Hero/Hero";
import type { HeroCameraRuntimeMode } from "../Hero/HeroCamera";
import type { HeroFlightControlMode } from "../Hero/HeroMotionTypes";
import type { HeroSpirit } from "../HeroSpirit/HeroSpirit";
import type { MorphMesh, MorphMeshSurfaceDisplayMode } from "../MorphMesh/MorphMesh";
import type { SkyBox } from "../SkyBox";
import type { SkyBoxColorMode, SkyBoxRenderType } from "../SkyBoxConfig";

export type CloudQuickMode = "off" | "sky" | "clouds";

export type SunFlyFeatureSnapshot = {
    cameraMode: HeroCameraRuntimeMode;
    flightControlMode: HeroFlightControlMode;
    lights: boolean;
    spirit: boolean;
    skyBox: boolean;
    skyBoxType: SkyBoxRenderType;
    skyBoxColor: SkyBoxColorMode;
    cloudMode: CloudQuickMode;
    morphMesh: boolean;
    morphDisplay: MorphMeshSurfaceDisplayMode;
    grass: boolean;
    grassDensityMap: boolean;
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
    morphMesh: () => MorphMesh | null;
    grass: () => Grass | null;
    effects: () => PostEffectsController | null;
};

export class SunFlyFeatureRegistry {
    private readonly _listeners = new Set<() => void>();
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
        const cloudMode: CloudQuickMode = !cloud?.config.enabled || !cloud.config.screen_enabled
            ? "off"
            : cloud.config.screen_clouds_enabled ? "clouds" : "sky";

        return {
            cameraMode: hero?.getCameraRuntimeMode() ?? "observer",
            flightControlMode: hero?.getFlightControlMode() ?? "CAMERA_LEVEL",
            lights: lights?.isEnabled() === true,
            spirit: spirit?.config.enabled === true,
            skyBox: skyBox?.config.sky.enabled !== false,
            skyBoxType: skyBox?.config.sky.type ?? "original",
            skyBoxColor: skyBox?.config.sky.volume.colorMode ?? "mixed",
            cloudMode,
            morphMesh: morph?.config.enable === true,
            morphDisplay: morph?.getSurfaceDisplayMode() ?? "hidden",
            grass: grass?.config.tree.enabled !== false,
            grassDensityMap: grass?.config.tree.camera_tiles.density_map.enabled === true,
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
        if (skyBox) {
            skyBox.config.sky.enabled = enabled;
            skyBox.saveConfig();
        }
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
        skyBox.config.sky.type = type;
        skyBox.config.sky.enabled = true;
        skyBox.saveConfig();
        this._changed();
    }

    setSkyBoxColor(colorMode: SkyBoxColorMode) {
        const skyBox = this._sources.skyBox();
        if (!skyBox) return;
        skyBox.config.sky.volume.colorMode = colorMode;
        skyBox.saveConfig();
        this._changed();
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

    private _changed() {
        syncConfigEnableToggles();
    }

    private _emit() {
        this._listeners.forEach((listener) => listener());
    }
}
