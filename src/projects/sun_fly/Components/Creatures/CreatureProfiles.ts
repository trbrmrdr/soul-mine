import { CreatureProfile } from "./CreatureProfile";
import { MoonJellyfishProfile, PurpleJellyfishProfile } from "./Jellyfish/JellyfishProfiles";

export const CreatureProfiles: Record<string, CreatureProfile> = {
    [PurpleJellyfishProfile.id]: PurpleJellyfishProfile,
    [MoonJellyfishProfile.id]: MoonJellyfishProfile,
};

export function getCreatureProfile(id: string) {
    return CreatureProfiles[id] ?? null;
}

export function getCreatureProfileByAssetName(assetName: string) {
    return Object.values(CreatureProfiles).find((profile) => profile.assetName === assetName) ?? null;
}
