import type { ProjectSaveSnapshot } from "../settings/ProjectSaveCatalog";
import { evalCurve } from "../tweakpane/MotionCurve";
import {
    configValuesEqual,
    getConfigValueAtPath,
    interpolateConfigNumber,
    interpolateLinearRgb,
    replaceConfigInPlace,
    setConfigValueAtPath,
} from "./ConfigValueInterpolator";
import {
    createProjectPresetTransitionConfig,
    type ProjectPresetTransitionConfig,
} from "./PresetTransitionConfig";
import {
    RuntimeConfigRegistry,
    type RuntimeConfigAdapterContext,
    type RuntimeConfigCoverageReport,
    type RuntimeConfigOwnerPlan,
    type RuntimeConfigTransitionPlan,
} from "./RuntimeConfigRegistry";

export type ProjectPresetTransitionState =
    | "idle"
    | "preparing"
    | "running"
    | "committing"
    | "completed"
    | "failed";

export type ProjectPresetTransitionRoute =
    | "idle"
    | "live"
    | "refused"
    | "completed";

export type ProjectPresetTransitionDiagnostics = {
    changedKeys: number;
    changedPaths: number;
    continuous: number;
    color: number;
    discrete: number;
    rebuild: number;
    rebuildGroups: number;
    ignored: number;
    unsupported: number;
    planningMs: number;
    prepareMs: number;
    applyMs: number;
    guiMs: number;
    commitMs: number;
    totalMs: number;
    lastFrameMs: number;
    maxFrameMs: number;
    slowestOwner: string;
    slowestOwnerMs: number;
};

export type ProjectPresetTransitionRuntime = {
    state: ProjectPresetTransitionState;
    route: ProjectPresetTransitionRoute;
    activeTarget: string;
    progress: number;
    coverage: string;
    fallbackReason: string;
    error: string;
    diagnostics: ProjectPresetTransitionDiagnostics;
};

export type ProjectPresetTransitionRequestResult = {
    action: "started" | "refused" | "cancelled";
    coverage: RuntimeConfigCoverageReport | null;
    reason: string;
};

export type ProjectPresetTransitionHost = {
    registry: RuntimeConfigRegistry;
    getConfig: () => Partial<ProjectPresetTransitionConfig> | null | undefined;
    getCurrentSnapshot: () => ProjectSaveSnapshot;
    getAppliedSnapshot?: () => ProjectSaveSnapshot | null;
    loadTargetSnapshot: (saveId: string) => ProjectSaveSnapshot | null;
    commitSnapshot: (saveId: string | null, snapshot: ProjectSaveSnapshot) => void;
    setWorkingCopyCaptureSuspended?: (suspended: boolean) => void;
    confirmLiveLoad?: (saveId: string, coverage: RuntimeConfigCoverageReport) => boolean;
    onRuntimeChange?: (runtime: ProjectPresetTransitionRuntime) => void;
};

type OwnerFrameChange = {
    owner: RuntimeConfigOwnerPlan;
    paths: string[];
    discreteChanged: boolean;
    rebuildChanged: boolean;
};

function clamp01(value: number) {
    return Math.max(0, Math.min(1, Number(value) || 0));
}

function nowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();
}

function createEmptyDiagnostics(): ProjectPresetTransitionDiagnostics {
    return {
        changedKeys: 0,
        changedPaths: 0,
        continuous: 0,
        color: 0,
        discrete: 0,
        rebuild: 0,
        rebuildGroups: 0,
        ignored: 0,
        unsupported: 0,
        planningMs: 0,
        prepareMs: 0,
        applyMs: 0,
        guiMs: 0,
        commitMs: 0,
        totalMs: 0,
        lastFrameMs: 0,
        maxFrameMs: 0,
        slowestOwner: "—",
        slowestOwnerMs: 0,
    };
}

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function runtimeOwnerError(
    stage: "prepare" | "apply" | "commit",
    ownerId: string,
    error: unknown,
    changedPaths: string[] = [],
) {
    const pathDetails = changedPaths.length > 0
        ? ` [${changedPaths.join(", ")}]`
        : "";
    const wrapped = new Error(
        `Runtime owner ${ownerId} ${stage} failed${pathDetails}: ${errorMessage(error)}`,
    );
    (wrapped as Error & { cause?: unknown }).cause = error;
    return wrapped;
}

function emptyCoverage(reason: string): RuntimeConfigCoverageReport {
    return {
        liveReady: false,
        changed: 0,
        covered: 0,
        ignored: 0,
        unsupported: 1,
        items: [{
            ownerId: null,
            storageKey: "*",
            path: "*",
            capability: "unsupported",
            reason,
        }],
        summary: `Live unavailable · ${reason}`,
    };
}

export class ProjectPresetTransition {
    readonly runtime: ProjectPresetTransitionRuntime = {
        state: "idle",
        route: "idle",
        activeTarget: "",
        progress: 0,
        coverage: "Not inspected",
        fallbackReason: "",
        error: "",
        diagnostics: createEmptyDiagnostics(),
    };

    private _plan: RuntimeConfigTransitionPlan | null = null;
    private _elapsedMs = 0;
    private _guiRefreshElapsedMs = 0;
    private _programmaticChangeDepth = 0;
    private _activeTimingConfig: ProjectPresetTransitionConfig | null = null;
    private _lastContext = new Map<string, RuntimeConfigAdapterContext>();
    private _definitionTargetSnapshot: ProjectSaveSnapshot | null = null;
    private _startedAtMs = 0;
    private _workingCopyCaptureSuspended = false;

    constructor(private readonly _host: ProjectPresetTransitionHost) { }

    get isActive() {
        return this.runtime.state === "preparing"
            || this.runtime.state === "running"
            || this.runtime.state === "committing";
    }

    request(saveId: string): ProjectPresetTransitionRequestResult {
        const requestStartedAt = nowMs();
        const targetId = String(saveId || "").trim();
        const activePlan = this.isActive ? this._plan : null;
        const isRetarget = activePlan != null;
        if (!targetId) {
            return isRetarget
                ? { action: "refused", coverage: null, reason: "Не выбран Project Save" }
                : this._refuse(null, "Не выбран Project Save");
        }
        if (!isRetarget) {
            this._startedAtMs = requestStartedAt;
            this.runtime.activeTarget = targetId;
            this.runtime.diagnostics = createEmptyDiagnostics();
        }

        const config = createProjectPresetTransitionConfig(this._host.getConfig());

        let targetSnapshot: ProjectSaveSnapshot | null;
        let sourceSnapshot: ProjectSaveSnapshot;
        let definitionSourceSnapshot: ProjectSaveSnapshot | null | undefined;
        let captureByStorageKey: ReadonlyMap<string, unknown> | undefined;
        try {
            sourceSnapshot = this._host.registry.createWorkingSnapshot(
                this._host.getCurrentSnapshot(),
            );
            if (activePlan && config.retargetPolicy === "rollback") {
                const rollbackCapture = new Map<string, unknown>();
                activePlan.owners.forEach((owner) => {
                    const serialized = JSON.stringify(owner.rollback);
                    if (serialized === undefined) {
                        throw new Error(`Runtime owner ${owner.adapter.id} не сериализует rollback`);
                    }
                    rollbackCapture.set(owner.adapter.storageKey, owner.rollback);
                    sourceSnapshot[owner.adapter.storageKey] = serialized;
                });
                captureByStorageKey = rollbackCapture;
            }
            definitionSourceSnapshot = activePlan
                && config.retargetPolicy === "from-current"
                && this._definitionTargetSnapshot
                ? { ...this._definitionTargetSnapshot }
                : this._host.getAppliedSnapshot?.();
            targetSnapshot = this._host.loadTargetSnapshot(targetId);
        } catch (error) {
            const reason = `Не удалось проверить Project Save: ${errorMessage(error)}`;
            return isRetarget
                ? { action: "refused", coverage: null, reason }
                : this._fail(null, reason);
        }

        if (targetSnapshot == null) {
            const coverage = emptyCoverage("Code defaults не имеют физического snapshot для live apply");
            return isRetarget
                ? { action: "refused", coverage, reason: coverage.summary }
                : this._refuse(coverage, coverage.summary);
        }

        let plan: RuntimeConfigTransitionPlan;
        try {
            plan = this._host.registry.createPlan({
                saveId: targetId,
                sourceSnapshot,
                targetSnapshot,
                definitionSourceSnapshot,
                captureByStorageKey,
            });
        } catch (error) {
            const coverage = emptyCoverage(errorMessage(error));
            return isRetarget
                ? { action: "refused", coverage, reason: coverage.summary }
                : this._refuse(coverage, coverage.summary);
        }

        if (!plan.coverage.liveReady) {
            return isRetarget
                ? { action: "refused", coverage: plan.coverage, reason: plan.coverage.summary }
                : this._refuse(plan.coverage, plan.coverage.summary);
        }

        if (activePlan) this._handoffActive(config.retargetPolicy);
        this._startedAtMs = requestStartedAt;
        this.runtime.diagnostics = createEmptyDiagnostics();
        this._applyCoverageDiagnostics(plan);
        this.runtime.diagnostics.planningMs = nowMs() - requestStartedAt;
        return this._start(
            plan,
            plan.coverage.changed === 0 ? { ...config, durationMs: 0 } : config,
            targetSnapshot,
        );
    }

    /**
     * Runtime Sync проходит через те же owner callbacks и rollback, но
     * применяет переданный snapshot целиком и атомарно, без диалога каталога.
     */
    applyExternalSnapshot(
        saveId: string,
        targetSnapshot: ProjectSaveSnapshot,
    ): ProjectPresetTransitionRequestResult {
        const requestStartedAt = nowMs();
        const targetId = String(saveId || "runtime").trim() || "runtime";
        const config = createProjectPresetTransitionConfig(this._host.getConfig());
        if (this.isActive) this._handoffActive(config.retargetPolicy);
        this._startedAtMs = requestStartedAt;
        this.runtime.activeTarget = targetId;
        this.runtime.diagnostics = createEmptyDiagnostics();

        let plan: RuntimeConfigTransitionPlan;
        try {
            const sourceSnapshot = this._host.registry.createWorkingSnapshot(
                this._host.getCurrentSnapshot(),
            );
            plan = this._host.registry.createPlan({
                saveId: targetId,
                sourceSnapshot,
                targetSnapshot,
            });
        } catch (error) {
            return this._fail(null, `Runtime Sync snapshot invalid: ${errorMessage(error)}`);
        }

        if (!plan.coverage.liveReady) {
            return this._refuse(plan.coverage, plan.coverage.summary);
        }
        this._applyCoverageDiagnostics(plan);
        this.runtime.diagnostics.planningMs = nowMs() - requestStartedAt;
        return this._start(plan, {
            ...config,
            loadMode: "live",
            durationMs: 0,
        }, targetSnapshot);
    }

    update(deltaSeconds: number) {
        if (!this._plan || this.runtime.state !== "running") return this.runtime;
        const config = this._activeTimingConfig;
        if (!config) {
            this._rollback("Live transition failed: отсутствует зафиксированный timing config");
            return this.runtime;
        }
        const deltaMs = Math.max(0, Number(deltaSeconds) || 0) * 1000;
        this._elapsedMs += deltaMs;
        this._guiRefreshElapsedMs += deltaMs;
        const linearProgress = config.durationMs <= 0
            ? 1
            : clamp01(this._elapsedMs / config.durationMs);
        const progress = evalCurve(config.easing, linearProgress);
        this.runtime.progress = progress;

        const frameStartedAt = nowMs();
        try {
            const changes = this._writeFrame(
                this._plan,
                linearProgress,
                progress,
                config,
                linearProgress >= 1,
            );
            const transitionComplete = linearProgress >= 1 && !this._hasPendingRebuilds(this._plan);
            this._applyFrame(changes, linearProgress, progress, transitionComplete);
            // Commit ниже делает один итоговый GUI refresh. Второй refresh в
            // том же кадре заметно фризит большие Tweakpane-панели.
            if (!transitionComplete) this._refreshGuiIfDue(config, false);
            const frameMs = nowMs() - frameStartedAt;
            this.runtime.diagnostics.lastFrameMs = frameMs;
            this.runtime.diagnostics.maxFrameMs = Math.max(
                this.runtime.diagnostics.maxFrameMs,
                frameMs,
            );
            this._emitRuntime();
            if (transitionComplete) this._commit();
        } catch (error) {
            console.error("[PresetTransition] Live transition failed", error);
            this._rollback(`Live transition failed: ${errorMessage(error)}`);
        }
        return this.runtime;
    }

    notifyManualEdit() {
        if (!this.isActive || this._programmaticChangeDepth > 0) return false;
        const config = createProjectPresetTransitionConfig(this._host.getConfig());
        this.cancel(
            config.manualEditPolicy === "rollback" ? "rollback" : "accept-current",
            config.manualEditPolicy === "accept-current",
        );
        return true;
    }

    cancel(policy: "rollback" | "accept-current" = "rollback", persistAccepted = true) {
        if (!this._plan || !this.isActive) return false;
        if (policy === "rollback") {
            this._rollback("Переход отменён с rollback", false);
            this.runtime.state = "idle";
        } else {
            const plan = this._plan;
            if (persistAccepted) {
                try {
                    const current = this._host.registry.createWorkingSnapshot(plan.sourceSnapshot);
                    this._host.commitSnapshot(null, current);
                } catch (error) {
                    this._rollback(`Accept-current commit failed: ${errorMessage(error)}`);
                    return true;
                }
            }
            try {
                this._refreshAllGui(plan);
            } catch (error) {
                this._rollback(`Accept-current GUI refresh failed: ${errorMessage(error)}`);
                return true;
            }
            this._plan = null;
            this._activeTimingConfig = null;
            this._definitionTargetSnapshot = null;
            this._lastContext.clear();
            this._setWorkingCopyCaptureSuspended(false);
            this.runtime.state = "idle";
            this.runtime.route = "idle";
            this.runtime.fallbackReason = "Переход отменён; текущее смешанное состояние принято";
            this._emitRuntime();
        }
        return true;
    }

    dispose() {
        this._plan = null;
        this._activeTimingConfig = null;
        this._definitionTargetSnapshot = null;
        this._lastContext.clear();
        this._setWorkingCopyCaptureSuspended(false);
        this.runtime.state = "idle";
        this.runtime.route = "idle";
    }

    private _start(
        plan: RuntimeConfigTransitionPlan,
        config: ProjectPresetTransitionConfig,
        definitionTargetSnapshot: ProjectSaveSnapshot,
    ): ProjectPresetTransitionRequestResult {
        this._setWorkingCopyCaptureSuspended(true);
        this.runtime.activeTarget = plan.saveId;
        this.runtime.coverage = plan.coverage.summary;
        this.runtime.fallbackReason = "";
        this.runtime.error = "";
        this.runtime.state = "preparing";
        this.runtime.route = "live";
        this.runtime.progress = 0;
        this._plan = plan;
        this._definitionTargetSnapshot = { ...definitionTargetSnapshot };
        this._activeTimingConfig = createProjectPresetTransitionConfig(config);
        this._elapsedMs = 0;
        this._guiRefreshElapsedMs = 0;
        this._lastContext.clear();
        this._emitRuntime();

        const prepared: RuntimeConfigOwnerPlan[] = [];
        const prepareStartedAt = nowMs();
        try {
            plan.owners.forEach((owner) => {
                if (owner.operations.length === 0) return;
                const context = this._context(owner, 0, 0, [], false, false, false);
                prepared.push(owner);
                const ownerStartedAt = nowMs();
                try {
                    this._withProgrammaticChangesSuppressed(() => owner.adapter.prepare?.(context));
                } catch (error) {
                    throw runtimeOwnerError("prepare", owner.adapter.id, error);
                }
                this._recordCost(`prepare:${owner.adapter.id}`, nowMs() - ownerStartedAt);
            });
            this.runtime.diagnostics.prepareMs = nowMs() - prepareStartedAt;
        } catch (error) {
            prepared.forEach((owner) => {
                try {
                    replaceConfigInPlace(owner.adapter.target, owner.rollback);
                } catch (_) {
                    // Исходная ошибка prepare остаётся основной причиной отказа.
                }
            });
            [...prepared].reverse().forEach((owner) => {
                try {
                    const context = this._context(owner, 0, 0, [], false, false, false);
                    if (owner.adapter.rollback) owner.adapter.rollback(context);
                    else owner.adapter.apply?.(context);
                } catch (_) {
                    // Исходная ошибка prepare остаётся основной причиной отказа.
                }
            });
            return this._fail(plan.coverage, `Prepare failed: ${errorMessage(error)}`);
        }

        this.runtime.state = "running";
        this._emitRuntime();
        if (this._activeTimingConfig.durationMs <= 0) this.update(0);
        return {
            action: "started",
            coverage: plan.coverage,
            reason: plan.coverage.summary,
        };
    }

    private _writeFrame(
        plan: RuntimeConfigTransitionPlan,
        linearProgress: number,
        progress: number,
        config: ProjectPresetTransitionConfig,
        final: boolean,
    ) {
        const changes: OwnerFrameChange[] = [];
        let rebuildGroupForFrame: string | null = null;
        if (final || linearProgress >= config.rebuildSwitchAt) {
            for (const owner of plan.owners) {
                const pending = owner.operations.find((operation) => (
                    operation.capability === "rebuild" && !operation.targetApplied
                ));
                if (pending) {
                    rebuildGroupForFrame = pending.rebuildGroup;
                    break;
                }
            }
        }
        plan.owners.forEach((owner) => {
            const paths: string[] = [];
            let discreteChanged = false;
            let rebuildChanged = false;
            owner.operations.forEach((operation) => {
                let shouldWrite = false;
                let next: unknown;
                if (operation.capability === "continuous") {
                    next = interpolateConfigNumber(operation.from, operation.to, progress);
                    shouldWrite = true;
                } else if (operation.capability === "color") {
                    next = interpolateLinearRgb(operation.from, operation.to, progress);
                    shouldWrite = true;
                } else if (operation.capability === "discrete") {
                    const targetApplied = final || linearProgress >= config.discreteSwitchAt;
                    if (targetApplied !== operation.targetApplied) {
                        operation.targetApplied = targetApplied;
                        next = targetApplied ? operation.to : operation.from;
                        shouldWrite = true;
                        discreteChanged = true;
                    }
                } else if (operation.capability === "rebuild") {
                    const targetApplied = operation.targetApplied
                        || operation.rebuildGroup === rebuildGroupForFrame;
                    if (targetApplied !== operation.targetApplied) {
                        operation.targetApplied = targetApplied;
                        next = targetApplied ? operation.to : operation.from;
                        shouldWrite = true;
                        rebuildChanged = true;
                    }
                }
                if (!shouldWrite) return;
                const current = getConfigValueAtPath(owner.adapter.target, operation.path);
                if (configValuesEqual(current, next)) return;
                setConfigValueAtPath(owner.adapter.target, operation.path, next);
                paths.push(operation.pathText);
            });
            if (paths.length > 0) changes.push({ owner, paths, discreteChanged, rebuildChanged });
        });
        return changes;
    }

    private _hasPendingRebuilds(plan: RuntimeConfigTransitionPlan) {
        return plan.owners.some((owner) => owner.operations.some((operation) => (
            operation.capability === "rebuild" && !operation.targetApplied
        )));
    }

    private _applyFrame(
        changes: OwnerFrameChange[],
        linearProgress: number,
        progress: number,
        final: boolean,
    ) {
        // Вторая фаза начинается только после записи всех owner config. Поэтому
        // callback одного владельца никогда не видит наполовину обновлённую сцену.
        changes.forEach(({ owner, paths, discreteChanged, rebuildChanged }) => {
            const context = this._context(
                owner,
                linearProgress,
                progress,
                paths,
                discreteChanged,
                rebuildChanged,
                final,
            );
            this._lastContext.set(owner.adapter.id, context);
            const ownerStartedAt = nowMs();
            try {
                this._withProgrammaticChangesSuppressed(() => owner.adapter.apply?.(context));
            } catch (error) {
                throw runtimeOwnerError("apply", owner.adapter.id, error, paths);
            }
            const elapsed = nowMs() - ownerStartedAt;
            this.runtime.diagnostics.applyMs += elapsed;
            this._recordCost(`apply:${owner.adapter.id}`, elapsed);
        });
    }

    private _handoffActive(policy: "rollback" | "from-current") {
        const plan = this._plan;
        if (!plan || !this.isActive) return;
        try {
            if (policy === "rollback") this._restoreOwners(plan);
        } finally {
            this._plan = null;
            this._activeTimingConfig = null;
            this._definitionTargetSnapshot = null;
            this._lastContext.clear();
            this._elapsedMs = 0;
            this._guiRefreshElapsedMs = 0;
            this._setWorkingCopyCaptureSuspended(false);
        }
    }

    private _commit() {
        const plan = this._plan;
        if (!plan) {
            this._setWorkingCopyCaptureSuspended(false);
            return;
        }
        this.runtime.state = "committing";
        this._emitRuntime();
        try {
            const commitStartedAt = nowMs();
            plan.owners.forEach((owner) => {
                if (owner.operations.length === 0) return;
                const context = this._lastContext.get(owner.adapter.id)
                    ?? this._context(owner, 1, 1, [], false, false, true);
                const ownerStartedAt = nowMs();
                try {
                    this._withProgrammaticChangesSuppressed(() => owner.adapter.commit?.({
                            ...context,
                            final: true,
                            linearProgress: 1,
                            progress: 1,
                        }));
                } catch (error) {
                    throw runtimeOwnerError("commit", owner.adapter.id, error, context.changedPaths);
                }
                this._recordCost(`commit:${owner.adapter.id}`, nowMs() - ownerStartedAt);
            });
            const snapshot = this._host.registry.createSnapshotFromRuntime(plan);
            const storageStartedAt = nowMs();
            this._host.commitSnapshot(plan.saveId, snapshot);
            this._recordCost("commit:storage", nowMs() - storageStartedAt);
            this._refreshAllGui(plan);
            this.runtime.diagnostics.commitMs = nowMs() - commitStartedAt;
            this.runtime.state = "completed";
            this.runtime.route = "completed";
            this.runtime.progress = 1;
            this.runtime.fallbackReason = "";
            this._plan = null;
            this._activeTimingConfig = null;
            this._definitionTargetSnapshot = null;
            this._lastContext.clear();
            this._setWorkingCopyCaptureSuspended(false);
            this._emitRuntime();
        } catch (error) {
            console.error("[PresetTransition] Commit failed", error);
            this._rollback(`Commit failed: ${errorMessage(error)}`);
        }
    }

    private _rollback(reason: string, failed = true) {
        const plan = this._plan;
        if (!plan) {
            this._setWorkingCopyCaptureSuspended(false);
            return;
        }
        try {
            this._restoreOwners(plan);
            this._refreshAllGui(plan);
        } catch (rollbackError) {
            console.error("[PresetTransition] Rollback restore/GUI failed", rollbackError);
        } finally {
            this._plan = null;
            this._activeTimingConfig = null;
            this._definitionTargetSnapshot = null;
            this._lastContext.clear();
            this.runtime.progress = 0;
            this.runtime.error = failed ? reason : "";
            this.runtime.fallbackReason = reason;
            this.runtime.state = failed ? "failed" : "idle";
            this.runtime.route = failed ? "refused" : "idle";
            this._setWorkingCopyCaptureSuspended(false);
            this._emitRuntime();
        }
    }

    private _restoreOwners(plan: RuntimeConfigTransitionPlan) {
        plan.owners.forEach((owner) => {
            replaceConfigInPlace(owner.adapter.target, owner.rollback);
        });
        [...plan.owners].reverse().forEach((owner) => {
            if (owner.operations.length === 0) return;
            const context = this._context(owner, 0, 0, [], false, false, false);
            try {
                this._withProgrammaticChangesSuppressed(() => {
                    if (owner.adapter.rollback) owner.adapter.rollback(context);
                    else owner.adapter.apply?.(context);
                });
            } catch (rollbackError) {
                console.error(
                    `[PresetTransition] Rollback callback failed for ${owner.adapter.id}`,
                    rollbackError,
                );
            }
        });
    }

    private _context(
        owner: RuntimeConfigOwnerPlan,
        linearProgress: number,
        progress: number,
        changedPaths: string[],
        discreteChanged: boolean,
        rebuildChanged: boolean,
        final: boolean,
    ): RuntimeConfigAdapterContext {
        return {
            saveId: this._plan?.saveId ?? "",
            source: owner.source,
            target: owner.target,
            changedPaths,
            linearProgress,
            progress,
            discreteChanged,
            rebuildChanged,
            final,
        };
    }

    private _refreshGuiIfDue(config: ProjectPresetTransitionConfig, force: boolean) {
        if (!this._plan) return;
        const intervalMs = config.guiRefreshHz > 0 ? 1000 / config.guiRefreshHz : Infinity;
        if (!force && this._guiRefreshElapsedMs < intervalMs) return;
        this._guiRefreshElapsedMs = 0;
        this._refreshAllGui(this._plan);
    }

    private _refreshAllGui(plan: RuntimeConfigTransitionPlan) {
        this._withProgrammaticChangesSuppressed(() => {
            const callbacks = new Set<() => void>();
            plan.owners.forEach((owner) => {
                if (owner.adapter.refreshGui) callbacks.add(owner.adapter.refreshGui);
            });
            callbacks.forEach((refresh) => {
                const startedAt = nowMs();
                refresh();
                const elapsed = nowMs() - startedAt;
                this.runtime.diagnostics.guiMs += elapsed;
                this._recordCost("gui:refresh", elapsed);
            });
        });
    }

    private _withProgrammaticChangesSuppressed<T>(action: () => T): T {
        this._programmaticChangeDepth += 1;
        try {
            return action();
        } finally {
            this._programmaticChangeDepth -= 1;
        }
    }

    private _setWorkingCopyCaptureSuspended(suspended: boolean) {
        if (this._workingCopyCaptureSuspended === suspended) return;
        this._host.setWorkingCopyCaptureSuspended?.(suspended);
        this._workingCopyCaptureSuspended = suspended;
    }

    private _refuse(
        coverage: RuntimeConfigCoverageReport | null,
        reason: string,
    ): ProjectPresetTransitionRequestResult {
        this._setWorkingCopyCaptureSuspended(false);
        this.runtime.state = "failed";
        this.runtime.route = "refused";
        this.runtime.coverage = coverage?.summary ?? "Live unavailable";
        this.runtime.fallbackReason = reason;
        this.runtime.error = reason;
        if (coverage) this._applyCoverageDiagnosticsFromReport(coverage);
        this._emitRuntime();
        return { action: "refused", coverage, reason };
    }

    private _fail(
        coverage: RuntimeConfigCoverageReport | null,
        reason: string,
    ): ProjectPresetTransitionRequestResult {
        this._plan = null;
        this._activeTimingConfig = null;
        this._definitionTargetSnapshot = null;
        this._setWorkingCopyCaptureSuspended(false);
        this.runtime.state = "failed";
        this.runtime.route = "refused";
        this.runtime.coverage = coverage?.summary ?? "Validation failed";
        this.runtime.fallbackReason = "";
        this.runtime.error = reason;
        if (coverage) this._applyCoverageDiagnosticsFromReport(coverage);
        this._emitRuntime();
        return { action: "refused", coverage, reason };
    }

    private _emitRuntime() {
        if (this._startedAtMs > 0) {
            this.runtime.diagnostics.totalMs = nowMs() - this._startedAtMs;
        }
        this._host.onRuntimeChange?.(this.runtime);
    }

    private _applyCoverageDiagnostics(plan: RuntimeConfigTransitionPlan) {
        this._applyCoverageDiagnosticsFromReport(plan.coverage);
        const rebuildGroups = new Set<string>();
        plan.owners.forEach((owner) => owner.operations.forEach((operation) => {
            if (operation.capability === "rebuild" && operation.rebuildGroup) {
                rebuildGroups.add(operation.rebuildGroup);
            }
        }));
        this.runtime.diagnostics.rebuildGroups = rebuildGroups.size;
    }

    private _applyCoverageDiagnosticsFromReport(coverage: RuntimeConfigCoverageReport) {
        const diagnostics = this.runtime.diagnostics;
        const changedKeys = new Set<string>();
        let continuous = 0;
        let color = 0;
        let discrete = 0;
        let rebuild = 0;
        let ignored = 0;
        let unsupported = 0;
        coverage.items.forEach((item) => {
            changedKeys.add(item.storageKey);
            if (item.capability === "continuous") continuous += 1;
            else if (item.capability === "color") color += 1;
            else if (item.capability === "discrete") discrete += 1;
            else if (item.capability === "rebuild") rebuild += 1;
            else if (item.capability === "ignored") ignored += 1;
            else if (item.capability === "unsupported") unsupported += 1;
        });
        diagnostics.changedKeys = changedKeys.size;
        diagnostics.changedPaths = coverage.changed;
        diagnostics.continuous = continuous;
        diagnostics.color = color;
        diagnostics.discrete = discrete;
        diagnostics.rebuild = rebuild;
        diagnostics.ignored = ignored;
        diagnostics.unsupported = unsupported;
    }

    private _recordCost(owner: string, elapsedMs: number) {
        if (elapsedMs <= this.runtime.diagnostics.slowestOwnerMs) return;
        this.runtime.diagnostics.slowestOwner = owner;
        this.runtime.diagnostics.slowestOwnerMs = elapsedMs;
    }
}
