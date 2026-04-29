import { BirdHero } from "./Bird/BirdHero";
import { BirdProfile } from "./Bird/BirdProfile";
import { getCharacterProfile } from "./CharacterProfiles";
import { Hero } from "../Hero/Hero";
import { options } from "../../options";

export function createHeroByCharacter(id = options.getCharacterConfigId(BirdProfile.id)): Hero {
    const profile = getCharacterProfile(id);
    options.useCharacterConfig(profile.id, profile.configSeed ?? {});
    return new BirdHero(profile);
}
