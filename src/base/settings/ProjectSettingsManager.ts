import Cookies from "js-cookie";

import SS from "../../helper/SS_localStorage";
import S from "../../helper/S_Cookies";
import {
    createPortableProjectSaveSnapshot,
    prepareProjectSaveSnapshot,
    ProjectSaveCatalog,
    ProjectSaveSnapshot,
    ProjectSaveSnapshotPrepare,
    ProjectSaveTransactionError,
    replaceProjectSaveSnapshotTransaction,
} from "./ProjectSaveCatalog";

const STORAGE_NAMESPACE_REGISTRY_KEY = "Soulmine-System-storage-namespaces";
const SELECTED_SAVE_SESSION_PREFIX = "__soulmine_project_save_selection__:";
const SITE_COOKIE_KEYS = ["name_ruun_proj"];

// Этот список защищает старые дочерние префиксы ещё до того, как цель открылась
// и зарегистрировала своё пространство имён в текущем сеансе браузера.
const KNOWN_STORAGE_NAMESPACES = [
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
];

export type ProjectSettingsHost = {
    label: string;
    namespace: string;
    namespaces: string[];
    getSaveCatalog: () => ProjectSaveCatalog;
    prepareSnapshot?: ProjectSaveSnapshotPrepare | null;
    releaseSettingsRevision?: string | null;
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
        // Регистрация нужна для изоляции и общей очистки сайта, но запрет записи
        // в хранилище не должен останавливать запуск активного проекта.
        console.warn("[ProjectSettings] Cannot register storage namespace", error);
    }
}

function getKnownNamespaces(host?: ProjectSettingsHost) {
    return uniqueNamespaces([
        ...KNOWN_STORAGE_NAMESPACES,
        ...readRegisteredNamespaces(),
        ...(host?.namespaces ?? []),
        host?.namespace ?? "",
    ]);
}

function confirmAction(message: string) {
    if (typeof window === "undefined") return false;
    return window.confirm(message);
}

function reloadActiveProject() {
    if (typeof window === "undefined") return;
    window.location.reload();
}

type ProjectSettingsFailureState = "unchanged" | "restored" | "uncertain";

function reportFailure(
    title: string,
    error: unknown,
    state: ProjectSettingsFailureState = "unchanged",
) {
    console.error(`[ProjectSettings] ${title}`, error);
    if (typeof window !== "undefined") {
        const detail = state === "restored"
            ? "Изменение отменено. Предыдущие настройки восстановлены."
            : state === "uncertain"
                ? "Операция прервана, но полностью восстановить прежнее состояние не удалось. Часть данных могла измениться."
                : "Настройки не были изменены.";
        window.alert(`${title}\n\n${detail}`);
    }
}

function transactionFailureState(error: unknown): ProjectSettingsFailureState {
    if (!(error instanceof ProjectSaveTransactionError)) return "unchanged";
    return error.rollbackStatus === "restored" ? "restored" : "uncertain";
}

function selectedSaveSessionKey(namespace: string) {
    return `${SELECTED_SAVE_SESSION_PREFIX}${namespace}`;
}

function writeSelectedSaveId(namespace: string, saveId: string) {
    if (typeof sessionStorage === "undefined") return;
    try {
        sessionStorage.setItem(selectedSaveSessionKey(namespace), saveId);
    } catch (_) {
        // Выбор нужен только интерфейсу: заблокированный sessionStorage не должен
        // откатывать уже записанный снимок проекта.
    }
}

type ProjectSaveSelectionStorage = {
    readonly length: number;
    key(index: number): string | null;
    removeItem(key: string): void;
};

export function clearProjectSaveSelectionSession(
    storage: ProjectSaveSelectionStorage | null = typeof sessionStorage === "undefined"
        ? null
        : sessionStorage,
) {
    if (!storage) return;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(SELECTED_SAVE_SESSION_PREFIX)) keys.push(key);
    }
    let firstError: unknown = null;
    keys.forEach((key) => {
        try {
            storage.removeItem(key);
        } catch (error) {
            if (firstError == null) firstError = error;
        }
    });
    if (firstError != null) throw firstError;
}

export default class ProjectSettingsManager {
    static registerNamespaces(namespaces: string[]) {
        const next = uniqueNamespaces([
            ...readRegisteredNamespaces(),
            ...namespaces,
        ]);
        writeRegisteredNamespaces(next);
    }

    static getCurrentProjectSaveSnapshot(host: ProjectSettingsHost): ProjectSaveSnapshot {
        if (typeof localStorage === "undefined") return Object.create(null);
        const current = createPortableProjectSaveSnapshot(
            localStorage,
            host.namespace,
            getKnownNamespaces(host),
        );
        return prepareProjectSaveSnapshot(
            current,
            host.prepareSnapshot,
            { direction: "export", saveId: null },
        );
    }

    static prepareSnapshotForHost(
        host: ProjectSettingsHost,
        value: unknown,
        saveId: string | null,
        requireBase = false,
    ) {
        return prepareProjectSaveSnapshot(
            value,
            host.prepareSnapshot,
            { direction: "load", saveId },
            { requireBase },
        );
    }

    static getAppliedProjectSaveId(host: ProjectSettingsHost) {
        const catalog = host.getSaveCatalog();
        if (typeof sessionStorage === "undefined") return catalog.defaultId;
        try {
            const selected = sessionStorage.getItem(selectedSaveSessionKey(host.namespace));
            return catalog.entries.some((entry) => entry.id === selected)
                ? selected as string
                : catalog.defaultId;
        } catch (_) {
            return catalog.defaultId;
        }
    }

    static markProjectSaveApplied(host: ProjectSettingsHost, saveId: string) {
        writeSelectedSaveId(host.namespace, saveId);
        return saveId;
    }

    static getProjectSaveSnapshot(host: ProjectSettingsHost, saveId: string) {
        const catalog = host.getSaveCatalog();
        const entry = catalog.entries.find((candidate) => candidate.id === saveId);
        if (!entry) throw new Error(`Unknown Project Save id: ${saveId}`);
        const raw = entry.load();
        return raw == null
            ? null
            : prepareProjectSaveSnapshot(
                raw,
                host.prepareSnapshot,
                { direction: "load", saveId: entry.id },
                { requireBase: true },
            );
    }

    /**
     * Финальный commit уже применённого live-варианта. В отличие от обычного
     * Load этот путь не показывает confirm и не перезагружает страницу.
     */
    static commitLiveProjectSave(
        host: ProjectSettingsHost,
        saveId: string | null,
        value: ProjectSaveSnapshot,
    ) {
        if (typeof localStorage === "undefined") {
            throw new Error("localStorage is unavailable");
        }
        const snapshot = prepareProjectSaveSnapshot(
            value,
            host.prepareSnapshot,
            { direction: "load", saveId },
            { requireBase: true },
        );
        replaceProjectSaveSnapshotTransaction({
            storage: localStorage,
            namespace: host.namespace,
            knownNamespaces: getKnownNamespaces(host),
            snapshot,
            releaseSettingsRevision: host.releaseSettingsRevision,
        });
        if (saveId) writeSelectedSaveId(host.namespace, saveId);
        return true;
    }

    static loadProjectSave(host: ProjectSettingsHost, saveId: string) {
        return this.applyProjectSave(host, saveId, false);
    }

    static restoreProjectDefaults(host: ProjectSettingsHost) {
        let catalog: ProjectSaveCatalog;
        try {
            catalog = host.getSaveCatalog();
        } catch (error) {
            reportFailure("Не удалось открыть каталог сохранений проекта.", error);
            return false;
        }
        return this.applyProjectSave(host, catalog.defaultId, true);
    }

    private static applyProjectSave(
        host: ProjectSettingsHost,
        saveId: string,
        restoringDefault: boolean,
    ) {
        const label = host.label || "текущего проекта";
        let catalog: ProjectSaveCatalog;
        let snapshot: ProjectSaveSnapshot | null;
        let entryLabel: string;
        try {
            catalog = host.getSaveCatalog();
            const entry = catalog.entries.find((candidate) => candidate.id === saveId);
            if (!entry) throw new Error(`Unknown Project Save id: ${saveId}`);
            entryLabel = entry.label;
            const raw = entry.load();
            snapshot = raw == null
                ? null
                : prepareProjectSaveSnapshot(
                    raw,
                    host.prepareSnapshot,
                    { direction: "load", saveId: entry.id },
                    { requireBase: true },
                );
        } catch (error) {
            reportFailure("Не удалось загрузить выбранное сохранение проекта.", error);
            return false;
        }

        const prompt = restoringDefault
            ? `Сбросить настройки проекта «${label}» к дефолту?\n\n` +
                `Будет загружено: ${entryLabel}.\nНет — оставить текущие настройки.`
            : `Загрузить сохранение «${entryLabel}» для проекта «${label}»?\n\n` +
                "Текущие настройки проекта будут заменены, затем страница перезагрузится.";
        if (!confirmAction(prompt)) return false;

        if (typeof localStorage === "undefined") return false;
        try {
            replaceProjectSaveSnapshotTransaction({
                storage: localStorage,
                namespace: host.namespace,
                knownNamespaces: getKnownNamespaces(host),
                snapshot,
                releaseSettingsRevision: host.releaseSettingsRevision,
            });
            writeSelectedSaveId(host.namespace, saveId);
            reloadActiveProject();
            return true;
        } catch (error) {
            reportFailure(
                "Не удалось применить сохранение проекта.",
                error,
                transactionFailureState(error),
            );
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
                ...KNOWN_STORAGE_NAMESPACES,
                ...readRegisteredNamespaces(),
            ]).forEach((namespace) => {
                SS.clearLocalStorage(namespace);
                S.clear(namespace);
            });
            localStorage.removeItem(STORAGE_NAMESPACE_REGISTRY_KEY);
            clearProjectSaveSelectionSession();
            SITE_COOKIE_KEYS.forEach((key) => Cookies.remove(key));
            reloadActiveProject();
            return true;
        } catch (error) {
            reportFailure("Не удалось удалить данные сайта.", error, "uncertain");
            return false;
        }
    }
}
