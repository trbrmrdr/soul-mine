import type { StorageLike } from "./StoragePlatform";

export type ProjectSaveSnapshot = Record<string, string>;

/** Служебная локальная карта рабочих копий физических Project Save. */
export const PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY = "__project_save_working_slots_v1__";
/** Persisted active slot; sessionStorage remains only a same-tab fast cache. */
export const PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY = "__project_save_active_slot_v1__";

export type ProjectSavePrepareContext = {
    direction: "load" | "export";
    saveId: string | null;
};

export type ProjectSaveSnapshotPrepare = (
    snapshot: ProjectSaveSnapshot,
    context: ProjectSavePrepareContext,
) => ProjectSaveSnapshot;

export type ProjectSaveRequiredKeyValueType = "raw" | "json" | "json-object";

/**
 * Host-owned validation rule for a canonical Project Save key.
 *
 * The package deliberately does not know concrete keys such as `base` or
 * `config`: every application declares its own required schema boundary.
 */
export type ProjectSaveRequiredKeyRule = {
    key: string;
    label?: string;
    valueType?: ProjectSaveRequiredKeyValueType;
};

export type ProjectSaveSnapshotValidationPolicy = {
    requiredKeys?: readonly ProjectSaveRequiredKeyRule[];
    validate?: (snapshot: Readonly<ProjectSaveSnapshot>) => void;
};

export type WebpackProjectSaveContext = {
    (path: string): unknown;
    keys(): string[];
};

export type ProjectSaveEntry = {
    id: string;
    fileName: string | null;
    label: string;
    isDefault: boolean;
    isVirtual: boolean;
    load: () => unknown | null;
};

export type ProjectSaveCatalog = {
    directoryPath: string;
    entries: ProjectSaveEntry[];
    defaultId: string;
};

export type ProjectSaveCatalogOptions = {
    context: WebpackProjectSaveContext;
    directoryPath: string;
    defaultFile?: string;
    virtualDefaultId?: string;
    virtualDefaultLabel?: string;
};

/** @deprecated Используйте общий StorageLike. */
export type ProjectSaveStorage = StorageLike;

export type ProjectSaveStorageTransaction = {
    before: Map<string, string>;
    writtenKeys: string[];
};

export type ProjectSaveRollbackStatus = "restored" | "failed";

export class ProjectSaveTransactionError extends Error {
    readonly rollbackStatus: ProjectSaveRollbackStatus;
    readonly operationError: unknown;
    readonly rollbackError: unknown | null;

    constructor(
        operationError: unknown,
        rollbackStatus: ProjectSaveRollbackStatus,
        rollbackError: unknown | null = null,
    ) {
        const operationMessage = operationError instanceof Error
            ? operationError.message
            : String(operationError);
        const rollbackMessage = rollbackError instanceof Error
            ? rollbackError.message
            : String(rollbackError ?? "");
        super(rollbackStatus === "restored"
            ? `Project Save transaction failed; previous state restored: ${operationMessage}`
            : `Project Save transaction and rollback failed: ${operationMessage}; ${rollbackMessage}`);
        this.name = "ProjectSaveTransactionError";
        this.rollbackStatus = rollbackStatus;
        this.operationError = operationError;
        this.rollbackError = rollbackError;
    }
}

const JSON_FILE_PATTERN = /\.json$/i;
const DEFAULT_FILE_PATTERN = /^(?:00[-_. ]*)?default(?:[-_. ].*)?\.json$/i;
const FORBIDDEN_RELATIVE_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const SERVICE_KEY_SUFFIXES = [
    "__release_settings_revision__",
    "__tweakpane_ui_state__",
    "__tweakpane_pane_width__",
    PROJECT_SAVE_WORKING_SLOTS_STORAGE_KEY,
    PROJECT_SAVE_ACTIVE_SLOT_STORAGE_KEY,
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value == null || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

function normalizeContextPath(path: string) {
    return `./${String(path || "").replace(/^\.\//, "")}`;
}

function fileNameFromContextPath(path: string) {
    const normalized = String(path || "").replace(/^\.\//, "");
    return normalized.includes("/") ? normalized.slice(normalized.lastIndexOf("/") + 1) : normalized;
}

function naturalCompare(a: string, b: string) {
    return a.localeCompare(b, undefined, {
        numeric: true,
        sensitivity: "base",
    });
}

function labelFromFileName(fileName: string) {
    return fileName
        .replace(JSON_FILE_PATTERN, "")
        .replace(/[_-]+/g, " ")
        .trim() || fileName;
}

function shortcutInitialsFromEntry(entry: ProjectSaveEntry) {
    const source = String(entry.fileName || entry.id || "")
        .replace(JSON_FILE_PATTERN, "")
        .replace(/^\d+(?:[\s._-]+|$)/, "")
        .trim();
    const words = source.split(/[\s._-]+/).filter(Boolean);
    if (!words.length) return "SV";

    const initials = words.length > 1
        ? words.slice(0, 2).map((word) => Array.from(word)[0] || "").join("")
        : Array.from(words[0]).slice(0, 2).join("");
    return Array.from(initials.toLocaleUpperCase()).slice(0, 2).join("") || "SV";
}

/** Компактная подпись физического save в общем header; virtual default кнопки не получает. */
export function getProjectSaveShortcutLabel(
    entry: ProjectSaveEntry,
    catalogIndex: number,
): string | null {
    if (entry.isVirtual) return null;
    if (Number.isInteger(catalogIndex) && catalogIndex >= 0 && catalogIndex < 99) {
        return String(catalogIndex + 1).padStart(2, "0");
    }
    return shortcutInitialsFromEntry(entry);
}

/** Имя нового файла, которое natural-sort добавляет после существующих вариантов. */
export function getNextProjectSaveFileName(
    catalog: ProjectSaveCatalog | null | undefined,
) {
    const physicalEntries = catalog?.entries.filter((entry) => !entry.isVirtual) ?? [];
    if (!physicalEntries.length) return "00-default.json";

    const usedNames = new Set(physicalEntries
        .map((entry) => String(entry.fileName || "").toLocaleLowerCase())
        .filter(Boolean));
    const nonDefaultEntries = physicalEntries.filter((entry) => !entry.isDefault);
    const lastEntry = nonDefaultEntries[nonDefaultEntries.length - 1];
    const lastStem = String(lastEntry?.fileName || lastEntry?.id || "variant")
        .replace(JSON_FILE_PATTERN, "")
        .trim() || "variant";
    const versionMatch = /^(.*)\.v(\d+)$/i.exec(lastStem);
    const baseStem = versionMatch?.[1]?.trim() || (versionMatch ? "variant" : lastStem);
    let ordinal = Math.max(
        2,
        physicalEntries.length + 1,
        versionMatch ? Number(versionMatch[2]) + 1 : 0,
    );

    let fileName = "";
    do {
        fileName = `${baseStem}.v${String(ordinal).padStart(2, "0")}.json`;
        ordinal += 1;
    } while (usedNames.has(fileName.toLocaleLowerCase()));
    return fileName;
}

function unwrapModule(value: unknown) {
    if (
        isPlainObject(value)
        && Object.prototype.hasOwnProperty.call(value, "default")
        && Object.keys(value).every((key) => key === "default" || key === "__esModule")
    ) {
        return value.default;
    }
    return value;
}

export function createProjectSaveCatalog(options: ProjectSaveCatalogOptions): ProjectSaveCatalog {
    const directoryPath = String(options.directoryPath || "").trim();
    if (!directoryPath) throw new Error("Project Save directoryPath is required");

    const paths = options.context.keys()
        .filter((path) => JSON_FILE_PATTERN.test(fileNameFromContextPath(path)))
        .sort((a, b) => naturalCompare(fileNameFromContextPath(a), fileNameFromContextPath(b)));

    if (!paths.length) {
        const id = String(options.virtualDefaultId || "00-code-defaults");
        return {
            directoryPath,
            defaultId: id,
            entries: [{
                id,
                fileName: null,
                label: options.virtualDefaultLabel || "00 · Code defaults",
                isDefault: true,
                isVirtual: true,
                load: () => null,
            }],
        };
    }

    const explicitDefault = options.defaultFile
        ? normalizeContextPath(options.defaultFile)
        : null;
    const inferredDefaults = paths.filter((path) => DEFAULT_FILE_PATTERN.test(fileNameFromContextPath(path)));
    const defaultPath = explicitDefault ?? (inferredDefaults.length === 1 ? inferredDefaults[0] : null);
    if (!defaultPath || !paths.includes(defaultPath)) {
        throw new Error(
            explicitDefault
                ? `Project Save default file is not present in ${directoryPath}: ${options.defaultFile}`
                : `Project Save catalog ${directoryPath} must contain one 00-default/default JSON or declare defaultFile`,
        );
    }
    if (!explicitDefault && inferredDefaults.length !== 1) {
        throw new Error(`Project Save catalog ${directoryPath} has ambiguous default files`);
    }

    const ids = new Set<string>();
    const entries = paths.map((path, index): ProjectSaveEntry => {
        const fileName = fileNameFromContextPath(path);
        const id = fileName.replace(JSON_FILE_PATTERN, "");
        const normalizedId = id.toLocaleLowerCase();
        if (ids.has(normalizedId)) {
            throw new Error(`Duplicate Project Save id in ${directoryPath}: ${id}`);
        }
        ids.add(normalizedId);
        const isDefault = path === defaultPath;
        const ordinal = isDefault ? "00" : String(index + 1).padStart(2, "0");
        return {
            id,
            fileName,
            label: `${ordinal} · ${labelFromFileName(fileName)}${isDefault ? " · Default" : ""}`,
            isDefault,
            isVirtual: false,
            load: () => unwrapModule(options.context(path)),
        };
    });

    const defaultEntry = entries.find((entry) => entry.isDefault);
    if (!defaultEntry) throw new Error(`Project Save catalog ${directoryPath} has no default entry`);
    entries.sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return naturalCompare(a.fileName || a.id, b.fileName || b.id);
    });

    return {
        directoryPath,
        entries,
        defaultId: defaultEntry.id,
    };
}

export function isProjectSaveServiceKey(relativeKey: string) {
    return SERVICE_KEY_SUFFIXES.some((suffix) => (
        relativeKey === suffix || relativeKey.endsWith(`-${suffix}`)
    ));
}

function serializeSnapshotValue(value: unknown, key: string) {
    if (typeof value === "string") return value;
    if (value === undefined || typeof value === "function" || typeof value === "symbol") {
        throw new Error(`Project Save key ${key} is not JSON-serializable`);
    }
    const serialized = JSON.stringify(value);
    if (serialized === undefined) throw new Error(`Project Save key ${key} is not JSON-serializable`);
    return serialized;
}

export function normalizeProjectSaveSnapshot(
    value: unknown,
    validationPolicy: ProjectSaveSnapshotValidationPolicy | null = null,
): ProjectSaveSnapshot {
    const unwrapped = unwrapModule(value);
    if (!isPlainObject(unwrapped)) throw new Error("Project Save root must be a plain JSON object");

    const out: ProjectSaveSnapshot = Object.create(null);
    Object.keys(unwrapped).sort(naturalCompare).forEach((relativeKey) => {
        if (!relativeKey || FORBIDDEN_RELATIVE_KEYS.has(relativeKey)) {
            throw new Error(`Project Save contains forbidden key: ${relativeKey || "<empty>"}`);
        }
        if (isProjectSaveServiceKey(relativeKey)) return;
        out[relativeKey] = serializeSnapshotValue(unwrapped[relativeKey], relativeKey);
    });

    const seenRequiredKeys = new Set<string>();
    (validationPolicy?.requiredKeys ?? []).forEach((rule) => {
        const key = String(rule?.key || "").trim();
        if (!key || FORBIDDEN_RELATIVE_KEYS.has(key)) {
            throw new Error(`Project Save validation policy contains an invalid required key: ${key || "<empty>"}`);
        }
        if (seenRequiredKeys.has(key)) return;
        seenRequiredKeys.add(key);
        const label = String(rule.label || key);
        const raw = out[key];
        if (typeof raw !== "string") {
            throw new Error(`Project Save must contain the required ${label} key (${key})`);
        }
        const valueType = rule.valueType ?? "raw";
        if (valueType === "raw") return;
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch (error) {
            throw new Error(`Project Save key ${key} contains invalid JSON: ${String(error)}`);
        }
        if (valueType === "json-object" && !isPlainObject(parsed)) {
            throw new Error(`Project Save key ${key} must encode a plain JSON object`);
        }
    });
    validationPolicy?.validate?.(out);
    return out;
}

export function prepareProjectSaveSnapshot(
    value: unknown,
    prepare: ProjectSaveSnapshotPrepare | null | undefined,
    context: ProjectSavePrepareContext,
    validationPolicy: ProjectSaveSnapshotValidationPolicy | null = null,
) {
    const normalized = normalizeProjectSaveSnapshot(value, validationPolicy);
    if (!prepare) return normalized;
    const prepared = prepare({ ...normalized }, context);
    return normalizeProjectSaveSnapshot(prepared, validationPolicy);
}

export function getStorageNamespaceOwner(
    fullKey: string,
    knownNamespaces: readonly string[],
) {
    let owner: string | null = null;
    knownNamespaces.forEach((namespace) => {
        const normalized = String(namespace || "").trim();
        if (!normalized || !fullKey.startsWith(`${normalized}-`)) return;
        if (!owner || normalized.length > owner.length) owner = normalized;
    });
    return owner;
}

export function listOwnedProjectStorageKeys(
    storage: ProjectSaveStorage,
    namespace: string,
    knownNamespaces: readonly string[],
) {
    const allNamespaces = Array.from(new Set([...knownNamespaces, namespace].filter(Boolean)));
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key && getStorageNamespaceOwner(key, allNamespaces) === namespace) keys.push(key);
    }
    return keys.sort(naturalCompare);
}

export function snapshotOwnedProjectStorage(
    storage: ProjectSaveStorage,
    namespace: string,
    knownNamespaces: readonly string[],
) {
    const snapshot = new Map<string, string>();
    listOwnedProjectStorageKeys(storage, namespace, knownNamespaces).forEach((key) => {
        const value = storage.getItem(key);
        if (value != null) snapshot.set(key, value);
    });
    return snapshot;
}

export function createPortableProjectSaveSnapshot(
    storage: ProjectSaveStorage,
    namespace: string,
    knownNamespaces: readonly string[],
) {
    const prefix = `${namespace}-`;
    const snapshot: ProjectSaveSnapshot = Object.create(null);
    snapshotOwnedProjectStorage(storage, namespace, knownNamespaces).forEach((value, fullKey) => {
        const relativeKey = fullKey.slice(prefix.length);
        if (!isProjectSaveServiceKey(relativeKey)) snapshot[relativeKey] = value;
    });
    return snapshot;
}

function clearOwnedProjectStorage(
    storage: ProjectSaveStorage,
    namespace: string,
    knownNamespaces: readonly string[],
) {
    listOwnedProjectStorageKeys(storage, namespace, knownNamespaces)
        .forEach((key) => storage.removeItem(key));
}

function restoreOwnedProjectStorage(
    storage: ProjectSaveStorage,
    namespace: string,
    knownNamespaces: readonly string[],
    snapshot: Map<string, string>,
) {
    clearOwnedProjectStorage(storage, namespace, knownNamespaces);
    snapshot.forEach((value, key) => storage.setItem(key, value));
    const restored = snapshotOwnedProjectStorage(storage, namespace, knownNamespaces);
    const matches = restored.size === snapshot.size
        && Array.from(snapshot).every(([key, value]) => restored.get(key) === value);
    if (!matches) {
        throw new Error("Project Save rollback verification failed");
    }
}

export function replaceProjectSaveSnapshotTransaction({
    storage,
    namespace,
    knownNamespaces,
    snapshot,
    releaseSettingsRevision,
}: {
    storage: ProjectSaveStorage;
    namespace: string;
    knownNamespaces: readonly string[];
    snapshot: ProjectSaveSnapshot | null;
    releaseSettingsRevision?: string | null;
}): ProjectSaveStorageTransaction {
    const before = snapshotOwnedProjectStorage(storage, namespace, knownNamespaces);
    const prefix = `${namespace}-`;
    const preservedServices = new Map<string, string>();
    before.forEach((value, fullKey) => {
        const relativeKey = fullKey.slice(prefix.length);
        if (isProjectSaveServiceKey(relativeKey)) preservedServices.set(fullKey, value);
    });
    if (releaseSettingsRevision) {
        preservedServices.set(`${prefix}__release_settings_revision__`, releaseSettingsRevision);
    }

    const writtenKeys: string[] = [];
    try {
        clearOwnedProjectStorage(storage, namespace, knownNamespaces);
        if (snapshot) {
            Object.keys(snapshot).sort(naturalCompare).forEach((relativeKey) => {
                const fullKey = `${prefix}${relativeKey}`;
                storage.setItem(fullKey, snapshot[relativeKey]);
                writtenKeys.push(fullKey);
            });
        }
        preservedServices.forEach((value, fullKey) => {
            storage.setItem(fullKey, value);
            writtenKeys.push(fullKey);
        });
        return { before, writtenKeys };
    } catch (operationError) {
        try {
            restoreOwnedProjectStorage(storage, namespace, knownNamespaces, before);
        } catch (rollbackError) {
            throw new ProjectSaveTransactionError(operationError, "failed", rollbackError);
        }
        throw new ProjectSaveTransactionError(operationError, "restored");
    }
}

/**
 * Live commit с теми же rollback-гарантиями, но без clear + полной перезаписи.
 * Неизменившиеся localStorage keys вообще не затрагиваются.
 */
export function patchProjectSaveSnapshotTransaction({
    storage,
    namespace,
    knownNamespaces,
    snapshot,
    releaseSettingsRevision,
    serviceValues,
}: {
    storage: ProjectSaveStorage;
    namespace: string;
    knownNamespaces: readonly string[];
    snapshot: ProjectSaveSnapshot | null;
    releaseSettingsRevision?: string | null;
    serviceValues?: Readonly<Record<string, string | null>>;
}): ProjectSaveStorageTransaction {
    const before = snapshotOwnedProjectStorage(storage, namespace, knownNamespaces);
    const prefix = `${namespace}-`;
    const desired = new Map<string, string>();
    if (snapshot) {
        Object.keys(snapshot).sort(naturalCompare).forEach((relativeKey) => {
            desired.set(`${prefix}${relativeKey}`, snapshot[relativeKey]);
        });
    }
    before.forEach((value, fullKey) => {
        const relativeKey = fullKey.slice(prefix.length);
        if (isProjectSaveServiceKey(relativeKey)) desired.set(fullKey, value);
    });
    if (releaseSettingsRevision) {
        desired.set(`${prefix}__release_settings_revision__`, releaseSettingsRevision);
    }
    if (serviceValues) {
        Object.keys(serviceValues).sort(naturalCompare).forEach((relativeKey) => {
            if (!isProjectSaveServiceKey(relativeKey)) {
                throw new Error(`Project Save service override uses a non-service key: ${relativeKey}`);
            }
            const fullKey = `${prefix}${relativeKey}`;
            const value = serviceValues[relativeKey];
            if (value == null) desired.delete(fullKey);
            else desired.set(fullKey, value);
        });
    }

    const writtenKeys: string[] = [];
    try {
        before.forEach((_value, fullKey) => {
            if (!desired.has(fullKey)) storage.removeItem(fullKey);
        });
        desired.forEach((value, fullKey) => {
            if (before.get(fullKey) === value) return;
            storage.setItem(fullKey, value);
            writtenKeys.push(fullKey);
        });
        return { before, writtenKeys };
    } catch (operationError) {
        try {
            restoreOwnedProjectStorage(storage, namespace, knownNamespaces, before);
        } catch (rollbackError) {
            throw new ProjectSaveTransactionError(operationError, "failed", rollbackError);
        }
        throw new ProjectSaveTransactionError(operationError, "restored");
    }
}
