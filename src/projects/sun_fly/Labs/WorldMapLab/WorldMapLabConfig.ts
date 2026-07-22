import {
    createWorldMapConfig,
    normalizeWorldMapConfig,
    type WorldMapConfig,
} from "../../Components/WorldMap/WorldMapConfig";
import type { HeroRepresentationMode } from "../../Components/Hero/Hero";

export type WorldMapLabViewCamera = "development" | "hero";
export type WorldMapLabInputOwner = "inspect" | "hero" | "none";
export type WorldMapLabHeroWorldSource = "morph" | "neutral";

export type WorldMapLabConfig = {
    show_production_visuals: boolean;
    map: WorldMapConfig;
    hero: {
        representation: HeroRepresentationMode;
        world_source: WorldMapLabHeroWorldSource;
        view_camera: WorldMapLabViewCamera;
        input_owner: WorldMapLabInputOwner;
    };
};

const isObject = (value: unknown): value is Record<string, unknown> => (
    value != null && typeof value === "object" && !Array.isArray(value)
);

function readRepresentation(value: unknown): HeroRepresentationMode {
    return value === "full_model_static" || value === "simulated" ? value : "proxy";
}

function readViewCamera(value: unknown): WorldMapLabViewCamera {
    return value === "hero" ? "hero" : "development";
}

function readInputOwner(value: unknown): WorldMapLabInputOwner {
    return value === "hero" || value === "none" ? value : "inspect";
}

function readWorldSource(value: unknown): WorldMapLabHeroWorldSource {
    return value === "neutral" ? "neutral" : "morph";
}

export function createWorldMapLabDefaults(): WorldMapLabConfig {
    const map = createWorldMapConfig();
    // Standalone lab opens on its subject; production SunFly keeps this host
    // mode Off by default and exposes the same single Map Enable.
    map.editor.enabled = true;
    return {
        show_production_visuals: false,
        map,
        hero: {
            representation: "proxy",
            world_source: "morph",
            view_camera: "development",
            input_owner: "inspect",
        },
    };
}

export function normalizeWorldMapLabConfigInPlace(config: WorldMapLabConfig) {
    config.show_production_visuals = config.show_production_visuals === true;
    const rawMap = isObject(config.map) ? config.map : {};
    const normalizedMap = normalizeWorldMapConfig(rawMap as Partial<WorldMapConfig>);
    if (!isObject(config.map)) config.map = normalizedMap;
    else Object.assign(config.map, normalizedMap);

    const rawHero: Record<string, unknown> = isObject(config.hero) ? config.hero : {};
    if (!isObject(config.hero)) config.hero = createWorldMapLabDefaults().hero;
    config.hero.representation = readRepresentation(rawHero.representation);
    config.hero.world_source = readWorldSource(rawHero.world_source);
    config.hero.view_camera = readViewCamera(rawHero.view_camera);
    config.hero.input_owner = readInputOwner(rawHero.input_owner);

    // Inspect управляет только Development Camera. Hero Camera не может
    // одновременно принимать второй camera/navigation owner.
    if (config.hero.view_camera === "hero" && config.hero.input_owner === "inspect") {
        config.hero.input_owner = "none";
    }
    return config;
}

export function normalizeWorldMapLabConfig(
    value: Partial<WorldMapLabConfig> | null | undefined,
): WorldMapLabConfig {
    const defaults = createWorldMapLabDefaults();
    const source = isObject(value) ? value : {};
    const config = {
        show_production_visuals: source.show_production_visuals === true,
        map: isObject(source.map) ? source.map : defaults.map,
        hero: isObject(source.hero) ? source.hero : defaults.hero,
    } as WorldMapLabConfig;
    return normalizeWorldMapLabConfigInPlace(config);
}
