import { BirdProfile } from "./Bird/BirdProfile";
import { CheetahProfile } from "./Cheetah/CheetahProfile";
import { PlatypusProfile } from "./Platypus/PlatypusProfile";
import { SparrowProfile } from "./Sparrow/SparrowProfile";
import { WhaleProfile } from "./Whale/WhaleProfile";
import { CharacterProfile } from "./CharacterProfile";

export const CharacterProfiles: Record<string, CharacterProfile> = {
    [BirdProfile.id]: BirdProfile,
    [WhaleProfile.id]: WhaleProfile,
    [SparrowProfile.id]: SparrowProfile,
    [PlatypusProfile.id]: PlatypusProfile,
    [CheetahProfile.id]: CheetahProfile,
};

export function getCharacterProfile(id = BirdProfile.id) {
    return CharacterProfiles[id] ?? BirdProfile;
}
