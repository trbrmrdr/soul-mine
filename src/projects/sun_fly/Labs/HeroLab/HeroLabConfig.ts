import { CharacterProfile } from "../../Components/Characters/CharacterProfile";
import { CharacterProfiles } from "../../Components/Characters/CharacterProfiles";
import { CreatureProfile } from "../../Components/Creatures/CreatureProfile";
import { CreatureProfiles } from "../../Components/Creatures/CreatureProfiles";
import { createRuntimeAssetConfigSeed } from "../../Components/AssetProfiles/RuntimeAssetDefaults";
import {
    createHeroLabScaleCalibrationDefaults,
    HeroLabScaleCalibrationConfig,
    normalizeHeroLabScaleCalibrationConfig,
} from "./HeroLabScaleCalibrationConfig";

export type HeroLabAssetKind = "character" | "creature";

export type HeroLabVec3 = {
    x: number;
    y: number;
    z: number;
};

export type HeroLabLightConfig = {
    enabled: boolean;
    color: string;
    intensity: number;
    position: HeroLabVec3;
    target: HeroLabVec3;
};

export type HeroLabMode = "studio" | "motion";
export type HeroLabViewCamera = "development" | "hero";
export type HeroLabInputOwner = "inspect" | "hero" | "none";

export type HeroLabMotionConfig = {
    view_camera: HeroLabViewCamera;
    input_owner: HeroLabInputOwner;
};

export type HeroLabAssetProfile = {
    id: string;
    label: string;
    kind: HeroLabAssetKind;
    assetName: string;
    assetSrc: string;
    profile?: CharacterProfile;
    creatureProfile?: CreatureProfile;
    configSeed?: Record<string, unknown>;
};

export type HeroLabConfig = {
    selectedAssetId: string;
    mode: HeroLabMode;
    motion: HeroLabMotionConfig;
    role: string;
    clip: string;
    loop: boolean;
    resetOnPlay: boolean;
    paused: boolean;
    fade: number;
    timeScale: number;
    scrub01: number;
    fitOnLoad: boolean;
    autoRotate: boolean;
    autoRotateSpeed: number;
    scaleCalibration: HeroLabScaleCalibrationConfig;
    showGrid: boolean;
    showFloor: boolean;
    showBounds: boolean;
    showSkeleton: boolean;
    background: string;
    floorColor: string;
    floorMode: "below_model" | "manual_zero" | "manual";
    floorY: number;
    floorOffset: number;
    floorRadius: number;
    gridSize: number;
    exposure: number;
    material: {
        doubleSide: boolean;
        wireframe: boolean;
        envIntensity: number;
        roughnessMul: number;
        metalnessAdd: number;
        emissiveIntensity: number;
    };
    lights: {
        ambient: number;
        hemi: number;
        helpers: boolean;
        key: HeroLabLightConfig;
        fill: HeroLabLightConfig;
        rim: HeroLabLightConfig;
        back: HeroLabLightConfig;
    };
};

const lightConfig = (
    color: string,
    intensity: number,
    position: HeroLabVec3,
    target: HeroLabVec3 = { x: 0, y: 0.45, z: 0 },
): HeroLabLightConfig => ({
    enabled: true,
    color,
    intensity,
    position,
    target,
});

const HERO_LAB_ACTIVE_CHARACTER_IDS = new Set(["bird", "whale", "cheetah"]);

export const HERO_LAB_ASSETS: Record<string, HeroLabAssetProfile> = {
    ...Object.fromEntries(
        Object.values(CharacterProfiles)
            .filter((profile) => HERO_LAB_ACTIVE_CHARACTER_IDS.has(profile.id))
            .map((profile) => [
                profile.id,
                {
                    id: profile.id,
                    label: profile.label,
                    kind: "character" as const,
                    assetName: profile.assetName,
                    assetSrc: profile.assetSrc,
                    profile,
                    configSeed: createRuntimeAssetConfigSeed(profile.id, profile.configSeed),
                },
            ]),
    ),
    ...Object.fromEntries(
        Object.values(CreatureProfiles)
            .filter((profile) => profile.lab.enabled)
            .map((profile) => [
                profile.id,
                {
                    id: profile.id,
                    label: profile.label,
                    kind: "creature" as const,
                    assetName: profile.assetName,
                    assetSrc: profile.assetSrc,
                    creatureProfile: profile,
                    configSeed: createRuntimeAssetConfigSeed(profile.id),
                },
            ]),
    ),
};

export function createHeroLabDefaults(): HeroLabConfig {
    return {
        selectedAssetId: "bird",
        mode: "studio",
        motion: {
            view_camera: "hero",
            input_owner: "hero",
        },
        role: "idle",
        clip: "",
        loop: true,
        resetOnPlay: true,
        paused: false,
        fade: 0.32,
        timeScale: 1,
        scrub01: 0,
        fitOnLoad: true,
        autoRotate: false,
        autoRotateSpeed: 0.35,
        scaleCalibration: createHeroLabScaleCalibrationDefaults(),
        showGrid: true,
        showFloor: true,
        showBounds: false,
        showSkeleton: false,
        background: "#2b2d32",
        floorColor: "#3c5b95",
        floorMode: "manual_zero",
        floorY: 0,
        floorOffset: 0.02,
        floorRadius: 3.2,
        gridSize: 71.5,
        exposure: 1,
        material: {
            doubleSide: true,
            wireframe: false,
            envIntensity: 1.3,
            roughnessMul: 1.04,
            metalnessAdd: -0.29,
            emissiveIntensity: 1.59,
        },
        lights: {
            ambient: 1.02,
            hemi: 2.09,
            helpers: true,
            key: lightConfig("#ffffff", 0.55, { x: -2.8, y: 4.2, z: 3.6 }, { x: 0.182922, y: -0.741525, z: -0.741529 }),
            fill: lightConfig("#b9dcff", 0.69, { x: 3.2, y: 1.8, z: 2.5 }, { x: -0.827302, y: -0.154425, z: -0.733244 }),
            rim: lightConfig("#76bbff", 1.15, { x: 3.4, y: 2.007055, z: -3.8 }, { x: -1.066673, y: -0.481684, z: 1.218103 }),
            back: lightConfig("#ffe2b8", 0.55, { x: -4.385975, y: 4.019912, z: -0.37459 }, { x: 0.348566, y: -0.30549, z: -0.058921 }),
        },
    };
}

export function normalizeHeroLabConfig(config: HeroLabConfig) {
    const def = createHeroLabDefaults();
    if (!HERO_LAB_ASSETS[config.selectedAssetId]) config.selectedAssetId = def.selectedAssetId;
    // Motion существует только у полноценного CharacterProfile; creature всегда Studio.
    config.mode = config.mode === "motion" && getHeroLabAsset(config.selectedAssetId).kind === "character"
        ? "motion"
        : "studio";
    config.motion = config.motion && typeof config.motion === "object" ? config.motion : { ...def.motion };
    config.motion.view_camera = config.motion.view_camera === "hero" ? "hero" : "development";
    config.motion.input_owner = config.motion.input_owner === "hero" || config.motion.input_owner === "none"
        ? config.motion.input_owner
        : "inspect";
    // HeroCamera не может передать inspect-ввод Base camera: такой сохранённый
    // legacy-набор раньше молча оставлял лабораторию без управления.
    if (config.motion.view_camera === "hero" && config.motion.input_owner === "inspect") {
        config.motion.input_owner = "hero";
    }
    config.role = typeof config.role === "string" && config.role ? config.role : def.role;
    config.clip = typeof config.clip === "string" ? config.clip : "";
    config.loop = config.loop !== false;
    config.resetOnPlay = config.resetOnPlay !== false;
    config.paused = config.paused === true;
    config.fade = clampNumber(config.fade, def.fade, 0.01, 3);
    config.timeScale = clampNumber(config.timeScale, def.timeScale, 0.01, 4);
    config.scrub01 = clampNumber(config.scrub01, def.scrub01, 0, 1);
    config.fitOnLoad = config.fitOnLoad !== false;
    config.autoRotate = config.autoRotate === true;
    config.autoRotateSpeed = clampNumber(config.autoRotateSpeed, def.autoRotateSpeed, -4, 4);
    config.scaleCalibration = normalizeHeroLabScaleCalibrationConfig(config.scaleCalibration);
    config.showGrid = config.showGrid !== false;
    config.showFloor = config.showFloor !== false;
    config.showBounds = config.showBounds !== false;
    config.showSkeleton = config.showSkeleton === true;
    config.background = normalizeHex(config.background, def.background);
    config.floorColor = normalizeHex(config.floorColor, def.floorColor);
    config.floorMode = config.floorMode === "below_model"
        || config.floorMode === "manual_zero"
        || config.floorMode === "manual"
        ? config.floorMode
        : def.floorMode;
    config.floorY = clampNumber(config.floorY, def.floorY, -100, 100);
    config.floorOffset = clampNumber(config.floorOffset, def.floorOffset, -10, 10);
    config.floorRadius = clampNumber(config.floorRadius, def.floorRadius, 0.2, 100);
    config.gridSize = clampNumber(config.gridSize, def.gridSize, 0.2, 200);
    config.exposure = clampNumber(config.exposure, def.exposure, 0.1, 3);

    delete (config as any).cameraDrive;

    config.material = config.material && typeof config.material === "object" ? config.material : def.material;
    config.material.doubleSide = config.material.doubleSide === true;
    config.material.wireframe = config.material.wireframe === true;
    config.material.envIntensity = clampNumber(config.material.envIntensity, def.material.envIntensity, 0, 3);
    config.material.roughnessMul = clampNumber(config.material.roughnessMul, def.material.roughnessMul, 0, 3);
    config.material.metalnessAdd = clampNumber(config.material.metalnessAdd, def.material.metalnessAdd, -1, 1);
    config.material.emissiveIntensity = clampNumber(config.material.emissiveIntensity, def.material.emissiveIntensity, 0, 5);

    config.lights = config.lights && typeof config.lights === "object" ? config.lights : def.lights;
    config.lights.ambient = clampNumber(config.lights.ambient, def.lights.ambient, 0, 4);
    config.lights.hemi = clampNumber(config.lights.hemi, def.lights.hemi, 0, 4);
    config.lights.helpers = config.lights.helpers === true;
    config.lights.key = normalizeLightConfig((config.lights as any).key, def.lights.key);
    config.lights.fill = normalizeLightConfig((config.lights as any).fill, def.lights.fill);
    config.lights.rim = normalizeLightConfig((config.lights as any).rim, def.lights.rim);
    config.lights.back = normalizeLightConfig((config.lights as any).back, def.lights.back);
    return config;
}

export function getHeroLabAsset(id: string) {
    return HERO_LAB_ASSETS[id] ?? HERO_LAB_ASSETS.bird;
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

function normalizeHex(value: unknown, fallback: string) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function normalizeLightConfig(source: unknown, fallback: HeroLabLightConfig): HeroLabLightConfig {
    const legacyIntensity = typeof source === "number" ? source : undefined;
    const target = source && typeof source === "object"
        ? source as HeroLabLightConfig
        : {
            enabled: fallback.enabled,
            color: fallback.color,
            intensity: legacyIntensity ?? fallback.intensity,
            position: { ...fallback.position },
            target: { ...fallback.target },
        };
    target.enabled = target.enabled !== false;
    target.color = normalizeHex(target.color, fallback.color);
    target.intensity = clampNumber(target.intensity, legacyIntensity ?? fallback.intensity, 0, 8);
    target.position = normalizeVec3(target.position, fallback.position);
    target.target = normalizeVec3(target.target, fallback.target);
    return target;
}

function normalizeVec3(source: unknown, fallback: HeroLabVec3): HeroLabVec3 {
    const target = source && typeof source === "object"
        ? source as HeroLabVec3
        : { ...fallback };
    target.x = clampNumber(target.x, fallback.x, -100, 100);
    target.y = clampNumber(target.y, fallback.y, -100, 100);
    target.z = clampNumber(target.z, fallback.z, -100, 100);
    return target;
}
