import { CharacterProfile } from "../../Components/Characters/CharacterProfile";
import {
    IntroMountSourceMode,
} from "./IntroLabConfig";
import {
    IntroHeroMountConfig,
    normalizeIntroHeroMount,
} from "./IntroCharacterPose";

type RawSaveMap = Record<string, unknown>;

export type IntroCharacterMountResolveResult = {
    mount: IntroHeroMountConfig;
    source: string;
};

function safeParseMaybe(value: unknown): unknown {
    let current = value;
    for (let i = 0; i < 2; i++) {
        if (typeof current !== "string") return current;
        const trimmed = current.trim();
        if (!trimmed) return null;
        try {
            current = JSON.parse(trimmed);
        } catch (_) {
            return current;
        }
    }
    return current;
}

function getRawLastSave(): RawSaveMap {
    try {
        return require("../../saves/last.json") as RawSaveMap;
    } catch (_) {
        return {};
    }
}

function readLocalStorageJson(key: string) {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (raw == null) return null;
    return safeParseMaybe(raw);
}

function readRawSaveJson(key: string) {
    const raw = getRawLastSave()[key];
    if (raw == null) return null;
    return safeParseMaybe(raw);
}

function hasMount(value: any) {
    const mount = value?.mount ?? value;
    return !!mount && typeof mount === "object" && (
        mount.position != null
        || mount.rotation != null
        || mount.scale != null
    );
}

function fromCandidate(value: unknown, source: string): IntroCharacterMountResolveResult | null {
    if (!hasMount(value)) return null;
    return {
        mount: normalizeIntroHeroMount(value),
        source,
    };
}

export function resolveIntroCharacterMount(
    characterId: string,
    profile: CharacterProfile,
    mode: IntroMountSourceMode = "auto",
): IntroCharacterMountResolveResult {
    const safeId = String(characterId || "bird").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "bird";
    const candidateMap: Record<Exclude<IntroMountSourceMode, "auto">, [string, unknown]> = {
        localStorageCharacter: [
            `localStorage:Sun-Flay-character-${safeId}-hero_confModel`,
            readLocalStorageJson(`Sun-Flay-character-${safeId}-hero_confModel`),
        ],
        localStorageGlobal: [
            "localStorage:Sun-Flay-hero_confModel",
            readLocalStorageJson("Sun-Flay-hero_confModel"),
        ],
        lastJsonCharacter: [
            `saves:last.character-${safeId}-hero_confModel`,
            readRawSaveJson(`character-${safeId}-hero_confModel`),
        ],
        lastJsonGlobal: [
            "saves:last.hero_confModel",
            readRawSaveJson("hero_confModel"),
        ],
        profile: [
            "profile.configSeed.hero_confModel",
            (profile.configSeed as any)?.hero_confModel,
        ],
        fallback: [
            "fallback",
            { mount: normalizeIntroHeroMount(null) },
        ],
    };

    if (mode !== "auto") {
        const selected = candidateMap[mode];
        const resolved = fromCandidate(selected[1], selected[0]);
        if (resolved) return resolved;
    }

    const candidates: Array<[string, unknown]> = [
        candidateMap.localStorageCharacter,
        candidateMap.localStorageGlobal,
        candidateMap.lastJsonCharacter,
        candidateMap.lastJsonGlobal,
        candidateMap.profile,
    ];

    for (let i = 0; i < candidates.length; i++) {
        const resolved = fromCandidate(candidates[i][1], candidates[i][0]);
        if (resolved) return resolved;
    }

    return {
        mount: normalizeIntroHeroMount(null),
        source: "fallback",
    };
}
