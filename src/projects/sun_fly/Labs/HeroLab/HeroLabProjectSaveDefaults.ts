import type {
    ProjectSavePrepareContext,
    ProjectSaveSnapshot,
} from "@soulmine/tp-menu/settings/ProjectSaveCatalog";

import { getHeroLabAsset } from "./HeroLabConfig";

const HERO_LAB_CODE_DEFAULT_CHARACTER_IDS = ["bird", "whale"] as const;
const HERO_LAB_DEFAULT_SAVE_IDS = new Set(["00-default", "00-code-defaults"]);

/**
 * Физический 00-default хранит общую композицию лаборатории, а production
 * character defaults всегда берутся из CharacterProfile. Иначе старый snapshot
 * после Project Reset создаёт уже заполненные namespaces и более новый seed
 * закономерно не может примениться.
 */
export function prepareHeroLabProjectSaveSnapshot(
    snapshot: ProjectSaveSnapshot,
    context: ProjectSavePrepareContext,
) {
    const prepared = { ...snapshot };
    Object.keys(prepared).forEach((key) => {
        if (
            key.endsWith("__tweakpane_ui_state__")
            || key.endsWith("__tweakpane_pane_width__")
            || key.endsWith("__release_settings_revision__")
        ) {
            delete prepared[key];
        }
    });

    if (
        context.direction !== "load"
        || !context.saveId
        || !HERO_LAB_DEFAULT_SAVE_IDS.has(context.saveId)
    ) {
        return prepared;
    }

    HERO_LAB_CODE_DEFAULT_CHARACTER_IDS.forEach((id) => {
        const asset = getHeroLabAsset(id);
        const namespacePrefix = `character-${id}-`;
        // Default reset заменяет namespace персонажа целиком. Так старые
        // cross-character поля (например Bird material внутри Whale) не
        // переживают обновление профиля и не становятся скрытым fallback.
        Object.keys(prepared).forEach((key) => {
            if (key.startsWith(namespacePrefix)) delete prepared[key];
        });
        Object.entries(asset.configSeed ?? {}).forEach(([key, value]) => {
            if (value == null) return;
            prepared[`${namespacePrefix}${key}`] = JSON.stringify(value);
        });
    });
    return prepared;
}
