import { Vector3 } from "three";

import { CharacterProfile } from "../../Components/Characters/CharacterProfile";
import { CharacterProfiles } from "../../Components/Characters/CharacterProfiles";

export type HeroLabAssetKind = "character" | "creature";

export type HeroLabAssetProfile = {
    id: string;
    label: string;
    kind: HeroLabAssetKind;
    assetName: string;
    assetSrc: string;
    profile?: CharacterProfile;
    configSeed?: Record<string, unknown>;
};

export type HeroLabConfig = {
    selectedAssetId: string;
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
        key: number;
        rim: number;
    };
};

const creatureSeed = (scale: number, y = 0) => ({
    hero_confModel: {
        mount: {
            position: new Vector3(0, y, 0),
            rotation: new Vector3(0, 0, 0),
            scale,
        },
    },
});

const HERO_LAB_ACTIVE_CHARACTER_IDS = new Set(["bird", "whale"]);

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
                    configSeed: profile.configSeed,
                },
            ]),
    ),
    purple_jellyfish: {
        id: "purple_jellyfish",
        label: "Purple Striped Jellyfish",
        kind: "creature",
        assetName: "purple_jellyfish",
        assetSrc: "assets/sun_fly/06- Purple.Striped.Jellyfish/81be051e683646d3922b2f6e71eafa11_Textured.gltf",
        configSeed: creatureSeed(0.85, 0),
    },
    moon_jellyfish: {
        id: "moon_jellyfish",
        label: "Moon Jellyfish",
        kind: "creature",
        assetName: "moon_jellyfish",
        assetSrc: "assets/sun_fly/07- Moon.Jellyfish/950707db46634dd7ad3cadb0eb749ab3_Textured.gltf",
        configSeed: creatureSeed(0.85, 0),
    },
};

export function createHeroLabDefaults(): HeroLabConfig {
    return {
        selectedAssetId: "bird",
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
        showGrid: true,
        showFloor: true,
        showBounds: true,
        showSkeleton: false,
        background: "#10151f",
        floorColor: "#17202c",
        floorMode: "below_model",
        floorY: 0,
        floorOffset: 0.02,
        floorRadius: 3.2,
        gridSize: 8,
        exposure: 1,
        material: {
            doubleSide: true,
            wireframe: false,
            envIntensity: 0.85,
            roughnessMul: 1,
            metalnessAdd: 0,
            emissiveIntensity: 1,
        },
        lights: {
            ambient: 0.46,
            hemi: 0.82,
            key: 2.2,
            rim: 0.7,
        },
    };
}

export function normalizeHeroLabConfig(config: HeroLabConfig) {
    const def = createHeroLabDefaults();
    if (!HERO_LAB_ASSETS[config.selectedAssetId]) config.selectedAssetId = def.selectedAssetId;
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
    config.showGrid = config.showGrid !== false;
    config.showFloor = config.showFloor !== false;
    config.showBounds = config.showBounds !== false;
    config.showSkeleton = config.showSkeleton === true;
    config.background = normalizeHex(config.background, def.background);
    config.floorColor = normalizeHex(config.floorColor, def.floorColor);
    config.floorMode = config.floorMode === "manual_zero" || config.floorMode === "manual"
        ? config.floorMode
        : def.floorMode;
    config.floorY = clampNumber(config.floorY, def.floorY, -100, 100);
    config.floorOffset = clampNumber(config.floorOffset, def.floorOffset, -10, 10);
    config.floorRadius = clampNumber(config.floorRadius, def.floorRadius, 0.2, 100);
    config.gridSize = clampNumber(config.gridSize, def.gridSize, 0.2, 200);
    config.exposure = clampNumber(config.exposure, def.exposure, 0.1, 3);

    config.material = config.material && typeof config.material === "object" ? config.material : def.material;
    config.material.doubleSide = config.material.doubleSide !== false;
    config.material.wireframe = config.material.wireframe === true;
    config.material.envIntensity = clampNumber(config.material.envIntensity, def.material.envIntensity, 0, 3);
    config.material.roughnessMul = clampNumber(config.material.roughnessMul, def.material.roughnessMul, 0, 3);
    config.material.metalnessAdd = clampNumber(config.material.metalnessAdd, def.material.metalnessAdd, -1, 1);
    config.material.emissiveIntensity = clampNumber(config.material.emissiveIntensity, def.material.emissiveIntensity, 0, 5);

    config.lights = config.lights && typeof config.lights === "object" ? config.lights : def.lights;
    config.lights.ambient = clampNumber(config.lights.ambient, def.lights.ambient, 0, 4);
    config.lights.hemi = clampNumber(config.lights.hemi, def.lights.hemi, 0, 4);
    config.lights.key = clampNumber(config.lights.key, def.lights.key, 0, 8);
    config.lights.rim = clampNumber(config.lights.rim, def.lights.rim, 0, 8);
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
