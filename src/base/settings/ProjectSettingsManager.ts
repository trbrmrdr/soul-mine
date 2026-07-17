import Cookies from "js-cookie";

import SS from "../../helper/SS_localStorage";
import S from "../../helper/S_Cookies";
import {
    createPortableProjectSaveSnapshot,
    patchProjectSaveSnapshotTransaction,
    prepareProjectSaveSnapshot,
    PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY,
    PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY,
    ProjectSaveCatalog,
    ProjectSaveSnapshot,
    ProjectSaveSnapshotPrepare,
    ProjectSaveTransactionError,
    replaceProjectSaveSnapshotTransaction,
} from "./ProjectSaveCatalog";

const STORAGE_NAMESPACE_REGISTRY_KEY = "Soulmine-System-storage-namespaces";
const SELECTED_SAVE_SESSION_PREFIX = "__soulmine_project_save_selection__:";
const SITE_COOKIE_KEYS = ["name_ruun_proj"];

export type ProjectSaveSlotState = {
    saveId: string;
    hasLocalChanges: boolean;
};

export type ProjectSaveSlotStatesListener = (
    states: readonly ProjectSaveSlotState[],
) => void;

type ProjectSaveWorkingSlot = {
    snapshot: ProjectSaveSnapshot;
    hasLocalChanges: boolean;
};

type ProjectSaveWorkingSlotsFile = {
    version: 1;
    slots: Record<string, ProjectSaveWorkingSlot>;
};

const projectSaveSlotListeners = new Map<string, Set<ProjectSaveSlotStatesListener>>();
const projectSaveRuntimeDirtySlots = new Map<string, Set<string>>();
const projectSaveSlotStateCache = new Map<string, readonly ProjectSaveSlotState[]>();
const projectSaveDirtyVerificationTimers = new Map<string, ReturnType<typeof setTimeout>>();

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

function writeSelectedSaveId(namespace: string, saveId: string, persistLocal = true) {
    if (persistLocal && typeof localStorage !== "undefined") {
        try {
            localStorage.setItem(`${namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`, saveId);
        } catch (error) {
            console.warn("[ProjectSettings] Cannot persist active Project Save slot", error);
        }
    }
    if (typeof sessionStorage !== "undefined") {
        try {
            sessionStorage.setItem(selectedSaveSessionKey(namespace), saveId);
        } catch (_) {
            // Persistent service-state остаётся источником для следующего запуска;
            // sessionStorage — только быстрый кэш текущей вкладки.
        }
    }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value == null || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function workingSlotsStorageKey(namespace: string) {
    return `${namespace}-${PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY}`;
}

function snapshotsEqual(a: ProjectSaveSnapshot, b: ProjectSaveSnapshot) {
    const aKeys = Object.keys(a).sort();
    const bKeys = Object.keys(b).sort();
    return aKeys.length === bKeys.length
        && aKeys.every((key, index) => key === bKeys[index] && a[key] === b[key]);
}

function loadBundledProjectSaveSnapshot(
    host: ProjectSettingsHost,
    saveId: string,
) {
    const catalog = host.getSaveCatalog();
    const entry = catalog.entries.find((candidate) => candidate.id === saveId);
    if (!entry) throw new Error(`Unknown Project Save id: ${saveId}`);
    const raw = entry.load();
    return {
        entry,
        snapshot: raw == null
            ? null
            : prepareProjectSaveSnapshot(
                raw,
                host.prepareSnapshot,
                { direction: "load", saveId: entry.id },
                { requireBase: true },
            ),
    };
}

function readProjectSaveWorkingSlots(host: ProjectSettingsHost) {
    const slots = new Map<string, ProjectSaveWorkingSlot>();
    if (typeof localStorage === "undefined") return slots;
    const raw = localStorage.getItem(workingSlotsStorageKey(host.namespace));
    if (!raw) return slots;

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isPlainObject(parsed) || parsed.version !== 1 || !isPlainObject(parsed.slots)) {
            throw new Error("working slots root is invalid");
        }
        const physicalIds = new Set(host.getSaveCatalog().entries
            .filter((entry) => !entry.isVirtual)
            .map((entry) => entry.id));
        Object.keys(parsed.slots).forEach((saveId) => {
            if (!physicalIds.has(saveId)) return;
            const candidate = parsed.slots[saveId];
            if (!isPlainObject(candidate)) return;
            try {
                const snapshot = prepareProjectSaveSnapshot(
                    candidate.snapshot,
                    host.prepareSnapshot,
                    { direction: "load", saveId },
                    { requireBase: true },
                );
                slots.set(saveId, {
                    snapshot,
                    hasLocalChanges: candidate.hasLocalChanges === true,
                });
            } catch (error) {
                console.warn(`[ProjectSettings] Ignoring invalid working copy for ${saveId}`, error);
            }
        });
    } catch (error) {
        console.warn("[ProjectSettings] Cannot read Project Save working copies", error);
    }
    return slots;
}

function serializeProjectSaveWorkingSlots(slots: ReadonlyMap<string, ProjectSaveWorkingSlot>) {
    const orderedSlots: Record<string, ProjectSaveWorkingSlot> = Object.create(null);
    Array.from(slots.keys()).sort().forEach((saveId) => {
        const slot = slots.get(saveId);
        if (!slot) return;
        const orderedSnapshot: ProjectSaveSnapshot = Object.create(null);
        Object.keys(slot.snapshot).sort().forEach((key) => {
            orderedSnapshot[key] = slot.snapshot[key];
        });
        orderedSlots[saveId] = {
            snapshot: orderedSnapshot,
            hasLocalChanges: slot.hasLocalChanges,
        };
    });
    const file: ProjectSaveWorkingSlotsFile = {
        version: 1,
        slots: orderedSlots,
    };
    return JSON.stringify(file);
}

function emitProjectSaveSlotStates(
    host: ProjectSettingsHost,
    knownStates?: readonly ProjectSaveSlotState[],
) {
    const listeners = projectSaveSlotListeners.get(host.namespace);
    const states = knownStates ?? ProjectSettingsManager.getProjectSaveSlotStates(host);
    projectSaveSlotStateCache.set(host.namespace, states);
    if (!listeners?.size) return;
    listeners.forEach((listener) => {
        try {
            listener(states);
        } catch (error) {
            console.error("[ProjectSettings] Project Save slot listener failed", error);
        }
    });
}

function getRuntimeDirtySlots(namespace: string) {
    let slots = projectSaveRuntimeDirtySlots.get(namespace);
    if (!slots) {
        slots = new Set<string>();
        projectSaveRuntimeDirtySlots.set(namespace, slots);
    }
    return slots;
}

function clearRuntimeDirtySlot(namespace: string, saveId: string) {
    const slots = projectSaveRuntimeDirtySlots.get(namespace);
    slots?.delete(saveId);
    if (slots?.size === 0) projectSaveRuntimeDirtySlots.delete(namespace);
}

function cancelDirtyVerification(namespace: string) {
    const timer = projectSaveDirtyVerificationTimers.get(namespace);
    if (timer !== undefined) clearTimeout(timer);
    projectSaveDirtyVerificationTimers.delete(namespace);
}

function scheduleDirtyVerification(host: ProjectSettingsHost) {
    cancelDirtyVerification(host.namespace);
    const timer = setTimeout(() => {
        projectSaveDirtyVerificationTimers.delete(host.namespace);
        emitProjectSaveSlotStates(host);
    }, 120);
    // Unit-test/SSR Node processes must not be kept alive by a browser-only UI debounce.
    (timer as any)?.unref?.();
    projectSaveDirtyVerificationTimers.set(host.namespace, timer);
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
        const hasEntry = (saveId: string | null) => (
            saveId != null && catalog.entries.some((entry) => entry.id === saveId)
        );
        try {
            const persisted = typeof localStorage === "undefined"
                ? null
                : localStorage.getItem(`${host.namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`);
            if (hasEntry(persisted)) {
                writeSelectedSaveId(host.namespace, persisted as string, false);
                return persisted as string;
            }
        } catch (_) { /* Session migration fallback ниже. */ }
        try {
            const selected = typeof sessionStorage === "undefined"
                ? null
                : sessionStorage.getItem(selectedSaveSessionKey(host.namespace));
            if (hasEntry(selected)) return selected as string;
        } catch (_) { /* Default fallback ниже. */ }
        return catalog.defaultId;
    }

    static markProjectSaveApplied(host: ProjectSettingsHost, saveId: string) {
        writeSelectedSaveId(host.namespace, saveId);
        return saveId;
    }

    static getProjectSaveSnapshot(host: ProjectSettingsHost, saveId: string) {
        const bundled = loadBundledProjectSaveSnapshot(host, saveId);
        if (bundled.snapshot == null || bundled.entry.isVirtual) return bundled.snapshot;
        const local = readProjectSaveWorkingSlots(host).get(saveId);
        if (!local) return bundled.snapshot;
        return prepareProjectSaveSnapshot(
            { ...bundled.snapshot, ...local.snapshot },
            host.prepareSnapshot,
            { direction: "load", saveId },
            { requireBase: true },
        );
    }

    static captureAppliedProjectSaveWorkingCopy(
        host: ProjectSettingsHost,
        options: {
            snapshot?: ProjectSaveSnapshot;
            assumeClean?: boolean;
        } = {},
    ) {
        if (typeof localStorage === "undefined") return false;
        const saveId = this.getAppliedProjectSaveId(host);
        const bundled = loadBundledProjectSaveSnapshot(host, saveId);
        if (bundled.entry.isVirtual || bundled.snapshot == null) return false;

        const snapshot = prepareProjectSaveSnapshot(
            options.snapshot ?? this.getCurrentProjectSaveSnapshot(host),
            host.prepareSnapshot,
            { direction: "load", saveId },
            { requireBase: true },
        );
        const slots = readProjectSaveWorkingSlots(host);
        const previous = slots.get(saveId);
        const reference = previous?.snapshot ?? bundled.snapshot;
        slots.set(saveId, {
            snapshot,
            hasLocalChanges: options.assumeClean === true
                ? false
                : previous?.hasLocalChanges === true || !snapshotsEqual(snapshot, reference),
        });
        localStorage.setItem(
            workingSlotsStorageKey(host.namespace),
            serializeProjectSaveWorkingSlots(slots),
        );
        localStorage.setItem(`${host.namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`, saveId);
        cancelDirtyVerification(host.namespace);
        clearRuntimeDirtySlot(host.namespace, saveId);
        emitProjectSaveSlotStates(host);
        return true;
    }

    static notifyProjectSaveStorageMutation(host: ProjectSettingsHost) {
        // Сам active namespace уже записан BaseOptions.Set. Здесь нужен только
        // дешёвый UI-сигнал; полный snapshot синхронно фиксируется перед switch
        // и при следующей инициализации, чтобы slider input не сериализовал весь
        // каталог на каждом промежуточном change-event.
        const activeId = this.getAppliedProjectSaveId(host);
        getRuntimeDirtySlots(host.namespace).add(activeId);
        const cached = projectSaveSlotStateCache.get(host.namespace);
        if (!cached) return;
        emitProjectSaveSlotStates(host, cached.map((state) => (
            state.saveId === activeId && !state.hasLocalChanges
                ? { ...state, hasLocalChanges: true }
                : state
        )));
        if (projectSaveSlotListeners.get(host.namespace)?.size) {
            scheduleDirtyVerification(host);
        }
    }

    static getProjectSaveSlotStates(host: ProjectSettingsHost): readonly ProjectSaveSlotState[] {
        const catalog = host.getSaveCatalog();
        const slots = readProjectSaveWorkingSlots(host);
        const runtimeDirty = projectSaveRuntimeDirtySlots.get(host.namespace);
        const appliedId = this.getAppliedProjectSaveId(host);
        let activeChangedSinceCapture: boolean | null = null;
        try {
            const activeSlot = slots.get(appliedId);
            const baseline = activeSlot?.snapshot
                ?? loadBundledProjectSaveSnapshot(host, appliedId).snapshot;
            const current = this.getCurrentProjectSaveSnapshot(host);
            activeChangedSinceCapture = baseline != null
                && !snapshotsEqual(current, baseline);
            if (activeChangedSinceCapture) getRuntimeDirtySlots(host.namespace).add(appliedId);
            else clearRuntimeDirtySlot(host.namespace, appliedId);
        } catch (_) {
            // При временно недоступном storage оставляем последний runtime dirty signal.
        }
        return catalog.entries
            .filter((entry) => !entry.isVirtual)
            .map((entry) => {
                const slot = slots.get(entry.id);
                return {
                    saveId: entry.id,
                    hasLocalChanges: slot?.hasLocalChanges === true
                        || (entry.id === appliedId && activeChangedSinceCapture === true)
                        || (activeChangedSinceCapture == null && runtimeDirty?.has(entry.id) === true),
                };
            });
    }

    static subscribeProjectSaveSlotStates(
        host: ProjectSettingsHost,
        listener: ProjectSaveSlotStatesListener,
    ) {
        let listeners = projectSaveSlotListeners.get(host.namespace);
        if (!listeners) {
            listeners = new Set<ProjectSaveSlotStatesListener>();
            projectSaveSlotListeners.set(host.namespace, listeners);
        }
        listeners.add(listener);
        const states = this.getProjectSaveSlotStates(host);
        projectSaveSlotStateCache.set(host.namespace, states);
        listener(states);
        return () => {
            listeners?.delete(listener);
            if (listeners?.size === 0) {
                projectSaveSlotListeners.delete(host.namespace);
                cancelDirtyVerification(host.namespace);
            }
        };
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
        const slots = readProjectSaveWorkingSlots(host);
        const activeSaveId = saveId || this.getAppliedProjectSaveId(host);
        const activeEntry = host.getSaveCatalog().entries.find((entry) => (
            entry.id === activeSaveId && !entry.isVirtual
        ));
        if (activeEntry) {
            const previous = slots.get(activeSaveId);
            slots.set(activeSaveId, {
                snapshot,
                hasLocalChanges: saveId == null || previous?.hasLocalChanges === true,
            });
        }
        patchProjectSaveSnapshotTransaction({
            storage: localStorage,
            namespace: host.namespace,
            knownNamespaces: getKnownNamespaces(host),
            snapshot,
            releaseSettingsRevision: host.releaseSettingsRevision,
            serviceValues: activeEntry ? {
                [PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY]: serializeProjectSaveWorkingSlots(slots),
                ...(saveId ? { [PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY]: saveId } : {}),
            } : undefined,
        });
        if (saveId) writeSelectedSaveId(host.namespace, saveId, false);
        cancelDirtyVerification(host.namespace);
        clearRuntimeDirtySlot(host.namespace, activeSaveId);
        emitProjectSaveSlotStates(host);
        return true;
    }

    static restoreProjectDefaults(host: ProjectSettingsHost) {
        let catalog: ProjectSaveCatalog;
        try {
            catalog = host.getSaveCatalog();
        } catch (error) {
            reportFailure("Не удалось открыть каталог сохранений проекта.", error);
            return false;
        }
        return this.restoreDefaultProjectSave(host, catalog.defaultId);
    }

    private static restoreDefaultProjectSave(
        host: ProjectSettingsHost,
        saveId: string,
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

        if (!confirmAction(
            `Сбросить настройки проекта «${label}» к дефолту?\n\n` +
            `Будет загружено: ${entryLabel}.\nНет — оставить текущие настройки.`,
        )) return false;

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
            projectSaveRuntimeDirtySlots.clear();
            projectSaveSlotStateCache.clear();
            projectSaveDirtyVerificationTimers.forEach((timer) => clearTimeout(timer));
            projectSaveDirtyVerificationTimers.clear();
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
