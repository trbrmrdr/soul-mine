import {
    applyWorldMapConfigInPlace,
    createWorldMapConfig,
    type WorldMapConfig,
    type WorldMapEditorInputOwner,
    type WorldMapEditorViewCamera,
} from "../../Components/WorldMap/WorldMapConfig";
import type { HeroRepresentationMode } from "../../Components/Hero/Hero";

export type WorldMapLabViewCamera = WorldMapEditorViewCamera;
export type WorldMapLabInputOwner = WorldMapEditorInputOwner;
export type WorldMapLabHeroWorldSource = "morph" | "neutral";

export type WorldMapLabHeroConfig = {
    representation: HeroRepresentationMode;
    world_source: WorldMapLabHeroWorldSource;
};

export type WorldMapLabConfig = {
    show_production_visuals: boolean;
    map: WorldMapConfig;
    hero: WorldMapLabHeroConfig;
};

type LegacyWorldMapLabHeroConfig = Partial<WorldMapLabHeroConfig> & {
    view_camera?: unknown;
    input_owner?: unknown;
};

type WorldMapLabConfigSource = Partial<Omit<WorldMapLabConfig, "map" | "hero">> & {
    map?: Partial<WorldMapConfig>;
    hero?: LegacyWorldMapLabHeroConfig;
};

const isObject = (value: unknown): value is Record<string, unknown> => (
    value != null && typeof value === "object" && !Array.isArray(value)
);

const hasOwn = (value: Record<string, unknown>, key: string) => (
    Object.prototype.hasOwnProperty.call(value, key)
);

function readRepresentation(value: unknown): HeroRepresentationMode {
    return value === "full_model_static" || value === "simulated" ? value : "proxy";
}

function readViewCamera(value: unknown): WorldMapLabViewCamera {
    return value === "hero" ? "hero" : "development";
}

function readInputOwner(value: unknown, viewCamera: WorldMapLabViewCamera): WorldMapLabInputOwner {
    if (value === "inspect" || value === "hero") return value;
    // Legacy persisted `none` is a one-time migration, not a third user option.
    return viewCamera === "hero" ? "hero" : "inspect";
}

function readWorldSource(value: unknown): WorldMapLabHeroWorldSource {
    return value === "neutral" ? "neutral" : "morph";
}

function createWorldMapLabHeroDefaults(): WorldMapLabHeroConfig {
    return {
        representation: "proxy",
        world_source: "morph",
    };
}

export function createWorldMapLabDefaults(): WorldMapLabConfig {
    const map = createWorldMapConfig();
    // Standalone lab opens on its subject; production SunFly keeps this host
    // mode Off by default and exposes the same single Map Enable.
    map.editor.enabled = true;
    return {
        show_production_visuals: false,
        map,
        hero: createWorldMapLabHeroDefaults(),
    };
}

/**
 * Canonical Lab apply path. Existing Map nested objects and the Hero object keep
 * their identity, so reset, Project Save transitions and GUI bindings cannot
 * retain stale references.
 */
export function applyWorldMapLabConfigInPlace(
    target: WorldMapLabConfig,
    value: WorldMapLabConfigSource | WorldMapLabConfig | null | undefined,
) {
    const defaults = createWorldMapLabDefaults();
    const source = isObject(value) ? value : {};
    const rawMap = isObject(source.map) ? source.map : {};
    const rawHero: Record<string, unknown> = isObject(source.hero)
        ? source.hero
        : {};

    target.show_production_visuals = hasOwn(source, "show_production_visuals")
        ? source.show_production_visuals === true
        : target.show_production_visuals === true;

    if (!isObject(target.map)) target.map = createWorldMapConfig();
    applyWorldMapConfigInPlace(target.map, rawMap as Partial<WorldMapConfig>);

    // Old Lab saves used hero.* as the runtime truth. Presence of either field
    // identifies that schema, so migrate it once into map.editor and then delete
    // both legacy keys from the canonical Hero object before the next save.
    const hasLegacyView = hasOwn(rawHero, "view_camera");
    const hasLegacyInput = hasOwn(rawHero, "input_owner");
    if (hasLegacyView || hasLegacyInput) {
        const migratedView = hasLegacyView
            ? readViewCamera(rawHero.view_camera)
            : target.map.editor.view_camera;
        const migratedInput = hasLegacyInput
            ? readInputOwner(rawHero.input_owner, migratedView)
            : target.map.editor.input_owner;
        applyWorldMapConfigInPlace(target.map, {
            editor: {
                view_camera: migratedView,
                input_owner: migratedInput,
            },
        });
    }

    if (!isObject(target.hero)) target.hero = createWorldMapLabHeroDefaults();
    target.hero.representation = readRepresentation(
        hasOwn(rawHero, "representation")
            ? rawHero.representation
            : target.hero.representation ?? defaults.hero.representation,
    );
    target.hero.world_source = readWorldSource(
        hasOwn(rawHero, "world_source")
            ? rawHero.world_source
            : target.hero.world_source ?? defaults.hero.world_source,
    );
    delete (target.hero as unknown as Record<string, unknown>).view_camera;
    delete (target.hero as unknown as Record<string, unknown>).input_owner;
    return target;
}

export function normalizeWorldMapLabConfigInPlace(config: WorldMapLabConfig) {
    return applyWorldMapLabConfigInPlace(config, config);
}

export function normalizeWorldMapLabConfig(
    value: WorldMapLabConfigSource | null | undefined,
): WorldMapLabConfig {
    return applyWorldMapLabConfigInPlace(createWorldMapLabDefaults(), value);
}

/** Plain canonical snapshot used by storage and live Project Save transitions. */
export function captureWorldMapLabConfig(config: WorldMapLabConfig): WorldMapLabConfig {
    return applyWorldMapLabConfigInPlace(createWorldMapLabDefaults(), config);
}
