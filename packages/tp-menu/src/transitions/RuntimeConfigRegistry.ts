import type { ProjectSaveSnapshot } from "../settings/ProjectSaveCatalog";
import {
    canInterpolateLinearRgb,
    cloneConfigValue,
    collectChangedConfigPaths,
    configPathToString,
    configValuesEqual,
    getConfigValueAtPath,
    setConfigValueAtPath,
    type RuntimeConfigPath,
} from "./ConfigValueInterpolator";

export type RuntimeFieldCapabilityKind =
    | "continuous"
    | "color"
    | "discrete"
    | "rebuild"
    | "ignored"
    | "unsupported";

export type RuntimeFieldCapability = {
    kind: RuntimeFieldCapabilityKind;
    reason?: string;
    /** Независимые тяжёлые rebuild-группы распределяются по разным кадрам. */
    rebuildGroup?: string;
};

export type RuntimeFieldCapabilityDeclaration = RuntimeFieldCapabilityKind | RuntimeFieldCapability;
export type RuntimeFieldCapabilities = Record<string, RuntimeFieldCapabilityDeclaration>;

export type RuntimeConfigAdapterContext = {
    saveId: string;
    source: any;
    target: any;
    changedPaths: string[];
    linearProgress: number;
    progress: number;
    discreteChanged: boolean;
    rebuildChanged: boolean;
    final: boolean;
};

export type RuntimeConfigAdapter = {
    id: string;
    storageKey: string;
    target: Record<string, any>;
    priority?: number;
    capabilities: RuntimeFieldCapabilities;
    defaultCapability?: RuntimeFieldCapabilityDeclaration;
    capture?: () => unknown;
    normalize?: (value: unknown) => unknown;
    serialize?: () => unknown;
    prepare?: (context: RuntimeConfigAdapterContext) => void;
    apply?: (context: RuntimeConfigAdapterContext) => void;
    commit?: (context: RuntimeConfigAdapterContext) => void;
    rollback?: (context: RuntimeConfigAdapterContext) => void;
    refreshGui?: () => void;
};

export type RuntimeConfigCoverageItem = {
    ownerId: string | null;
    storageKey: string;
    path: string;
    capability: RuntimeFieldCapabilityKind;
    reason: string;
};

export type RuntimeConfigCoverageReport = {
    liveReady: boolean;
    changed: number;
    covered: number;
    ignored: number;
    unsupported: number;
    items: RuntimeConfigCoverageItem[];
    summary: string;
};

export type RuntimeConfigOperation = {
    path: RuntimeConfigPath;
    pathText: string;
    capability: RuntimeFieldCapabilityKind;
    from: unknown;
    to: unknown;
    targetApplied: boolean;
    rebuildGroup: string | null;
};

export type RuntimeConfigOwnerPlan = {
    adapter: RuntimeConfigAdapter;
    source: any;
    target: any;
    rollback: any;
    operations: RuntimeConfigOperation[];
};

export type RuntimeConfigTransitionPlan = {
    saveId: string;
    sourceSnapshot: ProjectSaveSnapshot;
    targetSnapshot: ProjectSaveSnapshot;
    owners: RuntimeConfigOwnerPlan[];
    coverage: RuntimeConfigCoverageReport;
};

function normalizeCapability(value: RuntimeFieldCapabilityDeclaration | undefined): RuntimeFieldCapability {
    if (!value) return { kind: "unsupported", reason: "Нет runtime capability metadata" };
    return typeof value === "string" ? { kind: value } : value;
}

function splitPattern(pattern: string) {
    return String(pattern || "").split(".").filter(Boolean);
}

function patternMatches(pattern: string, path: RuntimeConfigPath) {
    if (pattern === "**" || pattern === "*") return true;
    const parts = splitPattern(pattern);
    let pathIndex = 0;
    for (let index = 0; index < parts.length; index += 1) {
        const part = parts[index];
        if (part === "**") return true;
        if (pathIndex >= path.length) return false;
        if (part !== "*" && part !== String(path[pathIndex])) return false;
        pathIndex += 1;
    }
    // Декларация объекта владеет также всеми его вложенными полями.
    return pathIndex <= path.length;
}

function capabilitySpecificity(pattern: string) {
    return splitPattern(pattern).reduce((score, part) => (
        score + (part === "**" ? 0 : part === "*" ? 1 : 4)
    ), 0);
}

function parseSnapshotConfig(snapshot: ProjectSaveSnapshot, storageKey: string) {
    const raw = snapshot[storageKey];
    if (typeof raw !== "string") return undefined;
    try {
        return JSON.parse(raw);
    } catch (error) {
        throw new Error(`Project Save key ${storageKey} contains invalid JSON: ${String(error)}`);
    }
}

function validateCapability(
    capability: RuntimeFieldCapability,
    from: unknown,
    to: unknown,
) {
    if (from === undefined || to === undefined) {
        return {
            kind: "unsupported" as const,
            reason: "Runtime schema field отсутствует; adapter.normalize должен восстановить полную схему",
        };
    }
    if (capability.kind === "continuous") {
        return Number.isFinite(Number(from)) && Number.isFinite(Number(to))
            ? capability
            : { kind: "unsupported" as const, reason: "continuous требует два конечных number" };
    }
    if (capability.kind === "color") {
        return canInterpolateLinearRgb(from, to)
            ? capability
            : { kind: "unsupported" as const, reason: "color требует совместимые hex-цвета" };
    }
    if (capability.kind === "discrete" || capability.kind === "rebuild") return capability;
    return capability;
}

function reportSummary(covered: number, ignored: number, unsupported: number) {
    const total = covered + ignored + unsupported;
    if (total === 0) return "Нет отличий";
    if (unsupported === 0 && ignored > 0) {
        return `Live ready · ${covered}/${total} · ${ignored} legacy skipped`;
    }
    if (unsupported === 0) return `Live ready · ${covered}/${total}`;
    return `Live unavailable · ${unsupported} unsupported · ${covered}/${total} covered`;
}

function normalizeSnapshotOwner(
    adapter: RuntimeConfigAdapter,
    value: unknown,
    fallback: unknown,
) {
    const normalized = adapter.normalize
        ? adapter.normalize(cloneConfigValue(value))
        : value;
    return cloneConfigValue(normalized === undefined ? fallback : normalized);
}

export class RuntimeConfigRegistry {
    private readonly _adaptersByStorageKey = new Map<string, RuntimeConfigAdapter>();
    private readonly _adaptersById = new Map<string, RuntimeConfigAdapter>();
    private readonly _ignoredStorageKeys = new Set<string>();

    register(adapter: RuntimeConfigAdapter) {
        const id = String(adapter.id || "").trim();
        const storageKey = String(adapter.storageKey || "").trim();
        if (!id || !storageKey) throw new Error("Runtime config adapter requires id and storageKey");
        if (this._adaptersById.has(id)) throw new Error(`Duplicate runtime config owner id: ${id}`);
        if (this._adaptersByStorageKey.has(storageKey)) {
            throw new Error(`Duplicate runtime config storage key: ${storageKey}`);
        }
        this._adaptersById.set(id, adapter);
        this._adaptersByStorageKey.set(storageKey, adapter);
        return () => this.unregister(id);
    }

    unregister(id: string) {
        const adapter = this._adaptersById.get(id);
        if (!adapter) return false;
        this._adaptersById.delete(id);
        this._adaptersByStorageKey.delete(adapter.storageKey);
        return true;
    }

    ignoreStorageKey(storageKey: string) {
        this._ignoredStorageKeys.add(storageKey);
        return () => this._ignoredStorageKeys.delete(storageKey);
    }

    clear() {
        this._adaptersById.clear();
        this._adaptersByStorageKey.clear();
        this._ignoredStorageKeys.clear();
    }

    get adapters() {
        return Array.from(this._adaptersById.values()).sort((a, b) => (
            (a.priority ?? 0) - (b.priority ?? 0) || a.id.localeCompare(b.id)
        ));
    }

    resolveCapability(adapter: RuntimeConfigAdapter, path: RuntimeConfigPath) {
        let best: { pattern: string; declaration: RuntimeFieldCapabilityDeclaration; score: number; } | null = null;
        for (const [pattern, declaration] of Object.entries(adapter.capabilities)) {
            if (!patternMatches(pattern, path)) continue;
            const score = capabilitySpecificity(pattern);
            if (!best || score > best.score || (score === best.score && pattern.length > best.pattern.length)) {
                best = { pattern, declaration, score };
            }
        }
        return normalizeCapability(best ? best.declaration : adapter.defaultCapability);
    }

    createPlan({
        saveId,
        sourceSnapshot,
        targetSnapshot,
        definitionSourceSnapshot,
        captureByStorageKey,
    }: {
        saveId: string;
        sourceSnapshot: ProjectSaveSnapshot;
        targetSnapshot: ProjectSaveSnapshot;
        /**
         * Файл реально применённого варианта. Если он передан, scope перехода
         * вычисляется как его delta к target, а значения from берутся из live
         * runtime. Нормализация остальных ключей не вызывает ложный fallback.
         */
        definitionSourceSnapshot?: ProjectSaveSnapshot | null;
        captureByStorageKey?: ReadonlyMap<string, unknown>;
    }): RuntimeConfigTransitionPlan {
        const items: RuntimeConfigCoverageItem[] = [];
        const owners: RuntimeConfigOwnerPlan[] = [];
        const effectiveTargetSnapshot: ProjectSaveSnapshot = definitionSourceSnapshot
            ? { ...sourceSnapshot }
            : { ...targetSnapshot };
        const storageKeys = Array.from(new Set([
            ...Object.keys(definitionSourceSnapshot ?? sourceSnapshot),
            ...Object.keys(targetSnapshot),
        ])).sort();

        storageKeys.forEach((storageKey) => {
            const sourceRaw = sourceSnapshot[storageKey];
            const targetRaw = targetSnapshot[storageKey];
            const definitionSourceRaw = definitionSourceSnapshot
                ? definitionSourceSnapshot[storageKey]
                : sourceRaw;
            if (definitionSourceRaw === targetRaw) return;
            if (this._ignoredStorageKeys.has(storageKey)) {
                // Framework-owned keys (например global Base/loader) остаются
                // текущими по явному контракту и не являются legacy warning.
                return;
            }

            const adapter = this._adaptersByStorageKey.get(storageKey);
            if (!adapter) {
                items.push({
                    ownerId: null,
                    storageKey,
                    path: "*",
                    capability: "ignored",
                    reason: "Устаревший storage key пропущен: runtime owner не зарегистрирован",
                });
                // Не переносим неизвестное значение из старого save и удаляем
                // его из normalized working snapshot. Если это актуальная
                // система, она обязана зарегистрировать runtime owner.
                delete effectiveTargetSnapshot[storageKey];
                return;
            }

            const captured = cloneConfigValue(
                captureByStorageKey?.has(storageKey)
                    ? captureByStorageKey.get(storageKey)
                    : (adapter.capture?.() ?? adapter.target),
            );
            const rollback = cloneConfigValue(captured);
            // Старый save может не содержать owner целиком. normalize(undefined)
            // восстанавливает актуальную схему; без normalize используем live
            // runtime как безопасный default.
            let target = normalizeSnapshotOwner(
                adapter,
                parseSnapshotConfig(targetSnapshot, storageKey),
                captured,
            );
            if (definitionSourceSnapshot) {
                const definitionSource = normalizeSnapshotOwner(
                    adapter,
                    parseSnapshotConfig(definitionSourceSnapshot, storageKey),
                    captured,
                );
                const scopedTarget = cloneConfigValue(captured);
                collectChangedConfigPaths(definitionSource, target).forEach((path) => {
                    setConfigValueAtPath(
                        scopedTarget,
                        path,
                        getConfigValueAtPath(target, path),
                    );
                });
                target = scopedTarget;
            }
            const paths = collectChangedConfigPaths(captured, target);
            const operations: RuntimeConfigOperation[] = [];
            paths.forEach((path) => {
                const from = getConfigValueAtPath(captured, path);
                const to = getConfigValueAtPath(target, path);
                const declared = this.resolveCapability(adapter, path);
                const validated = validateCapability(declared, from, to);
                // Explicitly unsupported legacy fields are intentionally not
                // applied. The current runtime/default value remains active.
                // Type/schema errors discovered by validation stay fatal.
                const capability: RuntimeFieldCapability = (
                    declared.kind === "unsupported" && validated.kind === "unsupported"
                ) ? {
                    kind: "ignored",
                    reason: declared.reason || "Устаревшее runtime-поле пропущено",
                } : validated;
                if (capability.kind === "ignored") {
                    // The normalized committed snapshot must contain the live
                    // default, not the unsupported value from the old save.
                    setConfigValueAtPath(target, path, cloneConfigValue(from));
                }
                const pathText = configPathToString(path) || "*";
                items.push({
                    ownerId: adapter.id,
                    storageKey,
                    path: pathText,
                    capability: capability.kind,
                    reason: capability.reason || capability.kind,
                });
                if (capability.kind === "unsupported" || capability.kind === "ignored") return;
                operations.push({
                    path,
                    pathText,
                    capability: capability.kind,
                    from: cloneConfigValue(from),
                    to: cloneConfigValue(to),
                    targetApplied: false,
                    rebuildGroup: capability.kind === "rebuild"
                        ? String(capability.rebuildGroup || `${adapter.id}:${pathText}`)
                        : null,
                });
            });
            effectiveTargetSnapshot[storageKey] = JSON.stringify(target);
            if (operations.length > 0) {
                owners.push({ adapter, source: captured, target, rollback, operations });
            }
        });

        const covered = items.filter((item) => (
            item.capability !== "ignored" && item.capability !== "unsupported"
        )).length;
        const ignored = items.filter((item) => item.capability === "ignored").length;
        const unsupported = items.filter((item) => item.capability === "unsupported").length;
        const coverage: RuntimeConfigCoverageReport = {
            liveReady: unsupported === 0,
            changed: items.length,
            covered,
            ignored,
            unsupported,
            items,
            summary: reportSummary(covered, ignored, unsupported),
        };

        return {
            saveId,
            sourceSnapshot: { ...sourceSnapshot },
            targetSnapshot: effectiveTargetSnapshot,
            owners: owners.sort((a, b) => (
                (a.adapter.priority ?? 0) - (b.adapter.priority ?? 0)
                || a.adapter.id.localeCompare(b.adapter.id)
            )),
            coverage,
        };
    }

    createSnapshotFromRuntime(plan: RuntimeConfigTransitionPlan) {
        const snapshot: ProjectSaveSnapshot = { ...plan.targetSnapshot };
        this._ignoredStorageKeys.forEach((storageKey) => {
            if (plan.sourceSnapshot[storageKey] !== undefined) {
                snapshot[storageKey] = plan.sourceSnapshot[storageKey];
            } else {
                delete snapshot[storageKey];
            }
        });
        plan.owners.forEach(({ adapter }) => {
            const value = adapter.serialize?.() ?? adapter.capture?.() ?? adapter.target;
            snapshot[adapter.storageKey] = JSON.stringify(value);
        });
        return snapshot;
    }

    createWorkingSnapshot(base: ProjectSaveSnapshot) {
        const snapshot: ProjectSaveSnapshot = { ...base };
        this.adapters.forEach((adapter) => {
            const value = adapter.serialize?.() ?? adapter.capture?.() ?? adapter.target;
            snapshot[adapter.storageKey] = JSON.stringify(value);
        });
        return snapshot;
    }
}
