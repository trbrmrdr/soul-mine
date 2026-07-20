import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";
import { BIRD_MOTION_DEFAULTS_V01 } from "./BirdMotionDefaults";

export const BirdProfile: CharacterProfile = {
    id: "bird",
    label: "Bird",
    assetName: "bird",
    assetSrc: "assets/sun_fly/bird/glb_common_kingfisher_runtime/scene.gltf",
    configSeed: {
        confHero: BIRD_MOTION_DEFAULTS_V01,
        hero_confModel: {
            mount: {
                position: new Vector3(0, 0, 0),
                rotation: new Vector3(0, 0.3553326884892325, 0),
                scale: 1,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.38,
        idleVariantEvery: 8,
        roleVariantEvery: {
            fly_forward: 7,
        },
        flyLongAfter: 4.8,
        fastSpeed01: 0.82,
        startRoleOnMove: true,
        motionSync: {
            enabled: true,
            landRole: "land",
            takeoffRole: "takeoff",
            landContactAt: 0.58,
            startMotionAt: 0.42,
            syncTimeScaleMax: 1.22,
            landTimeScaleMax: 1.6,
            leadMargin: 0.08,
            landNowT: 0.12,
        },
        rules: {
            idle: { loop: true, fade: 0.32 },
            takeoff: { loop: false, oneShot: true, interrupt: true, fade: 0.28, retriggerCooldown: 0.55 },
            rise: { loop: true, fade: 0.28, retriggerCooldown: 0.55 },
            fly_impulse: { loop: true, fade: 0.25, retriggerCooldown: 0.42 },
            dive: { loop: true, fade: 0.25, retriggerCooldown: 0.55 },
            turn_left: { loop: true, fade: 0.22, retriggerCooldown: 0.35 },
            turn_right: { loop: true, fade: 0.22, retriggerCooldown: 0.35 },
            fly_forward: { loop: true, fade: 0.45 },
            fly_forward_fast: { loop: true, fade: 0.45 },
            fly_glide: { loop: true, fade: 0.55 },
            fly_long: { loop: true, fade: 0.6 },
            brake: { loop: true, fade: 0.45 },
            land: { loop: false, oneShot: true, fade: 0.32, retriggerCooldown: 0.9 },
        },
        roleMap: {
            idle: ["Bird|idle_C1", "Bird|idle_C2"],
            idle_alt: ["Bird|idle_A1", "Bird|idle_A2"],
            takeoff: ["Bird|fly_start_B", "Bird|fly_start_C"],
            fly_forward: ["Bird|fly_B1", "Bird|fly_B2"],
            fly_forward_fast: ["Bird|fly_B4"],
            fly_long: ["Bird|fly_B4"],
            fly_impulse: ["Bird|fly_B3", "Bird|fly_B4"],
            turn_left: ["Bird|fly_B_turn_L"],
            turn_right: ["Bird|fly_B_turn_R"],
            rise: ["Bird|fly_B3", "Bird|fly_B4"],
            dive: ["Bird|fly_B3"],
            brake: ["Bird|fly_B1"],
            land: ["Bird|fly_end_A", "Bird|fly_end_B"],
        },
    },
};
