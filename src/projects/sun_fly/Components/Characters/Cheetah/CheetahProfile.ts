import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const CheetahProfile: CharacterProfile = {
    id: "cheetah",
    label: "Cheetah",
    assetName: "cheetah",
    assetSrc: "assets/sun_fly/08- Cheetah/runtime/cheetah_runtime.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, -0.02, 0),
                rotation: new Vector3(0, 0, 0),
                scale: 0.32,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.7,
        defaultMinDuration: 0.85,
        idleVariantEvery: 7,
        roleVariantEvery: {
            fly_forward: 6,
        },
        flyLongAfter: 3.8,
        fastSpeed01: 0.68,
        rules: {
            idle: { loop: true, minDuration: 2.4 },
            takeoff: { loop: true, oneShot: true, minDuration: 1.4, retriggerCooldown: 0.7 },
            fly_forward: { loop: true, minDuration: 0.95 },
            fly_forward_fast: { loop: true, minDuration: 1.1 },
            fly_long: { loop: true, minDuration: 1.2 },
            turn_left: { loop: true, oneShot: true, minDuration: 0.9, retriggerCooldown: 0.45 },
            turn_right: { loop: true, oneShot: true, minDuration: 0.9, retriggerCooldown: 0.45 },
            brake: { loop: true, oneShot: true, minDuration: 1.2 },
            land: { loop: true, oneShot: true, minDuration: 1.2 },
        },
        roleMap: {
            idle: ["_idle1_cheetah", "_idle2_cheetah"],
            idle_alt: ["_idle3_cheetah", "_sit1_cheetah", "_sit2_cheetah"],
            takeoff: ["_run_start_cheetah", "_walk_start_cheetah"],
            fly_forward: ["_walk_cheetah", "_run1_cheetah"],
            fly_forward_fast: ["_run2_cheetah"],
            fly_long: ["_run1_cheetah", "_run2_cheetah"],
            fly_impulse: ["_run_start_cheetah", "_run2_cheetah"],
            rise: ["_run_start_cheetah"],
            dive: ["_run_end_cheetah"],
            turn_left: ["_run_turnL_start_cheetah", "_run_turnL_cheetah"],
            turn_right: ["_run_turnR_start_cheetah", "_run_turnR_cheetah"],
            brake: ["_walk_end_cheetah", "_run_end_cheetah"],
            land: ["_walk_end_cheetah", "_sit_start_cheetah"],
        },
    },
};
