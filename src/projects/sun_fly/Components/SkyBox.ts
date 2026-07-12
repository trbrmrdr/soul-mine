import { Camera, Group, Material } from "three";
import { FolderApi } from "tweakpane";

import options from "../options";
import {
    addConfigResetButton,
    addCustomBezierControl,
    type CustomBezierControl,
} from "../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../base/tweakpane/TweakpaneSectionTools";
import {
    createSkyBoxConfigDefaults,
    normalizeSkyBoxConfigInPlace,
    type SkyBoxConfig,
    type SkyBoxRenderType,
} from "./SkyBoxConfig";
import {
    SkyBoxOriginalRenderer,
    type SkyBoxMotionSource,
    type SkyBoxWorldSource,
} from "./SkyBox/SkyBoxOriginalRenderer";
import { SkyBoxStarVolumeRenderer } from "./SkyBox/SkyBoxStarVolumeRenderer";
import {
    SKY_BOX_APPEARANCE_INFO,
    SKY_BOX_GUI,
    SKY_BOX_HERO_INFO,
    SKY_BOX_MOTION_INFO,
    SKY_BOX_RUNTIME_INFO,
    SKY_BOX_VOLUME_DEBUG_INFO,
    SKY_BOX_VOLUME_DIRECTION_MONITORS,
    SKY_BOX_VOLUME_MOTION_MONITORS,
    SKY_BOX_VOLUME_RESPONSE_INFO,
    SKY_BOX_VOLUME_STARS_INFO,
    SKY_BOX_VOLUME_WARP_INFO,
} from "./SkyBoxGuiMeta";

export type { SkyBoxMotionSource, SkyBoxWorldSource } from "./SkyBox/SkyBoxOriginalRenderer";
export type { SkyBoxConfig, SkyBoxRenderType } from "./SkyBoxConfig";

type SkyBoxConstructorOptions = {
    defaultType?: SkyBoxRenderType;
};

export class SkyBox extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: SkyBoxConfig;
    readonly materials: Material[];

    private readonly _defaultType: SkyBoxRenderType;
    private readonly _originalRenderer: SkyBoxOriginalRenderer;
    private readonly _volumeRenderer: SkyBoxStarVolumeRenderer;
    private _originalFolder: FolderApi | null = null;
    private _volumeFolder: FolderApi | null = null;
    private readonly _manualBindings: any[] = [];
    private readonly _curveControls: CustomBezierControl[] = [];

    get shaderMat() {
        return this._originalRenderer.shaderMat;
    }

    get skyboxMesh() {
        return this._originalRenderer.skyboxMesh;
    }

    constructor({ defaultType = "original" }: SkyBoxConstructorOptions = {}) {
        super();
        this._defaultType = defaultType;
        const defaults = createSkyBoxConfigDefaults(defaultType);
        this.config = normalizeSkyBoxConfigInPlace(
            options.Read("sky_box_config", defaults, true) as SkyBoxConfig,
            defaultType,
        );

        this._originalRenderer = new SkyBoxOriginalRenderer(this.config.sky);
        this._volumeRenderer = new SkyBoxStarVolumeRenderer(this.config.sky.volume);
        this.materials = [this._originalRenderer.shaderMat, this._volumeRenderer.starMaterial];
        this.add(this._originalRenderer, this._volumeRenderer);
        this._syncRenderType();
    }

    saveConfig() {
        normalizeSkyBoxConfigInPlace(this.config, this._defaultType);
        options.Set("sky_box_config", this.config);
        this._syncRenderType();
        this._syncGuiVisibility();
    }

    private _syncRenderType() {
        const enabled = this.config.sky.enabled !== false;
        this.visible = enabled;
        this._originalRenderer.visible = enabled && this.config.sky.type === "original";
        this._volumeRenderer.visible = enabled && this.config.sky.type === "star_volume";
    }

    private _syncGuiVisibility() {
        const originalActive = this.config.sky.type === "original";
        if (this._originalFolder) {
            this._originalFolder.hidden = !originalActive;
            this._originalFolder.disabled = !originalActive;
        }
        if (this._volumeFolder) {
            this._volumeFolder.hidden = originalActive;
            this._volumeFolder.disabled = originalActive;
        }
        const manualActive = this.config.sky.volume.followHero !== true;
        this._manualBindings.forEach((binding) => {
            binding.hidden = !manualActive;
            binding.disabled = !manualActive;
        });
    }

    private _refreshGui(gui: FolderApi) {
        this._curveControls.forEach((control) => control.sync());
        this._syncGuiVisibility();
        (gui as any).refresh?.();
    }

    initGUI() {
        const gui = SkyBox.guiFolder = options.gui.addFolder({
            title: SKY_BOX_GUI.folder,
            expanded: false,
        });
        const sky = this.config.sky;
        const volume = sky.volume;
        const saveAndRefresh = () => {
            this.saveConfig();
            this._refreshGui(gui);
        };
        const defaults = () => createSkyBoxConfigDefaults(this._defaultType).sky;

        addConfigResetButton({
            folder: gui,
            target: sky as unknown as Record<string, any>,
            getDefaults: () => defaults() as unknown as Record<string, any>,
            tooltip: "Reset all SkyBox settings",
            onReset: saveAndRefresh,
        });
        addConfigSectionBlade({
            folder: gui,
            title: "Runtime",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_RUNTIME_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({ enabled: true, type: this._defaultType }),
                tooltip: "Reset SkyBox runtime",
                onReset: saveAndRefresh,
            },
        });
        gui.addInput(sky, "enabled", { label: "enabled" }).on("change", saveAndRefresh);
        gui.addInput(sky, "type", {
            label: "type",
            options: {
                Original: "original",
                "Star volume": "star_volume",
            },
        }).on("change", saveAndRefresh);

        const original = this._originalFolder = gui.addFolder({ title: "Original", expanded: false });
        addConfigSectionBlade({
            folder: original,
            title: "Appearance",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_APPEARANCE_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults();
                    return {
                        glow: value.glow,
                        count: value.count,
                        saturation: value.saturation,
                        length: value.length,
                        width: value.width,
                    };
                },
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "glow", { min: 0, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "count", { min: 16, max: 2048, step: 1 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "saturation", { min: 0, max: 3, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "length", { min: 0.1, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "width", { min: 0.1, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: original,
            title: "Motion",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MOTION_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({ speed: defaults().speed, angle: defaults().angle }),
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "speed", { min: 0, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "angle", { min: -180, max: 180, step: 0.1 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: original,
            title: "Hero response",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_HERO_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({
                    followHero: defaults().followHero,
                    followGlowDelta: defaults().followGlowDelta,
                    followSpeedDelta: defaults().followSpeedDelta,
                }),
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "followHero", { label: "follow hero" }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "followGlowDelta", { label: "glow delta", min: 0, max: 1, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "followSpeedDelta", { label: "speed delta", min: 0, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));

        const starVolume = this._volumeFolder = gui.addFolder({ title: "Star Volume", expanded: true });
        addConfigSectionBlade({
            folder: starVolume,
            title: "Stars",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_VOLUME_STARS_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        seed: value.seed,
                        count: value.count,
                        volumeSize: value.volumeSize,
                        sizeRange: value.sizeRange,
                        brightnessRange: value.brightnessRange,
                        twinkle: value.twinkle,
                    };
                },
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "seed", { min: 1, max: 999999, step: 1 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "count", { min: 64, max: 4096, step: 1 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "volumeSize", { label: "volume", min: 80, max: 2000, step: 1 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "sizeRange", { label: "size", min: 0.2, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "brightnessRange", { label: "brightness", min: 0.02, max: 4, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "twinkle", { min: 0, max: 1, step: 0.01 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Warp",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_VOLUME_WARP_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        travelSpeedRange: value.travelSpeedRange,
                        trailLengthRange: value.trailLengthRange,
                        streakWidth: value.streakWidth,
                        glow: value.glow,
                        rgbSpreadRange: value.rgbSpreadRange,
                        saturation: value.saturation,
                        colorMode: value.colorMode,
                    };
                },
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "travelSpeedRange", { label: "travel speed", min: 0, max: 1200, step: 1 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "trailLengthRange", { label: "trail length", min: 0, max: 500, step: 1 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "streakWidth", { label: "width", min: 0.2, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "glow", { min: 0, max: 4, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "rgbSpreadRange", { label: "rgb spread", min: 0, max: 3, step: 0.001 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "saturation", { min: 0, max: 2, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "colorMode", {
            label: "color",
            options: { Mixed: "mixed", Spectrum: "spectrum", Classic: "classic" },
        }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Response",
            accent: SKY_BOX_GUI.accent,
            info: {
                items: SKY_BOX_VOLUME_RESPONSE_INFO,
                model: this._volumeRenderer.runtime,
                monitors: SKY_BOX_VOLUME_DIRECTION_MONITORS,
            },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        followHero: value.followHero,
                        manualEffect: value.manualEffect,
                        manualYaw: value.manualYaw,
                        manualPitch: value.manualPitch,
                        inputScale: value.inputScale,
                        effectSpeedRange: value.effectSpeedRange,
                        effectTimeRange: value.effectTimeRange,
                        effectCurve: value.effectCurve,
                        effectCurvePreset: value.effectCurvePreset,
                        directionFollowTime: value.directionFollowTime,
                        directionCurve: value.directionCurve,
                        directionCurvePreset: value.directionCurvePreset,
                    };
                },
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "followHero", { label: "follow hero" }).on("change", saveAndRefresh);
        this._manualBindings.push(
            starVolume.addInput(volume, "manualEffect", { label: "manual effect", min: 0, max: 1, step: 0.001 }).on("change", this.saveConfig.bind(this)),
            starVolume.addInput(volume, "manualYaw", { label: "manual yaw", min: -180, max: 180, step: 0.1 }).on("change", this.saveConfig.bind(this)),
            starVolume.addInput(volume, "manualPitch", { label: "manual pitch", min: -89, max: 89, step: 0.1 }).on("change", this.saveConfig.bind(this)),
        );
        starVolume.addInput(volume, "inputScale", { label: "input scale", min: 0, max: 10, step: 0.001 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "effectSpeedRange", { label: "effect speed", min: 0, max: 20, step: 0.001 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "effectTimeRange", { label: "effect time", min: 0.01, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        this._curveControls.push(addCustomBezierControl({
            folder: starVolume,
            model: volume as unknown as Record<string, any>,
            curveKey: "effectCurve",
            presetKey: "effectCurvePreset",
            labelPreset: "effect curve",
            labelCurve: "effect ramp",
            onChange: this.saveConfig.bind(this),
        }));
        starVolume.addInput(volume, "directionFollowTime", { label: "direction time", min: 0.01, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        this._curveControls.push(addCustomBezierControl({
            folder: starVolume,
            model: volume as unknown as Record<string, any>,
            curveKey: "directionCurve",
            presetKey: "directionCurvePreset",
            labelPreset: "direction curve",
            labelCurve: "direction ramp",
            onChange: this.saveConfig.bind(this),
        }));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Debug",
            accent: SKY_BOX_GUI.accent,
            info: {
                items: SKY_BOX_VOLUME_DEBUG_INFO,
                model: this._volumeRenderer.runtime,
                monitors: SKY_BOX_VOLUME_MOTION_MONITORS,
            },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => ({ debugMode: defaults().volume.debugMode }),
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "debugMode", {
            label: "debug",
            options: { Final: 0, Stars: 1, Trails: 2, Doppler: 3 },
        }).on("change", this.saveConfig.bind(this));

        this._syncGuiVisibility();
    }

    update(
        delta: number,
        hero?: SkyBoxMotionSource | null,
        camera?: Camera | null,
        world?: SkyBoxWorldSource | null,
    ) {
        this._syncRenderType();
        if (!this.visible) {
            this._originalRenderer.syncMotionState(hero, world);
            return;
        }

        if (this.config.sky.type === "original") {
            this._originalRenderer.update(delta, hero, camera, world);
            return;
        }

        this._originalRenderer.syncMotionState(hero, world);
        if (camera) {
            this._volumeRenderer.update(delta, camera, hero);
        }
    }

    dispose() {
        this._originalRenderer.dispose();
        this._volumeRenderer.dispose();
        this.removeFromParent();
    }
}
