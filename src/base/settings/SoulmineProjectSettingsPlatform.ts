import Cookies from "js-cookie";

import SS from "../../helper/SS_localStorage";
import S from "../../helper/S_Cookies";
import ProjectSettingsManager, {
    clearProjectSaveSelectionSession,
} from "@soulmine/tp-menu/settings/ProjectSettingsManager";
import type {
    ProjectSettingsPlatform,
    StorageLike,
} from "@soulmine/tp-menu/settings/StoragePlatform";

const STORAGE_NAMESPACE_REGISTRY_KEY = "Soulmine-System-storage-namespaces";
const PROJECT_SAVE_SELECTION_SESSION_PREFIX = "__soulmine_project_save_selection__:";
const SITE_COOKIE_KEYS = ["name_ruun_proj"];

// Старые дочерние prefixes должны быть известны до первого запуска target-а,
// иначе короткий production namespace может захватить storage лаборатории.
const SOULMINE_STORAGE_NAMESPACES = [
    "Sun-Flay",
    "Sun-Flye",
    "Sun-Flye-HeroLab",
    "Sun-Flye-IntroLab",
    "Sun-Flye-SkyBoxLab",
    "Sun-Flye-SkyLayersLab",
    "Corn-Flight",
    "Corn-Flight-Lab",
    "CornFlight-Lab",
    "CornCorridor-Lab",
] as const;

function uniqueNamespaces(namespaces: readonly string[]) {
    return Array.from(new Set(
        namespaces
            .map((value) => String(value || "").trim())
            .filter(Boolean),
    ));
}

function resolveStorage(name: "localStorage" | "sessionStorage"): StorageLike | null {
    if (typeof window === "undefined") return null;
    try {
        return window[name];
    } catch (_) {
        return null;
    }
}

export function createSoulmineProjectSettingsPlatform(): ProjectSettingsPlatform {
    const local = resolveStorage("localStorage");
    return {
        localStorage: local,
        sessionStorage: resolveStorage("sessionStorage"),
        projectSaveSelectionSessionPrefix: PROJECT_SAVE_SELECTION_SESSION_PREFIX,
        namespaceRegistry: {
            read: () => {
                if (!local) return [];
                try {
                    const raw = local.getItem(STORAGE_NAMESPACE_REGISTRY_KEY);
                    const parsed = raw ? JSON.parse(raw) : [];
                    return Array.isArray(parsed) ? uniqueNamespaces(parsed) : [];
                } catch (_) {
                    return [];
                }
            },
            write: (namespaces) => {
                if (!local) return;
                local.setItem(
                    STORAGE_NAMESPACE_REGISTRY_KEY,
                    JSON.stringify(uniqueNamespaces(namespaces)),
                );
            },
        },
        confirm: (message) => typeof window !== "undefined" && window.confirm(message),
        alert: (message) => {
            if (typeof window !== "undefined") window.alert(message);
        },
        reload: () => {
            if (typeof window !== "undefined") window.location.reload();
        },
    };
}

let soulmineProjectSettingsPlatform: ProjectSettingsPlatform | null = null;

export function getSoulmineProjectSettingsPlatform() {
    soulmineProjectSettingsPlatform ??= createSoulmineProjectSettingsPlatform();
    return soulmineProjectSettingsPlatform;
}

export function getSoulmineKnownStorageNamespaces(extra: readonly string[] = []) {
    return uniqueNamespaces([...SOULMINE_STORAGE_NAMESPACES, ...extra]);
}

export function registerSoulmineProjectStorageNamespaces(namespaces: readonly string[]) {
    const platform = getSoulmineProjectSettingsPlatform();
    ProjectSettingsManager.registerNamespaces(platform, namespaces);
}

export function deleteSoulmineSiteData() {
    const platform = getSoulmineProjectSettingsPlatform();
    if (!platform.confirm(
        "Удалить сохранённые данные всех проектов Soulmine?\n\n" +
        "Да — удалить настройки проектов и лабораторий.\nНет — ничего не менять.",
    )) return false;

    try {
        const registered = platform.namespaceRegistry?.read() ?? [];
        getSoulmineKnownStorageNamespaces(registered).forEach((namespace) => {
            SS.clearLocalStorage(namespace);
            S.clear(namespace);
        });
        platform.localStorage?.removeItem(STORAGE_NAMESPACE_REGISTRY_KEY);
        clearProjectSaveSelectionSession(
            platform.sessionStorage,
            platform.projectSaveSelectionSessionPrefix,
        );
        SITE_COOKIE_KEYS.forEach((key) => Cookies.remove(key));
        ProjectSettingsManager.clearRuntimeState();
        platform.reload();
        return true;
    } catch (error) {
        console.error("[ProjectSettings] Не удалось удалить данные сайта.", error);
        platform.alert(
            "Не удалось удалить данные сайта.\n\n" +
            "Операция прервана, но полностью восстановить прежнее состояние не удалось. " +
            "Часть данных могла измениться.",
        );
        return false;
    }
}
