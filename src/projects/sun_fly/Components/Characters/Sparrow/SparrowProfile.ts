import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const SparrowProfile: CharacterProfile = {
    id: "sparrow",
    label: "Eurasian Tree Sparrow",
    assetName: "sparrow",
    assetSrc: "assets/sun_fly/05- Eurasian.Tree.Sparrow/runtime/sparrow_runtime.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, 0, 0),
                rotation: new Vector3(0, 0.35, 0),
                scale: 0.95,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.45,
        idleVariantEvery: 7,
        roleVariantEvery: {
            fly_forward: 6,
        },
        flyLongAfter: 4.4,
        fastSpeed01: 0.78,
        rules: {
            idle: { loop: true},
            takeoff: { loop: true, oneShot: true, retriggerCooldown: 0.5 },
            fly_impulse: { loop: true, oneShot: true, retriggerCooldown: 0.45 },
            rise: { loop: true, oneShot: true, retriggerCooldown: 0.45 },
            dive: { loop: true, oneShot: true, retriggerCooldown: 0.45 },
            turn_left: { loop: true, oneShot: true, retriggerCooldown: 0.35 },
            turn_right: { loop: true, oneShot: true, retriggerCooldown: 0.35 },
            fly_forward: { loop: true},
            fly_long: { loop: true},
            land: { loop: true, oneShot: true},
        },
        roleMap: {
            idle: ["idle_A1", "idle_A2"],
            idle_alt: ["idle_A3", "idle_B1", "idle_B2", "idle_B3"],
            takeoff: ["fly_start_A", "fly_start_B"],
            fly_forward: ["fly_A1", "fly_A2"],
            fly_forward_fast: ["fly_A3"],
            fly_long: ["fly_A4"],
            fly_impulse: ["jump_1", "jump_2"],
            rise: ["jump_start", "fly_A3"],
            dive: ["jump_end", "fly_A4"],
            turn_left: ["fly_A2"],
            turn_right: ["fly_A3"],
            brake: ["fly_A1"],
            land: ["fly_end_A", "fly_end_B"],
        },
    },
};
