import {
    Group,
    Vector3,
    type WebGLRenderer,
} from "three";

import type { GrassInteractionState } from "../Hero/HeroMotionTypes";
import type { GrassWorldFieldPort } from "./GrassWorldContext";
import type { GrassTrailConfig } from "./GrassTrailConfig";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > 1e-6) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

/*
 * GrassInteractionField itself is runtime-light, but its optional contact
 * debug view imports the full GUI metadata graph. Keep this unit test focused
 * by replacing that metadata-only dependency while loading the class.
 */
const nodeModule = require("node:module") as {
    _load: (request: string, parent: { filename?: string } | null, isMain: boolean) => unknown;
};
const originalLoad = nodeModule._load;
const originalGlslLoader = (require as any).extensions[".glsl"];
nodeModule._load = function (
    request: string,
    parent: { filename?: string } | null,
    isMain: boolean,
) {
    if (
        request === "./GrassGuiMeta"
        && parent?.filename?.includes("GrassInteractionContactDebugView")
    ) {
        return {
            GRASS_INTERACTION_CONTACT_DEBUG_COLORS: {
                core: "#24d7ff",
                soft: "#ffb746",
                actor: "#ffffff",
                reach: "#ca48ff",
                contact: "#ff4d4f",
                forward: "#35d05b",
                front: "#3ef0c8",
                height: "#9b7bff",
                pressureBack: "#4b5057",
                pressure: "#ff5f7a",
            },
        };
    }
    return originalLoad.call(this, request, parent, isMain);
};
(require as any).extensions[".glsl"] = (module: { exports: unknown }) => {
    module.exports = "";
};

const { GrassInteractionField } = require("./GrassInteractionField") as typeof import("./GrassInteractionField");

nodeModule._load = originalLoad;

const worldField: GrassWorldFieldPort = {
    origin: new Vector3(),
    amplitude: 0,
    chunkConfig: { chunkSize: 5 },
    generator: {
        getChunkIndex: (value, chunkSize) => Math.round(value / chunkSize),
    },
    bindMaterialUniforms: () => undefined,
    getFieldShiftWorld: (_scale, out = new Vector3()) => out.set(0, 0, 0),
    getDataFieldShiftWorld: (_scale, out = new Vector3()) => out.set(0, 0, 0),
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    worldToDataFieldPosition: (world, out) => out.set(world.x, world.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    dataFieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    worldToLayoutFieldXZ: (worldX, worldZ, out) => out.set(worldX, worldZ),
    layoutFieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    getWorldPeriod: () => 0,
    sampleHeightWorld: () => 0,
    sampleGroundHeightMaskAtField: () => 1,
    getGroundHeightMaskKey: () => "unit",
};

const config: GrassTrailConfig = {
    enabled: true,
    atlas_update_mode: "dirty_chunks",
    ch_size: 3,
    resolution: 32,
    radius: 0.3,
    softness: 0.1,
    front_fade: 0.2,
    scatter: 0,
    actor_radius_scale: 1,
    actor_height_scale: 1,
    actor_pressure_gain: 1,
    actor_softness_scale: 1,
    center_back: 0,
    spread: 0,
    thinness: 0,
    react_height: 1,
    pressure: 1,
    tilt: 1,
    open: 0,
    turn: 0,
    close: 1,
    speed_range: { min: 0, max: 1 },
    pulse: {
        enabled: false,
        mode: "press",
        color: "#ffffff",
        mix: 0,
        travel_time: 1,
        travel_link_open: false,
        fade_time: 1,
        fade_link_close: false,
        softness: 0.1,
        pressure_range: { min: 0.1, max: 0.2 },
        debug_map_enabled: false,
        debug_channels: {
            trail: false,
            pressure: false,
            fresh: false,
            output: false,
        },
        island: {
            enabled: false,
            color: "#ffffff",
            radius: 1,
            speed: 1,
            life: 1,
            fade_in_time: 0,
            end_falloff_width: 0,
            release_time: 0,
            connect: 0,
            mix: 0,
            cells_per_chunk: 0,
            debug_map_enabled: false,
            debug_channels: {
                passable: false,
                reachable: false,
                seed: false,
                frontier: false,
                active: false,
            },
        },
    },
    application: {
        mix_override_enabled: false,
        mix_override: 0,
        trail_only: false,
    },
    preview: {
        enabled: false,
        contact_enabled: false,
        contact_fill: false,
        height: 0,
        opacity: 1,
        mode: "applied",
    },
};

const state: GrassInteractionState = {
    position: new Vector3(0, 0, 0),
    forward: new Vector3(0, 0, 1),
    up: new Vector3(0, 1, 0),
    heightAboveSurface: 0,
};

const host = new Group();
const field = new GrassInteractionField(host);
try {
    // Same elapsed value models a paused simulation clock. The explicit editor
    // delta still produces the local contact sample.
    field.update({} as WebGLRenderer, 0.04, 10, state, worldField, 15, config);
    assert(field.getResolvedEnergyContact().active, "initial local pressure contact is active");

    state.position.set(80, 0, 0);
    state.velocity = new Vector3(6, 0, 0);
    state.speed = 6;
    state.placementActive = true;
    field.markHeroPlacementDiscontinuity();
    field.update({} as WebGLRenderer, 0.04, 10, state, worldField, 15, config);

    assertNear(field.debugState.speed, 6, "placement preserves the capped drag observation");
    assertNear(field.debugState.front_len, 1.2, "placement front uses only capped drag velocity");
    assertNear(field.debugState.front_dir_x, 1, "placement front follows drag velocity");
    assertNear(field.debugState.front_dir_z, 0, "placement front has no unrelated axis");
    assertNear(field.debugState.static_hold, 0, "active drag remains an environment motion signal");
    assert(
        field.debugState.atlas_retained_chunks <= 3,
        `placement must not allocate the 16-chunk bridge, got ${field.debugState.atlas_retained_chunks}`,
    );
    const contact = field.getResolvedEnergyContact();
    assert(contact.active, "pressure remains active under Hero after placement");
    assertNear(contact.worldPosition.x, 80, "contact follows the canonical placement target");
    assertNear(contact.speed, 6, "published contact exposes only capped placement velocity");
} finally {
    field.dispose();
    if (originalGlslLoader) {
        (require as any).extensions[".glsl"] = originalGlslLoader;
    } else {
        delete (require as any).extensions[".glsl"];
    }
}

console.log("GrassInteractionField placement discontinuity tests passed");
