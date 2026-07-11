import Cookies from "js-cookie";

import SS from "../../helper/SS_localStorage";
import S from "../../helper/S_Cookies";

const STORAGE_NAMESPACE_REGISTRY_KEY = "Soulmine-System-storage-namespaces";
const SITE_COOKIE_KEYS = ["name_ruun_proj"];
const LEGACY_STORAGE_NAMESPACES = [
    "Sun-Flay",
    "Sun-Flye-HeroLab",
    "Sun-Flye-IntroLab",
    "Sun-Flye-SkyBoxLab",
    "Sun-Flye-SkyLayersLab",
    "Corn-Flight",
    "Corn-Flight-Lab",
    "CornFlight-Lab",
];

export type ProjectSettingsDefaults = Record<string, any> | null;

export type ProjectSettingsHost = {
    label: string;
    namespaces: string[];
    loadBundledDefaults: () => ProjectSettingsDefaults;
};

function uniqueNamespaces(namespaces: string[]) {
    return Array.from(new Set(
        namespaces
            .map((value) => String(value || "").trim())
            .filter(Boolean),
    ));
}

function readRegisteredNamespaces() {
    if (typeof localStorage === "undefined") return [];
    try {
        const raw = localStorage.getItem(STORAGE_NAMESPACE_REGISTRY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? uniqueNamespaces(parsed) : [];
    } catch (_) {
        return [];
    }
}

function writeRegisteredNamespaces(namespaces: string[]) {
    if (typeof localStorage === "undefined") return;
    try {
        localStorage.setItem(
            STORAGE_NAMESPACE_REGISTRY_KEY,
            JSON.stringify(uniqueNamespaces(namespaces)),
        );
    } catch (error) {
        // Namespace registration is useful for site-wide cleanup, but must never
        // prevent the active project from starting when storage is unavailable.
        console.warn("[ProjectSettings] Cannot register storage namespace", error);
    }
}

function getNamespacePrefix(namespace: string) {
    return `${namespace}-`;
}

function snapshotLocalStorage(namespaces: string[]) {
    const snapshot = new Map<string, string>();
    if (typeof localStorage === "undefined") return snapshot;
    const prefixes = uniqueNamespaces(namespaces).map(getNamespacePrefix);
    for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !prefixes.some((prefix) => key.startsWith(prefix))) continue;
        const value = localStorage.getItem(key);
        if (value != null) snapshot.set(key, value);
    }
    return snapshot;
}

function restoreLocalStorageSnapshot(namespaces: string[], snapshot: Map<string, string>) {
    uniqueNamespaces(namespaces).forEach((namespace) => SS.clearLocalStorage(namespace));
    snapshot.forEach((value, key) => localStorage.setItem(key, value));
}

function confirmAction(message: string) {
    if (typeof window === "undefined") return false;
    return window.confirm(message);
}

function reloadActiveProject() {
    if (typeof window === "undefined") return;
    window.location.reload();
}

function reportFailure(title: string, error: unknown) {
    console.error(`[ProjectSettings] ${title}`, error);
    if (typeof window !== "undefined") {
        window.alert(`${title}\n\nНастройки не были изменены.`);
    }
}

export default class ProjectSettingsManager {
    static registerNamespaces(namespaces: string[]) {
        const next = uniqueNamespaces([
            ...readRegisteredNamespaces(),
            ...namespaces,
        ]);
        writeRegisteredNamespaces(next);
    }

    static restoreProjectDefaults(host: ProjectSettingsHost) {
        const label = host.label || "текущего проекта";
        if (!confirmAction(
            `Сбросить настройки проекта «${label}» к дефолту?\n\n` +
            "Да — восстановить штатные настройки.\nНет — оставить текущие настройки.",
        )) return false;

        let defaults: ProjectSettingsDefaults;
        try {
            // JSON/default module must be loaded and validated before current data is cleared.
            defaults = host.loadBundledDefaults();
        } catch (error) {
            reportFailure("Не удалось загрузить штатные настройки проекта.", error);
            return false;
        }

        const namespaces = uniqueNamespaces(host.namespaces);
        const snapshot = snapshotLocalStorage(namespaces);
        try {
            namespaces.forEach((namespace) => SS.clearLocalStorage(namespace));
            if (defaults && namespaces[0]) {
                SS.writeLocalStorage(defaults, namespaces[0]);
            }
            namespaces.forEach((namespace) => S.clear(namespace));
            reloadActiveProject();
            return true;
        } catch (error) {
            restoreLocalStorageSnapshot(namespaces, snapshot);
            reportFailure("Не удалось сбросить настройки проекта.", error);
            return false;
        }
    }

    static deleteProjectData(host: ProjectSettingsHost) {
        const label = host.label || "текущего проекта";
        if (!confirmAction(
            `Удалить все сохранённые данные проекта «${label}»?\n\n` +
            "Да — удалить данные проекта.\nНет — ничего не менять.",
        )) return false;

        try {
            uniqueNamespaces(host.namespaces).forEach((namespace) => {
                SS.clearLocalStorage(namespace);
                S.clear(namespace);
            });
            reloadActiveProject();
            return true;
        } catch (error) {
            reportFailure("Не удалось удалить данные проекта.", error);
            return false;
        }
    }

    static deleteSiteData() {
        if (!confirmAction(
            "Удалить сохранённые данные всех проектов Soulmine?\n\n" +
            "Да — удалить настройки проектов и лабораторий.\nНет — ничего не менять.",
        )) return false;

        try {
            uniqueNamespaces([
                ...LEGACY_STORAGE_NAMESPACES,
                ...readRegisteredNamespaces(),
            ]).forEach((namespace) => {
                SS.clearLocalStorage(namespace);
                S.clear(namespace);
            });
            localStorage.removeItem(STORAGE_NAMESPACE_REGISTRY_KEY);
            SITE_COOKIE_KEYS.forEach((key) => Cookies.remove(key));
            reloadActiveProject();
            return true;
        } catch (error) {
            reportFailure("Не удалось удалить данные сайта.", error);
            return false;
        }
    }
}
