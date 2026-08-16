import {
    createPortableProjectSaveSnapshot,
    patchProjectSaveSnapshotTransaction,
    prepareProjectSaveSnapshot,
    PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY,
    PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY,
    ProjectSaveCatalog,
    ProjectSaveSnapshot,
    ProjectSaveSnapshotPrepare,
    ProjectSaveSnapshotValidationPolicy,
    ProjectSaveTransactionError,
    replaceProjectSaveSnapshotTransaction,
} from "./ProjectSaveCatalog";
import type {
    ProjectSettingsPlatform,
    StorageLike,
} from "./StoragePlatform";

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

export type ProjectSettingsHost = {
    label: string;
    namespace: string;
    knownNamespaces: readonly string[];
    platform: ProjectSettingsPlatform;
    getSaveCatalog: () => ProjectSaveCatalog;
    prepareSnapshot?: ProjectSaveSnapshotPrepare | null;
    validationPolicy?: ProjectSaveSnapshotValidationPolicy | null;
    releaseSettingsRevision?: string | null;
};

function uniqueNamespaces(namespaces: readonly string[]) {
    return Array.from(new Set(
        namespaces
            .map((value) => String(value || "").trim())
            .filter(Boolean),
    ));
}

function readRegisteredNamespaces(platform: ProjectSettingsPlatform) {
    try {
        return uniqueNamespaces(platform.namespaceRegistry?.read() ?? []);
    } catch (_) {
        return [];
    }
}

function writeRegisteredNamespaces(
    platform: ProjectSettingsPlatform,
    namespaces: readonly string[],
) {
    try {
        platform.namespaceRegistry?.write(uniqueNamespaces(namespaces));
    } catch (error) {
        // Регистрация нужна для изоляции и общей очистки сайта, но запрет записи
        // в хранилище не должен останавливать запуск активного проекта.
        console.warn("[ProjectSettings] Cannot register storage namespace", error);
    }
}

function getKnownNamespaces(host: ProjectSettingsHost) {
    return uniqueNamespaces([
        ...host.knownNamespaces,
        ...readRegisteredNamespaces(host.platform),
        host.namespace,
    ]);
}

type ProjectSettingsFailureState = "unchanged" | "restored" | "uncertain";

function reportFailure(
    platform: ProjectSettingsPlatform,
    title: string,
    error: unknown,
    state: ProjectSettingsFailureState = "unchanged",
) {
    console.error(`[ProjectSettings] ${title}`, error);
    const detail = state === "restored"
        ? "Изменение отменено. Предыдущие настройки восстановлены."
        : state === "uncertain"
            ? "Операция прервана, но полностью восстановить прежнее состояние не удалось. Часть данных могла измениться."
            : "Настройки не были изменены.";
    platform.alert(`${title}\n\n${detail}`);
}

function transactionFailureState(error: unknown): ProjectSettingsFailureState {
    if (!(error instanceof ProjectSaveTransactionError)) return "unchanged";
    return error.rollbackStatus === "restored" ? "restored" : "uncertain";
}

function selectedSaveSessionKey(platform: ProjectSettingsPlatform, namespace: string) {
    return `${platform.projectSaveSelectionSessionPrefix}${namespace}`;
}

function writeSelectedSaveId(
    platform: ProjectSettingsPlatform,
    namespace: string,
    saveId: string,
    persistLocal = true,
) {
    if (persistLocal && platform.localStorage) {
        try {
            platform.localStorage.setItem(
                `${namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`,
                saveId,
            );
        } catch (error) {
            console.warn("[ProjectSettings] Cannot persist active Project Save slot", error);
        }
    }
    if (platform.sessionStorage) {
        try {
            platform.sessionStorage.setItem(selectedSaveSessionKey(platform, namespace), saveId);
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
                host.validationPolicy,
            ),
    };
}

function readProjectSaveWorkingSlots(host: ProjectSettingsHost) {
    const slots = new Map<string, ProjectSaveWorkingSlot>();
    const storage = host.platform.localStorage;
    if (!storage) return slots;
    const raw = storage.getItem(workingSlotsStorageKey(host.namespace));
    if (!raw) return slots;

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isPlainObject(parsed) || parsed.version !== 1 || !isPlainObject(parsed.slots)) {
            throw new Error("working slots root is invalid");
        }
        const parsedSlots = parsed.slots as Record<string, unknown>;
        const physicalIds = new Set(host.getSaveCatalog().entries
            .filter((entry) => !entry.isVirtual)
            .map((entry) => entry.id));
        Object.keys(parsedSlots).forEach((saveId) => {
            if (!physicalIds.has(saveId)) return;
            const candidate = parsedSlots[saveId];
            if (!isPlainObject(candidate)) return;
            try {
                const snapshot = prepareProjectSaveSnapshot(
                    candidate.snapshot,
                    host.prepareSnapshot,
                    { direction: "load", saveId },
                    host.validationPolicy,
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

export function clearProjectSaveSelectionSession(
    storage: Pick<StorageLike, "length" | "key" | "removeItem"> | null,
    selectionSessionPrefix: string,
) {
    if (!storage) return;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(selectionSessionPrefix)) keys.push(key);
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

export class ProjectSettingsManager {
    static registerNamespaces(
        platform: ProjectSettingsPlatform,
        namespaces: readonly string[],
    ) {
        const next = uniqueNamespaces([
            ...readRegisteredNamespaces(platform),
            ...namespaces,
        ]);
        writeRegisteredNamespaces(platform, next);
    }

    static getCurrentProjectSaveSnapshot(host: ProjectSettingsHost): ProjectSaveSnapshot {
        const storage = host.platform.localStorage;
        if (!storage) return Object.create(null);
        const current = createPortableProjectSaveSnapshot(
            storage,
            host.namespace,
            getKnownNamespaces(host),
        );
        return prepareProjectSaveSnapshot(
            current,
            host.prepareSnapshot,
            { direction: "export", saveId: null },
            host.validationPolicy,
        );
    }

    static prepareSnapshotForHost(
        host: ProjectSettingsHost,
        value: unknown,
        saveId: string | null,
    ) {
        return prepareProjectSaveSnapshot(
            value,
            host.prepareSnapshot,
            { direction: "load", saveId },
            host.validationPolicy,
        );
    }

    /** Parse + normalize + host-prepare без storage-мутации. */
    static prepareImportedProjectJson(
        host: ProjectSettingsHost,
        value: unknown,
    ) {
        let document: unknown = value;
        if (typeof value === "string") {
            const text = value.trim();
            if (!text) throw new Error("Project JSON is empty");
            try {
                document = JSON.parse(text);
            } catch (error) {
                throw new Error(`Project JSON contains invalid JSON: ${String(error)}`);
            }
        }
        return prepareProjectSaveSnapshot(
            document,
            host.prepareSnapshot,
            { direction: "load", saveId: null },
            host.validationPolicy,
        );
    }

    /**
     * Полный file/text Import: validation завершается до confirm и первой
     * storage-мутации, затем выполняется rollback-safe replace transaction.
     */
    static importProjectJson(host: ProjectSettingsHost, value: unknown): boolean {
        let snapshot: ProjectSaveSnapshot;
        try {
            snapshot = this.prepareImportedProjectJson(host, value);
        } catch (error) {
            reportFailure(host.platform, "Не удалось импортировать Project JSON.", error);
            return false;
        }

        if (!host.platform.confirm(
            `Импортировать Project JSON для «${host.label || "текущего проекта"}»?\n\n` +
            "Текущие настройки проекта будут заменены после полной проверки файла.",
        )) return false;

        const storage = host.platform.localStorage;
        if (!storage) {
            reportFailure(
                host.platform,
                "Не удалось импортировать Project JSON.",
                new Error("localStorage is unavailable"),
            );
            return false;
        }

        try {
            replaceProjectSaveSnapshotTransaction({
                storage,
                namespace: host.namespace,
                knownNamespaces: getKnownNamespaces(host),
                snapshot,
                releaseSettingsRevision: host.releaseSettingsRevision,
            });
            host.platform.reload();
            return true;
        } catch (error) {
            reportFailure(
                host.platform,
                "Не удалось импортировать Project JSON.",
                error,
                transactionFailureState(error),
            );
            return false;
        }
    }

    static getAppliedProjectSaveId(host: ProjectSettingsHost) {
        const catalog = host.getSaveCatalog();
        const hasEntry = (saveId: string | null) => (
            saveId != null && catalog.entries.some((entry) => entry.id === saveId)
        );
        try {
            const persisted = host.platform.localStorage?.getItem(
                `${host.namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`,
            ) ?? null;
            if (hasEntry(persisted)) {
                writeSelectedSaveId(host.platform, host.namespace, persisted as string, false);
                return persisted as string;
            }
        } catch (_) { /* Session migration fallback ниже. */ }
        try {
            const selected = host.platform.sessionStorage?.getItem(
                selectedSaveSessionKey(host.platform, host.namespace),
            ) ?? null;
            if (hasEntry(selected)) return selected as string;
        } catch (_) { /* Default fallback ниже. */ }
        return catalog.defaultId;
    }

    static markProjectSaveApplied(host: ProjectSettingsHost, saveId: string) {
        writeSelectedSaveId(host.platform, host.namespace, saveId);
        return saveId;
    }

    static getProjectSaveSnapshot(host: ProjectSettingsHost, saveId: string) {
        const bundled = loadBundledProjectSaveSnapshot(host, saveId);
        if (bundled.snapshot == null || bundled.entry.isVirtual) return bundled.snapshot;
        const local = readProjectSaveWorkingSlots(host).get(saveId);
        if (!local) return bundled.snapshot;
        // A working copy is already a complete portable snapshot captured from
        // the live project. Returning it as one unit prevents removed owners or
        // keys from being resurrected from the bundled file.
        return prepareProjectSaveSnapshot(
            local.snapshot,
            host.prepareSnapshot,
            { direction: "load", saveId },
            host.validationPolicy,
        );
    }

    static captureAppliedProjectSaveWorkingCopy(
        host: ProjectSettingsHost,
        options: {
            snapshot?: ProjectSaveSnapshot;
            assumeClean?: boolean;
        } = {},
    ) {
        const storage = host.platform.localStorage;
        if (!storage) return false;
        const saveId = this.getAppliedProjectSaveId(host);
        const bundled = loadBundledProjectSaveSnapshot(host, saveId);
        if (bundled.entry.isVirtual || bundled.snapshot == null) return false;

        const snapshot = prepareProjectSaveSnapshot(
            options.snapshot ?? this.getCurrentProjectSaveSnapshot(host),
            host.prepareSnapshot,
            { direction: "load", saveId },
            host.validationPolicy,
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
        storage.setItem(
            workingSlotsStorageKey(host.namespace),
            serializeProjectSaveWorkingSlots(slots),
        );
        storage.setItem(`${host.namespace}-${PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY}`, saveId);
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

    /**
     * Повторно читает и публикует slot-проекцию после host-owned storage-мутации.
     * В отличие от notifyProjectSaveStorageMutation этот путь не создаёт dirty-сигнал
     * и не перезаписывает project config или working slots.
     */
    static refreshProjectSaveSlotStates(host: ProjectSettingsHost) {
        emitProjectSaveSlotStates(host);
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
        const storage = host.platform.localStorage;
        if (!storage) {
            throw new Error("localStorage is unavailable");
        }
        const snapshot = prepareProjectSaveSnapshot(
            value,
            host.prepareSnapshot,
            { direction: "load", saveId },
            host.validationPolicy,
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
            storage,
            namespace: host.namespace,
            knownNamespaces: getKnownNamespaces(host),
            snapshot,
            releaseSettingsRevision: host.releaseSettingsRevision,
            serviceValues: activeEntry ? {
                [PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY]: serializeProjectSaveWorkingSlots(slots),
                ...(saveId ? { [PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY]: saveId } : {}),
            } : undefined,
        });
        if (saveId) writeSelectedSaveId(host.platform, host.namespace, saveId, false);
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
            reportFailure(host.platform, "Не удалось открыть каталог сохранений проекта.", error);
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
                    host.validationPolicy,
                );
        } catch (error) {
            reportFailure(host.platform, "Не удалось загрузить выбранное сохранение проекта.", error);
            return false;
        }

        if (!host.platform.confirm(
            `Сбросить настройки проекта «${label}» к дефолту?\n\n` +
            `Будет загружено: ${entryLabel}.\nНет — оставить текущие настройки.`,
        )) return false;

        const storage = host.platform.localStorage;
        if (!storage) return false;
        try {
            replaceProjectSaveSnapshotTransaction({
                storage,
                namespace: host.namespace,
                knownNamespaces: getKnownNamespaces(host),
                snapshot,
                releaseSettingsRevision: host.releaseSettingsRevision,
            });
            writeSelectedSaveId(host.platform, host.namespace, saveId);
            host.platform.reload();
            return true;
        } catch (error) {
            reportFailure(
                host.platform,
                "Не удалось применить сохранение проекта.",
                error,
                transactionFailureState(error),
            );
            return false;
        }
    }

    /** Сбрасывает только package-owned ephemeral caches/listeners. */
    static clearRuntimeState() {
        projectSaveSlotListeners.clear();
        projectSaveRuntimeDirtySlots.clear();
        projectSaveSlotStateCache.clear();
        projectSaveDirtyVerificationTimers.forEach((timer) => clearTimeout(timer));
        projectSaveDirtyVerificationTimers.clear();
    }
}

export default ProjectSettingsManager;
